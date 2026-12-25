# RWA Sewa — Database

## Current design: one JSON document in Supabase

The API keeps the whole app state as one JSON document (shape: `server/data/seed.json`).
`server/db.js` stores it in Supabase and falls back to a local JSON file.

### Supabase table

```sql
-- public.app_state (already created in project ghzkbirmwoypelqmiuxq, eu-west-1)
create table public.app_state (
  id         integer primary key,
  data       jsonb   not null,
  updated_at timestamptz default now()
);
insert into public.app_state (id, data) values (1, '{}'::jsonb);  -- seeded on first API load

-- REQUIRED: the API connects as service_role. Without this grant every request returns
-- 403 / 42501 "permission denied" and the API silently uses the file fallback.
grant select, insert, update on public.app_state to service_role;
-- Do NOT grant to anon/authenticated. The existing RLS policy "demo_all_app_state" applies to public;
-- it has no effect while anon has no table privilege, so keep it that way (or drop it).
```

After any schema or grant change, PostgREST may need a reload: `notify pgrst, 'reload schema';`.

- Row `id = 1` holds the document. On first load (row missing, or `data = {}`) the API
  seeds it from `server/data/seed.json`.
- RLS is enabled. The API uses the **service role / secret key** from the server environment,
  which bypasses RLS. Never ship that key to the browser.

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `SUPABASE_URL` | Vercel (Production) | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel (Production, secret) | Server key (`sb_secret_…` or legacy JWT). Used for `apikey`. |
| `DB_CACHE_TTL_MS` | optional | Serve reads from memory for this many ms. Default `0` (always re-read the store). |

`SUPABASE_SECRET_KEY`, `SUPABASE_ANON_KEY` and `SUPABASE_PUBLISHABLE_KEY` are accepted as
fallbacks, but only for local testing. Supabase mode turns on only when `SUPABASE_URL` and one key are set.

### Request shape (PostgREST)

| Operation | Request |
|---|---|
| Read | `GET {SUPABASE_URL}/rest/v1/app_state?id=eq.1&select=data` |
| Write (upsert) | `POST {SUPABASE_URL}/rest/v1/app_state?on_conflict=id` with `Prefer: resolution=merge-duplicates,return=minimal`, body `[{"id":1,"data":{…}}]` |

Headers: `apikey: <key>` always. `Authorization: Bearer <key>` is sent only for legacy JWT keys.
`sb_secret_` / `sb_publishable_` keys are not JWTs and go in `apikey` only.

### Checking which store is live

`GET /api/health` returns a `db` object: `store` (`supabase` or `file`), `supabaseConfigured`
(boolean) and `lastError` (truncated server message; never a key). If `store` is `file` in production,
read `lastError` first. It is usually a missing grant (`42501`) or a wrong key.

### Behaviour

- **Load:** Supabase first. Missing row or `data = {}` → seed + upsert.
- **Save:** whole document upserted to Supabase.
- **Fallback:** any Supabase error (network, timeout after 8 s, non-2xx) is logged as
  `[db] Supabase … failed, …` and the call uses the file store. The API never crashes because of the database.
  - File store: `server/data/db.json` locally (git-ignored); `/tmp/rwa-sewa-db.json` on read-only serverless filesystems.
  - Without Supabase env vars the app runs in file mode only (local dev default).
- **Cache:** the last document this process loaded or saved. Reads use it only within `DB_CACHE_TTL_MS`.
- **Writes within one process** are serialised by `server/app.js` (`wrap`), so concurrent POSTs do not overwrite each other.

### Known limitations (pilot scope)

- Each write replaces the whole document. Two serverless instances writing at the same moment can overwrite each other (last write wins).
  Fix when traffic needs it: one table per collection (schema below), or a Postgres RPC that does the change atomically.
- Falling back to the file store during a Supabase outage means the file and Supabase can briefly diverge until the next successful write.

## Target schema (next step: one table per collection)

```sql
societies   (id, name, area, city, towers, flats, created_at)
users       (id, name, role [resident|rwa_admin|provider|guard], flat, phone, society_id, created_at)
complaints  (id, society_id, title, category, priority, status, flat, raised_by, notes, created_at)
notices     (id, society_id, title, body, tag, author, created_at)
services    (id, name, trade, icon, rating, jobs, price, area, available, phone, user_id, created_at)
bookings    (id, service_id, society_id, booked_by, slot, status, created_at)
visitors    (id, society_id, name, purpose, host_flat, status, in_at, created_at)
```

