# RWA Sewa — Architecture

## Overview

```
client/ (React + Vite SPA) ──relative /api──▶ server/ (Express REST API) ──▶ server/db.js
                                                                      │
                                                              server/data/db.json
                                                              seeded from seed.json
```

- In production, Express serves the built frontend (`client/dist`) and the API on **one port**,
  so there are no CORS/host issues and the same build works locally, on a VPS, or behind any preview proxy.
- In development, Vite (port 5173) proxies `/api` to the server (port 4000) for hot-reload.

## Modules

| Path | Responsibility |
|---|---|
| `client/src/App.jsx` | All screens: Dashboard, Complaints, Notices, Services, Gate — plus demo role switcher |
| `client/src/api.js` | Typed fetch wrapper (`api.*`) using relative URLs |
| `server/index.js` | REST routes for complaints, notices, services, bookings, visitors, stats |
| `server/db.js` | File-backed store: `loadDB()` / `saveDB()` / `uid()` — the only place persistence lives |
| `server/data/seed.json` | Demo society + sample data |

## Roles (planned permissions)

| Capability | Resident | RWA Admin | Provider |
|---|:---:|:---:|:---:|
| Raise/track own complaints | ✅ | ✅ | — |
| Update/resolve complaints | — | ✅ | — |
| Post notices | — | ✅ | — |
| Pre-intimate visitors | ✅ | ✅ | — |
| Mark visitor entry/exit (guard) | — | ✅ | — |
| List services | — | — | ✅ |
| Book services | ✅ | ✅ | — |
| Confirm bookings | — | — | ✅ |

Roles in v0.1 are a UI demo switcher. Next step: real auth (Supabase Auth recommended) enforcing
the table above server-side.

## Why this shape

- **One repo, two folders** — easy to deploy client to Vercel and API anywhere, or together.
- **Persistence isolated in `db.js`** — swapping the JSON store for Postgres/Supabase touches one file.
- **No build step needed to run the API alone** — handy for debugging and tests.
