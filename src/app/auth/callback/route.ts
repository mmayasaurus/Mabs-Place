import { NextResponse, type NextRequest } from 'next/server';
import { isEmailAllowed, parseAllowedEmails } from '@/lib/auth/allowlist';
import { encryptSecret } from '@/lib/crypto/tokens';
import {
  createSupabaseServerClient,
  createSupabaseServiceClient,
} from '@/lib/supabase/server';

const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return '/';
  }
  if (raw.startsWith('/login') || raw.startsWith('/auth/callback')) {
    return '/';
  }
  return raw;
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const nextPath = sanitizeNextPath(requestUrl.searchParams.get('next'));

  if (!code) {
    return NextResponse.redirect(
      new URL('/login?error=auth_failed', requestUrl.origin)
    );
  }

  let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    return NextResponse.redirect(
      new URL('/login?error=config', requestUrl.origin)
    );
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user || !data.session) {
    return NextResponse.redirect(
      new URL('/login?error=auth_failed', requestUrl.origin)
    );
  }

  const allowedEmails = parseAllowedEmails(process.env.ALLOWED_EMAILS);
  if (!isEmailAllowed(data.user.email, allowedEmails)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(
      new URL('/login?error=unauthorized', requestUrl.origin)
    );
  }

  const email = data.user.email!.trim().toLowerCase();
  const metadata = data.user.user_metadata ?? {};
  const googleDisplayName =
    typeof metadata.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : typeof metadata.name === 'string' && metadata.name.trim()
        ? metadata.name.trim()
        : email.split('@')[0];
  const googleAvatarUrl =
    typeof metadata.avatar_url === 'string' && metadata.avatar_url.trim()
      ? metadata.avatar_url.trim()
      : null;

  try {
    const serviceClient = createSupabaseServiceClient();

    // Upsert profile without clobbering existing user preferences on subsequent logins.
    const { data: existingProfile, error: profileLookupError } =
      await serviceClient
        .from('profiles')
        .select('id, display_name, avatar_url')
        .eq('id', data.user.id)
        .maybeSingle();

    if (profileLookupError) {
      throw profileLookupError;
    }

    if (!existingProfile) {
      let prefilledDisplayName: string | null = null;
      let prefilledPhone: string | null = null;
      let prefilledFacetime: string | null = null;
      let prefilledCashapp: string | null = null;
      let prefilledPaypal: string | null = null;

      try {
        const { data: allowlistRow } = await serviceClient
          .from('household_allowlist')
          .select('person_key')
          .eq('email', email)
          .maybeSingle();

        const personKey = (allowlistRow as { person_key?: string } | null)
          ?.person_key;
        if (personKey === 'maya' || personKey === 'sheridan') {
          const { data: contactRow } = await serviceClient
            .from('household_contacts')
            .select(
              'display_name, phone, facetime_handle, cashapp_handle, paypal_handle'
            )
            .eq('person_key', personKey)
            .maybeSingle();

          if (contactRow) {
            const row = contactRow as {
              display_name?: string | null;
              phone?: string | null;
              facetime_handle?: string | null;
              cashapp_handle?: string | null;
              paypal_handle?: string | null;
            };
            prefilledDisplayName = row.display_name?.trim() || null;
            prefilledPhone = row.phone ?? null;
            prefilledFacetime = row.facetime_handle ?? null;
            prefilledCashapp = row.cashapp_handle ?? null;
            prefilledPaypal = row.paypal_handle ?? null;
          }
        }
      } catch {
        // Pre-filled contact inheritance is non-fatal on first login.
      }

      const { error: insertError } = await serviceClient
        .from('profiles')
        .insert({
          id: data.user.id,
          email,
          display_name: prefilledDisplayName || googleDisplayName,
          avatar_url: googleAvatarUrl,
          phone: prefilledPhone,
          facetime_handle: prefilledFacetime,
          cashapp_handle: prefilledCashapp,
          paypal_handle: prefilledPaypal,
        });
      if (insertError) throw insertError;
    } else {
      const profileUpdate: {
        email: string;
        display_name?: string;
        avatar_url?: string | null;
      } = { email };

      if (!existingProfile.display_name) {
        profileUpdate.display_name = googleDisplayName;
      }
      if (!existingProfile.avatar_url && googleAvatarUrl) {
        profileUpdate.avatar_url = googleAvatarUrl;
      }

      const { error: updateError } = await serviceClient
        .from('profiles')
        .update(profileUpdate)
        .eq('id', data.user.id);
      if (updateError) throw updateError;
    }

    const providerToken = data.session.provider_token;
    const providerRefreshToken = data.session.provider_refresh_token;

    if (providerToken || providerRefreshToken) {
      const encryptionKey = process.env.TOKEN_ENCRYPTION_KEY;
      if (!encryptionKey || !/^[0-9a-fA-F]{64}$/.test(encryptionKey)) {
        console.error(
          'TOKEN_ENCRYPTION_KEY is missing or invalid; refusing to store unencrypted OAuth tokens.'
        );
        await supabase.auth.signOut();
        return NextResponse.redirect(
          new URL('/login?error=config', requestUrl.origin)
        );
      }

      const tokenPayload: {
        user_id: string;
        provider: 'google';
        encrypted_access_token?: string;
        encrypted_refresh_token?: string;
        scopes: string[];
        expires_at?: string;
        needs_reconnect: boolean;
        last_error: null;
      } = {
        user_id: data.user.id,
        provider: 'google',
        scopes: [GOOGLE_CALENDAR_SCOPE],
        needs_reconnect: false,
        last_error: null,
      };

      if (providerToken) {
        tokenPayload.encrypted_access_token = encryptSecret(
          providerToken,
          encryptionKey
        );
        tokenPayload.expires_at = new Date(
          Date.now() + 3600 * 1000
        ).toISOString();
      }
      if (providerRefreshToken) {
        tokenPayload.encrypted_refresh_token = encryptSecret(
          providerRefreshToken,
          encryptionKey
        );
      }

      const { error: tokenError } = await serviceClient
        .from('oauth_tokens')
        .upsert(tokenPayload, { onConflict: 'user_id' });

      if (tokenError) throw tokenError;
    }
  } catch (err) {
    console.error('Auth callback persistence failed:', err);
    await supabase.auth.signOut();
    return NextResponse.redirect(
      new URL('/login?error=auth_failed', requestUrl.origin)
    );
  }

  return NextResponse.redirect(new URL(nextPath, requestUrl.origin));
}
