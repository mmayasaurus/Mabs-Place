import { NextResponse, type NextRequest } from 'next/server';
import {
  sanitizeExternalUrl,
  type TmdbSearchResult,
} from '@/lib/lists/schemas';
import { requireHouseholdUser } from '@/lib/supabase/server';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_POSTER_BASE = 'https://image.tmdb.org/t/p/w500';
const IMDB_ID_REGEX = /^tt\d{5,12}$/;
const YOUTUBE_KEY_REGEX = /^[A-Za-z0-9_-]{6,20}$/;

interface TmdbSearchSummary {
  id?: number;
  media_type?: string;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  poster_path?: string | null;
  vote_average?: number;
}

interface TmdbVideoEntry {
  site?: string;
  type?: string;
  official?: boolean;
  key?: string;
}

interface TmdbDetailPayload extends TmdbSearchSummary {
  runtime?: number | null;
  episode_run_time?: number[];
  genres?: Array<{ name?: string }>;
  imdb_id?: string | null;
  external_ids?: { imdb_id?: string | null };
  videos?: { results?: TmdbVideoEntry[] };
  'watch/providers'?: {
    results?: {
      US?: {
        flatrate?: Array<{ provider_name?: string }>;
      };
    };
  };
}

function extractYear(dateString: string | undefined): string | null {
  if (!dateString || dateString.length < 4) return null;
  const year = dateString.slice(0, 4);
  return /^\d{4}$/.test(year) ? year : null;
}

function pickYoutubeTrailerUrl(
  videos: TmdbVideoEntry[] | undefined
): string | null {
  if (!Array.isArray(videos)) return null;
  const youtubeVideos = videos.filter(
    (video) =>
      video.site === 'YouTube' &&
      typeof video.key === 'string' &&
      YOUTUBE_KEY_REGEX.test(video.key)
  );
  const selected =
    youtubeVideos.find((v) => v.type === 'Trailer' && v.official) ??
    youtubeVideos.find((v) => v.type === 'Trailer') ??
    youtubeVideos.find((v) => v.type === 'Teaser');

  if (!selected?.key) return null;
  return `https://www.youtube.com/watch?v=${encodeURIComponent(selected.key)}`;
}

function extractFlatrateProviders(detail: TmdbDetailPayload): string[] {
  const flatrate = detail['watch/providers']?.results?.US?.flatrate;
  if (!Array.isArray(flatrate)) return [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const entry of flatrate) {
    const clean = entry.provider_name?.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(clean);
  }
  return names;
}

function mapDetailToResult(
  mediaType: 'movie' | 'tv',
  summary: TmdbSearchSummary,
  detail: TmdbDetailPayload | null
): TmdbSearchResult | null {
  const source = detail ?? summary;
  const tmdbId = typeof source.id === 'number' ? source.id : summary.id;
  if (!tmdbId || !Number.isFinite(tmdbId)) return null;

  const title = (
    mediaType === 'movie'
      ? (source.title ?? summary.title)
      : (source.name ?? summary.name)
  )?.trim();
  if (!title) return null;

  const rawDate =
    mediaType === 'movie'
      ? (source.release_date ?? summary.release_date)
      : (source.first_air_date ?? summary.first_air_date);

  const posterPath = source.poster_path ?? summary.poster_path;
  const posterUrl =
    typeof posterPath === 'string' && posterPath.startsWith('/')
      ? sanitizeExternalUrl(`${TMDB_POSTER_BASE}${posterPath}`)
      : null;

  const rawImdbId =
    detail?.external_ids?.imdb_id ?? detail?.imdb_id ?? null;
  const imdbId =
    typeof rawImdbId === 'string' && IMDB_ID_REGEX.test(rawImdbId.trim())
      ? rawImdbId.trim()
      : null;
  const imdbUrl = imdbId ? `https://www.imdb.com/title/${imdbId}` : null;

  const runtimeMinutes =
    mediaType === 'movie'
      ? typeof detail?.runtime === 'number' && detail.runtime > 0
        ? Math.round(detail.runtime)
        : null
      : Array.isArray(detail?.episode_run_time) &&
          typeof detail.episode_run_time[0] === 'number' &&
          detail.episode_run_time[0] > 0
        ? Math.round(detail.episode_run_time[0])
        : null;

  const rawVote = source.vote_average ?? summary.vote_average;
  const rating =
    typeof rawVote === 'number' && Number.isFinite(rawVote) && rawVote > 0
      ? Math.round(rawVote * 10) / 10
      : null;

  const overview = (source.overview ?? summary.overview)?.trim() || null;
  const genre = detail?.genres?.[0]?.name?.trim() || null;

  return {
    tmdbId,
    mediaType,
    title,
    year: extractYear(rawDate),
    overview,
    runtimeMinutes,
    posterUrl,
    imdbId,
    imdbUrl,
    trailerUrl: pickYoutubeTrailerUrl(detail?.videos?.results),
    streamingProviders: detail ? extractFlatrateProviders(detail) : [],
    rating,
    genre,
  };
}

