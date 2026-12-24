# InstaRWA — Instant society management for RWAs (free to start)

One app for Resident Welfare Associations: **dues & receipts, flat registry, complaints, notices, parking passes, roster & workers** — with role views for Admin, Owner, Tenant, Gig Worker and Dealer.

Built from `idea.pdf`. Phase 1 (this repo) covers the RWA + occupant core. See `ROADMAP.md` for the full phased plan.

## 🌐 Live

- **https://instarwa.vercel.app** (production, Vercel Hobby free)
- Dashboard (live data): https://instarwa.vercel.app/dashboard
- Supabase project: `instarwa` (ref `oafhisnvshfsofaefhlr`, region Mumbai `ap-south-1`, free plan) — migration `001_rwa_core.sql` applied (9 tables + RLS) and seeded with the sample society
- Env vars are set both locally (`.env.local`, gitignored — DB password noted inside) and on the Vercel project
- **Phase 2 is live:** every phone that opens the dashboard reads/writes the same Supabase rows (demo seed *Green Valley Heights*), the UI is mobile-first (bottom nav + safe-area), and Reports (summary cards on phones, full tables on desktop ≥821px, print/PDF) sit under **More → Reports**

## Run it (₹0)

```bash
npm install
npm run dev        # http://localhost:3000
```

No backend needed — **Demo Mode** stores data in the browser (`localStorage`) with sample society *Green Valley Heights*. Reset anytime from the sidebar.

## Deployments (already done — for reference)

1. Push this repo to GitHub (free).
2. vercel.com → **Add New → Project** → import repo → **Deploy**. No settings needed.
3. Share the `*.vercel.app` link with your RWA. Done — ₹0/month.

> **Tip:** install the Vercel GitHub integration on the repo so every push to `main` auto-deploys. (This deployment was pushed via the API as a direct file upload.)

## Supabase (already connected — for reference)

1. supabase.com → **New project** → region **Mumbai (ap-south-1)** → free plan.
2. **SQL Editor** → paste `supabase/migrations/001_rwa_core.sql` → **Run**.
3. **Settings → API** → copy Project URL + anon key into `.env.local` (see `.env.example`).

> **Phase 2 (done):** the dashboard loads and saves through Supabase (`lib/db.js`) — data is shared across phones. If Supabase is unreachable it falls back to local Demo Mode automatically, and the badge at the top tells you which mode you are in. `node scripts/seed-sql.mjs` prints the INSERT statements that seed a fresh project (ids must match the app's seed).

## Free-stack rules

| Need | Free tool | Paid later (only after revenue) |
|---|---|---|
| Hosting | Vercel Hobby | Vercel Pro |
| Database + auth | Supabase free (500 MB) | Supabase Pro |
| Reminders | WhatsApp deep-links | SMS gateway |
| Receipts | Browser print / PDF | — |
| Payments | UPI / cash (manual record) | Razorpay |
| Docs (Phase 2) | Supabase Storage free | — |

**Rule: no feature goes paid until it earns money.**

## Roles

- **RWA Admin** — everything: flats, dues, complaints, notices, parking, roster.
- **Owner / Tenant** — dues status, complaints, notices, parking.
- **Gig Worker** — assigned complaints, duty roster, ratings.
- **Dealer** — vacant flats + sale listings (Phase 1 view; full dealer tools in Phase 4).
