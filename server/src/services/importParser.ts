import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { IImportValidationError, ImportSourceType } from '../models/ImportJob';
import { parseFlexibleDate } from '../utils/date';
import { parseAmountToPaise } from '../utils/money';

export interface ParsedFileResult {
  fileFormat: 'csv' | 'xlsx';
  headers: string[];
  rows: Array<Record<string, unknown>>;
  suggestedMapping: Record<string, string>;
}

export interface TargetFieldSpec {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
}

export const SOURCE_FIELD_SPECS: Record<ImportSourceType, TargetFieldSpec[]> = {
  orders: [
    { key: 'orderId', label: 'Order ID', required: true, aliases: ['order_id', 'orderid', 'order_no', 'order_number', 'id'] },
    { key: 'orderDate', label: 'Order Date', required: true, aliases: ['order_date', 'date', 'created_at', 'order_time'] },
    { key: 'grossAmount', label: 'Gross Amount', required: true, aliases: ['gross_amount', 'amount', 'total_amount', 'order_amount', 'total'] },
    { key: 'discount', label: 'Discount', required: false, aliases: ['discount', 'discount_amount'] },
    { key: 'tax', label: 'Tax', required: false, aliases: ['tax', 'gst', 'tax_amount'] },
    { key: 'netAmount', label: 'Net Order Amount', required: false, aliases: ['net_amount', 'net_order_amount', 'payable_amount'] },
    { key: 'customerName', label: 'Customer Name', required: false, aliases: ['customer_name', 'customer', 'buyer_name', 'name'] },
    { key: 'customerEmail', label: 'Customer Email', required: false, aliases: ['customer_email', 'email'] },
    { key: 'paymentMethod', label: 'Payment Method', required: false, aliases: ['payment_method', 'method', 'payment_mode'] },
    { key: 'status', label: 'Order Status', required: false, aliases: ['status', 'order_status'] },
  ],
  gateway: [
    { key: 'gatewayPaymentId', label: 'Gateway Payment ID', required: true, aliases: ['gateway_payment_id', 'payment_id', 'txn_id', 'transaction_id', 'razorpay_payment_id'] },
    { key: 'orderId', label: 'Order ID', required: false, aliases: ['order_id', 'orderid', 'merchant_order_id', 'receipt'] },
    { key: 'utr', label: 'UTR / Settlement Ref', required: false, aliases: ['utr', 'settlement_utr', 'rrn', 'settlement_ref', 'bank_ref'] },
    { key: 'gatewayName', label: 'Gateway Name', required: false, aliases: ['gateway_name', 'gateway', 'provider'] },
    { key: 'transactionDate', label: 'Transaction Date', required: true, aliases: ['transaction_date', 'payment_date', 'created_at', 'date'] },
    { key: 'settlementDate', label: 'Settlement Date', required: false, aliases: ['settlement_date', 'settled_at'] },
    { key: 'grossAmount', label: 'Payment Amount', required: true, aliases: ['gross_amount', 'amount', 'payment_amount', 'captured_amount'] },
    { key: 'gatewayFee', label: 'Gateway Fee', required: false, aliases: ['gateway_fee', 'fee', 'mdr', 'commission'] },
    { key: 'gstOnFee', label: 'GST on Fee', required: false, aliases: ['gst_on_fee', 'fee_tax', 'gst', 'tax'] },
    { key: 'netSettlementExpected', label: 'Net Settlement Amount', required: false, aliases: ['net_settlement', 'net_amount', 'settled_amount', 'net_settlement_expected'] },
    { key: 'paymentMethod', label: 'Payment Method', required: false, aliases: ['payment_method', 'method', 'instrument'] },
    { key: 'status', label: 'Status', required: false, aliases: ['status', 'payment_status'] },
  ],
  bank: [
    { key: 'bankReference', label: 'Bank Reference / UTR', required: true, aliases: ['bank_reference', 'utr', 'reference', 'ref_no', 'transaction_ref'] },
    { key: 'utr', label: 'UTR', required: false, aliases: ['utr', 'utr_no', 'rrn'] },
    { key: 'valueDate', label: 'Value Date', required: true, aliases: ['value_date', 'date', 'posting_date', 'transaction_date'] },
    { key: 'description', label: 'Description / Narration', required: false, aliases: ['description', 'narration', 'particulars', 'remarks'] },
    { key: 'creditAmount', label: 'Credit Amount', required: false, aliases: ['credit_amount', 'credit', 'cr_amount', 'deposit'] },
    { key: 'debitAmount', label: 'Debit Amount', required: false, aliases: ['debit_amount', 'debit', 'dr_amount', 'withdrawal'] },
    { key: 'netAmount', label: 'Amount (Net)', required: false, aliases: ['amount', 'net_amount'] },
    { key: 'bankAccount', label: 'Bank Account', required: false, aliases: ['bank_account', 'account_no', 'account'] },
  ],
  refunds: [
    { key: 'refundId', label: 'Refund ID', required: true, aliases: ['refund_id', 'refund_no', 'id'] },
    { key: 'orderId', label: 'Order ID', required: false, aliases: ['order_id', 'orderid'] },
    { key: 'gatewayPaymentId', label: 'Gateway Payment ID', required: false, aliases: ['gateway_payment_id', 'payment_id', 'txn_id'] },
    { key: 'utr', label: 'UTR / Refund Ref', required: false, aliases: ['utr', 'arn', 'refund_ref'] },
    { key: 'refundDate', label: 'Refund Date', required: true, aliases: ['refund_date', 'date', 'created_at'] },
    { key: 'refundAmount', label: 'Refund Amount', required: true, aliases: ['refund_amount', 'amount'] },
    { key: 'reason', label: 'Reason', required: false, aliases: ['reason', 'refund_reason', 'notes'] },
    { key: 'status', label: 'Status', required: false, aliases: ['status', 'refund_status'] },
  ],
};

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function detectColumnMapping(headers: string[], sourceType: ImportSourceType): Record<string, string> {
  const specs = SOURCE_FIELD_SPECS[sourceType];
  const mapping: Record<string, string> = {};
  const normalizedHeaders = headers.map((h) => ({ original: h, norm: normalizeHeader(h) }));

  for (const spec of specs) {
    const exactMatch = normalizedHeaders.find(
      (h) => h.norm === normalizeHeader(spec.key) || spec.aliases.includes(h.norm)
    );
    if (exactMatch) {
      mapping[spec.key] = exactMatch.original;
    }
  }

  return mapping;
}

