'use client';

import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  apiRequest,
  clearStoredWorkspaceId,
  getStoredWorkspaceId,
  setStoredWorkspaceId,
} from '@/lib/api';
import { SessionResponse, UserInfo, WorkspaceInfo } from '@/types';

interface AuthContextValue {
  user: UserInfo | null;
  workspaces: WorkspaceInfo[];
  activeWorkspace: WorkspaceInfo | null;
  isLoading: boolean;
  setActiveWorkspaceId: (id: string) => void;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function AuthProviderInner({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [selectedWsId, setSelectedWsId] = useState<string | null>(() => getStoredWorkspaceId());

  const { data, isLoading, refetch } = useQuery<SessionResponse | null>({
    queryKey: ['auth-session'],
    queryFn: async () => {
      try {
        return await apiRequest<SessionResponse>('/auth/me');
      } catch {
        return null;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const workspaces = useMemo(() => data?.workspaces ?? [], [data?.workspaces]);
  const user = data?.user ?? null;

  const activeWorkspace = useMemo(() => {
    if (workspaces.length === 0) return null;
    const found = workspaces.find((w) => w.id === selectedWsId);
    if (found) return found;
    const def = workspaces.find((w) => w.id === user?.defaultWorkspaceId);
    return def ?? workspaces[0];
  }, [workspaces, selectedWsId, user?.defaultWorkspaceId]);

  useEffect(() => {
    if (activeWorkspace && activeWorkspace.id !== getStoredWorkspaceId()) {
      setStoredWorkspaceId(activeWorkspace.id);
      setSelectedWsId(activeWorkspace.id);
    }
  }, [activeWorkspace]);

  const setActiveWorkspaceId = (id: string) => {
    setStoredWorkspaceId(id);
    setSelectedWsId(id);
    queryClient.invalidateQueries({
      predicate: (query) => query.queryKey[0] !== 'auth-session',
    });
  };

  const refreshSession = async () => {
    await refetch();
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      clearStoredWorkspaceId();
      setSelectedWsId(null);
      queryClient.setQueryData(['auth-session'], null);
      queryClient.clear();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        activeWorkspace,
        isLoading,
        setActiveWorkspaceId,
        refreshSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProviderInner>{children}</AuthProviderInner>
    </QueryClientProvider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AppProviders');
  return ctx;
}
