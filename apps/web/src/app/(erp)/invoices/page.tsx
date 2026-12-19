'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { EmptyState, ErrorBanner, LoadingState, PageHeader, StatusBadge } from '@/components/ui';

export default function InvoicesPage() {
  const [typeFilter, setTypeFilter] = useState('');
  const { data, isLoading, error } = useQuery({
    queryKey: ['invoices', typeFilter],
    queryFn: () =>
      api.get<{
        data: Array<{
          id: string;
          invoiceNumber: string;
          type: string;
          dueDate: string;
          status: string;
          totalAmount: string;
          paidAmount: string;
          vendor?: { name: string };
          customer?: { name: string };
        }>;
      }>(`/invoices${typeFilter ? `?type=${typeFilter}` : ''}`),
  });

  return (
    <div>
      <PageHeader
        title="Invoices (AP & AR)"
        subtitle="Purchase and sales invoices with duplicate prevention and atomic GL journal posting."
      />
      <div className="mb-4 flex gap-2">
        {['', 'SALES', 'PURCHASE'].map((t) => (
          <button
            key={t || 'ALL'}
            type="button"
            onClick={() => setTypeFilter(t)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              typeFilter === t ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            {t || 'ALL INVOICES'}
          </button>
        ))}
      </div>

      {isLoading ? <LoadingState /> : error ? <ErrorBanner message="Failed to load invoices" /> : (
        <div className="enterprise-card overflow-x-auto">
          {(data?.data || []).length === 0 ? <EmptyState title="No invoices found" /> : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Invoice #</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Counterparty</th>
                  <th className="px-5 py-3">Due Date</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Paid</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.data.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{inv.invoiceNumber}</td>
                    <td className="px-5 py-3"><StatusBadge status={inv.type} /></td>
                    <td className="px-5 py-3 font-medium text-slate-900">
                      {inv.customer?.name || inv.vendor?.name || '—'}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDate(inv.dueDate)}</td>
                    <td className="px-5 py-3 text-right font-medium">{formatCurrency(inv.totalAmount)}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{formatCurrency(inv.paidAmount)}</td>
                    <td className="px-5 py-3"><StatusBadge status={inv.status} /></td>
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
