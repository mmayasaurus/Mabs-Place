import 'fake-indexeddb/auto';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ChatThread } from '@/components/chat/chat-thread';
import { GiphyPicker } from '@/components/chat/giphy-picker';
import { MediaUploader } from '@/components/chat/media-uploader';
import { MABEL_NUDGES } from '@/components/chat/nudge-tray';
import { closeMabsDb } from '@/lib/offline/db';
import { readCache, writeCache } from '@/lib/offline/sync-engine';
import type { ChatMessageRow } from '@/lib/types/domain';

const mockRemoveChannel = vi.fn();
const mockTryCreateBrowserSupabaseClient = vi.fn();
const mockInsert = vi.fn();
const mockUpdate = vi.fn();

type RealtimePayload = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new?: Record<string, unknown>;
  old?: Record<string, unknown>;
};

let capturedRealtimeHandler: ((payload: RealtimePayload) => void) | null = null;

vi.mock('@/lib/home/client-utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/home/client-utils')>();
  return {
    ...actual,
    tryCreateBrowserSupabaseClient: () => mockTryCreateBrowserSupabaseClient(),
  };
});

function setNavigatorOnline(online: boolean | undefined) {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: online,
  });
}

function makeMessage(overrides: Partial<ChatMessageRow> = {}): ChatMessageRow {
  return {
    id: 'msg-1',
    sender_id: 'user-sheridan',
    kind: 'text',
    body: 'Hey! On my way home.',
    media_key: null,
    media_mime: null,
    media_size: null,
    gif_url: null,
    gif_preview_url: null,
    nudge_key: null,
    read_at: '2026-12-19T18:00:00.000Z',
    created_at: '2026-12-19T17:55:00.000Z',
    updated_at: '2026-12-19T18:00:00.000Z',
    ...overrides,
  };
}

class MockXMLHttpRequest {
  static instances: MockXMLHttpRequest[] = [];
  method = '';
  url = '';
  headers: Record<string, string> = {};
  status = 200;
  aborted = false;
  upload = {
    onprogress: null as ((event: ProgressEvent) => void) | null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;

  constructor() {
    MockXMLHttpRequest.instances.push(this);
  }

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }

  send(_body: unknown) {
    if (this.upload.onprogress) {
      this.upload.onprogress({
        lengthComputable: true,
        loaded: 50,
        total: 100,
      } as ProgressEvent);
    }
    queueMicrotask(() => {
      if (!this.aborted && this.onload) {
        this.onload();
      }
    });
  }

  abort() {
    this.aborted = true;
    this.onabort?.();
  }
}

beforeEach(async () => {
  vi.clearAllMocks();
  MockXMLHttpRequest.instances = [];
  capturedRealtimeHandler = null;
  setNavigatorOnline(true);

  mockInsert.mockImplementation((row: Record<string, unknown>) => ({
    select: () => ({
      single: async () => ({
        data: {
          ...row,
          read_at: null,
          created_at: '2026-12-19T18:05:00.000Z',
          updated_at: '2026-12-19T18:05:00.000Z',
        },
        error: null,
      }),
    }),
  }));

  mockUpdate.mockImplementation(() => ({
    in: () => ({
      is: () => ({
        select: async () => ({ data: [], error: null }),
      }),
    }),
  }));

  mockTryCreateBrowserSupabaseClient.mockReturnValue({
    from: () => ({
      insert: mockInsert,
      update: mockUpdate,
    }),
    channel: () => ({
      on(
        _event: string,
        _filter: Record<string, unknown>,
        callback: (payload: RealtimePayload) => void
      ) {
        capturedRealtimeHandler = callback;
        return this;
      },
      subscribe() {
        return this;
      },
    }),
    removeChannel: mockRemoveChannel,
  });

  vi.stubGlobal('XMLHttpRequest', MockXMLHttpRequest);
  await closeMabsDb();
  const deleteReq = indexedDB.deleteDatabase('mabs-place-offline');
  await new Promise<void>((resolve) => {
    deleteReq.onsuccess = () => resolve();
    deleteReq.onerror = () => resolve();
    deleteReq.onblocked = () => resolve();
  });
});

