import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth, requireWorkspace } from '../middleware/auth';
import { AuditLog } from '../models/AuditLog';

const router = Router();

router.get(
  '/',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)));
      const skip = (page - 1) * limit;

      const filter: Record<string, unknown> = { workspaceId: req.workspace!._id };
      if (req.query.action && req.query.action !== 'all') {
        filter.action = String(req.query.action);
      }
      if (req.query.entityType && req.query.entityType !== 'all') {
        filter.entityType = String(req.query.entityType);
      }
      if (req.query.search) {
        const escaped = String(req.query.search)
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { actorEmail: { $regex: escaped, $options: 'i' } },
          { action: { $regex: escaped, $options: 'i' } },
          { entityType: { $regex: escaped, $options: 'i' } },
        ];
      }

      const [items, total] = await Promise.all([
        AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
        AuditLog.countDocuments(filter),
      ]);

      res.json({
        items,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
