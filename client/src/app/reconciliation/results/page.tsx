'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Search } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Drawer } from '@/components/ui/drawer';
import { Input, Select } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState, PaginationBar } from '@/components/ui/states';
import { apiRequest } from '@/lib/api';
import { formatDate, formatInrFromPaise, formatLabel } from '@/lib/format';
import { PaginatedResponse, ReconciliationMatchRecord } from '@/types';

export default function ReconciliationResultsPage() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id;
  const canEdit = activeWorkspace?.role !== 'viewer';

  const [page, setPage] = useState(1);
  const [matchStatus, setMatchStatus] = useState('all');
  const [matchMethod, setMatchMethod] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ReconciliationMatchRecord | null>(null);

  const sp = new URLSearchParams({ page: String(page), limit: '15' });
  if (matchStatus !== 'all') sp.set('matchStatus', matchStatus);
  if (matchMethod !== 'all') sp.set('matchMethod', matchMethod);
  if (search.trim()) sp.set('search', search.trim());

  const matchesQuery = useQuery({
    queryKey: ['reconciliation-matches', wsId, page, matchStatus, matchMethod, search],
    queryFn: () =>
      apiRequest<PaginatedResponse<ReconciliationMatchRecord>>(
        `/reconciliation/matches?${sp.toString()}`
      ),
    enabled: Boolean(wsId),
  });

  const overrideMutation = useMutation({
    mutationFn: ({
      id,
      nextStatus,
      explanation,
    }: {
      id: string;
      nextStatus: string;
      explanation: string;
    }) =>
      apiRequest<{ match: ReconciliationMatchRecord }>(`/reconciliation/matches/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ matchStatus: nextStatus, explanation }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['reconciliation-matches', wsId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview', wsId] });
      setSelected((prev) => (prev ? { ...prev, ...res.match } : null));
    },
  });

  return (
    <AppShell
      title="Reconciliation Results"
      subtitle="Inspect match chains, transparent confidence scores, and manually confirm probable matches."
    >
      <div className="space-y-4">
        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Order ID, Gateway Payment ID, UTR..."
                className="pl-9"
              />
            </div>

            <Select
              value={matchStatus}
              onChange={(e) => {
                setMatchStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Match Statuses</option>
              <option value="matched">Matched</option>
              <option value="probable_match">Probable Match</option>
              <option value="needs_review">Needs Review</option>
              <option value="unmatched">Unmatched</option>
              <option value="disputed">Disputed</option>
            </Select>

            <Select
              value={matchMethod}
              onChange={(e) => {
                setMatchMethod(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Matching Methods</option>
              <option value="exact_reference">Exact Reference</option>
              <option value="fee_adjusted">Fee Adjusted</option>
              <option value="exact_amount_date">Exact Amount &amp; Date</option>
              <option value="fuzzy">Fuzzy</option>
              <option value="manual">Manual Override</option>
            </Select>
          </div>
        </Card>

        {matchesQuery.isLoading ? (
          <LoadingState />
        ) : matchesQuery.isError ? (
          <ErrorState message={matchesQuery.error.message} onRetry={() => matchesQuery.refetch()} />
        ) : (matchesQuery.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            title="No reconciliation matches found"
            description="Run the reconciliation engine to generate deterministic and fuzzy match records."
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order ID</th>
                    <th className="px-4 py-3 font-medium">Gateway ID</th>
                    <th className="px-4 py-3 font-medium">UTR / Bank Ref</th>
                    <th className="px-4 py-3 font-medium">Method</th>
                    <th className="px-4 py-3 font-medium text-right">Confidence</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {matchesQuery.data?.items.map((m) => (
                    <tr
                      key={m._id}
                      onClick={() => setSelected(m)}
                      className="cursor-pointer hover:bg-blue-50/40"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-navy-900">
                        {m.orderId ?? '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {m.gatewayPaymentId ?? '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">{m.utr ?? '—'}</td>
                      <td className="px-4 py-3">
                        <Badge tone={m.isManual ? 'blue' : 'neutral'}>
                          {formatLabel(m.matchMethod)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {m.confidenceScore}%
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={m.matchStatus} />
                      </td>
                      <td className="max-w-sm truncate px-4 py-3 text-slate-600">{m.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={matchesQuery.data?.pagination} onPageChange={setPage} />
          </Card>
        )}
      </div>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Match Detail • ${selected?.orderId ?? selected?.gatewayPaymentId ?? selected?.utr ?? ''}`}
        subtitle={selected ? `${formatLabel(selected.matchMethod)} • ${selected.confidenceScore}% confidence` : ''}
      >
        {selected && (
          <div className="space-y-6 text-xs">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-600">Current Match Status</span>
                <StatusBadge status={selected.matchStatus} />
              </div>
              <p className="mt-2 leading-relaxed text-slate-800">{selected.explanation}</p>
            </div>

            {selected.evidence.length > 0 && (
              <div>
                <h4 className="mb-2 font-semibold uppercase tracking-wider text-slate-500">
                  Confidence Scoring Evidence
                </h4>
                <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {selected.evidence.map((ev, idx) => (
                    <div key={idx} className="flex items-center justify-between px-3 py-2.5">
                      <div>
                        <p className="font-medium text-navy-900">{formatLabel(ev.factor)}</p>
                        <p className="text-slate-500">{ev.detail}</p>
                      </div>
                      <Badge tone="blue">+{ev.score} pts</Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <h4 className="font-semibold uppercase tracking-wider text-slate-500">
                Linked Financial Records
              </h4>
              {selected.orderRefId && (
                <div className="rounded-md border border-slate-200 p-3">
                  <span className="text-[11px] font-semibold text-slate-500">ORDER</span>
                  <p className="mt-0.5 font-mono font-semibold text-navy-900">
                    {selected.orderRefId.orderId} —{' '}
                    {formatInrFromPaise(selected.orderRefId.netOrderAmountPaise)}
                  </p>
                  <p className="text-slate-500">
                    {formatDate(selected.orderRefId.orderDate)} • {selected.orderRefId.customerName}
                  </p>
                </div>
              )}
              {selected.gatewayTxRefId && (
                <div className="rounded-md border border-slate-200 p-3">
                  <span className="text-[11px] font-semibold text-slate-500">GATEWAY</span>
                  <p className="mt-0.5 font-mono font-semibold text-navy-900">
                    {selected.gatewayTxRefId.gatewayPaymentId} —{' '}
                    {formatInrFromPaise(selected.gatewayTxRefId.grossAmountPaise)}
                  </p>
                  <p className="text-slate-500">
                    Fee + GST:{' '}
                    {formatInrFromPaise(
                      selected.gatewayTxRefId.gatewayFeePaise +
                        selected.gatewayTxRefId.gstOnFeePaise
                    )}{' '}
                    • Expected Net:{' '}
                    {formatInrFromPaise(selected.gatewayTxRefId.netSettlementExpectedPaise)}
                  </p>
                </div>
              )}
              {selected.bankTxRefId && (
                <div className="rounded-md border border-slate-200 p-3">
                  <span className="text-[11px] font-semibold text-slate-500">BANK CREDIT</span>
                  <p className="mt-0.5 font-mono font-semibold text-emerald-700">
                    {selected.bankTxRefId.bankReference} —{' '}
                    {formatInrFromPaise(selected.bankTxRefId.creditAmountPaise)}
                  </p>
                  <p className="text-slate-500">
                    {formatDate(selected.bankTxRefId.valueDate)} • {selected.bankTxRefId.description}
                  </p>
                </div>
              )}
            </div>

            {canEdit && (
              <div className="border-t border-slate-200 pt-4">
                <h4 className="mb-2.5 font-semibold uppercase tracking-wider text-slate-500">
                  Manual Analyst Action
                </h4>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={overrideMutation.isPending}
                    onClick={() =>
                      overrideMutation.mutate({
                        id: selected._id,
                        nextStatus: 'matched',
                        explanation: 'Manually confirmed by finance analyst',
                      })
                    }
                  >
                    <Check className="h-3.5 w-3.5" />
                    Confirm Match
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={overrideMutation.isPending}
                    onClick={() =>
                      overrideMutation.mutate({
                        id: selected._id,
                        nextStatus: 'needs_review',
                        explanation: 'Flagged for further review by analyst',
                      })
                    }
                  >
                    Needs Review
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={overrideMutation.isPending}
                    onClick={() =>
                      overrideMutation.mutate({
                        id: selected._id,
                        nextStatus: 'disputed',
                        explanation: 'Marked as disputed with payment gateway',
                      })
                    }
                  >
                    Mark Disputed
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