afterEach(() => {
  cleanup();
  setNavigatorOnline(true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Chat composer & thread', () => {
  test('rejects video file over 50 MB immediately with friendly error message before calling presign API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const onUploaded = vi.fn();

    render(<MediaUploader onUploaded={onUploaded} />);

    const fileInput = screen.getByLabelText(/attach photo, video, or file/i);
    const oversizedVideo = new File(['x'], 'mabel-zoomies.mp4', {
      type: 'video/mp4',
    });
    Object.defineProperty(oversizedVideo, 'size', {
      value: 50 * 1024 * 1024 + 1,
    });

    fireEvent.change(fileInput, { target: { files: [oversizedVideo] } });

    expect(
      await screen.findByText(/50 MB or smaller/i)
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(onUploaded).not.toHaveBeenCalled();
  });

  test('uploads valid video directly to R2 with exact signed Content-Type header on XHR PUT', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          url: 'https://account.r2.cloudflarestorage.com/bucket/household/video/clip.mp4?sig=abc',
          key: 'household/video/clip.mp4',
          expiresAt: '2026-12-19T18:10:00.000Z',
          method: 'PUT',
          headers: {
            'Content-Type': 'video/mp4',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const onUploaded = vi.fn();

    render(<MediaUploader onUploaded={onUploaded} />);

    const fileInput = screen.getByLabelText(/attach photo, video, or file/i);
    const videoFile = new File(['video-bytes'], 'mabel.mp4', {
      type: 'video/mp4',
    });
    Object.defineProperty(videoFile, 'size', {
      value: 5 * 1024 * 1024,
    });

    fireEvent.change(fileInput, { target: { files: [videoFile] } });

    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'video',
          mediaKey: 'household/video/clip.mp4',
          mediaMime: 'video/mp4',
          mediaSize: 5 * 1024 * 1024,
          fileName: 'mabel.mp4',
        })
      );
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/storage/presign',
      expect.objectContaining({ method: 'POST' })
    );
    expect(MockXMLHttpRequest.instances).toHaveLength(1);
    expect(MockXMLHttpRequest.instances[0].method).toBe('PUT');
    expect(MockXMLHttpRequest.instances[0].headers['Content-Type']).toBe(
      'video/mp4'
    );
  });

  test('shows Waiting for connection notice when GIPHY search or media upload is attempted while offline', async () => {
    setNavigatorOnline(false);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <ChatThread
        initialMessages={[]}
        currentUserId="user-maya"
        currentUserName="Maya"
        partnerId="user-sheridan"
        partnerName="Sheridan"
        profilesById={{
          'user-maya': 'Maya',
          'user-sheridan': 'Sheridan',
        }}
        serverLoaded={false}
      />
    );

    // Attempt GIPHY search while offline
    fireEvent.click(screen.getByRole('button', { name: /open gif picker/i }));
    expect(
      await screen.findByText(/waiting for connection — gif search needs internet/i)
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Attempt media upload while offline
    const fileInput = screen.getByLabelText(/attach photo, video, or file/i);
    const photo = new File(['img'], 'mabel.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [photo] } });

    expect(
      await screen.findByText(/waiting for connection — media uploads need internet/i)
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('clicking a Mabel Nudge posts an illustrated nudge message and triggers push notification', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ sent: 1, pruned: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(
      <ChatThread
        initialMessages={[]}
        currentUserId="user-maya"
        currentUserName="Maya"
        partnerId="user-sheridan"
        partnerName="Sheridan"
        profilesById={{
          'user-maya': 'Maya',
          'user-sheridan': 'Sheridan',
        }}
        serverLoaded
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /mabel nudges/i }));

    const lapNudge = MABEL_NUDGES.find((n) => n.key === 'lap');
    expect(lapNudge).toBeDefined();

    fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(lapNudge!.label, 'i') })
    );

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          sender_id: 'user-maya',
          kind: 'nudge',
          nudge_key: 'lap',
          body: 'Mabel is on my lap, send water',
        })
      );
    });

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/push/send',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        })
      );
    });

    const pushCall = fetchSpy.mock.calls.find(([url]) => url === '/api/push/send');
    expect(pushCall).toBeDefined();
    const pushBody = JSON.parse(String(pushCall?.[1]?.body ?? '{}'));
    expect(pushBody).toMatchObject({
      category: 'nudge',
      body: 'Mabel is on my lap, send water',
      url: '/chat',
    });

    expect(
      await screen.findByText('Mabel is on my lap, send water')
    ).toBeInTheDocument();
  });

  test('does not wipe cached chat messages when mounting offline with empty initialMessages', async () => {
    const cached = [makeMessage({ id: 'cached-1', body: 'Saved offline note' })];
    await writeCache('chat_messages', cached);
    setNavigatorOnline(false);

    render(
      <ChatThread
        initialMessages={[]}
        currentUserId="user-maya"
        currentUserName="Maya"
        partnerId="user-sheridan"
        partnerName="Sheridan"
        profilesById={{
          'user-maya': 'Maya',
          'user-sheridan': 'Sheridan',
        }}
        serverLoaded
      />
    );

    expect(await screen.findByText('Saved offline note')).toBeInTheDocument();
    const stillCached = await readCache<ChatMessageRow>('chat_messages');
    expect(stillCached).toHaveLength(1);
    expect(stillCached[0].id).toBe('cached-1');
  });

  test('subscribes to Supabase Realtime, renders incoming message, and removes channel on unmount', async () => {
    const { unmount } = render(
      <ChatThread
        initialMessages={[makeMessage({ id: 'msg-1', body: 'First hello' })]}
        currentUserId="user-maya"
        currentUserName="Maya"
        partnerId="user-sheridan"
        partnerName="Sheridan"
        profilesById={{
          'user-maya': 'Maya',
          'user-sheridan': 'Sheridan',
        }}
        serverLoaded
      />
    );

    expect(capturedRealtimeHandler).not.toBeNull();
    act(() => {
      capturedRealtimeHandler?.({
        eventType: 'INSERT',
        new: makeMessage({
          id: 'msg-2',
          body: 'Live meow!',
          created_at: '2026-12-19T18:10:00.000Z',
          updated_at: '2026-12-19T18:10:00.000Z',
        }) as unknown as Record<string, unknown>,
      });
    });

    expect(await screen.findByText('Live meow!')).toBeInTheDocument();

    unmount();
    expect(mockRemoveChannel).toHaveBeenCalledTimes(1);
  });

  test('shows fallback and Retry button without infinite loop when presigned media download fails', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('Server error', { status: 500 }));

    render(
      <ChatThread
        initialMessages={[
          makeMessage({
            id: 'msg-img',
            kind: 'image',
            body: 'Mabel nap',
            media_key: 'household/image/mabel-nap.webp',
            media_mime: 'image/webp',
            media_size: 42000,
          }),
        ]}
        currentUserId="user-maya"
        currentUserName="Maya"
        partnerId="user-sheridan"
        partnerName="Sheridan"
        profilesById={{
          'user-maya': 'Maya',
          'user-sheridan': 'Sheridan',
        }}
        serverLoaded
      />
    );

    expect(
      await screen.findByRole('button', { name: /retry/i })
    ).toBeInTheDocument();

    await waitFor(() => {
      const presignCalls = fetchSpy.mock.calls.filter(([url]) => {
        const s = String(url);
        return s === '/api/storage/presign' || s.startsWith('/api/storage/presign?key=');
      });
      expect(presignCalls).toHaveLength(1);
    });
  });

  test('still resolves attachment A when mediaKeysSig changes while presigned download A is in flight', async () => {
    let resolveMediaA: ((res: Response) => void) | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const bodyStr = typeof init?.body === 'string' ? init.body : '';
      if (url.includes('photo-a.webp') || bodyStr.includes('photo-a.webp')) {
        return new Promise<Response>((resolve) => {
          resolveMediaA = resolve;
        });
      }
      if (url.includes('photo-b.webp') || bodyStr.includes('photo-b.webp')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              urls: {
                'household/image/photo-b.webp': 'https://r2.example.com/photo-b.webp',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    render(
      <ChatThread
        initialMessages={[
          makeMessage({
            id: 'msg-a',
            kind: 'image',
            body: 'Mabel photo A',
            media_key: 'household/image/photo-a.webp',
            media_mime: 'image/webp',
            media_size: 12000,
          }),
        ]}
        currentUserId="user-maya"
        currentUserName="Maya"
        partnerId="user-sheridan"
        partnerName="Sheridan"
        profilesById={{
          'user-maya': 'Maya',
          'user-sheridan': 'Sheridan',
        }}
        serverLoaded
      />
    );

    await waitFor(() => {
      expect(resolveMediaA).not.toBeNull();
    });

    // New media message arrives while photo A's presign GET is still pending.
    act(() => {
      capturedRealtimeHandler?.({
        eventType: 'INSERT',
        new: makeMessage({
          id: 'msg-b',
          kind: 'image',
          body: 'Mabel photo B',
          media_key: 'household/image/photo-b.webp',
          media_mime: 'image/webp',
          media_size: 14000,
          created_at: '2026-12-19T18:10:00.000Z',
          updated_at: '2026-12-19T18:10:00.000Z',
        }) as unknown as Record<string, unknown>,
      });
    });

    expect(
      await screen.findByAltText('Mabel photo B')
    ).toBeInTheDocument();

    // Resolve photo A AFTER mediaKeysSig changed.
    await act(async () => {
      resolveMediaA!(
        new Response(
          JSON.stringify({
            urls: {
              'household/image/photo-a.webp': 'https://r2.example.com/photo-a.webp',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    });

    expect(
      await screen.findByAltText('Mabel photo A')
    ).toBeInTheDocument();
  });

  test('cancelling MediaUploader while presign fetch is in flight aborts and skips XHR PUT and onUploaded', async () => {
    let capturedSignal: AbortSignal | undefined;
    let resolvePresign: ((res: Response) => void) | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((resolve) => {
        resolvePresign = resolve;
      });
    });
    const onUploaded = vi.fn();

    render(<MediaUploader onUploaded={onUploaded} />);

    const fileInput = screen.getByLabelText(/attach photo, video, or file/i);
    const videoFile = new File(['video-bytes'], 'mabel.mp4', {
      type: 'video/mp4',
    });
    Object.defineProperty(videoFile, 'size', {
      value: 2 * 1024 * 1024,
    });

    fireEvent.change(fileInput, { target: { files: [videoFile] } });

    const cancelButton = await screen.findByRole('button', {
      name: /cancel upload/i,
    });
    await waitFor(() => {
      expect(resolvePresign).not.toBeNull();
    });

    fireEvent.click(cancelButton);
    expect(capturedSignal?.aborted).toBe(true);

    // Even if the fetch promise resolves anyway after cancel, uploader must bail out.
    await act(async () => {
      resolvePresign!(
        new Response(
          JSON.stringify({
            url: 'https://account.r2.cloudflarestorage.com/bucket/household/video/clip.mp4',
            key: 'household/video/clip.mp4',
            headers: { 'Content-Type': 'video/mp4' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      await Promise.resolve();
    });

    expect(MockXMLHttpRequest.instances).toHaveLength(0);
    expect(onUploaded).not.toHaveBeenCalled();
  });

  test('renders online during SSR when navigator.onLine is undefined', () => {
    setNavigatorOnline(undefined);

    const threadHtml = renderToString(
      <ChatThread
        initialMessages={[]}
        currentUserId="user-maya"
        currentUserName="Maya"
        partnerId="user-sheridan"
        partnerName="Sheridan"
        profilesById={{
          'user-maya': 'Maya',
          'user-sheridan': 'Sheridan',
        }}
        serverLoaded
      />
    );
    expect(threadHtml).toContain('Private household chat');
    expect(threadHtml).not.toContain('Offline — showing cached messages');
    expect(threadHtml).not.toContain('Waiting for connection');

    const pickerHtml = renderToString(
      <GiphyPicker onSelect={() => {}} onClose={() => {}} />
    );
    expect(pickerHtml).not.toContain('Waiting for connection');
  });
});
