'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized:
    "Household accounts only. Please sign in with Maya's or Sheridan's Google account.",
  auth_failed:
    "Sign-in didn't finish properly. Please try again in a moment.",
  config:
    "Mab's Place isn't fully configured yet. Double-check the environment settings and try again.",
};

function LoginContent() {
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const errorCode = searchParams.get('error');
  const rawNext = searchParams.get('next');
  const safeNext =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//')
      ? rawNext
      : null;
  const errorMessage =
    localError ?? (errorCode ? ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.auth_failed : null);

  async function handleGoogleSignIn() {
    setIsLoading(true);
    setLocalError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const callbackUrl = safeNext
        ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`
        : `${window.location.origin}/auth/callback`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callbackUrl,
          scopes: 'https://www.googleapis.com/auth/calendar',
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error) {
        setLocalError(ERROR_MESSAGES.auth_failed);
        setIsLoading(false);
      }
    } catch {
      setLocalError(ERROR_MESSAGES.config);
      setIsLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
      <section className="vine-box w-full max-w-md rounded-3xl bg-surface p-7 text-center shadow-sm sm:p-8">
        <div className="mx-auto mb-3 flex justify-center">
          <MabelIllustration
            mood={errorMessage ? 'peeking' : 'happy'}
            size={140}
            label={
              errorMessage
                ? 'Mabel peeking carefully at the door'
                : 'Mabel welcoming you home'
            }
          />
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Mab&apos;s Place
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Private app for Maya and Sheridan — shared lists, calendar, chat, and
          tools.
        </p>

        {errorMessage ? (
          <div
            role="alert"
            className="mt-5 rounded-2xl border border-blush bg-blush-soft px-4 py-3 text-left text-sm leading-snug text-ink"
          >
            {errorMessage}
          </div>
        ) : null}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isLoading}
          className="mt-6 flex w-full items-center justify-center gap-3 rounded-2xl bg-sage-ink px-5 py-3.5 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage-ink disabled:cursor-not-allowed disabled:opacity-60 dark:bg-sage dark:text-canvas dark:hover:bg-sage-ink dark:focus-visible:outline-sage"
        >
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white">
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
          </span>
          <span>
            {isLoading ? 'Opening Google Sign-In…' : 'Continue with Google'}
          </span>
        </button>

        <p className="mt-4 text-xs text-ink-muted">
          Private household access only. Signing in also links your Google
          Calendar.
        </p>

        <footer className="mt-5 flex items-center justify-center gap-3 border-t border-border-subtle pt-4 text-xs text-ink-muted">
          <Link
            href="/privacy"
            className="font-medium underline-offset-2 hover:text-ink hover:underline"
          >
            Privacy Policy
          </Link>
          <span aria-hidden="true">·</span>
          <Link
            href="/terms"
            className="font-medium underline-offset-2 hover:text-ink hover:underline"
          >
            Terms of Service
          </Link>
        </footer>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
          <div className="vine-box w-full max-w-md rounded-3xl bg-surface p-7 text-center shadow-sm sm:p-8">
            <div className="mx-auto mb-3 flex justify-center">
              <MabelIllustration mood="sleepy" size={120} />
            </div>
            <p className="text-sm text-ink-muted">Loading Mab&apos;s Place…</p>
          </div>
        </main>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
