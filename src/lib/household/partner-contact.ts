import {
  buildHouseholdMemberProfile,
  type HouseholdMemberProfile,
} from '@/lib/household/member-profiles';

export type PersonKey = 'maya' | 'sheridan';

export interface HouseholdContactRecord {
  personKey: PersonKey;
  displayName: string;
  phone: string | null;
  facetimeHandle: string | null;
  cashappHandle: string | null;
  paypalHandle: string | null;
}

export interface HouseholdAllowlistRow {
  email: string;
  person_key: string | null;
  display_name?: string | null;
}

export interface RawHouseholdContactRow {
  person_key: string;
  display_name?: string | null;
  phone?: string | null;
  facetime_handle?: string | null;
  cashapp_handle?: string | null;
  paypal_handle?: string | null;
  avatar_key?: string | null;
  banner_accent?: string | null;
  bio?: string | null;
  status_text?: string | null;
  pronouns?: string | null;
  favorites?: unknown;
  updated_at?: string | null;
}

export interface RawHouseholdProfileRow {
  id: string;
  email: string;
  display_name?: string | null;
  avatar_url?: string | null;
  phone?: string | null;
  facetime_handle?: string | null;
  cashapp_handle?: string | null;
  paypal_handle?: string | null;
}

interface QueryResult<T> {
  data: T[] | null;
  error: unknown;
}

export interface MinimalSupabaseQueryClient {
  from(table: string): {
    select(columns: string): PromiseLike<QueryResult<Record<string, unknown>>>;
  };
}

