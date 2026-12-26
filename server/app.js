// RWA Sewa — API server
// RWA management + resident services in one platform.
//
// Every /api route except the public ones below requires a signed-in user, and each route
// checks a permission from server/auth.js. Record access is scoped per role:
//   *.all  → every record (RWA committee / office)
//   *.own  → records for the user's flat (owner, tenant)
//   provider → bookings for the provider's own listing
//   gig_worker → own duty check-ins; all expected visitors
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const { loadDB, saveDB, uid, dbStatus, runInMode } = require("./db");
const A = require("./auth");
const G = require("./google");

const app = express();

app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
app.use(express.json());

// ---------- helpers ----------
// Async route wrapper. Write requests (POST/PATCH/DELETE) run one at a time inside this
// process: each handler does load -> mutate -> save on the whole document, so overlapping
// writes would otherwise overwrite each other. Reads run immediately.
let writeChain = Promise.resolve();
const wrap = (fn) => async (req, res) => {
  const run = async () => {
    try { await fn(req, res); }
    catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ error: e.message }); }
  };
  if (req.method === "GET") return run();
  const next = writeChain.then(run);
  writeChain = next.catch(() => {});
  return next;
};
const body = (req, allowed) =>
  Object.fromEntries(allowed.filter(k => req.body && req.body[k] !== undefined).map(k => [k, req.body[k]]));

// Masked contacts (founder decision, 24 Dec 2026): only the last 2 digits are ever visible.
function maskPhone(phone) {
  if (!phone) return phone;
  const digits = String(phone).replace(/\D/g, "");
  const last2 = digits.length >= 2 ? digits.slice(-2) : digits;
  return "••••••••" + last2;
}
function maskPhonesDeep(obj) {
  if (Array.isArray(obj)) return obj.map(maskPhonesDeep);
  if (obj && typeof obj === "object") {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = (k === "phone" || k === "ownerPhone") && v ? maskPhone(v) : maskPhonesDeep(v);
    }
    return out;
  }
  return obj;
}

// ---------- auth helpers ----------
// Returns the signed-in user (from the database, so role changes and disabling apply at once) or null.
async function currentUser(req) {
  if (!A.authConfigured()) return null;
  const token = A.parseCookies(req.headers.cookie)[A.COOKIE];
  const data = A.readToken(token);
  if (!data) return null;
  const db = await loadDB();
  const user = (db.users || []).find(u => u.id === data.uid);
  if (!user || user.active === false) return null;
  if ((data.v || 0) !== (user.sessionVersion || 0)) return null; // revoked by logout or password change
  // Super admin may "view as" another role (headers X-View-Role, X-View-Flat). The identity stays the same;
  // the role and flat change for this request only, so the screen and the server both show what that role sees.
  const viewRole = req.headers["x-view-role"];
  if (user.role === "super_admin" && viewRole && viewRole !== "super_admin" && A.LIVE_ROLE_IDS.includes(String(viewRole))) {
    // The flat must be one in the society's registry. Anything else shows as no flat.
    // The client sends the flat percent-encoded, because browsers only allow Latin-1 in header values.
    const asked = flatKey(decodeHeader(req.headers["x-view-flat"]));
    const viewFlat = asked && registryFlat(db, asked) ? asked : "-";
    const role = String(viewRole);
    return { ...user, realRole: "super_admin", role, flat: viewFlat, viewingAs: true, perms: A.effectivePerms(role, db.secretaryPerms) };
  }
  // A copy with this request's permissions (Secretary permissions come from the database, so changes apply at once).
  return { ...user, realRole: user.role, perms: permsOf(user, db) };
}
const requireUser = (req, res, next) => wrap(async () => {
  if (!A.authConfigured()) return res.status(503).json({ error: "Sign-in is not configured on this server." });
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Please sign in." });
  req.user = user;
  // Demo data: only for the RWA committee and the super admin, and only when they ask for it (X-Data-Mode: demo).
  // Demo records are fake. Real and demo data never mix, so a presentation cannot change real records.
  const canDemo = ["rwa_admin", "super_admin"].includes(user.realRole || user.role);
  if (canDemo && req.headers["x-data-mode"] === "demo") return runInMode("demo", () => next());
  next();
})(req, res);
// Route-level permission check. Pass any of the listed permissions.
const need = (...perms) => (req, res, next) =>
  A.canAny(req.user, perms) ? next() : res.status(403).json({ error: "Your role cannot do this." });
const isAdmin = (u) => A.can(u, "complaints.read.all");
// An owner whose records the committee has not shown yet gets the waiting member's access.
const permsOf = (u, db) => A.effectivePerms(u.role, db.secretaryPerms);
const ownFlat = (u, item, key = "flat") => !!u && item[key] === u.flat;

// Public API routes. Everything else under /api needs a signed-in user.
// stats is public on purpose: aggregate counts only, used by the landing page.
const PUBLIC_API = new Set(["/health", "/stats", "/auth/login", "/auth/logout", "/auth/roles", "/auth/me", "/report-verify",
  "/auth/google/start", "/auth/google/callback", "/auth/google/pending", "/auth/google/complete"]);
app.use("/api", (req, res, next) => (PUBLIC_API.has(req.path) ? next() : requireUser(req, res, next)));

// The society the app is working in. The single-society record wins when it has a name; otherwise the first
// society added on the Societies screen is used, so the header and hero follow what the super admin set up.
// The stored record of the society being worked in (the object itself, so changes can be applied to it).
function currentSocietyRecord(db) {
  if (db.society && db.society.name) return db.society;
  return (db.societies || [])[0] || null;
}
function currentSociety(db) {
  const r = currentSocietyRecord(db);
  if (r && r === db.society) return db.society;
  return r ? { id: r.id, name: r.name, area: r.area || "", city: r.city || "Delhi", towers: r.towers ?? 0, flats: r.flats ?? 0 } : (db.society || {});
}

// ---------- health & stats ----------
app.get("/api/health", (req, res) => res.json({ ok: true, name: "RWA Sewa", version: "0.1.0", time: new Date().toISOString(), db: dbStatus() }));

app.get("/api/stats", wrap(async (req, res) => {
  const db = await loadDB();
  res.json({
    society: currentSociety(db),
    openComplaints: db.complaints.filter(c => c.status !== "Resolved").length,
    totalComplaints: db.complaints.length,
    notices: db.notices.length,
    providers: db.services.length,
    availableProviders: db.services.filter(s => s.available).length,
    bookings: db.bookings.length,
    expectedVisitors: db.visitors.filter(v => v.status === "Expected").length,
    totalFlats: (db.flats || []).length,
    vacantFlats: (db.flats || []).filter(f => f.occupantType === "Vacant").length,
    pendingDues: (db.dues || []).filter(d => d.status !== "Paid").length,
    pendingDuesFlats: new Set((db.dues || []).filter(d => d.status !== "Paid").map(d => d.flat)).size,
    pendingDuesAmount: (db.dues || []).filter(d => d.status !== "Paid").reduce((s, d) => s + dueRemaining(db, d), 0),
    prepaidMeters: (db.meters || []).filter(m => m.type === "Prepaid").length,
    lowBalanceMeters: (db.meters || []).filter(m => m.type === "Prepaid" && Number(m.balance) < 300).length,
    dutyCheckins: (db.dutyCheckins || []).length,
  });
}));

// ---------- auth ----------
const DUMMY_HASH = A.hashPassword("not-a-real-password"); // equalises timing for unknown usernames

app.get("/api/auth/roles", (req, res) => res.json({
  roles: A.LIVE_ROLE_IDS.map(id => ({ id, ...A.ROLES[id] })),
  upcoming: A.UPCOMING_ROLES,
}));

app.get("/api/auth/me", wrap(async (req, res) => {
  if (!A.authConfigured()) return res.status(503).json({ error: "Sign-in is not configured on this server." });
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Please sign in." });
  res.json({ user: { ...A.publicUser(user), realRole: user.realRole, viewingAs: user.viewingAs === true }, permissions: user.perms });
}));

app.post("/api/auth/login", wrap(async (req, res) => {
  if (!A.authConfigured()) return res.status(503).json({ error: "Sign-in is not configured on this server." });
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  if (!username || !password) return res.status(400).json({ error: "Enter your username and password." });
  const key = A.throttleKey(req.ip, username);
  if (A.isThrottled(key)) return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });

  const db = await loadDB();
  const user = (db.users || []).find(u => u.username.toLowerCase() === username.toLowerCase());
  const ok = user ? A.verifyPassword(password, user.passwordHash) : (A.verifyPassword(password, DUMMY_HASH), false);
  if (!ok || !user || user.active === false) {
    A.recordFailure(key);
    return res.status(401).json({ error: "Wrong username or password." });
  }
  A.clearFailures(key);
  res.setHeader("Set-Cookie", A.sessionCookie(A.signToken(user.id, user.sessionVersion || 0)));
  res.json({ user: A.publicUser(user), permissions: permsOf(user, db) });
}));

app.post("/api/auth/logout", wrap(async (req, res) => {
  const data = A.readToken(A.parseCookies(req.headers.cookie)[A.COOKIE]);
  if (data && A.authConfigured()) {
    const db = await loadDB();
    const user = (db.users || []).find(u => u.id === data.uid);
    if (user) { user.sessionVersion = (user.sessionVersion || 0) + 1; await saveDB(db); }
  }
  res.setHeader("Set-Cookie", A.clearCookie());
  res.json({ ok: true });
}));

app.post("/api/auth/password", requireUser, wrap(async (req, res) => {
  const current = String(req.body?.current || "");
  const next = String(req.body?.new || "");
  if (next.length < 8) return res.status(400).json({ error: "The new password must be at least 8 characters." });
  const db = await loadDB();
  const user = db.users.find(u => u.id === req.user.id);
  if (!A.verifyPassword(current, user.passwordHash)) return res.status(401).json({ error: "Current password is wrong." });
  user.passwordHash = A.hashPassword(next);
  user.sessionVersion = (user.sessionVersion || 0) + 1; // other sessions end; this one is re-issued below
  await saveDB(db);
  res.setHeader("Set-Cookie", A.sessionCookie(A.signToken(user.id, user.sessionVersion)));
  res.json({ ok: true });
}));

// ---------- owner invitations (committee sends, the owner accepts with the same Google email) ----------
const INVITE_DAYS = 14;
const inviteStatus = (i) => (i.status === "sent" && i.expiresAt < new Date().toISOString() ? "expired" : i.status);
// Returns { user } or { error: code }. The invite is used once. Mobile and email entered by the committee are approved.
function acceptInvite(db, invite, claims, existing) {
  if (!invite || inviteStatus(invite) !== "sent") return { error: "invite_invalid" };
  if (String(claims.email || "").toLowerCase() !== invite.email) return { error: "invite_email" };
  const f = registryFlat(db, invite.flat);
  if (!f || (ownerAccountFor(db, invite.flat) && ownerAccountFor(db, invite.flat).id !== existing?.id)) return { error: "invite_invalid" };
  const now = new Date().toISOString();
  const approved = { role: "owner", flat: invite.flat, verified: true, active: true, ownerStatus: "approved", approvedBy: `invite:${invite.createdBy}`, approvedAt: now, name: invite.name, phone: invite.phone };
  let u = existing;
  if (u) { Object.assign(u, approved); delete u.claim; }
  else {
    u = { id: uid("u"), username: claims.email, email: claims.email, googleSub: claims.sub, sessionVersion: 0, requestedAt: now, ...approved };
    db.users.push(u);
  }
  u.email = claims.email;
  const occ = OCCUPANCY[invite.occupancy];
  if (occ) Object.assign(f, { occupantType: occ.occupantType, status: occ.status });
  Object.assign(f, { owner: invite.name, ownerPhone: invite.phone, ownerEmail: invite.email });
  Object.assign(invite, { status: "accepted", acceptedAt: now, userId: u.id });
  return { user: u };
}

// ---------- Continue with Google ----------
// Flow: /start → Google → /callback. Known email (or known Google id) → signed in.
// Unknown → short-lived sign-up cookie → /login?step=complete → /complete creates a "pending" user.
const googleRedirect = (res, query) => res.redirect(302, `/login?${query}`);
const cookieJar = (req) => A.parseCookies(req.headers.cookie);

app.get("/api/auth/google/start", wrap(async (req, res) => {
  if (!G.configured()) return googleRedirect(res, "error=google_off");
  const state = G.newState();
  const inv = String(req.query.invite || "").slice(0, 80);
  res.setHeader("Set-Cookie", G.cookieHeader(G.STATE_COOKIE, A.signData({ s: state, t: "oauth", inv }, G.STATE_MS), G.STATE_MS, req));
  res.redirect(302, G.authUrl(req, state));
}));

app.get("/api/auth/google/callback", wrap(async (req, res) => {
  const clearState = G.clearHeader(G.STATE_COOKIE, req);
  const fail = (code) => { res.setHeader("Set-Cookie", clearState); return googleRedirect(res, `error=${code}`); };
  if (!G.configured()) return fail("google_off");
  if (req.query.error) return fail("google_denied");
  const st = A.readData(cookieJar(req)[G.STATE_COOKIE]);
  if (!st || st.t !== "oauth" || !req.query.state || st.s !== String(req.query.state)) return fail("google_state");
  if (!req.query.code) return fail("google_failed");

  let claims;
  try { claims = G.verifyClaims(await G.exchangeCode(req, String(req.query.code))); }
  catch (e) { console.error("[google] sign-in failed:", e.message); return fail("google_failed"); }

  const db = await loadDB();
  db.users ||= [];
  const inviteToken = String(st.inv || "");
  const invite = inviteToken ? (db.invites || []).find(i => i.token === inviteToken) : null;
  if (inviteToken && !invite) return fail("invite_invalid");
  let user = db.users.find(u => u.googleSub === claims.sub)
    || (claims.email && db.users.find(u => (u.email || "").toLowerCase() === claims.email));
  if (user) {
    if (user.active === false) return fail("disabled");
    if (!user.googleSub) { user.googleSub = claims.sub; await saveDB(db); }
    // An invitation turns a waiting member with the same email into the invited owner.
    if (invite && isPending(user)) {
      const r = acceptInvite(db, invite, claims, user);
      if (r.error) return fail(r.error);
      await saveDB(db);
    }
    res.setHeader("Set-Cookie", [clearState, G.clearHeader(G.SIGNUP_COOKIE, req),
      A.sessionCookie(A.signToken(user.id, user.sessionVersion || 0))]);
    return res.redirect(302, "/app");
  }
  if (invite) {
    const r = acceptInvite(db, invite, claims, null);
    if (r.error) return fail(r.error);
    await saveDB(db);
    res.setHeader("Set-Cookie", [clearState, G.clearHeader(G.SIGNUP_COOKIE, req), A.sessionCookie(A.signToken(r.user.id, 0))]);
    return res.redirect(302, "/app");
  }
  // New person: they must choose a role on the sign-up form. The Google details are kept in a signed cookie.
  res.setHeader("Set-Cookie", [clearState, G.cookieHeader(G.SIGNUP_COOKIE, A.signData({ sub: claims.sub, email: claims.email, name: claims.name, t: "signup" }, G.SIGNUP_MS), G.SIGNUP_MS, req)]);
  return googleRedirect(res, "step=complete");
}));

// What the sign-up form shows: the verified Google name and email. Nothing else.
app.get("/api/auth/google/pending", wrap(async (req, res) => {
  const d = A.readData(cookieJar(req)[G.SIGNUP_COOKIE]);
  if (!d || d.t !== "signup") return res.status(401).json({ error: "Start with Continue with Google." });
  res.json({ name: d.name || "", email: d.email });
}));

