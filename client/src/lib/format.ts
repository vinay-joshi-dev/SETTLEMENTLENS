import dayjs from 'dayjs';

export function formatInrFromPaise(paise: number | undefined | null): string {
  const safe = typeof paise === 'number' && Number.isFinite(paise) ? paise : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(Math.round(safe));
  const rupees = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}₹${rupees.toLocaleString('en-IN')}.${rem}`;
}

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = dayjs(dateStr);
  return d.isValid() ? d.format('DD MMM YYYY') : '—';
}

export function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = dayjs(dateStr);
  return d.isValid() ? d.format('DD MMM YYYY, HH:mm') : '—';
}

export function formatLabel(slug: string): string {
  return slug
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
