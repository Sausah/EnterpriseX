'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Check, Play, X, Wrench } from 'lucide-react';
import { aiApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { EmptyState, ErrorBanner, PageHeader, StatusBadge } from '@/components/ui';

interface AgentRun {
  run_id: string;
  goal: string;
  status: string;
  step_count: number;
  max_steps: number;
  requires_human_approval: boolean;
  proposed_action?: Record<string, unknown> | null;
  checkpoints: Array<{ step: number; node: string; summary: string; timestamp: string }>;
}

export default function AgentsPage() {
  const qc = useQueryClient();
  const [goal, setGoal] = useState('Check low stock across warehouses and prepare a replenishment purchase order proposal');
  const [err, setErr] = useState<string | null>(null);

  const runsQ = useQuery({
    queryKey: ['agent-runs'],
    queryFn: () => aiApi.get<AgentRun[]>('/agent/runs'),
  });
  const toolsQ = useQuery({
    queryKey: ['mcp-tools'],
    queryFn: () => aiApi.get<{ tools: Array<{ name: string; description: string; permission: string; consequential: boolean }> }>('/mcp/tools'),
  });

  const startMut = useMutation({
    mutationFn: () => aiApi.post('/agent/runs', { goal, max_steps: 6 }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['agent-runs'] });
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  const decideMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVE' | 'REJECT' }) =>
      aiApi.post(`/agent/runs/${id}/decide`, { decision, comment: `${decision} from Agent Console` }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['agent-runs'] }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agentic ERP Workflows"
        subtitle="Bounded stateful orchestration with MCP tools, checkpoints, and mandatory human-in-the-loop approval."
      />

      {err && <ErrorBanner message={err} />}

      <div className="enterprise-card p-5">
        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">
          Launch Agentic Goal
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input value={goal} onChange={(e) => setGoal(e.target.value)} className="enterprise-input flex-1" />
          <button type="button" onClick={() => startMut.mutate()} disabled={startMut.isPending} className="enterprise-btn-primary">
            <Play className="h-4 w-4" /> Start Workflow
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900">Workflow Runs & Checkpoints</h2>
          {(runsQ.data || []).length === 0 ? (
            <div className="enterprise-card">
              <EmptyState title="No agent runs yet" description="Launch a goal above to inspect checkpoints and human approval gates." />
            </div>
          ) : (
            runsQ.data?.map((run) => (
              <div key={run.run_id} className="enterprise-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Bot className="h-4 w-4 text-blue-600" /> {run.goal}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">Steps: {run.step_count} / {run.max_steps}</p>
                  </div>
                  <StatusBadge status={run.status} />
                </div>

                {run.proposed_action && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs">
                    <p className="font-semibold text-amber-900">Proposed Consequential Action (Human Approval Required)</p>
                    <pre className="mt-1 overflow-x-auto text-[11px] text-amber-800">
                      {JSON.stringify(run.proposed_action, null, 2)}
                    </pre>
                    {run.status === 'AWAITING_APPROVAL' && (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => decideMut.mutate({ id: run.run_id, decision: 'APPROVE' })}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          <Check className="h-3.5 w-3.5" /> Approve Action
                        </button>
                        <button
                          type="button"
                          onClick={() => decideMut.mutate({ id: run.run_id, decision: 'REJECT' })}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <X className="h-3.5 w-3.5" /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <ol className="mt-4 space-y-2 border-l-2 border-slate-200 pl-4">
                  {run.checkpoints.map((cp) => (
                    <li key={cp.step} className="text-xs">
                      <span className="font-mono font-semibold text-slate-700">#{cp.step} {cp.node}</span>
                      <span className="ml-2 text-slate-400">{formatDateTime(cp.timestamp)}</span>
                      <p className="text-slate-600">{cp.summary}</p>
                    </li>
                  ))}
                </ol>
              </div>
            ))
          )}
        </div>

        <div className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Wrench className="h-4 w-4 text-slate-500" /> Registered MCP Tools
          </h2>
          {toolsQ.data?.tools.map((t) => (
            <div key={t.name} className="enterprise-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-slate-900">{t.name}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${t.consequential ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                  {t.consequential ? 'HITL Gate' : 'Read Only'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">{t.description}</p>
              <p className="mt-1.5 text-[10px] text-slate-400">Permission: {t.permission}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