// ---------- flat claims: one flat, one owner account ----------
// A person who says they own a flat (or is a family member of the owner) picks a flat that is already in the registry.
// Owner claims go to the committee. Family claims go to the flat's owner account, not the committee.
const decodeHeader = (v) => { try { return decodeURIComponent(String(v ?? "")); } catch { return String(v ?? ""); } };
const flatKey = (v) => String(v ?? "").trim().toUpperCase().replace(/\s+/g, "").slice(0, 20);
const OCCUPANCY = {
  self: { label: "Lives in the flat", occupantType: "Owner", status: "Owner Occupied" },
  rented: { label: "Rented out", occupantType: "Tenant", status: "Tenant Occupied" },
  vacant: { label: "Kept empty", occupantType: "Vacant", status: "Vacant — Handovered, not occupied" },
};
const FLAT_ROLES = ["owner", "tenant", "manager"];
const ownerAccountFor = (db, flat) => (db.users || []).find(u => u.role === "owner" && u.active !== false && flatKey(u.flat) === flat);
const registryFlat = (db, flat) => (db.flats || []).find(f => flatKey(f.flat) === flat);
// Flat numbers for the claim form. Only the number and whether it already has an owner account. No names.
const flatChoices = (db) => (db.flats || []).filter(f => f.flat)
  .map(f => ({ flat: f.flat, hasOwner: !!ownerAccountFor(db, flatKey(f.flat)) }))
  .sort((a, b) => String(a.flat).localeCompare(String(b.flat), undefined, { numeric: true }));
// Checks one claim. Returns { claim } or { status, error }.
// Owner claim: the flat must have no owner account yet. Family claim: if the flat has an owner account it waits for
// that owner; if not, the family member becomes the owner claim for committee approval (occupancy answer required).
const claimFor = (db, kind, flatRaw, occupancy) => {
  const flat = flatKey(flatRaw);
  if (!flat) return { status: 400, error: "Choose your flat number from the list." };
  if (!registryFlat(db, flat)) return { status: 400, error: `Flat ${flat} is not in the society's flat list. Check the number.` };
  if (kind === "manager") return { claim: { kind: "manager", flat } }; // managers need no owner answer; the committee decides
  const hasOwner = !!ownerAccountFor(db, flat);
  if (kind === "family" && hasOwner) return { claim: { kind: "family", flat } };
  if (!OCCUPANCY[occupancy]) return { status: 400, error: "Tell us whether the flat is lived in by you, rented out, or kept empty." };
  if (hasOwner) return { status: 409, error: `Flat ${flat} already has an owner account. Only one owner can be attached to a flat.` };
  return { claim: { kind: "owner", flat, occupancy, ...(kind === "family" ? { fromFamily: true } : {}) } };
};
// The sign-up form shows flat numbers only, so the claimant can pick one.
app.get("/api/auth/google/flats", wrap(async (req, res) => {
  const d = A.readData(cookieJar(req)[G.SIGNUP_COOKIE]);
  if (!d || d.t !== "signup") return res.status(401).json({ error: "Start with Continue with Google." });
  res.json({ flats: flatChoices(await loadDB()) });
}));
// Same list for a signed-in member who is still waiting and needs to name their flat.
app.get("/api/claim/flats", wrap(async (req, res) => {
  if (req.user.role !== "visitor") return res.status(403).json({ error: "Only a member waiting for approval can choose a flat here." });
  res.json({ flats: flatChoices(await loadDB()) });
}));

// Creates a registered member (role "visitor", not verified) and signs them in straight away.
// The committee can verify them later (badge) and assign a role. No role is asked at sign-up.
app.post("/api/auth/google/complete", wrap(async (req, res) => {
  const clear = G.clearHeader(G.SIGNUP_COOKIE, req);
  const d = A.readData(cookieJar(req)[G.SIGNUP_COOKIE]);
  if (!d || d.t !== "signup") return res.status(401).json({ error: "Start with Continue with Google." });
  const name = String(req.body?.name || d.name || "").trim().slice(0, 80);
  const kind = ["owner", "family", "manager"].includes(req.body?.kind) ? req.body.kind : "none";
  const flat = flatKey(req.body?.flat);
  const occupancy = String(req.body?.occupancy || "");
  const phone = String(req.body?.phone || "").trim().slice(0, 20);
  if (!name) return res.status(400).json({ error: "Enter your full name." });
  if (phone.replace(/\D/g, "").length < 10) return res.status(400).json({ error: "Enter a 10-digit mobile number." });

  const db = await loadDB(); db.users ||= [];
  if (db.users.some(u => u.googleSub === d.sub || (u.email || "").toLowerCase() === d.email)) {
    res.setHeader("Set-Cookie", clear);
    return res.status(409).json({ error: "An account already exists for this Google account. Sign in again." });
  }
  let claim = null;
  if (kind !== "none") {
    const r = claimFor(db, kind, flat, occupancy);
    if (r.error) return res.status(r.status).json({ error: r.error });
    claim = r.claim;
  }
  const item = {
    id: uid("u"), name, username: d.email, email: d.email, googleSub: d.sub,
    role: "visitor", verified: false, flat: "-",
    phone, active: true, sessionVersion: 0, requestedAt: new Date().toISOString(),
    ...(claim ? { claim } : {}),
  };
  db.users.push(item); await saveDB(db);
  res.setHeader("Set-Cookie", [clear, A.sessionCookie(A.signToken(item.id, 0))]);
  res.status(201).json({ user: A.publicUser(item), permissions: permsOf(item, db) });
}));

// A waiting member names their flat. The flat is not attached here: it is attached only when the society approves.
app.post("/api/claim", wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.users || []).find(u => u.id === req.user.id);
  if (!item || !isPending(item)) return res.status(403).json({ error: "Only a registered member who is waiting for approval can send a flat request." });
  const kind = ["owner", "family", "manager"].includes(req.body?.kind) ? req.body.kind : "";
  if (!kind) return res.status(400).json({ error: "Choose whether you own the flat or are a family member of the owner." });
  const r = claimFor(db, kind, req.body?.flat, String(req.body?.occupancy || ""));
  if (r.error) return res.status(r.status).json({ error: r.error });
  Object.assign(item, { claim: r.claim, flat: "-", requestedAt: new Date().toISOString() });
  await saveDB(db);
  res.json({ ok: true, claim: r.claim });
}));

// ---------- top official dashboard (super admin only) ----------
// Achieved goals and work still to be done. Counts come from the same data the rest of the app uses,
// so it follows demo or real mode. The screen polls this every few seconds for a live view.
const ROLE_COUNT_KEYS = { manager: "managers", family: "familyMembers", owner: "owners", tenant: "tenants", service_provider: "serviceProviders", gig_worker: "guardsAndGigWorkers", rwa_admin: "committee", secretary: "secretaries", family: "familyMembers", visitor: "registeredNotVerified", super_admin: "superAdmins" };
app.get("/api/overview", need("dashboard.overview"), wrap(async (req, res) => {
  const db = await loadDB();
  const users = db.users || [];
  const byRole = {};
  for (const id of Object.keys(ROLE_COUNT_KEYS)) byRole[ROLE_COUNT_KEYS[id]] = 0;
  for (const u of users) { const k = ROLE_COUNT_KEYS[u.role]; if (k) byRole[k]++; }
  const dues = db.dues || [];
  const unpaid = dues.filter(d => d.status !== "Paid");
  const payments = db.payments || [];
  const now = new Date();
  const monthPrefix = now.toISOString().slice(0, 7);
  const monthSum = payments.filter(p => String(p.paidOn || "").startsWith(monthPrefix)).reduce((s, p) => s + Number(p.amount || 0), 0);
  const complaints = db.complaints || [];
  const openComplaints = complaints.filter(c => c.status !== "Resolved");
  // Top gig workers: best rating, then most jobs.
  const topProviders = [...(db.services || [])]
    .sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || (Number(b.jobs) || 0) - (Number(a.jobs) || 0))
    .slice(0, 3).map(s => ({ name: s.name, trade: s.trade, rating: Number(s.rating) || 0, jobs: Number(s.jobs) || 0 }));
  // Top guards: most duty check-ins.
  const checkinCounts = {};
  for (const c of db.dutyCheckins || []) checkinCounts[c.staff] = (checkinCounts[c.staff] || 0) + 1;
  const topGuards = Object.entries(checkinCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, checkins]) => ({ name, checkins }));
  // Top flats: most dues paid in full this month is not tracked yet, so list flats with the most paid dues.
  const paidByFlat = {};
  for (const d of dues) if (d.status === "Paid") paidByFlat[d.flat] = (paidByFlat[d.flat] || 0) + 1;
  const topFlats = Object.entries(paidByFlat).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([flat, paid]) => ({ flat, paidDues: paid }));
  const flats = db.flats || [];
  res.json({
    generatedAt: now.toISOString(),
    achieved: {
      societies: (db.societies || []).length,
      chairpersons: (db.societies || []).reduce((s, x) => s + ((x.chairpersons || []).length), 0),
      users: users.length,
      ...byRole,
      flats: flats.length,
      occupiedFlats: flats.filter(f => f.occupantType && f.occupantType !== "Vacant").length,
      guardsOnRoster: (db.roster || []).length,
      fundsCollected: payments.reduce((s, p) => s + Number(p.amount || 0), 0),
      fundsThisMonth: monthSum,
      duesPaidInFull: dues.filter(d => d.status === "Paid").length,
    },
    pending: {
      pendingDues: unpaid.length,
      pendingDuesFlats: new Set(unpaid.map(d => d.flat)).size,
      pendingDuesAmount: unpaid.reduce((s, d) => s + dueRemaining(db, d), 0),
      pendingComplaints: openComplaints.length,
      highPriorityComplaints: openComplaints.filter(c => c.priority === "High").length,
      pendingVerifications: users.filter(u => u.role === "visitor" && !u.verified).length,
      disabledAccounts: users.filter(u => u.active === false).length,
    },
    topPerformers: { gigWorkers: topProviders, guards: topGuards, flats: topFlats },
  });
}));

// ---------- societies and chairpersons (super admin only) ----------
const CHAIR_TITLES = ["Chairman", "President", "Secretary", "Treasurer", "Member"];
const digits = (v) => String(v || "").replace(/\D/g, "");
// A date from the form: "" when empty, the YYYY-MM-DD string when valid, null when not a date.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function dateOrEmpty(v) {
  const t = String(v || "").trim();
  if (!t) return "";
  return DATE_RE.test(t) && !Number.isNaN(Date.parse(t)) ? t : null;
}
// Tenure is current when it has started and has not ended.
const tenureCurrent = (c) => (!c.tenureStart || c.tenureStart <= todayIso()) && (!c.tenureEnd || c.tenureEnd >= todayIso());
// Validates the chairperson list. Returns { list } or { error }.
function cleanChairpersons(input) {
  if (input === undefined) return { list: null };
  if (!Array.isArray(input)) return { error: "chairpersons must be a list" };
  const list = [];
  for (const c of input) {
    const name = String(c?.name || "").trim();
    const title = String(c?.title || "");
    if (!name) return { error: "Each chairperson needs a name" };
    if (!CHAIR_TITLES.includes(title)) return { error: "Title must be one of: " + CHAIR_TITLES.join(", ") };
    // A masked number (••••••••42) sent back by the dashboard means "keep the stored number".
    const raw = String(c.phone || "");
    const phone = raw.includes("•") ? "" : digits(raw);
    if (phone && phone.length !== 10) return { error: "Mobile numbers must be 10 digits" };
    const email = String(c.email || "").trim().toLowerCase();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid email for " + name };
    const tenureStart = dateOrEmpty(c.tenureStart), tenureEnd = dateOrEmpty(c.tenureEnd);
    if (tenureStart === null || tenureEnd === null) return { error: "Tenure dates must be real dates (YYYY-MM-DD)" };
    if (tenureStart && tenureEnd && tenureEnd < tenureStart) return { error: "Tenure end must be after tenure start" };
    list.push({ id: c.id || uid("cp"), title, name, phone, email, tenureStart, tenureEnd, userId: String(c.userId || "") });
  }
  return { list };
}
const publicSociety = (s) => ({ ...s, chairpersons: (s.chairpersons || []).map(c => ({ ...c, phone: maskPhone(c.phone) })) });
// Society profile: basic facts, registration, address and location (for matching services near a user),
// facilities, money and contact. Everything optional except name, area and the counts. Returns { fields } or { error }.
const SOCIETY_TYPES = ["Group housing / apartments", "Builder floors", "DDA flats", "Villas / independent houses", "Mixed"];
const SOCIETY_AMENITIES = ["Lift", "Power backup", "Parking", "Visitor parking", "Security guards", "CCTV", "Gym", "Swimming pool", "Park / garden", "Clubhouse", "Community hall", "Kids play area", "Water tanker / borewell", "Rainwater harvesting", "Solar", "EV charging"];
const trimTo = (v, n) => String(v ?? "").trim().slice(0, n);
const numOrNull = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
const societyFields = (req) => {
  const b = req.body || {};
  const name = trimTo(b.name, 120), area = trimTo(b.area, 160), city = trimTo(b.city || "Delhi", 60);
  const towers = Number(b.towers ?? 0), flats = Number(b.flats ?? 0);
  if (!name || !area) return { error: "Society name and area are required" };
  if (!Number.isInteger(towers) || towers < 0 || !Number.isInteger(flats) || flats < 0) return { error: "Towers and flats must be whole numbers" };
  const type = trimTo(b.type, 60);
  if (type && !SOCIETY_TYPES.includes(type)) return { error: "Choose a valid society type" };
  const yearBuilt = numOrNull(b.yearBuilt);
  if (yearBuilt !== null && (!Number.isInteger(yearBuilt) || yearBuilt < 1900 || yearBuilt > new Date().getFullYear() + 1)) return { error: "Year built must be a valid year" };
  const pincode = trimTo(b.pincode, 6);
  if (pincode && !/^\d{6}$/.test(pincode)) return { error: "Pincode must be 6 digits" };
  // GSTIN: 15 characters, e.g. 07AAAAA0000A1Z5. Blank is allowed (not every society has one).
  const gstNo = trimTo(b.gstNo, 15).toUpperCase();
  if (gstNo && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstNo)) return { error: "GST number must be a valid 15-character GSTIN" };
  // PAN: 10 characters (AAAAA9999A). TAN: 10 characters (AAAA99999A). Blank is allowed.
  const panNo = trimTo(b.panNo, 10).toUpperCase();
  if (panNo && !/^[A-Z]{5}\d{4}[A-Z]$/.test(panNo)) return { error: "PAN must be 10 characters, for example AAAPL1234C" };
  const tanNo = trimTo(b.tanNo, 10).toUpperCase();
  if (tanNo && !/^[A-Z]{4}\d{5}[A-Z]$/.test(tanNo)) return { error: "TAN must be 10 characters, for example DELA12345B" };
  const latitude = numOrNull(b.latitude), longitude = numOrNull(b.longitude);
  if ((latitude === null) !== (longitude === null)) return { error: "Enter both latitude and longitude, or neither" };
  if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) return { error: "Latitude must be between -90 and 90" };
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) return { error: "Longitude must be between -180 and 180" };
  const maintenance = numOrNull(b.maintenanceMonthly);
  if (maintenance !== null && (!Number.isFinite(maintenance) || maintenance < 0)) return { error: "Maintenance must be a positive amount" };
  const officePhone = digits(b.officePhone);
  if (officePhone && officePhone.length !== 10) return { error: "Office phone must be 10 digits" };
  const officeEmail = trimTo(b.officeEmail, 120).toLowerCase();
  if (officeEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(officeEmail)) return { error: "Enter a valid office email" };
  const website = trimTo(b.website, 160);
  if (website && !/^https?:\/\/[^\s]+$/i.test(website)) return { error: "Website must start with http:// or https://" };
  const amenities = (Array.isArray(b.amenities) ? b.amenities : []).map(a => trimTo(a, 40)).filter(a => SOCIETY_AMENITIES.includes(a));
  return { fields: {
    name, area, city, towers, flats,
    type, yearBuilt, registrationNo: trimTo(b.registrationNo, 60), rwaRegistrationNo: trimTo(b.rwaRegistrationNo, 60), gstNo, panNo, tanNo,
    addressLine: trimTo(b.addressLine, 200), locality: trimTo(b.locality, 100), state: trimTo(b.state || "Delhi", 60), pincode,
    landmark: trimTo(b.landmark, 160), nearestMetro: trimTo(b.nearestMetro, 120), latitude, longitude,
    amenities: [...new Set(amenities)], maintenanceMonthly: maintenance,
    officePhone, officeEmail, website, notes: trimTo(b.notes, 1000),
  } };
};
app.get("/api/societies", need("societies.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  res.json((db.societies || []).map(publicSociety));
}));
app.post("/api/societies", need("societies.manage"), wrap(async (req, res) => {
  const sf = societyFields(req);
  if (sf.error) return res.status(400).json({ error: sf.error });
  const f = sf.fields;
  const cp = cleanChairpersons(req.body?.chairpersons);
  if (cp.error) return res.status(400).json({ error: cp.error });
  const db = await loadDB(); db.societies ||= [];
  if (db.societies.some(s => s.name.toLowerCase() === f.name.toLowerCase() && s.area.toLowerCase() === f.area.toLowerCase())) {
    return res.status(409).json({ error: "A society with this name and area already exists" });
  }
  const item = { id: uid("soc"), ...f, chairpersons: cp.list || [], createdAt: new Date().toISOString() };
  db.societies.push(item); await saveDB(db);
  res.status(201).json(publicSociety(item));
}));
app.patch("/api/societies/:id", need("societies.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.societies || []).find(s => s.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  const sf = societyFields(req);
  if (sf.error) return res.status(400).json({ error: sf.error });
  const cp = cleanChairpersons(req.body?.chairpersons);
  if (cp.error) return res.status(400).json({ error: cp.error });
  Object.assign(item, sf.fields);
  if (cp.list) {
    // Keep the stored phone and email when the client sends back a masked phone.
    item.chairpersons = cp.list.map(c => {
      const old = (item.chairpersons || []).find(o => o.id === c.id);
      return { ...c, phone: c.phone || (old ? old.phone : "") };
    });
  }
  await saveDB(db);
  res.json(publicSociety(item));
}));

