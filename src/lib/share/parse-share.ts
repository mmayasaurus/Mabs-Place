import { sanitizeExternalUrl } from '@/lib/lists/schemas';

export type ShareDestinationKey =
  | 'watch'
  | 'place'
  | 'cookbook'
  | 'grocery'
  | 'todo'
  | 'chat';

export interface ParsedSharePayload {
  title: string;
  url: string | null;
  notes: string;
  suggestedTarget: ShareDestinationKey;
}

const URL_IN_TEXT_REGEX = /https?:\/\/[^\s<>()]+/i;

function extractFirstUrl(raw: string): string | null {
  const match = URL_IN_TEXT_REGEX.exec(raw);
  if (!match) return null;
  return sanitizeExternalUrl(match[0]);
}

function classifyShareTarget(url: string | null, combinedText: string): ShareDestinationKey {
  const lowerUrl = (url ?? '').toLowerCase();
  const lowerText = combinedText.toLowerCase();

  if (
    /imdb\.com|themoviedb\.org|letterboxd\.com|youtube\.com|youtu\.be|netflix\.com|hulu\.com|max\.com|disneyplus\.com|primevideo\.com|rottentomatoes\.com/.test(
      lowerUrl
    )
  ) {
    return 'watch';
  }

  if (
    /maps\.apple\.com|google\.com\/maps|maps\.app\.goo\.gl|goo\.gl\/maps|yelp\.com|opentable\.com|resy\.com|tripadvisor\.com|alltrails\.com/.test(
      lowerUrl
    )
  ) {
    return 'place';
  }

  if (
    /cooking\.nytimes\.com|allrecipes\.com|seriouseats\.com|bonappetit\.com|budgetbytes\.com|smittenkitchen\.com|halfbakedharvest\.com|loveandlemons\.com|skinnytaste\.com|foodnetwork\.com|epicurious\.com|recipe/.test(
      lowerUrl
    ) ||
    /\brecipe\b|\bingredients\b|\btbsp\b|\bbake at\b/.test(lowerText)
  ) {
    return 'cookbook';
  }

  if (
    /instacart\.com|ubereats\.com|doordash\.com|target\.com|wholefoodsmarket\.com|traderjoes\.com/.test(
      lowerUrl
    )
  ) {
    return 'grocery';
  }

  if (url) {
    return 'todo';
  }
  return 'chat';
}

export function parseSharedPayload(input: {
  title?: string | null;
  text?: string | null;
  url?: string | null;
}): ParsedSharePayload {
  const rawTitle = (input.title ?? '').trim();
  const rawText = (input.text ?? '').trim();
  const directUrl = sanitizeExternalUrl(input.url);
  const extractedUrl = directUrl ?? extractFirstUrl(rawText);

  const cleanedText = extractedUrl
    ? rawText.replace(extractedUrl, '').trim()
    : rawText;

  let finalTitle = rawTitle;
  let notes = cleanedText;

  if (!finalTitle) {
    if (cleanedText) {
      finalTitle = cleanedText.split('\n')[0]?.slice(0, 120) ?? '';
      if (finalTitle === cleanedText) notes = '';
    } else if (extractedUrl) {
      try {
        const host = new URL(extractedUrl).hostname.replace(/^www\./, '');
        finalTitle = host;
      } catch {
        finalTitle = 'Shared link';
      }
    }
  }

  const suggestedTarget = classifyShareTarget(
    extractedUrl,
    `${rawTitle} ${cleanedText}`
  );

  return {
    title: finalTitle,
    url: extractedUrl,
    notes,
    suggestedTarget,
  };
}
