import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import type { MabelMood } from '@/lib/types/domain';

const ALL_MOODS: MabelMood[] = [
  'happy',
  'loaf',
  'peeking',
  'celebrating',
  'groceries',
  'popcorn',
  'sleepy',
  'offline',
  'nudge-home',
  'nudge-store',
  'nudge-lap',
  'nudge-love',
  'nudge-dinner',
];

afterEach(() => {
  cleanup();
});

test('renders every MabelMood with accessible role and signature olive eyes #A8B44A', () => {
  for (const mood of ALL_MOODS) {
    const { unmount } = render(<MabelIllustration mood={mood} />);
    const svg = screen.getByRole('img');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.innerHTML.toUpperCase()).toContain('#A8B44A');
    expect(svg.innerHTML.toUpperCase()).toContain('#2B2830');
    unmount();
  }
});