Route shapes and the frontend would stay unchanged; only `server/db.js` changes.

## Phase 1 tables

Phase 1 adds the tables listed in `docs/PHASE1_PLAN.md`. Each has `society_id` once moved to Postgres.

Step 1 (dues core) is built in the JSON document store. Two new collections sit next to `dues`:

- `payments`: `{ id, dueId, flat, amount, mode [cash|upi|bank|online], reference, paidOn, recordedBy, createdAt }`. Several payments can belong to one due (partial payments). A due is `Paid` once the payments add up to its amount; until then it is `Partly paid`.
- `reminders`: `{ id, dueId, flat, month, amount, channel [in-app], sentOn, sentBy, createdAt }`. At most one reminder per due per day.

Target SQL for these, when the move to one table per collection happens:

```sql
payments  (id, society_id, due_id, flat, amount, mode, reference, paid_on, recorded_by, created_at)
reminders (id, society_id, due_id, flat, month, amount, channel, sent_on, sent_by, created_at)
```

The Phase 1 steps 2–4 tables (fee schedules, receipts as their own table, ownerships, tenancies, flat status, parking passes, vendor assignments, roster shifts, good-work updates) are still planned.

## Roles, super admin and secretary

- `secretaryPerms` (array of permission names): the permissions the Secretary role has. Set by the super admin through `PUT /api/roles/secretary`. Permissions in `roles.manage` can never be given to the Secretary role.
- `superAdminSeeded` (boolean): set once when the super admin account is created or upgraded. It is never reset, so a super admin demoted later is not promoted back.
- Users with role `super_admin` have every permission. Only a super admin can create a super admin or change one.
- The founder account is created at first start from the list `SUPER_ADMIN_EMAILS` in `server/db.js`. Sign in with Google using that email.

## Societies (super admin)

- `societies`: `{ id, name, area, city, towers, flats, chairpersons: [{ id, title, name, phone, email }], createdAt }`. The existing single society becomes the first entry, with id kept.
- `title` is one of Chairman, President, Secretary, Treasurer, Member. `phone` is stored as 10 digits and returned masked.
- Only a super admin can list, add or edit societies (`societies.manage`).
- Not yet done: records (flats, dues, complaints, users) are still in one society. Each society needs its own records before its figures can be shown separately.

## Real data and demo data

- The stored document has the real records at the top level and the demo set under `demo`. The first start after this change moves all existing records into `demo` and starts the real set empty.
- Sample logins (committee, owner, tenant, provider, guard) exist only in the demo set. They cannot sign in to real data.
- Real accounts: those with an email or a Google link. Super admin is created as before.
- Demo mode: a request with `X-Data-Mode: demo` runs against the demo set. Only RWA committee and super admin can use it, and the server checks the real account. Demo writes stay in the demo set.
- Set `RWA_DEMO_SPLIT=0` to skip the split (used by tests).

## Local testing

```bash
# File mode (default)
npm run dev:server                       # http://localhost:4000/api/stats

# Supabase mode (needs network access to supabase.co and a server key)
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<server key> npm run dev:server
```

Never commit keys. Keep them in `.env` (git-ignored) or in Vercel's environment settings.

## Users and sessions (added with sign-in)

- `users` is an array in the same document: `id`, `name`, `username`, `role`, `flat`, `phone` (stored, always returned masked), `active`, `passwordHash` (scrypt), `sessionVersion`.
- Google accounts add `email` (lowercased, unique), `googleSub` (Google's stable id) and `requestedAt`. They have no `passwordHash`. A Google sign-up starts as `role: "visitor"` with `verified: false`. `verified` is set only by the committee and shows as the ✓ Verified badge. Earlier `pending` accounts are converted to `visitor` on load.
- Sessions are signed cookies. Nothing is stored per session in the database. See [`AUTH.md`](AUTH.md).
- Documents from before sign-in have `users` without `passwordHash`. `ensureUsers` in `server/db.js` replaces them with the demo accounts once and saves the result. Accounts with a `googleSub` are kept. Services gain `ownerId`, which links a provider account to its listing. Bookings gain `flat`.
- No schema change in Supabase: the `app_state` row shape is unchanged.

