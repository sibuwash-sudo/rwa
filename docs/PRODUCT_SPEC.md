# RWA Sewa — Product Spec (from the founder's idea)

Source: [`ORIGINAL_IDEA.md`](ORIGINAL_IDEA.md) · Status key:
✅ in scaffold v0.1 · 🔨 added in this revision · 📅 planned (phased in ROADMAP) · ⚠️ needs a decision (privacy/legal/feasibility)

RWA Sewa is not one app — it is **one platform with 7 role experiences** sharing one flat/society registry.

---

## 1. RWA / Society Committee (the wedge — build first)
| Idea point | Module | Status |
|---|---|---|
| Record of RWA Dues + Get Payment + Issue Receipt + Reminders | **Dues ledger**: per-flat monthly dues, UPI payment, auto receipt no., reminder list | 🔨 ledger + receipt in app; payment gateway & auto-reminders 📅 |
| Ownership of Flats · Tenants of Flats | **Flat Registry** (owner, occupant, tenant, config) | 🔨 |
| Vacant: handed-over-not-occupied · booked-not-handed-over · not-booked/returned/lapsed | Flat Registry `status` enum with exactly these 3 vacant states | 🔨 |
| Issue Parking Passes | Parking pass no. on each flat record | 🔨 field; printable pass 📅 |
| Issue calls/complaints to plumber/electrician/maintenance/lift | Complaints → assign to gig worker/provider | ✅ basics; assignment 📅 |
| Roster creation/update (guards, night staff, gig workers) | Duty roster per society | 📅 Phase 2 |
| Good Work Updates | Appreciation feed ("Good work" posts by RWA/residents) | 📅 Phase 2 |
| Updates/Notices to all members | Notice Board | ✅ |

## 2. Flat Occupants (owner-occupiers + tenants living there)
| Idea point | Module | Status |
|---|---|---|
| Book complaints: Electrical, Plumbing, Civil, Non-Cleaning, Maintenance, Lift, Nuisance | Complaint categories | ✅ electrical/plumbing/maintenance/lift/civil/safety present — align labels to this exact list 📅 |
| Put flat 'available for rent' / 'on sale' | Listings (rent/sale) on the Flat Registry | 📅 Phase 2 |
| Reminders: rent due, verification due, maintenance due | Household reminder centre | 📅 Phase 3 |

## 3. Flat Owners (especially non-resident owners)
| Idea point | Module | Status |
|---|---|---|
| Rent Collection | Owner rent ledger (tenant → owner) | 📅 Phase 3 |
| Weekly/Monthly/Quarterly reports: cleanliness, occupancy, maintenance-by-tenant | Owner reports from complaints + registry + checklists | 📅 Phase 3 |
| Search tenant with track record · Tenant Verification / Rent Agreement / Background / Employment verification | Tenant dossier **with tenant consent** | ⚠️ Consent + DPDP Act compliance design needed; partner verification vendor 📅 |
| Tenant Management · Maintenance/cleaning before new tenant | Turn-over checklist + gig-worker job | 📅 Phase 3 |
| Electricity & Water bills due by tenant + payment | Utility bill tracking per tenancy | 📅 Phase 3 |
| Suggestion Box | Suggestion Box (open + anonymous options) | 🔨 added |
| Daily-needs services: Milk, Internet, DTH, Groceries, Fast Food, Tiffin, Cleaning | Society storefront / service catalogue | 📅 Phase 4 (marketplace) |
| Prepaid electricity meter (pay-before-use, no overdues) | **Delhi pilot pilot confirmed by founder (24 Dec 2026)**: recharge wallet in app, low-balance flag <₹300; production to integrate Delhi DISCOM/smart-meter partner | 🔨 demo in app |

