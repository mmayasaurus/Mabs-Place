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
}

export interface RawHouseholdProfileRow {
  id: string;
  email: string;
  display_name?: string | null;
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
  user: { id: string; email?: string | null }
): Promise<{
  currentPersonKey: PersonKey;
  partnerPersonKey: PersonKey;
  currentContact: HouseholdContactRecord;
  partnerContact: HouseholdContactRecord;
  currentUserIds: string[];
  partnerUserIds: string[];
}> {
  const client = supabase as MinimalSupabaseQueryClient;
  const [allowlistRes, contactsRes, profilesRes] = await Promise.all([
    client
      .from('household_allowlist')
      .select('email, person_key, display_name'),
    client
      .from('household_contacts')
      .select(
        'person_key, display_name, phone, facetime_handle, cashapp_handle, paypal_handle'
      ),
    client
      .from('profiles')
      .select(
        'id, email, display_name, phone, facetime_handle, cashapp_handle, paypal_handle'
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

  const currentContactRow = contactRows.find(
    (row) => row.person_key === currentPersonKey
  );
  const partnerContactRow = contactRows.find(
    (row) => row.person_key === partnerPersonKey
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

  const currentProfileRow =
    profileRows.find((row) => row.id === user.id) ??
    profileRows.find((row) => currentEmails.has(normalizeEmail(row.email)));
  const partnerProfileRow = profileRows.find((row) => {
    if (currentUserIdSet.has(row.id)) return false;
    return partnerEmails.has(normalizeEmail(row.email));
  });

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
  };
}
