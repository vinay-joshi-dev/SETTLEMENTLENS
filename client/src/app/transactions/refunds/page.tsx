'use client';

import { TransactionTablePage } from '@/components/transactions/TransactionTablePage';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatInrFromPaise } from '@/lib/format';
import { RefundRecord } from '@/types';

export default function RefundsPage() {
  return (
    <TransactionTablePage<RefundRecord>
      title="Refunds"
      subtitle="Customer refund records reconciled against original orders and gateway payments."
      endpoint="/refunds"
      defaultSortField="refundDate"
      columns={[
        {
          key: 'rid',
          header: 'Refund ID',
          render: (r) => <span className="font-mono font-semibold text-navy-900">{r.refundId}</span>,
        },
        {
          key: 'orderId',
          header: 'Order ID',
          render: (r) => <span className="font-mono">{r.orderId ?? '—'}</span>,
        },
        {
          key: 'pid',
          header: 'Gateway Payment ID',
          render: (r) => <span className="font-mono text-slate-600">{r.gatewayPaymentId ?? '—'}</span>,
        },
        { key: 'date', header: 'Refund Date', render: (r) => formatDate(r.refundDate) },
        {
          key: 'amount',
          header: 'Refund Amount',
          align: 'right',
          render: (r) => (
            <span className="font-semibold text-rose-700">
              {formatInrFromPaise(r.refundAmountPaise)}
            </span>
          ),
        },
        { key: 'reason', header: 'Reason', render: (r) => r.reason ?? '—' },
        { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
      ]}
      drawerTitle={(r) => `Refund ${r.refundId}`}
      renderDrawerDetails={(r) => (
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">Order ID</span>
            <p className="font-mono font-medium">{r.orderId ?? '—'}</p>
          </div>
          <div>
            <span className="text-slate-500">Gateway Payment ID</span>
            <p className="font-mono font-medium">{r.gatewayPaymentId ?? '—'}</p>
          </div>
          <div>
            <span className="text-slate-500">Refund Amount</span>
            <p className="font-semibold tabular-nums text-rose-700">
              {formatInrFromPaise(r.refundAmountPaise)}
            </p>
          </div>
          <div>
            <span className="text-slate-500">UTR / ARN</span>
            <p className="font-mono font-medium">{r.utr ?? '—'}</p>
          </div>
          <div className="col-span-2">
            <span className="text-slate-500">Reason</span>
            <p className="mt-0.5 font-medium text-navy-900">{r.reason ?? '—'}</p>
          </div>
        </div>
      )}
    />
  );
}
