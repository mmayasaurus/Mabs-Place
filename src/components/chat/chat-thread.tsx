'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  MapPin,
  Send,
  Sparkles,
  WifiOff,
  X,
} from '@/components/icons';
import dynamic from 'next/dynamic';
import {
  MediaUploader,
  type UploadedMediaPayload,
} from '@/components/chat/media-uploader';
import {
  getMabelNudgeByKey,
  type MabelNudge,
} from '@/components/chat/nudge-tray';

const GiphyPicker = dynamic(
  () =>
    import('@/components/chat/giphy-picker').then((mod) => mod.GiphyPicker),
  { ssr: false }
);
const NudgeTray = dynamic(
  () => import('@/components/chat/nudge-tray').then((mod) => mod.NudgeTray),
  { ssr: false }
);
const LocationCheckinTray = dynamic(
  () =>
    import('@/components/chat/location-checkin-tray').then(
      (mod) => mod.LocationCheckinTray
    ),
  { ssr: false }
);
import {
  useHouseholdProfiles,
  usePartnerContact,
} from '@/components/layout/authenticated-shell';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { ProfileAvatar } from '@/components/profile/profile-avatar';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';
import type { GiphyGifResult } from '@/lib/chat/giphy';
import {
  createClientUuid,
  formatShortTimestamp,
  tryCreateBrowserSupabaseClient,
} from '@/lib/home/client-utils';
import {
  formatEtaClock,
  formatLocationPushBody,
  normalizeLocationPayload,
} from '@/lib/chat/location-checkin';
import { buildMapLinks, sanitizeExternalUrl } from '@/lib/lists/schemas';
import {
  mergeByUpdatedAt,
  readCache,
  writeCache,
} from '@/lib/offline/sync-engine';
import {
  fetchPresignedUrl,
  fetchPresignedUrlsBatch,
  seedPresignedUrlCache,
} from '@/lib/storage/client-upload';
import type {
  ChatLocationPayload,
  ChatMessageKind,
  ChatMessageRow,
} from '@/lib/types/domain';

export interface ChatThreadProps {
  initialMessages: ChatMessageRow[];
  initialMediaUrls?: Record<string, string>;
  currentUserId: string;
  currentUserName: string;
  partnerId: string | null;
  partnerName: string;
  profilesById: Record<string, string>;
  serverLoaded?: boolean;
}

type ActivePanel = 'none' | 'nudges' | 'giphy' | 'location';

function sortChronologically(messages: ChatMessageRow[]): ChatMessageRow[] {
  return [...messages].sort((a, b) => {
    const aMs = Date.parse(a.created_at);
    const bMs = Date.parse(b.created_at);
    if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
      return aMs - bMs;
    }
    return a.id.localeCompare(b.id);
  });
}

