import { describe, expect, test } from 'vitest';
import {
  formatTemp,
  isNearbyLocation,
  mapWmoToWeatherCondition,
  mergeAndDedupeCities,
  normalizeNominatimCity,
  parseWeatherCityQuery,
  sortWeatherLocations,
  toCelsius,
} from '@/lib/tools/weather';
import type { WeatherLocationRow } from '@/lib/types/domain';

describe('weather helpers', () => {
  test('maps WMO weather codes to storybook art kinds for day and night', () => {
    expect(mapWmoToWeatherCondition(0, true).kind).toBe('sunny');
    expect(mapWmoToWeatherCondition(0, false).kind).toBe('clear-night');
    expect(mapWmoToWeatherCondition(2, true).kind).toBe('partly-cloudy');
    expect(mapWmoToWeatherCondition(2, false).kind).toBe('cloudy-night');
    expect(mapWmoToWeatherCondition(3, true).kind).toBe('cloudy');
    expect(mapWmoToWeatherCondition(45, true).kind).toBe('fog');
    expect(mapWmoToWeatherCondition(61, true).kind).toBe('rain');
    expect(mapWmoToWeatherCondition(73, true).kind).toBe('snow');
    expect(mapWmoToWeatherCondition(95, true).kind).toBe('storm');
  });

  test('converts and formats Fahrenheit and Celsius accurately', () => {
    expect(toCelsius(32)).toBeCloseTo(0, 4);
    expect(toCelsius(212)).toBeCloseTo(100, 4);
    expect(formatTemp(68.4, 'F')).toBe('68°');
    expect(formatTemp(68, 'C')).toBe('20°');
  });

  test('parseWeatherCityQuery handles city+state, trailing abbreviations, ZIP codes, and plain names', () => {
    expect(parseWeatherCityQuery('Asheville, NC')).toEqual({
      raw: 'Asheville, NC',
      cityPart: 'Asheville',
      regionHint: 'NC',
      regionHintFull: 'North Carolina',
      isUsZip: false,
    });
    expect(parseWeatherCityQuery('Austin TX')).toEqual({
      raw: 'Austin TX',
      cityPart: 'Austin',
      regionHint: 'TX',
      regionHintFull: 'Texas',
      isUsZip: false,
    });
    expect(parseWeatherCityQuery('78701')).toEqual({
      raw: '78701',
      cityPart: '78701',
      regionHint: 'US',
      regionHintFull: 'United States',
      isUsZip: true,
    });
    expect(parseWeatherCityQuery('Portland')).toEqual({
      raw: 'Portland',
      cityPart: 'Portland',
      regionHint: null,
      regionHintFull: null,
      isUsZip: false,
    });
  });

  test('normalizeNominatimCity extracts small town/village names and state cleanly', () => {
    expect(
      normalizeNominatimCity({
        display_name: 'Black Mountain, Buncombe County, North Carolina, US',
        lat: '35.6179',
        lon: '-82.3212',
        address: {
          town: 'Black Mountain',
          county: 'Buncombe County',
          state: 'North Carolina',
          country: 'United States',
        },
      })
    ).toEqual({
      name: 'Black Mountain',
      admin1: 'North Carolina',
      country: 'United States',
      latitude: 35.6179,
      longitude: -82.3212,
      timezone: 'auto',
    });
    expect(normalizeNominatimCity({ lat: 'invalid', lon: '0' })).toBeNull();
  });

  test('mergeAndDedupeCities and isNearbyLocation remove near-duplicate matches', () => {
    const ashevilleA = {
      name: 'Asheville',
      admin1: 'North Carolina',
      country: 'United States',
      latitude: 35.5951,
      longitude: -82.5515,
      timezone: 'auto',
    };
    const ashevilleDup = {
      ...ashevilleA,
      latitude: 35.60,
      longitude: -82.55,
    };
    const portland = {
      name: 'Portland',
      admin1: 'Oregon',
      country: 'United States',
      latitude: 45.5152,
      longitude: -122.6784,
      timezone: 'auto',
    };

    expect(isNearbyLocation(ashevilleA, ashevilleDup)).toBe(true);
    expect(isNearbyLocation(ashevilleA, portland)).toBe(false);
    expect(mergeAndDedupeCities([ashevilleA], [ashevilleDup, portland])).toEqual([
      ashevilleA,
      portland,
    ]);
  });

  test('sortWeatherLocations puts starred cities first, then sort_order, then created_at', () => {
    const base: Omit<WeatherLocationRow, 'id' | 'name' | 'sort_order' | 'is_starred' | 'created_at'> = {
      admin1: null,
      country: null,
      latitude: 0,
      longitude: 0,
      timezone: 'auto',
      created_by: null,
      updated_at: '2026-12-19T00:00:00Z',
    };
    const sorted = sortWeatherLocations([
      { ...base, id: 'a', name: 'A', sort_order: 1, is_starred: false, created_at: '2026-12-01T00:00:00Z' },
      { ...base, id: 'b', name: 'B', sort_order: 5, is_starred: true, created_at: '2026-12-02T00:00:00Z' },
      { ...base, id: 'c', name: 'C', sort_order: 2, is_starred: true, created_at: '2026-12-03T00:00:00Z' },
    ]);
    expect(sorted.map((loc) => loc.id)).toEqual(['c', 'b', 'a']);
  });
});
