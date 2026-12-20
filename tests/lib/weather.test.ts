import { describe, expect, test } from 'vitest';
import {
  formatTemp,
  mapWmoToWeatherCondition,
  toCelsius,
} from '@/lib/tools/weather';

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
});
