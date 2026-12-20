'use client';

import { useEffect, useState } from 'react';
import { Image as ImageIcon } from '@/components/icons';
import { fetchPresignedUrl } from '@/lib/storage/client-upload';

export interface PrivatePhotoProps {
  storageKey: string;
  alt: string;
  className?: string;
}

export function PrivatePhoto({
  storageKey,
  alt,
  className = 'h-full w-full object-cover',
}: PrivatePhotoProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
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
  }, [storageKey]);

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
      onError={() => setFailed(true)}
    />
  );
}
