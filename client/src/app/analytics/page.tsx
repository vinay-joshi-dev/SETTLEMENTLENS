'use client';

import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { apiRequest, buildExportUrl } from '@/lib/api';
import { formatInrFromPaise } from '@/lib/format';
import { AnalyticsOverviewResponse, AnalyticsTrendsResponse } from '@/types';

export default function AnalyticsPage() {
  const { activeWorkspace } = useAuth();
  const wsId = activeWorkspace?.id;
  const [granularity, setGranularity] = useState<'daily' | 'monthly'>('daily');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const sp = new URLSearchParams({ granularity });
  if (fromDate) sp.set('from', fromDate);
  if (toDate) sp.set('to', toDate);

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview', wsId],
    queryFn: () => apiRequest<AnalyticsOverviewResponse>('/analytics/overview'),
    enabled: Boolean(wsId),
  });

  const trendsQuery = useQuery({
    queryKey: ['analytics-trends', wsId, granularity, fromDate, toDate],
    queryFn: () => apiRequest<AnalyticsTrendsResponse>(`/analytics/trends?${sp.toString()}`),
    enabled: Boolean(wsId),
  });

  const exportUrl = buildExportUrl('/analytics/trends', {
    granularity,
    from: fromDate || undefined,
    to: toDate || undefined,
  });

  const kpis = overviewQuery.data?.kpis;
  const chartData = (trendsQuery.data?.timeline ?? []).map((row) => ({
    period: row.period,
    sales: Math.round(row.orderAmountPaise / 100),
    gateway: Math.round(row.gatewayAmountPaise / 100),
    bank: Math.round(row.bankSettlementPaise / 100),
    refunds: Math.round(row.refundAmountPaise / 100),
  }));

  return (
    <AppShell
      title="Financial Reports & Analytics"
      subtitle="Clear separation of gross sales, captured payments, gateway deductions, refunds, and net bank settlements."
      actions={
        <a href={exportUrl}>
          <Button variant="outline" size="sm">
            <Download className="h-3.5 w-3.5" />
            Export Trends CSV
          </Button>
        </a>
      }
    >
      <div className="space-y-6">
        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-4">
            <Select
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as 'daily' | 'monthly')}
            >
              <option value="daily">Daily Granularity</option>
              <option value="monthly">Monthly Granularity</option>
            </Select>
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="From date"
            />
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="To date"
            />
            <Button
              variant="outline"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
            >
              Reset Dates
            </Button>
          </div>
        </Card>

        {overviewQuery.isLoading || trendsQuery.isLoading ? (
          <LoadingState message="Aggregating financial reports..." />
        ) : overviewQuery.isError ? (
          <ErrorState message={overviewQuery.error.message} />
        ) : (
          <>
            {kpis && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  { label: 'Gross Sales', value: formatInrFromPaise(kpis.grossSalesPaise) },
                  { label: 'Gateway Payments', value: formatInrFromPaise(kpis.totalGatewayPaymentsPaise) },
                  { label: 'Gateway Deductions', value: formatInrFromPaise(kpis.totalGatewayFeesPaise) },
                  { label: 'Refunds', value: `${formatInrFromPaise(kpis.refundAmountPaise)} (${kpis.refundRate.toFixed(1)}%)` },
                  { label: 'Net Bank Settlement', value: formatInrFromPaise(kpis.totalBankSettlementsPaise) },
                ].map((c) => (
                  <Card key={c.label}>
                    <CardContent className="p-4">
                      <span className="text-xs text-slate-500">{c.label}</span>
                      <p className="mt-1.5 text-lg font-bold tabular-nums text-navy-900">{c.value}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            <Card>
              <CardHeader>
                <CardTitle>Sales, Gateway &amp; Settlement Trend ({granularity})</CardTitle>
                <CardDescription>Computed directly from normalized MongoDB records</CardDescription>
              </CardHeader>
              <CardContent className="h-80">
                {chartData.length === 0 ? (
                  <p className="py-24 text-center text-xs text-slate-500">
                    No records in selected date window.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="sales" name="Order Sales (₹)" fill="#0f213d" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="gateway" name="Gateway (₹)" fill="#2563eb" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="bank" name="Net Bank Credit (₹)" fill="#059669" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="refunds" name="Refunds (₹)" fill="#dc2626" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Gateway Fee &amp; GST Analysis</CardTitle>
                <CardDescription>Effective deduction rates by payment provider</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-medium">Payment Gateway</th>
                        <th className="px-4 py-3 font-medium text-right">Transactions</th>
                        <th className="px-4 py-3 font-medium text-right">Gross Volume</th>
                        <th className="px-4 py-3 font-medium text-right">MDR Fee</th>
                        <th className="px-4 py-3 font-medium text-right">GST on Fee</th>
                        <th className="px-4 py-3 font-medium text-right">Effective Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(trendsQuery.data?.gatewayFeeBreakdown ?? []).map((g) => (
                        <tr key={g.gatewayName}>
                          <td className="px-4 py-3 font-semibold text-navy-900">{g.gatewayName}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{g.txCount}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatInrFromPaise(g.grossVolumePaise)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatInrFromPaise(g.feePaise)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {formatInrFromPaise(g.gstPaise)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold tabular-nums">
                            {g.effectiveFeePercent.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
