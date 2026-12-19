'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { api } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { EmptyState, ErrorBanner, LoadingState, PageHeader, StatusBadge } from '@/components/ui';

export default function ApprovalsPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['approvals'],
    queryFn: () =>
      api.get<{
        data: Array<{
          id: string;
          entityType: string;
          entityRef: string;
          title: string;
          amount?: string;
          status: string;
          createdAt: string;
        }>;
      }>('/approvals'),
  });

  const decideMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVED' | 'REJECTED' }) =>
      api.post(`/approvals/${id}/decide`, { decision, comment: `${decision} via Approvals console` }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['approvals'] });
      void qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      void qc.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });

  return (
    <div>
      <PageHeader
        title="Approval Workflows"
        subtitle="Multi-role authorization queue governing purchase requests, orders, and sensitive actions."
      />
      {isLoading ? <LoadingState /> : error ? <ErrorBanner message="Failed to load approvals" /> : (
        <div className="enterprise-card overflow-x-auto">
          {(data?.data || []).length === 0 ? <EmptyState title="No approval requests" /> : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Title</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3">Requested</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.data.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{a.entityRef}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">{a.entityType}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{a.title}</td>
                    <td className="px-5 py-3 text-right font-medium">{a.amount ? formatCurrency(a.amount) : '—'}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(a.createdAt)}</td>
                    <td className="px-5 py-3"><StatusBadge status={a.status} /></td>
                    <td className="px-5 py-3 text-right">
                      {a.status === 'PENDING' && (
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => decideMut.mutate({ id: a.id, decision: 'APPROVED' })}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => decideMut.mutate({ id: a.id, decision: 'REJECTED' })}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                          >
                            <X className="h-3.5 w-3.5" /> Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
