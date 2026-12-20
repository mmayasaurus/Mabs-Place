import { describe, expect, test } from 'vitest';
import {
  RECIPE_TEMPLATES,
  findMatchingUncheckedGroceryItem,
  formatIngredientLine,
  formatTotalMinutes,
  getRecipeTemplate,
  summarizeRecipePantry,
} from '@/lib/tools/cookbook';
import type { ListItemRow } from '@/lib/types/domain';

describe('cookbook helpers', () => {
  test('provides 7 starter recipe templates including weeknight and baking', () => {
    expect(RECIPE_TEMPLATES).toHaveLength(7);
    expect(getRecipeTemplate('baking').defaultTags).toContain('Baking');
    expect(getRecipeTemplate('weeknight').starterSteps.length).toBeGreaterThan(0);
  });

  test('deduplicates against unchecked grocery items only', () => {
    const base = {
      list_id: 'g-1',
      notes: null,
      url: null,
      checked_at: null,
      checked_by: null,
      due_date: null,
      person_tag: null,
      metadata: {},
      add_to_calendar: false,
      linked_event_id: null,
      memory_note: null,
      memory_photos: [],
      sort_order: 1,
      created_by: null,
      updated_by: null,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    };
    const items: ListItemRow[] = [
      { ...base, id: '1', title: 'Heavy Cream (Organic)', is_checked: true },
      { ...base, id: '2', title: 'Heavy cream', is_checked: false },
    ];
    expect(findMatchingUncheckedGroceryItem(items, 'heavy cream', 'g-1')?.id).toBe('2');
    expect(findMatchingUncheckedGroceryItem(items, 'garlic', 'g-1')).toBeNull();
  });

  test('formats ingredient lines, durations, and pantry summaries', () => {
    expect(
      formatIngredientLine({
        name: 'Greek yogurt',
        quantity: '2 cups',
        brand: 'Chobani',
      })
    ).toBe('2 cups · Greek yogurt (Chobani)');
    expect(formatTotalMinutes(15, 25)).toBe('40m');
    expect(formatTotalMinutes(20, 60)).toBe('1h 20m');
    expect(
      summarizeRecipePantry([
        { have_status: 'have' },
        { have_status: 'need' },
        { have_status: 'need' },
      ])
    ).toEqual({ haveCount: 1, needCount: 2, totalCount: 3 });
  });
});
