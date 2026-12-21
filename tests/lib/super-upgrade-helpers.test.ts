import { describe, expect, it } from 'vitest';
import {
  formatLocationPushBody,
  normalizeLocationPayload,
} from '@/lib/chat/location-checkin';
import {
  clusterMapPins,
  computeFitViewport,
  extractPlacePins,
  findNearbyPlaces,
  haversineDistanceMiles,
} from '@/lib/lists/places-map';
import {
  composeMorningDigestMessage,
  isMorningDigestDue,
} from '@/lib/push/morning-digest';
import { parseSharedPayload } from '@/lib/share/parse-share';
import {
  collectWeeklyMissingIngredients,
  getWeekDays,
} from '@/lib/tools/meal-plan';
import {
  buildScrapbookMemories,
  filterScrapbookMemories,
  summarizeScrapbook,
} from '@/lib/tools/scrapbook';
import type {
  ListItemRow,
  ListRow,
  MealPlanRow,
  RecipeIngredientRow,
  RecipeRow,
} from '@/lib/types/domain';

function makeList(overrides: Partial<ListRow> & Pick<ListRow, 'id' | 'name' | 'type'>): ListRow {
  return {
    slug: null,
    icon: 'list',
    color: 'sage',
    is_default: false,
    sort_order: 0,
    created_by: 'u-1',
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    ...overrides,
  };
}

function makeItem(overrides: Partial<ListItemRow> & Pick<ListItemRow, 'id' | 'list_id' | 'title'>): ListItemRow {
  return {
    notes: null,
    url: null,
    is_checked: false,
    checked_at: null,
    checked_by: null,
    due_date: null,
    person_tag: null,
    metadata: {},
    add_to_calendar: false,
    linked_event_id: null,
    memory_note: null,
    memory_photos: [],
    sort_order: 0,
    created_by: 'u-1',
    updated_by: 'u-1',
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    ...overrides,
  };
}

