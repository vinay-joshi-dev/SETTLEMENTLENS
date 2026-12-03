'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FileSpreadsheet,
  Landmark,
  PlayCircle,
  RotateCcw,
  ShoppingBag,
} from 'lucide-react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { apiRequest } from '@/lib/api';
import { formatDate, formatDateTime, formatInrFromPaise, formatLabel } from '@/lib/format';
import { AnalyticsOverviewResponse, AnalyticsTrendsResponse } from '@/types';

const DISCREPANCY_BAR_COLORS = [
  '#1d4ed8',
  '#2563eb',
  '#0f766e',
  '#d97706',
  '#dc2626',
  '#64748b',
];

export default function DashboardPage() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id;
  const canRun = activeWorkspace?.role !== 'viewer';

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview', wsId],
    queryFn: () => apiRequest<AnalyticsOverviewResponse>('/analytics/overview'),
    enabled: Boolean(wsId),
  });

  const trendsQuery = useQuery({
    queryKey: ['analytics-trends', wsId, 'daily'],
    queryFn: () => apiRequest<AnalyticsTrendsResponse>('/analytics/trends?granularity=daily'),
    enabled: Boolean(wsId),
  });

  const runReconciliation = useMutation({
    mutationFn: () =>
      apiRequest('/reconciliation/run', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['analytics-overview', wsId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-trends', wsId] });
    },
  });

  const kpis = overviewQuery.data?.kpis;
  const chartRows = (trendsQuery.data?.timeline ?? []).map((t) => ({
    period: t.period.slice(5),
    orders: Math.round(t.orderAmountPaise / 100),
    gateway: Math.round(t.gatewayAmountPaise / 100),
    bank: Math.round(t.bankSettlementPaise / 100),
    fees: Math.round(t.gatewayFeePaise / 100),
    txCount: t.orderCount + t.gatewayCount,
  }));

  const discrepancyChartRows = (overviewQuery.data?.discrepancyBreakdown ?? []).map((d) => ({
    name: formatLabel(d.type),
    count: d.count,
    openCount: d.openCount,
  }));

  const hasData =
    kpis &&
    kpis.recordCounts.orders +
      kpis.recordCounts.gateway +
      kpis.recordCounts.bank +
      kpis.recordCounts.refunds >
      0;

  return (
    <AppShell
      title="Financial Reconciliation Overview"
      subtitle="Live metrics computed from imported orders, gateway reports, refunds, and bank statements."
      actions={
        <>
          <Link href="/imports">
            <Button variant="outline" size="sm">
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Import Data
            </Button>
          </Link>
          {canRun && (
            <Button
              variant="primary"
              size="sm"
              disabled={runReconciliation.isPending || !hasData}
              onClick={() => runReconciliation.mutate()}
            >
              <PlayCircle className="h-3.5 w-3.5" />
              {runReconciliation.isPending ? 'Reconciling...' : 'Run Reconciliation'}
            </Button>
          )}
        </>
      }
    >
      {overviewQuery.isLoading ? (
        <LoadingState message="Calculating workspace reconciliation metrics..." />
      ) : overviewQuery.isError ? (
        <ErrorState
          message={overviewQuery.error.message}
          onRetry={() => overviewQuery.refetch()}
        />
      ) : !hasData ? (
        <EmptyState
          title="No transaction files imported yet"
          description="Upload your Orders, Payment Gateway, Bank Statement, and Refund CSV or XLSX files to start automated reconciliation."
          action={
            <Link href="/imports">
              <Button variant="primary">Import Your First File</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Top 8 Financial Summary Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: 'Total Order Value',
                value: formatInrFromPaise(kpis.totalOrderValuePaise),
                meta: `${kpis.recordCounts.orders} orders imported`,
                icon: ShoppingBag,
                tone: 'text-navy-900',
              },
              {
                label: 'Total Gateway Payments',
                value: formatInrFromPaise(kpis.totalGatewayPaymentsPaise),
                meta: `Fees & GST: ${formatInrFromPaise(kpis.totalGatewayFeesPaise)}`,
                icon: CreditCard,
                tone: 'text-navy-900',
              },
              {
                label: 'Total Bank Settlements',
                value: formatInrFromPaise(kpis.totalBankSettlementsPaise),
                meta: `${kpis.recordCounts.bank} bank entries`,
                icon: Landmark,
                tone: 'text-navy-900',
              },
              {
                label: 'Reconciliation Success Rate',
                value: `${kpis.reconciliationSuccessRate.toFixed(1)}%`,
                meta: `${kpis.matchedTransactions} matched • ${kpis.probableMatches} probable`,
                icon: CheckCircle2,
                tone: 'text-emerald-700',
              },
              {
                label: 'Matched Transactions',
                value: String(kpis.matchedTransactions),
                meta: `${kpis.probableMatches} probable matches pending review`,
                icon: CheckCircle2,
                tone: 'text-emerald-700',
              },
              {
                label: 'Unmatched Transactions',
                value: String(kpis.unmatchedTransactions),
                meta: 'Across orders, gateway & bank credits',
                icon: AlertTriangle,
                tone: kpis.unmatchedTransactions > 0 ? 'text-rose-700' : 'text-navy-900',
              },
              {
                label: 'Open Discrepancies',
                value: String(kpis.totalDiscrepancies),
                meta: `${kpis.totalAllDiscrepancies} total detected`,
                icon: AlertTriangle,
                tone: kpis.totalDiscrepancies > 0 ? 'text-amber-700' : 'text-navy-900',
              },
              {
                label: 'Pending Settlements & Refunds',
                value: formatInrFromPaise(kpis.pendingSettlementsPaise),
                meta: `Refunds: ${formatInrFromPaise(kpis.refundAmountPaise)} (${kpis.refundRate.toFixed(1)}%)`,
                icon: kpis.pendingSettlementsPaise > 0 ? Clock : RotateCcw,
                tone: 'text-blue-700',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <Card key={card.label}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500">{card.label}</span>
                      <Icon className="h-4 w-4 text-slate-400" />
                    </div>
                    <p className={`mt-2 text-xl font-bold tabular-nums ${card.tone}`}>{card.value}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{card.meta}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Charts Row */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Daily Settlement &amp; Payment Flow (INR)</CardTitle>
                <CardDescription>
                  Comparing order sales, gateway captures, and bank credits by date
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {chartRows.length === 0 ? (
                  <p className="py-20 text-center text-xs text-slate-500">No trend data available</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartRows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} stroke="#64748b" />
                      <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Line type="monotone" dataKey="orders" name="Orders (₹)" stroke="#0f213d" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="gateway" name="Gateway (₹)" stroke="#2563eb" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="bank" name="Bank Settled (₹)" stroke="#059669" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Daily Transaction Volume</CardTitle>
                <CardDescription>Number of order &amp; gateway records processed per day</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {chartRows.length === 0 ? (
                  <p className="py-20 text-center text-xs text-slate-500">No volume data available</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartRows}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} stroke="#64748b" />
                      <YAxis tick={{ fontSize: 11 }} stroke="#64748b" allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="txCount" name="Transactions" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Discrepancy Categories + Recent Activity */}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-1">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Discrepancy Categories</CardTitle>
                  <CardDescription>Breakdown across detected issue types</CardDescription>
                </div>
                <Link href="/discrepancies" className="text-xs font-medium text-blue-600 hover:underline">
                  Investigate
                </Link>
              </CardHeader>
              <CardContent className="h-72">
                {discrepancyChartRows.length === 0 ? (
                  <p className="py-20 text-center text-xs text-slate-500">No discrepancies detected</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={discrepancyChartRows} layout="vertical" margin={{ left: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={130}
                        tick={{ fontSize: 10 }}
                      />
                      <Tooltip />
                      <Bar dataKey="count" name="Detected" radius={[0, 4, 4, 0]}>
                        {discrepancyChartRows.map((_, i) => (
                          <Cell
                            key={i}
                            fill={DISCREPANCY_BAR_COLORS[i % DISCREPANCY_BAR_COLORS.length]}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-1">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent Reconciliation Runs</CardTitle>
                  <CardDescription>Latest automated matching executions</CardDescription>
                </div>
                <Link href="/reconciliation/runs" className="text-xs font-medium text-blue-600 hover:underline">
                  View all
                </Link>
              </CardHeader>
              <CardContent className="divide-y divide-slate-100 p-0">
                {(overviewQuery.data?.recentRuns ?? []).length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">No reconciliation runs executed yet.</p>
                ) : (
                  overviewQuery.data?.recentRuns.map((run) => (
                    <div key={run._id} className="flex items-center justify-between px-5 py-3 text-xs">
                      <div>
                        <p className="font-medium text-navy-900">
                          Rate: {run.summary.reconciliationRate.toFixed(1)}% ({run.summary.matchedCount} matched)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatDateTime(run.startedAt)} • {run.summary.discrepancyCount} open issues
                        </p>
                      </div>
                      <StatusBadge status={run.status} />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-1">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent Unmatched Transactions</CardTitle>
                  <CardDescription>Orders or bank credits awaiting attribution</CardDescription>
                </div>
                <Link
                  href="/reconciliation/results"
                  className="inline-flex items-center gap-0.5 text-xs font-medium text-blue-600 hover:underline"
                >
                  Review
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </CardHeader>
              <CardContent className="divide-y divide-slate-100 p-0">
                {(overviewQuery.data?.recentUnmatched.orders ?? []).length === 0 &&
                (overviewQuery.data?.recentUnmatched.bank ?? []).length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">All imported transactions reconciled.</p>
                ) : (
                  <>
                    {overviewQuery.data?.recentUnmatched.orders.slice(0, 4).map((o) => (
                      <div key={o._id} className="flex items-center justify-between px-5 py-3 text-xs">
                        <div>
                          <p className="font-mono font-medium text-navy-900">{o.orderId}</p>
                          <p className="text-[11px] text-slate-500">
                            Order • {formatDate(o.orderDate)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold tabular-nums text-navy-900">
                            {formatInrFromPaise(o.netOrderAmountPaise)}
                          </p>
                          <StatusBadge status={o.reconciliationStatus} />
                        </div>
                      </div>
                    ))}
                    {overviewQuery.data?.recentUnmatched.bank.slice(0, 3).map((b) => (
                      <div key={b._id} className="flex items-center justify-between px-5 py-3 text-xs">
                        <div className="min-w-0 pr-2">
                          <p className="truncate font-mono font-medium text-navy-900">
                            {b.bankReference}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            Bank Credit • {formatDate(b.valueDate)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold tabular-nums text-navy-900">
                            {formatInrFromPaise(b.creditAmountPaise)}
                          </p>
                          <StatusBadge status={b.reconciliationStatus} />
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AppShell>
  );
}
