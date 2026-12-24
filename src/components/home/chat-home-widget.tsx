'use client';

import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Home,
  Loader2,
  Send,
} from '@/components/icons';
import {
  useHomeRealtimeTable,
  type HomeRealtimePayload,
} from '@/components/home/home-realtime-context';
import { WidgetTitle } from '@/components/home/widget-title';
import {
  useHouseholdProfiles,
  useLayoutStyle,
  usePartnerContact,
} from '@/components/layout/authenticated-shell';
import { ProfileAvatar } from '@/components/profile/profile-avatar';
import {
  createClientUuid,
  tryCreateBrowserSupabaseClient,
} from '@/lib/home/client-utils';
import type { ChatMessageRow, HomeWidgetSize } from '@/lib/types/domain';

export interface ChatHomeWidgetProps {
  initialMessages: ChatMessageRow[];
  currentUserId: string;
  profilesById: Record<string, string>;
  size?: HomeWidgetSize;
  serverLoaded?: boolean;
}

function formatMessagePreview(message: ChatMessageRow): string {
  const body = message.body?.trim();
  switch (message.kind) {
    case 'image':
      return body || '[Photo]';
    case 'video':
      return body || '[Video]';
    case 'gif':
      return body || '[GIF]';
    case 'file':
      return body || '[Attachment]';
    case 'nudge':
      if (message.location_data?.label) {
        return message.location_data.label;
      }
      return (
        body ||
        (message.nudge_key === 'home' || message.nudge_key === 'heading_home'
          ? 'Heading home!'
          : 'Ping')
      );
    default:
      if (message.location_data?.label) {
        return message.location_data.label;
      }
      return body || 'Message';
  }
}

const SHORT_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return SHORT_TIME_FORMATTER.format(date);
}

function sortMessages(messages: ChatMessageRow[]): ChatMessageRow[] {
  return [...messages].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
  );
}

