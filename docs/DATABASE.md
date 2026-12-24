# RWA Sewa — Database plan

## Now (scaffold)

`server/db.js` reads/writes `server/data/db.json` (created from `server/data/seed.json` on first run).
Perfect for a single-server demo; not safe for concurrent/multi-instance use. `db.json` is git-ignored.

## Next: Supabase / Postgres

Move each JSON collection to a table. Suggested schema:

```sql
societies   (id, name, area, city, towers, flats, created_at)
users       (id, name, role [resident|rwa_admin|provider|guard], flat, phone, society_id, created_at)
complaints  (id, society_id, title, category, priority, status, flat, raised_by, notes, created_at)
notices     (id, society_id, title, body, tag, author, created_at)
services    (id, name, trade, icon, rating, jobs, price, area, available, phone, user_id, created_at)
bookings    (id, service_id, society_id, booked_by, slot, status, created_at)
visitors    (id, society_id, name, purpose, host_flat, status, in_at, created_at)
```

Migration path: replace the bodies of `loadDB`/`saveDB` in `server/db.js` with a Postgres client
(or rewrite routes against Supabase queries) — route shapes and the frontend stay unchanged.
Env vars are stubbed in `.env.example` (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`).