## 4. Tenants
| Idea point | Module | Status |
|---|---|---|
| Book/rent a flat | Rental listings + visit booking | 📅 Phase 3 |
| Flat visits / Guests management | Gate/Visitors pre-intimation | ✅ |
| Complaint to flat owner for maintenance | Complaint routing: tenant → society *and* → owner | 📅 Phase 3 |
| Security deposit & release | Deposit ledger with move-in/move-out checklist | 📅 Phase 3 |
| Escalate issues others raised | **Upvote/escalate** on complaints (many residents, one issue) | 📅 Phase 2 — high value, small build |
| Group chat without showing identity | Anonymous society chat | ⚠️ Needs moderation design (anonymous to residents, visible to RWA admins for abuse) 📅 Phase 4 |
| Anonymous calls without sharing mobile nos. | Masked-number calling (number-masking provider) | ⚠️ Use a telephony partner; never real numbers 📅 Phase 4 |
| Suggestion Box / new ideas | Suggestion Box | 🔨 |
| Profile → gig works & business/loan leads | Profile-leads **opt-in only** | ⚠️ Consent/spam risk — opt-in + frequency caps 📅 Phase 4 |
| Discounted utilities/groceries, doorstep delivery | Group-buying for the society ("high purchasing power") | 📅 Phase 4 |

## 5. Flat Managers
| Idea point | Module | Status |
|---|---|---|
| Complete management of all flats, visible to owners | Manager console (multi-flat, owner-visible activity log) | 📅 Phase 3 |
| Leads to get more flats for management | Manager lead pipeline | 📅 Phase 4 |

## 6. Property Dealers
| Idea point | Module | Status |
|---|---|---|
| Show vacant flats · flats for sale | Dealer view of *listed* flats only | 📅 Phase 4 |
| Show contacts of flat owners | **Masked contacts — founder decision (24 Dec 2026): only the last 2 digits are ever visible** (`••••••••12`), enforced in API (`maskPhone`) + UI. Full numbers never returned. | 🔨 |
| Gig work: weekly/monthly/quarterly flat verification reports | Paid verification jobs for dealers/gig workers | 📅 Phase 4 |

## 7. Gig Workers (plumber, electrician, maintenance, guard, night staff…)
| Idea point | Module | Status |
|---|---|---|
| Get complaints via app | Job feed from their societies | ✅ via Services/Bookings basics; job-feed 📅 |
| Duty updates + after-duty paid gig work in nearby societies (location-based) | Roster + nearby-jobs feed | 📅 Phase 2–3 |
| Tips via app | UPI tips on job completion | 📅 Phase 3 |
| Rating & appreciation | Ratings + "Good Work" badges | 📅 Phase 2 |

## 8. Service Providers
| Idea point | Module | Status |
|---|---|---|
| Direct access to multiple societies | Multi-society provider profile | ✅ single-society demo; multi 📅 |
| Sell services directly to customer | Provider storefront + bookings | ✅ basics |

## 9. Virtual Cybercafé + home delivery in society
| Idea point | Module | Status |
|---|---|---|
| Upload encrypted document → print → deliver to flat (paid upfront, delivery charges apply) | Cybercafé: secure upload, print-at-kiosk/society centre, OTP delivery, auto-delete after delivery | 📅 Phase 4 — strong differentiator, keep design: files deleted post-print, OTP handover |

## 10. Backend features
| Idea point | Module | Status |
|---|---|---|
| Anonymous call system (dealers ↔ owners ↔ tenants) | Number masking — contacts masked to last 2 digits everywhere (founder decision) | 📅 telephony partner needed for real calls; masking 🔨 |
| GPS + Camera features | **Founder decision (24 Dec 2026): BOTH** — (a) duty check-in with GPS stamp + photo for guards/gig workers, (b) geo-tagged complaint photos (photo + 📍 location on complaint). Device GPS with demo-tag fallback. | 🔨 both in app |

---

## Recommended sequencing (so we do not build everything at once)
1. **Phase 1 — RWA core:** Flat Registry → Dues → Complaints(+assign/upvote) → Notices → Gate → Parking → Roster. *This is what an RWA pays for.*
2. **Phase 2 — Trust & people:** Owner/tenant management, verification dossier, rent + deposits, reports, ratings/tips.
3. **Phase 3 — Marketplace:** Daily-needs storefront, group-buying discounts, cybercafé printing, dealer/manager lead tools — *with consent-first design for contacts, leads, chat and calls.*