// ---------- approvals: new registered members wait here until the committee approves them ----------
// A registered member signs up with role "visitor" and verified false. Approving sets their real role,
// flat and verified badge. Rejecting disables the login (it can be re-enabled on Users & Roles).
const isPending = (u) => u.role === "visitor" && u.verified !== true && u.active !== false;
// The committee's queue. Family members are decided by the flat's owner account, so they are not listed here.
const isCommitteeQueue = (u) => isPending(u) && u.claim?.kind !== "family";
// Search for approvals (?q=): name, username, email, flat, role, decision, who approved or rejected, or the full mobile number.
const approvalQuery = (req) => String(req.query.q || "").trim().toLowerCase().slice(0, 100);
const approvalMatches = (u, q) => {
  if (!q) return true;
  const decision = u.approvedAt && (!u.rejectedAt || u.approvedAt >= u.rejectedAt) ? "approved" : u.rejectedAt ? "rejected" : "";
  const text = [u.name, u.username, u.email, u.flat, A.publicUser(u).roleLabel, decision, u.approvedBy, u.rejectedBy].join(" ").toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  return text.includes(q) || (!!qDigits && String(u.phone || "").replace(/\D/g, "").includes(qDigits));
};
app.get("/api/approvals", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const q = approvalQuery(req);
  const all = (db.users || []).filter(isCommitteeQueue);
  const pending = all.filter(u => approvalMatches(u, q))
    .sort((a, b) => String(a.requestedAt || "").localeCompare(String(b.requestedAt || "")))
    .map(u => ({
      id: u.id, name: u.name, email: u.email || "", phone: maskPhone(u.phone), flat: u.flat && u.flat !== "-" ? u.flat : "", requestedAt: u.requestedAt || null,
      claim: u.claim ? { kind: u.claim.kind, flat: u.claim.flat, fromFamily: !!u.claim.fromFamily, occupancy: u.claim.occupancy ? OCCUPANCY[u.claim.occupancy]?.label || "" : "" } : null,
    }));
  res.json({ pending, count: all.length });
}));
// History: everyone the committee has approved or rejected, newest first. Mobile numbers stay masked.
app.get("/api/approvals/history", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const q = approvalQuery(req);
  const rows = (db.users || [])
    .filter(u => u.approvedAt || u.rejectedAt)
    .map(u => {
      const approved = u.approvedAt && (!u.rejectedAt || u.approvedAt >= u.rejectedAt);
      return {
        id: u.id, name: u.name, username: u.username, email: u.email || "", phone: maskPhone(u.phone),
        flat: u.flat && u.flat !== "-" ? u.flat : "", roleLabel: A.publicUser(u).roleLabel,
        decision: approved ? "approved" : "rejected",
        by: (approved ? u.approvedBy : u.rejectedBy) || "",
        at: (approved ? u.approvedAt : u.rejectedAt) || null,
        _u: u,
      };
    })
    .filter(r => approvalMatches(r._u, q))
    .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")))
    .map(({ _u, ...r }) => r);
  res.json({ history: rows.slice(0, 500), total: rows.length });
}));
app.post("/api/approvals/:id/approve", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.users || []).find(u => u.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (!isPending(item)) return res.status(409).json({ error: "This person is not waiting for approval." });
  if (item.claim?.kind === "family") return res.status(409).json({ error: "Family members are approved by the flat's owner account." });
  const role = String(req.body?.role || "");
  if (!role || role === "visitor") return res.status(400).json({ error: "Choose the role to give this member." });
  if (!A.LIVE_ROLE_IDS.includes(role)) return res.status(400).json({ error: "Choose a valid role." });
  if (role === "super_admin" && req.user.role !== "super_admin") return res.status(403).json({ error: "Only a super admin can make a super admin." });
  if (role === "family") return res.status(400).json({ error: "Family members are approved by the flat's owner account." });
  // A claim fixes the flat. The committee cannot attach an owner claim to a different flat.
  // A flat claim fixes the flat only for an owner or tenant. Other roles never get a flat from a claim.
  const flat = FLAT_ROLES.includes(role) ? (item.claim?.flat || flatKey(req.body?.flat)) : "";
  if (FLAT_ROLES.includes(role) && !flat) return res.status(400).json({ error: "Owners, tenants and managers need a flat." });
  if (FLAT_ROLES.includes(role) && !registryFlat(db, flat)) return res.status(409).json({ error: `Flat ${flat} is not in the flat list.` });
  if (role === "owner") {
    if (!registryFlat(db, flat)) return res.status(409).json({ error: `Flat ${flat} is not in the flat list.` });
    const existing = ownerAccountFor(db, flat);
    if (existing && existing.id !== item.id) return res.status(409).json({ error: `Flat ${flat} already has an owner account (${existing.name}). Only one owner can be attached to a flat.` });
  }
  Object.assign(item, { role, flat: flat || "-", verified: true, active: true, approvedBy: req.user.username, approvedAt: new Date().toISOString() });
  // Committee approval opens the flat's records at once.
  if (role === "owner") item.ownerStatus = "approved";
  else delete item.ownerStatus;
  if (role === "owner" && item.claim?.kind === "owner") {
    const f = registryFlat(db, flat);
    const occ = OCCUPANCY[item.claim.occupancy];
    if (occ) Object.assign(f, { occupantType: occ.occupantType, status: occ.status });
    if (!f.owner) f.owner = item.name;
    if (!f.ownerPhone) f.ownerPhone = item.phone || "";
  }
  if (item.claim) item.claim = { ...item.claim, decidedAt: new Date().toISOString(), decidedBy: req.user.username, decision: "approved" };
  await saveDB(db);
  res.json({ user: A.publicUser(item) });
}));
app.post("/api/approvals/:id/reject", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.users || []).find(u => u.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (!isPending(item)) return res.status(409).json({ error: "This person is not waiting for approval." });
  Object.assign(item, { active: false, rejectedBy: req.user.username, rejectedAt: new Date().toISOString() });
  await saveDB(db);
  res.json({ ok: true });
}));

// ---------- society change requests (committee asks, super admin approves) ----------
// Committee members request changes to the society's details and to its office-bearers (adding a newly
// elected representative with a tenure, or ending an old one). Nothing changes until the super admin approves.
// Ending a tenure removes that person's committee access, unless they hold another current office-bearer post.
const COMMITTEE_TITLES = ["Chairman", "President", "Secretary", "Treasurer"];
const DETAIL_KEYS = ["name", "type", "area", "city", "towers", "flats", "yearBuilt", "registrationNo", "rwaRegistrationNo", "gstNo", "panNo", "tanNo", "addressLine", "locality", "state", "pincode", "landmark", "nearestMetro", "latitude", "longitude", "amenities", "maintenanceMonthly", "officePhone", "officeEmail", "website", "notes"];
const officeBearersView = (rec) => (rec.chairpersons || []).map(c => ({ id: c.id, title: c.title, name: c.name, phone: maskPhone(c.phone), email: c.email || "", tenureStart: c.tenureStart || "", tenureEnd: c.tenureEnd || "", userId: c.userId || "", current: tenureCurrent(c) }));
function requestView(r) { return { ...r }; }

// What the committee sees to prepare a request: the society as it is now and its office-bearers with tenure.
app.get("/api/society-requests/context", need("society.request"), wrap(async (req, res) => {
  const db = await loadDB();
  const rec = currentSocietyRecord(db);
  if (!rec) return res.json({ society: null, officeBearers: [] });
  const detail = {}; for (const k of DETAIL_KEYS) detail[k] = rec[k] ?? (k === "amenities" ? [] : "");
  res.json({ society: { id: rec.id, ...detail }, officeBearers: officeBearersView(rec) });
}));

// The super admin sees every request. Committee members see their own.
app.get("/api/society-requests", need("society.request"), wrap(async (req, res) => {
  const db = await loadDB();
  const all = db.changeRequests || [];
  const list = A.can(req.user, "society.approve") ? all : all.filter(r => r.requestedBy === req.user.username);
  res.json([...list].reverse().map(requestView));
}));

app.post("/api/society-requests", need("society.request"), wrap(async (req, res) => {
  const b = req.body || {};
  const kind = String(b.kind || "");
  const reason = trimTo(b.reason, 300);
  if (!["details", "add_office_bearer", "end_office_bearer"].includes(kind)) return res.status(400).json({ error: "Choose what to request." });
  const db = await loadDB(); db.changeRequests ||= [];
  const rec = currentSocietyRecord(db);
  if (!rec) return res.status(400).json({ error: "No society is set up yet. The super admin needs to add one first." });
  let payload;
  if (kind === "details") {
    const current = {}; for (const k of DETAIL_KEYS) current[k] = rec[k];
    const changes = {}; for (const k of DETAIL_KEYS) if (b.changes && b.changes[k] !== undefined) changes[k] = b.changes[k];
    if (Object.keys(changes).length === 0) return res.status(400).json({ error: "Change at least one detail." });
    const sf = societyFields({ body: { ...current, ...changes } });
    if (sf.error) return res.status(400).json({ error: sf.error });
    payload = { changes: Object.fromEntries(Object.keys(changes).map(k => [k, sf.fields[k]])) };
  } else if (kind === "add_office_bearer") {
    const c = b.chairperson || {};
    if (!String(c.tenureStart || "").trim()) return res.status(400).json({ error: "Enter when the new tenure starts." });
    const cp = cleanChairpersons([{ ...c, id: "" }]);
    if (cp.error) return res.status(400).json({ error: cp.error });
    const person = cp.list[0];
    if (!person.tenureStart) return res.status(400).json({ error: "Enter when the new tenure starts." });
    let userId = "";
    const username = trimTo(c.username, 60).toLowerCase();
    if (username) {
      const u = (db.users || []).find(x => x.username.toLowerCase() === username);
      if (!u) return res.status(400).json({ error: `No login named "${username}". Ask the person to sign up first, or leave it empty.` });
      userId = u.id;
    }
    payload = { chairperson: { ...person, id: "", userId } };
  } else {
    const cpId = String(b.chairpersonId || "");
    const cp = (rec.chairpersons || []).find(c => c.id === cpId);
    if (!cp) return res.status(404).json({ error: "That office-bearer was not found." });
    const endDate = dateOrEmpty(b.endDate);
    if (!endDate) return res.status(400).json({ error: "Enter the date the tenure ends (YYYY-MM-DD)." });
    if (cp.tenureStart && endDate < cp.tenureStart) return res.status(400).json({ error: "The end date is before the tenure starts." });
    payload = { chairpersonId: cp.id, endDate };
  }
  // The same change already waiting for a decision: refuse, so repeat clicks don't create copies.
  const same = JSON.stringify(payload);
  if (db.changeRequests.some(r => r.status === "pending" && r.societyId === rec.id && r.kind === kind && JSON.stringify(r.payload) === same)) {
    return res.status(409).json({ error: "This same request is already waiting for the super admin. Please wait for a decision." });
  }
  const item = { id: uid("req"), kind, societyId: rec.id, payload, reason, status: "pending",
    requestedBy: req.user.username, requestedByName: req.user.name, createdAt: new Date().toISOString() };
  db.changeRequests.push(item); await saveDB(db);
  res.status(201).json(requestView(item));
}));

// Approve: the super admin applies the change.
app.post("/api/society-requests/:id/approve", need("society.approve"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.changeRequests || []).find(r => r.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (item.status !== "pending") return res.status(409).json({ error: "This request is already decided." });
  const rec = currentSocietyRecord(db);
  if (!rec || rec.id !== item.societyId) return res.status(409).json({ error: "The society for this request is no longer set up." });
  const users = db.users || [];
  if (item.kind === "details") {
    Object.assign(rec, item.payload.changes);
  } else if (item.kind === "add_office_bearer") {
    const p = item.payload.chairperson;
    rec.chairpersons ||= [];
    rec.chairpersons.push({ ...p, id: uid("cp") });
    const u = p.userId && users.find(x => x.id === p.userId);
    if (u && COMMITTEE_TITLES.includes(p.title) && tenureCurrent(p)) {
      Object.assign(u, { role: "rwa_admin", active: true, verified: true });
    }
  } else if (item.kind === "end_office_bearer") {
    const cp = (rec.chairpersons || []).find(c => c.id === item.payload.chairpersonId);
    if (!cp) return res.status(409).json({ error: "That office-bearer is no longer listed." });
    cp.tenureEnd = item.payload.endDate;
    const u = cp.userId && users.find(x => x.id === cp.userId);
    if (u) {
      // Keep the committee role if they hold another current office-bearer post, in any society.
      const elsewhere = (db.societies || []).some(s => (s.chairpersons || []).some(c => c.userId === u.id && c.id !== cp.id && tenureCurrent(c)))
        || ((db.society && db.society !== rec) && (db.society.chairpersons || []).some(c => c.userId === u.id && c.id !== cp.id && tenureCurrent(c)));
      if (!elsewhere && u.role === "rwa_admin") {
        const others = users.filter(x => x.id !== u.id && x.role === "rwa_admin" && x.active !== false).length;
        if (others === 0) return res.status(409).json({ error: "This would leave no active committee member. Add the new representative first." });
        Object.assign(u, { role: "visitor", verified: false });
      }
    }
  }
  Object.assign(item, { status: "approved", decidedBy: req.user.username, decidedAt: new Date().toISOString() });
  await saveDB(db);
  res.json(requestView(item));
}));