export function parseUploadedBuffer(
  buffer: Buffer,
  filename: string,
  sourceType: ImportSourceType
): ParsedFileResult {
  const lower = filename.toLowerCase();
  let fileFormat: 'csv' | 'xlsx';
  let headers: string[] = [];
  let rows: Array<Record<string, unknown>> = [];

  if (lower.endsWith('.csv')) {
    fileFormat = 'csv';
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    if (!text.trim()) {
      throw new Error('Uploaded CSV file is empty');
    }
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
    });
    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new Error(`CSV parse error: ${parsed.errors[0].message}`);
    }
    headers = parsed.meta.fields?.filter(Boolean) ?? [];
    rows = parsed.data;
  } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    fileFormat = 'xlsx';
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('Excel workbook contains no sheets');
    }
    const sheet = workbook.Sheets[firstSheetName];
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: true,
    });
    if (jsonRows.length === 0) {
      throw new Error('Uploaded Excel sheet contains no data rows');
    }
    headers = Object.keys(jsonRows[0]).map((h) => h.trim());
    rows = jsonRows;
  } else {
    throw new Error('Unsupported file format. Only CSV and XLSX files are allowed.');
  }

  if (headers.length === 0 || rows.length === 0) {
    throw new Error('File contains no parseable headers or rows');
  }

  const suggestedMapping = detectColumnMapping(headers, sourceType);

  return {
    fileFormat,
    headers,
    rows,
    suggestedMapping,
  };
}

