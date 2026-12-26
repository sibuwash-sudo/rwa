# Multi-society (SaaS) design: data separation

Status: draft for review. No code changes yet.

## 1. Where we are today

- **One society per deployment.** The app holds a single `society` record (id `soc-1`). Flats, blocks, floors, flat types, dues, users, complaints, notices and requests have no society ID.
- **One data row.** All data is one JSON document in `public.app_state` (row id 1, column `data`). Every write replaces the whole document, so two societies in one row would see each other's data and could overwrite each other's changes.
- **Roles are global.** `rwa_admin`, `owner`, `tenant`, `visitor`, `super_admin` and `secretary` are defined once in `server/auth.js`. A committee member of one society would have the same rights in every society.
- **Live baseline (read-only check):** 1 block (Block A, EWS), 16 floors, 160 flats, 3 flat types, 3,840 pending dues (EWS, ₹200 a month, Jan 2025 to Dec 2026). Any migration must carry this over unchanged.

## 2. Target

- Every record belongs to exactly one society (`societyId`).
- A user sees only the societies they belong to, with a role inside each one. A committee member of society A has no rights in society B.
- A platform admin (you) can see the list of societies and their setup status, and can help a society onboard. Platform admin does not see residents' personal data by default.
- New societies can sign up, verify, set up their flats and invite their committee without help from us.

## 3. Options for storage

| Option | How | Pros | Cons |
|---|---|---|---|
| A. Keep one JSON row, add `societyId` to every record | Filter every read and write by society | Smallest change | Every write still rewrites the whole document. Concurrency risk grows with each society. Not suitable beyond a few societies |
| B. Normal tables with `society_id` on every table, enforced in the API | One table per collection (flats, dues, users …), every query filtered by society | Scales well, easy to back up and report on | Needs a careful migration, and each route must filter correctly |
| C. Normal tables plus Postgres row-level security (RLS) | As B, with RLS policies so the database itself blocks cross-society reads | Strongest isolation; a mistake in one route can't leak another society's data | More setup; policies need testing |
| D. One database per society | Separate project per society | Strongest isolation | Costly to run and update many databases; harder to report across societies |

**Recommendation: B now, with C added before onboarding paying societies.** B fixes the write-collision and scaling problems at a reasonable cost. C adds a safety net so that a bug in one route can't expose another society's data.

## 4. Proposed phases

1. **Decide and test on a copy.** Confirm the storage choice (section 5). Write the migration on a copy of the live data and check the counts: 160 flats, 3,840 dues, the same totals.
2. **Add `societyId` everywhere.** Give the existing data `societyId = soc-1`. Make every API route filter by the user's society. Add tests that one society's user gets 403 or no rows for another society's records.
3. **Move to per-collection tables (B).** One change at a time per collection, with the test from phase 2 kept passing.
4. **Per-society roles.** Move role assignments into a membership table (`user_id`, `society_id`, `role`). The permission list in `auth.js` stays, but is checked per society.
5. **Platform admin.** A separate role above societies: list, create and suspend societies. No access to residents' personal data by default.
6. **Self-serve onboarding.** Sign up → verify → create society → set up flats → invite committee.
7. **RLS (C)** on all tenant tables, tested with a second test society.

Each phase ships as its own PR with server tests.

## 5. Decisions needed from you

1. Storage: is option B (then C before paying societies) acceptable?
2. Platform admin: **decided** — the platform admin can see full contact details of residents in every society (mobile and email), like super admin does today. Keep an audit log of these views (phase 5).
3. Billing model: per society per month, per flat, or per dues rupee collected? (Not designed here.)
4. Should existing data stay as society `soc-1`, with the new name chosen by you?

## 5a. Decided

- Super admin and society committee members see full mobile numbers and emails (no masking change).
- Platform admin sees full resident contact details in every society. Views should be logged.

## 6. Risks

- **Data loss on migration.** Take a backup of `app_state` before each step, and keep the old document until totals match.
- **Leaks between societies.** Covered by the cross-society tests in phase 2 and by RLS in phase 7.
- **Live site downtime.** Migrate in a maintenance window; keep the current app readable during the switch.

## 7. Out of scope for this document

Billing, payment gateway integration, marketing site copy, and mobile apps.
