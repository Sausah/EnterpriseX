'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpen,
  FileSpreadsheet,
  Building2,
  ShoppingCart,
  Boxes,
  Users,
  TrendingUp,
  Receipt,
  CreditCard,
  CheckSquare,
  BarChart3,
  ShieldCheck,
  UserCog,
  Sparkles,
  Bot,
  Bell,
  Search,
  LogOut,
  Menu,
  X,
  Loader2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/format';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [{ href: '/', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Finance',
    items: [
      { href: '/accounts', label: 'Chart of Accounts', icon: BookOpen },
      { href: '/journals', label: 'Journal Entries', icon: FileSpreadsheet },
      { href: '/invoices', label: 'Invoices (AP/AR)', icon: Receipt },
      { href: '/payments', label: 'Payments', icon: CreditCard },
      { href: '/reports', label: 'Financial Reports', icon: BarChart3 },
    ],
  },
  {
    label: 'Operations',
    items: [
      { href: '/vendors', label: 'Vendors', icon: Building2 },
      { href: '/procurement', label: 'Procurement & GRN', icon: ShoppingCart },
      { href: '/inventory', label: 'Inventory & Ledger', icon: Boxes },
      { href: '/customers', label: 'Customers', icon: Users },
      { href: '/sales', label: 'Sales Orders', icon: TrendingUp },
    ],
  },
  {
    label: 'Governance',
    items: [
      { href: '/approvals', label: 'Approvals', icon: CheckSquare },
      { href: '/audit', label: 'Audit Trail', icon: ShieldCheck },
      { href: '/admin', label: 'Users & Org Admin', icon: UserCog },
    ],
  },
  {
    label: 'Intelligence',
    items: [
      { href: '/assistant', label: 'AI ERP Assistant', icon: Sparkles },
      { href: '/agents', label: 'Agentic Workflows', icon: Bot },
    ],
  },
];

export function ErpShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<{ data: Array<{ id: string; title: string; message: string; isRead: boolean }> }>('/notifications'),
    enabled: Boolean(user),
  });
  const unreadCount = (notifData?.data || []).filter((n) => !n.isRead).length;

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
          <p className="text-sm text-slate-600">Loading EnterpriseX ERP...</p>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-200">
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 font-bold text-white">
            EX
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight text-white">EnterpriseX</p>
            <p className="text-[10px] uppercase tracking-wider text-slate-400">ERP Platform</p>
          </div>
        </Link>
        <button
          type="button"
          className="text-slate-400 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="mb-5">
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition',
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="mb-3 rounded-lg bg-slate-800/80 px-3 py-2">
          <p className="truncate text-xs font-semibold text-white">{user.name}</p>
          <p className="truncate text-[11px] text-slate-400">{user.roles[0]?.replace(/_/g, ' ')}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="w-64">{sidebarContent}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="relative hidden sm:block">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search invoices, POs, SKUs..."
                aria-label="Global search"
                className="w-64 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-sm text-slate-700 focus:border-blue-500 focus:bg-white focus:outline-none md:w-80"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 md:inline-flex">
              {user.organization?.name || 'EnterpriseX Global Corp'}
            </span>
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Notifications ({unreadCount} unread)
                  </p>
                  {(notifData?.data || []).length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500">No notifications</p>
                  ) : (
                    <div className="max-h-64 space-y-2 overflow-y-auto">
                      {(notifData?.data || []).slice(0, 6).map((n) => (
                        <div key={n.id} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                          <p className="font-semibold text-slate-800">{n.title}</p>
                          <p className="mt-0.5 text-slate-500">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