export interface NormalizedOrderRow {
  orderId: string;
  orderDate: Date;
  grossAmountPaise: number;
  discountPaise: number;
  taxPaise: number;
  netOrderAmountPaise: number;
  customerName?: string;
  customerEmail?: string;
  paymentMethod?: string;
  status: string;
  rawRow: Record<string, string>;
}

export interface NormalizedGatewayRow {
  gatewayPaymentId: string;
  orderId?: string;
  utr?: string;
  gatewayName: string;
  transactionDate: Date;
  settlementDate?: Date;
  grossAmountPaise: number;
  gatewayFeePaise: number;
  gstOnFeePaise: number;
  netSettlementExpectedPaise: number;
  paymentMethod?: string;
  status: string;
  rawRow: Record<string, string>;
}

export interface NormalizedBankRow {
  bankReference: string;
  utr?: string;
  valueDate: Date;
  description: string;
  creditAmountPaise: number;
  debitAmountPaise: number;
  netAmountPaise: number;
  bankAccount?: string;
  rawRow: Record<string, string>;
}

export interface NormalizedRefundRow {
  refundId: string;
  orderId?: string;
  gatewayPaymentId?: string;
  utr?: string;
  refundDate: Date;
  refundAmountPaise: number;
  reason?: string;
  status: string;
  rawRow: Record<string, string>;
}

export type NormalizedRow =
  | NormalizedOrderRow
  | NormalizedGatewayRow
  | NormalizedBankRow
  | NormalizedRefundRow;

export interface RowValidationResult {
  validRecords: NormalizedRow[];
  errors: IImportValidationError[];
  duplicateInFileCount: number;
}

function getMappedValue(
  row: Record<string, unknown>,
  mapping: Record<string, string>,
  targetKey: string
): unknown {
  const sourceCol = mapping[targetKey];
  if (!sourceCol) return undefined;
  return row[sourceCol];
}

function stringifyRawRow(row: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = v === null || v === undefined ? '' : String(v);
  }
  return out;
}

function readOptionalString(val: unknown): string | undefined {
  if (val === null || val === undefined) return undefined;
  const s = String(val).trim();
  return s.length > 0 ? s : undefined;
}

