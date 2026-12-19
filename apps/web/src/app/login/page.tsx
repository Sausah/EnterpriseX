'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api';

const formSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type FormValues = z.infer<typeof formSchema>;

const DEMO_ACCOUNTS = [
  { label: 'Super Admin', email: 'admin@enterprisex.com', pass: 'Admin@123456' },
  { label: 'Finance Mgr', email: 'finance@enterprisex.com', pass: 'Finance@123456' },
  { label: 'Procurement', email: 'procurement@enterprisex.com', pass: 'Procure@123456' },
  { label: 'Sales Mgr', email: 'sales@enterprisex.com', pass: 'Sales@123456' },
  { label: 'Warehouse', email: 'warehouse@enterprisex.com', pass: 'Warehouse@123456' },
  { label: 'Auditor', email: 'auditor@enterprisex.com', pass: 'Auditor@123456' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      await login(values.email, values.password);
      router.replace('/');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach authentication server. Please verify the API service is running.');
      }
    }
  };

  const fillDemo = (email: string, pass: string) => {
    setValue('email', email, { shouldValidate: true });
    setValue('password', pass, { shouldValidate: true });
    setError(null);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-800 bg-white shadow-2xl md:grid-cols-2">
        {/* Left brand panel */}
        <div className="flex flex-col justify-between bg-slate-950 p-8 text-white">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 font-bold text-white">
                EX
              </div>
              <div>
                <p className="text-lg font-semibold leading-tight">EnterpriseX ERP</p>
                <p className="text-xs text-slate-400">Orion LMS Technical Evaluation</p>
              </div>
            </div>
            <h2 className="mt-8 text-2xl font-semibold leading-snug">
              Integrated Finance, Supply Chain & AI Operations
            </h2>
            <p className="mt-3 text-sm text-slate-400">
              Double-entry accounting, purchase-to-pay workflows, immutable stock ledgers, RBAC
              governance, and human-in-the-loop AI agents — backed by PostgreSQL & Prisma.
            </p>
          </div>
          <div className="mt-8 flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-300">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>JWT Access + Rotating HttpOnly Refresh Tokens</span>
          </div>
        </div>

        {/* Right sign-in panel */}
        <div className="p-8">
          <h1 className="text-xl font-semibold text-slate-900">Sign in to your workspace</h1>
          <p className="mt-1 text-sm text-slate-500">
            Enter your credentials or choose a seeded evaluation account.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
            <div>
              <label htmlFor="email" className="mb-1 block text-xs font-medium text-slate-700">
                Work Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="admin@enterprisex.com"
                className="enterprise-input"
                {...register('email')}
              />
              {errors.email && <p className="mt-1 text-xs text-rose-600">{errors.email.message}</p>}
            </div>

            <div>
              <label htmlFor="password" className="mb-1 block text-xs font-medium text-slate-700">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="enterprise-input pr-10"
                  {...register('password')}
                />
                <button
                  type="button"
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="enterprise-btn-primary w-full py-2.5"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSubmitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-500">
            Need an account?{' '}
            <Link href="/register" className="font-medium text-blue-600 hover:underline">
              Create account
            </Link>
          </p>

          <div className="mt-6 border-t border-slate-200 pt-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Quick Fill Demo Accounts
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemo(acc.email, acc.pass)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-left text-xs transition hover:border-blue-300 hover:bg-blue-50"
                >
                  <p className="font-medium text-slate-800">{acc.label}</p>
                  <p className="truncate text-[10px] text-slate-500">{acc.email}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
