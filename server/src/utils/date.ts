import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import utc from 'dayjs/plugin/utc';

dayjs.extend(customParseFormat);
dayjs.extend(utc);

const SUPPORTED_FORMATS = [
  'YYYY-MM-DD',
  'YYYY-MM-DDTHH:mm:ssZ',
  'YYYY-MM-DDTHH:mm:ss.SSSZ',
  'YYYY-MM-DD HH:mm:ss',
  'DD-MM-YYYY',
  'DD/MM/YYYY',
  'DD-MM-YYYY HH:mm:ss',
  'DD/MM/YYYY HH:mm:ss',
  'MM/DD/YYYY',
  'YYYY/MM/DD',
  'DD MMM YYYY',
  'DD-MMM-YYYY',
];

/**
 * Parses common CSV/Excel date representations (including Excel serial dates) into UTC Date.
 */
export function parseFlexibleDate(input: unknown): Date | null {
  if (input === null || input === undefined || input === '') return null;

  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : input;
  }

  // Excel serial number (days since 1899-12-30)
  if (typeof input === 'number' && Number.isFinite(input) && input > 20000 && input < 80000) {
    const excelEpochMs = Date.UTC(1899, 11, 30);
    const ms = excelEpochMs + Math.round(input * 86400000);
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;

    // Numeric string representing Excel serial
    if (/^\d{5}(\.\d+)?$/.test(trimmed)) {
      return parseFlexibleDate(Number(trimmed));
    }

    for (const fmt of SUPPORTED_FORMATS) {
      const parsed = dayjs.utc(trimmed, fmt, true);
      if (parsed.isValid()) {
        return parsed.toDate();
      }
    }

    const fallback = dayjs.utc(trimmed);
    if (fallback.isValid() && fallback.year() >= 2000 && fallback.year() <= 2100) {
      return fallback.toDate();
    }
  }

  return null;
}

export function daysBetween(a: Date, b: Date): number {
  const startA = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const startB = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  return Math.round((startB - startA) / 86400000);
}

export function addDaysUtc(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86400000);
}

export function toIsoDateKey(date: Date): string {
  return dayjs.utc(date).format('YYYY-MM-DD');
}
