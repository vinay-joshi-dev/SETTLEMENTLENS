'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AppProviders';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { WorkspaceMemberRecord, WorkspaceRole } from '@/types';

export default function UserManagementPage() {
  const { activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const wsId = activeWorkspace?.id;
  const canManage = activeWorkspace?.role === 'owner' || activeWorkspace?.role === 'admin';

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'analyst' | 'viewer'>('analyst');
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const membersQuery = useQuery({
    queryKey: ['workspace-members', wsId],
    queryFn: () => apiRequest<{ members: WorkspaceMemberRecord[] }>('/workspaces/members'),
    enabled: Boolean(wsId),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiRequest('/workspaces/members', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), role }),
      }),
    onSuccess: () => {
      setEmail('');
      setFeedbackError(null);
      queryClient.invalidateQueries({ queryKey: ['workspace-members', wsId] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : 'Unable to add member');
    },
  });

  const roleMutation = useMutation({
    mutationFn: ({ memberId, nextRole }: { memberId: string; nextRole: WorkspaceRole }) =>
      apiRequest(`/workspaces/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      }),
    onSuccess: () => {
      setFeedbackError(null);
      queryClient.invalidateQueries({ queryKey: ['workspace-members', wsId] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : 'Unable to update role');
    },
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) =>
      apiRequest(`/workspaces/members/${memberId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setFeedbackError(null);
      queryClient.invalidateQueries({ queryKey: ['workspace-members', wsId] });
    },
  });

  return (
    <AppShell
      title="User Management & Access Control"
      subtitle="Manage workspace membership and role-based permissions (Owner, Admin, Analyst, Viewer)."
    >
      <div className="space-y-6">
        {canManage && (
          <Card>
            <CardHeader>
              <CardTitle>Add Team Member</CardTitle>
              <CardDescription>
                Add an existing registered user to this workspace by email address.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {feedbackError && (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {feedbackError}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-4">
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="colleague@company.in"
                  className="sm:col-span-2"
                />
                <Select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'admin' | 'analyst' | 'viewer')}
                >
                  <option value="analyst">Analyst (Import &amp; Reconcile)</option>
                  <option value="admin">Admin (Settings &amp; Users)</option>
                  <option value="viewer">Viewer (Read-only)</option>
                </Select>
                <Button
                  variant="primary"
                  disabled={!email.trim() || inviteMutation.isPending}
                  onClick={() => inviteMutation.mutate()}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add Member
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Workspace Members</CardTitle>
            <CardDescription>Authorized users for {activeWorkspace?.name}</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {membersQuery.isLoading ? (
              <div className="p-6">
                <LoadingState />
              </div>
            ) : membersQuery.isError ? (
              <div className="p-6">
                <ErrorState message={membersQuery.error.message} />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-medium">Name</th>
                      <th className="px-4 py-3 font-medium">Email</th>
                      <th className="px-4 py-3 font-medium">Role</th>
                      <th className="px-4 py-3 font-medium">Joined</th>
                      {canManage && <th className="px-4 py-3 font-medium text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {membersQuery.data?.members.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3 font-medium text-navy-900">{m.name}</td>
                        <td className="px-4 py-3 text-slate-600">{m.email}</td>
                        <td className="px-4 py-3">
                          {canManage && m.role !== 'owner' ? (
                            <Select
                              value={m.role}
                              onChange={(e) =>
                                roleMutation.mutate({
                                  memberId: m.id,
                                  nextRole: e.target.value as WorkspaceRole,
                                })
                              }
                              className="h-8 w-32 text-xs"
                            >
                              <option value="admin">Admin</option>
                              <option value="analyst">Analyst</option>
                              <option value="viewer">Viewer</option>
                            </Select>
                          ) : (
                            <Badge tone="blue" className="capitalize">
                              {m.role}
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-500">{formatDate(m.joinedAt)}</td>
                        {canManage && (
                          <td className="px-4 py-3 text-right">
                            {m.role !== 'owner' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => removeMutation.mutate(m.id)}
                                disabled={removeMutation.isPending}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                              </Button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
