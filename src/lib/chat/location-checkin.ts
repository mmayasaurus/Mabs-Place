import type { ChatLocationPayload } from '@/lib/types/domain';

export const HEADING_HOME_ETA_OPTIONS = [5, 10, 15, 20, 30, 45] as const;

export interface CheckinPreset {
  key: string;
  mode: 'heading_home' | 'checkin';
  label: string;
}

export const CHECKIN_PRESETS: readonly CheckinPreset[] = [
  { key: 'heading_home', mode: 'heading_home', label: 'Heading home' },
  { key: 'on_my_way', mode: 'heading_home', label: 'On my way' },
  { key: 'at_store', mode: 'checkin', label: 'At the grocery store' },
  { key: 'just_arrived', mode: 'checkin', label: 'Just arrived!' },
  { key: 'here_now', mode: 'checkin', label: 'Here right now' },
] as const;

function asFiniteCoord(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value >= min && value <= max ? value : null;
}

export function normalizeLocationPayload(
  raw: unknown
): ChatLocationPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const mode = obj.mode === 'heading_home' ? 'heading_home' : 'checkin';
  const label =
    typeof obj.label === 'string' && obj.label.trim().length > 0
      ? obj.label.trim()
      : mode === 'heading_home'
        ? 'Heading home'
        : 'Location check-in';
  const rawEta =
    typeof obj.etaMinutes === 'number' &&
    Number.isFinite(obj.etaMinutes) &&
    obj.etaMinutes > 0
      ? Math.round(obj.etaMinutes)
      : null;
  const etaAt =
    typeof obj.etaAt === 'string' && !Number.isNaN(Date.parse(obj.etaAt))
      ? obj.etaAt
      : null;
  const lat = asFiniteCoord(obj.lat, -90, 90);
  const lon = asFiniteCoord(obj.lon, -180, 180);
  const address =
    typeof obj.address === 'string' && obj.address.trim().length > 0
      ? obj.address.trim()
      : null;

  return {
    mode,
    label,
    etaMinutes: rawEta,
    etaAt,
    lat: lat !== null && lon !== null ? lat : null,
    lon: lat !== null && lon !== null ? lon : null,
    address,
  };
}

export function formatEtaClock(etaAt: string | null): string | null {
  if (!etaAt) return null;
  const dt = new Date(etaAt);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function formatLocationPushBody(payload: ChatLocationPayload): string {
  const parts = [payload.label];
  if (payload.etaMinutes) {
    const clock = formatEtaClock(payload.etaAt);
    parts.push(
      clock
        ? `ETA ~${payload.etaMinutes} min (${clock})`
        : `ETA ~${payload.etaMinutes} min`
    );
  }
  if (payload.address) {
    parts.push(payload.address);
  }
  return parts.join(' · ');
}
