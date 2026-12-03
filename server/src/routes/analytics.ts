import { Router, Response } from 'express';
import { AuthenticatedRequest, requireAuth, requireWorkspace } from '../middleware/auth';
import { BankTransaction } from '../models/BankTransaction';
import { Discrepancy } from '../models/Discrepancy';
import { GatewayTransaction } from '../models/GatewayTransaction';
import { Order } from '../models/Order';
import { ReconciliationMatch } from '../models/ReconciliationMatch';
import { ReconciliationRun } from '../models/ReconciliationRun';
import { Refund } from '../models/Refund';
import { Settlement } from '../models/Settlement';
import { recordAuditLog } from '../services/auditService';
import { buildCsv } from '../utils/csvExport';
import { computeRatePercent, paiseToInrDecimalString } from '../utils/money';

const router = Router();

router.get(
  '/overview',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const workspaceId = req.workspace!._id;

      const [
        orderAgg,
        gatewayAgg,
        bankAgg,
        refundAgg,
        settlementAgg,
        matchCounts,
        discrepancyByType,
        recentRuns,
        recentUnmatchedOrders,
        recentUnmatchedBank,
      ] = await Promise.all([
        Order.aggregate([
          { $match: { workspaceId } },
          {
            $group: {
              _id: null,
              totalCount: { $sum: 1 },
              totalGrossPaise: { $sum: '$grossAmountPaise' },
              totalNetOrderPaise: { $sum: '$netOrderAmountPaise' },
              matchedCount: {
                $sum: { $cond: [{ $eq: ['$reconciliationStatus', 'matched'] }, 1, 0] },
              },
              unmatchedCount: {
                $sum: { $cond: [{ $eq: ['$reconciliationStatus', 'unmatched'] }, 1, 0] },
              },
            },
          },
        ]),
        GatewayTransaction.aggregate([
          { $match: { workspaceId } },
          {
            $group: {
              _id: null,
              totalCount: { $sum: 1 },
              totalGatewayPaymentsPaise: {
                $sum: {
                  $cond: [{ $ne: [{ $toLower: '$status' }, 'failed'] }, '$grossAmountPaise', 0],
                },
              },
              totalGatewayFeePaise: { $sum: '$gatewayFeePaise' },
              totalGstOnFeePaise: { $sum: '$gstOnFeePaise' },
            },
          },
        ]),
        BankTransaction.aggregate([
          { $match: { workspaceId } },
          {
            $group: {
              _id: null,
              totalCount: { $sum: 1 },
              totalBankCreditsPaise: { $sum: '$creditAmountPaise' },
            },
          },
        ]),
        Refund.aggregate([
          { $match: { workspaceId } },
          {
            $group: {
              _id: null,
              totalCount: { $sum: 1 },
              totalRefundPaise: { $sum: '$refundAmountPaise' },
            },
          },
        ]),
        Settlement.aggregate([
          { $match: { workspaceId } },
          {
            $group: {
              _id: null,
              pendingSettlementPaise: {
                $sum: {
                  $cond: [
                    { $in: ['$status', ['pending', 'delayed', 'partially_settled']] },
                    { $max: [0, { $subtract: ['$expectedSettlementPaise', '$actualBankCreditPaise'] }] },
                    0,
                  ],
                },
              },
              settledAmountPaise: { $sum: '$actualBankCreditPaise' },
            },
          },
        ]),
        ReconciliationMatch.aggregate([
          { $match: { workspaceId } },
          { $group: { _id: '$matchStatus', count: { $sum: 1 } } },
        ]),
        Discrepancy.aggregate([
          { $match: { workspaceId } },
          {
            $group: {
              _id: '$type',
              count: { $sum: 1 },
              openCount: {
                $sum: {
                  $cond: [{ $in: ['$status', ['open', 'under_investigation', 'disputed']] }, 1, 0],
                },
              },
              totalImpactPaise: { $sum: { $abs: '$differencePaise' } },
            },
          },
          { $sort: { count: -1 } },
        ]),
        ReconciliationRun.find({ workspaceId })
          .populate('triggeredBy', 'name email')
          .sort({ createdAt: -1 })
          .limit(6),
        Order.find({ workspaceId, reconciliationStatus: { $in: ['unmatched', 'needs_review'] } })
          .sort({ orderDate: -1 })
          .limit(6),
        BankTransaction.find({ workspaceId, reconciliationStatus: 'unmatched' })
          .sort({ valueDate: -1 })
          .limit(6),
      ]);

      const ord = orderAgg[0] ?? {
        totalCount: 0,
        totalGrossPaise: 0,
        totalNetOrderPaise: 0,
        matchedCount: 0,
        unmatchedCount: 0,
      };
      const gw = gatewayAgg[0] ?? {
        totalCount: 0,
        totalGatewayPaymentsPaise: 0,
        totalGatewayFeePaise: 0,
        totalGstOnFeePaise: 0,
      };
      const bk = bankAgg[0] ?? { totalCount: 0, totalBankCreditsPaise: 0 };
      const ref = refundAgg[0] ?? { totalCount: 0, totalRefundPaise: 0 };
      const setl = settlementAgg[0] ?? { pendingSettlementPaise: 0, settledAmountPaise: 0 };

      const matchMap = new Map<string, number>();
      for (const m of matchCounts) {
        matchMap.set(m._id, m.count);
      }

      const totalDiscrepancies = discrepancyByType.reduce((acc, d) => acc + d.openCount, 0);
      const totalAllDiscrepancies = discrepancyByType.reduce((acc, d) => acc + d.count, 0);

      const matchedTransactions = matchMap.get('matched') ?? 0;
      const probableMatches = matchMap.get('probable_match') ?? 0;
      const unmatchedTransactions =
        (matchMap.get('unmatched') ?? 0) + (matchMap.get('needs_review') ?? 0);

      const reconciliationSuccessRate = computeRatePercent(ord.matchedCount, ord.totalCount);
      const refundRate = computeRatePercent(ref.totalRefundPaise, ord.totalNetOrderPaise);
      const discrepancyRate = computeRatePercent(
        totalAllDiscrepancies,
        Math.max(1, ord.totalCount + gw.totalCount)
      );

      res.json({
        kpis: {
          totalOrderValuePaise: ord.totalNetOrderPaise,
          grossSalesPaise: ord.totalGrossPaise,
          totalGatewayPaymentsPaise: gw.totalGatewayPaymentsPaise,
          totalBankSettlementsPaise: bk.totalBankCreditsPaise,
          totalGatewayFeesPaise: gw.totalGatewayFeePaise + gw.totalGstOnFeePaise,
          matchedTransactions,
          probableMatches,
          unmatchedTransactions,
          totalDiscrepancies,
          totalAllDiscrepancies,
          pendingSettlementsPaise: setl.pendingSettlementPaise,
          refundAmountPaise: ref.totalRefundPaise,
          reconciliationSuccessRate,
          refundRate,
          discrepancyRate,
          recordCounts: {
            orders: ord.totalCount,
            gateway: gw.totalCount,
            bank: bk.totalCount,
            refunds: ref.totalCount,
          },
        },
        discrepancyBreakdown: discrepancyByType.map((d) => ({
          type: d._id,
          count: d.count,
          openCount: d.openCount,
          totalImpactPaise: d.totalImpactPaise,
        })),
        recentRuns,
        recentUnmatched: {
          orders: recentUnmatchedOrders,
          bank: recentUnmatchedBank,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/trends',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const workspaceId = req.workspace!._id;
      const granularity = req.query.granularity === 'monthly' ? 'monthly' : 'daily';
      const dateFmt = granularity === 'monthly' ? '%Y-%m' : '%Y-%m-%d';

      const dateFilter: Record<string, Date> = {};
      if (req.query.from) {
        const d = new Date(String(req.query.from));
        if (!Number.isNaN(d.getTime())) dateFilter.$gte = d;
      }
      if (req.query.to) {
        const d = new Date(String(req.query.to));
        if (!Number.isNaN(d.getTime())) {
          d.setUTCHours(23, 59, 59, 999);
          dateFilter.$lte = d;
        }
      }

      const buildMatch = (field: string) => {
        const m: Record<string, unknown> = { workspaceId };
        if (Object.keys(dateFilter).length > 0) m[field] = dateFilter;
        return m;
      };

      const [orderTrend, gatewayTrend, bankTrend, refundTrend, gatewayFeeBreakdown] =
        await Promise.all([
          Order.aggregate([
            { $match: buildMatch('orderDate') },
            {
              $group: {
                _id: { $dateToString: { format: dateFmt, date: '$orderDate' } },
                orderAmountPaise: { $sum: '$netOrderAmountPaise' },
                orderCount: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ]),
          GatewayTransaction.aggregate([
            { $match: buildMatch('transactionDate') },
            {
              $group: {
                _id: { $dateToString: { format: dateFmt, date: '$transactionDate' } },
                gatewayAmountPaise: { $sum: '$grossAmountPaise' },
                gatewayFeePaise: { $sum: { $add: ['$gatewayFeePaise', '$gstOnFeePaise'] } },
                gatewayCount: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ]),
          BankTransaction.aggregate([
            { $match: buildMatch('valueDate') },
            {
              $group: {
                _id: { $dateToString: { format: dateFmt, date: '$valueDate' } },
                bankSettlementPaise: { $sum: '$creditAmountPaise' },
                bankCount: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ]),
          Refund.aggregate([
            { $match: buildMatch('refundDate') },
            {
              $group: {
                _id: { $dateToString: { format: dateFmt, date: '$refundDate' } },
                refundAmountPaise: { $sum: '$refundAmountPaise' },
                refundCount: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
          ]),
          GatewayTransaction.aggregate([
            { $match: buildMatch('transactionDate') },
            {
              $group: {
                _id: '$gatewayName',
                txCount: { $sum: 1 },
                grossVolumePaise: { $sum: '$grossAmountPaise' },
                feePaise: { $sum: '$gatewayFeePaise' },
                gstPaise: { $sum: '$gstOnFeePaise' },
              },
            },
          ]),
        ]);

      const merged = new Map<
        string,
        {
          period: string;
          orderAmountPaise: number;
          orderCount: number;
          gatewayAmountPaise: number;
          gatewayFeePaise: number;
          gatewayCount: number;
          bankSettlementPaise: number;
          bankCount: number;
          refundAmountPaise: number;
          refundCount: number;
        }
      >();

      const ensure = (period: string) => {
        let row = merged.get(period);
        if (!row) {
          row = {
            period,
            orderAmountPaise: 0,
            orderCount: 0,
            gatewayAmountPaise: 0,
            gatewayFeePaise: 0,
            gatewayCount: 0,
            bankSettlementPaise: 0,
            bankCount: 0,
            refundAmountPaise: 0,
            refundCount: 0,
          };
          merged.set(period, row);
        }
        return row;
      };

      for (const o of orderTrend) {
        const r = ensure(o._id);
        r.orderAmountPaise = o.orderAmountPaise;
        r.orderCount = o.orderCount;
      }
      for (const g of gatewayTrend) {
        const r = ensure(g._id);
        r.gatewayAmountPaise = g.gatewayAmountPaise;
        r.gatewayFeePaise = g.gatewayFeePaise;
        r.gatewayCount = g.gatewayCount;
      }
      for (const b of bankTrend) {
        const r = ensure(b._id);
        r.bankSettlementPaise = b.bankSettlementPaise;
        r.bankCount = b.bankCount;
      }
      for (const rf of refundTrend) {
        const r = ensure(rf._id);
        r.refundAmountPaise = rf.refundAmountPaise;
        r.refundCount = rf.refundCount;
      }

      const timeline = Array.from(merged.values()).sort((a, b) => a.period.localeCompare(b.period));

      if (req.query.export === 'csv') {
        const csv = buildCsv(
          [
            'Period',
            'Orders Count',
            'Order Sales (INR)',
            'Gateway Payments (INR)',
            'Gateway Fees & GST (INR)',
            'Bank Settlements (INR)',
            'Refunds (INR)',
          ],
          timeline.map((t) => ({
            Period: t.period,
            'Orders Count': t.orderCount,
            'Order Sales (INR)': paiseToInrDecimalString(t.orderAmountPaise),
            'Gateway Payments (INR)': paiseToInrDecimalString(t.gatewayAmountPaise),
            'Gateway Fees & GST (INR)': paiseToInrDecimalString(t.gatewayFeePaise),
            'Bank Settlements (INR)': paiseToInrDecimalString(t.bankSettlementPaise),
            'Refunds (INR)': paiseToInrDecimalString(t.refundAmountPaise),
          }))
        );

        await recordAuditLog({
          workspaceId,
          actorId: req.user!._id,
          actorEmail: req.user!.email,
          action: 'export.csv',
          entityType: 'AnalyticsTrends',
          details: { granularity, rows: timeline.length },
          ipAddress: req.ip,
        });

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="financial-trends-${granularity}.csv"`);
        res.send(csv);
        return;
      }

      res.json({
        granularity,
        timeline,
        gatewayFeeBreakdown: gatewayFeeBreakdown.map((g) => ({
          gatewayName: g._id,
          txCount: g.txCount,
          grossVolumePaise: g.grossVolumePaise,
          feePaise: g.feePaise,
          gstPaise: g.gstPaise,
          effectiveFeePercent: computeRatePercent(g.feePaise + g.gstPaise, g.grossVolumePaise),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
