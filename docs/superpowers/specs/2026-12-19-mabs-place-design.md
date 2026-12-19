# Mab's Place — Design Specification

**Date:** 2026-12-19  
**Users:** Maya & Sheridan (with mascot/cat Mabel)  
**Repository:** GitHub repo `Mabs-Place` (public during build, switched to private afterward)  
**Stack & Hosting:** Next.js (App Router, TypeScript, Tailwind CSS) on **Vercel** + **Supabase** (Postgres, Realtime, Google Auth, `pg_cron` + Edge Functions) + **Cloudflare R2** (private media/video/photo storage)

---

## 1. Intent & Why

Maya and Sheridan feel disorganized across everyday life and want one private, shared home base they can add to their iPhone Home Screens (and also use comfortably on desktop/iPad). **Mab's Place** has three core purposes:

1. **Calm daily organization** — Shared lists, to-dos, and a full-featured shared calendar with real push reminders so nothing falls through the cracks.
2. **Warmer, easier communication** — A private chat with photos, video clips, GIPHY GIFs, illustrated Mabel nudges, and always-accessible FaceTime/phone call buttons.
3. **Joy, connection, and lasting memories** — A playful, cozy shared space starring Mabel that helps them knock out **Places to Go** and **Bucket List** adventures together and preserve the memories they make along the way.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Installable **iPhone Home Screen Web App (PWA)** with standalone display mode, safe-area insets, instant web deploys, and real iOS 16.4+ Web Push notifications—plus responsive desktop/iPad layouts.
- Strictly private 2-person access locked exclusively to Maya's and Sheridan's Google accounts.
- Cute, cozy stylized aesthetic matching the premade icon set and bundled Lato fonts, with custom Mabel SVG illustrations across every screen and system-default Light/Dark mode with a per-device manual override toggle.
- Reliable **offline support** (especially checking off and adding grocery/list items in low-signal stores) with automatic sync upon reconnect.
- Ship a polished, genuinely daily-useful **Version 1** quickly, architected cleanly so **Phase 2** and **Phase 3** layer on without rewrites.

### Non-Goals
- Not a public or multi-household SaaS (no signup flow, teams, billing, or public profiles).
- Not a native iOS / TestFlight app (explicitly rejected to avoid TestFlight build expiration and review friction).
- No background GPS tracking or arbitrary-store driving geofencing (blocked by iOS PWA WebKit; addressed via in-app pin check-ins, Find My / Uber shortcuts, and an optional Phase 3 iPhone Shortcuts arrival webhook for saved regular stores).
- No custom payment processing (handled via one-tap shortcuts to Cash App and PayPal).

### Anti-Goals
- Feeling like a sterile corporate productivity tool instead of a warm, playful personal home.
- Cluttered default list screens where optional fields overwhelm the actual items.
- Delaying V1 launch by trying to build every phase before getting the app onto both phones.
- Locking personal photos, notes, and completed Bucket List memories in an unexportable silo.

---

## 3. Constraints & Existing Workspace Assets

