'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ExternalLink,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from '@/components/icons';
import { WidgetTitle } from '@/components/home/widget-title';
import { useLayoutStyle } from '@/components/layout/authenticated-shell';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import type { EchoMessageRow, HomeWidgetSize } from '@/lib/types/domain';

export interface EchoHomeWidgetProps {
  size: HomeWidgetSize;
  initialMessages: EchoMessageRow[];
  serverLoaded?: boolean;
}

export function EchoHomeWidget({
  size,
  initialMessages,
  serverLoaded = true,
}: EchoHomeWidgetProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const [messages, setMessages] = useState<EchoMessageRow[]>(initialMessages);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    if (serverLoaded) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('echo_messages')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(10);
        if (!cancelled && !error && Array.isArray(data)) {
          setMessages((data as EchoMessageRow[]).reverse());
        }
      } catch {
        // Ignore transient offline error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serverLoaded]);

  const lastAssistant =
    [...messages].reverse().find((m) => m.role === 'assistant') ?? null;

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setErrorMsg(null);
    const optimisticUser: EchoMessageRow = {
      id: `temp-${Date.now()}`,
      owner_id: 'me',
      role: 'user',
      content: trimmed,
      sources: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setDraft('');

    try {
      const response = await fetch('/api/ai/echo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: trimmed, webSearch: true }),
      });
      const data = (await response.json().catch(() => null)) as {
        userMessage?: EchoMessageRow;
        assistantMessage?: EchoMessageRow;
        error?: string;
      } | null;

      if (!response.ok || !data?.assistantMessage) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
        setDraft(trimmed);
        setErrorMsg(data?.error || 'Could not reach Echo right now.');
        return;
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        data.userMessage ?? optimisticUser,
        data.assistantMessage!,
      ]);
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setDraft(trimmed);
      setErrorMsg('Network error reaching Echo.');
    } finally {
      setSending(false);
    }
  }

  async function handleClear() {
    if (sending || messages.length === 0) return;
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/echo', { method: 'DELETE' });
      if (res.ok) {
        setMessages([]);
      }
    } catch {
      setErrorMsg('Could not clear chat right now.');
    }
  }

  if (size === 'xs') {
    return (
      <Link
        href="/tools/echo"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface p-2.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sage-soft text-sage-ink">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <WidgetTitle as="h3" className="text-xs font-bold text-ink">
            Echo
          </WidgetTitle>
        </div>
        <p className="truncate text-[11px] font-medium text-ink-muted">
          {lastAssistant ? lastAssistant.content : 'Ask anything…'}
        </p>
      </Link>
    );
  }

  if (size === 'sm') {
    return (
      <article
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface shadow-xs ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              Echo
            </WidgetTitle>
          </div>
          <Link
            href="/tools/echo"
            className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
          >
            Open
          </Link>
        </div>

        <p className="line-clamp-2 flex-1 text-[11px] leading-snug text-ink-muted">
          {sending
            ? 'Thinking…'
            : errorMsg
              ? errorMsg
              : lastAssistant
                ? lastAssistant.content
                : 'Ask about fixes, places, or facts.'}
        </p>

        <form onSubmit={(e) => void handleSend(e)} className="flex gap-1">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Ask Echo"
            placeholder="Ask Echo…"
            className="h-9 min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-xs text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label="Send to Echo"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 disabled:opacity-45 dark:bg-sage dark:text-canvas"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </form>
      </article>
    );
  }

  const visibleMessages =
    size === 'lg'
      ? messages.slice(-8)
      : size === 'tall'
        ? messages.slice(-4)
        : messages.slice(-2);

  return (
    <article
      className={`flex h-full min-w-0 flex-col rounded-3xl bg-surface shadow-xs ${
        size === 'tall'
          ? 'vine-box-sm min-h-[260px] gap-2 p-2.5'
          : isBento
            ? 'vine-box gap-2 p-3'
            : 'vine-box gap-3 p-4 sm:p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={`flex shrink-0 items-center justify-center bg-sage-soft text-sage-ink ${
              size === 'tall' || isBento ? 'h-7 w-7 rounded-xl' : 'h-9 w-9 rounded-2xl'
            }`}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <WidgetTitle
              as="h3"
              className={`font-bold text-ink ${
                size === 'tall' || isBento ? 'text-sm' : 'text-base'
              }`}
            >
              Echo
            </WidgetTitle>
            {size !== 'tall' && !isBento && (
              <p className="truncate text-[11px] text-ink-muted">
                Quick answers with live web search
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {messages.length > 0 && size !== 'tall' && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              aria-label="New Echo chat"
              title="New chat"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-canvas text-ink-muted transition hover:bg-surface-muted hover:text-ink"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <Link
            href="/tools/echo"
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-sage-ink transition hover:bg-sage-soft"
          >
            Open
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {visibleMessages.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/60 px-3 py-3 text-center text-xs text-ink-muted">
          Ask about repairs, places, recipes, or quick facts.
        </div>
      ) : (
        <div
          className={`flex flex-1 flex-col gap-1.5 overflow-y-auto ${
            size === 'lg' ? 'max-h-56' : size === 'tall' ? 'max-h-44' : 'max-h-36'
          }`}
        >
          {visibleMessages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-2xl px-2.5 py-1.5 text-xs leading-snug ${
                msg.role === 'user'
                  ? 'ml-6 self-end bg-sage-soft text-sage-ink'
                  : 'mr-2 self-start bg-canvas text-ink'
              }`}
            >
              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
              {msg.role === 'assistant' &&
                Array.isArray(msg.sources) &&
                msg.sources.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {msg.sources.slice(0, 2).map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-medium text-sage-ink hover:underline"
                      >
                        <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                        <span className="max-w-[120px] truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                )}
            </div>
          ))}
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="text-[11px] font-medium text-ink">
          {errorMsg}
        </p>
      )}

      <form onSubmit={(e) => void handleSend(e)} className="flex gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Ask Echo"
          placeholder="Ask Echo…"
          className={`h-9 min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-3 text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40 ${
            size === 'tall' || isBento ? 'text-xs' : 'text-sm'
          }`}
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label="Send to Echo"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 disabled:opacity-45 dark:bg-sage dark:text-canvas"
        >
          {sending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </form>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear Echo chat?"
        description="This removes your current Echo conversation history."
        confirmLabel="Clear"
        tone="danger"
        onConfirm={() => {
          setConfirmClearOpen(false);
          void handleClear();
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </article>
  );
}
