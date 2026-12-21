import {
  normalizePlaceMetadata,
  type PlaceMetadata,
} from '@/lib/lists/schemas';
import type { ListItemRow } from '@/lib/types/domain';

export interface Coords {
  lat: number;
  lon: number;
}

export interface PlaceMapPin {
  item: ListItemRow;
  meta: PlaceMetadata;
  lat: number;
  lon: number;
}

export type ClusteredMapItem =
  | {
      kind: 'cluster';
      id: string;
      lat: number;
      lon: number;
      pins: PlaceMapPin[];
    }
  | {
      kind: 'pin';
      pin: PlaceMapPin;
    };

export interface MapViewport {
  lat: number;
  lon: number;
  zoom: number;
}

export interface NearbyPlaceMatch {
  item: ListItemRow;
  meta: PlaceMetadata;
  distanceMiles: number;
}

const EARTH_RADIUS_MILES = 3958.8;
const MAX_MERCATOR_LAT = 85.0511;
const TILE_SIZE = 256;

function clampLat(lat: number): number {
  return Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceMiles(a: Coords, b: Coords): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_MILES * c;
}

export function formatDistanceMiles(miles: number): string {
  if (!Number.isFinite(miles) || miles < 0) return '';
  if (miles < 0.1) return '<0.1 mi';
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles)} mi`;
}

export function latLonToWorldPx(
  lat: number,
  lon: number,
  zoom: number
): { x: number; y: number } {
  const safeLat = clampLat(lat);
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * scale;
  const latRad = toRadians(safeLat);
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
    scale;
  return { x, y };
}

export function worldPxToLatLon(
  x: number,
  y: number,
  zoom: number
): Coords {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const rawLon = (x / scale) * 360 - 180;
  const lon = ((rawLon + 540) % 360) - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat: clampLat(lat), lon };
}

export function computeFitViewport(
  points: readonly Coords[],
  width = 360,
  height = 360
): MapViewport {
  const valid = points.filter(
    (p) =>
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lon) &&
      p.lat >= -90 &&
      p.lat <= 90 &&
      p.lon >= -180 &&
      p.lon <= 180
  );

  if (valid.length === 0) {
    return { lat: 39.8283, lon: -98.5795, zoom: 4 };
  }
  if (valid.length === 1) {
    return { lat: valid[0].lat, lon: valid[0].lon, zoom: 13 };
  }

  let minLat = valid[0].lat;
  let maxLat = valid[0].lat;
  let minLon = valid[0].lon;
  let maxLon = valid[0].lon;
  for (const pt of valid) {
    if (pt.lat < minLat) minLat = pt.lat;
    if (pt.lat > maxLat) maxLat = pt.lat;
    if (pt.lon < minLon) minLon = pt.lon;
    if (pt.lon > maxLon) maxLon = pt.lon;
  }

  const centerLat = (minLat + maxLat) / 2;
  const centerLon = (minLon + maxLon) / 2;
  const padWidth = Math.max(120, width - 80);
  const padHeight = Math.max(120, height - 100);

  for (let z = 16; z >= 2; z -= 1) {
    const nw = latLonToWorldPx(maxLat, minLon, z);
    const se = latLonToWorldPx(minLat, maxLon, z);
    const dx = Math.abs(se.x - nw.x);
    const dy = Math.abs(se.y - nw.y);
    if (dx <= padWidth && dy <= padHeight) {
      return { lat: centerLat, lon: centerLon, zoom: z };
    }
  }

  return { lat: centerLat, lon: centerLon, zoom: 2 };
}

export function extractPlacePins(items: readonly ListItemRow[]): PlaceMapPin[] {
  const pins: PlaceMapPin[] = [];
  for (const item of items) {
    const meta = normalizePlaceMetadata(item.metadata);
    if (meta.lat === null || meta.lon === null) continue;
    pins.push({ item, meta, lat: meta.lat, lon: meta.lon });
  }
  return pins;
}

export function clusterMapPins(
  pins: readonly PlaceMapPin[],
  zoom: number,
  thresholdPx = 36
): ClusteredMapItem[] {
  const groups: Array<{
    cx: number;
    cy: number;
    pins: PlaceMapPin[];
  }> = [];

  for (const pin of pins) {
    const pt = latLonToWorldPx(pin.lat, pin.lon, zoom);
    const existing = groups.find(
      (g) => Math.hypot(g.cx - pt.x, g.cy - pt.y) <= thresholdPx
    );
    if (existing) {
      const n = existing.pins.length;
      existing.cx = (existing.cx * n + pt.x) / (n + 1);
      existing.cy = (existing.cy * n + pt.y) / (n + 1);
      existing.pins.push(pin);
    } else {
      groups.push({ cx: pt.x, cy: pt.y, pins: [pin] });
    }
  }

  return groups.map((g, idx) => {
    if (g.pins.length === 1) {
      return { kind: 'pin', pin: g.pins[0] };
    }
    const avgLat = g.pins.reduce((sum, p) => sum + p.lat, 0) / g.pins.length;
    const avgLon = g.pins.reduce((sum, p) => sum + p.lon, 0) / g.pins.length;
    return {
      kind: 'cluster',
      id: `cluster-${idx}-${g.pins.map((p) => p.item.id).join('-').slice(0, 24)}`,
      lat: avgLat,
      lon: avgLon,
      pins: g.pins,
    };
  });
}

export function getPlaceCategoryColor(
  category: string | null,
  isChecked: boolean
): { bg: string; text: string; ring: string; label: string } {
  if (isChecked) {
    return {
      bg: 'bg-amber-100 dark:bg-amber-900/60',
      text: 'text-amber-800 dark:text-amber-200',
      ring: 'border-amber-400',
      label: 'Visited',
    };
  }
  const lower = (category ?? '').toLowerCase();
  if (
    /cafe|coffee|bakery|restaurant|bar|pub|bistro|food|diner|pizza|brunch|tea|ice cream|dessert/.test(
      lower
    )
  ) {
    return {
      bg: 'bg-blush-soft',
      text: 'text-ink',
      ring: 'border-blush',
      label: 'Food & Drink',
    };
  }
  if (/park|trail|garden|nature|beach|lake|forest|hike|outdoor|camp/.test(lower)) {
    return {
      bg: 'bg-sage-soft',
      text: 'text-sage-ink',
      ring: 'border-sage',
      label: 'Outdoors',
    };
  }
  if (/museum|book|shop|art|theater|theatre|gallery|library|cinema|store/.test(lower)) {
    return {
      bg: 'bg-indigo-100 dark:bg-indigo-900/60',
      text: 'text-indigo-800 dark:text-indigo-200',
      ring: 'border-indigo-400',
      label: 'Culture & Shops',
    };
  }
  return {
    bg: 'bg-sage-ink dark:bg-sage',
    text: 'text-white dark:text-canvas',
    ring: 'border-white dark:border-canvas',
    label: 'Place',
  };
}

export function findNearbyPlaces(
  items: readonly ListItemRow[],
  userCoords: Coords,
  radiusMiles = 1.5
): NearbyPlaceMatch[] {
  const matches: NearbyPlaceMatch[] = [];
  for (const item of items) {
    if (item.is_checked) continue;
    const meta = normalizePlaceMetadata(item.metadata);
    if (meta.lat === null || meta.lon === null) continue;
    const distanceMiles = haversineDistanceMiles(userCoords, {
      lat: meta.lat,
      lon: meta.lon,
    });
    if (distanceMiles <= radiusMiles) {
      matches.push({ item, meta, distanceMiles });
    }
  }
  return matches.sort((a, b) => a.distanceMiles - b.distanceMiles);
}