app.post("/api/society-requests/:id/reject", need("society.approve"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.changeRequests || []).find(r => r.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (item.status !== "pending") return res.status(409).json({ error: "This request is already decided." });
  Object.assign(item, { status: "rejected", decidedBy: req.user.username, decidedAt: new Date().toISOString(), decisionNote: trimTo(req.body?.note, 300) });
  await saveDB(db);
  res.json(requestView(item));
}));

// ---------- secretary permissions (super admin only) ----------
// The super admin ticks which permissions the Secretary role has. Stored in the database.
app.get("/api/roles/secretary", need("roles.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  res.json({ permissions: A.effectivePerms("secretary", db.secretaryPerms), available: A.SECRETARY_GRANTABLE });
}));
app.put("/api/roles/secretary", need("roles.manage"), wrap(async (req, res) => {
  const list = req.body?.permissions;
  if (!Array.isArray(list) || list.some(p => typeof p !== "string")) return res.status(400).json({ error: "permissions must be a list of permission names" });
  const bad = list.filter(p => !A.SECRETARY_GRANTABLE.includes(p));
  if (bad.length) return res.status(400).json({ error: "Not allowed for the Secretary role: " + bad.join(", ") });
  const db = await loadDB();
  db.secretaryPerms = [...new Set(list)];
  await saveDB(db);
  res.json({ permissions: A.effectivePerms("secretary", db.secretaryPerms), available: A.SECRETARY_GRANTABLE });
}));

// ---------- users (RWA office manages logins and roles) ----------
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
app.get("/api/users", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  // Optional ?q= search: name, username, email, flat, role, or the mobile number (matched on the full stored digits).
  // Results still show the mobile masked.
  const q = String(req.query.q || "").trim().toLowerCase().slice(0, 100);
  const qDigits = q.replace(/\D/g, "");
  const out = [];
  for (const u of db.users || []) {
    const view = { ...A.publicUser(u), phone: maskPhone(u.phone) };
    if (q) {
      const text = [u.name, u.username, u.email, u.flat, view.roleLabel].join(" ").toLowerCase();
      const phoneDigits = String(u.phone || "").replace(/\D/g, "");
      if (!text.includes(q) && !(qDigits && phoneDigits.includes(qDigits))) continue;
    }
    out.push(view);
  }
  res.json(out);
}));
app.post("/api/users", need("users.manage"), wrap(async (req, res) => {
  const { name, role, flat, password } = req.body || {};
  const username = String(req.body?.username || "").trim().toLowerCase();
  if (!name || !USERNAME_RE.test(username)) return res.status(400).json({ error: "Name and a username (3–32 letters, digits, . _ -) are required." });
  if (!A.LIVE_ROLE_IDS.includes(role)) return res.status(400).json({ error: "Choose a valid role." });
  if (role === "super_admin" && req.user.role !== "super_admin") return res.status(403).json({ error: "Only a super admin can make a super admin." });
  if (["owner", "tenant"].includes(role) && !flat) return res.status(400).json({ error: "Owners and tenants need a flat." });
  if (String(password || "").length < 8) return res.status(400).json({ error: "The password must be at least 8 characters." });
  const db = await loadDB(); db.users ||= [];
  if (db.users.some(u => u.username.toLowerCase() === username)) return res.status(409).json({ error: "That username is taken." });
  const email = String(req.body.email || "").trim().toLowerCase();
  if (email && db.users.some(u => (u.email || "").toLowerCase() === email)) return res.status(409).json({ error: "That email is already linked to an account." });
  const item = { id: uid("u"), name: String(name), username, role, flat: flat || "-", phone: req.body.phone || "", active: true, passwordHash: A.hashPassword(password), ...(email ? { email } : {}) };
  db.users.push(item); await saveDB(db);
  res.status(201).json({ ...A.publicUser(item), phone: maskPhone(item.phone) });
}));
app.patch("/api/users/:id", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.users || []).find(u => u.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  const next = { ...item, ...body(req, ["name", "role", "flat", "active"]) };
  if (req.body.verified !== undefined) next.verified = req.body.verified === true;
  if (req.body.email !== undefined) {
    const email = String(req.body.email || "").trim().toLowerCase();
    if (email && (db.users || []).some(u => u.id !== item.id && (u.email || "").toLowerCase() === email)) return res.status(409).json({ error: "That email is already linked to an account." });
    next.email = email;
  }
  if (!A.LIVE_ROLE_IDS.includes(next.role)) return res.status(400).json({ error: "Choose a valid role." });
  if (next.role === "owner" && next.active !== false) {
    const fk = flatKey(next.flat);
    const ex = fk && ownerAccountFor(db, fk);
    if (!fk) return res.status(400).json({ error: "Owners need a flat." });
    if (ex && ex.id !== item.id) return res.status(409).json({ error: `Flat ${fk} already has an owner account (${ex.name}). Only one owner can be attached to a flat.` });
  }
  if ((item.role === "super_admin" || next.role === "super_admin") && req.user.role !== "super_admin") {
    return res.status(403).json({ error: "Only a super admin can change a super admin account." });
  }
  if (req.params.id === req.user.id && (next.active === false || next.role !== item.role)) {
    return res.status(400).json({ error: "You cannot disable or demote your own account." });
  }
  const activeAdmins = (db.users || []).filter(u => u.role === "rwa_admin" && u.active !== false && u.id !== item.id).length;
  if (item.role === "rwa_admin" && (next.role !== "rwa_admin" || next.active === false) && activeAdmins === 0) {
    return res.status(400).json({ error: "The society must keep at least one active RWA admin." });
  }
  Object.assign(item, next);
  if (req.body.password !== undefined) {
    if (String(req.body.password).length < 8) return res.status(400).json({ error: "The password must be at least 8 characters." });
    item.passwordHash = A.hashPassword(req.body.password);
  }
  await saveDB(db);
  res.json({ ...A.publicUser(item), phone: maskPhone(item.phone) });
}));

// ---------- complaints ----------
app.get("/api/complaints", need("complaints.read.all", "complaints.read.own"), wrap(async (req, res) => {
  const all = (await loadDB()).complaints;
  res.json(isAdmin(req.user) ? all : all.filter(c => ownFlat(req.user, c)));
}));
app.post("/api/complaints", need("complaints.create"), wrap(async (req, res) => {
  if (!req.body?.title) return res.status(400).json({ error: "title is required" });
  const db = await loadDB();
  const item = {
    id: uid("c"), status: "Open", createdAt: new Date().toISOString(),
    ...body(req, ["title", "category", "priority", "flat", "raisedBy", "notes", "photo", "gps"]),
  };
  if (!isAdmin(req.user)) { item.flat = req.user.flat; item.raisedBy = req.user.name; } // residents raise only for their own flat
  item.category ||= "General"; item.priority ||= "Medium";
  db.complaints.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/complaints/:id", need("complaints.update"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = db.complaints.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["title", "category", "priority", "status", "notes", "flat"]));
  await saveDB(db); res.json(item);
}));
app.delete("/api/complaints/:id", need("complaints.update"), wrap(async (req, res) => {
  const db = await loadDB();
  db.complaints = db.complaints.filter(x => x.id !== req.params.id);
  await saveDB(db); res.json({ ok: true });
}));

// ---------- notices ----------
app.get("/api/notices", need("notices.read"), wrap(async (req, res) => res.json((await loadDB()).notices)));
app.post("/api/notices", need("notices.manage"), wrap(async (req, res) => {
  if (!req.body?.title) return res.status(400).json({ error: "title is required" });
  const db = await loadDB();
  const item = { id: uid("n"), createdAt: new Date().toISOString(), author: "RWA Office", tag: "Notice",
    ...body(req, ["title", "body", "tag", "author"]) };
  db.notices.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.delete("/api/notices/:id", need("notices.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  db.notices = db.notices.filter(x => x.id !== req.params.id);
  await saveDB(db); res.json({ ok: true });
}));

// ---------- services (providers) ----------
app.get("/api/services", need("services.read"), wrap(async (req, res) => res.json(maskPhonesDeep((await loadDB()).services))));
app.post("/api/services", need("services.create"), wrap(async (req, res) => {
  if (!req.body?.name || !req.body?.trade) return res.status(400).json({ error: "name and trade are required" });
  const db = await loadDB();
  const item = { id: uid("s"), icon: "🛠️", rating: 5.0, jobs: 0, price: "—", area: "Delhi", available: true,
    ...body(req, ["name", "trade", "icon", "rating", "jobs", "price", "area", "available", "phone"]) };
  if (req.user.role === "service_provider") item.ownerId = req.user.id; // a provider lists only themselves
  db.services.unshift(item); await saveDB(db); res.status(201).json(item);
}));

// ---------- bookings ----------
// Scope: committee sees all; a provider sees bookings for their own listing; residents see their flat's.
const providerServiceIds = (db, u) => new Set((db.services || []).filter(s => s.ownerId === u.id).map(s => s.id));
const bookingForFlat = (b, flat) => b.flat === flat || String(b.bookedBy || "").includes(`(${flat})`);
app.get("/api/bookings", need("bookings.read.all", "bookings.read.own", "bookings.read.provider"), wrap(async (req, res) => {
  const db = await loadDB();
  const u = req.user;
  if (isAdmin(u)) return res.json(db.bookings);
  if (A.can(u, "bookings.read.provider")) {
    const mine = providerServiceIds(db, u);
    return res.json(db.bookings.filter(b => mine.has(b.serviceId)));
  }
  res.json(db.bookings.filter(b => bookingForFlat(b, u.flat)));
}));
app.post("/api/bookings", need("bookings.create"), wrap(async (req, res) => {
  const db = await loadDB();
  const svc = db.services.find(s => s.id === req.body?.serviceId);
  if (!svc) return res.status(400).json({ error: "valid serviceId is required" });
  const resident = !isAdmin(req.user);
  const item = {
    id: uid("b"), serviceId: svc.id, serviceName: `${svc.name} — ${svc.trade}`,
    status: "Requested", createdAt: new Date().toISOString(),
    bookedBy: resident ? `${req.user.name} (${req.user.flat})` : (req.body.bookedBy || "RWA Office"),
    flat: resident ? req.user.flat : (req.body.flat || "-"),
    slot: req.body.slot || "Today",
  };
  db.bookings.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/bookings/:id", need("bookings.update"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = db.bookings.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (!isAdmin(req.user)) {
    // Provider: only bookings for their own listing, and only status changes.
    if (!providerServiceIds(db, req.user).has(item.serviceId)) return res.status(403).json({ error: "This booking is not for your service." });
    if (!["Confirmed", "Completed", "Cancelled"].includes(req.body?.status)) return res.status(400).json({ error: "Providers can confirm, complete or cancel a booking." });
    Object.assign(item, body(req, ["status"]));
  } else {
    Object.assign(item, body(req, ["status", "slot"]));
  }
  await saveDB(db); res.json(item);
}));

// ---------- visitors / gate ----------
const VISITOR_STATUSES = ["Expected", "Inside", "Exited"];
app.get("/api/visitors", need("visitors.read.all", "visitors.read.own"), wrap(async (req, res) => {
  const all = (await loadDB()).visitors;
  res.json(isAdmin(req.user) || A.can(req.user, "visitors.read.all") ? all : all.filter(v => ownFlat(req.user, v, "hostFlat")));
}));
app.post("/api/visitors", need("visitors.create"), wrap(async (req, res) => {
  if (!req.body?.name) return res.status(400).json({ error: "name is required" });
  const db = await loadDB();
  const item = { id: uid("v"), status: "Expected", inAt: null,
    ...body(req, ["name", "purpose", "hostFlat", "status"]) };
  if (!isAdmin(req.user)) { item.hostFlat = req.user.flat; item.status = "Expected"; } // residents pre-register for their flat
  if (!VISITOR_STATUSES.includes(item.status)) return res.status(400).json({ error: "invalid status" });
  db.visitors.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/visitors/:id", need("visitors.update"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = db.visitors.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (req.body?.status !== undefined && !VISITOR_STATUSES.includes(req.body.status)) return res.status(400).json({ error: "invalid status" });
  Object.assign(item, body(req, ["status"]));
  if (item.status === "Inside") item.inAt = new Date().toISOString();
  await saveDB(db); res.json(item);
}));

// ---------- flats registry (ownership / tenants / vacancy / parking) ----------
const VACANT_STATUSES = [
  "Vacant — Handovered, not occupied",
  "Vacant — Booked, not handed over",
  "Vacant — Not booked / returned / lapsed",
];
app.get("/api/flats", need("flats.read.all", "flats.read.own"), wrap(async (req, res) => {
  const all = (await loadDB()).flats || [];
  res.json(maskPhonesDeep(isAdmin(req.user) ? all : all.filter(f => ownFlat(req.user, f, "flat"))));
}));
app.post("/api/flats", need("flats.manage"), wrap(async (req, res) => {
  if (!req.body?.flat) return res.status(400).json({ error: "flat is required" });
  const db = await loadDB(); db.flats ||= [];
  const item = { id: uid("f"), config: "2 BHK", occupantType: "Owner", tenant: "-", status: "Owner Occupied", parking: "—",
    ...body(req, ["flat", "config", "owner", "occupantType", "tenant", "status", "parking"]) };
  db.flats.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/flats/:id", need("flats.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.flats || []).find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["owner", "occupantType", "tenant", "status", "parking", "config"]));
  await saveDB(db); res.json(item);
}));

