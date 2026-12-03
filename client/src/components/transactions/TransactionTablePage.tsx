'use client';

import { useQuery } from '@tanstack/react-query';
import { Download, Search } from 'lucide-react';
import React, { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Drawer } from '@/components/ui/drawer';
import { Input, Select } from '@/components/ui/input';
import { EmptyState, ErrorState, LoadingState, PaginationBar } from '@/components/ui/states';
import { apiRequest, buildExportUrl } from '@/lib/api';
import { PaginatedResponse } from '@/types';

export interface ColumnDef<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (item: T) => React.ReactNode;
}

export function TransactionTablePage<T extends { _id: string; reconciliationStatus: string; rawRow?: Record<string, string> }>({
  title,
  subtitle,
  endpoint,
  columns,
  drawerTitle,
  renderDrawerDetails,
  defaultSortField,
}: {
  title: string;
  subtitle: string;
  endpoint: string;
  columns: ColumnDef<T>[];
  drawerTitle: (item: T) => string;
  renderDrawerDetails: (item: T) => React.ReactNode;
  defaultSortField: string;
}) {
  const { activeWorkspace } = useAuth();
  const wsId = activeWorkspace?.id;

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [recStatus, setRecStatus] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [selected, setSelected] = useState<T | null>(null);

  const queryParams = new URLSearchParams({
    page: String(page),
    limit: '15',
    sortBy: defaultSortField,
    sortOrder,
  });
  if (search.trim()) queryParams.set('search', search.trim());
  if (recStatus !== 'all') queryParams.set('reconciliationStatus', recStatus);
  if (fromDate) queryParams.set('from', fromDate);
  if (toDate) queryParams.set('to', toDate);

  const query = useQuery({
    queryKey: ['tx-table', endpoint, wsId, page, search, recStatus, fromDate, toDate, sortOrder],
    queryFn: () => apiRequest<PaginatedResponse<T>>(`${endpoint}?${queryParams.toString()}`),
    enabled: Boolean(wsId),
  });

  const exportUrl = buildExportUrl(endpoint, {
    search: search.trim() || undefined,
    reconciliationStatus: recStatus !== 'all' ? recStatus : undefined,
    from: fromDate || undefined,
    to: toDate || undefined,
  });

  return (
    <AppShell
      title={title}
      subtitle={subtitle}
      actions={
        <a href={exportUrl}>
          <Button variant="outline" size="sm">
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </a>
      }
    >
      <div className="space-y-4">
        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-5">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, reference, customer, UTR..."
                className="pl-9"
              />
            </div>

            <Select
              value={recStatus}
              onChange={(e) => {
                setRecStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Reconciliation Statuses</option>
              <option value="matched">Matched</option>
              <option value="probable_match">Probable Match</option>
              <option value="needs_review">Needs Review</option>
              <option value="unmatched">Unmatched</option>
              <option value="disputed">Disputed</option>
              <option value="unreconciled">Unreconciled</option>
            </Select>

            <Input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              aria-label="From date"
            />
            <div className="flex gap-2">
              <Input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                aria-label="To date"
              />
              <Select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as 'asc' | 'desc')}
                className="w-28 shrink-0"
              >
                <option value="desc">Newest</option>
                <option value="asc">Oldest</option>
              </Select>
            </div>
          </div>
        </Card>

        {query.isLoading ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
        ) : (query.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            title="No matching records"
            description="Adjust your search or date filters, or import new transaction files."
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    {columns.map((col) => (
                      <th
                        key={col.key}
                        className={`whitespace-nowrap px-4 py-3 font-medium ${
                          col.align === 'right' ? 'text-right' : ''
                        }`}
                      >
                        {col.header}
                      </th>
                    ))}
                    <th className="px-4 py-3 font-medium">Reconciliation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {query.data?.items.map((item) => (
                    <tr
                      key={item._id}
                      onClick={() => setSelected(item)}
                      className="cursor-pointer transition-colors hover:bg-blue-50/40"
                    >
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={`whitespace-nowrap px-4 py-3 ${
                            col.align === 'right' ? 'text-right tabular-nums' : ''
                          }`}
                        >
                          {col.render(item)}
                        </td>
                      ))}
                      <td className="px-4 py-3">
                        <StatusBadge status={item.reconciliationStatus} />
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
        title={selected ? drawerTitle(selected) : ''}
        subtitle="Normalized database record and original imported payload"
      >
        {selected && (
          <div className="space-y-6">
            {renderDrawerDetails(selected)}
            {selected.rawRow && Object.keys(selected.rawRow).length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Original Imported Row
                </h4>
                <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-slate-50 text-xs">
                  {Object.entries(selected.rawRow).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 px-3 py-2">
                      <span className="font-medium text-slate-600">{k}</span>
                      <span className="font-mono text-slate-900">{v || '—'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
