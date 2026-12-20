import { expect, test } from 'vitest';
import {
  getPartnerPersonKey,
  mergeHouseholdContact,
  resolveHouseholdContactContext,
} from '@/lib/household/partner-contact';

function makeMockSupabase(tables: Record<string, Record<string, unknown>[]>) {
  return {
    from(table: string) {
      return {
        select: async () => ({
          data: tables[table] ?? [],
          error: null,
        }),
      };
    },
  };
}

test('getPartnerPersonKey swaps maya and sheridan', () => {
  expect(getPartnerPersonKey('maya')).toBe('sheridan');
  expect(getPartnerPersonKey('sheridan')).toBe('maya');
});

test('mergeHouseholdContact prefers household_contacts values and falls back to profile row', () => {
  const merged = mergeHouseholdContact(
    'sheridan',
    {
      person_key: 'sheridan',
      display_name: 'Sheridan',
      phone: '5551112222',
      facetime_handle: null,
      cashapp_handle: '$sheridan-tag',
      paypal_handle: '   ',
    },
    {
      id: 'user-sheridan',
      email: 'sheridan@example.com',
      display_name: 'Sheridan S.',
      phone: '5559990000',
      facetime_handle: 'sheridan@example.com',
      cashapp_handle: '$old-tag',
      paypal_handle: 'sheridanpaypal',
    }
  );

  expect(merged).toEqual({
    personKey: 'sheridan',
    displayName: 'Sheridan',
    phone: '5551112222',
    facetimeHandle: 'sheridan@example.com',
    cashappHandle: '$sheridan-tag',
    paypalHandle: 'sheridanpaypal',
  });
});

test('resolveHouseholdContactContext returns pre-login partner handles even with no partner profile row', async () => {
  const supabase = makeMockSupabase({
    household_allowlist: [
      { email: 'maya-primary@example.com', person_key: 'maya', display_name: 'Maya' },
      { email: 'maya-alt@example.com', person_key: 'maya', display_name: 'Maya' },
      { email: 'sheridan-primary@example.com', person_key: 'sheridan', display_name: 'Sheridan' },
      { email: 'sheridan-alt@example.com', person_key: 'sheridan', display_name: 'Sheridan' },
    ],
    household_contacts: [
      {
        person_key: 'maya',
        display_name: 'Maya',
        phone: '5550001111',
        facetime_handle: '5550001111',
        cashapp_handle: '$maya',
        paypal_handle: null,
      },
      {
        person_key: 'sheridan',
        display_name: 'Sheridan',
        phone: '5552223333',
        facetime_handle: 'sheridan-ft@example.com',
        cashapp_handle: '$sheridan',
        paypal_handle: 'sheridanpay',
      },
    ],
    // Includes Maya's second email as a separate profile row to verify it is NOT mistaken for Sheridan!
    profiles: [
      {
        id: 'user-maya-1',
        email: 'maya-primary@example.com',
        display_name: 'Maya',
        phone: '5550001111',
      },
      {
        id: 'user-maya-2',
        email: 'maya-alt@example.com',
        display_name: 'Maya Alt',
        phone: '5558889999',
        paypal_handle: 'should-not-leak',
      },
    ],
  });

  const ctx = await resolveHouseholdContactContext(supabase, {
    id: 'user-maya-1',
    email: 'Maya-Primary@Example.com',
  });

  expect(ctx.currentPersonKey).toBe('maya');
  expect(ctx.partnerPersonKey).toBe('sheridan');
  expect(ctx.partnerContact).toEqual({
    personKey: 'sheridan',
    displayName: 'Sheridan',
    phone: '5552223333',
    facetimeHandle: 'sheridan-ft@example.com',
    cashappHandle: '$sheridan',
    paypalHandle: 'sheridanpay',
  });
});
