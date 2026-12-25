# Phase 1: RWA application (committee tools)

Source: `idea.pdf`, Phase 1, "Benefits of RWA". This plan covers the 14 items. Nothing here is built yet except where marked.

## Decisions

| Topic | Decision | Status |
|---|---|---|
| Payments | Record payments by hand (cash, UPI, bank). Online payment added later. | Confirmed |
| Reminders | In-app and email now. SMS and WhatsApp later, when a provider and approved templates are in place. | Assumed. The user answered "All 04 options", which is unclear. Confirm. |
| Visibility | Residents see their own flat's dues and receipts. Tenants see only their own flat's dues. Committee sees all. | Assumed. Confirm. |
| Scope order | Plan all 14 first, then build in the order below. | Confirmed |

## Items and build order

### Step 2: Dues core (items 1–4) — step 1 built

Built: payment records (mode, reference, partial payments), receipts issued on full payment, and an in-app reminder log that residents see for their flat. Email and SMS are not built yet. Fee schedules are not built yet, so amounts are still typed per due.

Visibility decision: owners see dues. Tenants still do not, as the existing code and tests require. This replaces the earlier assumption that tenants would see their flat's dues.

1. **Record dues.** Fee schedule per flat type, monthly dues generated per flat, and a ledger of charges.
2. **Get payment.** Payment record: flat, amount, mode (cash, UPI, bank, online later), reference, date, recorded by.
3. **Issue receipt.** Receipt number, generated when a payment is recorded. Printable page, no PDF library yet.
4. **Reminders.** Scheduled check of overdue dues. In-app notice and email. A reminder log, so none is sent twice.

### Step 3: Flats (items 5–9)
5. **Ownership.** Owner per flat with start and end dates, so transfers keep history.
6. **Tenants.** Tenancy record per flat: tenant name, start and end dates, verification status.
7. **Vacant, handed over, not occupied.** Flat status.
8. **Vacant, booked, not handed over.** Flat status with a booking reference.
9. **Vacant, not booked, returned, or payment lapsed.** Flat status with a reason.

### Step 4: Operations (items 10–14)
10. **Parking passes.** Pass record per vehicle: flat, vehicle number, issued, expiry.
11. **Complaints to vendors.** Assign a complaint to a service provider, track its status.
12. **Roster.** Guards and gig workers on shifts. Update duties.
13. **Good work updates.** A feed of positive updates, linked to a complaint or a provider where relevant.
14. **Notices to members.** Already exists. Add targeting by tower or flat type.

## Data design (target tables)

These extend the target schema in `docs/DATABASE.md`. Every table has `society_id`.

```sql
fee_schedules  (id, society_id, flat_type, amount, effective_from)
charges        (id, society_id, flat_id, month, amount, due_date, created_at)
payments       (id, society_id, flat_id, charge_id, amount, mode, reference, paid_on, recorded_by, created_at)
receipts       (id, society_id, payment_id, receipt_no UNIQUE, issued_at)
reminders      (id, society_id, charge_id, channel, sent_at)
ownerships     (id, society_id, flat_id, user_id, start_date, end_date)
tenancies      (id, society_id, flat_id, tenant_name, phone, start_date, end_date, verified)
flat_status    (id, society_id, flat_id, state, booking_ref, reason, changed_at)
parking_passes (id, society_id, flat_id, vehicle_no, issued_on, expires_on)
vendor_assignments (id, society_id, complaint_id, provider_id, status, assigned_at)
roster_shifts  (id, society_id, person_name, role, shift, starts_at, ends_at)
good_work      (id, society_id, title, body, provider_id, complaint_id, created_at)
```

The current app stores everything as one JSON document. Routes and response shapes stay the same, so the frontend does not change in step 2. Only `server/db.js` and new route handlers change.

## Open items
- Confirm the reminder channels and the visibility rules above.
- Confirm the fee amounts per flat type. The app has none yet.
- Confirm whether the committee wants a receipt sent to the resident automatically.
