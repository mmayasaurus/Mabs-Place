import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isEmailAllowed, parseAllowedEmails } from '@/lib/auth/allowlist';

const PUBLIC_EXACT_PATHS = new Set([
  '/login',
  '/privacy',
  '/terms',
  '/auth/callback',
  '/manifest.webmanifest',
  '/sw.js',
  '/favicon.ico',
  '/apple-touch-icon.png',
]);

const PUBLIC_PREFIX_PATHS = ['/icons/', '/images/', '/fonts/', '/_next/'];

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) return true;
  return PUBLIC_PREFIX_PATHS.some((prefix) => pathname.startsWith(prefix));
}

function copyCookies(source: NextResponse, target: NextResponse): NextResponse {
  for (const cookie of source.cookies.getAll()) {
    target.cookies.set(cookie);
  }
  return target;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { error: 'Authentication is not configured.' },
        { status: 503 }
      );
    }
    const configUrl = request.nextUrl.clone();
    configUrl.pathname = '/login';
    configUrl.search = '?error=config';
    return NextResponse.redirect(configUrl);
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({
          request: { headers: request.headers },
        });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  let userEmail: string | null = null;
  let hasVerifiedUser = false;

  if (typeof supabase.auth.getClaims === 'function') {
    const { data: claimsData, error: claimsError } =
      await supabase.auth.getClaims();
    if (!claimsError && claimsData?.claims) {
      const claims = claimsData.claims as Record<string, unknown>;
      if (typeof claims.sub === 'string' && claims.sub.length > 0) {
        hasVerifiedUser = true;
        userEmail = typeof claims.email === 'string' ? claims.email : null;
      }
    }
  } else {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      hasVerifiedUser = true;
      userEmail = user.email ?? null;
    }
  }

  if (!hasVerifiedUser) {
    if (pathname.startsWith('/api/')) {
      return copyCookies(
        response,
        NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      );
    }
    const loginUrl = request.nextUrl.clone();
    const nextPath = `${pathname}${request.nextUrl.search}`;
    loginUrl.pathname = '/login';
    loginUrl.search =
      nextPath && nextPath !== '/' && nextPath !== '/login'
        ? `?next=${encodeURIComponent(nextPath)}`
        : '';
    return copyCookies(response, NextResponse.redirect(loginUrl));
  }

  const allowedEmails = parseAllowedEmails(process.env.ALLOWED_EMAILS);
  if (!isEmailAllowed(userEmail, allowedEmails)) {
    await supabase.auth.signOut();

    if (pathname.startsWith('/api/')) {
      return copyCookies(
        response,
        NextResponse.json(
          { error: 'Unauthorized household account' },
          { status: 403 }
        )
      );
    }

    const unauthorizedUrl = request.nextUrl.clone();
    unauthorizedUrl.pathname = '/login';
    unauthorizedUrl.search = '?error=unauthorized';
    return copyCookies(response, NextResponse.redirect(unauthorizedUrl));
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!api/|_next/static|_next/image|icons/|images/|fonts/|sw\\.js|manifest\\.webmanifest|favicon\\.ico|apple-touch-icon\\.png).*)',
  ],
};
