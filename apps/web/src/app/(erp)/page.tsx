'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  DollarSign,
  TrendingUp,
  Wallet,
  Boxes,
  Clock,
  AlertTriangle,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { api } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { ErrorBanner, KpiCard, LoadingState, PageHeader, StatusBadge } from '@/components/ui';

interface DashboardSummary {
  data: {
    kpis: {
      revenue: number;
      expenses: number;
      netIncome: number;
      cashBalance: number;
      arOutstanding: number;
      apOutstanding: number;
      inventoryValue: number;
      pendingApprovals: number;
      openPurchaseOrders: number;
      openSalesOrders: number;
      activeItems: number;
    };
    lowStockAlerts: Array<{
      sku: string;
      name: string;
      warehouse: string;
      quantity: number;
      reorderPoint: number;
    }>;
    recentActivity: Array<{
      id: string;
      action: string;
      resourceType: string;
      actor: string;
      createdAt: string;
    }>;
    financialBreakdown: Array<{ label: string; value: number }>;
  };
}

export default function DashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => api.get<DashboardSummary>('/dashboard/summary'),
  });

  if (isLoading) return <LoadingState label="Loading executive metrics..." />;
  if (error || !data) {
    return <ErrorBanner message={error instanceof Error ? error.message : 'Failed to load dashboard'} />;
  }

  const { kpis, lowStockAlerts, recentActivity, financialBreakdown } = data.data;
  const maxVal = Math.max(...financialBreakdown.map((f) => Math.abs(f.value)), 1);

  return (
    <div>
      <PageHeader
        title="Executive Dashboard"
        subtitle="Real-time financial, supply chain, and governance overview."
        action={
          <Link href="/assistant" className="enterprise-btn-primary">
            <Sparkles className="h-4 w-4" />
            Ask AI Assistant
          </Link>
        }
      />

      {/* Primary KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Revenue"
          value={formatCurrency(kpis.revenue)}
          sublabel={`Expenses: ${formatCurrency(kpis.expenses)}`}
          icon={TrendingUp}
          tone="emerald"
        />
        <KpiCard
          label="Net Income"
          value={formatCurrency(kpis.netIncome)}
          sublabel="Accrual basis (posted GL)"
          icon={DollarSign}
          tone="blue"
        />
        <KpiCard
          label="Cash Balance"
          value={formatCurrency(kpis.cashBalance)}
          sublabel={`AR: ${formatCurrency(kpis.arOutstanding)} · AP: ${formatCurrency(kpis.apOutstanding)}`}
          icon={Wallet}
          tone="blue"
        />
        <KpiCard
          label="Inventory Value"
          value={formatCurrency(kpis.inventoryValue)}
          sublabel={`${kpis.activeItems} active SKUs`}
          icon={Boxes}
          tone="slate"
        />
      </div>

      {/* Operations Snapshot */}
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Link href="/approvals" className="enterprise-card flex items-center justify-between p-4 transition hover:border-amber-300">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-amber-50 p-2 text-amber-600"><Clock className="h-5 w-5" /></div>
            <div>
              <p className="text-xs text-slate-500">Pending Approvals</p>
              <p className="text-xl font-semibold text-slate-900">{kpis.pendingApprovals}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
        <Link href="/procurement" className="enterprise-card flex items-center justify-between p-4 transition hover:border-blue-300">
          <div>
            <p className="text-xs text-slate-500">Open Purchase Orders</p>
            <p className="text-xl font-semibold text-slate-900">{kpis.openPurchaseOrders}</p>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
        <Link href="/sales" className="enterprise-card flex items-center justify-between p-4 transition hover:border-blue-300">
          <div>
            <p className="text-xs text-slate-500">Open Sales Orders</p>
            <p className="text-xl font-semibold text-slate-900">{kpis.openSalesOrders}</p>
          </div>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </Link>
      </div>

      {/* Charts + Alerts + Activity */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="enterprise-card p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900">Financial Position Breakdown</h2>
          <p className="text-xs text-slate-500">Live balances aggregated from posted General Ledger entries</p>
          <div className="mt-5 space-y-3.5">
            {financialBreakdown.map((item) => {
              const pct = Math.max(2, (Math.abs(item.value) / maxVal) * 100);
              return (
                <div key={item.label}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{item.label}</span>
                    <span className="font-semibold text-slate-900">{formatCurrency(item.value)}</span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="enterprise-card p-5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-semibold text-slate-900">Low Stock Alerts</h2>
          </div>
          {lowStockAlerts.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">All SKUs are above reorder points.</p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {lowStockAlerts.map((al) => (
                <div key={`${al.sku}-${al.warehouse}`} className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">{al.sku}</span>
                    <span className="text-[11px] font-medium text-amber-800">{al.warehouse}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{al.name}</p>
                  <p className="mt-1 text-[11px] text-amber-700">
                    On hand: <strong>{al.quantity}</strong> / Reorder: {al.reorderPoint}
                  </p>
                </div>
              ))}
            </div>
          )}
          <Link href="/agents" className="mt-4 block text-center text-xs font-medium text-blue-600 hover:underline">
            Run replenishment agent →
          </Link>
        </div>
      </div>

      {/* Recent Audit Activity */}
      <div className="enterprise-card mt-6 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Recent Audit Activity</h2>
          <Link href="/audit" className="text-xs font-medium text-blue-600 hover:underline">
            View full trail
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Resource</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentActivity.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3"><StatusBadge status={a.action} /></td>
                  <td className="px-5 py-3 text-slate-700">{a.resourceType}</td>
                  <td className="px-5 py-3 text-slate-600">{a.actor}</td>
                  <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
