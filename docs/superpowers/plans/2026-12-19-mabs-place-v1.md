# Mab's Place (V1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy Version 1 of **Mab's Place**, a private two-person iPhone Home Screen PWA (and responsive desktop/iPad web app) for Maya and Sheridan featuring a personalized Home Dashboard & Bulletin Board, smart typed offline-capable Lists & To-Dos, cross-device Tiebreaker, two-way Google-Calendar-synced Shared Calendar with minute-level push reminders, Private Chat with videos/GIPHY/Mabel nudges, always-accessible FaceTime/Phone Call menu bar buttons, and a Quick-Launch Shortcuts Dock.

**Architecture:** Next.js App Router (TypeScript + Tailwind CSS) deployed on **Vercel** (Maya's personal Vercel account) backed by **Supabase** (`Apps` org: Postgres, Realtime, Google OAuth, minute-level `pg_cron` + Edge Functions) and private **Cloudflare R2** presigned object storage. A lightweight Service Worker + IndexedDB cache/mutation queue powers offline reads across the app and offline writes on lists and Mabel care check-ins, while preserving clean extension points for separate Phase 2 (Photo Albums, Interactive Apartment Map, Meal Planner) and Phase 3 (Location Check-in, Store Webhook, Keepsake Archive Export) plans.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript 5, Tailwind CSS v4, `@supabase/supabase-js` + `@supabase/ssr`, `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (Cloudflare R2), `idb` (IndexedDB), `rrule` (recurrence expansion), `web-push` (VAPID), `lucide-react`, Vitest + `@testing-library/react` + `fake-indexeddb`.

**Spec:** `docs/superpowers/specs/2026-12-19-mabs-place-design.md`

> **Phasing note (Scope Check):** This plan delivers **Version 1** completely and deployably. **Phase 2A** (Shared Photo Albums), **Phase 2B** (Interactive Apartment Map from `Floor-Plan-For-Rooms-Labeled.pdf` + Meal Planner), and **Phase 3** (Location Check-in, iPhone Shortcuts Store Webhook, Keepsake Archive ZIP Export) will each be planned and shipped as their own focused plans immediately on top of V1's schema and `StorageProvider`.

## Global Constraints

- **Two-person privacy:** Strictly locked to `ALLOWED_EMAILS` (Maya & Sheridan) via Google Sign-In at both Next.js middleware and Postgres RLS (`is_household_member()`).
- **Cost ceiling:** $0/month on Vercel Hobby, Supabase Free, and Cloudflare R2 Free tiers; exact-minute reminder cron MUST run via Supabase `pg_cron` + Edge Function (never Vercel Hobby Cron).
- **Platform:** Installable iOS 16.4+ Safari Home Screen PWA (standalone display mode, `env(safe-area-inset-*)`, Web Push via VAPID) + responsive desktop/iPad layouts.
- **Visual identity:** Reuse existing `icons/*` and bundled Lato `fonts/*.woff2`; Light/Dark mode defaults to `prefers-color-scheme` with per-device manual override and zero flash on load; Mabel SVG illustrations match `icons/favicon.svg` palette/stroke and Mabel's real markings (asymmetric black bangs, pink inner ears, olive-green eyes `#A8B44A`, pink/black nose + beauty spot, black right hind sock with white toes, black-banded tail with white tip).
- **Storage & uploads:** All binary uploads use private Cloudflare R2 presigned URLs via `StorageProvider` with a strict **50 MB** cap on video clips; GIPHY GIFs store lightweight URLs only.
- **Preserved workspace assets:** Never delete or overwrite `Mabel-Pics/`, `Floor-Plan-For-Rooms-Labeled.pdf`, `icons/`, or `fonts/`.
- **Clean V1 UX:** Default list views show uncluttered full-screen lists; item details appear in a side-by-side panel on desktop/iPad (double-click / right-click supported) or slide-up sheet on iPhone; persistent top header includes FaceTime Video, FaceTime Audio, and Phone Call buttons targeting the partner on every screen.

## Review Focus

1. **Unauthorized Google login & revoked calendar refresh token:** Signing in with any email outside `ALLOWED_EMAILS` must reject and sign out with zero data leaked; an expired/revoked Google refresh token must return a typed reconnect state without crashing calendar screens or deleting local events. *(Pinned in Tasks 2 & 7.)*
2. **Offline check-off conflict & duplicate queue replay:** Replaying the same queued offline grocery mutation twice on flaky reconnect must be idempotent (client UUID), and concurrent edits must reconcile cleanly via `updated_at` last-write-wins without losing items. *(Pinned in Task 3.)*
3. **DST recurrence boundaries & duplicate `pg_cron` reminder firing:** Weekly/daily recurring events spanning a DST spring-forward/fall-back transition must preserve local wall-clock time, and overlapping minute-level `pg_cron` ticks must never send the same reminder twice (`reminder_dispatches` unique constraint). *(Pinned in Tasks 7 & 8.)*
4. **Oversized (>50 MB) / disallowed uploads & offline external API calls:** Presign endpoints must reject files >50 MB or disallowed MIME types with `400`/`413` before signing; TMDB, GIPHY, and upload actions invoked offline must return a clean `"Waiting for connection"` UI state without unhandled promise rejections. *(Pinned in Tasks 2, 5, & 9.)*
5. **Personal calendar privacy & external invite guard:** Unselected secondary Google calendars must never be synced or returned; write attempts against the other partner's primary Google calendar must return `403`; adding an external guest email to an event must enforce `sync_to_google = true`. *(Pinned in Task 7.)*

---

## File Structure Map

```text
Mabs-Place/
├── docs/superpowers/
│   ├── specs/2026-12-19-mabs-place-design.md
│   └── plans/2026-12-19-mabs-place-v1.md
├── public/
│   ├── icons/                          # Copied from workspace icons/
│   ├── fonts/                          # Copied from workspace fonts/
│   └── sw.js                           # App-shell cache + Web Push receiver
├── supabase/
│   ├── migrations/
│   │   ├── 0001_initial_schema.sql     # All V1 tables, indexes, RLS, seed lists & shortcuts
│   │   └── 0002_reminder_cron.sql      # pg_cron 1-min schedule calling dispatch-reminders
│   └── functions/
│       └── dispatch-reminders/index.ts # Minute-level VAPID Web Push dispatcher
├── src/
│   ├── app/
│   │   ├── manifest.ts                 # PWA manifest using premade icons
│   │   ├── layout.tsx                  # Self-hosted Lato, no-flash theme script, providers
│   │   ├── globals.css                 # Light/Dark CSS custom properties + safe-area utils
│   │   ├── login/page.tsx              # Cozy Mabel Google Sign-In screen
│   │   ├── auth/callback/route.ts      # Supabase OAuth callback + encrypted Google token save
│   │   ├── (app)/
│   │   │   ├── layout.tsx              # Authenticated AppShell (call controls + nav + banners)
│   │   │   ├── page.tsx                # Home Dashboard (Bulletin Board + Mabel Care + Pinned Lists)
│   │   │   ├── lists/page.tsx          # Smart Typed Lists hub + list detail
│   │   │   ├── lists/[id]/page.tsx     # Dedicated full-screen list route
│   │   │   ├── calendar/page.tsx       # Month/Week/Day/Agenda Shared Calendar
│   │   │   ├── chat/page.tsx           # Private Chat + Videos + GIPHY + Mabel Nudges
│   │   │   ├── shortcuts/page.tsx      # Quick-Launch Shortcuts Dock
│   │   │   └── settings/page.tsx       # Theme, Partner Call/Pay Handles, Calendars, Push, Widgets
│   │   └── api/
│   │       ├── storage/presign/route.ts
│   │       ├── tmdb/search/route.ts
│   │       ├── places/search/route.ts
│   │       ├── giphy/search/route.ts
│   │       ├── tiebreaker/route.ts
│   │       ├── calendar/sync/route.ts
│   │       ├── calendar/events/route.ts
│   │       ├── calendar/rsvp/route.ts
│   │       ├── push/subscribe/route.ts
│   │       └── push/send/route.ts
│   ├── lib/
│   │   ├── types/domain.ts             # Shared domain types (ListType, PersonTag, RsvpStatus, etc.)
│   │   ├── theme.ts                    # System/Light/Dark resolution & no-flash inline script
│   │   ├── auth/allowlist.ts           # Strict 2-email check
│   │   ├── crypto/tokens.ts            # AES-256-GCM encryption for Google OAuth tokens
│   │   ├── supabase/client.ts          # Browser client
│   │   ├── supabase/server.ts          # Server SSR & service-role clients
│   │   ├── storage/r2.ts               # StorageProvider implementation for Cloudflare R2
│   │   ├── offline/db.ts               # IndexedDB schema (idb)
│   │   ├── offline/sync-engine.ts      # Offline cache reads + idempotent mutation queue
│   │   ├── offline/use-offline-sync.ts # React hook + online/syncing state
│   │   ├── lists/schemas.ts            # Type-specific metadata validators for all 6 list types
│   │   ├── lists/calendar-link.ts      # One-way List Item -> Calendar Event sync helper
│   │   ├── google/tokens.ts            # Refresh token exchange & revoked-token detection
│   │   ├── google/calendar-client.ts   # Google Calendar v3 read/write/RSVP client
│   │   ├── calendar/recurrence.ts      # DST-safe RRULE expansion & single-vs-series helper
│   │   ├── push/subscribe.ts           # Client VAPID subscription helper
│   │   ├── push/send-push.ts           # Server push sender w/ preference & presence gating
│   │   └── shortcuts/defaults.ts       # Default Cash App/PayPal/Uber/DoorDash/Find My builders
│   └── components/
│       ├── mabel/mabel-illustrations.tsx
│       ├── theme-provider.tsx
│       ├── layout/app-shell.tsx
│       ├── layout/partner-call-bar.tsx
│       ├── home/bulletin-board.tsx
│       ├── home/countdowns-widget.tsx
│       ├── home/mabel-care-widget.tsx
│       ├── home/pinned-list-widgets.tsx
│       ├── lists/list-screen.tsx
│       ├── lists/item-detail-panel.tsx
│       ├── lists/item-detail-sheet.tsx
│       ├── lists/item-edit-form.tsx
│       ├── lists/bucket-celebration-modal.tsx
│       ├── lists/tiebreaker-modal.tsx
│       ├── lists/tiebreaker-banner.tsx
│       ├── calendar/calendar-view.tsx
│       ├── calendar/event-modal.tsx
│       ├── chat/chat-thread.tsx
│       ├── chat/media-uploader.tsx
│       ├── chat/giphy-picker.tsx
│       ├── chat/nudge-tray.tsx
│       └── shortcuts/shortcuts-grid.tsx
└── tests/                              # Vitest unit & component tests mirroring src/
```

---

### Task 1: Project Bootstrap, Git/GitHub Repo (`Mabs-Place`), Assets, Theming, Mabel SVG Library & App Shell

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `.gitignore`, `.env.example`
- Create: `public/icons/*` (copied from `icons/`), `public/fonts/*` (copied from `fonts/`)
- Create: `src/app/manifest.ts`, `src/app/globals.css`, `src/app/layout.tsx`
- Create: `src/lib/types/domain.ts`, `src/lib/theme.ts`
- Create: `src/components/theme-provider.tsx`, `src/components/mabel/mabel-illustrations.tsx`
- Create: `src/components/layout/partner-call-bar.tsx`, `src/components/layout/app-shell.tsx`
- Test: `tests/lib/theme.test.ts`, `tests/components/partner-call-bar.test.tsx`, `tests/components/mabel-illustrations.test.tsx`

**Interfaces:**
- Produces in `src/lib/types/domain.ts`:
  - `export type ThemeMode = 'system' | 'light' | 'dark'`
  - `export type ListType = 'basic' | 'grocery' | 'watch' | 'todo' | 'place' | 'bucket'`
  - `export type PersonTag = 'maya' | 'sheridan' | 'both'`
  - `export type RsvpStatus = 'accepted' | 'tentative' | 'declined' | 'needsAction'`
  - `export type MabelMood = 'happy' | 'loaf' | 'peeking' | 'celebrating' | 'groceries' | 'popcorn' | 'sleepy' | 'offline' | 'nudge-home' | 'nudge-store' | 'nudge-lap' | 'nudge-love' | 'nudge-dinner'`
- Produces in `src/lib/theme.ts`:
  - `resolveTheme(mode: ThemeMode, systemPrefersDark: boolean): 'light' | 'dark'`
  - `getNoFlashThemeScript(): string`
- Produces in `src/components/mabel/mabel-illustrations.tsx`:
  - `MabelIllustration({ mood, size, className, label }: MabelIllustrationProps): JSX.Element`
- Produces in `src/components/layout/partner-call-bar.tsx`:
  - `buildCallHref(kind: 'facetime' | 'facetime-audio' | 'tel', handle: string | null): string | null`
  - `PartnerCallBar({ partnerName, phone, facetimeHandle }: PartnerCallBarProps): JSX.Element`
- Produces in `src/components/layout/app-shell.tsx`:
  - `AppShell({ children, partnerContact, offlineStatus }: AppShellProps): JSX.Element`

- [ ] **Step 1: Initialize git repo, scaffold Next.js + Vitest toolchain, and copy static assets**
  Initialize git in `<workspace-root>` (branch `main`), verify `.gitignore` (ignoring `.next/`, `node_modules/`, `.env*.local`, `.DS_Store`, `.superpowers/`, `Mabel-Pics/`, and `Floor-Plan-For-Rooms-Labeled.pdf` while keeping private local assets untouched on disk and tracking `docs/`, `icons/`, and `fonts/`), install Next.js 15, React 19, TypeScript, Tailwind CSS v4, `lucide-react`, `vitest`, `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, and `fake-indexeddb` via `pnpm`. Copy `icons/*` → `public/icons/` and `fonts/*` → `public/fonts/` without modifying originals. Create `.env.example` listing all required env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_EMAILS`, `TOKEN_ENCRYPTION_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `TMDB_API_KEY`, `GIPHY_API_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`).

- [ ] **Step 2: Write failing tests for Theme resolution, Mabel SVG markings, and Partner Call Bar**
  - `tests/lib/theme.test.ts`:
    - `test('resolveTheme respects system preference when mode is system')`: asserts `resolveTheme('system', true) === 'dark'` and `resolveTheme('system', false) === 'light'`.
    - `test('resolveTheme overrides system when explicitly set')`: asserts `resolveTheme('light', true) === 'light'` and `resolveTheme('dark', false) === 'dark'`.
  - `tests/components/partner-call-bar.test.tsx`:
    - `test('buildCallHref formats facetime, facetime-audio, and tel schemes cleanly')`: asserts `buildCallHref('facetime', 'sheridan@example.com') === 'facetime://sheridan@example.com'`, `buildCallHref('facetime-audio', '+1 555-0100') === 'facetime-audio://+15550100'`, `buildCallHref('tel', '(555) 010-2000') === 'tel:+15550102000'` (or stripped digits), and `null` when empty.
    - `test('PartnerCallBar renders accessible FaceTime Video, Audio, and Call controls')`: renders component and asserts all 3 links/buttons are present with accessible labels.
  - `tests/components/mabel-illustrations.test.tsx`:
    - `test('renders every MabelMood with accessible role and signature olive eyes #A8B44A')`: loops through all 13 `MabelMood` values, asserts `<svg role="img">` renders and includes Mabel's `#A8B44A` eye fill and `#2B2830` markings.

- [ ] **Step 3: Run tests to verify failure**
  Run: `pnpm vitest run tests/lib/theme.test.ts tests/components/partner-call-bar.test.tsx tests/components/mabel-illustrations.test.tsx`
  Expected: FAIL with module-not-found errors.

- [ ] **Step 4: Implement domain types, PWA manifest, Lato CSS tokens, ThemeProvider, Mabel SVG library, PartnerCallBar & AppShell**
  - Implement `src/lib/types/domain.ts` and `src/lib/theme.ts`.
  - Implement `src/app/manifest.ts` pointing to `/icons/app-icon-pwa-192.png`, `/icons/app-icon-pwa-512.png`, `/icons/app-icon-maskable-512.png`, `display: 'standalone'`, `theme_color: '#CBDCD7'`, `background_color: '#FAF7F2'`, `name: "Mab's Place"`.
  - Implement `src/app/globals.css` with `@font-face` rules for all 5 local Lato `.woff2` files and Light/Dark CSS variables anchored to `#CBDCD7`, `#5F8575`, `#3A3540`, `#F2A7B5`, `#A8B44A` (light) and `#1C1920`, `#26222C`, `#88B0A2`, `#F2A7B5` (dark).
  - Implement `src/components/theme-provider.tsx` (reads `localStorage['mabs-theme']`, listens to `matchMedia('(prefers-color-scheme: dark)')`, applies `.dark` class on `<html>`).
  - Implement `src/components/mabel/mabel-illustrations.tsx` matching `icons/favicon.svg` stroke `#3A3540` / dark-mode-safe contrast and Mabel's real markings (bangs, beauty spot, olive eyes `#A8B44A`, black right hind sock with white toes, black-banded white-tip tail) across all 13 moods.
  - Implement `src/components/layout/partner-call-bar.tsx` and `src/components/layout/app-shell.tsx` (top header with PartnerCallBar + theme toggle + offline badge + Settings; bottom nav on `<md` with `pb-[env(safe-area-inset-bottom)]`, left sidebar on `md+`).

- [ ] **Step 5: Run tests and typecheck to verify pass**
  Run: `pnpm vitest run && pnpm tsc --noEmit`
  Expected: All tests PASS, zero TypeScript errors.

- [ ] **Step 6: Commit & create public GitHub repo `Mabs-Place`**
  Commit initial spec, plan, and Task 1 bootstrap (`git commit -m "chore: bootstrap Mabs-Place PWA shell, theme system, and Mabel SVGs"`). (GitHub repo `Mabs-Place` is created `--public` during build; Maya will flip it to private afterward.)

---

### Task 2: Supabase Schema, Strict 2-Person Google Auth, Token Encryption & Cloudflare R2 Storage Adapter

**Files:**
- Create: `supabase/migrations/0001_initial_schema.sql`
- Create: `src/lib/auth/allowlist.ts`, `src/lib/crypto/tokens.ts`
- Create: `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `src/middleware.ts`
- Create: `src/app/login/page.tsx`, `src/app/auth/callback/route.ts`
- Create: `src/lib/storage/r2.ts`, `src/app/api/storage/presign/route.ts`
- Test: `tests/lib/allowlist.test.ts`, `tests/lib/tokens.test.ts`, `tests/api/presign.test.ts`

**Interfaces:**
- Consumes: `src/lib/types/domain.ts`, `MabelIllustration`
- Produces in `src/lib/auth/allowlist.ts`:
  - `parseAllowedEmails(envValue: string | undefined): string[]`
  - `isEmailAllowed(email: string | null | undefined, allowedEmails: string[]): boolean`
- Produces in `src/lib/crypto/tokens.ts`:
  - `encryptSecret(plaintext: string, keyHex: string): string`
  - `decryptSecret(ciphertext: string, keyHex: string): string`
- Produces in `src/lib/storage/r2.ts`:
  - `export interface StorageProvider { createPresignedUpload(input: PresignUploadInput): Promise<PresignedUpload>; createPresignedDownload(key: string): Promise<string>; deleteObject(key: string): Promise<void>; }`
  - `export const MAX_VIDEO_BYTES = 50 * 1024 * 1024`
  - `export const MAX_IMAGE_OR_FILE_BYTES = 15 * 1024 * 1024`
  - `validateUploadRequest(input: { mimeType: string; sizeBytes: number; kind: 'image' | 'video' | 'file' }): { ok: true } | { ok: false; status: 400 | 413; error: string }`

- [ ] **Step 1: Write failing tests (covering Review Focus #1 & #4)**
  - `tests/lib/allowlist.test.ts`:
    - `test('isEmailAllowed matches case-insensitively and rejects outsiders')`: asserts Maya's and Sheridan's emails pass regardless of case/whitespace; asserts `intruder@gmail.com`, `''`, and `null` return `false`.
  - `tests/lib/tokens.test.ts`:
    - `test('encryptSecret and decryptSecret round-trip with random IVs and reject tampered payloads')`: encrypts same token twice (asserts distinct ciphertexts), decrypts back identically, and asserts modified auth tag throws.
  - `tests/api/presign.test.ts`:
    - `test('validateUploadRequest rejects videos over 50 MB with 413')`: passes `50 * 1024 * 1024 + 1` bytes `video/mp4`, asserts `{ ok: false, status: 413 }`.
    - `test('validateUploadRequest rejects disallowed MIME types with 400')`: passes `application/x-msdownload`, asserts `{ ok: false, status: 400 }`.
    - `test('validateUploadRequest accepts valid image/webp, video/mp4, video/quicktime, and application/pdf')`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `pnpm vitest run tests/lib/allowlist.test.ts tests/lib/tokens.test.ts tests/api/presign.test.ts`
  Expected: FAIL with module-not-found errors.

- [ ] **Step 3: Write `supabase/migrations/0001_initial_schema.sql`**
  Define all V1 tables with UUID primary keys, `updated_at` triggers, `is_household_member()` RLS helper checking `lower(auth.jwt() ->> 'email')` against a `household_allowlist` table, strict RLS policies on every user-facing table (and zero client policies on `oauth_tokens` so only service-role accesses tokens), Supabase Realtime publication enabled on `bulletin_notes`, `countdowns`, `mabel_care_logs`, `lists`, `list_items`, `tiebreaker_sessions`, `calendar_events`, `event_attendees`, `chat_messages`, and seed rows for the 5 default lists (`Groceries`, `Things to Watch`, `Things to Do`, `Places to Go`, `Bucket List`) and 8 default shortcuts (`Cash App`, `PayPal`, `Instacart`, `Uber`, `Lyft`, `Uber Eats`, `DoorDash`, `Apple Find My`).

- [ ] **Step 4: Implement allowlist, token crypto, Supabase clients, Next.js middleware, Google Sign-In flow, and R2 `StorageProvider` + presign route**
  - `src/middleware.ts`: enforces Supabase session + `isEmailAllowed`; unauthorized authenticated users are immediately signed out and redirected to `/login?error=unauthorized`.
  - `src/app/login/page.tsx`: cozy Mabel sign-in screen initiating Google OAuth with `scopes: 'https://www.googleapis.com/auth/calendar'`, `queryParams: { access_type: 'offline', prompt: 'consent' }`.
  - `src/app/auth/callback/route.ts`: exchanges code, verifies `isEmailAllowed`, encrypts `provider_token` / `provider_refresh_token` via `encryptSecret` into `oauth_tokens` using service-role client, upserts `profiles`.
  - `src/lib/storage/r2.ts` & `src/app/api/storage/presign/route.ts`: authenticates household member, validates size/MIME via `validateUploadRequest`, issues short-lived presigned PUT/GET URLs scoped under `household/{kind}/{uuid}-{sanitizedName}`.

- [ ] **Step 5: Run tests and typecheck**
  Run: `pnpm vitest run && pnpm tsc --noEmit`
  Expected: All tests PASS, zero TypeScript errors.

- [ ] **Step 6: Commit**
  `git commit -m "feat: add Supabase schema, strict allowlist auth, token crypto, and R2 storage adapter"`

---

### Task 3: Offline-First Data Layer (IndexedDB Cache + Mutation Queue) & Service Worker

**Files:**
- Create: `public/sw.js`
- Create: `src/lib/offline/db.ts`, `src/lib/offline/sync-engine.ts`, `src/lib/offline/use-offline-sync.ts`
- Test: `tests/lib/sync-engine.test.ts`

**Interfaces:**
- Consumes: `src/lib/types/domain.ts`, `src/lib/supabase/client.ts`
- Produces in `src/lib/offline/db.ts`:
  - `export type CacheStoreName = 'lists' | 'list_items' | 'bulletin_notes' | 'countdowns' | 'mabel_care_logs' | 'calendar_events' | 'chat_messages'`
  - `openMabsDb(): Promise<IDBPDatabase>`
- Produces in `src/lib/offline/sync-engine.ts`:
  - `export interface OfflineMutation { id: string; entity: 'list_items' | 'mabel_care_logs'; op: 'upsert' | 'delete'; recordId: string; payload: Record<string, unknown>; clientUpdatedAt: string; attempts: number }`
  - `enqueueMutation(mutation: Omit<OfflineMutation, 'attempts'>): Promise<void>`
  - `flushQueue(executor: (m: OfflineMutation) => Promise<void>): Promise<{ flushed: number; failed: number }>`
  - `mergeByUpdatedAt<T extends { id: string; updated_at: string }>(local: T[], remote: T[]): T[]`
  - `writeCache<T extends { id: string }>(store: CacheStoreName, records: T[]): Promise<void>`
  - `readCache<T>(store: CacheStoreName): Promise<T[]>`
- Produces in `src/lib/offline/use-offline-sync.ts`:
  - `useOfflineSync(): { isOnline: boolean; pendingCount: number; isSyncing: boolean; triggerSync: () => Promise<void> }`

- [ ] **Step 1: Write failing tests (covering Review Focus #2)**
  - `tests/lib/sync-engine.test.ts` (using `fake-indexeddb/auto`):
    - `test('enqueueMutation deduplicates same recordId upsert by keeping newest payload and replays idempotently')`: queues two offline edits to the same grocery item UUID, flushes once, asserts executor ran with latest payload and queue is empty; re-running `flushQueue()` executes 0 times.
    - `test('mergeByUpdatedAt resolves concurrent offline check-off and online edit via last-write-wins without dropping either record')`: merges local offline check-off (newer `updated_at`) with stale server row and a brand-new server item, asserts local newer state wins AND new server item is preserved.
    - `test('flushQueue retains failed mutations when offline executor throws and retries on next flush')`.

- [ ] **Step 2: Run test to verify failure**
  Run: `pnpm vitest run tests/lib/sync-engine.test.ts`
  Expected: FAIL with module-not-found error.

- [ ] **Step 3: Implement Service Worker (`public/sw.js`) and IndexedDB offline sync engine**
  - `public/sw.js`: precaches `/manifest.webmanifest`, `/icons/*`, `/fonts/*`; network-first for navigation/API with cached shell fallback; handles `push` events (`showNotification` with icon `/icons/app-icon-pwa-192.png` and `data.url`) and `notificationclick` deep-link navigation.
  - `src/lib/offline/db.ts`, `src/lib/offline/sync-engine.ts`, `src/lib/offline/use-offline-sync.ts`: IndexedDB stores for all 7 readable caches + `mutation_queue`, online/offline window listeners, automatic flush on `online` and tab visibility restore, and cozy `"Offline — Mabel's saving your changes"` banner hook wired into `AppShell`.

- [ ] **Step 4: Run tests and typecheck**
  Run: `pnpm vitest run && pnpm tsc --noEmit`
  Expected: All tests PASS.

- [ ] **Step 5: Commit**
  `git commit -m "feat: add Service Worker and IndexedDB offline cache with idempotent mutation queue"`

---

### Task 4: Home Dashboard — Shared Bulletin Board, Countdowns, Mabel Care Widget & Personalized Pinned List Widgets

**Files:**
- Create: `src/components/home/bulletin-board.tsx`, `src/components/home/countdowns-widget.tsx`
- Create: `src/components/home/mabel-care-widget.tsx`, `src/components/home/pinned-list-widgets.tsx`
- Create: `src/app/(app)/page.tsx`
- Test: `tests/components/mabel-care-widget.test.tsx`, `tests/components/pinned-list-widgets.test.tsx`

**Interfaces:**
- Consumes: `AppShell`, `MabelIllustration`, `useOfflineSync`, `enqueueMutation`, `readCache`, `writeCache`
- Produces:
  - `computeDaysRemaining(targetDateIso: string, now?: Date): number` in `src/components/home/countdowns-widget.tsx`
  - `resolveUserWidgetOrder(savedListIds: string[] | null, allLists: ListRow[]): ListRow[]` in `src/components/home/pinned-list-widgets.tsx`

- [ ] **Step 1: Write failing tests**
  - `tests/components/pinned-list-widgets.test.tsx`:
    - `test('resolveUserWidgetOrder defaults to Groceries, Things to Watch, and Things to Do when user has no saved pins')`.
    - `test('resolveUserWidgetOrder honors per-user custom pin order including Bucket List or custom lists')`.
  - `tests/components/mabel-care-widget.test.tsx`:
    - `test('tapping Fed logs an offline-safe check-in immediately and shows timestamp + who logged it')`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `pnpm vitest run tests/components/pinned-list-widgets.test.tsx tests/components/mabel-care-widget.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement Bulletin Board, Countdowns, Mabel Care Widget, Pinned Full List Widgets, and Home page**
  - Bulletin Board: color-coded sticky notes (create, edit, pin/unpin, delete) synced via Supabase Realtime + cached in IndexedDB.
  - Countdowns: upcoming dates with days-remaining pills and cute icon/color.
  - Mabel Care Widget: one-tap *Fed*, *Litter*, *Meds* buttons + quick vet/care notes, writing optimistically via `enqueueMutation` so it works offline too.
  - Pinned Full List Widgets: renders each user's independently pinned lists (defaulting to Groceries, Things to Watch, Things to Do) as full interactive list widgets (quick-add, check-off, tap-to-inspect), plus a "Customize Home Widgets" drawer to toggle/reorder any built-in or custom list for *that* user's `profiles.dashboard_widget_order`.

- [ ] **Step 4: Run tests and typecheck**
  Run: `pnpm vitest run && pnpm tsc --noEmit`
  Expected: All tests PASS.

- [ ] **Step 5: Commit**
  `git commit -m "feat: build Home dashboard with bulletin board, Mabel care log, and per-user pinned list widgets"`

---

### Task 5: Smart Typed Lists, Clean List View + Detail Panel/Sheet, Custom Forms, TMDB/Nominatim Auto-Fill & Bucket List Celebration

**Files:**
- Create: `src/lib/lists/schemas.ts`, `src/lib/lists/calendar-link.ts`
- Create: `src/app/api/tmdb/search/route.ts`, `src/app/api/places/search/route.ts`
- Create: `src/components/lists/list-screen.tsx`, `src/components/lists/item-detail-panel.tsx`, `src/components/lists/item-detail-sheet.tsx`, `src/components/lists/item-edit-form.tsx`, `src/components/lists/bucket-celebration-modal.tsx`
- Create: `src/app/(app)/lists/page.tsx`, `src/app/(app)/lists/[id]/page.tsx`
- Test: `tests/lib/list-schemas.test.ts`, `tests/lib/calendar-link.test.ts`, `tests/api/tmdb-search.test.ts`, `tests/components/list-screen.test.tsx`

**Interfaces:**
- Consumes: `src/lib/types/domain.ts`, `StorageProvider`, `enqueueMutation`, `MabelIllustration`
- Produces in `src/lib/lists/schemas.ts`:
  - Typed metadata interfaces & normalizers for `grocery`, `watch`, `todo`, `place`, `bucket`, `basic`
  - `getDateLabelForListType(type: ListType): string` (`'Watch by'`, `'Do by'`, `'Target date'`, `'Needed by'`)
- Produces in `src/lib/lists/calendar-link.ts`:
  - `buildLinkedEventPayload(item: ListItemRow, listName: string): LinkedCalendarEventPayload`
  - `syncListItemToCalendar(item: ListItemRow, userId: string): Promise<string | null>`

- [ ] **Step 1: Write failing tests (covering Review Focus #4 offline external lookup)**
  - `tests/lib/list-schemas.test.ts`:
    - `test('normalizes Watch metadata including TMDB poster, trailerUrl, imdbUrl, streaming providers')`.
    - `test('getDateLabelForListType returns Watch by for watch and Do by for todo')`.
  - `tests/lib/calendar-link.test.ts`:
    - `test('buildLinkedEventPayload builds an all-day event on item.due_date with list name context')`.
    - `test('checking off a linked item marks pending reminders cancelled without deleting event history')`.
  - `tests/api/tmdb-search.test.ts`:
    - `test('maps TMDB search + details response into Watch metadata with IMDb & YouTube trailer links')`.
    - `test('handles network failure gracefully with typed offline/error response')`.
  - `tests/components/list-screen.test.tsx`:
    - `test('renders clean uncluttered rows by default and reveals detail panel with Edit button on item select')`.
    - `test('double-clicking or right-clicking an item opens the type-specific Edit form')`.
    - `test('checking off a Bucket List item triggers the Mabel celebration modal for memory note & photo')`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `pnpm vitest run tests/lib/list-schemas.test.ts tests/lib/calendar-link.test.ts tests/api/tmdb-search.test.ts tests/components/list-screen.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement schemas, calendar link helper, TMDB & Nominatim proxy routes, and full Smart Lists UI**
  - `/api/tmdb/search`: server-side proxy calling TMDB search + movie/tv details (`append_to_response=videos,external_ids,watch/providers`) returning clean poster, overview, runtime, IMDb link (`https://www.imdb.com/title/${imdb_id}`), YouTube trailer link, and US flatrate streaming providers.
  - `/api/places/search`: server-side proxy calling OpenStreetMap Nominatim with polite `User-Agent`, returning display name, neighborhood/address, coordinates, and Apple/Google Maps links.
  - `list-screen.tsx`: clean full-screen list rows (title, checkbox, compact person-tag & date chips) + list switcher + "New List" creator (picking template + optional Home pin).
  - Desktop/iPad (`md+`): selecting an item opens side-by-side `item-detail-panel.tsx` with **Edit** button; double-click and right-click jump to Edit / context actions.
  - iPhone (`<md`): tapping an item opens slide-up `item-detail-sheet.tsx` with **Edit** button.
  - `item-edit-form.tsx`: universal Maya/Sheridan/Both tag + contextual date + **"Also add to Calendar"** toggle + type-specific sections (with inline TMDB search box on `watch` and Nominatim search on `place`, showing *"Waiting for connection"* cleanly if offline!).
  - `bucket-celebration-modal.tsx`: joyful Mabel SVG celebrating completion of `bucket` or `place` items, letting users attach photos (uploaded to R2) and a memory note saved on the item.

- [ ] **Step 4: Run tests and typecheck**
  Run: `pnpm vitest run && pnpm tsc --noEmit`
  Expected: All tests PASS.

- [ ] **Step 5: Commit**
  `git commit -m "feat: add smart typed lists, detail drawer/sheet, TMDB & Nominatim auto-fill, and bucket list celebration"`

---

### Task 6: Cross-Device Tiebreaker Picker (Random Spin & "One Picks 3, Other Chooses 1")

**Files:**
- Create: `src/app/api/tiebreaker/route.ts`
- Create: `src/components/lists/tiebreaker-modal.tsx`, `src/components/lists/tiebreaker-banner.tsx`
- Modify: `src/components/lists/list-screen.tsx`, `src/components/layout/app-shell.tsx`
- Test: `tests/api/tiebreaker.test.ts`, `tests/components/tiebreaker-modal.test.tsx`

**Interfaces:**
- Consumes: `list_items`, `MabelIllustration`, `sendHouseholdPush` (stubbed until Task 8 wires VAPID, then connected seamlessly via interface)
- Produces:
  - `pickRandomItem<T>(items: T[], rng?: () => number): T | null`
  - `validatePickThreeCandidates(candidateIds: string[]): boolean` (requires 2–3 distinct unchecked items)

- [ ] **Step 1: Write failing tests**
  - `tests/api/tiebreaker.test.ts`:
    - `test('pickRandomItem returns deterministic item with injected rng and null on empty list')`.
    - `test('validatePickThreeCandidates enforces 2 to 3 unique item IDs')`.
  - `tests/components/tiebreaker-modal.test.tsx`:
    - `test('Partner A selects 3 candidates and creates awaiting_partner session; Partner B sees banner and picks final winner')`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `pnpm vitest run tests/api/tiebreaker.test.ts tests/components/tiebreaker-modal.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement Tiebreaker API, Modal, and Live Banner**
  - Available on `watch`, `todo`, `place`, and `bucket` lists.
  - Supports **Random Spin** (instant animated Mabel spin) and **Persisted "One Picks 3, Other Chooses 1"** (`tiebreaker_sessions` synced via Supabase Realtime + live top banner in `AppShell` when it's your turn to pick, plus an instant "Pass the Phone" mode toggle in the same modal).

- [ ] **Step 4: Run tests and typecheck**
  Run: `pnpm vitest run && pnpm tsc --noEmit`
  Expected: All tests PASS.

- [ ] **Step 5: Commit**
  `git commit -m "feat: add cross-device Tiebreaker picker with random spin and pick-3 handoff"`

---

### Task 7: Shared Calendar, Full Google Calendar Parity & Two-Way Google Calendar Sync

**Files:**
- Create: `src/lib/google/tokens.ts`, `src/lib/google/calendar-client.ts`, `src/lib/calendar/recurrence.ts`
- Create: `src/app/api/calendar/sync/route.ts`, `src/app/api/calendar/events/route.ts`, `src/app/api/calendar/rsvp/route.ts`
- Create: `src/components/calendar/calendar-view.tsx`, `src/components/calendar/event-modal.tsx`
- Create: `src/app/(app)/calendar/page.tsx`
- Test: `tests/lib/recurrence.test.ts`, `tests/api/calendar-sync.test.ts`, `tests/api/calendar-events.test.ts`

**Interfaces:**
- Consumes: `encryptSecret`/`decryptSecret`, `StorageProvider`, `MabelIllustration`, `readCache`/`writeCache`
- Produces in `src/lib/calendar/recurrence.ts`:
  - `expandRecurrence(event: CalendarEventRow, windowStart: Date, windowEnd: Date): CalendarOccurrence[]`
- Produces in `src/lib/google/tokens.ts`:
  - `getValidGoogleAccessToken(userId: string): Promise<{ ok: true; accessToken: string } | { ok: false; code: 'NEEDS_RECONNECT' }>`
- Produces in `src/lib/google/calendar-client.ts`:
  - `listUserCalendars(accessToken: string): Promise<GoogleCalendarSummary[]>`
  - `syncCalendarEvents(accessToken: string, calendarId: string, syncToken?: string): Promise<GoogleSyncBatch>`
  - `upsertGoogleEvent(accessToken: string, calendarId: string, event: CalendarEventPayload): Promise<GoogleEventResponse>`
  - `updateGoogleRsvp(accessToken: string, calendarId: string, googleEventId: string, attendeeEmail: string, status: RsvpStatus): Promise<void>`

- [ ] **Step 1: Write failing tests (covering Review Focus #1, #3, #5)**
  - `tests/lib/recurrence.test.ts`:
    - `test('expandRecurrence preserves local wall-clock hour across America/New_York DST spring-forward and fall-back')`.
  - `tests/api/calendar-sync.test.ts`:
    - `test('returns NEEDS_RECONNECT cleanly without deleting cached events when Google refresh token is revoked (invalid_grant)')`.
    - `test('filters out unselected secondary Google calendars so only primary + selected shared calendar are persisted')`.
  - `tests/api/calendar-events.test.ts`:
    - `test('rejects write/edit attempts against the other partner primary Google calendar with 403')`.
    - `test('forces sync_to_google = true when external guest emails are included')`.
    - `test('appends private R2 attachment links cleanly into Google event description without requesting Drive scope')`.
    - `test('updates RSVP status (accepted/tentative/declined) for both native and Google-synced events')`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `pnpm vitest run tests/lib/recurrence.test.ts tests/api/calendar-sync.test.ts tests/api/calendar-events.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement Google Calendar token manager, sync client, DST-safe RRULE expansion, API routes & Calendar UI**
  - Default calendar sources per user: own `primary` calendar (visible to both Maya & Sheridan; read-only for other partner) + selected Shared Maya & Sheridan calendar. Other secondary calendars stay hidden unless explicitly enabled in Settings.
  - `calendar-view.tsx`: Month, Week, Day, and Agenda views with "Today" button, calendar source filter pills (Shared / Maya / Sheridan / Mab's Place), and offline cached read fallback.
  - `event-modal.tsx`: Full Google Calendar parity form — title, start/end date & time, all-day toggle, timezone, recurrence builder (daily/weekly/monthly/yearly/custom RRULE + edit single occurrence vs. series), location + map link, description, color/category, **Attendees + Going/Maybe/Declined/Awaiting RSVP controls**, multiple push reminder offsets, R2 file attachments, and **"Export / Sync to Google Calendar"** toggle (auto-locked ON if external email guests are added).

- [ ] **Step 4: Run tests and typecheck**
  Run: `pnpm vitest run && pnpm tsc --noEmit`
  Expected: All tests PASS.

- [ ] **Step 5: Commit**
  `git commit -m "feat: add full-featured shared calendar with two-way Google Calendar sync, RRULEs, and RSVPs"`

---

### Task 8: Web Push Notifications & Minute-Level Supabase `pg_cron` Reminder Engine

**Files:**
- Create: `src/lib/push/subscribe.ts`, `src/lib/push/send-push.ts`
- Create: `src/app/api/push/subscribe/route.ts`, `src/app/api/push/send/route.ts`
- Create: `supabase/functions/dispatch-reminders/index.ts`, `supabase/migrations/0002_reminder_cron.sql`
- Modify: `src/app/api/tiebreaker/route.ts`, `src/lib/lists/calendar-link.ts` (wire live push calls)
- Test: `tests/lib/send-push.test.ts`, `tests/functions/dispatch-reminders.test.ts`

**Interfaces:**
- Consumes: `push_subscriptions`, `calendar_events`, `event_attendees`, `reminder_dispatches`, `expandRecurrence`
- Produces in `src/lib/push/send-push.ts`:
  - `export type PushCategory = 'chat' | 'nudge' | 'calendar' | 'list_tag' | 'tiebreaker'`
  - `shouldSendPushForUser(prefs: NotificationPrefs, category: PushCategory, isGoogleSyncedEvent?: boolean, isUserActiveOnScreen?: boolean): boolean`
  - `sendHouseholdPush(input: PushPayloadInput): Promise<{ sent: number; pruned: number }>`
- Produces in `supabase/functions/dispatch-reminders/index.ts`:
  - `findDueReminders(events: CalendarEventRow[], now: Date, alreadyDispatchedKeys: Set<string>): DueReminder[]`

- [ ] **Step 1: Write failing tests (covering Review Focus #3)**
  - `tests/lib/send-push.test.ts`:
    - `test('shouldSendPushForUser suppresses push when category disabled, active on screen, or Google-synced reminder toggle is off')`.
    - `test('sendHouseholdPush prunes 410 Gone expired subscriptions cleanly')`.
  - `tests/functions/dispatch-reminders.test.ts`:
    - `test('findDueReminders fires exactly once inside the 1-minute window and skips reminders already in reminder_dispatches')`.
    - `test('findDueReminders skips attendees whose rsvp_status is declined')`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `pnpm vitest run tests/lib/send-push.test.ts tests/functions/dispatch-reminders.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement client push onboarding, VAPID sender, and Supabase `pg_cron` Edge Function**
  - Client helper detects iOS Safari non-standalone mode and shows a cute Mabel tip ("Tap Share → Add to Home Screen to unlock iPhone push notifications!"), then subscribes via `registration.pushManager.subscribe` with `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
  - `supabase/migrations/0002_reminder_cron.sql`: enables `pg_cron` + `pg_net` and schedules `* * * * *` HTTP POST (with secret header) to the `dispatch-reminders` Edge Function.
  - `dispatch-reminders/index.ts`: computes due occurrences for the current minute, filters declined attendees and user `push_google_synced_reminders` prefs, inserts into `reminder_dispatches` (unique constraint on `(event_id, occurrence_start, user_id, offset_minutes)` guaranteeing zero duplicate sends), and dispatches Web Push.

- [ ] **Step 4: Run tests and typecheck**
  Run: `pnpm vitest run && pnpm tsc --noEmit`
  Expected: All tests PASS.

- [ ] **Step 5: Commit**
  `git commit -m "feat: add VAPID Web Push notifications and minute-level Supabase pg_cron reminder dispatcher"`

---

### Task 9: Private Chat, Videos, Photos, Light Files, GIPHY Search & Illustrated Mabel Nudges

**Files:**
- Create: `src/app/api/giphy/search/route.ts`
- Create: `src/components/chat/chat-thread.tsx`, `src/components/chat/media-uploader.tsx`, `src/components/chat/giphy-picker.tsx`, `src/components/chat/nudge-tray.tsx`
- Create: `src/app/(app)/chat/page.tsx`
- Test: `tests/api/giphy-search.test.ts`, `tests/components/chat-composer.test.tsx`

**Interfaces:**
- Consumes: `StorageProvider` (`/api/storage/presign`), `MabelIllustration`, `sendHouseholdPush`, `readCache`/`writeCache`, `useOfflineSync`
- Produces in `src/components/chat/nudge-tray.tsx`:
  - `export const MABEL_NUDGES: readonly { key: string; mood: MabelMood; label: string; message: string }[]`

- [ ] **Step 1: Write failing tests (covering Review Focus #4)**
  - `tests/api/giphy-search.test.ts`:
    - `test('normalizes GIPHY search results into lightweight preview + full GIF URLs without exposing API key')`.
  - `tests/components/chat-composer.test.tsx`:
    - `test('rejects video file over 50 MB immediately with friendly error message before calling presign API')`.
    - `test('shows Waiting for connection notice when GIPHY search or media upload is attempted while offline')`.
    - `test('clicking a Mabel Nudge posts an illustrated nudge message and triggers push notification')`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `pnpm vitest run tests/api/giphy-search.test.ts tests/components/chat-composer.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement GIPHY proxy, Media Uploader (compressed photos, 50 MB videos w/ progress, PDFs), Mabel Nudges Tray & Real-Time Chat Screen**
  - `chat-thread.tsx`: live two-person thread via Supabase Realtime, read receipts (`read_at`), inline photo lightbox, inline HTML5 `<video controls playsInline>` player, PDF download card, animated GIF bubble, and Mabel Nudge bubble; cached in IndexedDB for offline reading.
  - `media-uploader.tsx`: Canvas compression (`max 1600px`, WebP/JPEG) for images; direct presigned PUT upload with `XMLHttpRequest` progress bar for videos (strict 50 MB check).
  - `giphy-picker.tsx`: trending + debounced search via `/api/giphy/search`.
  - `nudge-tray.tsx`: one-tap Mabel illustrated nudges (*Heading home*, *Need anything from the store?*, *Mabel is on my lap, send water*, *Thinking of you*, *Dinner ideas?*).

- [ ] **Step 4: Run tests and typecheck**
  Run: `pnpm vitest run && pnpm tsc --noEmit`
  Expected: All tests PASS.

- [ ] **Step 5: Commit**
  `git commit -m "feat: add private chat with R2 videos/photos, GIPHY picker, and illustrated Mabel nudges"`

---

### Task 10: Quick-Launch Shortcuts Dock, Settings Hub & Production Deployment (Vercel + Supabase + R2)

**Files:**
- Create: `src/lib/shortcuts/defaults.ts`
- Create: `src/components/shortcuts/shortcuts-grid.tsx`, `src/app/(app)/shortcuts/page.tsx`
- Create: `src/app/(app)/settings/page.tsx`
- Test: `tests/lib/shortcuts.test.ts`, `tests/components/shortcuts-grid.test.tsx`

**Interfaces:**
- Consumes: `ThemeProvider`, `PartnerCallBar`, `useOfflineSync`, `subscribeToPush`
- Produces in `src/lib/shortcuts/defaults.ts`:
  - `resolveShortcutUrl(template: string, partnerHandles: { cashapp?: string | null; paypal?: string | null }): string`

- [ ] **Step 1: Write failing tests**
  - `tests/lib/shortcuts.test.ts`:
    - `test('resolveShortcutUrl builds pre-addressed Cash App and PayPal partner links and falls back cleanly when handle unset')`.
    - `test('includes all 8 default shortcuts: Cash App, PayPal, Instacart, Uber, Lyft, Uber Eats, DoorDash, Apple Find My')`.
  - `tests/components/shortcuts-grid.test.tsx`:
    - `test('renders customizable shortcut grid and opens Add/Edit Shortcut controls')`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `pnpm vitest run tests/lib/shortcuts.test.ts tests/components/shortcuts-grid.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Implement Quick-Launch Shortcuts Dock & Settings Hub**
  - `shortcuts-grid.tsx`: cozy tactile icon tiles for Cash App, PayPal, Instacart, Uber, Lyft, Uber Eats, DoorDash, and Apple Find My + add/edit/reorder custom shortcuts.
  - `settings/page.tsx`:
    - Appearance (System / Light / Dark override)
    - Partner Contact & Payment Handles (Phone number, FaceTime Apple ID/phone, Cash App `$cashtag`, PayPal `paypal.me`)
    - Google Calendar Sources (checkbox picker defaulting to primary + shared Maya & Sheridan calendar; manual "Sync Now" & "Reconnect Google Calendar" button)
    - Notifications (iOS Home Screen install helper, Enable Push toggle, per-category toggles: Chat, Mabel Nudges, Calendar, **Push reminders for Google-synced events**, List Tags, Tiebreaker)
    - Home Dashboard Widgets (toggle & reorder pinned lists for this user)
    - Offline Cache status & "Sync Pending Changes Now" button

- [ ] **Step 4: Run full verification suite**
  Run: `pnpm vitest run && pnpm tsc --noEmit && pnpm build`
  Expected: All unit & component tests PASS, zero TypeScript errors, production Next.js build succeeds cleanly.

- [ ] **Step 5: Provision Supabase, Cloudflare R2, and Vercel & Deploy**
  - Provision Supabase project `mabs-place` in org `Apps` via Supabase MCP, apply `0001_initial_schema.sql` & `0002_reminder_cron.sql`, deploy `dispatch-reminders` Edge Function.
  - Create private Cloudflare R2 bucket `mabs-place-media` with CORS allowing the Vercel production origin.
  - Generate VAPID keypair and 32-byte `TOKEN_ENCRYPTION_KEY`.
  - Create Vercel project `mabs-place` linked to GitHub repo `Mabs-Place`, configure all ready env vars, trigger initial deployment, and give Maya a tiny 3-key checklist (Google Cloud OAuth Client ID/Secret with exact callback URL, TMDB API key, GIPHY API key, plus Sheridan's email for `ALLOWED_EMAILS`) to paste in Vercel so live OAuth/TMDB/GIPHY activate immediately.

- [ ] **Step 6: Final commit & push**
  `git push origin main` and confirm Vercel production URL responds HTTP 200 on `/login` and `/manifest.webmanifest`.