- **Platform:** iOS Safari Home Screen PWA (Web Push via VAPID, Service Worker app-shell caching, IndexedDB offline store) + desktop/iPad browsers.
- **Cost:** $0/month across Vercel Hobby, Supabase Free, and Cloudflare R2 Free tiers.
- **Minute-level Push Cron:** Vercel Hobby only supports once-daily cron jobs; therefore exact-minute scheduled calendar reminder pushes run via **Supabase `pg_cron` (every minute)** invoking a **Supabase Edge Function** that dispatches Web Push (VAPID) notifications.
- **Media Storage (R2 in V1):** Because V1 supports video clips in chat (and Phase 2 adds Shared Photo Albums), binary media uploads go straight to private **Cloudflare R2** (10 GB free, zero egress fees, presigned URLs) behind a thin `StorageProvider` interface rather than Supabase's 1 GB free bucket. *(Planner call: cap chat video uploads at 50 MB per clip so mobile uploads remain fast and reliable; uses Maya's connected Cloudflare account unless she prefers a separate personal Cloudflare account.)*
- **Google OAuth Token Lifetime:** Personal Google Cloud OAuth consent screen runs in **Production** status (unverified, allowed up to 100 users) so Google Calendar refresh tokens do not expire after 7 days (Maya and Sheridan click through Google's one-time "Unverified app" screen once).
- **External APIs:**
  - **Google Calendar API** — Two-way sync, shared + primary calendar display, attendees, and RSVPs.
  - **TMDB API** (free key) — Automatic movie/TV search & auto-fill for Things to Watch.
  - **GIPHY API** (free key, server-proxied) — GIF search in Chat (stored as lightweight GIF URLs, zero R2 storage cost).
  - **OpenStreetMap / Nominatim** — Optional place lookup for Places to Go and Phase 2 photo reverse-geocoding.
- **Existing Workspace Assets (`<workspace-root>`):**
  - `icons/`: `app-icon-home-screen-180.png`, `app-icon-pwa-192.png`, `app-icon-pwa-512.png`, `app-icon-maskable-512.png`, `favicon-32.png`, `favicon.svg`
  - `fonts/`: Bundled Lato `.woff2` (`normal`, `medium`, `semibold`, `bold`, `normal-italic`)
  - `Mabel-Pics/`: 25 reference photos of Mabel (white short-haired cat, asymmetric black forehead bangs, pink inner ears, olive-green eyes `#A8B44A`, pink/black nose with small black beauty spot, black right hind leg sock with white toes, black-banded tail with white tip)
  - `Floor-Plan-For-Rooms-Labeled.pdf`: Labeled 1,045 sq ft apartment floor plan (Front Porch, Front Entry, Front Closet, Living Room, Dining Room, Bedroom + 2 Closets, Kitchen + Cabinet, Bathroom, Office + Closet, Back Entry) — used in Phase 2B.

---

## 4. Approaches Considered & Chosen

1. **Approach 1 (Chosen, upgraded with R2 for V1 media): Next.js on Vercel + Supabase + Cloudflare R2**
   - **Why chosen:** Fastest path to a polished V1 using Maya's existing personal Vercel account and empty Supabase (`Apps` org) account for Postgres, Realtime, Google Auth, and minute-level `pg_cron` pushes, paired with Cloudflare R2 (10 GB free) from day one specifically because Maya wants video clips in V1 chat and shared photo albums in Phase 2. Stays at $0/month.
   - **Vercel vs. Netlify:** Compared both (Maya also has a separate Netlify account). Chose Vercel for first-class Next.js App Router support, personal-email account separation, and generous Hobby build minutes during rapid early iteration.
2. **Approach 2: All-in-One Cloudflare (Workers + D1 + R2 + Durable Objects)**
   - **Tradeoffs:** Single dashboard and 10 GB R2, but requires building custom Google OAuth session handling and Durable Object WebSocket sync from scratch, slowing V1 delivery. Rejected.
3. **Approach 3: Vercel + Supabase Storage only (1 GB free)**
   - **Tradeoffs:** One fewer service upfront, but 1 GB fills rapidly once video clips are shared in chat. Upgraded to R2 in V1 once chat videos were confirmed.

---

## 5. System & Feature Design

### 5.1 Aesthetic, Theming & Mabel Illustrations
- **Theme Mode:** Defaults to device `prefers-color-scheme` on initial load; explicit toggle (System / Light / Dark) lets either user override independently per device/user, persisted locally (with zero light-flash on load) and synced to user preferences.
- **Palette:** Built directly from `icons/app-icon-pwa-512.png` and `icons/favicon.svg`:
  - **Light Mode:** Soft warm cream/linen surfaces, sage green (`#CBDCD7` / `#5F8575`), deep plum-charcoal ink (`#3A3540`), rosy blush (`#F2A7B5`), olive accent (`#A8B44A`).
  - **Dark Mode:** Deep warm plum-charcoal surfaces (`#1C1920`, `#26222C`) with muted sage and soft blush accents so white-furred Mabel SVG art stays crisp and warm without harsh white boxes.
- **Typography:** Self-hosted Lato `.woff2` weights from `fonts/`.
- **Mabel Illustrations:** Cohesive library of inline SVG illustrations matching `favicon.svg` stroke weight and palette and accurately depicting Mabel's real markings (asymmetric bangs, nose beauty spot, olive-green eyes, black right hind sock with white toes, black-banded tail with white tip). Used across every screen: Home greeting, empty list states, Bucket List completion celebration, chat nudges, calendar header, shortcuts dock, offline/syncing banner, and loading/error views.

### 5.2 Persistent Navigation & Always-Available Call Controls
- **Persistent Top Header / Menu Bar (all screens):**
  - App identity + compact status indicator (offline/syncing badge when relevant).
  - **Always-accessible Partner Call Controls:** One-tap **FaceTime Video** (`facetime://<partner>`), **FaceTime Audio** (`facetime-audio://<partner>`), and **Phone Call** (`tel:<partner>`) menu bar buttons targeting the other partner (each user's phone number / Apple ID email configured in Settings).
  - Quick **Light/Dark theme toggle** and **Settings** button.
- **Primary Navigation:**
  - **iPhone:** Fixed bottom tab bar with safe-area padding: **Home**, **Lists**, **Calendar**, **Chat**, **Shortcuts** (cleanly extensible in Phase 2/3 for Albums and Apartment Map).
  - **Desktop / iPad:** Left sidebar navigation + multi-column content layouts.

### 5.3 Auth & Household Security
- **Google Sign-In** via Supabase Auth, requesting Google Calendar scopes with offline refresh token stored securely server-side.
- Strict 2-email allowlist (`ALLOWED_EMAILS` env var + Postgres RLS helper function) blocking all other Google accounts at both application and database layers.
- All R2 media access uses authenticated Next.js API routes issuing short-lived presigned upload/read URLs (bucket stays 100% private).

### 5.4 Version 1 Modules

#### A. Home Dashboard (Bulletin Board + Personalized Full List Widgets)
- **Shared Bulletin Board:**
  - Editable, color-coded, pinnable **sticky notes**.
  - Shared **Countdowns** (upcoming trips, appointments, bucket list dates with days remaining).
  - Compact **Mabel Care Widget** — one-tap check-ins for *Fed*, *Litter*, and *Meds* showing who checked it and when, plus quick vet/care notes.
- **Per-User Pinned Full List Widgets:**
  - Maya and Sheridan each independently choose which lists appear as full interactive widgets on *their own* Home dashboard (and reorder them).
  - Initial defaults pinned: **Groceries**, **Things to Watch**, **Things to Do**.
  - **Places to Go**, **Bucket List**, and any user-created custom list can also be toggled on/off as a full Home widget per user. Underlying list data stays shared in real time.

#### B. Smart Typed Lists & Shared To-Dos
- **Built-in Smart Lists:**
  - **Groceries** (`grocery`): quantity, store/aisle category, staple/recurring toggle.
  - **Things to Watch** (`watch`): watch-by date, synopsis/description, poster image, runtime, streaming availability, trailer link, IMDb link — with **automatic TMDB search & auto-fill** when adding or editing a title.
  - **Things to Do** (`todo`): do-by date, location, estimated cost/time, links, notes, priority.
  - **Places to Go** (`place`): address/neighborhood, category (restaurant, park, day trip, museum, etc.), one-tap Apple Maps / Google Maps link, hours/website, *"been here"* stamp — with optional **OpenStreetMap/Nominatim place search auto-fill**.
  - **Bucket List** (`bucket`): priority/effort (*Dream Big / Easy Win*), target season or date, what's needed, status (*Idea → Planned → Done!*). Checking off a **Bucket List** or **Places to Go** item opens a joyful Mabel celebration prompt to attach photos and a short memory note (saved cleanly so Phase 2 automatically surfaces them in the **"Bucket List Memories"** album).
- **Custom Lists:** Create unlimited lists by picking a starting template (`basic`, `grocery`, `watch`, `todo`, `place`, `bucket`), name, icon/color, and optional Home widget pin.
- **Universal Optional Item Fields (all list types):**
  - Tag people: Maya, Sheridan, or Both.
  - Optional contextual date (*Do by*, *Watch by*, *Target date*) + **"Also add to Calendar"** toggle.
    - *(Planner call: one-way synced link from List Item → Calendar Event. Enabling it creates an all-day event on that date, optionally synced to Google Calendar; editing the item's title or date updates the linked calendar event; checking off the item cancels pending reminders on the event without erasing history; deleting the item prompts whether to remove the calendar event.)*
  - Freeform notes & links.
- **Interaction Model (Clean Default → Rich Detail → Edit Form):**
  - **Default view:** Clean, uncluttered full-screen list showing title, checkbox, and compact badges (person tag / date if present).
  - **Selecting an item:**
    - **Desktop / iPad:** Opens a side-by-side detail panel next to the list showing all populated type-specific fields, poster/links, calendar link, and an **Edit** button. Double-clicking or right-clicking an item jumps straight to Edit (or quick context menu).
    - **iPhone:** Tapping an item opens a smooth slide-up detail sheet over the list with all added details and an **Edit** button (long-press / swipe for quick Edit/Delete).
  - **Edit button:** Opens the customized form tailored to that list's type.
- **Cross-Device Tiebreaker Picker:**
  - Available on **Things to Watch**, **Things to Do**, **Places to Go**, and **Bucket List**.
  - Supports **Random Spin** and a **persisted cross-device *"One picks 3, the other chooses 1"*** flow: Partner A selects 3 candidates → saved to Supabase (`tiebreaker_sessions`) → Partner B receives a Web Push notification and sees a live banner on their phone to pick the winner → both see the winner celebration! Also works cleanly when sitting together / passing one phone.

#### C. Shared Calendar & Two-Way Google Calendar Sync
- **Views:** Month, Week, Day, and Agenda views with "Today" jump and quick create.
- **Google Calendar Sources & Visibility:**
  - Each user connects their Google account and selects which Google calendars to include in Mab's Place.
  - **Defaults enabled and visible to BOTH Maya & Sheridan:**
    1. Maya's **primary (default) Google Calendar**
    2. Sheridan's **primary (default) Google Calendar**
    3. Their existing **Shared Maya & Sheridan Google Calendar** (selected during setup)
  - Separate secondary calendars (e.g., private/work calendars) are excluded unless a user explicitly enables them.
  - *(Planner call: the other partner's primary Google Calendar is view-only in Mab's Place; creating/editing events in Mab's Place targets the Shared Calendar or Mab's Place native calendar, with attendees/invites supported when synced to Google.)*
- **Full Google Calendar-Parity Event Model:**
  - Title, start/end date & time, all-day toggle, timezone.
  - Recurrence rules (daily, weekly, monthly, yearly, custom RRULE; edit single occurrence vs. series).
  - Location (with map link), rich description/notes, color/category.
  - **Attendees & RSVP:** Invite Maya, Sheridan, and/or external guest emails, with **Going / Maybe / Declined / Awaiting** RSVP controls right in the event detail view.
    - *(Planner call: native Mab's-Place-only events support Maya & Sheridan RSVPs; inviting external email addresses automatically requires/enables Google Calendar sync so Google handles external email invites and RSVP tracking without opening public endpoints on the private app.)*
  - **Multiple Push Reminders** per event (e.g., 10 min, 1 hr, 1 day before, or custom).
  - **Links & Attachments:** *(Planner call: file attachments are stored privately in Cloudflare R2 and linked in the event description when synced to Google Calendar, avoiding extra Google Drive OAuth scopes.)*
- **Optional Export / Two-Way Sync to Google Calendar:**
  - Each event created in Mab's Place has an **"Export / Sync to Google Calendar"** toggle (default ON for shared events, toggleable per event, or exportable later).
  - When ON, writes/updates via Google Calendar API (preserving attendees, RSVPs, recurrence, location, description, reminders) so it displays and stays synced in Google Calendar too.
  - When OFF, lives natively in Mab's Place with full Maya/Sheridan RSVP, recurrence, and Web Push reminders.
- **Push Reminder Engine:**
  - Supabase `pg_cron` (1-minute schedule) invokes a Supabase Edge Function that sends Web Push (VAPID) reminders to subscribed devices.
  - *(Planner call: event reminders notify all non-declined household attendees by default, with per-user reminder customization and an explicit Settings toggle for **"Push reminders on Google-synced events"**—default ON—so either partner can silence duplicate alerts if they also keep Google Calendar's iOS alerts enabled.)*

#### D. Private Chat, Videos, GIPHY GIFs & One-Tap Mabel Nudges
- Real-time private two-person chat with timestamps and read state.
- **Attachments:**
  - **Photos** (client-side compressed, stored privately in R2, inline preview + lightbox).
  - **Video clips** (uploaded via presigned URL directly to R2 with upload progress, up to 50 MB per clip, inline HTML5 video player).
  - **Light files** (PDFs, itineraries, etc. stored in R2).
  - **GIPHY GIF Search:** Built-in GIF picker powered by server-proxied GIPHY API (renders inline without consuming R2 storage).
- **One-Tap Illustrated Mabel Nudges:** Quick tray of custom Mabel SVG stickers/prompts (*"Heading home"*, *"Need anything from the store?"*, *"Mabel is on my lap, send water"*, *"Thinking of you"*, *"Dinner ideas?"*) that post inline and push-notify.
- **Push Notifications:** *(Planner call: regular chat messages, Mabel nudges, Tiebreaker turns, list person-tags, and calendar reminders all send Web Push notifications, suppressed when the recipient is actively viewing the relevant screen, with per-category on/off toggles in Settings.)*

#### E. Quick-Launch Shortcuts Dock
- Clean, customizable grid of one-tap deep links for everyday shared apps: **Cash App** (pre-addressed to partner's `$cashtag`), **PayPal** (pre-addressed to partner's `paypal.me`), **Instacart**, **Uber**, **Lyft**, **Uber Eats**, **DoorDash**, and **Apple Find My**.
- Handles (`$cashtag`, `paypal.me`), tile order, and custom shortcut additions are editable in Settings.

#### F. Offline Support (V1)
- Service Worker caches the PWA app shell and static assets (icons, Lato fonts, Mabel SVGs).
- **IndexedDB local cache + offline mutation queue:**
  - **Readable offline:** All Lists & items, Bulletin Board, Mabel Care Log, Calendar, and recent Chat messages remain viewable with no signal.
  - **Writable offline:** Checking/unchecking list items, quick-adding list items, editing item details, and logging Mabel care check-ins work seamlessly offline (e.g., in grocery store dead zones), assign client-generated UUIDs, queue in IndexedDB, display a subtle cozy offline/syncing indicator, and reconcile automatically on reconnect (last-write-wins by timestamp).
  - *(Planner call: actions requiring live external services—TMDB search, GIPHY search, Google Calendar API write-back, and R2 video/photo uploads—show a clear "Waiting for connection" notice rather than failing silently.)*

---

## 5.5 Planned Phase 2 & Phase 3 Roadmap (Architected For From Day One)

- **Phase 2A — Shared Photo Albums:**
  - Dedicated albums (default **"Mabel"** and **"Bucket List Memories"** + unlimited custom albums) stored in R2.
  - Automatic client-side EXIF date & GPS extraction + Nominatim reverse-geocoding for one-tap location tagging.
  - Searchable **People Tags** (Maya, Sheridan, Mabel, plus arbitrary reusable tags for other friends/family) and **Location Tags** (optionally linked to Places to Go and Bucket List items).
- **Phase 2B — Interactive Apartment Map & Dinner/Meal Planner:**
  - Stylized interactive SVG map traced from `Floor-Plan-For-Rooms-Labeled.pdf` (Front Porch, Front Entry, Front Closet, Living Room, Dining Room, Bedroom + 2 Closets, Kitchen + Cabinet, Bathroom, Office + Closet, Back Entry) for room chores, home projects, and a *"where did we stash X?"* closet/cabinet storage locator.
  - Weekly **Dinner & Meal Planner** with saved favorite meals, *"what's for dinner?"* spinner, and one-tap *"send ingredients to Groceries."*
- **Phase 3 — Location Check-in, Store Webhook & Keepsake Archive Export:**
  - In-app *"Drop my pin / I'm here"* check-in card + active open-screen live pin sharing.
  - Authenticated webhook endpoint + 2-minute **iPhone Shortcuts** *"Arrive at [Store]"* setup guide that checks the Groceries list and pushes a notification with unchecked items.
  - One-click **Export Keepsake Archive** ZIP (all photos with metadata, completed Bucket List & Places memories, bulletin board pins, and chat highlights) so Maya and Sheridan permanently own a clean portable backup.

---

## 6. What's Left to the Builder

- Exact Postgres schema, migrations, indexes, RLS policies, and Supabase Realtime channel topology.
- Next.js App Router directory layout, API route contracts, server actions, and React component breakdown.
- IndexedDB schema, offline sync engine implementation, and Service Worker caching lifecycle.
- Exact CSS custom property tokens, responsive breakpoints, and animation timing.
- Web Push VAPID key generation, push subscription storage/cleanup, and iOS Home Screen install/notification onboarding prompt.
- Google Calendar API sync engine (token encryption, incremental sync / syncToken handling, RRULE expansion, RSVP write-back), TMDB proxy, GIPHY proxy, and R2 presigned URL utilities.
- GitHub repo initialization (`Mabs-Place`), Vercel project linking, Supabase project provisioning, and R2 bucket configuration.
