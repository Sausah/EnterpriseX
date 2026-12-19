'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { EmptyState, ErrorBanner, LoadingState, PageHeader, StatusBadge } from '@/components/ui';

export default function ProcurementPage() {
  const [tab, setTab] = useState<'PO' | 'PR' | 'GRN'>('PO');

  const poQuery = useQuery({
    queryKey: ['purchase-orders'],
    queryFn: () => api.get<{ data: Array<{ id: string; poNumber: string; orderDate: string; status: string; totalAmount: string; vendor: { name: string } }> }>('/procurement/orders'),
  });
  const prQuery = useQuery({
    queryKey: ['purchase-requests'],
    queryFn: () => api.get<{ data: Array<{ id: string; prNumber: string; reason: string; status: string; totalAmount: string }> }>('/procurement/requests'),
  });
  const grnQuery = useQuery({
    queryKey: ['goods-receipts'],
    queryFn: () => api.get<{ data: Array<{ id: string; grnNumber: string; receivedDate: string; totalAmount: string; purchaseOrder: { poNumber: string }; warehouse: { code: string } }> }>('/procurement/receipts'),
  });

  const loading = poQuery.isLoading || prQuery.isLoading || grnQuery.isLoading;
  const err = poQuery.error || prQuery.error || grnQuery.error;

  return (
    <div>
      <PageHeader
        title="Procurement & Goods Receipts"
        subtitle="End-to-end Purchase-to-Pay workflow with atomic stock ledger and GRNI accrual journal posting."
      />

      <div className="mb-4 flex gap-2">
        {([
          ['PO', 'Purchase Orders'],
          ['PR', 'Purchase Requests'],
          ['GRN', 'Goods Receipts'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${
              tab === key ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingState />
      ) : err ? (
        <ErrorBanner message={err instanceof Error ? err.message : 'Failed to load procurement'} />
      ) : (
        <div className="enterprise-card overflow-hidden">
          {tab === 'PO' && (
            (poQuery.data?.data || []).length === 0 ? <EmptyState title="No purchase orders" /> : (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">PO #</th>
                    <th className="px-5 py-3">Vendor</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3 text-right">Total</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {poQuery.data?.data.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono text-xs font-semibold">{po.poNumber}</td>
                      <td className="px-5 py-3 font-medium text-slate-900">{po.vendor.name}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">{formatDate(po.orderDate)}</td>
                      <td className="px-5 py-3 text-right font-medium">{formatCurrency(po.totalAmount)}</td>
                      <td className="px-5 py-3"><StatusBadge status={po.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
          {tab === 'PR' && (
            (prQuery.data?.data || []).length === 0 ? <EmptyState title="No purchase requests yet" /> : (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">PR #</th>
                    <th className="px-5 py-3">Reason</th>
                    <th className="px-5 py-3 text-right">Estimated</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {prQuery.data?.data.map((pr) => (
                    <tr key={pr.id}>
                      <td className="px-5 py-3 font-mono text-xs font-semibold">{pr.prNumber}</td>
                      <td className="px-5 py-3">{pr.reason}</td>
                      <td className="px-5 py-3 text-right">{formatCurrency(pr.totalAmount)}</td>
                      <td className="px-5 py-3"><StatusBadge status={pr.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
          {tab === 'GRN' && (
            (grnQuery.data?.data || []).length === 0 ? <EmptyState title="No goods receipts posted yet" description="Approve a Purchase Order to receive goods into warehouse stock." /> : (
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">GRN #</th>
                    <th className="px-5 py-3">PO #</th>
                    <th className="px-5 py-3">Warehouse</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {grnQuery.data?.data.map((g) => (
                    <tr key={g.id}>
                      <td className="px-5 py-3 font-mono text-xs font-semibold">{g.grnNumber}</td>
                      <td className="px-5 py-3 font-mono text-xs">{g.purchaseOrder.poNumber}</td>
                      <td className="px-5 py-3">{g.warehouse.code}</td>
                      <td className="px-5 py-3 text-xs">{formatDate(g.receivedDate)}</td>
                      <td className="px-5 py-3 text-right font-medium">{formatCurrency(g.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
        </div>
      )}
    </div>
  );
}
