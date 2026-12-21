'use client';

import { useState } from 'react';
import { MapPin, Navigation, Send, X } from '@/components/icons';
import {
  CHECKIN_PRESETS,
  HEADING_HOME_ETA_OPTIONS,
} from '@/lib/chat/location-checkin';
import type { ChatLocationPayload } from '@/lib/types/domain';

export interface LocationCheckinTrayProps {
  onSend: (payload: ChatLocationPayload) => Promise<void> | void;
  onClose: () => void;
  isOffline?: boolean;
}

export function LocationCheckinTray({
  onSend,
  onClose,
  isOffline = false,
}: LocationCheckinTrayProps) {
  const [selectedPresetKey, setSelectedPresetKey] = useState('heading_home');
  const [etaMinutes, setEtaMinutes] = useState<number | null>(15);
  const [customNote, setCustomNote] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const selectedPreset =
    CHECKIN_PRESETS.find((p) => p.key === selectedPresetKey) ?? CHECKIN_PRESETS[0];

  function handleAttachLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoNotice('Location services are unavailable on this device.');
      return;
    }
    setLocating(true);
    setGeoNotice(null);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        setCoords({ lat, lon });
        try {
          const res = await fetch(
            `/api/tools/weather?reverse=1&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`
          );
          const data = (await res.json().catch(() => null)) as {
            city?: { name?: string; admin1?: string | null };
          } | null;
          if (res.ok && data?.city?.name) {
            const area = [data.city.name, data.city.admin1]
              .filter(Boolean)
              .join(', ');
            setAddress(area);
          }
        } catch {
          // Coordinates still attach cleanly even without reverse-geocoding.
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setGeoNotice("Couldn't read GPS — you can still send an ETA check-in.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleSubmit() {
    if (isOffline || sending) return;
    setSending(true);
    try {
      const etaAt =
        etaMinutes !== null
          ? new Date(Date.now() + etaMinutes * 60_000).toISOString()
          : null;
      const label = customNote.trim() || selectedPreset.label;
      await onSend({
        mode: selectedPreset.mode,
        label,
        etaMinutes,
        etaAt,
        lat: coords?.lat ?? null,
        lon: coords?.lon ?? null,
        address,
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-canvas p-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-sage-ink" aria-hidden="true" />
          <p className="text-xs font-bold text-ink">
            Location &amp; ETA Check-in
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close location check-in tray"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface-muted text-ink"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Quick Presets */}
      <div className="flex flex-wrap gap-1.5">
        {CHECKIN_PRESETS.map((preset) => {
          const active = selectedPresetKey === preset.key;
          return (
            <button
              key={preset.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setSelectedPresetKey(preset.key);
                if (preset.mode === 'checkin') setEtaMinutes(null);
                else if (etaMinutes === null) setEtaMinutes(15);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                active
                  ? 'border-sage bg-sage-soft text-sage-ink'
                  : 'border-border-subtle bg-surface text-ink-muted hover:text-ink'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* ETA Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-semibold text-ink-muted">
          ETA:
        </span>
        <button
          type="button"
          aria-pressed={etaMinutes === null}
          onClick={() => setEtaMinutes(null)}
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
            etaMinutes === null
              ? 'border-sage bg-sage-soft text-sage-ink'
              : 'border-border-subtle bg-surface text-ink-muted'
          }`}
        >
          None
        </button>
        {HEADING_HOME_ETA_OPTIONS.map((mins) => (
          <button
            key={mins}
            type="button"
            aria-pressed={etaMinutes === mins}
            onClick={() => setEtaMinutes(mins)}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              etaMinutes === mins
                ? 'border-sage bg-sage-soft text-sage-ink'
                : 'border-border-subtle bg-surface text-ink-muted'
            }`}
          >
            {mins}m
          </button>
        ))}
      </div>

      <input
        type="text"
        value={customNote}
        onChange={(e) => setCustomNote(e.target.value)}
        placeholder="Optional note (e.g. Grabbing bagels on the way)"
        aria-label="Check-in note"
        className="rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70"
      />

      {geoNotice && (
        <p role="status" className="text-[11px] text-ink-muted">
          {geoNotice}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={locating}
            onClick={handleAttachLocation}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
              coords
                ? 'border-sage bg-sage-soft text-sage-ink'
                : 'border-border-subtle bg-surface text-ink hover:bg-surface-muted'
            }`}
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            {locating
              ? 'Locating…'
              : coords
                ? address
                  ? `Pinned: ${address}`
                  : 'GPS pin attached'
                : 'Attach my GPS pin'}
          </button>
          <a
            href="findmy://"
            className="inline-flex h-9 items-center gap-1 rounded-full border border-border-subtle bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
          >
            Find My
          </a>
        </div>

        <button
          type="button"
          disabled={isOffline || sending}
          onClick={() => void handleSubmit()}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sage-ink px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 dark:bg-sage dark:text-canvas"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          {sending ? 'Sending…' : 'Send Check-in'}
        </button>
      </div>
    </div>
  );
}
