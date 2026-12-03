import * as React from 'react';
import { formatLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

type BadgeTone = 'neutral' | 'blue' | 'emerald' | 'amber' | 'rose' | 'slate';

const TONE_MAP: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  slate: 'bg-slate-50 text-slate-600 border-slate-200',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_MAP[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase();
  let tone: BadgeTone = 'neutral';
  if (['matched', 'settled', 'completed', 'resolved', 'paid', 'captured', 'processed'].includes(s)) {
    tone = 'emerald';
  } else if (['probable_match', 'under_investigation', 'partially_settled', 'partial', 'pending', 'validated'].includes(s)) {
    tone = 'amber';
  } else if (['unmatched', 'disputed', 'critical', 'high', 'failed', 'delayed'].includes(s)) {
    tone = 'rose';
  } else if (['needs_review', 'open', 'medium'].includes(s)) {
    tone = 'blue';
  } else if (['ignored', 'low', 'unreconciled'].includes(s)) {
    tone = 'slate';
  }

  return <Badge tone={tone}>{formatLabel(status)}</Badge>;
}
