import { describe, expect, test } from 'vitest';
import {
  extractJsonFromClaudeText,
  sanitizeAiImages,
} from '@/lib/ai/claude';
import {
  extractRecipeTextFromHtml,
  validateSafePublicUrl,
} from '@/lib/ai/fetch-recipe-url';

describe('Claude AI helpers', () => {
  test('extractJsonFromClaudeText parses plain, fenced, and prose-wrapped JSON', () => {
    expect(extractJsonFromClaudeText<{ ok: boolean }>('{"ok":true}')).toEqual({
      ok: true,
    });
    expect(
      extractJsonFromClaudeText<{ items: string[] }>(
        '```json\n{"items":["garlic","spinach"]}\n```'
      )
    ).toEqual({ items: ['garlic', 'spinach'] });
    expect(
      extractJsonFromClaudeText<{ count: number }>(
        'Here is the JSON result:\n{"count": 3}\nDone.'
      )
    ).toEqual({ count: 3 });
    expect(() => extractJsonFromClaudeText('not json at all')).toThrow();
  });

  test('sanitizeAiImages validates MIME types, strips data-URI prefix, and caps count', () => {
    const cleaned = sanitizeAiImages(
      [
        { mediaType: 'image/jpeg', base64: 'data:image/jpeg;base64,AAAA' },
        { mediaType: 'image/svg+xml', base64: 'BBBB' },
        { mediaType: 'image/png', base64: 'CCCC' },
        { mediaType: 'image/webp', base64: 'DDDD' },
        { mediaType: 'image/gif', base64: 'EEEE' },
      ],
      3
    );

    expect(cleaned).toEqual([
      { mediaType: 'image/jpeg', base64: 'AAAA' },
      { mediaType: 'image/png', base64: 'CCCC' },
      { mediaType: 'image/webp', base64: 'DDDD' },
    ]);
  });

  test('validateSafePublicUrl allows public http/https URLs and blocks private/local targets', () => {
    expect(validateSafePublicUrl('https://example.com/recipe').hostname).toBe(
      'example.com'
    );
    const blocked = [
      'http://localhost:3000/secret',
      'http://127.0.0.1/admin',
      'http://169.254.169.254/latest/meta-data',
      'http://192.168.1.10/router',
      'http://10.0.0.5/internal',
      'file:///etc/passwd',
      'javascript:alert(1)',
    ];
    for (const url of blocked) {
      expect(() => validateSafePublicUrl(url), `should block ${url}`).toThrow();
    }
  });

  test('extractRecipeTextFromHtml prefers JSON-LD Recipe and strips scripts/styles otherwise', () => {
    const ldHtml = `
      <html><head>
        <script type="application/ld+json">
          {"@context":"https://schema.org","@graph":[{"@type":"WebPage","name":"Blog"},{"@type":"Recipe","name":"Lemon Pasta","recipeIngredient":["pasta","lemon"]}]}
        </script>
      </head><body><p>Long story here</p></body></html>
    `;
    const extracted = extractRecipeTextFromHtml(ldHtml);
    expect(extracted).toContain('Lemon Pasta');
    expect(extracted).toContain('recipeIngredient');
    expect(extracted).not.toContain('Long story here');

    const plainHtml = `
      <html><head><style>body{color:red}</style><script>alert(1)</script></head>
      <body><h1>Soup</h1><p>Carrots and broth.</p></body></html>
    `;
    const stripped = extractRecipeTextFromHtml(plainHtml);
    expect(stripped).toBe('Soup Carrots and broth.');
  });
});
