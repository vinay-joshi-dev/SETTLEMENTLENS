import { Router, Response } from 'express';
import { setAuthCookie, signAuthToken } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { User } from '../models/User';
import { recordAuditLog } from '../services/auditService';
import { getSampleCsvDatasets, seedDemoWorkspace } from '../services/sampleDataService';

const router = Router();

router.get('/download/:type', (req, res: Response, next) => {
  try {
    const type = req.params.type as 'orders' | 'gateway' | 'bank' | 'refunds';
    const datasets = getSampleCsvDatasets();
    if (!datasets[type]) {
      throw new AppError(404, 'SAMPLE_NOT_FOUND', 'Unknown sample dataset type');
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="settlementlens_sample_${type}.csv"`);
    res.send(datasets[type]);
  } catch (err) {
    next(err);
  }
});

router.post('/demo-session', async (req, res: Response, next) => {
  try {
    const seeded = await seedDemoWorkspace();
    const user = await User.findOne({ email: seeded.demoUserEmail });
    if (!user) {
      throw new AppError(500, 'DEMO_SEED_FAILED', 'Unable to initialize demo user');
    }

    const token = signAuthToken(String(user._id));
    setAuthCookie(res, token);

    await recordAuditLog({
      workspaceId: seeded.workspaceId,
      actorId: user._id,
      actorEmail: user.email,
      action: 'auth.demo_login',
      entityType: 'User',
      entityId: String(user._id),
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      workspaceId: seeded.workspaceId,
      demoEmail: seeded.demoUserEmail,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
