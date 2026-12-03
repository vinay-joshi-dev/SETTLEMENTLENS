'use client';

import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api';

export default function WorkspaceSettingsPage() {
  const { activeWorkspace, refreshSession, setActiveWorkspaceId } = useAuth();
  const canEdit = activeWorkspace?.role === 'owner' || activeWorkspace?.role === 'admin';

  const [name, setName] = useState('');
  const [amountTolerancePaise, setAmountTolerancePaise] = useState(100);
  const [dateWindowDays, setDateWindowDays] = useState(5);
  const [expectedSettlementDays, setExpectedSettlementDays] = useState(2);
  const [expectedGatewayFeeBps, setExpectedGatewayFeeBps] = useState(200);
  const [gstOnFeeBps, setGstOnFeeBps] = useState(1800);
  const [fuzzyMatchThreshold, setFuzzyMatchThreshold] = useState(65);
  const [savedBanner, setSavedBanner] = useState(false);

  const [newWsName, setNewWsName] = useState('');

  useEffect(() => {
    if (activeWorkspace) {
      setName(activeWorkspace.name);
      setAmountTolerancePaise(activeWorkspace.settings.amountTolerancePaise);
      setDateWindowDays(activeWorkspace.settings.dateWindowDays);
      setExpectedSettlementDays(activeWorkspace.settings.expectedSettlementDays);
      setExpectedGatewayFeeBps(activeWorkspace.settings.expectedGatewayFeeBps);
      setGstOnFeeBps(activeWorkspace.settings.gstOnFeeBps);
      setFuzzyMatchThreshold(activeWorkspace.settings.fuzzyMatchThreshold);
    }
  }, [activeWorkspace]);

  const updateMutation = useMutation({
    mutationFn: () =>
      apiRequest('/workspaces/current', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          settings: {
            amountTolerancePaise: Number(amountTolerancePaise),
            dateWindowDays: Number(dateWindowDays),
            expectedSettlementDays: Number(expectedSettlementDays),
            expectedGatewayFeeBps: Number(expectedGatewayFeeBps),
            gstOnFeeBps: Number(gstOnFeeBps),
            fuzzyMatchThreshold: Number(fuzzyMatchThreshold),
          },
        }),
      }),
    onSuccess: async () => {
      setSavedBanner(true);
      await refreshSession();
      setTimeout(() => setSavedBanner(false), 3000);
    },
  });

  const createWsMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ workspace: { id: string } }>('/workspaces', {
        method: 'POST',
        body: JSON.stringify({ name: newWsName.trim(), currency: 'INR' }),
      }),
    onSuccess: async (res) => {
      setNewWsName('');
      await refreshSession();
      setActiveWorkspaceId(res.workspace.id);
    },
  });

  return (
    <AppShell
      title="Workspace Settings"
      subtitle="Configure reconciliation tolerances, T+N settlement timing rules, and expected gateway fee schedules."
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Reconciliation &amp; Settlement Rules</CardTitle>
            <CardDescription>
              All monetary tolerances are stored in paise; fee percentages use basis points (100 bps = 1%).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {savedBanner && (
              <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                Workspace settings updated and logged to Audit Trail.
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Workspace Name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canEdit}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Amount Tolerance (Paise)
                </label>
                <Input
                  type="number"
                  value={amountTolerancePaise}
                  onChange={(e) => setAmountTolerancePaise(Number(e.target.value))}
                  disabled={!canEdit}
                />
                <p className="mt-1 text-[11px] text-slate-500">100 paise = ₹1.00 rounding allowance</p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Date Matching Window (Days)
                </label>
                <Input
                  type="number"
                  value={dateWindowDays}
                  onChange={(e) => setDateWindowDays(Number(e.target.value))}
                  disabled={!canEdit}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Expected Settlement Cycle (T+N Days)
                </label>
                <Input
                  type="number"
                  value={expectedSettlementDays}
                  onChange={(e) => setExpectedSettlementDays(Number(e.target.value))}
                  disabled={!canEdit}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Expected Gateway MDR (Basis Points)
                </label>
                <Input
                  type="number"
                  value={expectedGatewayFeeBps}
                  onChange={(e) => setExpectedGatewayFeeBps(Number(e.target.value))}
                  disabled={!canEdit}
                />
                <p className="mt-1 text-[11px] text-slate-500">200 bps = 2.00%</p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  GST on Gateway Fee (Basis Points)
                </label>
                <Input
                  type="number"
                  value={gstOnFeeBps}
                  onChange={(e) => setGstOnFeeBps(Number(e.target.value))}
                  disabled={!canEdit}
                />
                <p className="mt-1 text-[11px] text-slate-500">1800 bps = 18.00%</p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Fuzzy Confidence Threshold (%)
                </label>
                <Input
                  type="number"
                  value={fuzzyMatchThreshold}
                  onChange={(e) => setFuzzyMatchThreshold(Number(e.target.value))}
                  disabled={!canEdit}
                />
              </div>
            </div>

            {canEdit && (
              <div className="pt-2">
                <Button
                  variant="primary"
                  disabled={updateMutation.isPending}
                  onClick={() => updateMutation.mutate()}
                >
                  {updateMutation.isPending ? 'Saving...' : 'Save Workspace Rules'}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Create New Workspace</CardTitle>
            <CardDescription>
              Provision a separate isolated ledger for another entity or brand.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="e.g. Kaveri Exports Pvt Ltd"
            />
            <Button
              variant="outline"
              className="w-full"
              disabled={!newWsName.trim() || createWsMutation.isPending}
              onClick={() => createWsMutation.mutate()}
            >
              <Plus className="h-3.5 w-3.5" />
              {createWsMutation.isPending ? 'Creating...' : 'Create Workspace'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
