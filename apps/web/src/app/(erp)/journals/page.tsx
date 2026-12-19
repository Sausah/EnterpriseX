'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCcw } from 'lucide-react';
import { api } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/format';
import { EmptyState, ErrorBanner, LoadingState, Modal, PageHeader, StatusBadge } from '@/components/ui';

interface JournalEntry {
  id: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  sourceModule: string;
  status: string;
  totalDebit: string;
  totalCredit: string;
  lines: Array<{ id: string; debit: string; credit: string; account: { code: string; name: string } }>;
}

interface Account {
  id: string;
  code: string;
  name: string;
}

export default function JournalsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [drAccount, setDrAccount] = useState('');
  const [crAccount, setCrAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['journals'],
    queryFn: () => api.get<{ data: JournalEntry[] }>('/accounting/journals?pageSize=50'),
  });
  const { data: accountsData } = useQuery({
    queryKey: ['accounts-all'],
    queryFn: () => api.get<{ data: Account[] }>('/accounting/accounts'),
  });

  const createMut = useMutation({
    mutationFn: () =>
      api.post('/accounting/journals', {
        description,
        postImmediately: true,
        lines: [
          { accountId: drAccount, debit: Number(amount), credit: 0, description: 'Debit line' },
          { accountId: crAccount, debit: 0, credit: Number(amount), description: 'Credit line' },
        ],
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['journals'] });
      void qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setOpen(false);
      setDescription('');
      setAmount('');
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  const reverseMut = useMutation({
    mutationFn: (id: string) => api.post(`/accounting/journals/${id}/reverse`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['journals'] });
      void qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
  });

  return (
    <div>
      <PageHeader
        title="Journal Entries"
        subtitle="Double-entry General Ledger postings — every entry enforces Total Debits = Total Credits."
        action={
          <button type="button" onClick={() => setOpen(true)} className="enterprise-btn-primary">
            <Plus className="h-4 w-4" /> New Journal Entry
          </button>
        }
      />

      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorBanner message={error instanceof Error ? error.message : 'Failed to load journals'} />
      ) : (
        <div className="enterprise-card overflow-hidden">
          {(data?.data || []).length === 0 ? (
            <EmptyState title="No journal entries yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Entry #</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Description</th>
                    <th className="px-5 py-3">Source</th>
                    <th className="px-5 py-3 text-right">Debit</th>
                    <th className="px-5 py-3 text-right">Credit</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data?.data.map((j) => (
                    <tr key={j.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">{j.entryNumber}</td>
                      <td className="px-5 py-3 text-xs text-slate-500">{formatDate(j.entryDate)}</td>
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{j.description}</p>
                        <p className="text-[11px] text-slate-500">
                          {j.lines.map((l) => `${l.account.code} ${Number(l.debit) > 0 ? `Dr ${formatCurrency(l.debit)}` : `Cr ${formatCurrency(l.credit)}`}`).join(' · ')}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-600">{j.sourceModule}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">{formatCurrency(j.totalDebit)}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">{formatCurrency(j.totalCredit)}</td>
                      <td className="px-5 py-3"><StatusBadge status={j.status} /></td>
                      <td className="px-5 py-3 text-right">
                        {j.status === 'POSTED' && (
                          <button
                            type="button"
                            onClick={() => reverseMut.mutate(j.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                          >
                            <RotateCcw className="h-3 w-3" /> Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal open={open} title="Post Balanced Journal Entry" onClose={() => setOpen(false)}>
        {err && <ErrorBanner message={err} />}
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="enterprise-input" placeholder="Monthly software subscription accrual" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Debit Account</label>
              <select value={drAccount} onChange={(e) => setDrAccount(e.target.value)} className="enterprise-input">
                <option value="">Select account</option>
                {accountsData?.data.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Credit Account</label>
              <select value={crAccount} onChange={(e) => setCrAccount(e.target.value)} className="enterprise-input">
                <option value="">Select account</option>
                {accountsData?.data.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Amount (USD)</label>
            <input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="enterprise-input" placeholder="2500.00" />
            {amount && (
              <p className="mt-1 text-xs text-emerald-700">
                Balanced check: Dr {formatCurrency(amount)} = Cr {formatCurrency(amount)}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="enterprise-btn-secondary">Cancel</button>
            <button type="button" onClick={() => createMut.mutate()} disabled={createMut.isPending || !drAccount || !crAccount || !amount} className="enterprise-btn-primary">
              Post Entry
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
