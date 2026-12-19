import { redirect } from 'next/navigation';
import { ShortcutsGrid } from '@/components/shortcuts/shortcuts-grid';
import {
  DEFAULT_SHORTCUTS,
  type ShortcutRow,
} from '@/lib/shortcuts/defaults';
import { requireHouseholdUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface PartnerHandleRow {
  id: string;
  display_name: string | null;
  cashapp_handle: string | null;
  paypal_handle: string | null;
}

export default async function ShortcutsPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [profilesRes, shortcutsRes] = await Promise.all([
    auth.supabase
      .from('profiles')
      .select('id, display_name, cashapp_handle, paypal_handle')
      .neq('id', auth.user.id)
      .limit(1),
    auth.supabase
      .from('shortcuts')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  let partnerName = 'Partner';
  let cashapp: string | null = null;
  let paypal: string | null = null;

  if (
    !profilesRes.error &&
    Array.isArray(profilesRes.data) &&
    profilesRes.data.length > 0
  ) {
    const partner = profilesRes.data[0] as PartnerHandleRow;
    partnerName = partner.display_name?.trim() || 'Partner';
    cashapp = partner.cashapp_handle ?? null;
    paypal = partner.paypal_handle ?? null;
  }

  const loadedFromDb =
    !shortcutsRes.error && Array.isArray(shortcutsRes.data);
  const initialShortcuts: ShortcutRow[] = loadedFromDb
    ? (shortcutsRes.data as ShortcutRow[])
    : DEFAULT_SHORTCUTS.map((shortcut) => ({
        ...shortcut,
        id: `fallback-${shortcut.slug}`,
        created_by: null,
        created_at: new Date(0).toISOString(),
        updated_at: new Date(0).toISOString(),
      }));

  return (
    <ShortcutsGrid
      initialShortcuts={initialShortcuts}
      partnerName={partnerName}
      partnerHandles={{ cashapp, paypal }}
      currentUserId={auth.user.id}
      loadWarning={
        loadedFromDb
          ? null
          : 'Showing built-in shortcuts while Supabase finishes loading.'
      }
    />
  );
}
