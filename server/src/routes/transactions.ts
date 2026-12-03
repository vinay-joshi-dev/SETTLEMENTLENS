import { Router, Response } from 'express';
import { FilterQuery, Model } from 'mongoose';
import { AuthenticatedRequest, requireAuth, requireWorkspace } from '../middleware/auth';
import { BankTransaction } from '../models/BankTransaction';
import { GatewayTransaction } from '../models/GatewayTransaction';
import { Order } from '../models/Order';
import { Refund } from '../models/Refund';
import { recordAuditLog } from '../services/auditService';
import { buildCsv } from '../utils/csvExport';
import { toIsoDateKey } from '../utils/date';
import { paiseToInrDecimalString } from '../utils/money';

const router = Router();

function buildDateRangeFilter(from?: string, to?: string): Record<string, Date> | undefined {
  const range: Record<string, Date> = {};
  if (from) {
    const d = new Date(from);
    if (!Number.isNaN(d.getTime())) range.$gte = d;
  }
  if (to) {
    const d = new Date(to);
    if (!Number.isNaN(d.getTime())) {
      d.setUTCHours(23, 59, 59, 999);
      range.$lte = d;
    }
  }
  return Object.keys(range).length > 0 ? range : undefined;
}

async function handlePaginatedTransactionQuery<T>(
  req: AuthenticatedRequest,
  res: Response,
  model: Model<T>,
  dateField: string,
  searchFields: string[],
  exportEntityName: string,
  csvHeaders: string[],
  csvMapper: (doc: T) => Record<string, unknown>
) {
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
  const skip = (page - 1) * limit;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const reconciliationStatus =
    typeof req.query.reconciliationStatus === 'string'
      ? req.query.reconciliationStatus.trim()
      : '';
  const sortField = typeof req.query.sortBy === 'string' ? req.query.sortBy : dateField;
  const sortDir = req.query.sortOrder === 'asc' ? 1 : -1;

  const filter: Record<string, unknown> = { workspaceId: req.workspace!._id };

  const dateRange = buildDateRangeFilter(
    req.query.from as string | undefined,
    req.query.to as string | undefined
  );
  if (dateRange) {
    filter[dateField] = dateRange;
  }
  if (status && status !== 'all') {
    filter.status = status;
  }
  if (reconciliationStatus && reconciliationStatus !== 'all') {
    filter.reconciliationStatus = reconciliationStatus;
  }
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = searchFields.map((field) => ({ [field]: { $regex: escaped, $options: 'i' } }));
  }

  if (req.query.export === 'csv') {
    const allDocs = await model
      .find(filter as FilterQuery<T>)
      .sort({ [sortField]: sortDir })
      .limit(5000);
    const csv = buildCsv(csvHeaders, allDocs.map(csvMapper));

    await recordAuditLog({
      workspaceId: req.workspace!._id,
      actorId: req.user!._id,
      actorEmail: req.user!.email,
      action: 'export.csv',
      entityType: exportEntityName,
      details: { count: allDocs.length },
      ipAddress: req.ip,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${exportEntityName}.csv"`);
    res.send(csv);
    return;
  }

  const [items, total] = await Promise.all([
    model
      .find(filter as FilterQuery<T>)
      .sort({ [sortField]: sortDir })
      .skip(skip)
      .limit(limit),
    model.countDocuments(filter as FilterQuery<T>),
  ]);

  res.json({
    items,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

router.get('/orders', requireAuth, requireWorkspace('viewer'), async (req: AuthenticatedRequest, res, next) => {
  try {
    await handlePaginatedTransactionQuery(
      req,
      res,
      Order,
      'orderDate',
      ['orderId', 'customerName', 'customerEmail', 'paymentMethod'],
      'orders',
      [
        'Order ID',
        'Order Date',
        'Customer Name',
        'Customer Email',
        'Gross Amount (INR)',
        'Discount (INR)',
        'Tax (INR)',
        'Net Order Amount (INR)',
        'Payment Method',
        'Status',
        'Reconciliation Status',
      ],
      (o) => ({
        'Order ID': o.orderId,
        'Order Date': toIsoDateKey(o.orderDate),
        'Customer Name': o.customerName ?? '',
        'Customer Email': o.customerEmail ?? '',
        'Gross Amount (INR)': paiseToInrDecimalString(o.grossAmountPaise),
        'Discount (INR)': paiseToInrDecimalString(o.discountPaise),
        'Tax (INR)': paiseToInrDecimalString(o.taxPaise),
        'Net Order Amount (INR)': paiseToInrDecimalString(o.netOrderAmountPaise),
        'Payment Method': o.paymentMethod ?? '',
        Status: o.status,
        'Reconciliation Status': o.reconciliationStatus,
      })
    );
  } catch (err) {
    next(err);
  }
});

router.get(
  '/gateway-transactions',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      await handlePaginatedTransactionQuery(
        req,
        res,
        GatewayTransaction,
        'transactionDate',
        ['gatewayPaymentId', 'orderId', 'utr', 'gatewayName'],
        'gateway-transactions',
        [
          'Gateway Payment ID',
          'Order ID',
          'UTR',
          'Gateway',
          'Transaction Date',
          'Gross Amount (INR)',
          'Gateway Fee (INR)',
          'GST on Fee (INR)',
          'Expected Net Settlement (INR)',
          'Status',
          'Reconciliation Status',
        ],
        (g) => ({
          'Gateway Payment ID': g.gatewayPaymentId,
          'Order ID': g.orderId ?? '',
          UTR: g.utr ?? '',
          Gateway: g.gatewayName,
          'Transaction Date': toIsoDateKey(g.transactionDate),
          'Gross Amount (INR)': paiseToInrDecimalString(g.grossAmountPaise),
          'Gateway Fee (INR)': paiseToInrDecimalString(g.gatewayFeePaise),
          'GST on Fee (INR)': paiseToInrDecimalString(g.gstOnFeePaise),
          'Expected Net Settlement (INR)': paiseToInrDecimalString(g.netSettlementExpectedPaise),
          Status: g.status,
          'Reconciliation Status': g.reconciliationStatus,
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/bank-transactions',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      await handlePaginatedTransactionQuery(
        req,
        res,
        BankTransaction,
        'valueDate',
        ['bankReference', 'utr', 'description', 'bankAccount'],
        'bank-transactions',
        [
          'Bank Reference',
          'UTR',
          'Value Date',
          'Description',
          'Credit Amount (INR)',
          'Debit Amount (INR)',
          'Net Amount (INR)',
          'Bank Account',
          'Reconciliation Status',
        ],
        (b) => ({
          'Bank Reference': b.bankReference,
          UTR: b.utr ?? '',
          'Value Date': toIsoDateKey(b.valueDate),
          Description: b.description,
          'Credit Amount (INR)': paiseToInrDecimalString(b.creditAmountPaise),
          'Debit Amount (INR)': paiseToInrDecimalString(b.debitAmountPaise),
          'Net Amount (INR)': paiseToInrDecimalString(b.netAmountPaise),
          'Bank Account': b.bankAccount ?? '',
          'Reconciliation Status': b.reconciliationStatus,
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get('/refunds', requireAuth, requireWorkspace('viewer'), async (req: AuthenticatedRequest, res, next) => {
  try {
    await handlePaginatedTransactionQuery(
      req,
      res,
      Refund,
      'refundDate',
      ['refundId', 'orderId', 'gatewayPaymentId', 'utr', 'reason'],
      'refunds',
      [
        'Refund ID',
        'Order ID',
        'Gateway Payment ID',
        'UTR',
        'Refund Date',
        'Refund Amount (INR)',
        'Reason',
        'Status',
        'Reconciliation Status',
      ],
      (r) => ({
        'Refund ID': r.refundId,
        'Order ID': r.orderId ?? '',
        'Gateway Payment ID': r.gatewayPaymentId ?? '',
        UTR: r.utr ?? '',
        'Refund Date': toIsoDateKey(r.refundDate),
        'Refund Amount (INR)': paiseToInrDecimalString(r.refundAmountPaise),
        Reason: r.reason ?? '',
        Status: r.status,
        'Reconciliation Status': r.reconciliationStatus,
      })
    );
  } catch (err) {
    next(err);
  }
});

export default router;
