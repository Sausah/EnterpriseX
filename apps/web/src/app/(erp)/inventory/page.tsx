'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { EmptyState, ErrorBanner, LoadingState, PageHeader, StatusBadge } from '@/components/ui';

export default function InventoryPage() {
  const [tab, setTab] = useState<'ITEMS' | 'LEDGER'>('ITEMS');
  const itemsQuery = useQuery({
    queryKey: ['inventory-items'],
    queryFn: () =>
      api.get<{
        data: Array<{
          id: string;
          sku: string;
          name: string;
          category: string;
          standardCost: string;
          sellingPrice: string;
          reorderPoint: string;
          totalOnHand: number;
          stockBalances: Array<{ warehouse: { code: string }; quantity: string }>;
        }>;
      }>('/inventory/items'),
  });
  const ledgerQuery = useQuery({
    queryKey: ['inventory-ledger'],
    queryFn: () =>
      api.get<{
        data: Array<{
          id: string;
          movementType: string;
          quantity: string;
          balanceAfter: string;
          reference?: string;
          createdAt: string;
          item: { sku: string; name: string };
          warehouse: { code: string };
        }>;
      }>('/inventory/ledger'),
  });

  return (
    <div>
      <PageHeader
        title="Inventory & Stock Ledger"
        subtitle="Real-time multi-warehouse balances backed by an immutable stock movement ledger."
      />
      <div className="mb-4 flex gap-2">
        {(['ITEMS', 'LEDGER'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === t ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            {t === 'ITEMS' ? 'Stock Balances' : 'Stock Ledger'}
          </button>
        ))}
      </div>

      {itemsQuery.isLoading || ledgerQuery.isLoading ? (
        <LoadingState />
      ) : itemsQuery.error || ledgerQuery.error ? (
        <ErrorBanner message="Failed to load inventory data" />
      ) : (
        <div className="enterprise-card overflow-x-auto">
          {tab === 'ITEMS' ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">SKU</th>
                  <th className="px-5 py-3">Item Name</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Warehouses</th>
                  <th className="px-5 py-3 text-right">On Hand</th>
                  <th className="px-5 py-3 text-right">Std Cost</th>
                  <th className="px-5 py-3 text-right">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itemsQuery.data?.data.map((it) => (
                  <tr key={it.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono text-xs font-semibold">{it.sku}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{it.name}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">{it.category}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {it.stockBalances.map((b) => `${b.warehouse.code}: ${Number(b.quantity)}`).join(' · ')}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold">{it.totalOnHand}</td>
                    <td className="px-5 py-3 text-right">{formatCurrency(it.standardCost)}</td>
                    <td className="px-5 py-3 text-right">{formatCurrency(it.sellingPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (ledgerQuery.data?.data || []).length === 0 ? (
            <EmptyState title="No ledger movements recorded yet" />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">SKU</th>
                  <th className="px-5 py-3">Warehouse</th>
                  <th className="px-5 py-3 text-right">Qty Delta</th>
                  <th className="px-5 py-3 text-right">Balance After</th>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerQuery.data?.data.map((m) => (
                  <tr key={m.id}>
                    <td className="px-5 py-3"><StatusBadge status={m.movementType} /></td>
                    <td className="px-5 py-3 font-mono text-xs">{m.item.sku}</td>
                    <td className="px-5 py-3">{m.warehouse.code}</td>
                    <td className="px-5 py-3 text-right font-medium">{Number(m.quantity)}</td>
                    <td className="px-5 py-3 text-right">{Number(m.balanceAfter)}</td>
                    <td className="px-5 py-3 text-xs">{m.reference || '—'}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(m.createdAt)}</td>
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
