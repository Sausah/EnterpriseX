'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, refreshAccessToken, setSessionTokens } from './api';

export interface AuthUser {
  id: string;
  organizationId: string;
  organization?: { id: string; code: string; name: string; baseCurrency: string };
  branch?: { id: string; code: string; name: string } | null;
  department?: { id: string; code: string; name: string } | null;
  email: string;
  name: string;
  roles: string[];
  permissions: string[];
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        const res = await api.get<{ user: AuthUser }>('/auth/me');
        if (active) setUser(res.user);
      } catch {
        const refreshed = await refreshAccessToken();
        if (refreshed) {
          try {
            const res = await api.get<{ user: AuthUser }>('/auth/me');
            if (active) setUser(res.user);
          } catch {
            if (active) setUser(null);
          }
        } else if (active) {
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ user: AuthUser; accessToken: string; refreshToken?: string }>(
      '/auth/login',
      { email, password }
    );
    setSessionTokens(res.accessToken, res.refreshToken ?? null);
    setUser(res.user);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await api.post<{ user: AuthUser; accessToken: string; refreshToken?: string }>(
      '/auth/register',
      { name, email, password }
    );
    setSessionTokens(res.accessToken, res.refreshToken ?? null);
    setUser(res.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Clear local session regardless
    }
    setSessionTokens(null, null);
    setUser(null);
  }, []);

  const hasPermission = useCallback(
    (perm: string) => {
      if (!user) return false;
      if (user.roles.includes('SUPER_ADMIN')) return true;
      return user.permissions.includes(perm);
    },
    [user]
  );

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
