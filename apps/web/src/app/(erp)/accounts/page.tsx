'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { EmptyState, ErrorBanner, LoadingState, Modal, PageHeader, StatusBadge } from '@/components/ui';

interface Account {
  id: string;
  code: string;
  name: string;
  type: string;
  description?: string;
  isSystem: boolean;
}

export default function AccountsPage() {
  const qc = useQueryClient();
  const [filterType, setFilterType] = useState('');
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('EXPENSE');
  const [err, setErr] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['accounts', filterType],
    queryFn: () => api.get<{ data: Account[] }>(`/accounting/accounts${filterType ? `?type=${filterType}` : ''}`),
  });

  const createMut = useMutation({
    mutationFn: () => api.post('/accounting/accounts', { code, name, type }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['accounts'] });
      setOpen(false);
      setCode('');
      setName('');
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div>
      <PageHeader
        title="Chart of Accounts"
        subtitle="Hierarchical General Ledger accounts across assets, liabilities, equity, revenue, and expenses."
        action={
          <button type="button" onClick={() => setOpen(true)} className="enterprise-btn-primary">
            <Plus className="h-4 w-4" /> New Account
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {['', 'ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].map((t) => (
          <button
            key={t || 'ALL'}
            type="button"
            onClick={() => setFilterType(t)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              filterType === t
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t || 'ALL TYPES'}
          </button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorBanner message={error instanceof Error ? error.message : 'Failed to load accounts'} />
      ) : (
        <div className="enterprise-card overflow-hidden">
          {(data?.data || []).length === 0 ? (
            <EmptyState title="No GL accounts found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Code</th>
                    <th className="px-5 py-3">Account Name</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3">System</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data?.data.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">{a.code}</td>
                      <td className="px-5 py-3 font-medium text-slate-900">{a.name}</td>
                      <td className="px-5 py-3"><StatusBadge status={a.type} /></td>
                      <td className="px-5 py-3 text-xs text-slate-500">{a.isSystem ? 'System' : 'Custom'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal open={open} title="Create GL Account" onClose={() => setOpen(false)}>
        {err && <ErrorBanner message={err} />}
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Account Code</label>
            <input value={code} onChange={(e) => setCode(e.target.value)} className="enterprise-input" placeholder="6300" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Account Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="enterprise-input" placeholder="Marketing & Events" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Account Type</label>
            <select value={type} onChange={(e) => setType(e.target.value)} className="enterprise-input">
              {['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'].map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="enterprise-btn-secondary">Cancel</button>
            <button type="button" onClick={() => createMut.mutate()} disabled={createMut.isPending} className="enterprise-btn-primary">
              Save Account
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
