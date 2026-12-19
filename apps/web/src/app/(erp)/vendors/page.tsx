'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { EmptyState, ErrorBanner, LoadingState, Modal, PageHeader } from '@/components/ui';

interface Vendor {
  id: string;
  code: string;
  name: string;
  email?: string;
  paymentTerms: number;
  isActive: boolean;
}

export default function VendorsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [terms, setTerms] = useState('30');
  const [err, setErr] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => api.get<{ data: Vendor[] }>('/vendors'),
  });

  const createMut = useMutation({
    mutationFn: () => api.post('/vendors', { code, name, email, paymentTerms: Number(terms) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['vendors'] });
      setOpen(false);
      setCode('');
      setName('');
      setEmail('');
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Vendors"
        subtitle="Supplier master data and payment terms for purchase-to-pay workflows."
        action={
          <button type="button" onClick={() => setOpen(true)} className="enterprise-btn-primary">
            <Plus className="h-4 w-4" /> Add Vendor
          </button>
        }
      />

      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorBanner message={error instanceof Error ? error.message : 'Failed to load vendors'} />
      ) : (
        <div className="enterprise-card overflow-hidden">
          {(data?.data || []).length === 0 ? (
            <EmptyState title="No vendors found" />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Code</th>
                  <th className="px-5 py-3">Vendor Name</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3">Payment Terms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.data.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{v.code}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{v.name}</td>
                    <td className="px-5 py-3 text-slate-600">{v.email || '—'}</td>
                    <td className="px-5 py-3 text-slate-600">Net {v.paymentTerms} days</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <Modal open={open} title="Add Vendor" onClose={() => setOpen(false)}>
        {err && <ErrorBanner message={err} />}
        <div className="space-y-4">
          <input value={code} onChange={(e) => setCode(e.target.value)} className="enterprise-input" placeholder="Vendor Code (e.g. VND-1003)" />
          <input value={name} onChange={(e) => setName(e.target.value)} className="enterprise-input" placeholder="Vendor Name" />
          <input value={email} onChange={(e) => setEmail(e.target.value)} className="enterprise-input" placeholder="billing@vendor.com" />
          <input type="number" value={terms} onChange={(e) => setTerms(e.target.value)} className="enterprise-input" placeholder="Payment terms (days)" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="enterprise-btn-secondary">Cancel</button>
            <button type="button" onClick={() => createMut.mutate()} disabled={createMut.isPending} className="enterprise-btn-primary">Create Vendor</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
