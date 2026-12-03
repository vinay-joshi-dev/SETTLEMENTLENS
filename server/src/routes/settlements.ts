import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth, requireWorkspace } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Settlement } from '../models/Settlement';
import { recordAuditLog } from '../services/auditService';
import { buildCsv } from '../utils/csvExport';
import { toIsoDateKey } from '../utils/date';
import { paiseToInrDecimalString } from '../utils/money';

const router = Router();

router.get(
  '/',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
      const skip = (page - 1) * limit;

      const filter: Record<string, unknown> = { workspaceId: req.workspace!._id };
      if (req.query.status && req.query.status !== 'all') {
        filter.status = String(req.query.status);
      }
      if (req.query.search) {
        const escaped = String(req.query.search)
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { orderId: { $regex: escaped, $options: 'i' } },
          { gatewayPaymentId: { $regex: escaped, $options: 'i' } },
          { settlementReference: { $regex: escaped, $options: 'i' } },
        ];
      }

      if (req.query.export === 'csv') {
        const all = await Settlement.find(filter).sort({ expectedSettlementDate: -1 }).limit(5000);
        const csv = buildCsv(
          [
            'Order ID',
            'Gateway Payment ID',
            'Settlement Reference',
            'Gateway',
            'Gross Amount (INR)',
            'Gateway Fee (INR)',
            'Tax Deduction (INR)',
            'Expected Settlement (INR)',
            'Actual Bank Credit (INR)',
            'Variance (INR)',
            'Expected Settlement Date',
            'Actual Settlement Date',
            'Delay Days',
            'Status',
          ],
          all.map((s) => ({
            'Order ID': s.orderId ?? '',
            'Gateway Payment ID': s.gatewayPaymentId ?? '',
            'Settlement Reference': s.settlementReference ?? '',
            Gateway: s.gatewayName,
            'Gross Amount (INR)': paiseToInrDecimalString(s.grossAmountPaise),
            'Gateway Fee (INR)': paiseToInrDecimalString(s.gatewayFeePaise),
            'Tax Deduction (INR)': paiseToInrDecimalString(s.taxDeductionPaise),
            'Expected Settlement (INR)': paiseToInrDecimalString(s.expectedSettlementPaise),
            'Actual Bank Credit (INR)': paiseToInrDecimalString(s.actualBankCreditPaise),
            'Variance (INR)': paiseToInrDecimalString(s.variancePaise),
            'Expected Settlement Date': toIsoDateKey(s.expectedSettlementDate),
            'Actual Settlement Date': s.actualSettlementDate
              ? toIsoDateKey(s.actualSettlementDate)
              : '',
            'Delay Days': s.delayDays,
            Status: s.status,
          }))
        );

        await recordAuditLog({
          workspaceId: req.workspace!._id,
          actorId: req.user!._id,
          actorEmail: req.user!.email,
          action: 'export.csv',
          entityType: 'Settlement',
          details: { count: all.length },
          ipAddress: req.ip,
        });

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="settlements.csv"');
        res.send(csv);
        return;
      }

      const [items, total, summaryAgg] = await Promise.all([
        Settlement.find(filter).sort({ expectedSettlementDate: -1 }).skip(skip).limit(limit),
        Settlement.countDocuments(filter),
        Settlement.aggregate([
          { $match: { workspaceId: req.workspace!._id } },
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
              expectedPaise: { $sum: '$expectedSettlementPaise' },
              actualPaise: { $sum: '$actualBankCreditPaise' },
              feePaise: { $sum: '$gatewayFeePaise' },
              taxPaise: { $sum: '$taxDeductionPaise' },
            },
          },
        ]),
      ]);

      res.json({
        items,
        summaryByStatus: summaryAgg,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const settlement = await Settlement.findOne({
        _id: req.params.id,
        workspaceId: req.workspace!._id,
      })
        .populate('orderRefId')
        .populate('gatewayTxRefId')
        .populate('bankTxRefId');

      if (!settlement) {
        throw new AppError(404, 'SETTLEMENT_NOT_FOUND', 'Settlement record not found');
      }

      res.json({ settlement });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
