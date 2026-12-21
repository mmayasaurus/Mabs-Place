import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EchoHomeWidget } from '@/components/home/tool-widgets/echo-home-widget';
import { CookbookTool } from '@/components/tools/cookbook-tool';
import type { EchoMessageRow } from '@/lib/types/domain';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SAMPLE_MESSAGES: EchoMessageRow[] = [
  {
    id: 'm-1',
    owner_id: 'u-1',
    role: 'user',
    content: 'How do I season cast iron?',
    sources: [],
    created_at: '2026-12-20T12:00:00Z',
  },
  {
    id: 'm-2',
    owner_id: 'u-1',
    role: 'assistant',
    content: 'Wipe with thin neutral oil and bake upside down at 450F for 1 hour.',
    sources: [{ title: 'Lodge Cast Iron', url: 'https://example.com/cast-iron' }],
    created_at: '2026-12-20T12:00:05Z',
  },
];

describe('EchoHomeWidget and CookbookTool AI features', () => {
  test('EchoHomeWidget renders across all 5 sizes and sends a message to /api/ai/echo', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          userMessage: {
            id: 'm-3',
            owner_id: 'u-1',
            role: 'user',
            content: 'Best oil?',
            sources: [],
            created_at: '2026-12-20T12:01:00Z',
          },
          assistantMessage: {
            id: 'm-4',
            owner_id: 'u-1',
            role: 'assistant',
            content: 'Canola, grapeseed, or avocado oil work well.',
            sources: [],
            created_at: '2026-12-20T12:01:02Z',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );

    for (const size of ['xs', 'sm', 'tall', 'md', 'lg'] as const) {
      const { unmount } = render(
        <EchoHomeWidget size={size} initialMessages={SAMPLE_MESSAGES} />
      );
      expect(screen.getByText('Echo')).toBeInTheDocument();
      unmount();
    }

    render(<EchoHomeWidget size="md" initialMessages={SAMPLE_MESSAGES} />);
    fireEvent.change(screen.getByLabelText('Ask Echo'), {
      target: { value: 'Best oil?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send to echo/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/ai/echo',
        expect.objectContaining({ method: 'POST' })
      );
      expect(
        screen.getByText(/canola, grapeseed, or avocado oil/i)
      ).toBeInTheDocument();
    });
  });

  test('CookbookTool shows 3 tabs, clarity guide, Meal Ideas suggestions, and Import bar', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          detectedIngredients: ['chicken', 'rice'],
          suggestions: [
            {
              title: 'Garlic Chicken Rice Bowl',
              description: 'One-pan skillet bowl ready quickly.',
              templateType: 'weeknight',
              prepMinutes: 10,
              cookMinutes: 15,
              servings: '2',
              tags: ['Quick'],
              matchedIngredients: ['chicken', 'rice'],
              missingIngredients: [
                { name: 'scallions', quantity: '2 stalks', aisle: 'Produce' },
              ],
              ingredients: [
                { name: 'chicken', quantity: '1 lb', aisle: 'Meat', have: true },
                { name: 'rice', quantity: '1 cup', aisle: 'Pantry', have: true },
                { name: 'scallions', quantity: '2 stalks', aisle: 'Produce', have: false },
              ],
              steps: ['Cook rice.', 'Brown chicken and toss together.'],
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );

    render(
      <CookbookTool
        currentUserId="u-1"
        groceryList={null}
        initialGroceryItems={[]}
        initialRecipes={[]}
        initialIngredients={[]}
      />
    );

    expect(screen.getByRole('tab', { name: /recipes \(0\)/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /meal ideas/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /meal plan/i })).toBeInTheDocument();
    expect(screen.getByText(/1\. Save or import/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /new \/ import recipe/i }));
    expect(screen.getByLabelText(/recipe url to import/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /meal ideas/i }));
    fireEvent.change(screen.getByLabelText(/ingredients on hand/i), {
      target: { value: 'chicken, rice' },
    });
    fireEvent.click(screen.getByRole('button', { name: /suggest meals/i }));

    await waitFor(() => {
      expect(screen.getByText('Garlic Chicken Rice Bowl')).toBeInTheDocument();
      expect(screen.getByText('Have 2')).toBeInTheDocument();
      expect(screen.getByText('Need 1')).toBeInTheDocument();
    });
  });
});
