import { cache } from 'react';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { isEmailAllowed, parseAllowedEmails } from '@/lib/auth/allowlist';
import { resolveHouseholdContactContext } from '@/lib/household/partner-contact';

export async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.'
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot mutate cookies; middleware refreshes sessions.
        }
      },
    },
  });
}

export function createSupabaseServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.'
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export interface HouseholdAuthUser {
  id: string;
  email: string | null;
  user_metadata?: Record<string, unknown>;
}

export const requireHouseholdUser = cache(async () => {
  const supabase = await createSupabaseServerClient();
  let user: HouseholdAuthUser | null = null;

  if (typeof supabase.auth.getClaims === 'function') {
    const { data: claimsData, error: claimsError } =
      await supabase.auth.getClaims();
    if (!claimsError && claimsData?.claims) {
      const claims = claimsData.claims as Record<string, unknown>;
      if (typeof claims.sub === 'string' && claims.sub.length > 0) {
        user = {
          id: claims.sub,
          email: typeof claims.email === 'string' ? claims.email : null,
          user_metadata:
            claims.user_metadata &&
            typeof claims.user_metadata === 'object' &&
            !Array.isArray(claims.user_metadata)
              ? (claims.user_metadata as Record<string, unknown>)
              : {},
        };
      }
    }
  } else {
    const {
      data: { user: fetchedUser },
      error,
    } = await supabase.auth.getUser();
    if (!error && fetchedUser) {
      user = {
        id: fetchedUser.id,
        email: fetchedUser.email ?? null,
        user_metadata: (fetchedUser.user_metadata ?? {}) as Record<string, unknown>,
      };
    }
  }

  if (!user) {
    return null;
  }

  const allowedEmails = parseAllowedEmails(process.env.ALLOWED_EMAILS);
  if (!isEmailAllowed(user.email, allowedEmails)) {
    return null;
  }

  return { supabase, user };
});

export interface CachedHouseholdProfileRow {
  id: string;
  email: string | null;
  display_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  facetime_handle: string | null;
  cashapp_handle: string | null;
  paypal_handle: string | null;
  border_style: unknown;
  color_scheme: unknown;
  layout_style: unknown;
  background_style: unknown;
  theme_mode: unknown;
  dashboard_widget_order: unknown;
  dashboard_widget_sizes: unknown;
  notification_prefs: unknown;
}

export const getCachedHouseholdProfiles = cache(async () => {
  const auth = await requireHouseholdUser();
  if (!auth) return [] as CachedHouseholdProfileRow[];
  const res = await auth.supabase
    .from('profiles')
    .select(
      'id, email, display_name, avatar_url, phone, facetime_handle, cashapp_handle, paypal_handle, border_style, color_scheme, layout_style, background_style, theme_mode, dashboard_widget_order, dashboard_widget_sizes, notification_prefs'
    );
  if (res.error || !Array.isArray(res.data)) {
    return [] as CachedHouseholdProfileRow[];
  }
  return res.data as CachedHouseholdProfileRow[];
});

export const getCachedHouseholdContactContext = cache(async () => {
  const auth = await requireHouseholdUser();
  if (!auth) return null;
  const profilesPromise = getCachedHouseholdProfiles().then((profiles) =>
    profiles.map((row) => ({
      id: row.id,
      email: row.email ?? '',
      display_name: row.display_name,
      avatar_url: row.avatar_url,
      phone: row.phone,
      facetime_handle: row.facetime_handle,
      cashapp_handle: row.cashapp_handle,
      paypal_handle: row.paypal_handle,
    }))
  );
  return resolveHouseholdContactContext(auth.supabase, auth.user, profilesPromise);
});
