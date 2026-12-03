'use client';

import { TransactionTablePage } from '@/components/transactions/TransactionTablePage';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatInrFromPaise } from '@/lib/format';
import { GatewayTxRecord } from '@/types';

export default function GatewayTransactionsPage() {
  return (
    <TransactionTablePage<GatewayTxRecord>
      title="Payment Gateway Records"
      subtitle="Captured gateway payments, MDR fee deductions, GST on fees, and expected settlements."
      endpoint="/gateway-transactions"
      defaultSortField="transactionDate"
      columns={[
        {
          key: 'pid',
          header: 'Gateway Payment ID',
          render: (g) => (
            <span className="font-mono font-semibold text-navy-900">{g.gatewayPaymentId}</span>
          ),
        },
        {
          key: 'orderId',
          header: 'Order ID',
          render: (g) => <span className="font-mono">{g.orderId ?? '—'}</span>,
        },
        {
          key: 'utr',
          header: 'UTR',
          render: (g) => <span className="font-mono text-slate-600">{g.utr ?? '—'}</span>,
        },
        { key: 'gateway', header: 'Gateway', render: (g) => g.gatewayName },
        { key: 'date', header: 'Tx Date', render: (g) => formatDate(g.transactionDate) },
        {
          key: 'gross',
          header: 'Gross',
          align: 'right',
          render: (g) => formatInrFromPaise(g.grossAmountPaise),
        },
        {
          key: 'fees',
          header: 'Fee + GST',
          align: 'right',
          render: (g) => formatInrFromPaise(g.gatewayFeePaise + g.gstOnFeePaise),
        },
        {
          key: 'net',
          header: 'Expected Net',
          align: 'right',
          render: (g) => (
            <span className="font-semibold text-navy-900">
              {formatInrFromPaise(g.netSettlementExpectedPaise)}
            </span>
          ),
        },
        { key: 'status', header: 'Status', render: (g) => <StatusBadge status={g.status} /> },
      ]}
      drawerTitle={(g) => `Gateway ${g.gatewayPaymentId}`}
      renderDrawerDetails={(g) => (
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">Order ID</span>
            <p className="font-mono font-medium">{g.orderId ?? '—'}</p>
          </div>
          <div>
            <span className="text-slate-500">UTR Reference</span>
            <p className="font-mono font-medium">{g.utr ?? '—'}</p>
          </div>
          <div>
            <span className="text-slate-500">Gross Captured</span>
            <p className="font-medium tabular-nums">{formatInrFromPaise(g.grossAmountPaise)}</p>
          </div>
          <div>
            <span className="text-slate-500">Gateway Fee</span>
            <p className="font-medium tabular-nums">{formatInrFromPaise(g.gatewayFeePaise)}</p>
          </div>
          <div>
            <span className="text-slate-500">GST on Fee</span>
            <p className="font-medium tabular-nums">{formatInrFromPaise(g.gstOnFeePaise)}</p>
          </div>
          <div>
            <span className="text-slate-500">Expected Net Settlement</span>
            <p className="font-semibold tabular-nums text-navy-900">
              {formatInrFromPaise(g.netSettlementExpectedPaise)}
            </p>
          </div>
        </div>
      )}
    />
  );
}
