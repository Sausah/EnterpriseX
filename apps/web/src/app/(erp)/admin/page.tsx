'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ErrorBanner, LoadingState, PageHeader, StatusBadge } from '@/components/ui';

export default function AdminPage() {
  const usersQ = useQuery({
    queryKey: ['admin-users'],
    queryFn: () =>
      api.get<{
        data: Array<{
          id: string;
          name: string;
          email: string;
          isActive: boolean;
          lastLoginAt?: string;
          roles: Array<{ code: string; name: string }>;
        }>;
      }>('/users'),
  });
  const orgQ = useQuery({
    queryKey: ['admin-org'],
    queryFn: () =>
      api.get<{
        data: {
          name: string;
          code: string;
          baseCurrency: string;
          branches: Array<{ code: string; name: string }>;
          departments: Array<{ code: string; name: string }>;
          warehouses: Array<{ code: string; name: string }>;
        };
      }>('/org'),
  });

  if (usersQ.isLoading || orgQ.isLoading) return <LoadingState />;
  if (usersQ.error) return <ErrorBanner message="Requires user:read permission to administer users." />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users, Roles & Organization Admin"
        subtitle="Manage multi-branch organizational structure and RBAC access control."
      />

      {orgQ.data?.data && (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="enterprise-card p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Branches</p>
            <ul className="mt-2 space-y-1 text-sm">
              {orgQ.data.data.branches.map((b) => <li key={b.code}><span className="font-mono text-xs text-slate-500">{b.code}</span> · {b.name}</li>)}
            </ul>
          </div>
          <div className="enterprise-card p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Departments</p>
            <ul className="mt-2 space-y-1 text-sm">
              {orgQ.data.data.departments.map((d) => <li key={d.code}><span className="font-mono text-xs text-slate-500">{d.code}</span> · {d.name}</li>)}
            </ul>
          </div>
          <div className="enterprise-card p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Warehouses</p>
            <ul className="mt-2 space-y-1 text-sm">
              {orgQ.data.data.warehouses.map((w) => <li key={w.code}><span className="font-mono text-xs text-slate-500">{w.code}</span> · {w.name}</li>)}
            </ul>
          </div>
        </div>
      )}

      <div className="enterprise-card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3">User</th>
              <th className="px-5 py-3">Email</th>
              <th className="px-5 py-3">Roles</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3">Last Login</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {usersQ.data?.data.map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-3 font-medium text-slate-900">{u.name}</td>
                <td className="px-5 py-3 text-slate-600">{u.email}</td>
                <td className="px-5 py-3 text-xs">{u.roles.map((r) => r.code).join(', ')}</td>
                <td className="px-5 py-3"><StatusBadge status={u.isActive ? 'ACTIVE' : 'CANCELLED'} /></td>
                <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(u.lastLoginAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
