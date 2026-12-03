'use client';

import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Building2,
  CreditCard,
  FileSpreadsheet,
  GitCompareArrows,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  PlayCircle,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/states';
import { cn } from '@/lib/utils';

interface NavSection {
  label: string;
  items: Array<{ href: string; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_SECTIONS: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/analytics', label: 'Reports & Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Transactions',
    items: [
      { href: '/transactions', label: 'All Transactions', icon: ArrowLeftRight },
      { href: '/transactions/orders', label: 'Orders', icon: ShoppingBag },
      { href: '/transactions/gateway', label: 'Gateway Records', icon: CreditCard },
      { href: '/transactions/bank', label: 'Bank Statements', icon: Landmark },
      { href: '/transactions/refunds', label: 'Refunds', icon: RotateCcw },
    ],
  },
  {
    label: 'Reconciliation',
    items: [
      { href: '/imports', label: 'Import Data', icon: FileSpreadsheet },
      { href: '/reconciliation/runs', label: 'Reconciliation Runs', icon: PlayCircle },
      { href: '/reconciliation/results', label: 'Match Results', icon: GitCompareArrows },
      { href: '/discrepancies', label: 'Investigations', icon: AlertTriangle },
      { href: '/settlements', label: 'Settlement Tracking', icon: Activity },
    ],
  },
  {
    label: 'Governance',
    items: [
      { href: '/audit-logs', label: 'Audit Logs', icon: History },
      { href: '/settings/workspace', label: 'Workspace Settings', icon: Settings },
      { href: '/settings/users', label: 'User Management', icon: Users },
    ],
  },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, workspaces, activeWorkspace, isLoading, setActiveWorkspaceId, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login');
    }
  }, [isLoading, user, router]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-md">
          <LoadingState message="Verifying workspace session..." />
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-navy-900 text-white">
            <ShieldCheck className="h-4 w-4 text-blue-400" />
          </div>
          <div>
            <span className="block text-sm font-bold tracking-tight text-navy-900">
              SettlementLens
            </span>
            <span className="block text-[10px] font-medium text-slate-500">
              Payment Reconciliation
            </span>
          </div>
        </Link>
        <button
          className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="border-b border-slate-200 p-3">
        <label className="mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-500">
          <Building2 className="h-3 w-3" />
          Active Workspace
        </label>
        <Select
          value={activeWorkspace?.id ?? ''}
          onChange={(e) => setActiveWorkspaceId(e.target.value)}
          className="h-8 text-xs font-medium"
        >
          {workspaces.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.name} ({ws.role})
            </option>
          ))}
        </Select>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label}>
            <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {section.label}
            </p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors',
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
                    )}
                  >
                    <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-blue-600' : 'text-slate-400')} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-3">
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-navy-900">{user.name}</p>
            <p className="truncate text-[11px] text-slate-500">{user.email}</p>
          </div>
          {activeWorkspace && (
            <Badge tone="blue" className="capitalize">
              {activeWorkspace.role}
            </Badge>
          )}
        </div>
        <Button variant="outline" size="sm" className="w-full justify-start" onClick={handleLogout}>
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-64 border-r border-slate-200 bg-white">
            {sidebarContent}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {activeWorkspace?.isDemo && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <span className="font-semibold">Demo Workspace Active:</span> Displaying sample INR
            records for fictional D2C merchant <em>Kaveri Home Goods Pvt Ltd</em>. Do not treat
            sample numbers as live banking data.
          </div>
        )}

        <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-navy-900 sm:text-lg">{title}</h1>
              {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
