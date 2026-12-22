'use client';

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  ExternalLink,
  Image,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  X,
} from '@/components/icons';
import { ToolBackHeader } from '@/components/tools/tool-back-header';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MAX_AI_IMAGES, prepareAiImageData } from '@/lib/ai/client-image';
import type { AiImageInput } from '@/lib/ai/claude';
import type { EchoMessageRow } from '@/lib/types/domain';

const STARTER_PROMPTS = [
  'How do I fix a running toilet?',
  'Best way to clean cast iron?',
  'Hardware stores open nearby',
  'Quick dinner with chicken and rice',
] as const;

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function renderSimpleMarkdown(content: string): ReactNode {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];

  const flushBullets = (key: string) => {
    if (bullets.length === 0) return;
    blocks.push(
      <ul key={key} className="my-1 ml-4 list-disc space-y-1">
        {bullets.map((line, i) => (
          <li key={i}>{renderInlineMarkdown(line)}</li>
        ))}
      </ul>
    );
    bullets = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trimEnd();
    const bulletMatch = /^[-*•]\s+(.*)$/.exec(line.trim());
    if (bulletMatch) {
      bullets.push(bulletMatch[1]);
      return;
    }
    flushBullets(`b-${idx}`);
    if (!line.trim()) {
      blocks.push(<div key={`sp-${idx}`} className="h-2" />);
      return;
    }
    if (line.startsWith('### ')) {
      blocks.push(
        <p key={`h3-${idx}`} className="mt-2 font-bold text-ink">
          {renderInlineMarkdown(line.slice(4))}
        </p>
      );
      return;
    }
    if (line.startsWith('## ')) {
      blocks.push(
        <p key={`h2-${idx}`} className="mt-2 text-sm font-bold text-ink">
          {renderInlineMarkdown(line.slice(3))}
        </p>
      );
      return;
    }
    if (line.startsWith('# ')) {
      blocks.push(
        <p key={`h1-${idx}`} className="mt-2 text-base font-bold text-ink">
          {renderInlineMarkdown(line.slice(2))}
        </p>
      );
      return;
    }
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInlineMarkdown(line)}
      </p>
    );
  });

  flushBullets('b-end');
  return <div className="space-y-0.5 text-sm">{blocks}</div>;
}

export interface EchoToolProps {
  initialMessages: EchoMessageRow[];
}

