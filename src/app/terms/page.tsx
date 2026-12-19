import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: "Terms of Service · Mab's Place",
  description: "Terms of service for Mab's Place, a private household web app.",
};

export default function TermsPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12 text-ink">
      <article className="w-full max-w-2xl rounded-3xl border border-border-subtle bg-surface p-8 shadow-sm sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Mab&apos;s Place
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
          Terms of Service
        </h1>
        <p className="mt-1 text-xs text-ink-muted">
          Effective date: December 19, 2026
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-ink">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              Intended Audience
            </h2>
            <p className="text-ink-muted">
              Mab&apos;s Place is a private, personal household web application
              operated exclusively for its explicitly allowlisted household
              members. Unauthorized users may not access or attempt to use the
              application.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              Connected Services
            </h2>
            <p className="text-ink-muted">
              Optional integrations such as Google Calendar sync depend on your
              authorization and the availability of third-party APIs. You may
              disconnect Google access at any time from your Google Account
              security settings.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              Provided As-Is
            </h2>
            <p className="text-ink-muted">
              This personal household app is provided &ldquo;as is&rdquo;
              without warranties of any kind. Features may change over time as
              household needs evolve.
            </p>
          </section>
        </div>

        <nav className="mt-8 flex flex-wrap gap-4 border-t border-border-subtle pt-5 text-sm font-medium">
          <Link
            href="/login"
            className="text-sage-ink underline-offset-4 hover:underline dark:text-sage"
          >
            Back to Sign In
          </Link>
          <Link
            href="/privacy"
            className="text-ink-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Privacy Policy
          </Link>
        </nav>
      </article>
    </main>
  );
}
