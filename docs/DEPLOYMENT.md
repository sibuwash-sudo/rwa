# RWA Sewa — Deployment Guide

## Diagnosing the screenshot error (rwasewa.gritias.com → ERR_TIMED_OUT)

`ERR_TIMED_OUT` / “This site can’t be reached” means: **the browser found the server (DNS works),
but nothing answered.** It is *not* an app code error (that would be a Hostinger error page or 500).

Usual causes, in order:
1. **Nothing is running on that domain yet.** Pointing a subdomain at a host is only half the job —
   an actual process must listen and serve it. Our app is a Node server; it must be *running*.
2. **Hostinger Shared Hosting cannot run our Node server.** Shared plans serve static/PHP sites;
   a long-running Express process is not kept alive there → the domain times out exactly like this.
   (Uploading the repo files alone does nothing.)
3. **DNS points to the wrong place** (e.g. Hostinger IP, but the app was deployed elsewhere),
   or the subdomain was never added as a website/domain in hPanel.
4. **Firewall/port:** app listening on port 4000 while the domain expects 80/443 with no reverse proxy.

## ✅ Recommended: deploy to Vercel (fastest working site)

This repo is now Vercel-ready:
- `api/index.js` exports the Express app (`server/app.js`) as a serverless function
- `vercel.json` builds `client/` → `client/dist`, rewrites `/api/*` to the function, SPA fallback to `index.html`
- `server/db.js` falls back to `/tmp` on Vercel (demo data resets on cold starts; production database = Supabase/Postgres, see `docs/DATABASE.md`)

Steps: import `sibuwash-sudo/rwa` in Vercel → keep defaults from `vercel.json` → deploy.
You immediately get a working `rwa-sewa.vercel.app` URL.

### Pointing rwasewa.gritias.com at Vercel
1. In Vercel project → Settings → Domains → add `rwasewa.gritias.com`.
2. Vercel shows the required DNS record. In **Hostinger → Domains → gritias.com → DNS Zone Editor**,
   for the `rwasewa` subdomain set:
   - **Type:** A · **Host/Name:** `rwasewa` · **Points to/Value:** `76.76.21.21`
   - Delete any conflicting A/AAAA/CNAME record for `rwasewa`.
3. Wait for DNS (usually minutes, up to a few hours). Vercel auto-issues SSL once verified.

## Alternative: Hostinger VPS (keep everything on Hostinger)

Needs a **VPS** plan (not Shared). Then:

```bash
git clone https://github.com/sibuwash-sudo/rwa.git && cd rwa
npm run install:all
npm run build
npm install -g pm2
PORT=4000 pm2 start server/index.js --name rwa-sewa
pm2 save && pm2 startup
```

Then reverse-proxy port 4000 → 80/443 and bind the domain, e.g. Nginx:

```nginx
server {
  listen 80;
  server_name rwasewa.gritias.com;
  location / {
    proxy_pass http://127.0.0.1:4000;
    proxy_set_header Host $host;
  }
}
```

DNS: `rwasewa` A-record → your VPS IP (Hostinger shows it in hPanel → VPS → IP address).
Add the domain in hPanel too, and enable SSL (Let’s Encrypt) once DNS resolves.

## Alternative: Hostinger Shared (static only) + API elsewhere

Upload `client/dist/*` to `public_html` (or the subdomain folder) and host the API separately
(Vercel/Render/VPS). Build the frontend with the API address baked in:

```bash
VITE_API_BASE_URL=https://your-api-host npm --prefix client run build
```

## Local (unchanged)

```bash
npm run install:all && npm run build && npm start   # http://localhost:4000
```
