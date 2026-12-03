'use client';

import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState, PaginationBar } from '@/components/ui/states';
import { apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { AuditLogRecord, PaginatedResponse } from '@/types';

export default function AuditLogsPage() {
  const { activeWorkspace } = useAuth();
  const wsId = activeWorkspace?.id;
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('all');

  const sp = new URLSearchParams({ page: String(page), limit: '25' });
  if (search.trim()) sp.set('search', search.trim());
  if (entityType !== 'all') sp.set('entityType', entityType);

  const query = useQuery({
    queryKey: ['audit-logs', wsId, page, search, entityType],
    queryFn: () => apiRequest<PaginatedResponse<AuditLogRecord>>(`/audit-logs?${sp.toString()}`),
    enabled: Boolean(wsId),
  });

  return (
    <AppShell
      title="Audit Logs"
      subtitle="Immutable trail of logins, file imports, reconciliation runs, discrepancy updates, exports, and permission changes."
    >
      <div className="space-y-4">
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
                placeholder="Search actor email, action..."
                className="pl-9"
              />
            </div>
            <Select
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Entity Types</option>
              <option value="User">User</option>
              <option value="ImportJob">ImportJob</option>
              <option value="ReconciliationRun">ReconciliationRun</option>
              <option value="ReconciliationMatch">ReconciliationMatch</option>
              <option value="Discrepancy">Discrepancy</option>
              <option value="Workspace">Workspace</option>
              <option value="WorkspaceMember">WorkspaceMember</option>
            </Select>
          </div>
        </Card>

        {query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
        ) : (query.data?.items.length ?? 0) === 0 ? (
          <EmptyState title="No audit events found" description="No activity matches your filters." />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Timestamp</th>
                    <th className="px-4 py-3 font-medium">Actor</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                    <th className="px-4 py-3 font-medium">Entity</th>
                    <th className="px-4 py-3 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {query.data?.items.map((log) => (
                    <tr key={log._id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-navy-900">{log.actorEmail}</td>
                      <td className="px-4 py-3">
                        <Badge tone="blue" className="font-mono">
                          {log.action}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{log.entityType}</td>
                      <td className="max-w-md truncate px-4 py-3 font-mono text-[11px] text-slate-500">
                        {log.details ? JSON.stringify(log.details) : '—'}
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
    </AppShell>
  );
}
