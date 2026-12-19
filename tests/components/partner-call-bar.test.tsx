import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { buildCallHref, PartnerCallBar } from '@/components/layout/partner-call-bar';

afterEach(() => {
  cleanup();
});

test('buildCallHref formats facetime, facetime-audio, and tel schemes cleanly', () => {
  expect(buildCallHref('facetime', 'sheridan@example.com')).toBe(
    'facetime://sheridan@example.com',
  );
  expect(buildCallHref('facetime-audio', '+1 555-0100')).toBe(
    'facetime-audio://+15550100',
  );
  expect(buildCallHref('tel', '(555) 010-2000')).toBe('tel:+15550102000');
  expect(buildCallHref('tel', '+1 (555) 010-2000')).toBe('tel:+15550102000');
  expect(buildCallHref('facetime', null)).toBeNull();
  expect(buildCallHref('facetime-audio', '')).toBeNull();
  expect(buildCallHref('tel', '   ')).toBeNull();
});

test('PartnerCallBar renders accessible FaceTime Video, Audio, and Call controls', () => {
  render(
    <PartnerCallBar
      partnerName="Sheridan"
      phone="(555) 010-2000"
      facetimeHandle="sheridan@example.com"
    />,
  );

  const videoLink = screen.getByRole('link', { name: /facetime video sheridan/i });
  const audioLink = screen.getByRole('link', { name: /facetime audio sheridan/i });
  const callLink = screen.getByRole('link', { name: /call sheridan/i });

  expect(videoLink).toHaveAttribute('href', 'facetime://sheridan@example.com');
  expect(audioLink).toHaveAttribute('href', 'facetime-audio://sheridan@example.com');
  expect(callLink).toHaveAttribute('href', 'tel:+15550102000');
});
