'use client';

import { TransactionTablePage } from '@/components/transactions/TransactionTablePage';
import { formatDate, formatInrFromPaise } from '@/lib/format';
import { BankTxRecord } from '@/types';

export default function BankTransactionsPage() {
  return (
    <TransactionTablePage<BankTxRecord>
      title="Bank Statements"
      subtitle="Imported current account credits, debits, UTR references, and narration lines."
      endpoint="/bank-transactions"
      defaultSortField="valueDate"
      columns={[
        {
          key: 'ref',
          header: 'Bank Reference',
          render: (b) => (
            <span className="font-mono font-semibold text-navy-900">{b.bankReference}</span>
          ),
        },
        {
          key: 'utr',
          header: 'UTR',
          render: (b) => <span className="font-mono text-slate-600">{b.utr ?? '—'}</span>,
        },
        { key: 'date', header: 'Value Date', render: (b) => formatDate(b.valueDate) },
        {
          key: 'desc',
          header: 'Narration',
          render: (b) => <span className="max-w-xs truncate block">{b.description || '—'}</span>,
        },
        {
          key: 'credit',
          header: 'Credit',
          align: 'right',
          render: (b) => (
            <span className="font-semibold text-emerald-700">
              {formatInrFromPaise(b.creditAmountPaise)}
            </span>
          ),
        },
        {
          key: 'debit',
          header: 'Debit',
          align: 'right',
          render: (b) => formatInrFromPaise(b.debitAmountPaise),
        },
        { key: 'acct', header: 'Account', render: (b) => b.bankAccount ?? '—' },
      ]}
      drawerTitle={(b) => `Bank Entry ${b.bankReference}`}
      renderDrawerDetails={(b) => (
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">Value Date</span>
            <p className="font-medium">{formatDate(b.valueDate)}</p>
          </div>
          <div>
            <span className="text-slate-500">Bank Account</span>
            <p className="font-medium">{b.bankAccount ?? '—'}</p>
          </div>
          <div>
            <span className="text-slate-500">Credit Amount</span>
            <p className="font-semibold tabular-nums text-emerald-700">
              {formatInrFromPaise(b.creditAmountPaise)}
            </p>
          </div>
          <div>
            <span className="text-slate-500">Debit Amount</span>
            <p className="font-medium tabular-nums">{formatInrFromPaise(b.debitAmountPaise)}</p>
          </div>
          <div className="col-span-2">
            <span className="text-slate-500">Narration</span>
            <p className="mt-0.5 font-medium text-navy-900">{b.description || '—'}</p>
          </div>
        </div>
      )}
    />
  );
}
