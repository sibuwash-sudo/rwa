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
npm run dev:server    # terminal 1 — API on :4000
npm run dev:client    # terminal 2 — Vite on :5173 (proxies /api → :4000)
```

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

SEO and the public landing page: see [`docs/SEO.md`](docs/SEO.md). The dashboard lives at `/app`.
