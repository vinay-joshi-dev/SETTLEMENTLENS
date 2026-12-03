import request from 'supertest';
import { createApp } from '../app';
import { AuditLog } from '../models/AuditLog';

const app = createApp();

describe('Authentication, Workspace Isolation & RBAC', () => {
  test('registers user, creates default workspace, sets HTTP-only cookie, and logs audit event', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send({
      name: 'Vikram Finance',
      email: 'vikram@acme.in',
      password: 'Password@123',
      workspaceName: 'Acme India Treasury',
    });

    expect(res.status).toBe(201);
    expect(res.headers['set-cookie']).toBeDefined();
    expect(res.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(res.body.user.email).toBe('vikram@acme.in');
    expect(res.body.workspaces).toHaveLength(1);
    expect(res.body.workspaces[0].role).toBe('owner');

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('vikram@acme.in');

    const logs = await AuditLog.find({ action: 'auth.register' });
    expect(logs).toHaveLength(1);
  });

  test('blocks cross-workspace access and enforces role permissions', async () => {
    const ownerAgent = request.agent(app);
    const ownerReg = await ownerAgent.post('/api/auth/register').send({
      name: 'Owner One',
      email: 'owner1@acme.in',
      password: 'Password@123',
      workspaceName: 'Workspace One',
    });
    const ws1Id = ownerReg.body.workspaces[0].id as string;

    const outsiderAgent = request.agent(app);
    await outsiderAgent.post('/api/auth/register').send({
      name: 'Outsider',
      email: 'outsider@other.in',
      password: 'Password@123',
      workspaceName: 'Workspace Two',
    });

    // Outsider tries to read Workspace One orders using client-supplied header
    const forbiddenRes = await outsiderAgent
      .get('/api/orders')
      .set('x-workspace-id', ws1Id);
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.error.code).toBe('WORKSPACE_FORBIDDEN');

    // Add outsider as Viewer to Workspace One
    const addRes = await ownerAgent
      .post('/api/workspaces/members')
      .set('x-workspace-id', ws1Id)
      .send({ email: 'outsider@other.in', role: 'viewer' });
    expect(addRes.status).toBe(201);

    // Viewer can read orders
    const readRes = await outsiderAgent
      .get('/api/orders')
      .set('x-workspace-id', ws1Id);
    expect(readRes.status).toBe(200);

    // Viewer cannot trigger reconciliation (requires analyst)
    const runRes = await outsiderAgent
      .post('/api/reconciliation/run')
      .set('x-workspace-id', ws1Id)
      .send({});
    expect(runRes.status).toBe(403);
    expect(runRes.body.error.code).toBe('INSUFFICIENT_ROLE');
  });
});
