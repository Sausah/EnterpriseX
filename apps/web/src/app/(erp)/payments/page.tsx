'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { EmptyState, ErrorBanner, LoadingState, Modal, PageHeader, StatusBadge } from '@/components/ui';

export default function PaymentsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('BANK_TRANSFER');
  const [err, setErr] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['payments'],
    queryFn: () =>
      api.get<{
        data: Array<{
          id: string;
          paymentNumber: string;
          direction: string;
          amount: string;
          method: string;
          paymentDate: string;
          status: string;
          invoice: { invoiceNumber: string };
        }>;
      }>('/payments'),
  });

  const { data: openInvoices } = useQuery({
    queryKey: ['invoices-payable'],
    queryFn: () =>
      api.get<{
        data: Array<{ id: string; invoiceNumber: string; totalAmount: string; paidAmount: string; status: string }>;
      }>('/invoices'),
  });

  const payMut = useMutation({
    mutationFn: () =>
      api.post(
        '/payments',
        { invoiceId, amount: Number(amount), method },
        { 'Idempotency-Key': `pay-${invoiceId}-${amount}-${Date.now()}` }
      ),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['payments'] });
      void qc.invalidateQueries({ queryKey: ['invoices-payable'] });
      void qc.invalidateQueries({ queryKey: ['dashboard-summary'] });
      setOpen(false);
      setAmount('');
      setInvoiceId('');
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  const payable = (openInvoices?.data || []).filter((i) => ['POSTED', 'PARTIALLY_PAID'].includes(i.status));

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle="Idempotent AR/AP settlement with overpayment protection and automatic GL cash entries."
        action={
          <button type="button" onClick={() => setOpen(true)} className="enterprise-btn-primary">
            <Plus className="h-4 w-4" /> Record Payment
          </button>
        }
      />

      {isLoading ? <LoadingState /> : error ? <ErrorBanner message="Failed to load payments" /> : (
        <div className="enterprise-card overflow-x-auto">
          {(data?.data || []).length === 0 ? <EmptyState title="No payments processed yet" /> : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Payment #</th>
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-5 py-3">Direction</th>
                  <th className="px-5 py-3">Method</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.data.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{p.paymentNumber}</td>
                    <td className="px-5 py-3 font-mono text-xs">{p.invoice.invoiceNumber}</td>
                    <td className="px-5 py-3"><StatusBadge status={p.direction} /></td>
                    <td className="px-5 py-3 text-xs">{p.method}</td>
                    <td className="px-5 py-3 text-right font-semibold">{formatCurrency(p.amount)}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(p.paymentDate)}</td>
                    <td className="px-5 py-3"><StatusBadge status={p.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <Modal open={open} title="Record Invoice Payment" onClose={() => setOpen(false)}>
        {err && <ErrorBanner message={err} />}
        <div className="space-y-4">
          <select value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} className="enterprise-input">
            <option value="">Select open invoice</option>
            {payable.map((i) => (
              <option key={i.id} value={i.id}>
                {i.invoiceNumber} — Balance {formatCurrency(Number(i.totalAmount) - Number(i.paidAmount))}
              </option>
            ))}
          </select>
          <input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="enterprise-input" placeholder="Amount" />
          <select value={method} onChange={(e) => setMethod(e.target.value)} className="enterprise-input">
            {['BANK_TRANSFER', 'ACH', 'WIRE', 'CARD', 'CHECK'].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="enterprise-btn-secondary">Cancel</button>
            <button type="button" onClick={() => payMut.mutate()} disabled={payMut.isPending || !invoiceId || !amount} className="enterprise-btn-primary">Post Payment</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
