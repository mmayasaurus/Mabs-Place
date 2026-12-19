'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Search, WifiOff, X } from 'lucide-react';
import type { GiphyGifResult } from '@/lib/chat/giphy';
import { sanitizeExternalUrl } from '@/lib/lists/schemas';

export interface GiphyPickerProps {
  onSelect: (gif: GiphyGifResult) => void;
  onClose: () => void;
  isOffline?: boolean;
}

const DEBOUNCE_MS = 300;

export function GiphyPicker({
  onSelect,
  onClose,
  isOffline = false,
}: GiphyPickerProps) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState<GiphyGifResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [localOffline, setLocalOffline] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const offline = isOffline || localOffline;

  useEffect(() => {
    setLocalOffline(
      typeof navigator !== 'undefined' && navigator.onLine === false
    );

    const handleOnline = () => {
      setLocalOffline(false);
      setRetryCount((prev) => prev + 1);
    };
    const handleOffline = () => {
      setLocalOffline(true);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    if (
      offline ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setLocalOffline(true);
      }
      setLoading(false);
      setErrorMessage(null);
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function loadGifs() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const params = new URLSearchParams({ limit: '18' });
        if (debouncedQuery) {
          params.set('q', debouncedQuery);
        }
        const res = await fetch(`/api/giphy/search?${params.toString()}`, {
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => null)) as {
          results?: GiphyGifResult[];
          error?: string;
          code?: string;
          offline?: boolean;
        } | null;

        if (!active) return;

        if (!res.ok) {
          if (data?.code === 'NOT_CONFIGURED') {
            setErrorMessage(
              "GIPHY isn't configured yet. Add GIPHY_API_KEY in hosting settings to search GIFs."
            );
          } else if (data?.offline) {
            setErrorMessage(
              'Waiting for connection — GIF search will retry once online.'
            );
          } else {
            setErrorMessage(data?.error ?? "Couldn't load GIFs right now.");
          }
          setResults([]);
          return;
        }

        const safeResults = (Array.isArray(data?.results) ? data.results : []).filter(
          (gif) =>
            Boolean(sanitizeExternalUrl(gif.previewUrl)) &&
            Boolean(sanitizeExternalUrl(gif.url))
        );
        setResults(safeResults);
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setLocalOffline(true);
        } else {
          setErrorMessage("Couldn't reach GIPHY right now.");
        }
        setResults([]);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadGifs();

    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedQuery, offline, retryCount]);

  function handleSelectGif(gif: GiphyGifResult) {
    const safeUrl = sanitizeExternalUrl(gif.url);
    const safePreviewUrl = sanitizeExternalUrl(gif.previewUrl);
    if (!safeUrl || !safePreviewUrl) return;
    onSelect({ ...gif, url: safeUrl, previewUrl: safePreviewUrl });
  }

  return (
    <div
      role="region"
      aria-label="GIF picker"
      className="rounded-3xl border border-border-subtle bg-surface p-3 shadow-sm"
    >
      <div className="mb-2.5 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search GIPHY…"
            aria-label="Search GIFs"
            className="h-10 w-full rounded-full border border-border-subtle bg-canvas pr-3 pl-9 text-sm text-ink placeholder:text-ink-muted/75 focus-visible:border-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage/40"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close GIF picker"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink transition hover:bg-sage-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {offline ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-blush/50 bg-blush-soft px-3.5 py-4 text-xs font-medium text-ink"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Waiting for connection — GIF search needs internet.</span>
        </div>
      ) : loading ? (
        <div className="flex h-36 items-center justify-center gap-2 text-xs font-medium text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{debouncedQuery ? 'Searching GIFs…' : 'Loading trending GIFs…'}</span>
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-canvas px-4 py-5 text-center text-xs text-ink-muted"
        >
          <p>{errorMessage}</p>
          <button
            type="button"
            onClick={() => setRetryCount((prev) => prev + 1)}
            className="rounded-full border border-border-subtle bg-surface px-3 py-1 text-xs font-semibold text-ink transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
          >
            Retry
          </button>
        </div>
      ) : results.length === 0 ? (
        <p className="py-8 text-center text-xs text-ink-muted">
          No GIFs found for that search.
        </p>
      ) : (
        <div className="grid max-h-60 grid-cols-3 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-4">
          {results.map((gif) => (
            <button
              key={gif.id}
              type="button"
              onClick={() => handleSelectGif(gif)}
              aria-label={`Send GIF: ${gif.title}`}
              className="group relative aspect-square overflow-hidden rounded-xl border border-border-subtle bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              <img
                src={gif.previewUrl}
                alt={gif.title}
                loading="lazy"
                className="h-full w-full object-cover transition-transform group-hover:scale-105"
              />
            </button>
          ))}
        </div>
      )}

      <p className="mt-2 text-right text-[10px] font-medium tracking-wide text-ink-muted">
        Powered by GIPHY
      </p>
    </div>
  );
}
