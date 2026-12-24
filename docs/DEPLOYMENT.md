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

### Pointing rwasewa.gritias.com at Vercel — status & exact DNS (checked 24 Dec 2026)
- Vercel project **`rwa-sewa`** created (`prj_JeNXPF9nANPWDJUI2eV9KFUMjHNk`), domain `rwasewa.gritias.com` **attached** to it.
- Current DNS (Hostinger, nameservers `orbit/horizon.dns-parking.com`): `rwasewa` A → `92.112.198.177`, `147.79.120.99` → **misconfigured** for Vercel (this is the timeout).
- Fix in **Hostinger → Domains → gritias.com → DNS Zone Editor**: delete those A records for `rwasewa`, then add ONE of:
  - **A records (recommended):** Host `rwasewa` → `216.198.79.1` **and** Host `rwasewa` → `64.29.17.1`, or
  - **CNAME:** Host `rwasewa` → `6af62e7cd6b042ed.vercel-dns-017.com`
- Vercel then verifies automatically and issues SSL (usually minutes). No Hostinger hosting change needed — DNS only.
- **Remaining one-click step:** install Vercel's GitHub integration (Vercel dashboard → project `rwa-sewa` → Settings → Git → Connect Git Repository → `sibuwash-sudo/rwa`), merge the working branch to `main` (PR opened), and production deploys automatically.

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

## Domain strategy: subdomain now, own domain later (founder decision, 24 Dec 2026)

**Phase A — today (₹0):** launch on the existing subdomain `rwasewa.gritias.com`.
- gritias.com (apex + www + mail records) stays untouched at Hostinger — only the `rwasewa` host records change.
- App itself is hosted on Vercel (free Hobby); Hostinger is only the DNS address-book.
- Same spelling `rwasewa` everywhere, so the later domain is a clean swap.

**Phase B — later, after footfall/pilot societies:** buy `rwasewa.in` (preferred: Indian audience, cheaper than .com)
from the same Hostinger account (same DNS panel, no transfers), then:
1. Vercel project `rwa-sewa` → Settings → Domains → add `rwasewa.in` + `www.rwasewa.in`.
2. In the new domain's DNS zone at Hostinger add the records Vercel shows (A `@` → Vercel IPs, CNAME `www` → Vercel).
3. Redirect `rwasewa.gritias.com` → `https://rwasewa.in` (301) in Vercel domain settings; keep both ~1–2 months, then remove the subdomain records.
4. Update pitch/printed links to the new domain. No code change needed — same Vercel project serves both.

**Buy-domain trigger (suggested):** after 2–3 pilot societies are live or when sharing the link with RWAs/investors — domain cost is roughly ₹700–1,200/year and is not needed to start.
Deployment triggered
