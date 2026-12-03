import * as XLSX from 'xlsx';
import {
  detectColumnMapping,
  parseUploadedBuffer,
  validateAndNormalizeRows,
} from '../services/importParser';
import { parseFlexibleDate } from '../utils/date';
import { formatPaiseToInr, paiseToInrDecimalString, parseAmountToPaise } from '../utils/money';

describe('Monetary & Date Normalization', () => {
  test('parseAmountToPaise handles INR strings without floating-point drift', () => {
    expect(parseAmountToPaise('1,299.50')).toBe(129950);
    expect(parseAmountToPaise('₹499')).toBe(49900);
    expect(parseAmountToPaise('19.99')).toBe(1999);
    expect(parseAmountToPaise(100.25)).toBe(10025);
    expect(parseAmountToPaise('(250.75)')).toBe(-25075);
    expect(parseAmountToPaise('invalid')).toBeNull();
    expect(paiseToInrDecimalString(129950)).toBe('1299.50');
    expect(formatPaiseToInr(129950)).toBe('₹1,299.50');
  });

  test('parseFlexibleDate parses ISO, Indian DD-MM-YYYY, and Excel serial dates', () => {
    const iso = parseFlexibleDate('2026-11-10');
    expect(iso?.toISOString().slice(0, 10)).toBe('2026-11-10');

    const dmy = parseFlexibleDate('10-11-2026');
    expect(dmy?.toISOString().slice(0, 10)).toBe('2026-11-10');

    const slash = parseFlexibleDate('10/11/2026');
    expect(slash?.toISOString().slice(0, 10)).toBe('2026-11-10');

    // Excel serial 46336 = 2026-11-10
    const excel = parseFlexibleDate(46336);
    expect(excel?.toISOString().slice(0, 10)).toBe('2026-11-10');

    expect(parseFlexibleDate('not-a-date')).toBeNull();
  });
});

describe('CSV & Excel Parsing + Column Mapping', () => {
  test('parses CSV buffer, detects mapping, and reports invalid/duplicate rows', () => {
    const csv = [
      'Order No,Date,Amount,Customer',
      'ORD-101,2026-11-10,1500.00,Aarav',
      'ORD-101,2026-11-10,1500.00,Aarav', // duplicate row
      'ORD-102,bad-date,500.00,Priya', // invalid date
      'ORD-103,2026-11-11,-50,Rohan', // negative amount
    ].join('\n');

    const parsed = parseUploadedBuffer(Buffer.from(csv, 'utf8'), 'orders.csv', 'orders');
    expect(parsed.fileFormat).toBe('csv');
    expect(parsed.headers).toEqual(['Order No', 'Date', 'Amount', 'Customer']);

    const mapping = detectColumnMapping(parsed.headers, 'orders');
    expect(mapping.orderId).toBe('Order No');
    expect(mapping.orderDate).toBe('Date');
    expect(mapping.grossAmount).toBe('Amount');

    const validated = validateAndNormalizeRows('orders', parsed.rows, mapping);
    expect(validated.validRecords).toHaveLength(1);
    expect(validated.duplicateInFileCount).toBe(1);
    expect(validated.errors).toHaveLength(3);
  });

  test('parses XLSX Excel workbook buffer', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([
      { payment_id: 'pay_001', order_id: 'ORD-500', transaction_date: '2026-11-15', amount: 2400.5, fee: 48.01 },
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Gateway');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const parsed = parseUploadedBuffer(buf, 'gateway.xlsx', 'gateway');
    expect(parsed.fileFormat).toBe('xlsx');
    expect(parsed.rows).toHaveLength(1);
    const validated = validateAndNormalizeRows('gateway', parsed.rows, parsed.suggestedMapping);
    expect(validated.errors).toHaveLength(0);
    expect(validated.validRecords).toHaveLength(1);
  });
});
