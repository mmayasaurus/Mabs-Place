'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Copy,
  FileText,
  MessageCircleHeart,
  Send,
  Smartphone,
  Upload,
} from '@/components/icons';
import { tryCreateBrowserSupabaseClient } from '@/lib/home/client-utils';
import {
  buildScrapbookShareText,
  type ScrapbookMemory,
  type ScrapbookSummary,
} from '@/lib/tools/scrapbook';

export interface ScrapbookShareMenuProps {
  memories: readonly ScrapbookMemory[];
  summary: ScrapbookSummary;
  currentUserId?: string;
  buttonClassName?: string;
  align?: 'left' | 'right';
}

export function ScrapbookShareMenu({
  memories,
  summary,
  currentUserId,
  buttonClassName,
  align = 'left',
}: ScrapbookShareMenuProps) {
  const [open, setOpen] = useState(false);
  const [sharingChat, setSharingChat] = useState(false);
  const [status, setStatus] = useState<{
    kind: 'chat' | 'info' | 'error';
    text: string;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  function getAppOrigin(): string | undefined {
    if (typeof window === 'undefined') return undefined;
    return window.location.origin;
  }

  function getShareText(): string {
    return buildScrapbookShareText(memories, summary, getAppOrigin());
  }

  async function writeToClipboard(text: string): Promise<boolean> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== 'function'
    ) {
      return false;
    }
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function handleShareToChat() {
    if (sharingChat) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase || !currentUserId) {
      setStatus({
        kind: 'error',
        text: 'Sign in while online to share in Mab’s Place chat.',
      });
      return;
    }

    setSharingChat(true);
    setStatus(null);
    try {
      const shareText = getShareText();
      const { error } = await supabase.from('chat_messages').insert({
        sender_id: currentUserId,
        body: shareText,
      });
      if (error) {
        setStatus({
          kind: 'error',
          text: "Couldn't post to chat right now.",
        });
        return;
      }
      void fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'chat',
          title: "Mab's Place",
          body: 'Shared Scrapbook update',
          url: '/chat',
          tag: 'chat-message',
        }),
      }).catch(() => {});
      setStatus({
        kind: 'chat',
        text: 'Shared to Chat',
      });
    } catch {
      setStatus({
        kind: 'error',
        text: "Couldn't post to chat right now.",
      });
    } finally {
      setSharingChat(false);
    }
  }

  async function handleShareSignal() {
    const origin = getAppOrigin();
    const shareText = getShareText();
    const shareUrl = origin ? `${origin.replace(/\/$/, '')}/tools/scrapbook` : undefined;

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function'
    ) {
      try {
        await navigator.share({
          title: "Mab's Place — Scrapbook",
          text: shareText,
          ...(shareUrl ? { url: shareUrl } : {}),
        });
        setOpen(false);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    const copied = await writeToClipboard(shareText);
    setStatus({
      kind: copied ? 'info' : 'error',
      text: copied
        ? 'Copied for Signal — paste into any chat'
        : 'Copy unavailable — try selecting manually.',
    });
  }

  async function handleCopyLink() {
    const shareText = getShareText();
    const copied = await writeToClipboard(shareText);
    setStatus({
      kind: copied ? 'info' : 'error',
      text: copied ? 'Copied' : 'Copy unavailable in this browser.',
    });
  }

  const shareTextEncoded = encodeURIComponent(getShareText());
  const mailSubjectEncoded = encodeURIComponent("Mab's Place — Scrapbook");
  const smsHref = `sms:&body=${shareTextEncoded}`;
  const mailHref = `mailto:?subject=${mailSubjectEncoded}&body=${shareTextEncoded}`;

  const itemClassName =
    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage disabled:opacity-50';

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((prev) => !prev);
          setStatus(null);
        }}
        className={
          buttonClassName ??
          'inline-flex h-8 items-center gap-1.5 rounded-full border border-border-subtle bg-canvas px-3 text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage'
        }
      >
        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
        Share Scrapbook
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Share Scrapbook options"
          className={`absolute top-full z-40 mt-1.5 w-56 max-w-[calc(100vw-2rem)] rounded-2xl border border-border-subtle bg-surface p-1.5 shadow-lg ${
            align === 'right' ? 'right-0' : 'right-0 sm:left-0'
          }`}
        >
          <button
            type="button"
            role="menuitem"
            disabled={sharingChat}
            onClick={() => void handleShareToChat()}
            className={itemClassName}
          >
            <MessageCircleHeart
              className="h-4 w-4 shrink-0 text-sage-ink"
              aria-hidden="true"
            />
            <span>{sharingChat ? 'Sharing…' : "Mab's Place"}</span>
          </button>

          <a
            role="menuitem"
            href={smsHref}
            onClick={() => setOpen(false)}
            className={itemClassName}
          >
            <Send className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <span>Messages</span>
          </a>

          <button
            type="button"
            role="menuitem"
            onClick={() => void handleShareSignal()}
            className={itemClassName}
          >
            <Smartphone
              className="h-4 w-4 shrink-0 text-ink-muted"
              aria-hidden="true"
            />
            <span>Signal</span>
          </button>

          <a
            role="menuitem"
            href={mailHref}
            onClick={() => setOpen(false)}
            className={itemClassName}
          >
            <FileText
              className="h-4 w-4 shrink-0 text-ink-muted"
              aria-hidden="true"
            />
            <span>Email</span>
          </a>

          <button
            type="button"
            role="menuitem"
            onClick={() => void handleCopyLink()}
            className={itemClassName}
          >
            <Copy className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
            <span>Copy link</span>
          </button>

          {status && (
            <div
              role="status"
              className="mt-1 flex items-center justify-between gap-2 rounded-xl border-t border-border-subtle px-3 py-2 text-[11px] font-medium text-ink-muted"
            >
              <span>{status.text}</span>
              {status.kind === 'chat' && (
                <Link
                  href="/chat"
                  onClick={() => setOpen(false)}
                  className="shrink-0 font-semibold text-sage-ink hover:underline"
                >
                  Open
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