export function validateAndNormalizeRows(
  sourceType: ImportSourceType,
  rows: Array<Record<string, unknown>>,
  mapping: Record<string, string>
): RowValidationResult {
  const errors: IImportValidationError[] = [];
  const validRecords: NormalizedRow[] = [];
  const seenRowSignatures = new Set<string>();
  let duplicateInFileCount = 0;

  // Check required column mappings exist
  const specs = SOURCE_FIELD_SPECS[sourceType];
  for (const spec of specs) {
    if (spec.required && !mapping[spec.key]) {
      errors.push({
        rowNumber: 0,
        field: spec.key,
        message: `Required column "${spec.label}" is not mapped`,
      });
    }
  }
  if (errors.length > 0) {
    return { validRecords: [], errors, duplicateInFileCount: 0 };
  }

  rows.forEach((row, idx) => {
    const rowNumber = idx + 1;
    const rawRow = stringifyRawRow(row);
    const sig = JSON.stringify(rawRow);
    if (seenRowSignatures.has(sig)) {
      duplicateInFileCount += 1;
      errors.push({
        rowNumber,
        field: '_row',
        message: 'Exact duplicate row detected within uploaded file',
      });
      return;
    }
    seenRowSignatures.add(sig);

    if (sourceType === 'orders') {
      const orderId = readOptionalString(getMappedValue(row, mapping, 'orderId'));
      const orderDate = parseFlexibleDate(getMappedValue(row, mapping, 'orderDate'));
      const grossPaise = parseAmountToPaise(getMappedValue(row, mapping, 'grossAmount'));

      if (!orderId) {
        errors.push({ rowNumber, field: 'orderId', message: 'Missing Order ID' });
        return;
      }
      if (!orderDate) {
        errors.push({
          rowNumber,
          field: 'orderDate',
          message: 'Invalid or missing Order Date',
          rawValue: String(getMappedValue(row, mapping, 'orderDate') ?? ''),
        });
        return;
      }
      if (grossPaise === null || grossPaise < 0) {
        errors.push({
          rowNumber,
          field: 'grossAmount',
          message: 'Invalid or negative Gross Amount',
          rawValue: String(getMappedValue(row, mapping, 'grossAmount') ?? ''),
        });
        return;
      }

      const discountPaise = parseAmountToPaise(getMappedValue(row, mapping, 'discount')) ?? 0;
      const taxPaise = parseAmountToPaise(getMappedValue(row, mapping, 'tax')) ?? 0;
      const explicitNet = parseAmountToPaise(getMappedValue(row, mapping, 'netAmount'));
      const netOrderAmountPaise = explicitNet !== null ? explicitNet : grossPaise - discountPaise;

      validRecords.push({
        orderId,
        orderDate,
        grossAmountPaise: grossPaise,
        discountPaise,
        taxPaise,
        netOrderAmountPaise,
        customerName: readOptionalString(getMappedValue(row, mapping, 'customerName')),
        customerEmail: readOptionalString(getMappedValue(row, mapping, 'customerEmail')),
        paymentMethod: readOptionalString(getMappedValue(row, mapping, 'paymentMethod')),
        status: readOptionalString(getMappedValue(row, mapping, 'status')) ?? 'paid',
        rawRow,
      });
      return;
    }

    if (sourceType === 'gateway') {
      const gatewayPaymentId = readOptionalString(getMappedValue(row, mapping, 'gatewayPaymentId'));
      const txDate = parseFlexibleDate(getMappedValue(row, mapping, 'transactionDate'));
      const grossPaise = parseAmountToPaise(getMappedValue(row, mapping, 'grossAmount'));

      if (!gatewayPaymentId) {
        errors.push({ rowNumber, field: 'gatewayPaymentId', message: 'Missing Gateway Payment ID' });
        return;
      }
      if (!txDate) {
        errors.push({
          rowNumber,
          field: 'transactionDate',
          message: 'Invalid or missing Transaction Date',
          rawValue: String(getMappedValue(row, mapping, 'transactionDate') ?? ''),
        });
        return;
      }
      if (grossPaise === null || grossPaise < 0) {
        errors.push({
          rowNumber,
          field: 'grossAmount',
          message: 'Invalid or negative Payment Amount',
          rawValue: String(getMappedValue(row, mapping, 'grossAmount') ?? ''),
        });
        return;
      }

      const gatewayFeePaise = parseAmountToPaise(getMappedValue(row, mapping, 'gatewayFee')) ?? 0;
      const gstOnFeePaise = parseAmountToPaise(getMappedValue(row, mapping, 'gstOnFee')) ?? 0;
      const explicitNet = parseAmountToPaise(getMappedValue(row, mapping, 'netSettlementExpected'));
      const netSettlementExpectedPaise =
        explicitNet !== null ? explicitNet : grossPaise - gatewayFeePaise - gstOnFeePaise;
      const settlementDate = parseFlexibleDate(getMappedValue(row, mapping, 'settlementDate')) ?? undefined;

      validRecords.push({
        gatewayPaymentId,
        orderId: readOptionalString(getMappedValue(row, mapping, 'orderId')),
        utr: readOptionalString(getMappedValue(row, mapping, 'utr')),
        gatewayName: readOptionalString(getMappedValue(row, mapping, 'gatewayName')) ?? 'Razorpay',
        transactionDate: txDate,
        settlementDate,
        grossAmountPaise: grossPaise,
        gatewayFeePaise,
        gstOnFeePaise,
        netSettlementExpectedPaise,
        paymentMethod: readOptionalString(getMappedValue(row, mapping, 'paymentMethod')),
        status: readOptionalString(getMappedValue(row, mapping, 'status')) ?? 'captured',
        rawRow,
      });
      return;
    }

    if (sourceType === 'bank') {
      const bankReference = readOptionalString(getMappedValue(row, mapping, 'bankReference'));
      const valueDate = parseFlexibleDate(getMappedValue(row, mapping, 'valueDate'));
      const creditPaise = parseAmountToPaise(getMappedValue(row, mapping, 'creditAmount'));
      const debitPaise = parseAmountToPaise(getMappedValue(row, mapping, 'debitAmount'));
      const explicitNet = parseAmountToPaise(getMappedValue(row, mapping, 'netAmount'));

      if (!bankReference) {
        errors.push({ rowNumber, field: 'bankReference', message: 'Missing Bank Reference / UTR' });
        return;
      }
      if (!valueDate) {
        errors.push({
          rowNumber,
          field: 'valueDate',
          message: 'Invalid or missing Value Date',
          rawValue: String(getMappedValue(row, mapping, 'valueDate') ?? ''),
        });
        return;
      }

      const c = creditPaise ?? 0;
      const d = debitPaise ?? 0;
      const netAmountPaise = explicitNet !== null ? explicitNet : c - d;
      if (creditPaise === null && debitPaise === null && explicitNet === null) {
        errors.push({
          rowNumber,
          field: 'creditAmount',
          message: 'Bank row must have a valid Credit, Debit, or Net Amount',
        });
        return;
      }

      validRecords.push({
        bankReference,
        utr: readOptionalString(getMappedValue(row, mapping, 'utr')) ?? bankReference,
        valueDate,
        description: readOptionalString(getMappedValue(row, mapping, 'description')) ?? '',
        creditAmountPaise: creditPaise !== null ? creditPaise : netAmountPaise > 0 ? netAmountPaise : 0,
        debitAmountPaise: debitPaise !== null ? debitPaise : netAmountPaise < 0 ? Math.abs(netAmountPaise) : 0,
        netAmountPaise,
        bankAccount: readOptionalString(getMappedValue(row, mapping, 'bankAccount')),
        rawRow,
      });
      return;
    }

    if (sourceType === 'refunds') {
      const refundId = readOptionalString(getMappedValue(row, mapping, 'refundId'));
      const refundDate = parseFlexibleDate(getMappedValue(row, mapping, 'refundDate'));
      const refundAmountPaise = parseAmountToPaise(getMappedValue(row, mapping, 'refundAmount'));

      if (!refundId) {
        errors.push({ rowNumber, field: 'refundId', message: 'Missing Refund ID' });
        return;
      }
      if (!refundDate) {
        errors.push({
          rowNumber,
          field: 'refundDate',
          message: 'Invalid or missing Refund Date',
          rawValue: String(getMappedValue(row, mapping, 'refundDate') ?? ''),
        });
        return;
      }
      if (refundAmountPaise === null || refundAmountPaise <= 0) {
        errors.push({
          rowNumber,
          field: 'refundAmount',
          message: 'Refund Amount must be greater than zero',
          rawValue: String(getMappedValue(row, mapping, 'refundAmount') ?? ''),
        });
        return;
      }

      validRecords.push({
        refundId,
        orderId: readOptionalString(getMappedValue(row, mapping, 'orderId')),
        gatewayPaymentId: readOptionalString(getMappedValue(row, mapping, 'gatewayPaymentId')),
        utr: readOptionalString(getMappedValue(row, mapping, 'utr')),
        refundDate,
        refundAmountPaise,
        reason: readOptionalString(getMappedValue(row, mapping, 'reason')),
        status: readOptionalString(getMappedValue(row, mapping, 'status')) ?? 'processed',
        rawRow,
      });
    }
  });

  return { validRecords, errors, duplicateInFileCount };
}
