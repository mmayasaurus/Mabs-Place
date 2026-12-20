export type WeatherArtKind =
  | 'sunny'
  | 'partly-cloudy'
  | 'cloudy'
  | 'rain'
  | 'storm'
  | 'snow'
  | 'fog'
  | 'clear-night'
  | 'cloudy-night';

export interface GeocodedCity {
  name: string;
  admin1: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface HourlyForecastPoint {
  time: string;
  tempF: number;
  precipChance: number;
  weatherCode: number;
  isDay: boolean;
}

export interface DailyForecastPoint {
  date: string;
  weatherCode: number;
  tempMaxF: number;
  tempMinF: number;
  precipChance: number;
}

export interface WeatherForecast {
  current: {
    tempF: number;
    feelsLikeF: number;
    weatherCode: number;
    isDay: boolean;
    windMph: number;
    humidity: number;
    uvIndex: number;
  };
  hourly: HourlyForecastPoint[];
  daily: DailyForecastPoint[];
}

export interface WeatherConditionMeta {
  kind: WeatherArtKind;
  label: string;
  cardTintClass: string;
}

export function mapWmoToWeatherCondition(
  code: number,
  isDay: boolean
): WeatherConditionMeta {
  if (code === 0) {
    return isDay
      ? {
          kind: 'sunny',
          label: 'Sunny & clear',
          cardTintClass:
            'from-[#FFF5DC] via-[#FAF7F2] to-[#FCE5EA]/50 dark:from-[#3B3328] dark:via-[#26222C] dark:to-[#322938]',
        }
      : {
          kind: 'clear-night',
          label: 'Clear night',
          cardTintClass:
            'from-[#E5E2F5] via-[#FAF7F2] to-[#CBDCD7]/40 dark:from-[#26233A] dark:via-[#26222C] dark:to-[#1F2430]',
        };
  }
  if (code === 1 || code === 2) {
    return isDay
      ? {
          kind: 'partly-cloudy',
          label: 'Partly cloudy',
          cardTintClass:
            'from-[#EBF4FA] via-[#FAF7F2] to-[#FFF4D8]/60 dark:from-[#2A313D] dark:via-[#26222C] dark:to-[#322C38]',
        }
      : {
          kind: 'cloudy-night',
          label: 'Partly cloudy',
          cardTintClass:
            'from-[#E3E6F0] via-[#FAF7F2] to-[#CBDCD7]/40 dark:from-[#282838] dark:via-[#26222C] dark:to-[#222831]',
        };
  }
  if (code === 3) {
    return {
      kind: 'cloudy',
      label: 'Overcast',
      cardTintClass:
        'from-[#E9ECEF] via-[#FAF7F2] to-[#E3DBD0]/50 dark:from-[#2E3038] dark:via-[#26222C] dark:to-[#28252E]',
    };
  }
  if (code === 45 || code === 48) {
    return {
      kind: 'fog',
      label: 'Misty fog',
      cardTintClass:
        'from-[#E8ECEB] via-[#FAF7F2] to-[#F2EDE4] dark:from-[#2C3132] dark:via-[#26222C] dark:to-[#2B2830]',
    };
  }
  if (code >= 95) {
    return {
      kind: 'storm',
      label: 'Thunderstorm',
      cardTintClass:
        'from-[#DCD8EC] via-[#FAF7F2] to-[#CBDCD7]/50 dark:from-[#2D263C] dark:via-[#26222C] dark:to-[#252B33]',
    };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return {
      kind: 'snow',
      label: 'Snowy',
      cardTintClass:
        'from-[#EBF4F8] via-[#FFFFFF] to-[#E6EDF5] dark:from-[#29323C] dark:via-[#26222C] dark:to-[#2D3140]',
    };
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return {
      kind: 'rain',
      label: code >= 51 && code <= 57 ? 'Light drizzle' : 'Rainy',
      cardTintClass:
        'from-[#DCEAF2] via-[#FAF7F2] to-[#CBDCD7]/50 dark:from-[#25313C] dark:via-[#26222C] dark:to-[#263132]',
    };
  }

  return isDay
    ? {
        kind: 'partly-cloudy',
        label: 'Mild skies',
        cardTintClass:
          'from-[#EBF4FA] via-[#FAF7F2] to-[#FFF4D8]/50 dark:from-[#2A313D] dark:via-[#26222C] dark:to-[#322C38]',
      }
    : {
        kind: 'cloudy-night',
        label: 'Calm night',
        cardTintClass:
          'from-[#E3E6F0] via-[#FAF7F2] to-[#CBDCD7]/40 dark:from-[#282838] dark:via-[#26222C] dark:to-[#222831]',
      };
}

export function formatTemp(tempF: number, unit: 'F' | 'C'): string {
  const value = unit === 'C' ? ((tempF - 32) * 5) / 9 : tempF;
  return `${Math.round(value)}°`;
}

export function toCelsius(tempF: number): number {
  return ((tempF - 32) * 5) / 9;
}