function formatFileSize(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
    return '';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isMediaKind(kind: ChatMessageKind): boolean {
  return kind === 'image' || kind === 'video' || kind === 'file';
}

export function ChatThread({
  initialMessages,
  initialMediaUrls,
  currentUserId,
  currentUserName,
  partnerId: _partnerId,
  partnerName,
  profilesById,
  serverLoaded = true,
}: ChatThreadProps) {
  const partnerContactCtx = usePartnerContact();
  const householdProfiles = useHouseholdProfiles();
  const partnerPersonKey =
    householdProfiles.currentPersonKey === 'maya' ? 'sheridan' : 'maya';
  const partnerProfile = householdProfiles.hasProvider
    ? householdProfiles.profiles[partnerPersonKey]
    : null;
  const effectivePartnerName =
    partnerContactCtx.hasProvider &&
    partnerContactCtx.partnerContact.partnerName.trim()
      ? partnerContactCtx.partnerContact.partnerName.trim()
      : partnerName;

  const [messages, setMessages] = useState<ChatMessageRow[]>(() =>
    sortChronologically(initialMessages)
  );
  const messagesRef = useRef<ChatMessageRow[]>(messages);
  messagesRef.current = messages;
  const mutatedRef = useRef(false);

  const [draftText, setDraftText] = useState('');
  const [activePanel, setActivePanel] = useState<ActivePanel>('none');
  const [sending, setSending] = useState(false);
  const sendingGifRef = useRef(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(
    initialMessages.length >= 100
  );
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [busyNudgeKey, setBusyNudgeKey] = useState<string | null>(null);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);

  const [signedUrls, setSignedUrls] = useState<Record<string, string>>(
    () => initialMediaUrls ?? {}
  );
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const localPreviewsRef = useRef<Record<string, string>>({});
  localPreviewsRef.current = localPreviews;
  const [failedMediaKeys, setFailedMediaKeys] = useState<
    Record<string, 'offline' | 'error'>
  >({});
  const failedMediaKeysRef = useRef<Record<string, 'offline' | 'error'>>({});
  failedMediaKeysRef.current = failedMediaKeys;
  const attemptedMediaKeysRef = useRef<Set<string>>(
    new Set(Object.keys(initialMediaUrls ?? {}))
  );

  useEffect(() => {
    if (initialMediaUrls && Object.keys(initialMediaUrls).length > 0) {
      seedPresignedUrlCache(initialMediaUrls);
    }
  }, [initialMediaUrls]);
  const mediaEpochRef = useRef<Record<string, number>>({});
  const retriedKeysRef = useRef<Set<string>>(new Set());
  const [mediaRetryVersion, setMediaRetryVersion] = useState(0);

  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    alt: string;
  } | null>(null);

  const objectUrlsRef = useRef<string[]>([]);
  const markingReadRef = useRef<Set<string>>(new Set());
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const prevLastMsgIdRef = useRef<string | null>(null);
  const pendingPrependScrollRef = useRef<{
    scrollHeight: number;
    scrollTop: number;
  } | null>(null);
  const hasHydratedScrollRef = useRef(false);
  const mountedRef = useRef(true);
  const lightboxRef = useRef<HTMLDivElement>(null);

  useDialogA11y({
    open: Boolean(lightboxImage),
    onClose: () => setLightboxImage(null),
    containerRef: lightboxRef,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current = [];
    };
  }, []);

  // Live online / offline tracking
  useEffect(() => {
    setIsOnline(
      typeof navigator === 'undefined' ? true : navigator.onLine !== false
    );

    const handleOnline = () => {
      setIsOnline(true);
      const retryKeys = Object.keys(failedMediaKeysRef.current);
      if (retryKeys.length > 0) {
        for (const key of retryKeys) {
          mediaEpochRef.current[key] = (mediaEpochRef.current[key] ?? 0) + 1;
          attemptedMediaKeysRef.current.delete(key);
        }
        setFailedMediaKeys({});
      }
      setMediaRetryVersion((prev) => prev + 1);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Reconcile IndexedDB cache without wiping offline cached messages
  useEffect(() => {
    let active = true;
    const onlineNow =
      typeof navigator === 'undefined' ? true : navigator.onLine !== false;

    readCache<ChatMessageRow>('chat_messages')
      .then((cached) => {
        if (!active || mutatedRef.current) return;
        const stillOnline =
          typeof navigator === 'undefined' ? true : navigator.onLine !== false;

        if (!onlineNow || !stillOnline || !serverLoaded) {
          const mergedOffline = sortChronologically(
            mergeByUpdatedAt(cached, messagesRef.current)
          );
          messagesRef.current = mergedOffline;
          setMessages(mergedOffline);
          return;
        }

        const reconciled = sortChronologically(messagesRef.current);
        messagesRef.current = reconciled;
        setMessages(reconciled);
        void writeCache('chat_messages', reconciled).catch(() => {});
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [serverLoaded]);

  // Supabase Realtime subscription
  useEffect(() => {
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel('chat:messages')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages' },
        (payload) => {
          mutatedRef.current = true;
          const prev = messagesRef.current;
          let next: ChatMessageRow[];
          if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string } | null)?.id;
            if (!deletedId) return;
            next = prev.filter((msg) => msg.id !== deletedId);
          } else {
            const incoming = payload.new as ChatMessageRow;
            if (!incoming?.id) return;
            next = sortChronologically(mergeByUpdatedAt(prev, [incoming]));
          }
          messagesRef.current = next;
          setMessages(next);
          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            void writeCache('chat_messages', next).catch(() => {});
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  // Idle-preload composer panel chunks so tapping GIF / Nudges / ETA feels instant
  useEffect(() => {
    const preload = () => {
      void import('@/components/chat/giphy-picker');
      void import('@/components/chat/nudge-tray');
      void import('@/components/chat/location-checkin-tray');
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(preload, { timeout: 2500 });
      return () => {
        w.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(preload, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  // Auto-scroll only on initial load or when a new message arrives at the tail
  useEffect(() => {
    const lastId = messages[messages.length - 1]?.id ?? null;
    const container = scrollContainerRef.current;

    if (pendingPrependScrollRef.current && container) {
      const delta = container.scrollHeight - pendingPrependScrollRef.current.scrollHeight;
      container.scrollTop = pendingPrependScrollRef.current.scrollTop + delta;
      pendingPrependScrollRef.current = null;
      prevLastMsgIdRef.current = lastId;
      return;
    }

    if (!hasHydratedScrollRef.current) {
      scrollEndRef.current?.scrollIntoView?.({ behavior: 'auto' });
      hasHydratedScrollRef.current = true;
      prevLastMsgIdRef.current = lastId;
      return;
    }

    if (lastId && lastId !== prevLastMsgIdRef.current) {
      scrollEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
      prevLastMsgIdRef.current = lastId;
    }
  }, [messages]);

  // Stable serialized media key signature prevents infinite fetch loops
  const mediaKeysSig = useMemo(() => {
    const uniqueKeys = new Set<string>();
    for (const msg of messages) {
      if (isMediaKind(msg.kind) && msg.media_key) {
        uniqueKeys.add(msg.media_key);
      }
    }
    return Array.from(uniqueKeys).sort().join('|');
  }, [messages]);

  // Resolve presigned download URLs for chat media in one batch request
  useEffect(() => {
    if (!mediaKeysSig) return;
    if (
      !isOnline ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      return;
    }

    const keysToFetch = mediaKeysSig
      .split('|')
      .filter(
        (key) =>
          key &&
          !attemptedMediaKeysRef.current.has(key) &&
          !localPreviewsRef.current[key]
      );
    if (keysToFetch.length === 0) return;

    const epochs: Record<string, number> = {};
    for (const key of keysToFetch) {
      attemptedMediaKeysRef.current.add(key);
      const requestEpoch = (mediaEpochRef.current[key] ?? 0) + 1;
      mediaEpochRef.current[key] = requestEpoch;
      epochs[key] = requestEpoch;
    }

    void fetchPresignedUrlsBatch(keysToFetch)
      .then((urls) => {
        if (!mountedRef.current) return;
        const resolved: Record<string, string> = {};
        const missing: Record<string, 'error'> = {};
        for (const key of keysToFetch) {
          if (mediaEpochRef.current[key] !== epochs[key]) continue;
          const safeUrl =
            typeof urls[key] === 'string' ? sanitizeExternalUrl(urls[key]) : null;
          if (safeUrl) {
            resolved[key] = safeUrl;
          } else {
            missing[key] = 'error';
          }
        }
        if (Object.keys(resolved).length > 0) {
          setSignedUrls((prev) => ({ ...prev, ...resolved }));
        }
        if (Object.keys(missing).length > 0) {
          setFailedMediaKeys((prev) => ({ ...prev, ...missing }));
        }
      })
      .catch(() => {
        if (!mountedRef.current) return;
        const reason =
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'offline'
            : 'error';
        const failures: Record<string, 'offline' | 'error'> = {};
        for (const key of keysToFetch) {
          if (mediaEpochRef.current[key] === epochs[key]) {
            failures[key] = reason;
          }
        }
        if (Object.keys(failures).length > 0) {
          setFailedMediaKeys((prev) => ({ ...prev, ...failures }));
        }
      });
  }, [mediaKeysSig, isOnline, mediaRetryVersion]);

  const retryMediaKey = useCallback((key: string) => {
    mediaEpochRef.current[key] = (mediaEpochRef.current[key] ?? 0) + 1;
    attemptedMediaKeysRef.current.delete(key);
    retriedKeysRef.current.delete(key);
    setFailedMediaKeys((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setMediaRetryVersion((prev) => prev + 1);
  }, []);

  // Mark incoming unread partner messages as read when visible & online
  const unreadPartnerIdsSig = useMemo(
    () =>
      messages
        .filter(
          (msg) =>
            msg.sender_id !== null &&
            msg.sender_id !== currentUserId &&
            !msg.read_at
        )
        .map((msg) => msg.id)
        .sort()
        .join('|'),
    [messages, currentUserId]
  );

  const markUnreadAsRead = useCallback(async () => {
    if (!unreadPartnerIdsSig) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (
      typeof document !== 'undefined' &&
      document.visibilityState !== 'visible'
    ) {
      return;
    }

    const idsToMark = unreadPartnerIdsSig
      .split('|')
      .filter((id) => id && !markingReadRef.current.has(id));
    if (idsToMark.length === 0) return;

    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;

    for (const id of idsToMark) {
      markingReadRef.current.add(id);
    }

    const nowIso = new Date().toISOString();
    try {
      const { error } = await supabase
        .from('chat_messages')
        .update({ read_at: nowIso })
        .in('id', idsToMark)
        .is('read_at', null)
        .select('id');

      if (error) {
        for (const id of idsToMark) {
          markingReadRef.current.delete(id);
        }
        return;
      }

      if (!mountedRef.current) return;
      const markedSet = new Set(idsToMark);
      const next = messagesRef.current.map((msg) =>
        markedSet.has(msg.id) && !msg.read_at
          ? { ...msg, read_at: nowIso, updated_at: nowIso }
          : msg
      );
      messagesRef.current = next;
      setMessages(next);
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void writeCache('chat_messages', next).catch(() => {});
      }
    } catch {
      for (const id of idsToMark) {
        markingReadRef.current.delete(id);
      }
    }
  }, [unreadPartnerIdsSig]);

  useEffect(() => {
    void markUnreadAsRead();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void markUnreadAsRead();
      }
    };
    const handleOnline = () => {
      void markUnreadAsRead();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [markUnreadAsRead]);

  const sendPushNotification = useCallback(
    async (category: 'chat' | 'nudge', bodyText: string, tag: string) => {
      try {
        await fetch('/api/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category,
            title:
              category === 'nudge'
                ? `${currentUserName || 'Your partner'} nudged you`
                : currentUserName || "Mab's Place",
            body: bodyText,
            url: '/chat',
            tag,
          }),
        });
      } catch {
        // Message already saved; push delivery is best-effort.
      }
    },
    [currentUserName]
  );

  const insertMessage = useCallback(
    async (input: {
      kind: ChatMessageKind;
      body?: string | null;
      media_key?: string | null;
      media_mime?: string | null;
      media_size?: number | null;
      gif_url?: string | null;
      gif_preview_url?: string | null;
      nudge_key?: string | null;
      location_data?: ChatLocationPayload | null;
      pushBody: string;
      previewBlob?: Blob;
    }): Promise<boolean> => {
      setComposerNotice(null);

      if (
        !isOnline ||
        (typeof navigator !== 'undefined' && navigator.onLine === false)
      ) {
        setComposerNotice(
          'Waiting for connection — messages can send once you are back online.'
        );
        return false;
      }

      const supabase = tryCreateBrowserSupabaseClient();
      if (!supabase) {
        setComposerNotice("Chat isn't connected right now. Please try again.");
        return false;
      }

      const recordId = createClientUuid();
      const rowPayload = {
        id: recordId,
        sender_id: currentUserId || null,
        kind: input.kind,
        body: input.body ?? null,
        media_key: input.media_key ?? null,
        media_mime: input.media_mime ?? null,
        media_size: input.media_size ?? null,
        gif_url: input.gif_url ?? null,
        gif_preview_url: input.gif_preview_url ?? null,
        nudge_key: input.nudge_key ?? null,
        ...(input.location_data !== undefined
          ? { location_data: input.location_data }
          : {}),
      };

      try {
        const { data, error } = await supabase
          .from('chat_messages')
          .insert(rowPayload)
          .select('*')
          .single();

        if (error || !data) {
          setComposerNotice("Couldn't send that message. Please try again.");
          return false;
        }

        const saved = data as ChatMessageRow;
        if (input.previewBlob && saved.media_key) {
          const objectUrl = URL.createObjectURL(input.previewBlob);
          objectUrlsRef.current.push(objectUrl);
          setLocalPreviews((prev) => ({
            ...prev,
            [saved.media_key!]: objectUrl,
          }));
        }

        mutatedRef.current = true;
        const next = sortChronologically(
          mergeByUpdatedAt(messagesRef.current, [saved])
        );
        messagesRef.current = next;
        setMessages(next);
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          void writeCache('chat_messages', next).catch(() => {});
        }

        const pushCategory = input.location_data
          ? 'chat'
          : input.kind === 'nudge'
            ? 'nudge'
            : 'chat';
        const pushTag = input.location_data
          ? 'chat-location'
          : input.kind === 'nudge'
            ? 'chat-nudge'
            : 'chat-message';
        void sendPushNotification(pushCategory, input.pushBody, pushTag);
        return true;
      } catch {
        setComposerNotice("Couldn't send that message. Please try again.");
        return false;
      }
    },
    [currentUserId, isOnline, sendPushNotification]
  );

  async function handleTextSubmit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed || sending) return;

    setSending(true);
    try {
      const ok = await insertMessage({
        kind: 'text',
        body: trimmed,
        pushBody: trimmed,
      });
      if (ok) {
        setDraftText('');
      }
    } finally {
      setSending(false);
    }
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleTextSubmit();
    }
  }

  async function handleSendNudge(nudge: MabelNudge) {
    setBusyNudgeKey(nudge.key);
    try {
      const ok = await insertMessage({
        kind: 'nudge',
        nudge_key: nudge.key,
        body: nudge.message,
        pushBody: nudge.message,
      });
      if (ok) {
        setActivePanel('none');
      }
    } finally {
      setBusyNudgeKey(null);
    }
  }

  async function handleSendLocationCheckin(payload: ChatLocationPayload) {
    const pushBody = formatLocationPushBody(payload);
    const ok = await insertMessage({
      kind: 'nudge',
      nudge_key: 'location_checkin',
      body: pushBody,
      location_data: payload,
      pushBody,
    });
    if (ok) {
      setActivePanel('none');
    }
  }

  async function handleSelectGif(gif: GiphyGifResult) {
    if (sendingGifRef.current) return;
    const safeUrl = sanitizeExternalUrl(gif.url);
    const safePreviewUrl = sanitizeExternalUrl(gif.previewUrl);
    if (!safeUrl || !safePreviewUrl) return;

    sendingGifRef.current = true;
    setSending(true);
    try {
      const ok = await insertMessage({
        kind: 'gif',
        body: gif.title,
        gif_url: safeUrl,
        gif_preview_url: safePreviewUrl,
        pushBody: 'Sent a GIF',
      });
      if (ok) {
        setActivePanel('none');
      }
    } finally {
      sendingGifRef.current = false;
      setSending(false);
    }
  }

  async function handleLoadEarlierMessages() {
    if (loadingEarlier || messages.length === 0) return;
    const supabase = tryCreateBrowserSupabaseClient();
    if (!supabase) return;
    const oldest = messages[0];
    if (!oldest?.created_at) return;

    setLoadingEarlier(true);
    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('*')
        .lt('created_at', oldest.created_at)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error || !Array.isArray(data)) return;
      const older = data as ChatMessageRow[];
      setHasMoreMessages(older.length >= 50);
      if (older.length > 0) {
        const newMediaKeys = older
          .filter((m) => isMediaKind(m.kind) && Boolean(m.media_key))
          .map((m) => m.media_key!)
          .filter((key) => !attemptedMediaKeysRef.current.has(key));
        if (newMediaKeys.length > 0) {
          for (const key of newMediaKeys) {
            attemptedMediaKeysRef.current.add(key);
          }
          void fetchPresignedUrlsBatch(newMediaKeys).then((urls) => {
            if (!mountedRef.current || Object.keys(urls).length === 0) return;
            setSignedUrls((prev) => ({ ...prev, ...urls }));
          });
        }
        const container = scrollContainerRef.current;
        if (container) {
          pendingPrependScrollRef.current = {
            scrollHeight: container.scrollHeight,
            scrollTop: container.scrollTop,
          };
        }
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const merged = [
            ...prev,
            ...older.filter((m) => !seen.has(m.id)),
          ];
          return sortChronologically(merged);
        });
      }
    } finally {
      setLoadingEarlier(false);
    }
  }

  async function handleMediaUploaded(payload: UploadedMediaPayload) {
    const pushBody =
      payload.kind === 'image'
        ? 'Sent a photo'
        : payload.kind === 'video'
          ? 'Sent a video'
          : `Sent a file: ${payload.fileName}`;

    await insertMessage({
      kind: payload.kind,
      body: payload.kind === 'file' ? payload.fileName : null,
      media_key: payload.mediaKey,
      media_mime: payload.mediaMime,
      media_size: payload.mediaSize,
      pushBody,
      previewBlob: payload.previewBlob,
    });
  }

  function resolveSenderName(senderId: string | null): string {
    if (!senderId) return 'Household';
    if (senderId === currentUserId) return currentUserName || 'You';
    if (effectivePartnerName && effectivePartnerName !== 'Partner') {
      return effectivePartnerName;
    }
    return profilesById[senderId] || 'Partner';
  }

  const latestOutgoingId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].sender_id === currentUserId) {
        return messages[i].id;
      }
    }
    return null;
  }, [messages, currentUserId]);

  function renderMediaContent(msg: ChatMessageRow, isOwn: boolean) {
    const mediaKey = msg.media_key;
    if (!mediaKey) {
      return <p className="text-xs italic opacity-80">Media unavailable</p>;
    }

    const resolvedSrc = localPreviews[mediaKey] ?? signedUrls[mediaKey];
    const failure = failedMediaKeys[mediaKey];
    const offlineFallback = !resolvedSrc && (!isOnline || failure === 'offline');

    if (!resolvedSrc) {
      return (
        <div className="flex min-h-24 min-w-44 flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border-subtle bg-canvas px-4 py-3 text-center text-xs text-ink-muted">
          {msg.kind === 'video' ? (
            <Film className="h-4 w-4" aria-hidden="true" />
          ) : msg.kind === 'image' ? (
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
          ) : (
            <FileText className="h-4 w-4" aria-hidden="true" />
          )}
          <span>
            {offlineFallback
              ? 'Waiting for connection'
              : failure === 'error'
                ? "Couldn't load attachment"
                : 'Loading attachment…'}
          </span>
          {failure && !offlineFallback && (
            <button
              type="button"
              onClick={() => retryMediaKey(mediaKey)}
              className="rounded-full border border-border-subtle bg-surface px-3 py-1 text-[11px] font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              Retry
            </button>
          )}
        </div>
      );
    }

    if (msg.kind === 'image') {
      const alt = msg.body || 'Shared photo';
      return (
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setLightboxImage({ src: resolvedSrc, alt })}
            className="overflow-hidden rounded-2xl border border-border-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            aria-label={`View photo: ${alt}`}
          >
            <img
              src={resolvedSrc}
              alt={alt}
              className="max-h-72 w-full rounded-2xl object-cover"
              onError={() => {
                if (retriedKeysRef.current.has(mediaKey)) {
                  setFailedMediaKeys((prev) => ({ ...prev, [mediaKey]: 'error' }));
                  return;
                }
                retriedKeysRef.current.add(mediaKey);
                attemptedMediaKeysRef.current.delete(mediaKey);
                setSignedUrls((prev) => {
                  const next = { ...prev };
                  delete next[mediaKey];
                  return next;
                });
                void fetchPresignedUrl(mediaKey, { forceRefresh: true }).then(
                  (fresh) => {
                    if (fresh) {
                      setSignedUrls((prev) => ({ ...prev, [mediaKey]: fresh }));
                    } else {
                      setFailedMediaKeys((prev) => ({
                        ...prev,
                        [mediaKey]: 'error',
                      }));
                    }
                  }
                );
              }}
            />
          </button>
          {msg.body && <p className="text-sm leading-snug">{msg.body}</p>}
        </div>
      );
    }

    if (msg.kind === 'video') {
      return (
        <div className="flex flex-col gap-1.5">
          <video
            src={resolvedSrc}
            controls
            playsInline
            preload="metadata"
            className="max-h-72 w-full rounded-2xl bg-black"
            onError={() => {
              if (retriedKeysRef.current.has(mediaKey)) {
                setFailedMediaKeys((prev) => ({ ...prev, [mediaKey]: 'error' }));
                return;
              }
              retriedKeysRef.current.add(mediaKey);
              attemptedMediaKeysRef.current.delete(mediaKey);
              setSignedUrls((prev) => {
                const next = { ...prev };
                delete next[mediaKey];
                return next;
              });
              void fetchPresignedUrl(mediaKey, { forceRefresh: true }).then(
                (fresh) => {
                  if (fresh) {
                    setSignedUrls((prev) => ({ ...prev, [mediaKey]: fresh }));
                  } else {
                    setFailedMediaKeys((prev) => ({
                      ...prev,
                      [mediaKey]: 'error',
                    }));
                  }
                }
              );
            }}
          />
          <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
            <span className="truncate">{msg.body || 'Video clip'}</span>
            {msg.media_size ? <span>{formatFileSize(msg.media_size)}</span> : null}
          </div>
        </div>
      );
    }

    const fileLabel = msg.body || 'Attachment';
    return (
      <a
        href={resolvedSrc}
        target="_blank"
        rel="noopener noreferrer"
        download={fileLabel}
        className={`flex min-w-52 items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
          isOwn
            ? 'border-white/25 bg-white/10 text-white hover:bg-white/20 dark:border-canvas/25 dark:bg-canvas/10 dark:text-canvas dark:hover:bg-canvas/20'
            : 'border-border-subtle bg-canvas text-ink hover:bg-surface-muted'
        }`}
      >
        <FileText className="h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{fileLabel}</p>
          {msg.media_size ? (
            <p className="text-[11px] opacity-80">
              {formatFileSize(msg.media_size)}
            </p>
          ) : null}
        </div>
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
      </a>
    );
  }

  function renderMessageBubble(msg: ChatMessageRow) {
    const isOwn = msg.sender_id === currentUserId;
    const senderLabel = resolveSenderName(msg.sender_id);
    const timeLabel = formatShortTimestamp(msg.created_at);
    const showReceipt = isOwn && msg.id === latestOutgoingId;
    const senderPersonKey = msg.sender_id
      ? householdProfiles.userIdToPersonKey[msg.sender_id] ?? null
      : null;
    const senderProfile = senderPersonKey
      ? householdProfiles.profiles[senderPersonKey]
      : null;
    const bubbleAvatar =
      !isOwn && senderPersonKey ? (
        <ProfileAvatar
          personKey={senderPersonKey}
          displayName={senderLabel}
          profile={senderProfile}
          size="xs"
          href={`/profile/${senderPersonKey}`}
        />
      ) : null;

    if (msg.kind === 'location' || Boolean(msg.location_data)) {
      const loc = normalizeLocationPayload(msg.location_data);
      const clock = formatEtaClock(loc?.etaAt ?? null);
      const maps =
        loc && loc.lat !== null && loc.lon !== null
          ? buildMapLinks(loc.lat, loc.lon, loc.label)
          : { appleMapsUrl: null, googleMapsUrl: null };
      return (
        <div
          className={`flex max-w-[85%] flex-col ${isOwn ? 'items-end self-end' : 'items-start self-start'}`}
        >
          <div className="vine-box-sm flex flex-col gap-2 rounded-3xl bg-surface px-4 py-3 text-ink shadow-xs">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-sage-ink">
                <MapPin className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wide text-sage-ink">
                  {loc?.mode === 'heading_home'
                    ? 'On the way'
                    : 'Location Check-in'}
                </p>
                <p className="text-sm font-bold leading-snug text-ink">
                  {loc?.label ?? msg.body ?? 'Location update'}
                </p>
              </div>
            </div>
            {loc?.etaMinutes && (
              <span className="inline-flex w-fit items-center rounded-full bg-blush-soft px-2.5 py-0.5 text-xs font-bold text-ink">
                ETA ~{loc.etaMinutes} min{clock ? ` · arrives ~${clock}` : ''}
              </span>
            )}
            {loc?.address && (
              <p className="text-xs text-ink-muted">{loc.address}</p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {maps.appleMapsUrl && (
                <a
                  href={maps.appleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                >
                  <MapPin className="h-3 w-3" aria-hidden="true" />
                  Apple Maps
                </a>
              )}
              {maps.googleMapsUrl && (
                <a
                  href={maps.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                >
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  Google Maps
                </a>
              )}
              <a
                href="findmy://"
                className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
              >
                Find My
              </a>
            </div>
          </div>
          <div className="mt-1 flex items-center gap-1 px-1 text-[11px] text-ink-muted">
            {bubbleAvatar}
            {!isOwn && <span>{senderLabel} ·</span>}
            <span>{timeLabel}</span>
            {showReceipt && (
              <span className="inline-flex items-center gap-0.5 font-medium">
                {msg.read_at ? (
                  <>
                    <CheckCheck className="h-3.5 w-3.5 text-sage-ink" aria-hidden="true" />
                    <span>Read</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sent</span>
                  </>
                )}
              </span>
            )}
          </div>
        </div>
      );
    }

    if (msg.kind === 'nudge') {
      const nudgeMeta = getMabelNudgeByKey(msg.nudge_key);
      return (
        <div
          className={`flex max-w-[82%] flex-col ${isOwn ? 'items-end self-end' : 'items-start self-start'}`}
        >
          <div
            className={`flex flex-col items-center gap-2 rounded-3xl border px-5 py-3.5 text-center shadow-xs ${
              isOwn
                ? 'border-blush/50 bg-blush-soft text-ink'
                : 'border-sage/35 bg-sage-soft text-ink'
            }`}
          >
            <MabelIllustration
              mood={nudgeMeta?.mood ?? 'nudge-love'}
              size={88}
            />
            <p className="text-sm font-bold leading-snug text-ink">
              {msg.body || nudgeMeta?.message || 'Thinking of you'}
            </p>
            <span className="text-[11px] font-medium text-ink/80">
              Mabel Nudge
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1 px-1 text-[11px] text-ink-muted">
            {bubbleAvatar}
            {!isOwn && <span>{senderLabel} ·</span>}
            <span>{timeLabel}</span>
            {showReceipt && (
              <span className="inline-flex items-center gap-0.5 font-medium">
                {msg.read_at ? (
                  <>
                    <CheckCheck className="h-3.5 w-3.5 text-sage-ink" aria-hidden="true" />
                    <span>Read</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sent</span>
                  </>
                )}
              </span>
            )}
          </div>
        </div>
      );
    }

    if (msg.kind === 'gif') {
      const safeGifUrl =
        sanitizeExternalUrl(msg.gif_url) ??
        sanitizeExternalUrl(msg.gif_preview_url);
      return (
        <div
          className={`flex max-w-[80%] flex-col ${isOwn ? 'items-end self-end' : 'items-start self-start'}`}
        >
          <div className="relative overflow-hidden rounded-3xl border border-border-subtle bg-surface shadow-xs">
            {safeGifUrl ? (
              <img
                src={safeGifUrl}
                alt={msg.body || 'Animated GIF'}
                className="max-h-64 w-full max-w-xs object-cover"
              />
            ) : (
              <div className="px-4 py-6 text-xs text-ink-muted">
                GIF unavailable
              </div>
            )}
            <span className="absolute bottom-2 left-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white">
              GIF
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1 px-1 text-[11px] text-ink-muted">
            {bubbleAvatar}
            {!isOwn && <span>{senderLabel} ·</span>}
            <span>{timeLabel}</span>
            {showReceipt && (
              <span className="inline-flex items-center gap-0.5 font-medium">
                {msg.read_at ? (
                  <>
                    <CheckCheck className="h-3.5 w-3.5 text-sage-ink" aria-hidden="true" />
                    <span>Read</span>
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sent</span>
                  </>
                )}
              </span>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        className={`flex max-w-[82%] flex-col ${isOwn ? 'items-end self-end' : 'items-start self-start'}`}
      >
        <div
          className={`rounded-3xl shadow-xs ${
            msg.kind === 'image' || msg.kind === 'video'
              ? 'border border-border-subtle bg-surface p-2 text-ink'
              : isOwn
                ? 'rounded-br-md bg-sage-ink px-4 py-2.5 text-white dark:bg-sage dark:text-canvas'
                : 'rounded-bl-md border border-border-subtle bg-surface px-4 py-2.5 text-ink'
          }`}
        >
          {msg.kind === 'text' ? (
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
              {msg.body}
            </p>
          ) : (
            renderMediaContent(msg, isOwn)
          )}
        </div>
        <div className="mt-1 flex items-center gap-1 px-1 text-[11px] text-ink-muted">
          {bubbleAvatar}
          {!isOwn && <span>{senderLabel} ·</span>}
          <span>{timeLabel}</span>
          {showReceipt && (
            <span className="inline-flex items-center gap-0.5 font-medium">
              {msg.read_at ? (
                <>
                  <CheckCheck className="h-3.5 w-3.5 text-sage-ink" aria-hidden="true" />
                  <span>Read</span>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sent</span>
                </>
              )}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="vine-box mx-auto flex min-h-[60dvh] h-[calc(100dvh-11rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-w-3xl flex-col overflow-hidden rounded-3xl bg-canvas shadow-xs md:h-[calc(100dvh-7.5rem)]">
      {/* Thread header */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <ProfileAvatar
            personKey={partnerPersonKey}
            displayName={effectivePartnerName}
            profile={partnerProfile}
            size="sm"
            href={`/profile/${partnerPersonKey}`}
            label={`View ${effectivePartnerName}'s profile`}
            className="h-9 w-9"
          />
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold tracking-tight text-ink sm:text-lg">
              {effectivePartnerName}
            </h1>
            <p className="truncate text-xs text-ink-muted">
              {!isOnline
                ? 'Offline — showing cached messages'
                : partnerProfile?.statusText || 'Private household chat'}
            </p>
          </div>
        </div>
        {!isOnline && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-blush/50 bg-blush-soft px-2.5 py-1 text-xs font-semibold text-ink">
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            Offline
          </span>
        )}
      </header>

      {/* Scrollable message list */}
      <div
        ref={scrollContainerRef}
        role="log"
        aria-live="polite"
        aria-label="Chat messages"
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4 sm:px-5"
      >
        {messages.length === 0 ? (
          <div className="m-auto flex max-w-xs flex-col items-center gap-2 text-center">
            <MabelIllustration
              mood={isOnline ? 'peeking' : 'offline'}
              size={104}
              label={isOnline ? 'Mabel peeking' : 'Mabel offline'}
            />
            <p className="text-sm font-bold text-ink">
              {isOnline
                ? 'Just the two of you here'
                : 'Waiting for connection'}
            </p>
            <p className="text-xs text-ink-muted">
              {isOnline
                ? 'Send a note, photo, video clip, GIF, or a one-tap Mabel nudge.'
                : 'Cached messages will appear here when saved on this device.'}
            </p>
          </div>
        ) : (
          <>
            {hasMoreMessages && (
              <div className="mb-2 flex justify-center">
                <button
                  type="button"
                  disabled={loadingEarlier}
                  onClick={() => void handleLoadEarlierMessages()}
                  className="rounded-full border border-border-subtle bg-surface px-4 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60"
                >
                  {loadingEarlier ? 'Loading…' : 'Load earlier messages'}
                </button>
              </div>
            )}
            {messages.map((msg) => (
              <div key={msg.id} className="flex flex-col">
                {renderMessageBubble(msg)}
              </div>
            ))}
          </>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Composer area */}
      <div className="shrink-0 space-y-2 border-t border-border-subtle bg-surface px-3 py-3 sm:px-4">
        {activePanel === 'nudges' && (
          <NudgeTray
            onSendNudge={handleSendNudge}
            onClose={() => setActivePanel('none')}
            isOffline={!isOnline}
            busyKey={busyNudgeKey}
          />
        )}

        {activePanel === 'giphy' && (
          <GiphyPicker
            onSelect={(gif) => void handleSelectGif(gif)}
            onClose={() => setActivePanel('none')}
            isOffline={!isOnline}
          />
        )}

        {activePanel === 'location' && (
          <LocationCheckinTray
            onSend={handleSendLocationCheckin}
            onClose={() => setActivePanel('none')}
            isOffline={!isOnline}
          />
        )}

        {composerNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-2xl border border-blush/50 bg-blush-soft px-3 py-2 text-xs font-medium text-ink"
          >
            <span className="flex items-center gap-1.5">
              {!isOnline && (
                <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{composerNotice}</span>
            </span>
            <button
              type="button"
              onClick={() => setComposerNotice(null)}
              aria-label="Dismiss notice"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <form
          onSubmit={(event) => void handleTextSubmit(event)}
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
        >
          <div className="flex items-center gap-1.5 sm:shrink-0">
            <MediaUploader
              onUploaded={handleMediaUploaded}
              disabled={sending}
              isOffline={!isOnline}
            />

            <button
              type="button"
              onClick={() =>
                setActivePanel((prev) => (prev === 'giphy' ? 'none' : 'giphy'))
              }
              aria-label="Open GIF picker"
              aria-expanded={activePanel === 'giphy'}
              className={`inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-full border px-3 text-xs font-bold tracking-wide transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                activePanel === 'giphy'
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'border-border-subtle bg-surface-muted text-ink hover:bg-sage-soft hover:text-sage-ink'
              }`}
            >
              GIF
            </button>

            <button
              type="button"
              onClick={() =>
                setActivePanel((prev) => (prev === 'nudges' ? 'none' : 'nudges'))
              }
              aria-label="Mabel nudges"
              aria-expanded={activePanel === 'nudges'}
              className={`inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-1 rounded-full border px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                activePanel === 'nudges'
                  ? 'border-blush bg-blush-soft text-ink'
                  : 'border-border-subtle bg-surface-muted text-ink hover:bg-blush-soft'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Nudges</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setActivePanel((prev) => (prev === 'location' ? 'none' : 'location'))
              }
              aria-label="Location check-in"
              aria-expanded={activePanel === 'location'}
              className={`inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-1 rounded-full border px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                activePanel === 'location'
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'border-border-subtle bg-surface-muted text-ink hover:bg-sage-soft hover:text-sage-ink'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">ETA</span>
            </button>
          </div>

          <div className="flex min-w-0 flex-1 items-end gap-2">
            <textarea
              rows={1}
              value={draftText}
              onChange={(event) => setDraftText(event.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder="Write a message…"
              aria-label="Message input"
              className="max-h-28 min-h-10 min-w-0 flex-1 resize-none rounded-2xl border border-border-control bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/75 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
            />

            <button
              type="submit"
              disabled={!draftText.trim() || sending}
              aria-label="Send message"
              className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-full bg-sage-ink text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:bg-sage dark:text-canvas"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>

      {/* Photo lightbox */}
      {lightboxImage && (
        <div
          ref={lightboxRef}
          role="dialog"
          aria-modal="true"
          aria-label="Photo viewer"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setLightboxImage(null);
            }
          }}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="Close photo viewer"
            className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={lightboxImage.src}
            alt={lightboxImage.alt}
            className="max-h-[88dvh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
