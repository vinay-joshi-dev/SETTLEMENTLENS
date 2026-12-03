'use client';

import { useQuery } from '@tanstack/react-query';
import { Download, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Drawer } from '@/components/ui/drawer';
import { Input, Select } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState, PaginationBar } from '@/components/ui/states';
import { apiRequest, buildExportUrl } from '@/lib/api';
import { formatDate, formatInrFromPaise, formatLabel } from '@/lib/format';
import { PaginatedResponse, SettlementRecord } from '@/types';

interface SettlementsResponse extends PaginatedResponse<SettlementRecord> {
  summaryByStatus: Array<{
    _id: string;
    count: number;
    expectedPaise: number;
    actualPaise: number;
    feePaise: number;
    taxPaise: number;
  }>;
}

export default function SettlementsPage() {
  const { activeWorkspace } = useAuth();
  const wsId = activeWorkspace?.id;
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SettlementRecord | null>(null);

  const sp = new URLSearchParams({ page: String(page), limit: '15' });
  if (status !== 'all') sp.set('status', status);
  if (search.trim()) sp.set('search', search.trim());

  const query = useQuery({
    queryKey: ['settlements', wsId, page, status, search],
    queryFn: () => apiRequest<SettlementsResponse>(`/settlements?${sp.toString()}`),
    enabled: Boolean(wsId),
  });

  const exportUrl = buildExportUrl('/settlements', {
    status: status !== 'all' ? status : undefined,
    search: search.trim() || undefined,
  });

  return (
    <AppShell
      title="Settlement Tracking"
      subtitle={`Monitoring expected vs actual bank payouts against T+${activeWorkspace?.settings.expectedSettlementDays ?? 2} cycle rules.`}
      actions={
        <>
          <Link href="/settings/workspace">
            <Button variant="outline" size="sm">
              Timing Rules
            </Button>
          </Link>
          <a href={exportUrl}>
            <Button variant="outline" size="sm">
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </a>
        </>
      }
    >
      <div className="space-y-5">
        {query.data?.summaryByStatus && query.data.summaryByStatus.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {query.data.summaryByStatus.map((bucket) => (
              <Card key={bucket._id}>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">
                      {formatLabel(bucket._id)}
                    </span>
                    <StatusBadge status={bucket._id} />
                  </div>
                  <p className="mt-2 text-lg font-bold tabular-nums text-navy-900">
                    {formatInrFromPaise(bucket.actualPaise || bucket.expectedPaise)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{bucket.count} settlements</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Order ID, Gateway Payment ID, Settlement UTR..."
                className="pl-9"
              />
            </div>
            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Settlement Statuses</option>
              <option value="settled">Settled</option>
              <option value="partially_settled">Partially Settled</option>
              <option value="delayed">Delayed</option>
              <option value="pending">Pending</option>
              <option value="needs_review">Needs Review</option>
            </Select>
          </div>
        </Card>

        {query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
        ) : (query.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            title="No settlement records yet"
            description="Run the reconciliation engine after importing gateway and bank files to track settlements."
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order / Gateway</th>
                    <th className="px-4 py-3 font-medium">Settlement Ref</th>
                    <th className="px-4 py-3 font-medium text-right">Expected Net</th>
                    <th className="px-4 py-3 font-medium text-right">Actual Credit</th>
                    <th className="px-4 py-3 font-medium text-right">Fee + Tax</th>
                    <th className="px-4 py-3 font-medium">Expected Date</th>
                    <th className="px-4 py-3 font-medium">Actual Date</th>
                    <th className="px-4 py-3 font-medium text-right">Delay</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {query.data?.items.map((s) => (
                    <tr
                      key={s._id}
                      onClick={() => setSelected(s)}
                      className="cursor-pointer hover:bg-blue-50/40"
                    >
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-navy-900">{s.orderId ?? '—'}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {s.gatewayPaymentId ?? '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {s.settlementReference ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatInrFromPaise(s.expectedSettlementPaise)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy-900">
                        {formatInrFromPaise(s.actualBankCreditPaise)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {formatInrFromPaise(s.gatewayFeePaise + s.taxDeductionPaise)}
                      </td>
                      <td className="px-4 py-3">{formatDate(s.expectedSettlementDate)}</td>
                      <td className="px-4 py-3">{formatDate(s.actualSettlementDate)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {s.delayDays > 0 ? `${s.delayDays}d` : '0d'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={s.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={query.data?.pagination} onPageChange={setPage} />
          </Card>
        )}
      </div>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Settlement • ${selected?.orderId ?? selected?.gatewayPaymentId ?? ''}`}
        subtitle={selected ? `${selected.gatewayName} • ${formatLabel(selected.status)}` : ''}
      >
        {selected && (
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-slate-500">Gross Amount</span>
              <p className="font-semibold tabular-nums">
                {formatInrFromPaise(selected.grossAmountPaise)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Gateway Fee</span>
              <p className="font-medium tabular-nums">
                {formatInrFromPaise(selected.gatewayFeePaise)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">GST / Tax Deduction</span>
              <p className="font-medium tabular-nums">
                {formatInrFromPaise(selected.taxDeductionPaise)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Expected Net Settlement</span>
              <p className="font-semibold tabular-nums">
                {formatInrFromPaise(selected.expectedSettlementPaise)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Actual Bank Credit</span>
              <p className="font-semibold tabular-nums text-emerald-700">
                {formatInrFromPaise(selected.actualBankCreditPaise)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Variance</span>
              <p className="font-semibold tabular-nums text-rose-700">
                {formatInrFromPaise(selected.variancePaise)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Expected Date</span>
              <p className="font-medium">{formatDate(selected.expectedSettlementDate)}</p>
            </div>
            <div>
              <span className="text-slate-500">Actual Date</span>
              <p className="font-medium">{formatDate(selected.actualSettlementDate)}</p>
            </div>
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