function cleanNullable(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeEmail(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isPersonKey(value: unknown): value is PersonKey {
  return value === 'maya' || value === 'sheridan';
}

export function getPartnerPersonKey(personKey: PersonKey): PersonKey {
  return personKey === 'maya' ? 'sheridan' : 'maya';
}

export function getDefaultDisplayName(personKey: PersonKey): string {
  return personKey === 'maya' ? 'Maya' : 'Sheridan';
}

export function mergeHouseholdContact(
  personKey: PersonKey,
  contactRow: RawHouseholdContactRow | null | undefined,
  profileRow: RawHouseholdProfileRow | null | undefined
): HouseholdContactRecord {
  const displayName =
    cleanNullable(contactRow?.display_name) ??
    cleanNullable(profileRow?.display_name) ??
    getDefaultDisplayName(personKey);

  return {
    personKey,
    displayName,
    phone: cleanNullable(contactRow?.phone) ?? cleanNullable(profileRow?.phone),
    facetimeHandle:
      cleanNullable(contactRow?.facetime_handle) ??
      cleanNullable(profileRow?.facetime_handle),
    cashappHandle:
      cleanNullable(contactRow?.cashapp_handle) ??
      cleanNullable(profileRow?.cashapp_handle),
    paypalHandle:
      cleanNullable(contactRow?.paypal_handle) ??
      cleanNullable(profileRow?.paypal_handle),
  };
}

export async function resolveHouseholdContactContext(
  supabase: unknown,
  user: { id: string; email?: string | null },
  preloadedProfiles?: RawHouseholdProfileRow[] | Promise<RawHouseholdProfileRow[]>
): Promise<{
  currentPersonKey: PersonKey;
  partnerPersonKey: PersonKey;
  currentContact: HouseholdContactRecord;
  partnerContact: HouseholdContactRecord;
  currentUserIds: string[];
  partnerUserIds: string[];
  memberProfiles: Record<PersonKey, HouseholdMemberProfile>;
  userIdToPersonKey: Record<string, PersonKey>;
}> {
  const client = supabase as MinimalSupabaseQueryClient;
  const [allowlistRes, contactsRes, profilesRes] = await Promise.all([
    client
      .from('household_allowlist')
      .select('email, person_key, display_name'),
    client
      .from('household_contacts')
      .select(
        'person_key, display_name, phone, facetime_handle, cashapp_handle, paypal_handle, avatar_key, banner_accent, bio, status_text, pronouns, favorites, updated_at'
      ),
    preloadedProfiles
      ? Promise.resolve(preloadedProfiles).then((rows) => ({
          data: rows as unknown as Record<string, unknown>[],
          error: null,
        }))
      : client
          .from('profiles')
          .select(
            'id, email, display_name, avatar_url, phone, facetime_handle, cashapp_handle, paypal_handle'
          ),
  ]);

  const allowlistRows = (
    !allowlistRes.error && Array.isArray(allowlistRes.data)
      ? allowlistRes.data
      : []
  ) as unknown as HouseholdAllowlistRow[];
  const contactRows = (
    !contactsRes.error && Array.isArray(contactsRes.data) ? contactsRes.data : []
  ) as unknown as RawHouseholdContactRow[];
  const profileRows = (
    !profilesRes.error && Array.isArray(profilesRes.data) ? profilesRes.data : []
  ) as unknown as RawHouseholdProfileRow[];

  const userEmail = normalizeEmail(user.email);
  const currentAllowlistMatch = allowlistRows.find(
    (row) => normalizeEmail(row.email) === userEmail && isPersonKey(row.person_key)
  );
  const currentPersonKey: PersonKey =
    currentAllowlistMatch && isPersonKey(currentAllowlistMatch.person_key)
      ? currentAllowlistMatch.person_key
      : 'maya';
  const partnerPersonKey = getPartnerPersonKey(currentPersonKey);

  const currentEmails = new Set(
    allowlistRows
      .filter((row) => row.person_key === currentPersonKey)
      .map((row) => normalizeEmail(row.email))
      .filter(Boolean)
  );
  const partnerEmails = new Set(
    allowlistRows
      .filter((row) => row.person_key === partnerPersonKey)
      .map((row) => normalizeEmail(row.email))
      .filter(Boolean)
  );

  const mayaEmails = new Set(
    allowlistRows
      .filter((row) => row.person_key === 'maya')
      .map((row) => normalizeEmail(row.email))
      .filter(Boolean)
  );
  const sheridanEmails = new Set(
    allowlistRows
      .filter((row) => row.person_key === 'sheridan')
      .map((row) => normalizeEmail(row.email))
      .filter(Boolean)
  );

  const currentContactRow = contactRows.find(
    (row) => row.person_key === currentPersonKey
  );
  const partnerContactRow = contactRows.find(
    (row) => row.person_key === partnerPersonKey
  );
  const mayaContactRow = contactRows.find((row) => row.person_key === 'maya');
  const sheridanContactRow = contactRows.find(
    (row) => row.person_key === 'sheridan'
  );

  const currentUserIdSet = new Set<string>([user.id]);
  for (const row of profileRows) {
    if (row.id && currentEmails.has(normalizeEmail(row.email))) {
      currentUserIdSet.add(row.id);
    }
  }
  const currentUserIds = Array.from(currentUserIdSet);

  const partnerUserIdSet = new Set<string>();
  for (const row of profileRows) {
    if (
      row.id &&
      !currentUserIdSet.has(row.id) &&
      partnerEmails.has(normalizeEmail(row.email))
    ) {
      partnerUserIdSet.add(row.id);
    }
  }
  const partnerUserIds = Array.from(partnerUserIdSet);

  const userIdToPersonKey: Record<string, PersonKey> = {
    [user.id]: currentPersonKey,
  };
  for (const row of profileRows) {
    if (!row.id) continue;
    const emailNorm = normalizeEmail(row.email);
    if (mayaEmails.has(emailNorm)) {
      userIdToPersonKey[row.id] = 'maya';
    } else if (sheridanEmails.has(emailNorm)) {
      userIdToPersonKey[row.id] = 'sheridan';
    }
  }

  const currentProfileRow =
    profileRows.find((row) => row.id === user.id) ??
    profileRows.find((row) => currentEmails.has(normalizeEmail(row.email)));
  const partnerProfileRow = profileRows.find((row) => {
    if (currentUserIdSet.has(row.id)) return false;
    return partnerEmails.has(normalizeEmail(row.email));
  });
  const mayaProfileRow = profileRows.find((row) =>
    mayaEmails.has(normalizeEmail(row.email))
  );
  const sheridanProfileRow = profileRows.find((row) =>
    sheridanEmails.has(normalizeEmail(row.email))
  );

  return {
    currentPersonKey,
    partnerPersonKey,
    currentContact: mergeHouseholdContact(
      currentPersonKey,
      currentContactRow,
      currentProfileRow
    ),
    partnerContact: mergeHouseholdContact(
      partnerPersonKey,
      partnerContactRow,
      partnerProfileRow
    ),
    currentUserIds,
    partnerUserIds,
    memberProfiles: {
      maya: buildHouseholdMemberProfile('maya', mayaContactRow, mayaProfileRow),
      sheridan: buildHouseholdMemberProfile(
        'sheridan',
        sheridanContactRow,
        sheridanProfileRow
      ),
    },
    userIdToPersonKey,
  };
}