export async function GET(request: NextRequest) {
  let householdUser: Awaited<ReturnType<typeof requireHouseholdUser>>;
  try {
    householdUser = await requireHouseholdUser();
  } catch {
    return NextResponse.json(
      { error: 'Authentication is not configured.' },
      { status: 503 }
    );
  }

  if (!householdUser) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const apiKey = process.env.TMDB_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'TMDB not configured', code: 'NOT_CONFIGURED' },
      { status: 503 }
    );
  }

  const query = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  if (query.length < 2) {
    return NextResponse.json(
      { error: 'Please enter at least 2 characters to search.' },
      { status: 400 }
    );
  }

  try {
    const searchParams = new URLSearchParams({
      api_key: apiKey,
      query,
      include_adult: 'false',
      language: 'en-US',
    });
    const searchRes = await fetch(
      `${TMDB_BASE_URL}/search/multi?${searchParams.toString()}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      }
    );

    if (!searchRes.ok) {
      return NextResponse.json(
        {
          error: 'TMDB search failed.',
          code: 'UPSTREAM_ERROR',
          status: searchRes.status,
        },
        { status: 502 }
      );
    }

    const searchData = (await searchRes.json()) as {
      results?: unknown;
    };
    const rawResults = Array.isArray(searchData?.results)
      ? (searchData.results as TmdbSearchSummary[])
      : [];
    const matches = rawResults
      .filter(
        (entry): entry is TmdbSearchSummary & { id: number; media_type: 'movie' | 'tv' } =>
          typeof entry.id === 'number' &&
          (entry.media_type === 'movie' || entry.media_type === 'tv')
      )
      .slice(0, 5);

    const settledDetails = await Promise.allSettled(
      matches.map(async (match) => {
        const detailParams = new URLSearchParams({
          api_key: apiKey,
          append_to_response: 'videos,external_ids,watch/providers',
        });
        const detailRes = await fetch(
          `${TMDB_BASE_URL}/${match.media_type}/${match.id}?${detailParams.toString()}`,
          {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(8000),
            cache: 'no-store',
          }
        );
        if (!detailRes.ok) {
          return null;
        }
        return (await detailRes.json()) as TmdbDetailPayload;
      })
    );

    const results: TmdbSearchResult[] = [];
    for (let i = 0; i < matches.length; i += 1) {
      const match = matches[i];
      const settled = settledDetails[i];
      const detail = settled.status === 'fulfilled' ? settled.value : null;
      const mapped = mapDetailToResult(match.media_type, match, detail);
      if (mapped) {
        results.push(mapped);
      }
    }

    return NextResponse.json({ results }, { status: 200 });
  } catch {
    return NextResponse.json(
      {
        error: 'Unable to reach TMDB right now. Try again when connected.',
        code: 'NETWORK_ERROR',
        offline: true,
      },
      { status: 503 }
    );
  }
}