// ---------- flat setup: flat types, blocks/buildings, floors, and where each flat sits ----------
// A flat keeps its number (e.g. A-101). Blocks and floors are the society's own list; a flat is placed by
// pointing at one block, one floor of that block, and one type. Nothing here changes ownership or dues.
const setupName = (v) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const setupCollections = async () => { const db = await loadDB(); db.flatTypes ||= []; db.blocks ||= []; db.floors ||= []; db.flats ||= []; return db; };
app.get("/api/flat-setup", need("flats.manage"), wrap(async (req, res) => {
  const db = await setupCollections();
  res.json({ types: db.flatTypes, blocks: db.blocks, floors: db.floors });
}));
app.post("/api/flat-types", need("flats.manage"), wrap(async (req, res) => {
  const name = setupName(req.body?.name);
  if (!name) return res.status(400).json({ error: "Enter a name for the flat type, e.g. 2 BHK." });
  const db = await setupCollections();
  if (db.flatTypes.some(t => sameName(t.name, name))) return res.status(409).json({ error: `"${name}" is already a flat type.` });
  const item = { id: uid("t"), name };
  db.flatTypes.push(item); await saveDB(db); res.status(201).json(item);
}));
app.delete("/api/flat-types/:id", need("flats.manage"), wrap(async (req, res) => {
  const db = await setupCollections();
  const used = db.flats.filter(f => f.typeId === req.params.id).length;
  if (used) return res.status(409).json({ error: `${used} flat(s) use this type. Move them to another type first.` });
  db.flatTypes = db.flatTypes.filter(t => t.id !== req.params.id); await saveDB(db); res.json({ ok: true });
}));
// Housing category of a block (a society can have EWS, LIG, MIG and HIG blocks side by side). Optional.
const BLOCK_CATEGORIES = ["EWS", "LIG", "MIG", "HIG", "Commercial", "Other"];
const blockCategory = (v) => {
  const c = String(v ?? "").trim();
  if (!c) return { value: "" };
  return BLOCK_CATEGORIES.includes(c) ? { value: c } : { error: "Choose a valid category: EWS, LIG, MIG, HIG, Commercial or Other." };
};
app.post("/api/blocks", need("flats.manage"), wrap(async (req, res) => {
  const name = setupName(req.body?.name);
  if (!name) return res.status(400).json({ error: "Enter a name for the block or building, e.g. Block A." });
  const cat = blockCategory(req.body?.category);
  if (cat.error) return res.status(400).json({ error: cat.error });
  const db = await setupCollections();
  if (db.blocks.some(b => sameName(b.name, name))) return res.status(409).json({ error: `"${name}" already exists.` });
  const item = { id: uid("b"), name, category: cat.value };
  db.blocks.push(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/blocks/:id", need("flats.manage"), wrap(async (req, res) => {
  const db = await setupCollections();
  const block = db.blocks.find(b => b.id === req.params.id);
  if (!block) return res.status(404).json({ error: "not found" });
  if (req.body?.category !== undefined) {
    const cat = blockCategory(req.body.category);
    if (cat.error) return res.status(400).json({ error: cat.error });
    block.category = cat.value;
  }
  await saveDB(db); res.json(block);
}));
app.delete("/api/blocks/:id", need("flats.manage"), wrap(async (req, res) => {
  const db = await setupCollections();
  if (db.flats.some(f => f.blockId === req.params.id)) return res.status(409).json({ error: "Flats are placed in this block. Move them first." });
  if (db.floors.some(f => f.blockId === req.params.id)) return res.status(409).json({ error: "This block has floors. Remove its floors first." });
  db.blocks = db.blocks.filter(b => b.id !== req.params.id); await saveDB(db); res.json({ ok: true });
}));
// Add one or more floors to a block in one go: labels like "Ground, 1, 2, 3". Existing labels are skipped.
app.post("/api/floors", need("flats.manage"), wrap(async (req, res) => {
  const db = await setupCollections();
  const block = db.blocks.find(b => b.id === req.body?.blockId);
  if (!block) return res.status(400).json({ error: "Choose the block these floors belong to." });
  const labels = (Array.isArray(req.body?.labels) ? req.body.labels : String(req.body?.labels || "").split(","))
    .map(setupName).filter(Boolean);
  if (labels.length === 0) return res.status(400).json({ error: "Enter at least one floor, e.g. Ground, 1, 2." });
  const added = [];
  for (const label of labels) {
    if (db.floors.some(f => f.blockId === block.id && sameName(f.label, label))) continue;
    if (added.some(f => sameName(f.label, label))) continue;
    added.push({ id: uid("fl"), blockId: block.id, label });
  }
  db.floors.push(...added); await saveDB(db);
  res.status(201).json({ added: added.length, skipped: labels.length - added.length, floors: added });
}));
app.delete("/api/floors/:id", need("flats.manage"), wrap(async (req, res) => {
  const db = await setupCollections();
  if (db.flats.some(f => f.floorId === req.params.id)) return res.status(409).json({ error: "Flats are placed on this floor. Move them first." });
  db.floors = db.floors.filter(f => f.id !== req.params.id); await saveDB(db); res.json({ ok: true });
}));
// Place one flat: its block, floor (must belong to that block) and type. Empty values clear the placement.
app.patch("/api/flats/:id/location", need("flats.manage"), wrap(async (req, res) => {
  const db = await setupCollections();
  const flat = db.flats.find(x => x.id === req.params.id);
  if (!flat) return res.status(404).json({ error: "not found" });
  const blockId = req.body?.blockId || null, floorId = req.body?.floorId || null, typeId = req.body?.typeId || null;
  if (blockId && !db.blocks.some(b => b.id === blockId)) return res.status(400).json({ error: "Unknown block." });
  if (floorId && !db.floors.some(f => f.id === floorId && f.blockId === blockId)) return res.status(400).json({ error: "That floor is not in the chosen block." });
  if (typeId && !db.flatTypes.some(t => t.id === typeId)) return res.status(400).json({ error: "Unknown flat type." });
  Object.assign(flat, { blockId, floorId, typeId });
  await saveDB(db); res.json(flat);
}));

// Allotment and possession dates for one flat (YYYY-MM-DD). Empty clears a date.
// Possession cannot be before allotment.
const isoDate = (v) => {
  if (v === undefined || v === null || v === "") return { value: null };
  const s = String(v);
  const d = new Date(s + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return { error: "Enter the date as a real calendar date." };
  return { value: s };
};
app.patch("/api/flats/:id/dates", need("flats.manage"), wrap(async (req, res) => {
  const db = await setupCollections();
  const flat = db.flats.find(x => x.id === req.params.id);
  if (!flat) return res.status(404).json({ error: "not found" });
  const a = isoDate(req.body?.allotmentDate), p = isoDate(req.body?.possessionDate);
  if (a.error) return res.status(400).json({ error: `Allotment date: ${a.error}` });
  if (p.error) return res.status(400).json({ error: `Possession date: ${p.error}` });
  if (a.value && p.value && p.value < a.value) return res.status(400).json({ error: "Possession date cannot be before the allotment date." });
  Object.assign(flat, { allotmentDate: a.value, possessionDate: p.value });
  await saveDB(db); res.json(flat);
}));

// Bulk add: many flats in one request, e.g. every flat of a block. Each row: { flat, blockId, floorId, typeId? }.
// All rows are checked first. If any row is wrong or a flat number already exists, nothing is created.
app.post("/api/flats/bulk", need("flats.manage"), wrap(async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0) return res.status(400).json({ error: "No flats to add." });
  if (rows.length > 2000) return res.status(400).json({ error: "Add at most 2000 flats at a time." });
  const db = await setupCollections();
  const seen = new Set(db.flats.map(f => String(f.flat || "").trim().toUpperCase()));
  const problems = [];
  const toAdd = [];
  rows.forEach((r, i) => {
    const flat = String(r?.flat ?? "").trim().toUpperCase().replace(/\s+/g, "");
    const where = `Row ${i + 1}${flat ? ` (${flat})` : ""}`;
    if (!flat || flat.length > 20) return problems.push(`${where}: flat number is required (up to 20 characters).`);
    if (seen.has(flat)) return problems.push(`${where}: flat ${flat} already exists.`);
    const block = db.blocks.find(b => b.id === r.blockId);
    if (!block) return problems.push(`${where}: choose the block.`);
    if (!db.floors.some(f => f.id === r.floorId && f.blockId === block.id)) return problems.push(`${where}: the floor is not in ${block.name}.`);
    const type = r.typeId ? db.flatTypes.find(t => t.id === r.typeId) : null;
    if (r.typeId && !type) return problems.push(`${where}: unknown flat type.`);
    seen.add(flat);
    toAdd.push({
      id: uid("f"), flat, config: type ? type.name : "", owner: "", ownerPhone: "", occupantType: "Vacant", tenant: "-",
      status: VACANT_STATUSES[2], parking: `P-${flat}`,
      blockId: block.id, floorId: r.floorId, typeId: type ? type.id : null,
    });
  });
  if (problems.length) return res.status(400).json({ error: `${problems.length} row(s) need fixing, nothing was added. ${problems.slice(0, 5).join(" ")}${problems.length > 5 ? " …" : ""}`, problems: problems.slice(0, 50) });
  db.flats.push(...toAdd);
  await saveDB(db);
  res.status(201).json({ added: toAdd.length });
}));

// ---------- RWA dues (record / payment / receipt / reminders) ----------
// Owners and approved family members see their flat's dues and receipts. Tenants and other roles do not see dues.
// Every flat on the member's account: the main flat and the other flats added to it.
const accountFlatKeys = (db, userId) => {
  const u = (db.users || []).find(x => x.id === userId);
  if (!u) return [];
  return [...new Set([u.flat, ...(u.properties || []).map(p => p.flat)].map(flatKey).filter(Boolean))];
};
app.get("/api/dues", need("dues.read.all", "dues.read.own"), wrap(async (req, res) => {
  if (req.user.role === "rwa_admin") await runMonthlyDues(); // the committee's view also creates any missing monthly dues
  const db = await loadDB();
  const all = db.dues || [];
  const today = todayIST();
  const withCharges = (list) => list.map(d => ({ ...d, amount: chargeOf(db, d).amount, gst: chargeOf(db, d).gst, ...dueCharges(db, d, today) }));
  if (isAdmin(req.user)) return res.json(withCharges(all));
  // Owners and family members see the dues of every flat on their account, not only the main flat.
  const keys = accountFlatKeys(db, req.user.id);
  res.json(withCharges(all.filter(d => keys.includes(flatKey(d.flat)))));
}));
// Issues a statement: its number in the yearly register (April to March), a fingerprint of its figures, and a signed
// token for the QR code. The token carries the owner-visible total only, never the platform charge, so the public
// check page cannot reveal it.
function issueStatement(db, rows, society, user, opts = {}) {
  const issued = new Date().toISOString();
  const flatList = [...new Set(rows.map(r => r.flat))];
  const total = rows.reduce((t, r) => t + r.payable, 0);
  const fyStart = new Date(issued).getUTCMonth() >= 3 ? new Date(issued).getUTCFullYear() : new Date(issued).getUTCFullYear() - 1;
  const fy = `FY${fyStart}-${String((fyStart + 1) % 100).padStart(2, "0")}`;
  db.statements ||= [];
  const seq = db.statements.filter(x => x.fy === fy).length + 1;
  const stmtNo = `RWA/${fy}/${String(seq).padStart(4, "0")}`;
  const fingerprint = require("crypto").createHash("sha256")
    .update(JSON.stringify(rows.map(r => [r.id, r.flat, r.month, r.amount, r.paid, r.balance, r.penalty, r.status]))).digest("hex").slice(0, 16).toUpperCase();
  db.statements.push({ no: stmtNo, fy, seq, issuedTo: user?.username || user?.id || "", flats: flatList, total, issued, fingerprint });
  const shown = opts.total ?? total;
  const verifyToken = A.signRecord({ n: stmtNo, s: society, t: shown, i: issued, f: flatList.join(","), p: fingerprint, ...(opts.platform ? { k: "p" } : {}) });
  return { flatList, total: shown, issued, stmtNo, fingerprint, verifyToken };
}
// Complete report for the owner's download: every due of every flat on the account, paid or not, with receipts.
app.get("/api/my-dues-report", need("dues.read.own"), wrap(async (req, res) => {
  const db = await loadDB();
  const society = societyNames(db)[0] || "";
  const keys = accountFlatKeys(db, req.user.id);
  const main = flatKey(req.user.flat);
  const rows = reportRowsFor(db, keys, main, society);
  // The record whose name is on the statement, so the tax numbers and the name always come from the same society.
  const rec = (db.societies || []).find(x => String(x.name || "").trim() === society) || currentSocietyRecord(db) || {};
  const { flatList, total, issued, stmtNo, fingerprint, verifyToken } = issueStatement(db, rows, society, req.user);
  await saveDB(db);
  res.json({
    society, generatedAt: issued, rows, verifyToken, terms: allTerms(db), gstRate: gstRateOf(db),
    soc: { name: society, addressLine: rec.addressLine || "", locality: rec.locality || "", city: rec.city || "", state: rec.state || "", pincode: rec.pincode || "",
      officePhone: rec.officePhone || "", officeEmail: rec.officeEmail || "", gstNo: rec.gstNo || "", panNo: rec.panNo || "", tanNo: rec.tanNo || "",
      registrationNo: rec.registrationNo || "", rwaRegistrationNo: rec.rwaRegistrationNo || "", upiId: rec.upiId || "" },
    statement: { no: stmtNo, issued, owner: req.user.name || "", total, flats: flatList, fingerprint, validDays: 30, upiId: rec.upiId || "" },
  });
}));
// Public check for a statement's QR code. Shows the statement only when its signature matches.
const htmlEsc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
app.get("/api/report-verify", wrap(async (req, res) => {
  const d = A.readRecord(String(req.query.t || ""));
  const ok = !!d;
  const money = (n) => "Rs. " + Number(n || 0).toLocaleString("en-IN");
  const body = ok
    ? `<h1 class="ok">Genuine statement</h1><p>This statement was issued by RWA Sewa and has not been changed.</p>
       <table><tr><td>Society</td><td>${htmlEsc(d.s)}</td></tr><tr><td>Statement no.</td><td>${htmlEsc(d.n)}</td></tr>
       <tr><td>Issued</td><td>${htmlEsc(new Date(d.i).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))} IST</td></tr>
       ${d.k === "p" ? "" : `<tr><td>Total due on statement</td><td>${htmlEsc(money(d.t))}</td></tr>`}
       <tr><td>Flats</td><td>${htmlEsc(d.f)}</td></tr>${d.p ? `<tr><td>Fingerprint</td><td>${htmlEsc(d.p)}</td></tr>` : ""}</table>`
    : `<h1 class="bad">Not genuine</h1><p>This code does not match any statement issued by RWA Sewa. The statement may have been altered or copied.</p>`;
  res.set("Content-Type", "text/html; charset=utf-8");
  res.send(`<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Statement check · RWA Sewa</title>
<style>body{font-family:Arial,sans-serif;background:#f4f7f6;margin:0;padding:24px;color:#13201e}.box{max-width:560px;margin:auto;background:#fff;border-radius:14px;padding:24px;box-shadow:0 2px 10px rgba(0,0,0,.08)}
h1{font-size:22px;margin:0 0 8px}.ok{color:#0f766e}.bad{color:#b42318}p{line-height:1.5}table{width:100%;border-collapse:collapse;margin-top:12px;font-size:14px}td{padding:8px 4px;border-bottom:1px solid #e5ece9;vertical-align:top}td:first-child{color:#5b6b68;width:40%}</style></head>
<body><div class="box">${body}</div></body></html>`);
}));

