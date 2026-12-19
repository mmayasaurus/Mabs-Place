'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { MabelIllustration } from '@/components/mabel/mabel-illustrations';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized:
    "Mabel only lets household accounts inside. Please sign in with Maya's or Sheridan's Google account.",
  auth_failed:
    "Hmm, that sign-in didn't finish properly. Please try again in a moment.",
  config:
    "Mab's Place isn't fully configured yet. Double-check the environment settings and try again.",
};

function LoginContent() {
  const searchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const errorCode = searchParams.get('error');
  const errorMessage =
    localError ?? (errorCode ? ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.auth_failed : null);

  async function handleGoogleSignIn() {
    setIsLoading(true);
    setLocalError(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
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
      <section className="w-full max-w-md rounded-3xl border border-border-subtle bg-surface p-8 text-center shadow-sm">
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
          Maya and Sheridan&apos;s cozy private home base for shared lists,
          calendar, and chat.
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
          <span>
            {isLoading ? 'Opening Google Sign-In…' : 'Sign in with Google'}
          </span>
        </button>

        <p className="mt-4 text-xs text-ink-muted">
          Private household access only. Signing in also links your Google
          Calendar.
        </p>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
          <div className="w-full max-w-md rounded-3xl border border-border-subtle bg-surface p-8 text-center shadow-sm">
            <div className="mx-auto mb-3 flex justify-center">
              <MabelIllustration mood="sleepy" size={120} />
            </div>
            <p className="text-sm text-ink-muted">Warming up Mab&apos;s Place…</p>
          </div>
        </main>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
