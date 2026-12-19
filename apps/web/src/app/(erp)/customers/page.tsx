'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { formatCurrency } from '@/lib/format';
import { EmptyState, ErrorBanner, LoadingState, Modal, PageHeader } from '@/components/ui';

export default function CustomersPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [limit, setLimit] = useState('100000');
  const [err, setErr] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['customers'],
    queryFn: () =>
      api.get<{ data: Array<{ id: string; code: string; name: string; email?: string; creditLimit: string; paymentTerms: number }> }>('/customers'),
  });

  const createMut = useMutation({
    mutationFn: () => api.post('/customers', { code, name, email, creditLimit: Number(limit) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['customers'] });
      setOpen(false);
      setCode('');
      setName('');
      setEmail('');
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Customer accounts, credit limits, and receivables terms."
        action={
          <button type="button" onClick={() => setOpen(true)} className="enterprise-btn-primary">
            <Plus className="h-4 w-4" /> Add Customer
          </button>
        }
      />
      {isLoading ? <LoadingState /> : error ? <ErrorBanner message="Failed to load customers" /> : (
        <div className="enterprise-card overflow-hidden">
          {(data?.data || []).length === 0 ? <EmptyState title="No customers found" /> : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Code</th>
                  <th className="px-5 py-3">Customer Name</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3 text-right">Credit Limit</th>
                  <th className="px-5 py-3">Terms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.data.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{c.code}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{c.name}</td>
                    <td className="px-5 py-3 text-slate-600">{c.email || '—'}</td>
                    <td className="px-5 py-3 text-right">{formatCurrency(c.creditLimit)}</td>
                    <td className="px-5 py-3 text-slate-600">Net {c.paymentTerms}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      <Modal open={open} title="Add Customer" onClose={() => setOpen(false)}>
        {err && <ErrorBanner message={err} />}
        <div className="space-y-4">
          <input value={code} onChange={(e) => setCode(e.target.value)} className="enterprise-input" placeholder="Customer Code (e.g. CUS-2003)" />
          <input value={name} onChange={(e) => setName(e.target.value)} className="enterprise-input" placeholder="Customer Name" />
          <input value={email} onChange={(e) => setEmail(e.target.value)} className="enterprise-input" placeholder="finance@customer.com" />
          <input type="number" value={limit} onChange={(e) => setLimit(e.target.value)} className="enterprise-input" placeholder="Credit Limit" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="enterprise-btn-secondary">Cancel</button>
            <button type="button" onClick={() => createMut.mutate()} disabled={createMut.isPending} className="enterprise-btn-primary">Create</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