// The owner's front page: each unpaid due of the account's flats, with what is paid and what is left.
app.get("/api/my-dues-summary", need("dues.read.own"), wrap(async (req, res) => {
  const db = await loadDB();
  const society = societyNames(db)[0] || "";
  const keys = accountFlatKeys(db, req.user.id);
  const main = flatKey(req.user.flat);
  const flats = keys.map(key => {
    const reg = (db.flats || []).find(f => flatKey(f.flat) === key);
    const terms = termsFor(db, reg ? flatCategory(db, reg) : "");
    const today = todayIST();
    const dues = (db.dues || [])
      .filter(d => flatKey(d.flat) === key && d.status !== "Paid")
      .map(d => {
        const led = dueLedger(db, d, today);
        const paid = led.paid, balance = led.balance, penalty = led.penalty;
        return { id: d.id, flat: d.flat, month: d.month || "", dueDate: payByOf(d), amount: Number(d.amount || 0), paid, balance, penalty, payable: balance + penalty, status: d.status || "Pending" };
      })
      .filter(d => d.balance > 0)
      .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    const category = reg ? flatCategory(db, reg) : "";
    // Penalty settings of the flat's category, so the owner can see whether a penalty applies and from when.
    return { flat: reg?.flat || key.toUpperCase(), society, block: reg ? blockName(db, reg) : "", category, main: key === main, dues, penalty: termsFor(db, category) };
  }).sort((a, b) => Number(b.main) - Number(a.main) || a.flat.localeCompare(b.flat));
  res.json({ society, flats, multi: flats.length > 1, total: flats.reduce((t, f) => t + f.dues.reduce((s, d) => s + d.payable, 0), 0) });
}));
// Platform charge (super admin only): a percentage of each maintenance due, with GST at the society's rate where the
// category has GST. Never sent to the committee or owners; it appears only in the super admin's platform report.
app.get("/api/platform-charge", need("societies.manage"), wrap(async (req, res) => {
  const soc = currentSocietyRecord(await loadDB());
  res.json({ percent: Number(soc?.platformPercent) || 0, society: soc?.name || "" });
}));
app.put("/api/platform-charge", need("societies.manage"), wrap(async (req, res) => {
  const pct = Number(req.body?.percent ?? 0);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return res.status(400).json({ error: "Enter a percentage from 0 to 100." });
  const db = await loadDB();
  const soc = currentSocietyRecord(db);
  if (!soc) return res.status(400).json({ error: "Add the society details first." });
  soc.platformPercent = Math.round(pct * 100) / 100;
  await saveDB(db);
  res.json({ percent: soc.platformPercent, society: soc.name || "" });
}));
app.get("/api/platform-report", need("societies.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const soc = currentSocietyRecord(db) || {};
  const society = soc.name || "";
  const pct = Number(soc.platformPercent) || 0;
  const keys = [...new Set((db.flats || []).map(f => flatKey(f.flat)).filter(Boolean))];
  const ownerRows = reportRowsFor(db, keys, "", society);
  // The platform charge is on the amount of each payment (what the person pays), not on the dues. GST is added to the
  // charge where the due has GST.
  const rows = ownerRows.map(r => {
    const platform = (db.payments || []).filter(p => p.dueId === r.id).reduce((t, p) => t + Math.round(Number(p.amount || 0) * pct / 100), 0);
    return { ...r, platform, platformGst: platform && r.gst > 0 ? Math.round(platform * gstRateOf(db) / 100) : 0 };
  });
  // The total this report asks for: the platform charge and its GST.
  const shownTotal = rows.reduce((t, r) => t + r.platform + r.platformGst, 0);
  // Same statement number, fingerprint and QR as the owner's statement. The QR shows only the owner-visible total.
  const st = issueStatement(db, rows, society, req.user, { total: shownTotal, platform: true });
  await saveDB(db);
  res.json({ society, generatedAt: st.issued, rows, platform: true, platformPercent: pct, gstRate: gstRateOf(db), terms: allTerms(db),
    verifyToken: st.verifyToken, statement: { no: st.stmtNo, issued: st.issued, owner: req.user.name || "", total: st.total, flats: st.flatList, fingerprint: st.fingerprint, validDays: 30, upiId: "" },
    soc: { name: society, addressLine: soc.addressLine || "", locality: soc.locality || "", city: soc.city || "", state: soc.state || "", pincode: soc.pincode || "",
      gstNo: soc.gstNo || "", panNo: soc.panNo || "", tanNo: soc.tanNo || "", registrationNo: soc.registrationNo || "", rwaRegistrationNo: soc.rwaRegistrationNo || "" } });
}));
app.post("/api/dues", need("dues.manage"), wrap(async (req, res) => {
  if (!req.body?.flat || !req.body?.amount) return res.status(400).json({ error: "flat and amount are required" });
  const db = await loadDB(); db.dues ||= [];
  const item = { id: uid("d"), month: "Dec 2026", status: "Pending", resident: "", dueDate: "", receiptNo: null, paidAt: null,
    ...body(req, ["flat", "resident", "amount", "month", "dueDate"]) };
  item.dueDate = payByOf(item);
  if (!item.dueDate) return res.status(400).json({ error: "Enter the pay-by date (or a month such as Nov 2026)." });
  db.dues.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/dues/:id", need("dues.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.dues || []).find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["status", "amount", "month", "dueDate", "resident"]));
  // Marking a due paid records the whole amount still owed (penalty first, then principal), so the ledger agrees with the status.
  if (item.status === "Paid") {
    const led = dueLedger(db, item);
    if (led.payable > 0) {
      db.payments ||= [];
      db.payments.push({ id: uid("pay"), dueId: item.id, flat: item.flat, amount: led.payable, mode: "cash", reference: "Marked paid",
        paidOn: todayIso(), penaltyPart: led.penalty, principalPart: led.balance, recordedBy: req.user.username, createdAt: new Date().toISOString() });
    }
  }
  if (item.status === "Paid" && !item.receiptNo) {
    item.receiptNo = "RS-2026-" + String(1044 + db.dues.filter(d => d.receiptNo).length);
    item.paidAt = new Date().toISOString();
  }
  await saveDB(db); res.json(item);
}));

// ---------- dues: payment records, partial payments, reminder log (Phase 1, items 2–4) ----------
const PAYMENT_MODES = ["cash", "upi", "bank", "online"];
const duePaid = (db, dueId) => (db.payments || []).filter(p => p.dueId === dueId).reduce((s, p) => s + Number(p.amount || 0), 0);
const dueRemaining = (db, d) => dueLedger(db, d).payable;
const todayIso = () => new Date().toISOString().slice(0, 10);

app.get("/api/dues/:id/payments", need("dues.read.all", "dues.read.own"), wrap(async (req, res) => {
  const db = await loadDB();
  const due = (db.dues || []).find(x => x.id === req.params.id);
  if (!due) return res.status(404).json({ error: "not found" });
  if (!isAdmin(req.user) && !ownFlat(req.user, due)) return res.status(404).json({ error: "not found" });
  res.json((db.payments || []).filter(p => p.dueId === due.id));
}));

// Records a payment against one due. Partial payments are allowed; the due is marked Paid and gets a receipt number when fully paid.
app.post("/api/dues/:id/payments", need("dues.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const due = (db.dues || []).find(x => x.id === req.params.id);
  if (!due) return res.status(404).json({ error: "not found" });
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: "amount must be a number above 0" });
  if (!PAYMENT_MODES.includes(req.body?.mode)) return res.status(400).json({ error: "mode must be one of: " + PAYMENT_MODES.join(", ") });
  const remaining = dueRemaining(db, due);
  if (remaining <= 0) return res.status(409).json({ error: "this due is already fully paid" });
  if (amount > remaining) return res.status(400).json({ error: `amount is more than the balance of ${remaining}` });
  const paidOn = req.body?.paidOn ? String(req.body.paidOn).slice(0, 10) : todayIso();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return res.status(400).json({ error: "paidOn must be a date (YYYY-MM-DD)" });
  db.payments ||= [];
  // Penalty first, then principal (the same order the ledger uses).
  const owedPenalty = dueLedger(db, due).penalty;
  const penaltyPart = Math.min(amount, owedPenalty);
  const payment = {
    id: uid("pay"), dueId: due.id, flat: due.flat, amount, mode: req.body.mode,
    reference: String(req.body.reference || "").slice(0, 80), paidOn,
    penaltyPart, principalPart: amount - penaltyPart,
    recordedBy: req.user.username, createdAt: new Date().toISOString(),
  };
  db.payments.push(payment);
  if (amount >= remaining) {
    due.status = "Paid";
    due.paidAt = new Date(paidOn).toISOString();
    if (!due.receiptNo) due.receiptNo = "RS-2026-" + String(1044 + db.dues.filter(d => d.receiptNo).length);
  } else {
    due.status = "Partly paid";
  }
  await saveDB(db); res.status(201).json({ payment, due });
}));

// Sends in-app reminders for every unpaid due. Only one reminder per due per day.
app.post("/api/dues/reminders", need("dues.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  db.reminders ||= [];
  const today = todayIso();
  let sent = 0;
  for (const d of (db.dues || [])) {
    if (d.status === "Paid" || dueRemaining(db, d) <= 0) continue;
    if (db.reminders.some(r => r.dueId === d.id && r.sentOn === today)) continue;
    db.reminders.push({ id: uid("rem"), dueId: d.id, flat: d.flat, month: d.month, amount: dueRemaining(db, d),
      channel: "in-app", sentOn: today, sentBy: req.user.username, createdAt: new Date().toISOString() });
    sent++;
  }
  if (sent) await saveDB(db);
  res.json({ sent });
}));

// Residents see reminders for their own flat. Committee sees all.
app.get("/api/reminders", need("dues.read.all", "dues.read.own"), wrap(async (req, res) => {
  const all = (await loadDB()).reminders || [];
  res.json(isAdmin(req.user) ? all : all.filter(r => ownFlat(req.user, r)));
}));

// ---------- suggestion box ----------
app.get("/api/suggestions", need("suggestions.read"), wrap(async (req, res) => res.json((await loadDB()).suggestions || [])));
app.post("/api/suggestions", need("suggestions.create"), wrap(async (req, res) => {
  if (!req.body?.title) return res.status(400).json({ error: "title is required" });
  const db = await loadDB(); db.suggestions ||= [];
  const anonymous = !!req.body.anonymous;
  const by = isAdmin(req.user) ? (req.body.by || "RWA Office") : `${req.user.name} (${req.user.flat})`;
  const item = { id: uid("sg"), status: "Open", createdAt: new Date().toISOString(), anonymous,
    title: req.body.title, by: anonymous ? "Anonymous resident" : by };
  db.suggestions.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/suggestions/:id", need("suggestions.update"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.suggestions || []).find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["status"]));
  await saveDB(db); res.json(item);
}));

