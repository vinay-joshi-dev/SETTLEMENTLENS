import { Router, Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, requireAuth, requireWorkspace } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { BankTransaction } from '../models/BankTransaction';
import { GatewayTransaction } from '../models/GatewayTransaction';
import { Order } from '../models/Order';
import { ReconciliationMatch } from '../models/ReconciliationMatch';
import { ReconciliationRun } from '../models/ReconciliationRun';
import { Refund } from '../models/Refund';
import { recordAuditLog } from '../services/auditService';
import { runReconciliationEngine } from '../services/reconciliationEngine';

const router = Router();

const runBodySchema = z.object({
  idempotencyKey: z.string().trim().max(100).optional(),
  referenceDate: z.string().optional(),
});

const patchMatchSchema = z.object({
  matchStatus: z.enum(['matched', 'probable_match', 'unmatched', 'needs_review', 'disputed']),
  explanation: z.string().trim().min(3).max(500).optional(),
});

router.post(
  '/run',
  requireAuth,
  requireWorkspace('analyst'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const body = runBodySchema.parse(req.body ?? {});
      const refDate = body.referenceDate ? new Date(body.referenceDate) : undefined;
      const result = await runReconciliationEngine(req.workspace!._id, req.user!._id, {
        idempotencyKey: body.idempotencyKey,
        referenceDate: refDate && !Number.isNaN(refDate.getTime()) ? refDate : undefined,
      });

      await recordAuditLog({
        workspaceId: req.workspace!._id,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'reconciliation.run',
        entityType: 'ReconciliationRun',
        entityId: String(result.runId),
        details: result.summary,
        ipAddress: req.ip,
      });

      res.status(201).json({
        runId: String(result.runId),
        summary: result.summary,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/runs',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1));
      const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 15)));
      const skip = (page - 1) * limit;

      const [runs, total] = await Promise.all([
        ReconciliationRun.find({ workspaceId: req.workspace!._id })
          .populate('triggeredBy', 'name email')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),
        ReconciliationRun.countDocuments({ workspaceId: req.workspace!._id }),
      ]);

      res.json({
        items: runs,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/runs/:id',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const run = await ReconciliationRun.findOne({
        _id: req.params.id,
        workspaceId: req.workspace!._id,
      }).populate('triggeredBy', 'name email');

      if (!run) {
        throw new AppError(404, 'RUN_NOT_FOUND', 'Reconciliation run not found');
      }

      res.json({ run });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/matches',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
      const skip = (page - 1) * limit;

      const filter: Record<string, unknown> = { workspaceId: req.workspace!._id };
      if (req.query.matchStatus && req.query.matchStatus !== 'all') {
        filter.matchStatus = String(req.query.matchStatus);
      }
      if (req.query.matchMethod && req.query.matchMethod !== 'all') {
        filter.matchMethod = String(req.query.matchMethod);
      }
      if (req.query.search) {
        const escaped = String(req.query.search)
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { orderId: { $regex: escaped, $options: 'i' } },
          { gatewayPaymentId: { $regex: escaped, $options: 'i' } },
          { utr: { $regex: escaped, $options: 'i' } },
        ];
      }

      const [items, total] = await Promise.all([
        ReconciliationMatch.find(filter)
          .populate('orderRefId', 'orderId orderDate netOrderAmountPaise customerName status')
          .populate(
            'gatewayTxRefId',
            'gatewayPaymentId gatewayName transactionDate grossAmountPaise gatewayFeePaise gstOnFeePaise netSettlementExpectedPaise'
          )
          .populate('bankTxRefId', 'bankReference utr valueDate creditAmountPaise description')
          .populate('refundRefId', 'refundId refundDate refundAmountPaise reason')
          .sort({ confidenceScore: -1, createdAt: -1 })
          .skip(skip)
          .limit(limit),
        ReconciliationMatch.countDocuments(filter),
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

router.patch(
  '/matches/:id',
  requireAuth,
  requireWorkspace('analyst'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const data = patchMatchSchema.parse(req.body);
      const match = await ReconciliationMatch.findOne({
        _id: req.params.id,
        workspaceId: req.workspace!._id,
      });

      if (!match) {
        throw new AppError(404, 'MATCH_NOT_FOUND', 'Reconciliation match not found');
      }

      const previousStatus = match.matchStatus;
      match.matchStatus = data.matchStatus;
      match.matchMethod = 'manual';
      match.isManual = true;
      match.matchedBy = req.user!._id;
      match.matchedAt = new Date();
      if (data.matchStatus === 'matched') {
        match.confidenceScore = 100;
      }
      if (data.explanation) {
        match.explanation = data.explanation;
      }
      await match.save();

      await Promise.all([
        match.orderRefId
          ? Order.updateOne({ _id: match.orderRefId }, { $set: { reconciliationStatus: data.matchStatus } })
          : Promise.resolve(),
        match.gatewayTxRefId
          ? GatewayTransaction.updateOne(
              { _id: match.gatewayTxRefId },
              { $set: { reconciliationStatus: data.matchStatus } }
            )
          : Promise.resolve(),
        match.bankTxRefId
          ? BankTransaction.updateOne(
              { _id: match.bankTxRefId },
              { $set: { reconciliationStatus: data.matchStatus } }
            )
          : Promise.resolve(),
        match.refundRefId
          ? Refund.updateOne({ _id: match.refundRefId }, { $set: { reconciliationStatus: data.matchStatus } })
          : Promise.resolve(),
      ]);

      await recordAuditLog({
        workspaceId: req.workspace!._id,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'match.manual_update',
        entityType: 'ReconciliationMatch',
        entityId: String(match._id),
        details: { previousStatus, newStatus: data.matchStatus, orderId: match.orderId },
        ipAddress: req.ip,
      });

      res.json({ match });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
