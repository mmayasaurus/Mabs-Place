import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: "Privacy Policy · Mab's Place",
  description: "Privacy information for Mab's Place, a private household web app.",
};

export default function PrivacyPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-12 text-ink">
      <article className="w-full max-w-2xl rounded-3xl border border-border-subtle bg-surface p-8 shadow-sm sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
          Mab&apos;s Place
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
          Privacy Policy
        </h1>
        <p className="mt-1 text-xs text-ink-muted">
          Effective date: December 19, 2026
        </p>

        <div className="mt-6 space-y-5 text-sm leading-relaxed text-ink">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              Private Household App
            </h2>
            <p className="text-ink-muted">
              Mab&apos;s Place is a private two-person household web application.
              Access is strictly restricted to explicitly allowlisted Google
              accounts, and the app is not open to public sign-ups.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              How Google Data Is Used
            </h2>
            <p className="text-ink-muted">
              Mab&apos;s Place uses Google Sign-In to verify household member
              identity (basic profile information such as email address, display
              name, and profile picture) and requests the Google Calendar scope (
              <code className="rounded bg-canvas px-1.5 py-0.5 text-xs text-ink">
                https://www.googleapis.com/auth/calendar
              </code>
              ) solely to display, create, update, and sync shared household
              calendar events inside the app.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              Storage &amp; Protection
            </h2>
            <p className="text-ink-muted">
              Google OAuth access and refresh tokens are encrypted at rest and
              never exposed to client browsers. Household lists, messages,
              calendar records, and photos are stored exclusively for the
              allowlisted household members using authenticated database access
              controls and private object storage.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              No Sale or Third-Party Sharing
            </h2>
            <p className="text-ink-muted">
              Mab&apos;s Place does not sell, rent, advertise against, or share
              Google user data or household content with third-party advertisers,
              data brokers, or external users. Use of information received from
              Google APIs adheres to the Google API Services User Data Policy,
              including the Limited Use requirements.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              Revoking Access &amp; Deletion
            </h2>
            <p className="text-ink-muted">
              Household members may revoke Mab&apos;s Place&apos;s access to
              their Google account at any time via Google Account permissions
              settings and may remove or update stored household content directly
              inside the app.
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
            href="/terms"
            className="text-ink-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Terms of Service
          </Link>
        </nav>
      </article>
    </main>
  );
}
