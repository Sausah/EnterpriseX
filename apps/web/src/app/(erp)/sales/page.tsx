'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { EmptyState, ErrorBanner, LoadingState, PageHeader, StatusBadge } from '@/components/ui';

export default function SalesPage() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['sales-orders'],
    queryFn: () =>
      api.get<{
        data: Array<{
          id: string;
          soNumber: string;
          orderDate: string;
          status: string;
          totalAmount: string;
          customer: { name: string };
          warehouse: { code: string };
        }>;
      }>('/sales/orders'),
  });

  const fulfillMut = useMutation({
    mutationFn: (id: string) => api.post(`/sales/orders/${id}/fulfill`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['sales-orders'] });
      void qc.invalidateQueries({ queryKey: ['inventory-items'] });
    },
  });

  return (
    <div>
      <PageHeader
        title="Sales Orders"
        subtitle="Order-to-Cash fulfillment with atomic stock issue and COGS journal entry posting."
      />
      {isLoading ? <LoadingState /> : error ? <ErrorBanner message="Failed to load sales orders" /> : (
        <div className="enterprise-card overflow-hidden">
          {(data?.data || []).length === 0 ? (
            <EmptyState title="No sales orders yet" description="Create sales orders via the API or UI workflow." />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">SO #</th>
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-5 py-3">Warehouse</th>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.data.map((so) => (
                  <tr key={so.id}>
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{so.soNumber}</td>
                    <td className="px-5 py-3">{so.customer.name}</td>
                    <td className="px-5 py-3">{so.warehouse.code}</td>
                    <td className="px-5 py-3 text-xs">{formatDate(so.orderDate)}</td>
                    <td className="px-5 py-3 text-right font-medium">{formatCurrency(so.totalAmount)}</td>
                    <td className="px-5 py-3"><StatusBadge status={so.status} /></td>
                    <td className="px-5 py-3 text-right">
                      {so.status === 'CONFIRMED' && (
                        <button type="button" onClick={() => fulfillMut.mutate(so.id)} className="enterprise-btn-secondary py-1 text-xs">
                          Fulfill
                        </button>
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
