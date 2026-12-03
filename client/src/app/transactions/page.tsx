'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CreditCard, Landmark, RotateCcw, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { StatusBadge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { LoadingState, PaginationBar } from '@/components/ui/states';
import { apiRequest } from '@/lib/api';
import { formatDate, formatInrFromPaise, formatLabel } from '@/lib/format';
import { AnalyticsOverviewResponse, PaginatedResponse, ReconciliationMatchRecord } from '@/types';

export default function AllTransactionsHubPage() {
  const { activeWorkspace } = useAuth();
  const wsId = activeWorkspace?.id;
  const [statusFilter, setStatusFilter] = useState<'all' | 'matched' | 'unmatched'>('all');
  const [page, setPage] = useState(1);

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview', wsId],
    queryFn: () => apiRequest<AnalyticsOverviewResponse>('/analytics/overview'),
    enabled: Boolean(wsId),
  });

  const matchesQuery = useQuery({
    queryKey: ['matches-hub', wsId, statusFilter, page],
    queryFn: () =>
      apiRequest<PaginatedResponse<ReconciliationMatchRecord>>(
        `/reconciliation/matches?page=${page}&limit=15&matchStatus=${statusFilter}`
      ),
    enabled: Boolean(wsId),
  });

  const counts = overviewQuery.data?.kpis.recordCounts;

  return (
    <AppShell
      title="Transaction Ledgers"
      subtitle="Navigate source ledgers or filter matched vs unmatched reconciliation pipelines."
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              href: '/transactions/orders',
              title: 'Orders Ledger',
              count: counts?.orders ?? 0,
              icon: ShoppingBag,
              desc: 'Gross, discount, tax & net order value',
            },
            {
              href: '/transactions/gateway',
              title: 'Gateway Transactions',
              count: counts?.gateway ?? 0,
              icon: CreditCard,
              desc: 'Captured payments, MDR fees & GST',
            },
            {
              href: '/transactions/bank',
              title: 'Bank Statements',
              count: counts?.bank ?? 0,
              icon: Landmark,
              desc: 'NEFT/IMPS credits, UTR & narrations',
            },
            {
              href: '/transactions/refunds',
              title: 'Refunds',
              count: counts?.refunds ?? 0,
              icon: RotateCcw,
              desc: 'Customer refunds & ARN tracking',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href}>
                <Card className="h-full transition-colors hover:border-blue-300">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <Icon className="h-4 w-4 text-blue-600" />
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                    <p className="mt-3 text-sm font-semibold text-navy-900">{item.title}</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums text-navy-900">{item.count}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{item.desc}</p>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Matched &amp; Unmatched Transactions View</CardTitle>
              <CardDescription>
                Quick filter across reconciled chains and unattributed records
              </CardDescription>
            </div>
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | 'matched' | 'unmatched');
                setPage(1);
              }}
              className="w-48"
            >
              <option value="all">All Statuses</option>
              <option value="matched">Matched Transactions</option>
              <option value="unmatched">Unmatched Transactions</option>
            </Select>
          </CardHeader>
          <CardContent className="p-0">
            {matchesQuery.isLoading ? (
              <div className="p-6">
                <LoadingState />
              </div>
            ) : (matchesQuery.data?.items.length ?? 0) === 0 ? (
              <p className="p-6 text-xs text-slate-500">
                No match records found. Run the reconciliation engine after importing data.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-medium">Order ID</th>
                        <th className="px-4 py-3 font-medium">Gateway Payment</th>
                        <th className="px-4 py-3 font-medium">UTR / Bank Ref</th>
                        <th className="px-4 py-3 font-medium">Method</th>
                        <th className="px-4 py-3 font-medium text-right">Order Amount</th>
                        <th className="px-4 py-3 font-medium text-right">Bank Credit</th>
                        <th className="px-4 py-3 font-medium text-right">Confidence</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {matchesQuery.data?.items.map((m) => (
                        <tr key={m._id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono font-medium text-navy-900">
                            {m.orderId ?? '—'}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700">
                            {m.gatewayPaymentId ?? '—'}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600">{m.utr ?? '—'}</td>
                          <td className="px-4 py-3">{formatLabel(m.matchMethod)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {m.orderRefId
                              ? formatInrFromPaise(m.orderRefId.netOrderAmountPaise)
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {m.bankTxRefId
                              ? `${formatInrFromPaise(m.bankTxRefId.creditAmountPaise)} (${formatDate(
                                  m.bankTxRefId.valueDate
                                )})`
                              : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {m.confidenceScore}%
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={m.matchStatus} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginationBar pagination={matchesQuery.data?.pagination} onPageChange={setPage} />
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
