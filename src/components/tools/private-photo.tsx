'use client';

import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon } from '@/components/icons';
import {
  fetchPresignedUrl,
  getCachedPresignedUrl,
} from '@/lib/storage/client-upload';

export interface PrivatePhotoProps {
  storageKey: string;
  alt: string;
  className?: string;
  initialUrl?: string | null;
}

export function PrivatePhoto({
  storageKey,
  alt,
  className = 'h-full w-full object-cover',
  initialUrl = null,
}: PrivatePhotoProps) {
  const resolveSyncUrl = () => initialUrl ?? getCachedPresignedUrl(storageKey);

  const [url, setUrl] = useState<string | null>(resolveSyncUrl);
  const [failed, setFailed] = useState(false);
  const [isVisible, setIsVisible] = useState<boolean>(
    () =>
      Boolean(initialUrl || getCachedPresignedUrl(storageKey)) ||
      typeof IntersectionObserver === 'undefined'
  );
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const retriedRef = useRef(false);

  useEffect(() => {
    const sync = initialUrl ?? getCachedPresignedUrl(storageKey);
    retriedRef.current = false;
    setFailed(false);
    if (sync) {
      setUrl(sync);
      setIsVisible(true);
    } else {
      setUrl(null);
      if (typeof IntersectionObserver === 'undefined') {
        setIsVisible(true);
      }
    }
  }, [storageKey, initialUrl]);

  useEffect(() => {
    if (isVisible || typeof IntersectionObserver === 'undefined') return;
    const node = wrapperRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible) return;
    const sync = initialUrl ?? getCachedPresignedUrl(storageKey);
    if (sync) {
      setUrl(sync);
      return;
    }

    let active = true;
    fetchPresignedUrl(storageKey).then((nextUrl) => {
      if (!active) return;
      if (nextUrl) {
        setUrl(nextUrl);
      } else {
        setFailed(true);
      }
    });
    return () => {
      active = false;
    };
  }, [storageKey, initialUrl, isVisible]);

  function handleImgError() {
    if (!retriedRef.current) {
      retriedRef.current = true;
      void fetchPresignedUrl(storageKey, { forceRefresh: true }).then(
        (freshUrl) => {
          if (freshUrl) {
            setUrl(freshUrl);
          } else {
            setFailed(true);
          }
        }
      );
      return;
    }
    setFailed(true);
  }

  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-surface-muted text-ink-muted">
        <ImageIcon className="h-6 w-6 opacity-60" aria-hidden="true" />
      </div>
    );
  }

  if (!url) {
    return (
      <div
        ref={wrapperRef}
        aria-label="Loading photo"
        className="h-full w-full animate-pulse bg-surface-muted"
      />
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      className={className}
      onError={handleImgError}
    />
  );
}
