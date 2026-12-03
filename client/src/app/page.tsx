'use client';

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  GitCompareArrows,
  Landmark,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/button';
import { apiRequest } from '@/lib/api';

const DISCREPANCY_CHECKS = [
  'Missing gateway payments',
  'Missing bank settlements',
  'Duplicate gateway captures',
  'Order vs gateway amount mismatches',
  'Unexpected gateway fee & GST deductions',
  'Partial bank settlements',
  'Delayed T+N settlement payouts',
  'Refund amount & orphan mismatches',
  'Unmatched inward bank credits',
  'Unknown gateway transactions',
];

export default function LandingPage() {
  const router = useRouter();
  const { user, refreshSession } = useAuth();
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);

  const launchDemo = async () => {
    setDemoLoading(true);
    setDemoError(null);
    try {
      await apiRequest('/samples/demo-session', { method: 'POST' });
      await refreshSession();
      router.push('/dashboard');
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Unable to start demo session');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-navy-900 text-white">
              <ShieldCheck className="h-4 w-4 text-blue-400" />
            </div>
            <span className="text-base font-bold tracking-tight text-navy-900">SettlementLens</span>
          </div>
          <div className="flex items-center gap-3">
            {user ? (
              <Link href="/dashboard">
                <Button variant="primary">Open Dashboard</Button>
              </Link>
            ) : (
              <>
                <Link href="/login">
                  <Button variant="ghost">Sign In</Button>
                </Link>
                <Link href="/register">
                  <Button variant="default">Create Workspace</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="border-b border-slate-200 bg-slate-50/70 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800">
                <span>Financial Reconciliation SaaS</span>
                <span className="text-blue-400">•</span>
                <span>Every transaction accounted for</span>
              </div>
              <h1 className="mt-5 text-3xl font-bold tracking-tight text-navy-950 sm:text-4xl">
                Automated payment reconciliation across orders, gateways, refunds, and bank settlements.
              </h1>
              <p className="mt-4 text-base leading-relaxed text-slate-600">
                Stop manually cross-checking CSV and Excel spreadsheets. SettlementLens ingests
                your order ledger, payment gateway reports, bank statements, and refund logs to
                verify every rupee in integer paise precision—surfacing fee overcharges, partial
                payouts, missing credits, and timing delays in seconds.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={launchDemo}
                  disabled={demoLoading}
                >
                  {demoLoading ? 'Preparing Demo Workspace...' : 'Explore Live Demo Workspace'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
                <Link href="/register">
                  <Button variant="outline" size="lg">
                    Start Your Own Workspace
                  </Button>
                </Link>
              </div>
              {demoError && (
                <p className="mt-3 text-xs font-medium text-rose-600">{demoError}</p>
              )}
              <p className="mt-3 text-xs text-slate-500">
                Works 100% with uploaded CSV &amp; XLSX reports—no paid bank or gateway API keys required.
              </p>
            </div>
          </div>
        </section>

        <section className="border-b border-slate-200 py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-lg font-semibold text-navy-900">Four-Stage Reconciliation Pipeline</h2>
            <p className="mt-1 text-sm text-slate-600">
              Deterministic matching first, transparent confidence scoring for fuzzy matches, and
              full auditability on every manual action.
            </p>
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  icon: FileSpreadsheet,
                  title: '1. Structured Import',
                  body: 'Upload CSV or XLSX files, map custom headers, validate amounts and dates row-by-row without silent drops.',
                },
                {
                  icon: GitCompareArrows,
                  title: '2. Deterministic + Fuzzy Match',
                  body: 'Links Orders → Gateway → Bank UTR → Refunds with fee-adjusted settlement math and transparent confidence scores.',
                },
                {
                  icon: AlertTriangle,
                  title: '3. Discrepancy Investigation',
                  body: 'Categorizes 10 discrepancy types with severity ratings, team assignment, internal notes, evidence, and resolution workflows.',
                },
                {
                  icon: Landmark,
                  title: '4. Settlement & Audit Trail',
                  body: 'Tracks T+N expected vs actual bank credit dates, effective gateway MDR + GST rates, and immutable audit logs.',
                },
              ].map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.title}
                    className="rounded-lg border border-slate-200 bg-white p-5"
                  >
                    <div className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-50 text-blue-700">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h3 className="mt-4 text-sm font-semibold text-navy-900">{step.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{step.body}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="py-14">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-6">
              <h2 className="text-base font-semibold text-navy-900">
                10 Discrepancy Types Automatically Detected
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Fees, GST, refunds, timing delays, and partial tranches are accounted for separately.
              </p>
              <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                {DISCREPANCY_CHECKS.map((item) => (
                  <div key={item} className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6">
              <div className="flex items-center gap-2 text-navy-900">
                <Lock className="h-4 w-4 text-blue-600" />
                <h2 className="text-base font-semibold">Enterprise Controls &amp; Governance</h2>
              </div>
              <ul className="mt-4 space-y-2.5 text-xs text-slate-700">
                <li>• Strict workspace-level data isolation enforced on every API endpoint</li>
                <li>• Role-based access control: Owner, Admin, Analyst, and Viewer</li>
                <li>• HTTP-only cookie sessions, bcrypt password hashing, and rate-limited auth</li>
                <li>• Integer minor-unit (paise) storage to eliminate floating-point rounding bugs</li>
                <li>• Complete audit history for logins, imports, overrides, exports, and permissions</li>
              </ul>
              <div className="mt-6 flex gap-3">
                <Link href="/login">
                  <Button variant="outline" size="sm">
                    Sign In
                  </Button>
                </Link>
                <Button variant="primary" size="sm" onClick={launchDemo} disabled={demoLoading}>
                  Launch Demo Workspace
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
