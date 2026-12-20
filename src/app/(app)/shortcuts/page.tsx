import { redirect } from 'next/navigation';
import { ShortcutsGrid } from '@/components/shortcuts/shortcuts-grid';
import { resolveHouseholdContactContext } from '@/lib/household/partner-contact';
import {
  DEFAULT_SHORTCUTS,
  type ShortcutRow,
} from '@/lib/shortcuts/defaults';
import { requireHouseholdUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function ShortcutsPage() {
  const auth = await requireHouseholdUser();
  if (!auth) {
    redirect('/login');
  }

  const [contactContext, shortcutsRes] = await Promise.all([
    resolveHouseholdContactContext(auth.supabase, auth.user).catch(() => null),
    auth.supabase
      .from('shortcuts')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  const partnerName = contactContext?.partnerContact.displayName || 'Partner';
  const cashapp = contactContext?.partnerContact.cashappHandle ?? null;
  const paypal = contactContext?.partnerContact.paypalHandle ?? null;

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
      partnerHandles={{
        cashapp,
        paypal,
      }}
      currentUserId={auth.user.id}
      loadWarning={
        loadedFromDb
          ? null
          : "Couldn't refresh custom shortcuts right now — showing built-in defaults."
      }
    />
  );
}