// ---------- duty roster + GPS/camera check-in (founder decision: BOTH) ----------
// Guards/gig workers check in with a GPS stamp + photo. Complaints can carry a geo-tagged photo.
app.get("/api/duty", need("duty.read.all", "duty.read.own"), wrap(async (req, res) => {
  const db = await loadDB();
  const roster = db.roster || [];
  if (isAdmin(req.user)) return res.json({ roster, checkins: db.dutyCheckins || [] });
  res.json({ roster, checkins: (db.dutyCheckins || []).filter(c => c.staff === req.user.name) });
}));
app.post("/api/duty/roster", need("duty.roster"), wrap(async (req, res) => {
  if (!req.body?.name) return res.status(400).json({ error: "name is required" });
  const db = await loadDB(); db.roster ||= [];
  const item = { id: uid("r"), role: "Security Guard", shift: "Day", ...body(req, ["name", "role", "shift"]) };
  db.roster.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.post("/api/duty/checkins", need("duty.checkin"), wrap(async (req, res) => {
  const db = await loadDB(); db.dutyCheckins ||= [];
  // Staff record their own check-in. The committee may record one for any rostered staff member.
  const staff = isAdmin(req.user) ? req.body?.staff : req.user.name;
  if (!staff) return res.status(400).json({ error: "staff is required" });
  const rostered = (db.roster || []).find(r => r.name === staff);
  const item = {
    id: uid("dc"), at: new Date().toISOString(), action: "Check-in", photo: null,
    gps: req.body.gps || { lat: 28.5921, lng: 77.046, label: "Main Gate, Dwarka (demo tag)" },
    ...body(req, ["action", "photo"]), staff,
    role: rostered?.role || (isAdmin(req.user) ? (req.body.role || "") : ""),
  };
  db.dutyCheckins.unshift(item); await saveDB(db); res.status(201).json(item);
}));

// ---------- prepaid electricity meters (Delhi pilot — founder decision) ----------
// Pay-before-use: recharge adds balance, usage deducts. Low balance (<₹300) flags a reminder.
// Owners/tenants can recharge their own flat's meter. Usage deduction is committee-only.
app.get("/api/meters", need("meters.read.all", "meters.read.own"), wrap(async (req, res) => {
  const all = (await loadDB()).meters || [];
  res.json(isAdmin(req.user) ? all : all.filter(m => ownFlat(req.user, m)));
}));
app.post("/api/meters", need("meters.manage"), wrap(async (req, res) => {
  if (!req.body?.flat) return res.status(400).json({ error: "flat is required" });
  const db = await loadDB(); db.meters ||= [];
  const item = { id: uid("m"), type: "Prepaid", balance: 0, holder: "Resident", meterNo: "DL-prepaid-" + Math.floor(1000 + Math.random() * 9000), transactions: [],
    ...body(req, ["flat", "holder", "type", "meterNo"]) };
  if (Number(req.body.balance) > 0) { item.balance = Number(req.body.balance); item.transactions.push({ type: "Recharge", amount: item.balance, at: new Date().toISOString() }); }
  db.meters.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/meters/:id", need("meters.recharge.own", "meters.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.meters || []).find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  const deduct = req.body?.action === "deduct";
  if (!A.can(req.user, "meters.manage")) {
    if (deduct || !ownFlat(req.user, item)) return res.status(403).json({ error: "Your role cannot do this." });
  }
  const amount = Math.abs(Number(req.body?.amount || 0));
  if (!amount) return res.status(400).json({ error: "amount is required" });
  if (deduct) {
    item.balance = Math.max(0, Number(item.balance) - amount);
    item.transactions.unshift({ type: "Usage", amount: -amount, at: new Date().toISOString() });
  } else {
    item.balance = Number(item.balance) + amount;
    item.transactions.unshift({ type: "Recharge", amount, at: new Date().toISOString() });
  }
  await saveDB(db); res.json(item);
}));

// ---------- serve built client in production ----------
// /app and /login have their own HTML shells (noindex, no landing markup). They are routed
// before express.static so /app does not redirect to /app/.
const clientDist = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(clientDist)) {
  const shellRoute = (name) => (req, res, next) => {
    const shell = path.join(clientDist, name, "index.html");
    return fs.existsSync(shell) ? res.sendFile(shell) : next();
  };
  app.get(["/app", "/app/*"], shellRoute("app"));
  app.get(["/login", "/login/*"], shellRoute("login"));
  app.get(["/signup", "/signup/*"], shellRoute("signup"));
  app.use(express.static(clientDist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    const idx = path.join(clientDist, "index.html");
    return fs.existsSync(idx) ? res.sendFile(idx) : next();
  });
} else {
  app.get("/", (req, res) =>
    res.type("html").send(`<h1>RWA Sewa API running</h1><p>Client not built yet. Run <code>npm run build</code> or start the dev client.</p>`));
}

// ---------- maintenance by social category ----------
// The committee sets one monthly amount per category (EWS, LIG, MIG, HIG, Commercial, Other) for the society.
// A flat's amount comes from its block's category. Each month a due is created for every flat with a rate.
const MAINT_MAX = 1000000;
const maintenanceRates = (db) => {
  const rates = currentSocietyRecord(db)?.categoryRates || {};
  const out = {};
  for (const c of BLOCK_CATEGORIES) out[c] = Number(rates[c]) > 0 ? Number(rates[c]) : null;
  return out;
};
// ---------- charges: penalty on delay, GST and the platform charge ----------
// Per category (set in the RWA section): penalty on or off, its rate per annum, simple or compound, charged per day or
// per month; and whether GST applies. The society sets its GST rate once. Penalty starts the day after the pay-by date.
const TERMS_DEFAULT = { penaltyOn: false, penaltyPct: 0, penaltyMethod: "simple", penaltyPeriod: "month", gst: false };
const termsFor = (db, cat) => ({ ...TERMS_DEFAULT, ...((currentSocietyRecord(db)?.categoryTerms || {})[cat] || {}) });
const allTerms = (db) => Object.fromEntries(BLOCK_CATEGORIES.map(c => [c, termsFor(db, c)]));
const gstRateOf = (db) => Number(currentSocietyRecord(db)?.gstRate) || 0;
// Penalty on the unpaid balance from the day after the pay-by date. Per day: every day late counts.
// Per month: every change of calendar month after the pay-by date counts once (e.g. 15 Dec -> 1 Jan is one month).
function penaltyFor(balance, dueDate, terms, today) {
  if (!terms.penaltyOn || !(balance > 0) || !(terms.penaltyPct > 0) || !dueDate) return 0;
  const r = terms.penaltyPct / 100;
  let p;
  if (terms.penaltyPeriod === "day") {
    const days = Math.floor((Date.parse(today) - Date.parse(dueDate)) / 86400000);
    if (!(days > 0)) return 0;
    p = terms.penaltyMethod === "compound" ? balance * ((1 + r / 365) ** days - 1) : balance * r * days / 365;
  } else {
    const [ty, tm] = String(today).split("-").map(Number), [dy, dm] = String(dueDate).split("-").map(Number);
    const months = (ty * 12 + tm) - (dy * 12 + dm);
    if (!(months > 0)) return 0;
    p = terms.penaltyMethod === "compound" ? balance * ((1 + r / 12) ** months - 1) : balance * (r / 12) * months;
  }
  return Math.round(p);
}
// The ledger of one due, as of a day. Payments are settled in date order: each payment clears the penalty owed first,
// then the principal. Penalty accrues day by day after the pay-by date, on what is still owed at that time:
// per month on each 1st (a change of month); per day on every day. Simple interest is on the principal;
// compound interest is on the principal and the penalty already owed.
function dueLedger(db, d, today = todayIST()) {
  const reg = (db.flats || []).find(f => flatKey(f.flat) === flatKey(d.flat));
  const terms = termsFor(db, reg ? flatCategory(db, reg) : "");
  const r = terms.penaltyPct / 100;
  const pays = (db.payments || [])
    .filter(p => p.dueId === d.id && p.paidOn && p.paidOn <= today)
    .sort((a, b) => String(a.paidOn).localeCompare(String(b.paidOn)) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  let principal = Math.max(0, chargeOf(db, d).amount), penalty = 0, penaltyAccrued = 0, penaltyPaid = 0, principalPaid = 0, paid = 0, i = 0;
  const settle = (amount) => {
    paid += amount;
    const toPenalty = Math.min(amount, penalty); penalty -= toPenalty; penaltyPaid += toPenalty;
    const toPrincipal = Math.min(amount - toPenalty, principal); principal -= toPrincipal; principalPaid += toPrincipal;
  };
  const paysOn = (day) => { while (i < pays.length && pays[i].paidOn <= day) { settle(Number(pays[i].amount || 0)); i++; } };
  const payBy = payByOf(d);
  const accrues = terms.penaltyOn && r > 0 && !!payBy;
  if (!accrues) { paysOn(today); }
  else {
    paysOn(payBy);
    const nextDay = (iso) => new Date(Date.parse(iso + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
    for (let day = nextDay(payBy); day <= today; day = nextDay(day)) {
      if (principal + penalty > 0 && (terms.penaltyPeriod === "day" || day.endsWith("-01"))) {
        const base = terms.penaltyMethod === "compound" ? principal + penalty : principal;
        const add = terms.penaltyPeriod === "day" ? base * r / 365 : base * r / 12;
        penalty += add; penaltyAccrued += add;
      }
      paysOn(day);
    }
  }
  const penaltyOwed = Math.round(penalty);
  return { paid, principalPaid, penaltyPaid, penaltyAccrued: Math.round(penaltyAccrued), balance: principal, penalty: penaltyOwed,
    payable: principal + penaltyOwed };
}
// Paid, penalty and payable for one due. Used wherever a due is shown.
function dueCharges(db, d, today = todayIST()) {
  return dueLedger(db, d, today);
}
// Every due of the given flats as report rows: the amount split into base and GST, the penalty so far, and what is payable.
function reportRowsFor(db, keys, mainKey, society) {
  const today = todayIST();
  const rows = [];
  for (const key of keys) {
    const reg = (db.flats || []).find(f => flatKey(f.flat) === key);
    const flat = reg?.flat || key.toUpperCase();
    const category = reg ? flatCategory(db, reg) : "";
    const terms = termsFor(db, category);
    for (const d of (db.dues || []).filter(x => flatKey(x.flat) === key)) {
      const led = dueLedger(db, d, today);
      const ch = chargeOf(db, d);
      const amount = ch.amount, base = ch.base, gst = ch.gst;
      rows.push({ id: d.id, society, flat, block: reg ? blockName(db, reg) : "", main: key === mainKey, category, month: d.month || "",
        issuedOn: d.issuedOn || "", dueDate: payByOf(d), base, gst, amount, paid: led.paid, balance: led.balance, penalty: led.penalty, payable: led.payable,
        status: d.status || "Pending", receiptNo: d.receiptNo || "", paidAt: d.paidAt || "" });
    }
  }
  rows.sort((a, b) => Number(b.main) - Number(a.main) || a.flat.localeCompare(b.flat) || String(a.dueDate).localeCompare(String(b.dueDate)));
  return rows;
}
app.get("/api/maintenance-rates", need("dues.read.all"), wrap(async (req, res) => {
  const db = await loadDB();
  res.json({ rates: maintenanceRates(db), upiId: currentSocietyRecord(db)?.upiId || "", terms: allTerms(db), gstRate: gstRateOf(db), gstFrom: currentSocietyRecord(db)?.gstFrom || "" });
}));
app.put("/api/maintenance-rates", need("dues.manage"), wrap(async (req, res) => {
  const input = req.body?.rates;
  if (!input || typeof input !== "object" || Array.isArray(input)) return res.status(400).json({ error: "rates must be an object" });
  const rates = {};
  for (const c of BLOCK_CATEGORIES) {
    const v = input[c];
    if (v === undefined || v === null || v === "") { rates[c] = null; continue; }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > MAINT_MAX) return res.status(400).json({ error: `${c}: enter an amount from 0 to ${MAINT_MAX}` });
    rates[c] = n === 0 ? null : Math.round(n);
  }
  let terms;
  if (req.body?.terms !== undefined) {
    terms = {};
    for (const c of BLOCK_CATEGORIES) {
      const t = req.body.terms?.[c] || {};
      const on = !!t.penaltyOn;
      const pct = Number(t.penaltyPct);
      if (on && !(Number.isFinite(pct) && pct > 0 && pct <= 100)) return res.status(400).json({ error: `${c}: enter the penalty percentage per annum (more than 0, up to 100).` });
      terms[c] = { penaltyOn: on, penaltyPct: on ? Math.round(pct * 100) / 100 : 0, penaltyMethod: t.penaltyMethod === "compound" ? "compound" : "simple",
        penaltyPeriod: t.penaltyPeriod === "day" ? "day" : "month", gst: !!t.gst };
    }
  }
  let gstFrom;
  if (req.body?.gstFrom !== undefined) {
    gstFrom = String(req.body.gstFrom || "").trim();
    if (gstFrom && !/^\d{4}-\d{2}-\d{2}$/.test(gstFrom)) return res.status(400).json({ error: "Enter the GST registration date." });
  }
  let gstRate;
  if (req.body?.gstRate !== undefined) {
    gstRate = Number(req.body.gstRate || 0);
    if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 28) return res.status(400).json({ error: "GST rate must be from 0 to 28." });
    gstRate = Math.round(gstRate * 100) / 100;
  }
  // The society's UPI ID receives payments. Left out of the request = unchanged; empty = removed.
  let upiId;
  if (req.body?.upiId !== undefined) {
    upiId = String(req.body.upiId ?? "").trim();
    if (upiId && !UPI_ID_RE.test(upiId)) return res.status(400).json({ error: "Enter a valid UPI ID, for example society@bank." });
  }
  const db = await loadDB();
  const soc = currentSocietyRecord(db);
  if (!soc) return res.status(400).json({ error: "Add the society details first." });
  soc.categoryRates = rates;
  if (terms) soc.categoryTerms = terms;
  if (gstRate !== undefined) soc.gstRate = gstRate;
  if (gstFrom !== undefined) soc.gstFrom = gstFrom || null;
  if (upiId !== undefined) soc.upiId = upiId || null;
  await saveDB(db);
  res.json({ rates: maintenanceRates(db), upiId: soc.upiId || "", terms: allTerms(db), gstRate: gstRateOf(db), gstFrom: soc.gstFrom || "" });
}));
const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;
// Who receives payments, for owners and the committee. The app opens the UPI app with these details.
app.get("/api/payment-info", need("dues.read.all", "dues.read.own"), wrap(async (req, res) => {
  const soc = currentSocietyRecord(await loadDB());
  res.json({ upiId: soc?.upiId || "", payee: soc?.name || "Society" });
}));
// Today's date in India (YYYY-MM-DD) and the month label used by dues, e.g. "Dec 2026".
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
// The pay-by date of a due. Dues from the monthly run store it. A due without one (added by hand, or from before the date
// was stored) is payable by the 15th of its month, e.g. "Nov 2026" -> 2026-11-15. Returns "" when neither is known.
const MONTH_ABBR = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function payByOf(d) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(d?.dueDate || ""))) return d.dueDate;
  const m = /^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})$/.exec(String(d?.month || "").trim());
  const mi = m ? MONTH_ABBR.indexOf(m[1].toLowerCase()) : -1;
  return mi >= 0 ? `${m[2]}-${String(mi + 1).padStart(2, "0")}-15` : "";
}
// The issue date of a due: stored, or the 1st of its month (e.g. "Nov 2026" -> 2026-11-01).
function issueDateOf(d) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(d?.issuedOn || ""))) return d.issuedOn;
  const m = /^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{4})$/.exec(String(d?.month || "").trim());
  const mi = m ? MONTH_ABBR.indexOf(m[1].toLowerCase()) : -1;
  return mi >= 0 ? `${m[2]}-${String(mi + 1).padStart(2, "0")}-01` : "";
}
// The charge of a due: base, GST and the amount payable before any penalty. A due stores its split when it is issued.
// A due without a split (issued before the category's GST was set, or added by hand) takes its amount as the base, and
// GST is added when its category has GST and it was issued on or after the GST registration date. A due already marked
// Paid keeps the amount it was paid at.
function chargeOf(db, d) {
  if (d.base != null) return { base: Number(d.base), gst: Number(d.gst || 0), gstRate: Number(d.gstRate || 0), amount: Number(d.amount || 0) };
  const base = Number(d.amount || 0);
  const reg = (db.flats || []).find(f => flatKey(f.flat) === flatKey(d.flat));
  const rate = gstRateOf(db), gstFrom = currentSocietyRecord(db)?.gstFrom || "", issued = issueDateOf(d);
  const applies = termsFor(db, reg ? flatCategory(db, reg) : "").gst && rate > 0 && !!gstFrom && !!issued && issued >= gstFrom && d.status !== "Paid";
  const gst = applies ? Math.round(base * rate / 100) : 0;
  return { base, gst, gstRate: gst ? rate : 0, amount: base + gst };
}
const monthLabelOf = (iso) => new Date(iso + "T00:00:00Z").toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
// Creates this month's maintenance due for each flat whose category has a rate. Idempotent: a flat that already has
// a due for the month is skipped, so running it again creates nothing new.
function addMonthlyDues(db) {
  const rates = maintenanceRates(db);
  const today = todayIST();
  const month = monthLabelOf(today);
  const dueDate = `${today.slice(0, 7)}-15`;   // pay-by date
  const issuedOn = `${today.slice(0, 7)}-01`;  // date the dues are issued
  const gstRate = gstRateOf(db);
  db.dues ||= [];
  let created = 0;
  for (const f of db.flats || []) {
    const key = flatKey(f.flat);
    if (!key) continue;
    const rate = rates[flatCategory(db, f)];
    if (!rate) continue;
    if (db.dues.some(d => flatKey(d.flat) === key && d.month === month)) continue;
    const owner = ownerAccountFor(db, key);
    const t = termsFor(db, flatCategory(db, f));
    // GST applies to dues issued on or after the society's GST registration date; before it, none.
    const gstFrom = currentSocietyRecord(db)?.gstFrom || "";
    const gstApplies = t.gst && gstRate > 0 && gstFrom && issuedOn >= gstFrom;
    const gst = gstApplies ? Math.round(rate * gstRate / 100) : 0;
    db.dues.unshift({ id: uid("d"), flat: f.flat, resident: owner?.name || "", amount: rate + gst, base: rate, gst, gstRate: gst ? gstRate : 0,
      month, issuedOn, dueDate, status: "Pending", receiptNo: null, paidAt: null, source: "category" });
    created++;
  }
  return { month, created };
}
async function runMonthlyDues() {
  const db = await loadDB();
  const result = addMonthlyDues(db);
  if (result.created) await saveDB(db);
  return result;
}
app.post("/api/dues/monthly", need("dues.manage"), wrap(async (req, res) => {
  res.json(await runMonthlyDues());
}));
// Also checked every hour, so dues appear on the 1st even when nobody opens the committee screen.
setInterval(() => { runMonthlyDues().catch(e => console.error("Monthly dues:", e.message)); }, 60 * 60 * 1000).unref();

// ---------- add property: dates, change requests and reminders ----------
// A member sees the flat's allotment and possession dates. Changing them only sends a request to the committee.
// A member can remind the committee about a pending request once every 24 hours.
const REMIND_EVERY_MS = 24 * 60 * 60 * 1000;
const onAccount = (me, flat) => flatKey(me?.flat) === flat || (me?.properties || []).some(p => flatKey(p.flat) === flat);
const dateOrderError = (a, p) => (a.value && p.value && p.value < a.value) ? "Possession date cannot be before the allotment date." : null;
// Reminders: the member's own pending request; at most one every 24 hours.
function remindRequest(db, list, req, res) {
  const item = (db[list] || []).find(r => r.id === req.params.id);
  if (!item || item.userId !== req.user.id) return res.status(404).json({ error: "not found" });
  if (item.status !== "pending") return res.status(409).json({ error: "This request is already decided." });
  const last = item.lastRemindedAt ? Date.parse(item.lastRemindedAt) : 0;
  if (last && Date.now() - last < REMIND_EVERY_MS) {
    const nextAt = new Date(last + REMIND_EVERY_MS).toISOString();
    return res.status(429).json({ error: "You can remind the committee once every 24 hours.", nextAt });
  }
  item.lastRemindedAt = new Date().toISOString();
  item.reminders = (item.reminders || 0) + 1;
  return null;
}
app.get("/api/property/my-requests", wrap(async (req, res) => {
  if (!propertyAccount(req.user)) return res.status(403).json({ error: "The committee does not add properties here." });
  const db = await loadDB();
  const mine = (list) => (db[list] || []).filter(r => r.userId === req.user.id && r.status === "pending")
    .map(r => ({ id: r.id, flat: r.flat, kind: r.kind || "", requestedAt: r.requestedAt, lastRemindedAt: r.lastRemindedAt || null,
      allotmentDate: r.allotmentDate, possessionDate: r.possessionDate }));
  res.json({ requests: mine("propertyRequests"), dateRequests: mine("dateRequests") });
}));
app.post("/api/property/requests/:id/remind", wrap(async (req, res) => {
  const db = await loadDB();
  const blocked = remindRequest(db, "propertyRequests", req, res);
  if (blocked !== null) return blocked;
  await saveDB(db); res.json({ ok: true });
}));
app.post("/api/property/date-requests", wrap(async (req, res) => {
  if (!propertyAccount(req.user)) return res.status(403).json({ error: "The committee does not add properties here." });
  const flat = flatKey(req.body?.flat);
  const a = isoDate(req.body?.allotmentDate), p = isoDate(req.body?.possessionDate);
  if (a.error) return res.status(400).json({ error: `Allotment date: ${a.error}` });
  if (p.error) return res.status(400).json({ error: `Possession date: ${p.error}` });
  const order = dateOrderError(a, p);
  if (order) return res.status(400).json({ error: order });
  const db = await loadDB(); db.dateRequests ||= [];
  const me = (db.users || []).find(u => u.id === req.user.id);
  const f = flat && registryFlat(db, flat);
  if (!me || !f) return res.status(400).json({ error: `Flat ${flat || ""} is not in the society's list.` });
  if (!onAccount(me, flat)) return res.status(403).json({ error: `Flat ${flat} is not on your account.` });
  if (db.dateRequests.some(r => r.userId === me.id && r.flat === flat && r.status === "pending")) return res.status(409).json({ error: `You already sent a date change for flat ${flat}. Wait for the committee.` });
  const item = { id: uid("dr"), userId: me.id, name: me.name, flat, allotmentDate: a.value, possessionDate: p.value,
    status: "pending", requestedAt: new Date().toISOString(), lastRemindedAt: null, reminders: 0 };
  db.dateRequests.push(item); await saveDB(db);
  res.status(201).json({ ok: true, id: item.id });
}));
app.get("/api/property/date-requests", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  res.json((db.dateRequests || []).filter(r => r.status === "pending").map(r => {
    const f = registryFlat(db, r.flat);
    return { id: r.id, name: r.name, flat: r.flat,
      current: { allotmentDate: f?.allotmentDate || "", possessionDate: f?.possessionDate || "" },
      requested: { allotmentDate: r.allotmentDate || "", possessionDate: r.possessionDate || "" },
      requestedAt: r.requestedAt, remindedAt: r.lastRemindedAt || null };
  }));
}));
app.post("/api/property/date-requests/:id/approve", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.dateRequests || []).find(r => r.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (item.status !== "pending") return res.status(409).json({ error: "This request is already decided." });
  const f = registryFlat(db, item.flat);
  if (!f) return res.status(409).json({ error: "The flat is no longer in the list." });
  Object.assign(f, { allotmentDate: item.allotmentDate || null, possessionDate: item.possessionDate || null });
  Object.assign(item, { status: "approved", decidedBy: req.user.username, decidedAt: new Date().toISOString() });
  await saveDB(db); res.json({ ok: true });
}));
app.post("/api/property/date-requests/:id/reject", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.dateRequests || []).find(r => r.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (item.status !== "pending") return res.status(409).json({ error: "This request is already decided." });
  Object.assign(item, { status: "rejected", decidedBy: req.user.username, decidedAt: new Date().toISOString() });
  await saveDB(db); res.json({ ok: true });
}));
app.post("/api/property/date-requests/:id/remind", wrap(async (req, res) => {
  const db = await loadDB();
  const blocked = remindRequest(db, "dateRequests", req, res);
  if (blocked !== null) return blocked;
  await saveDB(db); res.json({ ok: true });
}));

