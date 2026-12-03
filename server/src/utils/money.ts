/**
 * Decimal-safe monetary utilities operating strictly in integer minor units (paise).
 * 1 INR = 100 paise.
 */

const CURRENCY_SYMBOL_RE = /[₹$,\s]/g;
const NUMERIC_DECIMAL_RE = /^([+-])?(\d+)(?:\.(\d+))?$/;

/**
 * Parses a numeric or formatted currency string into integer paise without floating-point drift.
 * Examples: "1,299.50" -> 129950, "₹499" -> 49900, 100.25 -> 10025
 */
export function parseAmountToPaise(input: unknown): number | null {
  if (input === null || input === undefined) {
    return null;
  }

  let raw: string;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    raw = input.toFixed(2);
  } else if (typeof input === 'string') {
    raw = input.trim().replace(CURRENCY_SYMBOL_RE, '');
    if (raw.startsWith('(') && raw.endsWith(')')) {
      raw = `-${raw.slice(1, -1)}`;
    }
  } else {
    return null;
  }

  if (!raw) return null;

  const match = NUMERIC_DECIMAL_RE.exec(raw);
  if (!match) return null;

  const sign = match[1] === '-' ? -1 : 1;
  const wholePart = BigInt(match[2]);
  const fracRaw = match[3] ?? '';

  // Pad or round to 2 decimal places strictly using integer math
  const padded = (fracRaw + '000').slice(0, 3);
  const twoDigits = Number(padded.slice(0, 2));
  const thirdDigit = Number(padded.slice(2, 3));
  const roundedFrac = thirdDigit >= 5 ? twoDigits + 1 : twoDigits;

  const totalPaise = wholePart * 100n + BigInt(roundedFrac);
  const signed = sign < 0 ? -totalPaise : totalPaise;

  if (signed > BigInt(Number.MAX_SAFE_INTEGER) || signed < BigInt(Number.MIN_SAFE_INTEGER)) {
    return null;
  }

  return Number(signed);
}

/**
 * Converts integer paise to INR string with 2 decimal places (e.g. 129950 -> "1299.50").
 */
export function paiseToInrDecimalString(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${rupees}.${String(rem).padStart(2, '0')}`;
}

/**
 * Formats integer paise in Indian Rupee notation (e.g. 129950 -> "₹1,299.50").
 */
export function formatPaiseToInr(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  const formattedRupees = rupees.toLocaleString('en-IN');
  return `${sign}₹${formattedRupees}.${rem}`;
}

/**
 * Computes basis-point percentage of an integer paise amount (e.g. 200 bps = 2.00%).
 */
export function applyBasisPoints(paise: number, basisPoints: number): number {
  return Math.round((paise * basisPoints) / 10000);
}

/**
 * Calculates percentage ratio (0-100) rounded to 2 decimals from integer counts/paise.
 */
export function computeRatePercent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator * 10000) / denominator) / 100;
}
