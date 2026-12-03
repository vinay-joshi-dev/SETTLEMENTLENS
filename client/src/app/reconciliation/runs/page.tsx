'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, PlayCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState, PaginationBar } from '@/components/ui/states';
import { apiRequest } from '@/lib/api';
import { formatDateTime, formatInrFromPaise } from '@/lib/format';
import { PaginatedResponse, ReconciliationRunRecord } from '@/types';

export default function ReconciliationRunsPage() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id;
  const canRun = activeWorkspace?.role !== 'viewer';
  const [page, setPage] = useState(1);

  const runsQuery = useQuery({
    queryKey: ['reconciliation-runs', wsId, page],
    queryFn: () =>
      apiRequest<PaginatedResponse<ReconciliationRunRecord>>(
        `/reconciliation/runs?page=${page}&limit=10`
      ),
    enabled: Boolean(wsId),
  });

  const runMutation = useMutation({
    mutationFn: () =>
      apiRequest('/reconciliation/run', {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reconciliation-runs', wsId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview', wsId] });
      queryClient.invalidateQueries({ queryKey: ['discrepancies', wsId] });
    },
  });

  return (
    <AppShell
      title="Reconciliation Runs"
      subtitle="Execute deterministic-first matching across orders, gateway captures, bank statements, and refunds."
      actions={
        <>
          <Link href="/reconciliation/results">
            <Button variant="outline" size="sm">
              View Match Results
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
          {canRun && (
            <Button
              variant="primary"
              size="sm"
              disabled={runMutation.isPending}
              onClick={() => runMutation.mutate()}
            >
              <PlayCircle className="h-3.5 w-3.5" />
              {runMutation.isPending ? 'Running Engine...' : 'Run Reconciliation Now'}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        {activeWorkspace && (
          <Card>
            <CardHeader>
              <CardTitle>Active Workspace Matching Rules</CardTitle>
              <CardDescription>
                Configured in Workspace Settings. Every run snapshots these rules for auditability.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 text-xs sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <span className="text-slate-500">Amount Tolerance</span>
                <p className="mt-0.5 font-semibold text-navy-900 tabular-nums">
                  {formatInrFromPaise(activeWorkspace.settings.amountTolerancePaise)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Date Window</span>
                <p className="mt-0.5 font-semibold text-navy-900 tabular-nums">
                  ±{activeWorkspace.settings.dateWindowDays} days
                </p>
              </div>
              <div>
                <span className="text-slate-500">Settlement Cycle</span>
                <p className="mt-0.5 font-semibold text-navy-900 tabular-nums">
                  T+{activeWorkspace.settings.expectedSettlementDays} days
                </p>
              </div>
              <div>
                <span className="text-slate-500">Expected MDR Fee</span>
                <p className="mt-0.5 font-semibold text-navy-900 tabular-nums">
                  {(activeWorkspace.settings.expectedGatewayFeeBps / 100).toFixed(2)}%
                </p>
              </div>
              <div>
                <span className="text-slate-500">GST on Fee</span>
                <p className="mt-0.5 font-semibold text-navy-900 tabular-nums">
                  {(activeWorkspace.settings.gstOnFeeBps / 100).toFixed(2)}%
                </p>
              </div>
              <div>
                <span className="text-slate-500">Fuzzy Threshold</span>
                <p className="mt-0.5 font-semibold text-navy-900 tabular-nums">
                  {activeWorkspace.settings.fuzzyMatchThreshold}%
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {runMutation.isError && (
          <ErrorState message={runMutation.error.message} />
        )}

        {runsQuery.isLoading ? (
          <LoadingState message="Loading reconciliation run history..." />
        ) : runsQuery.isError ? (
          <ErrorState message={runsQuery.error.message} onRetry={() => runsQuery.refetch()} />
        ) : (runsQuery.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            title="No reconciliation runs yet"
            description="Import your CSV/XLSX data first, then run the reconciliation engine to match records and detect discrepancies."
            action={
              canRun ? (
                <Button variant="primary" onClick={() => runMutation.mutate()}>
                  Trigger First Run
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Started At</th>
                    <th className="px-4 py-3 font-medium">Triggered By</th>
                    <th className="px-4 py-3 font-medium text-right">Orders</th>
                    <th className="px-4 py-3 font-medium text-right">Gateway</th>
                    <th className="px-4 py-3 font-medium text-right">Bank</th>
                    <th className="px-4 py-3 font-medium text-right">Matched</th>
                    <th className="px-4 py-3 font-medium text-right">Probable</th>
                    <th className="px-4 py-3 font-medium text-right">Open Issues</th>
                    <th className="px-4 py-3 font-medium text-right">Success Rate</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {runsQuery.data?.items.map((run) => (
                    <tr key={run._id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-slate-700">{formatDateTime(run.startedAt)}</td>
                      <td className="px-4 py-3">{run.triggeredBy?.name ?? 'System'}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{run.summary.totalOrders}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{run.summary.totalGateway}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{run.summary.totalBank}</td>
                      <td className="px-4 py-3 text-right font-medium text-emerald-700 tabular-nums">
                        {run.summary.matchedCount}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-amber-700 tabular-nums">
                        {run.summary.probableMatchCount}
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-rose-700 tabular-nums">
                        {run.summary.discrepancyCount}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-navy-900 tabular-nums">
                        {run.summary.reconciliationRate.toFixed(1)}%
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={run.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={runsQuery.data?.pagination} onPageChange={setPage} />
          </Card>
        )}
      </div>
    </AppShell>
  );
}
