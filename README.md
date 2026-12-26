# RWA Sewa

**Apki society, hamari seva.**

RWA Sewa is one platform that combines **society/RWA management** and **resident services**,
built from the founder's original idea — see [`docs/ORIGINAL_IDEA.md`](docs/ORIGINAL_IDEA.md)
and how every point maps into the product in [`docs/PRODUCT_SPEC.md`](docs/PRODUCT_SPEC.md).

One platform, experiences for: **RWA committee · flat owners · tenants/occupants · flat managers ·
property dealers · gig workers · service providers** — plus a virtual cybercafé (print & deliver).

- **For RWAs** — flat registry (ownership/tenants/vacancy), dues + receipts + reminders, parking passes, duty roster, notices, gate visitors
- **For owners & tenants** — complaints (electrical, plumbing, civil, cleaning, lift, nuisance), rent/deposit tracking, verification docs, reports, suggestion box, daily-needs services
- **For gig workers & providers** — job feed, duty updates, tips, ratings, direct bookings across societies

> Name finalized: **RWA Sewa**

## Project status — full-stack scaffold (v0.3)

A runnable foundation, ready to extend — not yet a production launch.

| Layer | Tech | Where |
|---|---|---|
| Frontend | React 18 + Vite | `client/` |
| Backend API | Node + Express (REST) | `server/` |
| Database (now) | JSON file store with seed data (`server/data/seed.json`) | `server/db.js` |
| Database (next) | Supabase / Postgres — see [`docs/DATABASE.md`](docs/DATABASE.md) | — |

## Run locally

```bash
npm run install:all   # installs root + server + client deps
npm run build         # build the frontend into client/dist
npm start             # server on :4000 serves API + built frontend
```

Or for development with hot-reload:

```bash
npm run dev           # starts the API (:4000) and Vite (:5173) together
```

You can also run `npm run dev:server` and `npm run dev:client` in separate terminals.
Vite proxies `/api` to port 4000.

Open http://localhost:4000 (production build) or http://localhost:5173 (dev).

## API

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Liveness + version |
| GET | `/api/stats` | Dashboard counters + society info |
| GET/POST/PATCH/DELETE | `/api/complaints` | Resident complaints |
| GET/POST/DELETE | `/api/notices` | RWA notice board |
| GET/POST | `/api/services` | Service providers |
| GET/POST/PATCH | `/api/bookings` | Service bookings |
| GET/POST/PATCH | `/api/visitors` | Gate / visitor passes |

Full design: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · Database plan: [`docs/DATABASE.md`](docs/DATABASE.md) · Roadmap: [`docs/ROADMAP.md`](docs/ROADMAP.md)

## Demo experience

The app ships with a demo society — *Green Valley Heights, Dwarka, Delhi* — and seed complaints,
notices, providers, a booking, visitors, a flat registry (incl. all 3 vacant states), a dues ledger
with receipts, and suggestions. Everything you click (raise a complaint, post a notice as RWA Admin,
book a provider, pre-intimate a visitor, add a flat, mark a due paid → receipt issued) is saved by
the API to `server/data/db.json` (git-ignored; delete it to reseed).

Switch the **Viewing as** role at the top — Resident / RWA Admin / Service Provider — to see the
actions each role gets. Real login/auth is the next milestone (see roadmap).

SEO and the public landing page: see [`docs/SEO.md`](docs/SEO.md). The original dashboard lives at `/app` and the public website is also available at `/welcome`.

## Mobile resident app (installable PWA)

- Open `/` or `/mobile` for the mobile-first resident experience. It also works on desktop and can be installed from a supported browser’s menu or the **Install app** button.
- The anonymous resident demo includes society notices, separate dues and receipts, owner properties (Main property, Modify and Add), property/date requests and 24-hour reminders, family requests, complaints (with optional photo/GPS), service bookings and visitor passes. Demo changes are stored only in the current browser; **no real money is charged**. Use **Profile → Reset demo data** to start over.
- Signed-in residents use the existing role-scoped API for their own society and flat. Owners and approved family members can open dues and receipts; tenants cannot. When the committee configures a society UPI ID, owners can open a UPI app to pay. The RWA office confirms the payment and issues the receipt; the app does not verify transactions itself.
- The production build caches the mobile shell and static assets for offline reopening. API responses and session data are not cached by the service worker.
- The original public website remains at `/welcome`; the existing full dashboard remains at `/app`.
- The branch workflow `.github/workflows/mobile-demo-pages.yml` builds the anonymous demo for GitHub Pages at `/rwa/mobile/`. It does not use a backend or process real payments.

## Android APK

The Android app uses Capacitor and bundles the resident demo, so it opens without signing in and works offline. It is a debug-signed sideload build for Android 7.0 and later; it is not a Play Store release. Demo changes stay on the device and no real money is charged.

```bash
npm ci && npm --prefix client ci
npm run android:build    # Node 22+, JDK 21 and Android SDK 36 required
```

The build writes `artifacts/rwa-sewa.apk` (git-ignored). The GitHub Pages workflow also publishes the APK at `/rwa/downloads/rwa-sewa.apk` and verifies its checksum after deployment. Use `npm run android:open` to open the native project in Android Studio.
