'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquarePlus, Paperclip, Search } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Drawer } from '@/components/ui/drawer';
import { Input, Select, Textarea } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState, PaginationBar } from '@/components/ui/states';
import { apiRequest } from '@/lib/api';
import { formatDate, formatDateTime, formatInrFromPaise, formatLabel } from '@/lib/format';
import {
  DiscrepancyRecord,
  InvestigationNoteRecord,
  PaginatedResponse,
  WorkspaceMemberRecord,
} from '@/types';

const DISCREPANCY_TYPES = [
  'missing_gateway_payment',
  'missing_bank_settlement',
  'duplicate_transaction',
  'amount_mismatch',
  'unexpected_gateway_fee',
  'refund_mismatch',
  'partial_settlement',
  'delayed_settlement',
  'unmatched_bank_credit',
  'unknown_transaction',
];

export default function DiscrepanciesPage() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id;
  const canEdit = activeWorkspace?.role !== 'viewer';

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('all');
  const [type, setType] = useState('all');
  const [status, setStatus] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [resolutionInput, setResolutionInput] = useState('');
  const [ignoreReasonInput, setIgnoreReasonInput] = useState('');
  const [evidenceTitle, setEvidenceTitle] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const sp = new URLSearchParams({ page: String(page), limit: '15' });
  if (search.trim()) sp.set('search', search.trim());
  if (severity !== 'all') sp.set('severity', severity);
  if (type !== 'all') sp.set('type', type);
  if (status !== 'all') sp.set('status', status);
  if (fromDate) sp.set('from', fromDate);
  if (toDate) sp.set('to', toDate);

  const listQuery = useQuery({
    queryKey: ['discrepancies', wsId, page, search, severity, type, status, fromDate, toDate],
    queryFn: () =>
      apiRequest<PaginatedResponse<DiscrepancyRecord>>(`/discrepancies?${sp.toString()}`),
    enabled: Boolean(wsId),
  });

  const detailQuery = useQuery({
    queryKey: ['discrepancy-detail', wsId, selectedId],
    queryFn: () =>
      apiRequest<{ discrepancy: DiscrepancyRecord; notes: InvestigationNoteRecord[] }>(
        `/discrepancies/${selectedId}`
      ),
    enabled: Boolean(wsId && selectedId),
  });

  const membersQuery = useQuery({
    queryKey: ['workspace-members', wsId],
    queryFn: () => apiRequest<{ members: WorkspaceMemberRecord[] }>('/workspaces/members'),
    enabled: Boolean(wsId),
  });

  const updateDiscrepancy = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiRequest(`/discrepancies/${selectedId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['discrepancies', wsId] });
      queryClient.invalidateQueries({ queryKey: ['discrepancy-detail', wsId, selectedId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview', wsId] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : 'Failed to update discrepancy');
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: (note: string) =>
      apiRequest(`/discrepancies/${selectedId}/notes`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      }),
    onSuccess: () => {
      setNoteInput('');
      queryClient.invalidateQueries({ queryKey: ['discrepancy-detail', wsId, selectedId] });
    },
  });

  const detail = detailQuery.data?.discrepancy;
  const notes = detailQuery.data?.notes ?? [];

  return (
    <AppShell
      title="Discrepancy Investigation Workspace"
      subtitle="Triage, assign, attach evidence, and resolve payment, fee, refund, and settlement anomalies."
    >
      <div className="space-y-4">
        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-6">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Discrepancy ID, Order ID..."
                className="pl-9"
              />
            </div>

            <Select
              value={severity}
              onChange={(e) => {
                setSeverity(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </Select>

            <Select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Types</option>
              {DISCREPANCY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {formatLabel(t)}
                </option>
              ))}
            </Select>

            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="under_investigation">Under Investigation</option>
              <option value="resolved">Resolved</option>
              <option value="disputed">Disputed</option>
              <option value="ignored">Ignored</option>
            </Select>

            <Input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {toDate && (
            <div className="mt-2">
              <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </div>
          )}
        </Card>

        {listQuery.isLoading ? (
          <LoadingState />
        ) : listQuery.isError ? (
          <ErrorState message={listQuery.error.message} onRetry={() => listQuery.refetch()} />
        ) : (listQuery.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            title="No discrepancies found"
            description="Either no anomalies match your filters or reconciliation has not detected any open issues."
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">ID</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Order ID</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium text-right">Expected</th>
                    <th className="px-4 py-3 font-medium text-right">Actual</th>
                    <th className="px-4 py-3 font-medium text-right">Difference</th>
                    <th className="px-4 py-3 font-medium">Severity</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Assignee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {listQuery.data?.items.map((d) => (
                    <tr
                      key={d._id}
                      onClick={() => {
                        setSelectedId(d._id);
                        setActionError(null);
                      }}
                      className="cursor-pointer hover:bg-blue-50/40"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-navy-900">
                        {d.discrepancyCode}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">{formatLabel(d.type)}</td>
                      <td className="px-4 py-3 font-mono">{d.relatedOrderId ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{formatDate(d.transactionDate)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatInrFromPaise(d.expectedAmountPaise)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatInrFromPaise(d.actualAmountPaise)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-rose-700">
                        {formatInrFromPaise(d.differencePaise)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={d.severity} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={d.status} />
                      </td>
                      <td className="px-4 py-3 text-slate-600">{d.assignedTo?.name ?? 'Unassigned'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={listQuery.data?.pagination} onPageChange={setPage} />
          </Card>
        )}
      </div>

      <Drawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={detail ? `${detail.discrepancyCode} • ${formatLabel(detail.type)}` : 'Loading...'}
        subtitle={detail ? `Source: ${formatLabel(detail.source)} • ${formatDate(detail.transactionDate)}` : ''}
      >
        {detailQuery.isLoading ? (
          <LoadingState />
        ) : detail ? (
          <div className="space-y-6 text-xs">
            {actionError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-rose-700">
                {actionError}
              </div>
            )}

            <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <StatusBadge status={detail.severity} />
                  <StatusBadge status={detail.status} />
                </div>
                {detail.relatedOrderId && (
                  <span className="font-mono font-semibold text-navy-900">
                    Order: {detail.relatedOrderId}
                  </span>
                )}
              </div>
              <p className="mt-3 leading-relaxed text-slate-800">{detail.explanation}</p>
              <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-200 pt-3">
                <div>
                  <span className="text-slate-500">Expected</span>
                  <p className="font-semibold tabular-nums">
                    {formatInrFromPaise(detail.expectedAmountPaise)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Actual</span>
                  <p className="font-semibold tabular-nums">
                    {formatInrFromPaise(detail.actualAmountPaise)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Difference</span>
                  <p className="font-semibold tabular-nums text-rose-700">
                    {formatInrFromPaise(detail.differencePaise)}
                  </p>
                </div>
              </div>
            </div>

            {canEdit && (
              <div className="space-y-4 rounded-md border border-slate-200 p-4">
                <h4 className="font-semibold uppercase tracking-wider text-slate-500">
                  Workflow &amp; Assignment
                </h4>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-slate-700">Assign To</label>
                    <Select
                      value={detail.assignedTo?._id ?? ''}
                      onChange={(e) =>
                        updateDiscrepancy.mutate({
                          assignedTo: e.target.value || null,
                        })
                      }
                    >
                      <option value="">Unassigned</option>
                      {(membersQuery.data?.members ?? []).map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.name} ({m.role})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-slate-700">
                      Investigation Status
                    </label>
                    <Select
                      value={detail.status}
                      onChange={(e) => {
                        const next = e.target.value;
                        if (next === 'ignored') {
                          if (!ignoreReasonInput.trim()) {
                            setActionError('Enter an ignore reason below before setting Ignored.');
                            return;
                          }
                          updateDiscrepancy.mutate({
                            status: next,
                            ignoreReason: ignoreReasonInput.trim(),
                          });
                        } else if (next === 'resolved') {
                          updateDiscrepancy.mutate({
                            status: next,
                            resolutionNote: resolutionInput.trim() || 'Resolved after review',
                          });
                        } else {
                          updateDiscrepancy.mutate({ status: next });
                        }
                      }}
                    >
                      <option value="open">Open</option>
                      <option value="under_investigation">Under Investigation</option>
                      <option value="resolved">Resolved</option>
                      <option value="disputed">Disputed</option>
                      <option value="ignored">Ignored with Reason</option>
                    </Select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-slate-700">
                    Resolution / Ignore Reason
                  </label>
                  <Input
                    value={resolutionInput || ignoreReasonInput}
                    onChange={(e) => {
                      setResolutionInput(e.target.value);
                      setIgnoreReasonInput(e.target.value);
                    }}
                    placeholder="Document root cause, gateway ticket ID, or ignore justification..."
                  />
                  <div className="mt-2 flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={updateDiscrepancy.isPending}
                      onClick={() =>
                        updateDiscrepancy.mutate({
                          status: 'resolved',
                          resolutionNote: resolutionInput.trim() || 'Resolved after verification',
                        })
                      }
                    >
                      Mark Resolved
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={updateDiscrepancy.isPending || !ignoreReasonInput.trim()}
                      onClick={() =>
                        updateDiscrepancy.mutate({
                          status: 'ignored',
                          ignoreReason: ignoreReasonInput.trim(),
                        })
                      }
                    >
                      Ignore with Reason
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Supporting Evidence */}
            <div className="space-y-3 rounded-md border border-slate-200 p-4">
              <h4 className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-500">
                <Paperclip className="h-3.5 w-3.5" />
                Supporting Evidence ({detail.evidenceAttachments.length})
              </h4>
              {detail.evidenceAttachments.map((att, i) => (
                <div key={i} className="flex items-center justify-between rounded bg-slate-50 px-3 py-2">
                  <div>
                    <p className="font-medium text-navy-900">{att.title}</p>
                    <p className="font-mono text-slate-600">{att.reference}</p>
                  </div>
                  <span className="text-[11px] text-slate-400">{formatDate(att.addedAt)}</span>
                </div>
              ))}
              {canEdit && (
                <div className="grid gap-2 pt-1 sm:grid-cols-5">
                  <Input
                    value={evidenceTitle}
                    onChange={(e) => setEvidenceTitle(e.target.value)}
                    placeholder="Evidence title"
                    className="sm:col-span-2"
                  />
                  <Input
                    value={evidenceRef}
                    onChange={(e) => setEvidenceRef(e.target.value)}
                    placeholder="Ticket ID / UTR / URL"
                    className="sm:col-span-2"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!evidenceTitle.trim() || !evidenceRef.trim()}
                    onClick={() => {
                      updateDiscrepancy.mutate({
                        evidenceAttachment: {
                          title: evidenceTitle.trim(),
                          reference: evidenceRef.trim(),
                        },
                      });
                      setEvidenceTitle('');
                      setEvidenceRef('');
                    }}
                  >
                    Attach
                  </Button>
                </div>
              )}
            </div>

            {/* Activity Timeline & Internal Notes */}
            <div className="space-y-3">
              <h4 className="font-semibold uppercase tracking-wider text-slate-500">
                Investigation Timeline
              </h4>

              {canEdit && (
                <div className="space-y-2">
                  <Textarea
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Add an internal finance investigation note..."
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!noteInput.trim() || addNoteMutation.isPending}
                    onClick={() => addNoteMutation.mutate(noteInput.trim())}
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    Add Note
                  </Button>
                </div>
              )}

              <div className="space-y-2">
                {notes.length === 0 ? (
                  <p className="text-slate-500">No investigation activity recorded yet.</p>
                ) : (
                  notes.map((n) => (
                    <div key={n._id} className="rounded-md border border-slate-200 bg-white p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-navy-900">{n.authorName}</span>
                        <span className="text-[11px] text-slate-400">
                          {formatDateTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">{n.note}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>
    </AppShell>
  );
}
