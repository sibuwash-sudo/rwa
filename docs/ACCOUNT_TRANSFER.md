# RWA Sewa — Account Transfer & Dedicated Infrastructure Plan

> Situation (verified 24 Dec 2026): GitHub repo `sibuwash-sudo/rwa` (account name "Vidvat"),
> the connected Vercel team `sibuwash-sudo's projects`, and the connected Supabase org
> `sibuwash-sudo's Org` are one identity. The founder wants everything moved to **his own**
> accounts, with **separate dedicated Vercel + Supabase projects used only by RWA Sewa**.

## Part 1 — Transfer the GitHub repo to your own account

**Method A (recommended if you can login to `sibuwash-sudo` or the owner cooperates): native transfer**
Preserves full history, branches, PRs and settings. Old URL redirects automatically.

1. Make sure your own GitHub account does **not** already have a repo named `rwa`
   (if it does, rename/delete that empty one first, or transfer to a different name).
2. Login to the current owner account (`sibuwash-sudo`) → open repo `rwa` →
   **Settings → scroll to the bottom → Danger Zone → Transfer ownership**.
3. Enter **your own GitHub username** (exact spelling) → **Begin transfer**. If transferring to an
   organization, pick the team; to a personal account, nothing else needed.
4. Login to **your** account → accept the transfer (email/notification; accept promptly — transfers expire).
5. Verify: `https://github.com/<your-username>/rwa` shows the repo; branches `main` + `arena/4bdbe9d0-rwa` present.
6. Update local clones: `git remote set-url origin https://github.com/<your-username>/rwa.git`
   (in this Arena sandbox: reconnect GitHub with **your** account in Arena settings — the sandbox
   token currently belongs to `sibuwash-sudo` and cannot push to the transferred repo until then).

**Method B (no access to the old account): clean copy**
1. Create an empty repo `rwa` under **your** GitHub account (do NOT tick "add README" — keep it empty).
2. From a clone of the old repo: `git push --mirror https://github.com/<your-username>/rwa.git`
   (copies all branches + history; PRs/issues are not copied — PR #1 is already merged, so nothing is lost functionally).
3. Point Arena/Vercel/your machine remotes at the new repo (same reconnect note as above).

## Part 2 — Separate, dedicated Vercel (your own account/team)

1. Sign up / login at vercel.com with **your own** account (create a team named e.g. `rwa-sewa` if offered).
2. **Add New → Project → Import** ` <your-username>/rwa` (install Vercel's GitHub app for your account only).
3. Settings come from `vercel.json` automatically (install/build/output + `/api` rewrite). Production branch = `main` (PR #1 already merged there).
4. Deploy → confirm `https://rwa-sewa.vercel.app` works (all tabs).
5. **Domain:** add `rwasewa.gritias.com` to this NEW project (Settings → Domains). The domain is currently
   attached to the old project (`prj_JeNXPF9n…` in the `sibuwash-sudo` team) — remove/ignore that one;
   DNS values may show a new CNAME token for the new project, so re-check `get_domain_config` after adding.
   Then do the Hostinger DNS step in `docs/DEPLOYMENT.md`.
6. Only this project uses this Vercel team quota — delete/ignore the old empty `rwa-sewa` placeholder in the other team.

## Part 3 — Separate, dedicated Supabase (your own account/org)

1. Sign up / login at supabase.com with **your own** account; create org `rwa-sewa` if you like.
2. **New project:** name `rwa-sewa`, region **Mumbai (ap-south-1)** (closest to Delhi), plan Free to start.
   Set a strong DB password and save it in your password manager — **never paste it in chat**.
3. In the new project: **SQL Editor → paste `supabase/schema.sql` (repo root) → Run**. Tables for flats, dues,
   complaints (photo+GPS jsonb), notices, services, bookings, visitors, suggestions, roster/check-ins, meters.
4. Copy **Project URL** + **anon key** from Settings → API. (The `service_role` secret key stays server-only.)
5. Reconnect Supabase in Arena using **your** account so I can verify/apply migrations on the right project.
   (Do not create it in `sibuwash-sudo's Org` — that defeats the separation. The connected org currently
   has unrelated projects `Vidvat` and `instarwa`; leave those alone.)
6. Next code step (after 1–5): add `SUPABASE_URL` + keys as Vercel env vars and migrate `server/db.js`
   from JSON file to Supabase — API/frontend stay unchanged.

## Why separate projects (your "heavy project" point)
Isolated benches, usage/billing, env vars and backups per platform: a spike in RWA Sewa cannot
starve other projects, and each service can scale/be paused independently.
