'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  PlayCircle,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { LoadingState, PaginationBar } from '@/components/ui/states';
import { API_BASE_URL, apiRequest } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { PaginatedResponse } from '@/types';

type SourceType = 'orders' | 'gateway' | 'bank' | 'refunds';

interface FieldSpec {
  key: string;
  label: string;
  required: boolean;
}

interface UploadedJob {
  id: string;
  filename: string;
  fileFormat: 'csv' | 'xlsx';
  sourceType: SourceType;
  status: string;
  headers: string[];
  suggestedMapping: Record<string, string>;
  fieldSpecs: FieldSpec[];
  previewRows: Array<Record<string, unknown>>;
  totalRows: number;
}

interface ValidationResult {
  validCount: number;
  failedCount: number;
  duplicateInFileCount: number;
  errors: Array<{ rowNumber: number; field: string; message: string; rawValue?: string }>;
}

interface ImportHistoryItem {
  id: string;
  filename: string;
  fileFormat: 'csv' | 'xlsx';
  sourceType: SourceType;
  status: string;
  totalRows: number;
  successfulRows: number;
  failedRows: number;
  errorCount: number;
  uploadedBy?: { name: string; email: string };
  confirmedAt?: string;
  createdAt: string;
}

export default function ImportsPage() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id;
  const canImport = activeWorkspace?.role !== 'viewer';

  const [sourceType, setSourceType] = useState<SourceType>('orders');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [uploadedJob, setUploadedJob] = useState<UploadedJob | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [confirmSummary, setConfirmSummary] = useState<{
    successfulRows: number;
    failedRows: number;
    status: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);

  const historyQuery = useQuery({
    queryKey: ['import-history', wsId, historyPage],
    queryFn: () => apiRequest<PaginatedResponse<ImportHistoryItem>>(`/imports?page=${historyPage}&limit=10`),
    enabled: Boolean(wsId),
  });

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error('Choose a CSV or XLSX file first');
      const formData = new FormData();
      formData.append('sourceType', sourceType);
      formData.append('file', selectedFile);
      return apiRequest<{ importJob: UploadedJob }>('/imports', {
        method: 'POST',
        body: formData,
      });
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setUploadedJob(res.importJob);
      setColumnMapping(res.importJob.suggestedMapping);
      setValidation(null);
      setConfirmSummary(null);
      setStep(2);
      queryClient.invalidateQueries({ queryKey: ['import-history', wsId] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed');
    },
  });

  const validateMutation = useMutation({
    mutationFn: async () => {
      if (!uploadedJob) throw new Error('No active upload');
      return apiRequest<ValidationResult>(`/imports/${uploadedJob.id}/validate`, {
        method: 'POST',
        body: JSON.stringify({ columnMapping }),
      });
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setValidation(res);
      setStep(3);
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Validation failed');
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!uploadedJob) throw new Error('No active upload');
      return apiRequest<{
        importJob: { successfulRows: number; failedRows: number; status: string };
      }>(`/imports/${uploadedJob.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ columnMapping }),
      });
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setConfirmSummary(res.importJob);
      setStep(4);
      queryClient.invalidateQueries({ queryKey: ['import-history', wsId] });
      queryClient.invalidateQueries({ queryKey: ['analytics-overview', wsId] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Import confirmation failed');
    },
  });

  const resetWizard = () => {
    setSelectedFile(null);
    setUploadedJob(null);
    setColumnMapping({});
    setValidation(null);
    setConfirmSummary(null);
    setErrorMsg(null);
    setStep(1);
  };

  return (
    <AppShell
      title="Data Import Center"
      subtitle="Upload CSV or Excel (.xlsx) reports, preview rows, map columns, and validate before committing."
      actions={
        <Link href="/reconciliation/runs">
          <Button variant="outline" size="sm">
            <PlayCircle className="h-3.5 w-3.5" />
            Go to Reconciliation
          </Button>
        </Link>
      }
    >
      <div className="space-y-6">
        {/* Sample CSV Downloads */}
        <Card>
          <CardHeader>
            <CardTitle>Download Sample INR Datasets</CardTitle>
            <CardDescription>
              Use these realistic Indian D2C e-commerce CSV templates to test column mapping,
              validation, and reconciliation edge cases.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2.5">
            {(
              [
                { type: 'orders', label: 'Orders Sample CSV' },
                { type: 'gateway', label: 'Gateway Report Sample CSV' },
                { type: 'bank', label: 'Bank Statement Sample CSV' },
                { type: 'refunds', label: 'Refunds Sample CSV' },
              ] as const
            ).map((s) => (
              <a key={s.type} href={`${API_BASE_URL}/samples/download/${s.type}`}>
                <Button variant="outline" size="sm">
                  <Download className="h-3.5 w-3.5" />
                  {s.label}
                </Button>
              </a>
            ))}
          </CardContent>
        </Card>

        {/* 10-Step Guided Wizard */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Import Wizard</CardTitle>
                <CardDescription>
                  1. Upload &amp; Detect → 2. Preview &amp; Map Columns → 3. Validate Errors → 4. Confirm &amp; Persist
                </CardDescription>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                {[1, 2, 3, 4].map((idx) => (
                  <Badge key={idx} tone={step === idx ? 'blue' : step > idx ? 'emerald' : 'neutral'}>
                    Step {idx}
                  </Badge>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {!canImport && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                Your role is <strong>Viewer</strong>. Only Analysts, Admins, or Owners can import files.
              </div>
            )}

            {errorMsg && (
              <div className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {step === 1 && (
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Data Source Type
                  </label>
                  <Select
                    value={sourceType}
                    onChange={(e) => setSourceType(e.target.value as SourceType)}
                    disabled={!canImport}
                  >
                    <option value="orders">1. Orders Ledger</option>
                    <option value="gateway">2. Payment Gateway Transactions</option>
                    <option value="bank">3. Bank Statement</option>
                    <option value="refunds">4. Refund Records</option>
                  </Select>
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Upload CSV or XLSX File (max 10 MB)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      disabled={!canImport}
                      onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                      className="block w-full max-w-sm text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100"
                    />
                    <Button
                      variant="primary"
                      disabled={!canImport || !selectedFile || uploadMutation.isPending}
                      onClick={() => uploadMutation.mutate()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploadMutation.isPending ? 'Parsing...' : 'Upload & Preview'}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {step === 2 && uploadedJob && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
                  <div>
                    <strong className="text-navy-900">{uploadedJob.filename}</strong> • Format:{' '}
                    <span className="uppercase">{uploadedJob.fileFormat}</span> •{' '}
                    <strong>{uploadedJob.totalRows}</strong> rows detected
                  </div>
                  <Button variant="ghost" size="sm" onClick={resetWizard}>
                    Start Over
                  </Button>
                </div>

                {/* Column Mapping */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Map File Columns to SettlementLens Fields
                  </h4>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {uploadedJob.fieldSpecs.map((spec) => (
                      <div key={spec.key} className="rounded-md border border-slate-200 p-3">
                        <label className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700">
                          <span>{spec.label}</span>
                          {spec.required && <Badge tone="rose">Required</Badge>}
                        </label>
                        <Select
                          value={columnMapping[spec.key] ?? ''}
                          onChange={(e) =>
                            setColumnMapping((prev) => ({
                              ...prev,
                              [spec.key]: e.target.value,
                            }))
                          }
                          className="h-8 text-xs"
                        >
                          <option value="">-- Not Mapped --</option>
                          {uploadedJob.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Preview Table */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Raw Row Preview (First {uploadedJob.previewRows.length} rows)
                  </h4>
                  <div className="overflow-x-auto rounded-md border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <tr>
                          {uploadedJob.headers.map((h) => (
                            <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {uploadedJob.previewRows.slice(0, 5).map((row, idx) => (
                          <tr key={idx}>
                            {uploadedJob.headers.map((h) => (
                              <td key={h} className="whitespace-nowrap px-3 py-2 text-slate-700">
                                {String(row[h] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={resetWizard}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    disabled={validateMutation.isPending}
                    onClick={() => validateMutation.mutate()}
                  >
                    {validateMutation.isPending ? 'Validating...' : 'Validate Mapping & Rows'}
                  </Button>
                </div>
              </div>
            )}

            {step === 3 && uploadedJob && validation && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
                    <p className="text-xs text-emerald-700">Valid Rows Ready</p>
                    <p className="mt-1 text-xl font-bold text-emerald-900 tabular-nums">
                      {validation.validCount}
                    </p>
                  </div>
                  <div className="rounded-md border border-rose-200 bg-rose-50 p-3">
                    <p className="text-xs text-rose-700">Invalid / Rejected Rows</p>
                    <p className="mt-1 text-xl font-bold text-rose-900 tabular-nums">
                      {validation.failedCount}
                    </p>
                  </div>
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
                    <p className="text-xs text-amber-800">Duplicate Rows in File</p>
                    <p className="mt-1 text-xl font-bold text-amber-900 tabular-nums">
                      {validation.duplicateInFileCount}
                    </p>
                  </div>
                </div>

                {validation.errors.length > 0 && (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold text-rose-800">
                      Validation Errors (Never silently discarded)
                    </h4>
                    <div className="max-h-56 overflow-y-auto rounded-md border border-rose-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-rose-200 bg-rose-50 text-rose-800">
                          <tr>
                            <th className="px-3 py-2">Row #</th>
                            <th className="px-3 py-2">Field</th>
                            <th className="px-3 py-2">Error</th>
                            <th className="px-3 py-2">Raw Value</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rose-100 bg-white">
                          {validation.errors.map((err, i) => (
                            <tr key={i}>
                              <td className="px-3 py-1.5 font-mono">{err.rowNumber}</td>
                              <td className="px-3 py-1.5 font-medium">{err.field}</td>
                              <td className="px-3 py-1.5 text-rose-700">{err.message}</td>
                              <td className="px-3 py-1.5 font-mono text-slate-500">
                                {err.rawValue ?? '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="flex justify-between">
                  <Button variant="outline" onClick={() => setStep(2)}>
                    Back to Column Mapping
                  </Button>
                  <Button
                    variant="primary"
                    disabled={validation.validCount === 0 || confirmMutation.isPending}
                    onClick={() => confirmMutation.mutate()}
                  >
                    {confirmMutation.isPending
                      ? 'Saving to MongoDB...'
                      : `Confirm & Import ${validation.validCount} Valid Rows`}
                  </Button>
                </div>
              </div>
            )}

            {step === 4 && confirmSummary && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-700" />
                  <div>
                    <h4 className="text-sm font-semibold text-emerald-950">
                      Import Completed ({confirmSummary.status})
                    </h4>
                    <p className="mt-1 text-xs text-emerald-800">
                      Successfully persisted <strong>{confirmSummary.successfulRows}</strong>{' '}
                      normalized records to MongoDB ({confirmSummary.failedRows} failed validation).
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button variant="primary" size="sm" onClick={resetWizard}>
                        Import Another File
                      </Button>
                      <Link href="/reconciliation/runs">
                        <Button variant="outline" size="sm">
                          Run Reconciliation Engine
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Import History Table */}
        <Card>
          <CardHeader>
            <CardTitle>Import History</CardTitle>
            <CardDescription>Audit log of all uploaded CSV and Excel batches</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {historyQuery.isLoading ? (
              <div className="p-6">
                <LoadingState message="Loading import history..." />
              </div>
            ) : (historyQuery.data?.items.length ?? 0) === 0 ? (
              <p className="p-6 text-xs text-slate-500">No files uploaded to this workspace yet.</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-medium">Filename</th>
                        <th className="px-4 py-3 font-medium">Source</th>
                        <th className="px-4 py-3 font-medium">Format</th>
                        <th className="px-4 py-3 font-medium text-right">Total</th>
                        <th className="px-4 py-3 font-medium text-right">Imported</th>
                        <th className="px-4 py-3 font-medium text-right">Failed</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {historyQuery.data?.items.map((job) => (
                        <tr key={job.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-medium text-navy-900">
                            <span className="inline-flex items-center gap-1.5">
                              <FileSpreadsheet className="h-3.5 w-3.5 text-slate-400" />
                              {job.filename}
                            </span>
                          </td>
                          <td className="px-4 py-3 capitalize">{job.sourceType}</td>
                          <td className="px-4 py-3 uppercase text-slate-500">{job.fileFormat}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{job.totalRows}</td>
                          <td className="px-4 py-3 text-right font-medium text-emerald-700 tabular-nums">
                            {job.successfulRows}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-rose-600 tabular-nums">
                            {job.failedRows}
                          </td>
                          <td className="px-4 py-3">
                            <StatusBadge status={job.status} />
                          </td>
                          <td className="px-4 py-3 text-slate-500">{formatDateTime(job.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginationBar
                  pagination={historyQuery.data?.pagination}
                  onPageChange={setHistoryPage}
                />
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
