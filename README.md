# InstaRWA — Instant society management for RWAs (free to start)

One app for Resident Welfare Associations: **dues & receipts, flat registry, complaints, notices, parking passes, roster & workers** — with role views for Admin, Owner, Tenant, Gig Worker and Dealer.

Built from `idea.pdf`. Phase 1 (this repo) covers the RWA + occupant core. See `ROADMAP.md` for the full phased plan.

## Run it (₹0)

```bash
npm install
npm run dev        # http://localhost:3000
```

No backend needed — **Demo Mode** stores data in the browser (`localStorage`) with sample society *Green Valley Heights*. Reset anytime from the sidebar.

## Deploy free on Vercel

1. Push this repo to GitHub (free).
2. vercel.com → **Add New → Project** → import repo → **Deploy**. No settings needed.
3. Share the `*.vercel.app` link with your RWA. Done — ₹0/month.

## Connect free Supabase (when ready)

1. supabase.com → **New project** → region **Mumbai (ap-south-1)** → free plan.
2. **SQL Editor** → paste `supabase/migrations/001_rwa_core.sql` → **Run**.
3. **Settings → API** → copy Project URL + anon key.
4. Create `.env.local` (see `.env.example`), restart, redeploy.

> Until then the app stays in Demo Mode — nothing breaks, nothing costs.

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
