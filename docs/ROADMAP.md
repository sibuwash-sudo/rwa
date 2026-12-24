# RWA Sewa — Roadmap

Built from the founder's original idea in [`ORIGINAL_IDEA.md`](ORIGINAL_IDEA.md),
detailed in [`PRODUCT_SPEC.md`](PRODUCT_SPEC.md).

## ✅ v0.1 Scaffold
- React + Vite frontend, Express API, JSON-file store with demo society
- Dashboard, complaints, notice board, services + bookings, gate visitors

## ✅ v0.3 — Founder decisions built (this revision)
- **GPS Camera = both**: duty roster + GPS/photo check-ins (Gate tab); geo-tagged complaint photos (📷 + 📍 capture on complaints)
- **Masked contacts**: phone numbers shown only as `••••••••` + last 2 digits, in services, flats registry, and API responses
- **Prepaid meters (Delhi pilot)**: meter wallet per flat, recharge/deduct usage, low-balance (<₹300) flag

## ✅ v0.2 — RWA core: Flats & Dues
- **Flat Registry**: ownership, occupants/tenants, and all 3 vacant states
  (handed-over-not-occupied · booked-not-handed-over · not-booked/returned/lapsed)
- **Parking pass** field per flat
- **Dues ledger**: record dues, mark paid, auto receipt number, pending/overdue tracking
- **Suggestion Box**
- Stats now include flats, vacancies, and pending dues

## 📅 Phase 1 remainder — make the RWA core complete
- Login & roles server-side (Resident / Owner / Tenant / RWA / Guard / Provider / Manager / Dealer)
- Assign complaints to gig workers; **escalate/upvote** issues others raised
- Duty roster for guards & night staff; GPS+photo check-in
- Good Work Updates feed; ratings & appreciation for gig workers
- Dues reminders (WhatsApp/SMS) + UPI payment links; download/print receipts & parking passes

## 📅 Phase 2 — Owners & tenants
- Owner console: rent collection, deposit ledger (in/out checklist), utility bills (electricity/water) per tenancy
- Tenant dossier with consent: verification, rent agreement, background & employment checks (partner vendor)
- Weekly/monthly/quarterly owner reports (cleanliness, occupancy, maintenance by tenant)
- Turn-over job: maintenance + deep cleaning before a new tenant
- Prepaid electricity meter option (subject to DISCOM feasibility)

## 📅 Phase 3 — Flat managers & marketplace
- Flat Manager console (all managed flats visible to owners) + management leads
- Daily-needs storefront: milk, groceries, tiffin, internet/DTH, fast food, cleaning — society group-buying discounts
- Virtual Cybercafé: encrypted upload → print → OTP home delivery
- Gig-worker tips (UPI), after-duty nearby-society jobs, location-based job feed

## 📅 Phase 4 — Dealers, communication & scale
- Dealer views: listed vacant/for-sale flats only; owner contacts **opt-in + masked calls only**
- Paid flat-verification report gigs (weekly/monthly/quarterly)
- Anonymous society chat (anonymous to residents, accountable to RWA admins) + masked-number calling
- Profile-based gig/business leads — strict opt-in
- Multi-society, Hindi+English PWA, production database (Supabase/Postgres)

## ✅ Founder decisions (24 Dec 2026)
1. **GPS Camera → BOTH**: duty check-in (GPS + photo) *and* geo-tagged complaint photos.
2. **Contacts → masked, only last 2 digits visible** (`••••••••12`) — enforced in API + UI; full numbers never exposed.
3. **Prepaid electricity meter → yes, Delhi is the pilot city.**
