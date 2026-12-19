'use client';

import React, { useState } from 'react';
import { Send, Sparkles, ThumbsDown, ThumbsUp, ShieldAlert } from 'lucide-react';
import { aiApi, getAccessToken } from '@/lib/api';
import { PageHeader } from '@/components/ui';

interface SourceRef {
  id: string;
  source_type: string;
  title: string;
  snippet: string;
  score: number;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources?: SourceRef[];
  promptVersion?: string;
  safetyFlagged?: boolean;
  rated?: 1 | -1;
}

const SAMPLE_PROMPTS = [
  'What is our current cash balance and AR/AP position?',
  'Show inventory items below reorder point',
  'Summarize Q4 revenue, expenses, and net income',
  'Are there any pending purchase order approvals?',
];

export default function AssistantPage() {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);

  const sendQuery = async (textToSend?: string) => {
    const q = (textToSend ?? input).trim();
    if (!q || streaming) return;
    setInput('');
    setStreaming(true);

    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: 'user', text: q };
    const assistantId = `a-${Date.now()}`;
    setMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', text: '' }]);

    try {
      const token = getAccessToken();
      const res = await fetch(`${aiApi.baseUrl}/assistant/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ query: q }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`AI service returned ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const raw of events) {
          const lines = raw.split('\n');
          const evLine = lines.find((l) => l.startsWith('event:'));
          const dataLine = lines.find((l) => l.startsWith('data:'));
          if (!evLine || !dataLine) continue;
          const ev = evLine.replace('event:', '').trim();
          const data = JSON.parse(dataLine.replace('data:', '').trim());

          if (ev === 'meta') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, id: data.message_id || m.id, promptVersion: data.prompt_version, safetyFlagged: data.safety_flagged }
                  : m
              )
            );
          } else if (ev === 'token') {
            setMessages((prev) =>
              prev.map((m) => (m.role === 'assistant' && m === prev[prev.length - 1] ? { ...m, text: m.text + data.text } : m))
            );
          } else if (ev === 'sources') {
            setMessages((prev) =>
              prev.map((m) => (m.role === 'assistant' && m === prev[prev.length - 1] ? { ...m, sources: data } : m))
            );
          }
        }
      }
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, text: `Unable to reach AI service: ${err instanceof Error ? err.message : 'Unknown error'}` }
            : m
        )
      );
    } finally {
      setStreaming(false);
    }
  };

  const rate = async (msgId: string, rating: 1 | -1) => {
    try {
      await aiApi.post('/assistant/feedback', { message_id: msgId, rating });
      setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, rated: rating } : m)));
    } catch {
      // ignore
    }
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col">
      <PageHeader
        title="AI ERP Assistant"
        subtitle="Permission-scoped RAG assistant with SSE streaming, citations, prompt-injection defense, and feedback."
      />

      <div className="enterprise-card flex flex-1 flex-col overflow-hidden">
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="py-10 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-blue-600" />
              <p className="mt-3 text-sm font-semibold text-slate-900">Ask anything about your authorized ERP data</p>
              <div className="mx-auto mt-4 grid max-w-2xl gap-2 sm:grid-cols-2">
                {SAMPLE_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void sendQuery(p)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-700 transition hover:border-blue-300 hover:bg-blue-50"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3 text-sm ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : m.safetyFlagged
                    ? 'border border-rose-200 bg-rose-50 text-rose-900'
                    : 'border border-slate-200 bg-slate-50 text-slate-900'
                }`}
              >
                {m.safetyFlagged && (
                  <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-rose-700">
                    <ShieldAlert className="h-3.5 w-3.5" /> Safety Guardrail Triggered
                  </div>
                )}
                <p className="whitespace-pre-wrap leading-relaxed">{m.text || '...'}</p>

                {m.sources && m.sources.length > 0 && (
                  <div className="mt-3 border-t border-slate-200 pt-2">
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Source References
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {m.sources.map((s) => (
                        <span
                          key={s.id}
                          title={s.snippet}
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                        >
                          {s.source_type}: {s.title}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {m.role === 'assistant' && m.text && (
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
                    <span>{m.promptVersion || 'erp-assistant-v1.0.0'}</span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => void rate(m.id, 1)} className={m.rated === 1 ? 'text-emerald-600' : 'hover:text-slate-600'} aria-label="Thumbs up">
                        <ThumbsUp className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => void rate(m.id, -1)} className={m.rated === -1 ? 'text-rose-600' : 'hover:text-slate-600'} aria-label="Thumbs down">
                        <ThumbsDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuery();
          }}
          className="flex gap-2 border-t border-slate-200 p-4"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about cash balance, revenue, low stock, or approvals..."
            className="enterprise-input flex-1"
          />
          <button type="submit" disabled={streaming || !input.trim()} className="enterprise-btn-primary">
            <Send className="h-4 w-4" /> Send
          </button>
        </form>
      </div>
    </div>
  );
}
