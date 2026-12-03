'use client';

import { TransactionTablePage } from '@/components/transactions/TransactionTablePage';
import { StatusBadge } from '@/components/ui/badge';
import { formatDate, formatInrFromPaise } from '@/lib/format';
import { OrderRecord } from '@/types';

export default function OrdersPage() {
  return (
    <TransactionTablePage<OrderRecord>
      title="Orders Ledger"
      subtitle="Imported e-commerce order records with gross, discount, tax, and net payable amounts."
      endpoint="/orders"
      defaultSortField="orderDate"
      columns={[
        {
          key: 'orderId',
          header: 'Order ID',
          render: (o) => <span className="font-mono font-semibold text-navy-900">{o.orderId}</span>,
        },
        { key: 'orderDate', header: 'Date', render: (o) => formatDate(o.orderDate) },
        { key: 'customer', header: 'Customer', render: (o) => o.customerName ?? '—' },
        { key: 'method', header: 'Method', render: (o) => o.paymentMethod ?? '—' },
        {
          key: 'gross',
          header: 'Gross',
          align: 'right',
          render: (o) => formatInrFromPaise(o.grossAmountPaise),
        },
        {
          key: 'net',
          header: 'Net Payable',
          align: 'right',
          render: (o) => (
            <span className="font-semibold text-navy-900">
              {formatInrFromPaise(o.netOrderAmountPaise)}
            </span>
          ),
        },
        { key: 'status', header: 'Order Status', render: (o) => <StatusBadge status={o.status} /> },
      ]}
      drawerTitle={(o) => `Order ${o.orderId}`}
      renderDrawerDetails={(o) => (
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">Order Date</span>
            <p className="font-medium text-navy-900">{formatDate(o.orderDate)}</p>
          </div>
          <div>
            <span className="text-slate-500">Customer</span>
            <p className="font-medium text-navy-900">{o.customerName ?? '—'}</p>
          </div>
          <div>
            <span className="text-slate-500">Gross Amount</span>
            <p className="font-medium tabular-nums">{formatInrFromPaise(o.grossAmountPaise)}</p>
          </div>
          <div>
            <span className="text-slate-500">Discount</span>
            <p className="font-medium tabular-nums">{formatInrFromPaise(o.discountPaise)}</p>
          </div>
          <div>
            <span className="text-slate-500">Tax</span>
            <p className="font-medium tabular-nums">{formatInrFromPaise(o.taxPaise)}</p>
          </div>
          <div>
            <span className="text-slate-500">Net Order Amount</span>
            <p className="font-semibold tabular-nums text-navy-900">
              {formatInrFromPaise(o.netOrderAmountPaise)}
            </p>
          </div>
        </div>
      )}
    />
  );
}