export function EchoTool({ initialMessages }: EchoToolProps) {
  const [messages, setMessages] = useState<EchoMessageRow[]>(initialMessages);
  const [draft, setDraft] = useState('');
  const [webSearch, setWebSearch] = useState(true);
  const [attachedImages, setAttachedImages] = useState<
    Array<{ id: string; input: AiImageInput; name: string }>
  >([]);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    setErrorMsg(null);
    const remaining = MAX_AI_IMAGES - attachedImages.length;
    const toRead = files.slice(0, Math.max(0, remaining));
    try {
      const prepared = await Promise.all(
        toRead.map(async (file) => ({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          input: await prepareAiImageData(file),
          name: file.name || 'photo',
        }))
      );
      setAttachedImages((prev) => [...prev, ...prepared].slice(0, MAX_AI_IMAGES));
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Could not load attached photo.'
      );
    }
  }

  async function sendPrompt(text: string) {
    const trimmed = text.trim();
    if ((!trimmed && attachedImages.length === 0) || sending) return;

    const currentImages = attachedImages;
    setSending(true);
    setErrorMsg(null);
    setDraft('');
    setAttachedImages([]);

    const optimisticUser: EchoMessageRow = {
      id: `temp-${Date.now()}`,
      owner_id: 'me',
      role: 'user',
      content:
        trimmed ||
        `[${currentImages.length} photo${currentImages.length === 1 ? '' : 's'} attached]`,
      sources: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const response = await fetch('/api/ai/echo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          images: currentImages.map((img) => img.input),
          webSearch,
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        userMessage?: EchoMessageRow;
        assistantMessage?: EchoMessageRow;
        error?: string;
      } | null;

      if (!response.ok || !data?.assistantMessage) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
        setDraft(trimmed);
        setAttachedImages(currentImages);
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
      setAttachedImages(currentImages);
      setErrorMsg('Network error reaching Echo.');
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendPrompt(draft);
  }

  async function handleNewChat() {
    if (sending) return;
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/echo', { method: 'DELETE' });
      if (!res.ok) {
        setErrorMsg('Could not clear chat history.');
        return;
      }
      setMessages([]);
    } catch {
      setErrorMsg('Could not clear chat history.');
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ToolBackHeader
        title="Echo"
        subtitle="Ask anything — troubleshooting, places, recipes, quick facts"
        icon={<Sparkles className="h-6 w-6" aria-hidden="true" />}
        action={
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            disabled={sending || messages.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-45"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            New chat
          </button>
        }
      />

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-blush/50 bg-blush-soft px-4 py-2.5 text-xs font-medium text-ink"
        >
          {errorMsg}
        </div>
      )}

      <section className="vine-box flex min-h-[56dvh] flex-col rounded-3xl bg-surface p-3 shadow-xs sm:p-4">
        <div className="flex-1 space-y-3 overflow-y-auto pb-3">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sage-soft text-sage-ink">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="text-sm font-bold text-ink">Ask Echo anything</p>
              <div className="flex max-w-md flex-wrap justify-center gap-1.5">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendPrompt(prompt)}
                    className="rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-sage-soft hover:text-sage-ink"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1.5 ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                    msg.role === 'user'
                      ? 'bg-sage-soft text-sage-ink'
                      : 'border border-border-subtle bg-canvas text-ink'
                  }`}
                >
                  {msg.role === 'assistant' ? (
                    renderSimpleMarkdown(msg.content)
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-sm">
                      {msg.content}
                    </p>
                  )}
                </div>

                {msg.role === 'assistant' &&
                  Array.isArray(msg.sources) &&
                  msg.sources.length > 0 && (
                    <div className="flex max-w-[90%] flex-wrap gap-1.5">
                      {msg.sources.map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-0.5 text-[11px] font-medium text-sage-ink hover:bg-sage-soft"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          <span className="max-w-[180px] truncate">{src.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-center gap-2 rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2.5 text-xs font-medium text-ink-muted w-fit">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Thinking…
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-2 border-t border-border-subtle pt-3"
        >
          {attachedImages.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {attachedImages.map((img) => (
                <div
                  key={img.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-sage-soft px-2.5 py-1 text-[11px] font-semibold text-sage-ink"
                >
                  <span className="max-w-[140px] truncate">{img.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${img.name}`}
                    onClick={() =>
                      setAttachedImages((prev) =>
                        prev.filter((entry) => entry.id !== img.id)
                      )
                    }
                    className="rounded-full p-0.5 hover:bg-white/50"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => void handleFileSelect(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={attachedImages.length >= MAX_AI_IMAGES}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-[11px] font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-45"
                title="Attach photos of objects, labels, receipts, or food"
              >
                <Image className="h-3.5 w-3.5" aria-hidden="true" />
                Attach photo
              </button>
              <button
                type="button"
                aria-pressed={webSearch}
                onClick={() => setWebSearch((prev) => !prev)}
                className={`inline-flex h-8 items-center rounded-full border px-2.5 text-[11px] font-semibold transition ${
                  webSearch
                    ? 'border-sage bg-sage-soft text-sage-ink'
                    : 'border-border-subtle bg-canvas text-ink-muted hover:text-ink'
                }`}
              >
                Web search: {webSearch ? 'On' : 'Off'}
              </button>
            </div>
            <span className="text-[10px] text-ink-muted">
              Objects, labels &amp; food only — no people tagging
            </span>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendPrompt(draft);
                }
              }}
              aria-label="Message Echo"
              placeholder="Ask Echo about repairs, places, recipes, or quick facts…"
              className="min-w-0 flex-1 resize-none rounded-2xl border border-border-subtle bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
            />
            <button
              type="submit"
              disabled={sending || (!draft.trim() && attachedImages.length === 0)}
              aria-label="Send to Echo"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 disabled:opacity-45 dark:bg-sage dark:text-canvas"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </section>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Start a new Echo chat?"
        description="This clears the current Echo conversation history."
        confirmLabel="Clear chat"
        tone="danger"
        onConfirm={() => {
          setConfirmClearOpen(false);
          void handleNewChat();
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