export const ChatHomeWidget = memo(function ChatHomeWidget({
  initialMessages,
  currentUserId,
  profilesById,
  size = 'sm',
  serverLoaded = true,
}: ChatHomeWidgetProps) {
  const { layoutStyle } = useLayoutStyle();
  const isBento = layoutStyle === 'bento';
  const partnerContactCtx = usePartnerContact();
  const householdProfiles = useHouseholdProfiles();
  const partnerPersonKey =
    householdProfiles.currentPersonKey === 'maya' ? 'sheridan' : 'maya';
  const partnerProfile = householdProfiles.hasProvider
    ? householdProfiles.profiles[partnerPersonKey]
    : null;
  const [messages, setMessages] = useState<ChatMessageRow[]>(() =>
    sortMessages(initialMessages)
  );
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (serverLoaded) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    let cancelled = false;

    void (async () => {
      try {
        const { data, error } = await supabase
          .from('chat_messages')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(12);
        if (cancelled || error || !Array.isArray(data)) return;
        setMessages(sortMessages(data as ChatMessageRow[]));
      } catch {
        // Ignore transient offline errors on Customize toggle hydration.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [serverLoaded]);

  const partnerName = useMemo(() => {
    const ctxName = partnerContactCtx.partnerContact.partnerName?.trim();
    if (partnerContactCtx.hasProvider && ctxName && ctxName !== 'Partner') {
      return ctxName;
    }
    const otherEntry = Object.entries(profilesById).find(
      ([id, name]) => id !== currentUserId && name.trim().length > 0
    );
    return otherEntry?.[1]?.trim() || ctxName || 'Partner';
  }, [partnerContactCtx, profilesById, currentUserId]);

  const handleRealtimeMessage = (payload: HomeRealtimePayload) => {
    const prev = messagesRef.current;
    if (payload.eventType === 'DELETE') {
      const deletedId = (payload.old as { id?: string } | null)?.id;
      if (!deletedId) return;
      setMessages(prev.filter((msg) => msg.id !== deletedId));
      return;
    }
    const incoming = payload.new as ChatMessageRow;
    if (!incoming?.id) return;
    const idx = prev.findIndex((msg) => msg.id === incoming.id);
    if (idx === -1) {
      setMessages(sortMessages([...prev, incoming]).slice(-20));
    } else {
      const next = [...prev];
      next[idx] = incoming;
      setMessages(sortMessages(next).slice(-20));
    }
  };

  const isMultiplexed = useHomeRealtimeTable(
    'chat_messages',
    handleRealtimeMessage
  );

  useEffect(() => {
    if (isMultiplexed) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const channel = supabase
      .channel('chat-home-widget-standalone')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages' },
        (payload) => handleRealtimeMessage(payload as HomeRealtimePayload)
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [isMultiplexed]);

  async function sendPayload(input: {
    kind: 'text' | 'nudge';
    body: string;
    nudge_key?: string;
  }) {
    if (sending) return false;
    setSending(true);
    setErrorMsg(null);

    const nowIso = new Date().toISOString();
    const optimisticId = createClientUuid();
    const optimistic: ChatMessageRow = {
      id: optimisticId,
      sender_id: currentUserId,
      kind: input.kind,
      body: input.body,
      media_key: null,
      media_mime: null,
      media_size: null,
      gif_url: null,
      gif_preview_url: null,
      nudge_key: input.nudge_key ?? null,
      read_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    setMessages((prev) => [...prev, optimistic].slice(-20));

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) {
      setMessages((prev) => prev.filter((msg) => msg.id !== optimisticId));
      setErrorMsg('Offline — open Chat to queue messages.');
      setSending(false);
      return false;
    }

    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .insert({
          id: optimisticId,
          sender_id: currentUserId,
          kind: input.kind,
          body: input.body,
          nudge_key: input.nudge_key ?? null,
        })
        .select('*')
        .single();

      if (error) throw error;
      if (data) {
        const saved = data as ChatMessageRow;
        setMessages((prev) =>
          sortMessages(
            prev.map((msg) => (msg.id === optimisticId ? saved : msg))
          ).slice(-20)
        );
      }
      const senderLabel = profilesById[currentUserId] || "Mab's Place";
      void fetch('/api/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: input.kind === 'nudge' ? 'nudge' : 'chat',
          title:
            input.kind === 'nudge'
              ? `${senderLabel} nudged you`
              : senderLabel,
          body: input.body,
          url: '/chat',
          tag: input.kind === 'nudge' ? 'chat-nudge' : 'chat-message',
        }),
      }).catch(() => {});
      return true;
    } catch {
      setMessages((prev) => prev.filter((msg) => msg.id !== optimisticId));
      setErrorMsg('Could not send right now.');
      return false;
    } finally {
      setSending(false);
    }
  }

  async function handleSendText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft('');
    const ok = await sendPayload({ kind: 'text', body: trimmed });
    if (!ok) {
      setDraft(trimmed);
    }
  }

  function handleHeadingHome() {
    void sendPayload({
      kind: 'nudge',
      nudge_key: 'home',
      body: 'Heading home!',
    });
  }

  const latest = messages[messages.length - 1] ?? null;

  if (size === 'xs') {
    return (
      <Link
        href="/chat"
        className="vine-box-sm flex h-full min-h-[92px] min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface p-2.5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <ProfileAvatar
            personKey={partnerPersonKey}
            displayName={partnerName}
            profile={partnerProfile}
            size="xs"
          />
          <WidgetTitle as="h3" className="text-xs font-bold text-ink">
            {partnerName}
          </WidgetTitle>
        </div>
        <p className="truncate text-[11px] font-medium text-ink-muted">
          {latest ? formatMessagePreview(latest) : 'No messages yet'}
        </p>
      </Link>
    );
  }

  if (size === 'sm') {
    const shown = messages.slice(-2);
    return (
      <article
        className={`vine-box-sm flex h-full min-w-0 flex-col justify-between gap-1.5 rounded-3xl bg-surface shadow-xs ${
          isBento ? 'min-h-[138px] p-2.5' : 'min-h-[172px] p-3.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <ProfileAvatar
              personKey={partnerPersonKey}
              displayName={partnerName}
              profile={partnerProfile}
              size="xs"
            />
            <WidgetTitle as="h3" className="text-sm font-bold text-ink">
              {partnerName}
            </WidgetTitle>
          </div>
          <Link
            href="/chat"
            className="shrink-0 text-[11px] font-semibold text-sage-ink hover:underline"
          >
            Open
          </Link>
        </div>

        <div className="flex flex-1 flex-col justify-end gap-1 overflow-hidden">
          {shown.length === 0 ? (
            <p className="text-[11px] text-ink-muted">No messages yet</p>
          ) : (
            shown.map((msg) => {
              const mine = msg.sender_id === currentUserId;
              return (
                <div
                  key={msg.id}
                  className={`max-w-[92%] truncate rounded-xl px-2 py-1 text-[11px] font-medium ${
                    mine
                      ? 'self-end bg-sage-soft text-sage-ink'
                      : 'self-start bg-canvas text-ink'
                  }`}
                >
                  {formatMessagePreview(msg)}
                </div>
              );
            })
          )}
        </div>

        {errorMsg && (
          <p role="alert" className="truncate text-[10px] text-ink-muted">
            {errorMsg}
          </p>
        )}

        <form onSubmit={(e) => void handleSendText(e)} className="flex gap-1">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={`Message ${partnerName}`}
            placeholder={`Reply to ${partnerName}…`}
            className="h-9 min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-xs text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label={`Send message to ${partnerName}`}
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

  const maxMessages = size === 'lg' ? 6 : size === 'tall' ? 5 : 3;
  const visibleMessages = messages.slice(-maxMessages);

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
          <ProfileAvatar
            personKey={partnerPersonKey}
            displayName={partnerName}
            profile={partnerProfile}
            size="xs"
            href={`/profile/${partnerPersonKey}`}
          />
          <WidgetTitle
            as="h3"
            className={`font-bold text-ink ${
              size === 'tall' || isBento ? 'text-sm' : 'text-base'
            }`}
          >
            {partnerName}
          </WidgetTitle>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {size !== 'tall' && (
            <button
              type="button"
              onClick={handleHeadingHome}
              disabled={sending}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-[11px] font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              <Home className="h-3 w-3" aria-hidden="true" />
              Heading home
            </button>
          )}
          <Link
            href="/chat"
            className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2.5 py-1 text-xs font-semibold text-sage-ink transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Open
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {visibleMessages.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-canvas/60 px-3 py-3 text-center text-xs text-ink-muted">
          No messages yet.
        </div>
      ) : (
        <div
          className={`flex flex-1 flex-col gap-1.5 overflow-y-auto ${
            size === 'lg' ? 'max-h-56' : size === 'tall' ? 'max-h-44' : 'max-h-36'
          }`}
        >
          {visibleMessages.map((msg) => {
            const mine = msg.sender_id === currentUserId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-2.5 py-1.5 text-xs leading-snug ${
                    mine
                      ? 'bg-sage-soft text-sage-ink'
                      : 'bg-canvas text-ink'
                  }`}
                >
                  <p className="break-words">{formatMessagePreview(msg)}</p>
                </div>
                <span
                  suppressHydrationWarning
                  className="mt-0.5 px-1 text-[9px] text-ink-muted"
                >
                  {formatShortTime(msg.created_at)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {size === 'tall' && (
        <button
          type="button"
          onClick={handleHeadingHome}
          disabled={sending}
          className="inline-flex h-7 w-full items-center justify-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 text-[11px] font-semibold text-ink transition hover:bg-sage-soft hover:text-sage-ink disabled:opacity-50"
        >
          <Home className="h-3 w-3" aria-hidden="true" />
          Heading home
        </button>
      )}

      {errorMsg && (
        <p role="alert" className="text-[11px] text-ink-muted">
          {errorMsg}
        </p>
      )}

      <form onSubmit={(e) => void handleSendText(e)} className="flex gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={`Message ${partnerName}`}
          placeholder={`Message ${partnerName}…`}
          className="h-9 min-w-0 flex-1 rounded-full border border-border-subtle bg-canvas px-3 text-xs text-ink placeholder:text-ink-muted/70 focus-visible:border-sage focus-visible:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label={`Send message to ${partnerName}`}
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
});
