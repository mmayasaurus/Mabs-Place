'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  ExternalLink,
  MapPin,
  Navigation,
  Plus,
  X,
} from '@/components/icons';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import {
  clusterMapPins,
  computeFitViewport,
  extractPlacePins,
  formatDistanceMiles,
  getPlaceCategoryColor,
  haversineDistanceMiles,
  latLonToWorldPx,
  worldPxToLatLon,
  type Coords,
  type MapViewport,
  type PlaceMapPin,
} from '@/lib/lists/places-map';
import type { ListItemRow } from '@/lib/types/domain';

const TILE_SIZE = 256;

export interface PlacesMapViewProps {
  items: ListItemRow[];
  userCoords?: Coords | null;
  onSelectItem: (itemId: string) => void;
  onRequestLocation?: () => void;
}

export function PlacesMapView({
  items,
  userCoords = null,
  onSelectItem,
  onRequestLocation,
}: PlacesMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 380, height: 380 });
  const pins = useMemo(() => extractPlacePins(items), [items]);
  const [viewport, setViewport] = useState<MapViewport>(() =>
    computeFitViewport(
      pins.map((p) => ({ lat: p.lat, lon: p.lon })),
      380,
      380
    )
  );
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    startWorldX: number;
    startWorldY: number;
    pointerId: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pinsSignature = useMemo(
    () => pins.map((p) => `${p.item.id}:${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join('|'),
    [pins]
  );

  useEffect(() => {
    if (pins.length === 0) return;
    setViewport(
      computeFitViewport(
        pins.map((p) => ({ lat: p.lat, lon: p.lon })),
        size.width,
        size.height
      )
    );
    // Re-fit only when the set of saved pin locations changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinsSignature]);

  const userCenteredRef = useRef(false);
  useEffect(() => {
    if (!userCoords) {
      userCenteredRef.current = false;
      return;
    }
    if (!userCenteredRef.current) {
      userCenteredRef.current = true;
      setViewport((prev) => ({
        lat: userCoords.lat,
        lon: userCoords.lon,
        zoom: Math.max(prev.zoom, 13),
      }));
    }
  }, [userCoords]);

  const selectedPin: PlaceMapPin | null = useMemo(
    () => pins.find((p) => p.item.id === selectedPinId) ?? null,
    [pins, selectedPinId]
  );

  const centerWorld = useMemo(
    () => latLonToWorldPx(viewport.lat, viewport.lon, viewport.zoom),
    [viewport]
  );

  const tiles = useMemo(() => {
    const maxTile = Math.pow(2, viewport.zoom);
    const minTileX = Math.floor((centerWorld.x - size.width / 2) / TILE_SIZE);
    const maxTileX = Math.floor((centerWorld.x + size.width / 2) / TILE_SIZE);
    const minTileY = Math.max(
      0,
      Math.floor((centerWorld.y - size.height / 2) / TILE_SIZE)
    );
    const maxTileY = Math.min(
      maxTile - 1,
      Math.floor((centerWorld.y + size.height / 2) / TILE_SIZE)
    );

    const out: Array<{ key: string; url: string; left: number; top: number }> = [];
    for (let tx = minTileX; tx <= maxTileX; tx += 1) {
      const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
      for (let ty = minTileY; ty <= maxTileY; ty += 1) {
        const left = Math.round(tx * TILE_SIZE - centerWorld.x + size.width / 2);
        const top = Math.round(ty * TILE_SIZE - centerWorld.y + size.height / 2);
        out.push({
          key: `${viewport.zoom}-${tx}-${ty}`,
          url: `https://tile.openstreetmap.org/${viewport.zoom}/${wrappedX}/${ty}.png`,
          left,
          top,
        });
      }
    }
    return out;
  }, [centerWorld, size, viewport.zoom]);

  const clustered = useMemo(
    () => clusterMapPins(pins, viewport.zoom, 36),
    [pins, viewport.zoom]
  );

  function toScreenPos(lat: number, lon: number): { left: number; top: number } {
    const pt = latLonToWorldPx(lat, lon, viewport.zoom);
    return {
      left: pt.x - centerWorld.x + size.width / 2,
      top: pt.y - centerWorld.y + size.height / 2,
    };
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button, a')) return;
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startWorldX: centerWorld.x,
      startWorldY: centerWorld.y,
      pointerId: event.pointerId,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const next = worldPxToLatLon(
      drag.startWorldX - dx,
      drag.startWorldY - dy,
      viewport.zoom
    );
    setViewport((prev) => ({ ...prev, lat: next.lat, lon: next.lon }));
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  }

  function zoomBy(delta: number) {
    setViewport((prev) => ({
      ...prev,
      zoom: Math.max(2, Math.min(18, prev.zoom + delta)),
    }));
  }

  function fitAllPins() {
    setViewport(
      computeFitViewport(
        pins.map((p) => ({ lat: p.lat, lon: p.lon })),
        size.width,
        size.height
      )
    );
  }

  if (pins.length === 0) {
    return (
      <div className="vine-box flex flex-col items-center rounded-3xl bg-surface px-5 py-9 text-center">
        <MabelIllustration
          mood="peeking"
          size={104}
          label="Mabel waiting for mapped places"
        />
        <p className="mt-2 text-sm font-bold text-ink">
          No map pins yet
        </p>
        <p className="mt-1 max-w-xs text-xs text-ink-muted">
          Search a cafe, park, or address in Quick Add above — or tap an older
          item and click &ldquo;Find on Maps&rdquo; to drop it onto your map.
        </p>
      </div>
    );
  }

  return (
    <div className="vine-box relative overflow-hidden rounded-3xl bg-surface shadow-xs">
      <div
        ref={containerRef}
        role="region"
        aria-label="Places to Go interactive map"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-[420px] w-full cursor-grab touch-none select-none overflow-hidden bg-surface-muted active:cursor-grabbing sm:h-[480px]"
      >
        {/* OSM Tiles */}
        {tiles.map((tile) => (
          <img
            key={tile.key}
            src={tile.url}
            alt=""
            draggable={false}
            className="pointer-events-none absolute h-64 w-64 max-w-none select-none opacity-95 dark:brightness-75 dark:contrast-110"
            style={{ left: tile.left, top: tile.top }}
          />
        ))}

        {/* User Location Dot */}
        {userCoords && (() => {
          const pos = toScreenPos(userCoords.lat, userCoords.lon);
          return (
            <span
              aria-label="Your current location"
              className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2"
              style={{ left: pos.left, top: pos.top }}
            >
              <span className="absolute inset-0 h-5 w-5 animate-ping rounded-full bg-sky-400/50" />
              <span className="relative block h-4 w-4 rounded-full border-2 border-white bg-sky-500 shadow-md" />
            </span>
          );
        })()}

        {/* Pins & Clusters */}
        {clustered.map((entry) => {
          const entryLat = entry.kind === 'cluster' ? entry.lat : entry.pin.lat;
          const entryLon = entry.kind === 'cluster' ? entry.lon : entry.pin.lon;
          const pos = toScreenPos(entryLat, entryLon);
          if (
            pos.left < -48 ||
            pos.left > size.width + 48 ||
            pos.top < -48 ||
            pos.top > size.height + 48
          ) {
            return null;
          }

          if (entry.kind === 'cluster') {
            return (
              <button
                key={entry.id}
                type="button"
                aria-label={`Cluster of ${entry.pins.length} places — zoom in`}
                onClick={() =>
                  setViewport((prev) => ({
                    lat: entry.lat,
                    lon: entry.lon,
                    zoom: Math.min(18, prev.zoom + 2),
                  }))
                }
                className="absolute z-20 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-sage-ink text-xs font-bold text-white shadow-md transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage dark:border-canvas dark:bg-sage dark:text-canvas"
                style={{ left: pos.left, top: pos.top }}
              >
                {entry.pins.length}
              </button>
            );
          }

          const { pin } = entry;
          const color = getPlaceCategoryColor(pin.meta.category, pin.item.is_checked);
          const active = selectedPinId === pin.item.id;
          return (
            <button
              key={pin.item.id}
              type="button"
              aria-label={`Map pin for ${pin.item.title}`}
              aria-pressed={active}
              onClick={() => setSelectedPinId(pin.item.id)}
              className={`absolute z-20 flex h-9 w-9 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full border-2 shadow-md transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${color.bg} ${color.text} ${color.ring} ${
                active ? 'z-30 scale-125 ring-2 ring-sage' : ''
              }`}
              style={{ left: pos.left, top: pos.top }}
            >
              <MapPin className="h-4 w-4" aria-hidden="true" />
            </button>
          );
        })}

        {/* Map Controls */}
        <div className="absolute top-3 right-3 z-30 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => zoomBy(1)}
            aria-label="Zoom in map"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface/95 text-ink shadow-sm hover:bg-surface"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => zoomBy(-1)}
            aria-label="Zoom out map"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface/95 text-base font-bold text-ink shadow-sm hover:bg-surface"
          >
            −
          </button>
          <button
            type="button"
            onClick={fitAllPins}
            aria-label="Fit all pins"
            title="Fit all pins"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-surface/95 text-[10px] font-bold text-ink shadow-sm hover:bg-surface"
          >
            All
          </button>
          {onRequestLocation && (
            <button
              type="button"
              onClick={() => {
                if (userCoords) {
                  setViewport((prev) => ({
                    lat: userCoords.lat,
                    lon: userCoords.lon,
                    zoom: Math.max(prev.zoom, 13),
                  }));
                }
                onRequestLocation();
              }}
              aria-label="Center on my location"
              title="Use my location"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full border shadow-sm ${
                userCoords
                  ? 'border-sky-400 bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-100'
                  : 'border-border-subtle bg-surface/95 text-ink hover:bg-surface'
              }`}
            >
              <Navigation className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Pin count badge */}
        <div className="pointer-events-none absolute top-3 left-3 z-30 rounded-full border border-border-subtle bg-surface/95 px-3 py-1 text-[11px] font-semibold text-ink shadow-xs">
          {pins.length} mapped spot{pins.length === 1 ? '' : 's'}
        </div>

        {/* Attribution */}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="absolute right-2 bottom-2 z-20 rounded-md bg-surface/85 px-1.5 py-0.5 text-[10px] text-ink-muted hover:underline"
        >
          © OpenStreetMap contributors
        </a>

        {/* Floating Pin Preview Card */}
        {selectedPin && (
          <div
            role="dialog"
            aria-label={`${selectedPin.item.title} preview`}
            className="absolute right-3 bottom-7 left-3 z-40 rounded-2xl border border-border-subtle bg-surface/95 p-3.5 shadow-lg sm:max-w-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate text-sm font-bold text-ink">
                    {selectedPin.item.title}
                  </p>
                  {selectedPin.meta.category && (
                    <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                      {selectedPin.meta.category}
                    </span>
                  )}
                  {userCoords && (
                    <span className="rounded-full bg-sage-soft px-2 py-0.5 text-[10px] font-bold text-sage-ink">
                      {formatDistanceMiles(
                        haversineDistanceMiles(userCoords, {
                          lat: selectedPin.lat,
                          lon: selectedPin.lon,
                        })
                      )}
                    </span>
                  )}
                </div>
                {(selectedPin.meta.neighborhood || selectedPin.meta.address) && (
                  <p className="mt-0.5 truncate text-xs text-ink-muted">
                    {[selectedPin.meta.neighborhood, selectedPin.meta.address]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedPinId(null)}
                aria-label="Close pin preview"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink hover:bg-sage-soft"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onSelectItem(selectedPin.item.id)}
                className="inline-flex items-center rounded-full bg-sage-ink px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 dark:bg-sage dark:text-canvas"
              >
                Details
              </button>
              {selectedPin.meta.appleMapsUrl && (
                <a
                  href={selectedPin.meta.appleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Apple Maps
                </a>
              )}
              {selectedPin.meta.googleMapsUrl && (
                <a
                  href={selectedPin.meta.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Google Maps
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