describe('Super upgrade pure helpers', () => {
  it('places-map computes distance, clusters close pins, fits viewport, and finds nearby spots', () => {
    const dist = haversineDistanceMiles(
      { lat: 42.3601, lon: -71.0589 },
      { lat: 42.3611, lon: -71.0579 }
    );
    expect(dist).toBeGreaterThan(0);
    expect(dist).toBeLessThan(0.2);

    const items = [
      makeItem({
        id: 'p1',
        list_id: 'l-places',
        title: 'Green Leaf Cafe',
        metadata: { lat: 42.3601, lon: -71.0589, category: 'Cafe' },
      }),
      makeItem({
        id: 'p2',
        list_id: 'l-places',
        title: 'Harbor Park',
        metadata: { lat: 42.3603, lon: -71.0587, category: 'Park' },
      }),
      makeItem({
        id: 'p3',
        list_id: 'l-places',
        title: 'Far Museum',
        metadata: { lat: 40.7829, lon: -73.9654, category: 'Museum' },
      }),
    ];

    const pins = extractPlacePins(items);
    expect(pins).toHaveLength(3);

    const fit = computeFitViewport(pins.map((p) => ({ lat: p.lat, lon: p.lon })));
    expect(fit.zoom).toBeGreaterThanOrEqual(2);
    expect(fit.zoom).toBeLessThanOrEqual(16);

    const clustered = clusterMapPins(pins, 10, 40);
    expect(clustered.some((entry) => entry.kind === 'cluster')).toBe(true);

    const nearby = findNearbyPlaces(items, { lat: 42.36, lon: -71.059 }, 1.5);
    expect(nearby.map((m) => m.item.id)).toEqual(['p1', 'p2']);
  });

  it('scrapbook builds, summarizes, and filters bucket list and place memories', () => {
    const bucket = makeList({ id: 'l-bucket', name: 'Bucket List', type: 'bucket' });
    const places = makeList({ id: 'l-places', name: 'Places to Go', type: 'place' });
    const items = [
      makeItem({
        id: 'm1',
        list_id: 'l-bucket',
        title: 'See Northern Lights',
        is_checked: true,
        checked_at: '2026-01-14T12:00:00Z',
        metadata: { season: 'Winter', completedDate: '2026-01-14' },
        memory_note: 'Unforgettable night under the stars.',
        memory_photos: [{ key: 'household/image/abc.jpg' }],
      }),
      makeItem({
        id: 'm2',
        list_id: 'l-places',
        title: 'Botanical Garden',
        is_checked: true,
        checked_at: '2025-07-04T12:00:00Z',
        metadata: { neighborhood: 'Midtown' },
      }),
      makeItem({
        id: 'm3',
        list_id: 'l-places',
        title: 'Unvisited Spot',
        is_checked: false,
      }),
    ];

    const memories = buildScrapbookMemories([bucket, places], items);
    expect(memories).toHaveLength(2);
    expect(memories[0]?.item.id).toBe('m1');

    const summary = summarizeScrapbook(memories);
    expect(summary).toMatchObject({
      totalMemories: 2,
      bucketCompleted: 1,
      placesVisited: 1,
      totalPhotos: 1,
      years: ['2026', '2025'],
    });

    expect(filterScrapbookMemories(memories, { typeFilter: 'bucket' })).toHaveLength(1);
    expect(filterScrapbookMemories(memories, { yearFilter: '2025' })).toHaveLength(1);
    expect(filterScrapbookMemories(memories, { seasonFilter: 'Winter' })).toHaveLength(1);
  });

  it('meal-plan builds 7-day weeks and deduplicates missing ingredients across recipes', () => {
    const week = getWeekDays('2026-12-23', '2026-12-23');
    expect(week).toHaveLength(7);
    expect(week[0]?.weekdayShort).toBe('Sun');

    const recipes = new Map<string, RecipeRow>([
      [
        'r1',
        {
          id: 'r1',
          title: 'Lemon Pasta',
          template_type: 'weeknight',
          description: null,
          servings: '2',
          prep_minutes: 10,
          cook_minutes: 15,
          tags: [],
          source_url: null,
          photo_key: null,
          steps: [],
          notes: null,
          is_favorite: false,
          created_by: null,
          updated_by: null,
          created_at: '',
          updated_at: '',
        },
      ],
      [
        'r2',
        {
          id: 'r2',
          title: 'Herb Chicken',
          template_type: 'weeknight',
          description: null,
          servings: '2',
          prep_minutes: 10,
          cook_minutes: 25,
          tags: [],
          source_url: null,
          photo_key: null,
          steps: [],
          notes: null,
          is_favorite: false,
          created_by: null,
          updated_by: null,
          created_at: '',
          updated_at: '',
        },
      ],
    ]);

    const ingredients = new Map<string, RecipeIngredientRow[]>([
      [
        'r1',
        [
          {
            id: 'i1',
            recipe_id: 'r1',
            name: 'Garlic',
            quantity: '3 cloves',
            aisle: 'Produce',
            brand: null,
            product_tags: [],
            have_status: 'need',
            grocery_item_id: null,
            sort_order: 1,
            created_at: '',
            updated_at: '',
          },
          {
            id: 'i2',
            recipe_id: 'r1',
            name: 'Butter',
            quantity: '2 tbsp',
            aisle: 'Dairy',
            brand: null,
            product_tags: [],
            have_status: 'need',
            grocery_item_id: null,
            sort_order: 2,
            created_at: '',
            updated_at: '',
          },
        ],
      ],
      [
        'r2',
        [
          {
            id: 'i3',
            recipe_id: 'r2',
            name: 'garlic',
            quantity: '2 cloves',
            aisle: 'Produce',
            brand: null,
            product_tags: [],
            have_status: 'need',
            grocery_item_id: null,
            sort_order: 1,
            created_at: '',
            updated_at: '',
          },
        ],
      ],
    ]);

    const plans: MealPlanRow[] = [
      {
        id: 'mp1',
        meal_date: '2026-12-21',
        meal_slot: 'dinner',
        recipe_id: 'r1',
        custom_title: null,
        notes: null,
        calendar_event_id: null,
        created_by: null,
        created_at: '',
        updated_at: '',
      },
      {
        id: 'mp2',
        meal_date: '2026-12-22',
        meal_slot: 'dinner',
        recipe_id: 'r2',
        custom_title: null,
        notes: null,
        calendar_event_id: null,
        created_by: null,
        created_at: '',
        updated_at: '',
      },
    ];

    const existingGroceries = [
      makeItem({ id: 'g1', list_id: 'list-groceries', title: 'Butter' }),
    ];

    const missing = collectWeeklyMissingIngredients(
      plans,
      recipes,
      ingredients,
      existingGroceries,
      'list-groceries'
    );
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatchObject({
      name: 'Garlic',
      quantity: '3 cloves + 2 cloves',
      recipeTitles: ['Lemon Pasta', 'Herb Chicken'],
    });
  });

  it('location-checkin normalizes valid coords and formats ETA push body', () => {
    const normalized = normalizeLocationPayload({
      mode: 'heading_home',
      label: 'Heading home',
      etaMinutes: 15,
      etaAt: '2026-12-20T20:00:00.000Z',
      lat: 42.36,
      lon: -71.06,
      address: 'Boston, MA',
    });
    expect(normalized).not.toBeNull();
    expect(formatLocationPushBody(normalized!)).toContain('ETA ~15 min');
    expect(formatLocationPushBody(normalized!)).toContain('Boston, MA');

    const badCoords = normalizeLocationPayload({
      mode: 'checkin',
      label: 'Test',
      lat: 999,
      lon: -71,
    });
    expect(badCoords?.lat).toBeNull();
    expect(badCoords?.lon).toBeNull();
  });

  it('morning-digest checks timezone delivery window and composes cozy summary', () => {
    // 2026-06-15 12:05 UTC === 08:05 EDT in America/New_York
    const now = new Date('2026-06-15T12:05:00Z');
    expect(
      isMorningDigestDue(
        now,
        {
          morning_digest: true,
          morning_digest_hour: 8,
          morning_digest_timezone: 'America/New_York',
        },
        false
      )
    ).toBe(true);
    expect(
      isMorningDigestDue(
        now,
        {
          morning_digest: true,
          morning_digest_hour: 8,
          morning_digest_timezone: 'America/New_York',
        },
        true
      )
    ).toBe(false);
    expect(
      isMorningDigestDue(
        now,
        {
          morning_digest: false,
          morning_digest_hour: 8,
          morning_digest_timezone: 'America/New_York',
        },
        false
      )
    ).toBe(false);

    const msg = composeMorningDigestMessage({
      userName: 'Maya',
      weatherSummary: 'Boston: Clear 74°/58°F',
      eventTitlesToday: ['Vet checkup', 'Dinner date'],
      nextCountdown: { title: 'Coast Trip', daysUntil: 5 },
      dueItemsCount: 2,
      mabelFedToday: false,
    });
    expect(msg.title).toBe('Good morning, Maya & Mabel');
    expect(msg.body).toContain('Boston: Clear 74°/58°F');
    expect(msg.body).toContain('2 events today');
    expect(msg.body).toContain('5d until Coast Trip');
    expect(msg.body).toContain('2 list items due today');
    expect(msg.body).toContain("Mabel's breakfast");
  });

  it('parseSharedPayload routes URLs to the right destination automatically', () => {
    expect(
      parseSharedPayload({ url: 'https://www.imdb.com/title/tt0111161/' })
        .suggestedTarget
    ).toBe('watch');
    expect(
      parseSharedPayload({ url: 'https://maps.apple.com/?q=Central+Park' })
        .suggestedTarget
    ).toBe('place');
    expect(
      parseSharedPayload({
        url: 'https://cooking.nytimes.com/recipes/123-pasta',
        title: 'Creamy Pasta',
      }).suggestedTarget
    ).toBe('cookbook');
    expect(
      parseSharedPayload({ url: 'https://www.instacart.com/store/item' })
        .suggestedTarget
    ).toBe('grocery');
    expect(
      parseSharedPayload({ text: 'Pick up snacks later' }).suggestedTarget
    ).toBe('chat');
  });
});
