# RWA Sewa — SEO plan and what is implemented

**Goal:** rank #1 for "RWA management software Delhi" and related queries
(RWA software, society management app, maintenance dues software, RWA receipts, society complaint app).

No one can guarantee a #1 Google position. Rankings depend on competition, backlinks, and time.
This document lists what the code does, and what has to happen outside the code.

## Implemented in the code

| Area | What | Where |
|---|---|---|
| Crawlable landing | `/` is prerendered to static HTML at build time, so Google and link previews see the real copy without running JavaScript | `client/scripts/prerender.mjs`, `client/src/entry-server.jsx` |
| Separation | Sign-in page at `/login` and dashboard at `/app` both have their own noindex shells and are disallowed in `robots.txt`. The dashboard needs a session (see `docs/AUTH.md`). Dashboard moved to `/app`. It has its own HTML shell (`dist/app/index.html`) with `noindex` and no landing markup, so crawlers never see landing copy at `/app`. Also excluded in `robots.txt` | `client/scripts/prerender.mjs`, `vercel.json` (explicit `/app` rewrite before the SPA catch-all), `server/app.js` (`/app` route before static files), `client/src/main.jsx`, `client/public/robots.txt` |
| Title & description | Keyword-led title and meta description | `client/index.html` |
| Canonical & hreflang | Canonical on `/`, en-IN alternate | `client/index.html` |
| Open Graph & Twitter | Title, description, 1200×630 image | `client/public/og-image.png` |
| Structured data | Organization, WebSite, SoftwareApplication (static); FAQPage generated from the same FAQ list as the visible page | `client/index.html`, `client/src/siteContent.js` |
| Sitemap & robots | `sitemap.xml`, `robots.txt` (points at the sitemap) | `client/public/` |
| Semantics | One H1, H2 per section, `<nav>`, `<main>`, `<footer>`, labelled sections, `lang="en-IN"` | `client/src/Landing.jsx` |
| Content | Problem → solution → features (live vs next) → who it's for → 3-step how-it-works → privacy → FAQ | `client/src/Landing.jsx` |
| Honest copy | Features are marked **Live** or **Next**. No invented customer numbers or prices | `client/src/Landing.jsx` |

## Outside the code (do these next, in this order)

1. **Google Search Console:** add property `https://rwasewa.gritias.com`, verify (DNS TXT via the
   Hostinger DNS zone), submit `https://rwasewa.gritias.com/sitemap.xml`, and request indexing of `/`.
2. **Google Business Profile:** create one for the company (service area: Delhi NCR). Use the same name,
   phone and site URL everywhere (NAP consistency).
3. **Backlinks:** get listed in Delhi RWA federations and RWA directories, and in local business directories.
   Ask the pilot society and its committee for a testimonial with a link.
4. **Content (the main ranking lever for long-tail queries):** one page per query cluster, e.g.
   `/rwa-maintenance-dues-software`, `/society-complaint-management`, `/prepaid-electricity-meter-society-delhi`.
   Each needs its own route and prerender entry (add a route to `main.jsx` and to `prerender.mjs`).
   Write from real RWA problems (receipts for audit, reminder etiquette, guard duty proof).
5. **Speed & Core Web Vitals:** check PageSpeed Insights on mobile after each deploy. The landing page ships
   no images except the OG card and no web fonts, so it should score well.
6. **Measurement:** Search Console performance report weekly (queries, CTR, position). Add a privacy-friendly
   analytics tool only after deciding the consent wording (DPDP Act).

## Checks run on each change

- `npm --prefix client run build` succeeds and writes the landing HTML with H1, FAQPage JSON-LD and canonical.
- `/`, `/app`, `/robots.txt`, `/sitemap.xml`, `/og-image.png` return 200 from the Express server.
- `/app` returns the dashboard title (not the landing title) and contains `noindex`.
- `/app` is not indexed (`noindex` + `Disallow`).
