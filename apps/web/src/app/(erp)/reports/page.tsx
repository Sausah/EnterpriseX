'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { api } from '@/lib/api';
import { formatCurrency } from '@/lib/format';
import { ErrorBanner, LoadingState, PageHeader } from '@/components/ui';

type Tab = 'TB' | 'IS' | 'BS' | 'INV';

export default function ReportsPage() {
  const [tab, setTab] = useState<Tab>('TB');

  const tb = useQuery({
    queryKey: ['report-tb'],
    queryFn: () =>
      api.get<{
        data: {
          rows: Array<{ code: string; name: string; type: string; debit: number; credit: number; balance: number }>;
          totalDebit: number;
          totalCredit: number;
          isBalanced: boolean;
        };
      }>('/accounting/reports/trial-balance'),
  });
  const is = useQuery({
    queryKey: ['report-is'],
    queryFn: () =>
      api.get<{
        data: {
          revenue: Array<{ code: string; name: string; balance: number }>;
          expenses: Array<{ code: string; name: string; balance: number }>;
          totalRevenue: number;
          totalExpenses: number;
          netIncome: number;
        };
      }>('/accounting/reports/income-statement'),
  });
  const bs = useQuery({
    queryKey: ['report-bs'],
    queryFn: () =>
      api.get<{
        data: {
          assets: Array<{ code: string; name: string; balance: number }>;
          liabilities: Array<{ code: string; name: string; balance: number }>;
          equity: Array<{ code: string; name: string; balance: number }>;
          retainedEarningsCurrent: number;
          totalAssets: number;
          totalLiabilities: number;
          totalEquity: number;
          totalLiabilitiesAndEquity: number;
          isBalanced: boolean;
        };
      }>('/accounting/reports/balance-sheet'),
  });
  const inv = useQuery({
    queryKey: ['report-inv'],
    queryFn: () =>
      api.get<{
        data: {
          rows: Array<{ sku: string; itemName: string; warehouse: string; quantity: number; avgUnitCost: number; totalValue: number; belowReorder: boolean }>;
          totalValuation: number;
          lowStockCount: number;
        };
      }>('/inventory/reports/valuation'),
  });

  const loading = tb.isLoading || is.isLoading || bs.isLoading || inv.isLoading;
  const err = tb.error || is.error || bs.error || inv.error;

  return (
    <div>
      <PageHeader
        title="Financial & Inventory Reports"
        subtitle="Auditable real-time Trial Balance, Income Statement, Balance Sheet, and Inventory Valuation."
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {([
          ['TB', 'Trial Balance'],
          ['IS', 'Income Statement (P&L)'],
          ['BS', 'Balance Sheet'],
          ['INV', 'Inventory Valuation'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === key ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? <LoadingState /> : err ? <ErrorBanner message="Failed to load reports" /> : (
        <div className="enterprise-card p-5">
          {tab === 'TB' && tb.data && (
            <>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Trial Balance</h2>
                {tb.data.data.isBalanced && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Balanced (Dr = Cr)
                  </span>
                )}
              </div>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Code</th>
                    <th className="px-4 py-2.5">Account</th>
                    <th className="px-4 py-2.5 text-right">Total Debit</th>
                    <th className="px-4 py-2.5 text-right">Total Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tb.data.data.rows.map((r) => (
                    <tr key={r.code}>
                      <td className="px-4 py-2 font-mono text-xs">{r.code}</td>
                      <td className="px-4 py-2">{r.name}</td>
                      <td className="px-4 py-2 text-right">{formatCurrency(r.debit)}</td>
                      <td className="px-4 py-2 text-right">{formatCurrency(r.credit)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-semibold">
                    <td colSpan={2} className="px-4 py-2.5">Totals</td>
                    <td className="px-4 py-2.5 text-right">{formatCurrency(tb.data.data.totalDebit)}</td>
                    <td className="px-4 py-2.5 text-right">{formatCurrency(tb.data.data.totalCredit)}</td>
                  </tr>
                </tbody>
              </table>
            </>
          )}

          {tab === 'IS' && is.data && (
            <div className="space-y-4">
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">Revenue</h3>
                {is.data.data.revenue.map((r) => (
                  <div key={r.code} className="flex justify-between border-b border-slate-100 py-1.5 text-sm">
                    <span>{r.code} — {r.name}</span><span className="font-medium">{formatCurrency(r.balance)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-2 text-sm font-semibold">
                  <span>Total Revenue</span><span>{formatCurrency(is.data.data.totalRevenue)}</span>
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">Expenses</h3>
                {is.data.data.expenses.map((r) => (
                  <div key={r.code} className="flex justify-between border-b border-slate-100 py-1.5 text-sm">
                    <span>{r.code} — {r.name}</span><span className="font-medium">{formatCurrency(r.balance)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-2 text-sm font-semibold">
                  <span>Total Expenses</span><span>{formatCurrency(is.data.data.totalExpenses)}</span>
                </div>
              </div>
              <div className="flex justify-between rounded-lg bg-blue-50 px-4 py-3 text-base font-semibold text-blue-900">
                <span>Net Income</span><span>{formatCurrency(is.data.data.netIncome)}</span>
              </div>
            </div>
          )}

          {tab === 'BS' && bs.data && (
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">Assets</h3>
                {bs.data.data.assets.map((r) => (
                  <div key={r.code} className="flex justify-between border-b border-slate-100 py-1.5 text-sm">
                    <span>{r.code} — {r.name}</span><span>{formatCurrency(r.balance)}</span>
                  </div>
                ))}
                <div className="mt-2 flex justify-between rounded-lg bg-slate-50 px-3 py-2 font-semibold">
                  <span>Total Assets</span><span>{formatCurrency(bs.data.data.totalAssets)}</span>
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">Liabilities & Equity</h3>
                {bs.data.data.liabilities.map((r) => (
                  <div key={r.code} className="flex justify-between border-b border-slate-100 py-1.5 text-sm">
                    <span>{r.code} — {r.name}</span><span>{formatCurrency(r.balance)}</span>
                  </div>
                ))}
                {bs.data.data.equity.map((r) => (
                  <div key={r.code} className="flex justify-between border-b border-slate-100 py-1.5 text-sm">
                    <span>{r.code} — {r.name}</span><span>{formatCurrency(r.balance)}</span>
                  </div>
                ))}
                <div className="flex justify-between border-b border-slate-100 py-1.5 text-sm italic">
                  <span>Current Period Net Income</span><span>{formatCurrency(bs.data.data.retainedEarningsCurrent)}</span>
                </div>
                <div className="mt-2 flex justify-between rounded-lg bg-slate-50 px-3 py-2 font-semibold">
                  <span>Total Liabilities & Equity</span><span>{formatCurrency(bs.data.data.totalLiabilitiesAndEquity)}</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'INV' && inv.data && (
            <>
              <div className="mb-3 flex justify-between text-sm">
                <span className="font-semibold">Total Valuation: {formatCurrency(inv.data.data.totalValuation)}</span>
                <span className="text-amber-700">{inv.data.data.lowStockCount} low-stock SKU alerts</span>
              </div>
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2">SKU</th>
                    <th className="px-4 py-2">Item</th>
                    <th className="px-4 py-2">Warehouse</th>
                    <th className="px-4 py-2 text-right">Qty</th>
                    <th className="px-4 py-2 text-right">Unit Cost</th>
                    <th className="px-4 py-2 text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inv.data.data.rows.map((r) => (
                    <tr key={`${r.sku}-${r.warehouse}`} className={r.belowReorder ? 'bg-amber-50/50' : ''}>
                      <td className="px-4 py-2 font-mono text-xs">{r.sku}</td>
                      <td className="px-4 py-2">{r.itemName}</td>
                      <td className="px-4 py-2">{r.warehouse}</td>
                      <td className="px-4 py-2 text-right">{r.quantity}</td>
                      <td className="px-4 py-2 text-right">{formatCurrency(r.avgUnitCost)}</td>
                      <td className="px-4 py-2 text-right font-medium">{formatCurrency(r.totalValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </div>
  );
}
