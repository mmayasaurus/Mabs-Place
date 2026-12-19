import { describe, expect, test } from 'vitest';
import {
  getDateLabelForListType,
  normalizeMetadataForListType,
  normalizePlaceMetadata,
  normalizeWatchMetadata,
  sanitizeExternalUrl,
} from '@/lib/lists/schemas';

describe('list schemas', () => {
  test('normalizes Watch metadata including TMDB poster, trailerUrl, imdbUrl, streaming providers', () => {
    const normalized = normalizeWatchMetadata({
      media_type: 'movie',
      tmdb_id: 603,
      year: '1999',
      overview: 'A cozy movie night classic.',
      runtime_minutes: 136,
      poster_url: 'https://image.tmdb.org/t/p/w500/poster.jpg',
      trailer_url: 'https://www.youtube.com/watch?v=vKQi3bBA1y8',
      imdb_id: 'tt0133093',
      streaming_providers: [
        'Max',
        '  Hulu ',
        { provider_name: 'Max' },
        { provider_name: 'Criterion Channel' },
        '',
      ],
      rating: 8.74,
      genre: 'Sci-Fi',
    });

    expect(normalized).toEqual({
      mediaType: 'movie',
      tmdbId: 603,
      year: '1999',
      overview: 'A cozy movie night classic.',
      runtimeMinutes: 136,
      posterUrl: 'https://image.tmdb.org/t/p/w500/poster.jpg',
      trailerUrl: 'https://www.youtube.com/watch?v=vKQi3bBA1y8',
      imdbId: 'tt0133093',
      imdbUrl: 'https://www.imdb.com/title/tt0133093',
      streamingProviders: ['Max', 'Hulu', 'Criterion Channel'],
      rating: 8.7,
      genre: 'Sci-Fi',
    });
  });

  test('strips unsafe non-http(s) URLs across metadata normalizers', () => {
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeExternalUrl('https://www.imdb.com/title/tt0133093')).toBe(
      'https://www.imdb.com/title/tt0133093'
    );

    const watch = normalizeWatchMetadata({
      posterUrl: 'javascript:alert(1)',
      trailerUrl: 'data:text/html,hi',
      imdbUrl: 'ftp://example.com/nope',
    });
    expect(watch.posterUrl).toBeNull();
    expect(watch.trailerUrl).toBeNull();
    expect(watch.imdbUrl).toBeNull();

    const place = normalizePlaceMetadata({
      name: 'Cozy Bakery',
      lat: 40.7128,
      lon: -74.006,
      appleMapsUrl: 'javascript:void(0)',
    });
    expect(place.appleMapsUrl).toBe(
      'https://maps.apple.com/?ll=40.7128,-74.006&q=Cozy%20Bakery'
    );
    expect(place.googleMapsUrl).toBe(
      'https://www.google.com/maps/search/?api=1&query=40.7128,-74.006'
    );
  });

  test('getDateLabelForListType returns Watch by for watch and Do by for todo', () => {
    expect(getDateLabelForListType('watch')).toBe('Watch by');
    expect(getDateLabelForListType('todo')).toBe('Do by');
    expect(getDateLabelForListType('bucket')).toBe('Target date');
    expect(getDateLabelForListType('grocery')).toBe('Needed by');
    expect(getDateLabelForListType('place')).toBe('Visit by');
    expect(getDateLabelForListType('basic')).toBe('Due date');
  });

  test('normalizeMetadataForListType dispatches to grocery, todo, and bucket normalizers', () => {
    expect(
      normalizeMetadataForListType('grocery', {
        quantity: '2 cartons',
        aisle: 'Dairy',
      })
    ).toMatchObject({ quantity: '2 cartons', aisle: 'Dairy' });

    expect(
      normalizeMetadataForListType('todo', {
        priority: 'high',
        estimatedMinutes: 30,
      })
    ).toMatchObject({ priority: 'high', estimatedMinutes: 30 });

    expect(
      normalizeMetadataForListType('bucket', {
        season: 'Autumn',
        targetYear: 2027,
      })
    ).toMatchObject({ season: 'Autumn', targetYear: 2027 });
  });
});
