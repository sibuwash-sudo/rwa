# Roadmap — idea.pdf → phased build (all free to start)

## Phase 1 · NOW (this repo) — RWA + Occupant core
- [x] Record of RWA dues, payment status, printable receipts, WhatsApp reminders
- [x] Flat registry: ownership, tenants, vacant-handed / vacant-booked / vacant-open
- [x] Complaints: electrical, plumbing, civil, cleaning, maintenance, lift, nuisance → assign to workers → resolve → rate
- [x] Notices + good-work updates to all members
- [x] Parking passes (issue + print)
- [x] Roster for guards / plumbers / night staff + worker directory with ratings
- [x] Role views: Admin, Owner, Tenant, Gig Worker, Dealer
- [ ] Supabase tables live (`supabase/migrations/001_rwa_core.sql`) + real logins
- [ ] First pilot society (1 RWA, ~50–200 flats)

## Phase 2 · Owner app
Rent collection · weekly/monthly/quarterly reports (cleanliness, occupancy, maintenance) · tenant search with track record · tenant verification / rent agreement / background & employment verification (Supabase Storage free) · tenant management · pre-tenant cleaning/maintenance checklist · electricity & water bills · suggestion box · services directory (milk, internet, DTH, groceries, tiffin, cleaning) · prepaid electricity meter option.

## Phase 3 · Tenant app
Book/rent a flat · flat visits & guest management · complaints to owner · security deposit in/out · escalate shared issues · anonymous group chat · anonymous calls (no number sharing) · suggestion box · gig/business leads · discounted utilities & doorstep delivery.

## Phase 4 · Ecosystem
Flat managers (full visibility + leads) · property dealers (vacant flats, owner contacts, sale listings, verification-report gigs) · gig workers (tips, duty updates, after-duty gigs by location, ratings) · service providers (multi-society access, direct selling) · virtual cybercafe + home delivery (encrypted docs, print, deliver) · anonymous call system · GPS camera features.

## Cost guardrails
- Stay on Vercel Hobby + Supabase free until first paying society.
- WhatsApp links instead of SMS; browser print instead of paid PDF APIs.
- Upgrade one service at a time, only when revenue covers it.
