'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ErrorBanner, LoadingState, PageHeader, StatusBadge } from '@/components/ui';

export default function AuditPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () =>
      api.get<{
        data: Array<{
          id: string;
          action: string;
          resourceType: string;
          resourceId?: string;
          requestId?: string;
          createdAt: string;
          actor?: { name: string; email: string } | null;
        }>;
      }>('/audit?pageSize=50'),
  });

  return (
    <div>
      <PageHeader
        title="Audit Trail"
        subtitle="Immutable compliance log capturing every authentication, financial posting, approval, and mutation."
      />
      {isLoading ? <LoadingState /> : error ? <ErrorBanner message={error instanceof Error ? error.message : 'Failed to load audit trail'} /> : (
        <div className="enterprise-card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Resource</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">Request ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.data.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(a.createdAt)}</td>
                  <td className="px-5 py-3"><StatusBadge status={a.action} /></td>
                  <td className="px-5 py-3 text-slate-700">{a.resourceType}</td>
                  <td className="px-5 py-3 text-slate-700">{a.actor?.name || 'System'}</td>
                  <td className="px-5 py-3 font-mono text-[11px] text-slate-400">{a.requestId?.slice(0, 12) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
