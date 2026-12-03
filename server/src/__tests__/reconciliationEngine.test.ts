import request from 'supertest';
import { createApp } from '../app';
import { AuditLog } from '../models/AuditLog';
import { Discrepancy } from '../models/Discrepancy';
import { getSampleCsvDatasets } from '../services/sampleDataService';

const app = createApp();

describe('Import Pipeline, Reconciliation Engine, Discrepancy Detection & Idempotency', () => {
  async function uploadAndConfirm(
    agent: ReturnType<typeof request.agent>,
    workspaceId: string,
    sourceType: 'orders' | 'gateway' | 'bank' | 'refunds',
    csvText: string
  ) {
    const uploadRes = await agent
      .post('/api/imports')
      .set('x-workspace-id', workspaceId)
      .field('sourceType', sourceType)
      .attach('file', Buffer.from(csvText, 'utf8'), `${sourceType}.csv`);

    expect(uploadRes.status).toBe(201);
    const jobId = uploadRes.body.importJob.id as string;
    const mapping = uploadRes.body.importJob.suggestedMapping as Record<string, string>;

    const validateRes = await agent
      .post(`/api/imports/${jobId}/validate`)
      .set('x-workspace-id', workspaceId)
      .send({ columnMapping: mapping });
    expect(validateRes.status).toBe(200);
    expect(validateRes.body.validCount).toBeGreaterThan(0);

    const confirmRes = await agent
      .post(`/api/imports/${jobId}/confirm`)
      .set('x-workspace-id', workspaceId)
      .send({ columnMapping: mapping });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.importJob.status).toBe('completed');
  }

  test('reconciles sample datasets, detects all discrepancy categories, is idempotent, and logs investigations', async () => {
    const agent = request.agent(app);
    const reg = await agent.post('/api/auth/register').send({
      name: 'Finance Lead',
      email: 'lead@kaverihome.in',
      password: 'Password@123',
      workspaceName: 'Kaveri Test',
    });
    const workspaceId = reg.body.workspaces[0].id as string;

    const samples = getSampleCsvDatasets();
    await uploadAndConfirm(agent, workspaceId, 'orders', samples.orders);
    await uploadAndConfirm(agent, workspaceId, 'gateway', samples.gateway);
    await uploadAndConfirm(agent, workspaceId, 'bank', samples.bank);
    await uploadAndConfirm(agent, workspaceId, 'refunds', samples.refunds);

    // Run reconciliation #1
    const run1 = await agent
      .post('/api/reconciliation/run')
      .set('x-workspace-id', workspaceId)
      .send({ referenceDate: '2026-11-25T00:00:00Z' });
    expect(run1.status).toBe(201);

    const discTypes = (await Discrepancy.find({ workspaceId })).map((d) => d.type);
    expect(discTypes).toEqual(
      expect.arrayContaining([
        'missing_gateway_payment',
        'missing_bank_settlement',
        'duplicate_transaction',
        'amount_mismatch',
        'unexpected_gateway_fee',
        'partial_settlement',
        'delayed_settlement',
        'unmatched_bank_credit',
        'unknown_transaction',
        'refund_mismatch',
      ])
    );

    // Check probable_match detected when order_id was blank (KHG-2026-1009)
    const matchesRes = await agent
      .get('/api/reconciliation/matches?matchStatus=probable_match')
      .set('x-workspace-id', workspaceId);
    expect(matchesRes.status).toBe(200);
    expect(matchesRes.body.items.length).toBeGreaterThanOrEqual(1);

    // Resolve one discrepancy and add an investigation note
    const targetDisc = await Discrepancy.findOne({ workspaceId, type: 'partial_settlement' });
    expect(targetDisc).not.toBeNull();

    const patchRes = await agent
      .patch(`/api/discrepancies/${targetDisc!._id}`)
      .set('x-workspace-id', workspaceId)
      .send({
        status: 'resolved',
        resolutionNote: 'Confirmed remaining tranche settled in next cycle',
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.discrepancy.status).toBe('resolved');

    const noteRes = await agent
      .post(`/api/discrepancies/${targetDisc!._id}/notes`)
      .set('x-workspace-id', workspaceId)
      .send({ note: 'Verified bank UTR statement PDF' });
    expect(noteRes.status).toBe(201);

    const totalBefore = await Discrepancy.countDocuments({ workspaceId });

    // Run reconciliation #2 (idempotency check)
    const run2 = await agent
      .post('/api/reconciliation/run')
      .set('x-workspace-id', workspaceId)
      .send({ referenceDate: '2026-11-25T00:00:00Z' });
    expect(run2.status).toBe(201);

    const totalAfter = await Discrepancy.countDocuments({ workspaceId });
    expect(totalAfter).toBe(totalBefore);

    // Verify resolved status survived idempotent re-run
    const refreshedDisc = await Discrepancy.findById(targetDisc!._id);
    expect(refreshedDisc?.status).toBe('resolved');

    // Verify analytics overview reflects real DB records
    const analyticsRes = await agent
      .get('/api/analytics/overview')
      .set('x-workspace-id', workspaceId);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.kpis.recordCounts.orders).toBe(12);
    expect(analyticsRes.body.kpis.totalOrderValuePaise).toBeGreaterThan(0);

    // Verify audit logs captured operations
    const auditCount = await AuditLog.countDocuments({ workspaceId });
    expect(auditCount).toBeGreaterThanOrEqual(8);
  });
});