module.exports = app;

// ---------- family members: the flat's owner account approves or rejects ----------
// Only the owner account of a flat sees and decides its family requests. Approval gives the family role on that flat.
const ownerFamilyRequests = (db, owner) => (db.users || []).filter(u =>
  isPending(u) && u.claim?.kind === "family" && flatKey(u.claim.flat) === flatKey(owner.flat));
const requireOwnerAccount = (req, res, next) => (req.user?.role === "owner" ? next() : res.status(403).json({ error: "Only the flat's owner can decide family requests." }));
app.get("/api/family-requests", requireOwnerAccount, wrap(async (req, res) => {
  const db = await loadDB();
  const rows = ownerFamilyRequests(db, req.user).sort((a, b) => String(a.requestedAt || "").localeCompare(String(b.requestedAt || "")))
    .map(u => ({ id: u.id, name: u.name, email: u.email || "", phone: maskPhone(u.phone), requestedAt: u.requestedAt || null }));
  res.json({ flat: req.user.flat, requests: rows });
}));
app.post("/api/family-requests/:id/approve", requireOwnerAccount, wrap(async (req, res) => {
  const db = await loadDB();
  const item = ownerFamilyRequests(db, req.user).find(u => u.id === req.params.id);
  if (!item) return res.status(404).json({ error: "This request is not waiting for your flat." });
  Object.assign(item, { role: "family", flat: req.user.flat, verified: true, active: true, approvedBy: req.user.username, approvedAt: new Date().toISOString() });
  item.claim = { ...item.claim, decidedAt: new Date().toISOString(), decidedBy: req.user.username, decision: "approved" };
  await saveDB(db);
  res.json({ ok: true });
}));
app.post("/api/family-requests/:id/reject", requireOwnerAccount, wrap(async (req, res) => {
  const db = await loadDB();
  const item = ownerFamilyRequests(db, req.user).find(u => u.id === req.params.id);
  if (!item) return res.status(404).json({ error: "This request is not waiting for your flat." });
  Object.assign(item, { active: false, rejectedBy: req.user.username, rejectedAt: new Date().toISOString() });
  item.claim = { ...item.claim, decidedAt: new Date().toISOString(), decidedBy: req.user.username, decision: "rejected" };
  await saveDB(db);
  res.json({ ok: true });
}));

// ---------- owner invitations: committee side ----------
const publicBase = (req) => (process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`).trim().replace(/\/+$/, "");
app.get("/api/invites", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  res.json((db.invites || []).slice().reverse().map(i => ({
    id: i.id, flat: i.flat, name: i.name, email: i.email, phone: maskPhone(i.phone), status: inviteStatus(i),
    createdAt: i.createdAt, createdBy: i.createdBy, expiresAt: i.expiresAt, acceptedAt: i.acceptedAt || null,
    link: inviteStatus(i) === "sent" ? `${publicBase(req)}/login?invite=${i.token}` : null,
  })));
}));
app.post("/api/invites", need("users.manage"), wrap(async (req, res) => {
  const b = req.body || {};
  const flat = flatKey(b.flat);
  const name = trimTo(b.name, 80);
  const email = trimTo(b.email, 120).toLowerCase();
  const phone = trimTo(b.phone, 20);
  const occupancy = String(b.occupancy || "");
  if (!name) return res.status(400).json({ error: "Enter the owner's name." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter the owner's Gmail address." });
  if (phone.replace(/\D/g, "").length < 10) return res.status(400).json({ error: "Enter the owner's 10-digit mobile number." });
  if (!OCCUPANCY[occupancy]) return res.status(400).json({ error: "Tell us whether the flat is lived in, rented out, or kept empty." });
  const db = await loadDB(); db.invites ||= [];
  if (!flat || !registryFlat(db, flat)) return res.status(400).json({ error: `Flat ${flat || ""} is not in the society's flat list.` });
  if (ownerAccountFor(db, flat)) return res.status(409).json({ error: `Flat ${flat} already has an owner account.` });
  if (db.invites.some(i => flatKey(i.flat) === flat && inviteStatus(i) === "sent")) return res.status(409).json({ error: `An invitation for flat ${flat} is already waiting. Revoke it first.` });
  const now = new Date();
  const item = {
    id: uid("i"), token: require("crypto").randomBytes(24).toString("base64url"), flat, name, email, phone, occupancy,
    status: "sent", createdBy: req.user.username, createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + INVITE_DAYS * 86400000).toISOString(),
  };
  db.invites.push(item); await saveDB(db);
  res.status(201).json({ id: item.id, link: `${publicBase(req)}/login?invite=${item.token}`, expiresAt: item.expiresAt });
}));
app.post("/api/invites/:id/revoke", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.invites || []).find(i => i.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (inviteStatus(item) !== "sent") return res.status(409).json({ error: "Only a waiting invitation can be revoked." });
  Object.assign(item, { status: "revoked", revokedBy: req.user.username, revokedAt: new Date().toISOString() });
  await saveDB(db); res.json({ ok: true });
}));

// ---------- add property: a signed-in member adds a flat to their account ----------
// The flat must already be in the society's registry. The committee approves the request.
// An account can hold several flats; it works on one at a time (the one chosen with "Switch").
const propertyAccount = (u) => (u && u.role !== "rwa_admin" && u.role !== "super_admin" && u.role !== "secretary");
const blockName = (db, f) => (db.blocks || []).find(b => b.id === f.blockId)?.name || "";
// A flat's social category is its block's category (EWS, LIG, MIG, HIG, Commercial, Other), if set.
const flatCategory = (db, f) => (db.blocks || []).find(b => b.id === f.blockId)?.category || "";
const floorLabel = (db, f) => (db.floors || []).find(x => x.id === f.floorId)?.label || "";
const typeName = (db, f) => (db.flatTypes || []).find(t => t.id === f.typeId)?.name || f.config || "";
// Society names from the societies list; the old single-society record is the fallback.
const societyNames = (db) => {
  const names = (db.societies || []).map(s => String(s.name || "").trim()).filter(Boolean);
  if (!names.length && db.society?.name) names.push(db.society.name);
  return [...new Set(names)];
};
const committeeContacts = (db) => (db.users || [])
  .filter(u => (u.role === "rwa_admin" || u.role === "super_admin") && u.active !== false)
  .map(u => ({ name: u.name, phone: u.phone || "", email: u.email || "" }))
  .filter(c => c.phone || c.email);

app.get("/api/property/choices", wrap(async (req, res) => {
  if (!propertyAccount(req.user)) return res.status(403).json({ error: "The committee does not add properties here." });
  const db = await loadDB();
  res.json({ societies: societyNames(db), flats: (db.flats || []).map(f => f.flat).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })) });
}));
// What the form shows once a flat is picked: block, floor and type. If the flat is not in the registry, the committee's contacts.
app.get("/api/property/lookup", wrap(async (req, res) => {
  if (!propertyAccount(req.user)) return res.status(403).json({ error: "The committee does not add properties here." });
  const db = await loadDB();
  const flat = flatKey(req.query.flat);
  const f = flat && registryFlat(db, flat);
  if (!f) return res.json({ found: false, flat, committee: committeeContacts(db) });
  res.json({ found: true, flat: f.flat, society: societyNames(db)[0] || "", block: blockName(db, f), floor: floorLabel(db, f), type: typeName(db, f), category: flatCategory(db, f), maintenance: maintenanceRates(db)[flatCategory(db, f)] ?? null, allotmentDate: f.allotmentDate || "", possessionDate: f.possessionDate || "" });
}));
app.post("/api/property/requests", wrap(async (req, res) => {
  if (!propertyAccount(req.user)) return res.status(403).json({ error: "The committee does not add properties here." });
  const kind = ["owner", "family", "tenant", "manager"].includes(req.body?.kind) ? req.body.kind : "";
  const occupancy = String(req.body?.occupancy || "");
  if (!kind) return res.status(400).json({ error: "Choose how you are linked to this flat." });
  const db = await loadDB(); db.propertyRequests ||= [];
  const flat = flatKey(req.body?.flat);
  const f = flat && registryFlat(db, flat);
  if (!f) return res.status(400).json({ error: `Flat ${flat || ""} is not added by the society yet. Contact the RWA committee.` });
  const me = (db.users || []).find(u => u.id === req.user.id);
  if (!me) return res.status(404).json({ error: "not found" });
  if (flatKey(me.flat) === flat || (me.properties || []).some(p => flatKey(p.flat) === flat)) return res.status(409).json({ error: `Flat ${flat} is already on your account.` });
  if (db.propertyRequests.some(r => r.userId === me.id && r.flat === flat && r.status === "pending")) return res.status(409).json({ error: `You already sent a request for flat ${flat}. Wait for the committee.` });
  if (kind === "owner" && (!OCCUPANCY[occupancy] || ownerAccountFor(db, flat))) return res.status(409).json({ error: ownerAccountFor(db, flat) ? `Flat ${flat} already has an owner account.` : "Tell us whether the flat is lived in, rented out, or kept empty." });
  if (kind === "family" && !ownerAccountFor(db, flat)) return res.status(409).json({ error: `Flat ${flat} has no owner account yet. Send an owner request instead.` });
  const item = { id: uid("pr"), userId: me.id, name: me.name, flat, kind, occupancy: kind === "owner" ? occupancy : "", status: "pending", requestedAt: new Date().toISOString() };
  db.propertyRequests.push(item); await saveDB(db);
  res.status(201).json({ ok: true, id: item.id });
}));
app.get("/api/property/requests", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  res.json((db.propertyRequests || []).filter(r => r.status === "pending")
    .map(r => ({ id: r.id, name: r.name, flat: r.flat, kind: r.kind, occupancy: r.occupancy ? OCCUPANCY[r.occupancy]?.label || "" : "", requestedAt: r.requestedAt, remindedAt: r.lastRemindedAt || null })));
}));
app.post("/api/property/requests/:id/approve", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.propertyRequests || []).find(r => r.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (item.status !== "pending") return res.status(409).json({ error: "This request is already decided." });
  const me = (db.users || []).find(u => u.id === item.userId);
  const f = registryFlat(db, item.flat);
  if (!me || !f) return res.status(409).json({ error: "The account or the flat is no longer available." });
  if (item.kind === "owner" && ownerAccountFor(db, item.flat)) return res.status(409).json({ error: `Flat ${item.flat} already has an owner account. Only one owner can be attached to a flat.` });
  me.properties ||= [];
  if (!me.properties.some(p => flatKey(p.flat) === item.flat)) me.properties.push({ flat: item.flat, kind: item.kind });
  // An account with no flat yet takes this one as its main flat and role. Otherwise it is added alongside.
  if (!me.flat || me.flat === "-") {
    const role = item.kind === "owner" ? "owner" : item.kind === "tenant" ? "tenant" : item.kind === "manager" ? "manager" : "family";
    Object.assign(me, { role, flat: item.flat, verified: true, active: true, approvedBy: req.user.username, approvedAt: new Date().toISOString() });
    if (role === "owner") me.ownerStatus = "approved"; else delete me.ownerStatus;
  }
  if (item.kind === "owner" && OCCUPANCY[item.occupancy]) Object.assign(f, { occupantType: OCCUPANCY[item.occupancy].occupantType, status: OCCUPANCY[item.occupancy].status, owner: f.owner || me.name, ownerPhone: f.ownerPhone || me.phone || "" });
  Object.assign(item, { status: "approved", decidedBy: req.user.username, decidedAt: new Date().toISOString() });
  await saveDB(db); res.json({ ok: true });
}));
app.post("/api/property/requests/:id/reject", need("users.manage"), wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.propertyRequests || []).find(r => r.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  if (item.status !== "pending") return res.status(409).json({ error: "This request is already decided." });
  Object.assign(item, { status: "rejected", decidedBy: req.user.username, decidedAt: new Date().toISOString() });
  await saveDB(db); res.json({ ok: true });
}));
// Switch the account to one of its flats. Applies at once everywhere, since the flat is read from the database.
app.post("/api/property/switch", wrap(async (req, res) => {
  const flat = flatKey(req.body?.flat);
  const db = await loadDB();
  const me = (db.users || []).find(u => u.id === req.user.id);
  if (!me) return res.status(404).json({ error: "not found" });
  const owned = flatKey(me.flat) === flat || (me.properties || []).some(p => flatKey(p.flat) === flat);
  if (!owned) return res.status(403).json({ error: "That flat is not on your account." });
  me.flat = flat;
  await saveDB(db); res.json({ ok: true, flat });
}));

// Super admin only, also while viewing as someone else: every flat in the registry, for the "View as" picker.
app.get("/api/view-as/flats", wrap(async (req, res) => {
  if ((req.user.realRole || req.user.role) !== "super_admin") return res.status(403).json({ error: "Only the super admin can view as another role." });
  const db = await loadDB();
  res.json({ flats: (db.flats || []).filter(f => f.flat).map(f => ({ flat: f.flat, block: blockName(db, f), floor: floorLabel(db, f) }))
    .sort((a, b) => String(a.flat).localeCompare(String(b.flat), undefined, { numeric: true })) });
}));
