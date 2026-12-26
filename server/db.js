// RWA Sewa — document store for the API.
//
// The whole app state is one JSON document (see server/data/seed.json).
//
// Modes
//  1. Supabase (primary, when SUPABASE_URL + a key are set):
//     reads/writes public.app_state row id=1 (jsonb column `data`) via PostgREST.
//     Seeded from server/data/seed.json when the row is missing or data = {}.
//  2. File (fallback, and the only mode without Supabase env):
//     server/data/db.json locally, /tmp/rwa-sewa-db.json on read-only serverless FS.
//
// Any Supabase error (network, auth, 4xx/5xx, timeout) is logged and the call falls
// back to file mode, so the API keeps answering instead of crashing.
//
// Consistency notes
//  - Every write replaces the whole document. Routes call loadDB() -> mutate -> saveDB().
//    server/app.js serialises write requests inside one process, but two instances can
//    still race (last write wins). Fine for the pilot; move to per-row tables/RPC later.
//  - In-memory cache: the last document this process loaded or saved. Reads are served
//    from it for DB_CACHE_TTL_MS (default 0 = always re-read the store, so multiple
//    serverless instances stay coherent).
const fs = require("fs");
const { AsyncLocalStorage } = require("async_hooks");

// Real data and demo data live in one stored document: the real records at the top level, the demo set under `demo`.
// A request runs in "demo" mode only when the server has allowed it (committee or super admin). Routes never change.
const modeStore = new AsyncLocalStorage();
const DEMO_COLLECTIONS = ["complaints", "notices", "services", "bookings", "visitors", "flats", "dues", "suggestions",
  "roster", "dutyCheckins", "meters", "payments", "reminders", "societies", "changeRequests", "flatTypes", "blocks", "floors"];
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
// Accounts that become super admin (top official) once, at first start. Sign in with Google using this email.
const SUPER_ADMIN_EMAILS = ["srsenp00@gmail.com"];
const SEED_PATH = path.join(DATA_DIR, "seed.json");
const TMP_PATH = path.join("/tmp", "rwa-sewa-db.json");
let DB_PATH = path.join(DATA_DIR, "db.json");

const ROW_ID = 1;
const REQUEST_TIMEOUT_MS = 8000;

const cache = { db: null, at: 0, source: null, lastError: null };

// ---------- config ----------
// Env values are trimmed: a stray space or newline pasted into a host's settings would
// otherwise make every Supabase request fail and silently use the file fallback.
function supabaseConfig() {
  const env = (name) => (process.env[name] || "").trim();
  const url = env("SUPABASE_URL").replace(/\/+$/, "");
  // Server-side key: service role / secret key preferred. Publishable/anon keys are
  // accepted only for local testing against an RLS policy that allows them.
  const key =
    env("SUPABASE_SERVICE_ROLE_KEY") ||
    env("SUPABASE_SECRET_KEY") ||
    env("SUPABASE_ANON_KEY") ||
    env("SUPABASE_PUBLISHABLE_KEY") ||
    "";
  return url && key ? { url, key } : null;
}

function cacheTtlMs() {
  const n = Number(process.env.DB_CACHE_TTL_MS);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

// ---------- seed ----------
function seedDB() {
  return JSON.parse(fs.readFileSync(SEED_PATH, "utf8"));
}

// ---------- Supabase (PostgREST) ----------
// sb_publishable_/sb_secret_ keys are not JWTs: they go in `apikey` only. Legacy JWT keys
// are sent as both `apikey` and `Authorization: Bearer`.
function sbHeaders(key, extra = {}) {
  const h = { apikey: key, ...extra };
  if (!key.startsWith("sb_")) h.Authorization = `Bearer ${key}`;
  return h;
}

async function sbFetch(url, options) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Supabase ${options.method || "GET"} ${res.status}: ${text.slice(0, 200)}`);
  }
  return res;
}

async function sbGetDocument(cfg) {
  const res = await sbFetch(`${cfg.url}/rest/v1/app_state?id=eq.${ROW_ID}&select=data`, {
    method: "GET",
    headers: sbHeaders(cfg.key, { Accept: "application/json" }),
  });
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length === 0) return null; // row missing
  return rows[0].data;
}

async function sbPutDocument(cfg, data) {
  await sbFetch(`${cfg.url}/rest/v1/app_state?on_conflict=id`, {
    method: "POST",
    headers: sbHeaders(cfg.key, {
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    }),
    body: JSON.stringify([{ id: ROW_ID, data }]),
  });
}

// ---------- file mode ----------
function loadFile() {
  for (const p of [DB_PATH, TMP_PATH]) {
    try {
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8"));
    } catch (e) { /* try next location / seed */ }
  }
  const seed = seedDB();
  saveFile(seed);
  return seed;
}

function saveFile(db) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
  } catch (e) {
    try { fs.writeFileSync(TMP_PATH, JSON.stringify(db, null, 2)); DB_PATH = TMP_PATH; }
    catch (e2) { /* in-memory only (cache above) */ }
  }
}

// Older documents (before login existed) have users without passwordHash. Those are demo
// rows only, so they are replaced by the seeded demo accounts. Idempotent.
// Returns true when it changed the document, so the caller can persist the migration once.
function ensureUsers(db) {
  // Accounts created by Google sign-in have no passwordHash but have a googleSub: they are kept.
  // Accounts with an email (e.g. the pre-created super admin) are kept too.
  const isLegacy = (u) => !u.passwordHash && !u.googleSub && !u.email;
  // Sign-ups from the approval-queue version wait as "pending"; they are now registered members.
  let changed = false;
  for (const u of (Array.isArray(db.users) ? db.users : [])) {
    if (u.role === "pending") { u.role = "visitor"; changed = true; }
  }
  if (!Array.isArray(db.users) || db.users.some(isLegacy)) {
    const seed = seedDB();
    const googleUsers = (Array.isArray(db.users) ? db.users : []).filter(u => u.googleSub || u.email);
    db.users = [...seed.users, ...googleUsers];
    changed = true;
    // Link demo listings to their provider accounts, so the provider login sees its bookings.
    for (const svc of db.services || []) {
      const seeded = (seed.services || []).find(x => x.id === svc.id);
      if (seeded && seeded.ownerId && !svc.ownerId) svc.ownerId = seeded.ownerId;
    }
  }
  // The society list. The existing single society becomes the first entry (id kept), with no chairpersons yet.
  if (!Array.isArray(db.societies)) {
    db.societies = [{ ...(db.society || {}), id: (db.society && db.society.id) || "soc-1", chairpersons: [] }];
    changed = true;
  }
  // One-time bootstrap: the top official (super admin) account. Created or upgraded once, then never again,
  // so a super admin who is later demoted by another super admin is not promoted back on reload.
  if (!db.superAdminSeeded) {
    db.users = Array.isArray(db.users) ? db.users : [];
    for (const email of SUPER_ADMIN_EMAILS) {
      const existing = db.users.find(u => (u.email || "").toLowerCase() === email);
      if (existing) Object.assign(existing, { role: "super_admin", active: true, verified: true });
      else db.users.push({ id: uid("u"), name: "Super admin", username: email, email, role: "super_admin", flat: "-", phone: "", active: true, verified: true });
    }
    db.superAdminSeeded = true;
    changed = true;
  }
  return changed;
}

// One-time split: everything that exists now becomes the demo set. The real set starts empty, and only
// real sign-ins are kept (accounts with an email or Google link). Returns true when it changed the document.
function splitDemo(root) {
  if (!isPlainObject(root) || root.demo) return false;
  root.demo = JSON.parse(JSON.stringify(root));
  for (const k of DEMO_COLLECTIONS) root[k] = [];
  root.users = (Array.isArray(root.users) ? root.users : []).filter(u => u.googleSub || u.email);
  root.society = { id: "soc-1", name: "", area: "", city: "Delhi", towers: 0, flats: 0 };
  return true;
}
// Owners held as "pending" (the old records hold) are approved: committee approval now opens the records.
function releaseOwnerRecords(data) {
  let changed = false;
  for (const u of data.users || []) {
    if (u && u.role === "owner" && u.ownerStatus === "pending") { u.ownerStatus = "approved"; changed = true; }
  }
  return changed;
}
function migrate(data) {
  const a = ensureUsers(data);
  const b = process.env.RWA_DEMO_SPLIT === "0" ? false : splitDemo(data);
  const c = releaseOwnerRecords(data);
  return a || b || c;
}

// Runs fn with the given data mode ("real" or "demo"). Used by the request middleware after the role check.
function runInMode(mode, fn) { return modeStore.run(mode, fn); }
function currentMode() { return modeStore.getStore() || "real"; }

// ---------- public API ----------
// Returns the document the current request should read and change (real or demo).
async function loadDB() {
  const root = await loadRoot();
  if (currentMode() !== "demo") return root;
  if (!isPlainObject(root.demo)) { root.demo = seedDB(); }
  return root.demo;
}
async function saveDB(db) {
  if (currentMode() === "demo") {
    const root = await loadRoot();
    root.demo = db;
    return saveRoot(root);
  }
  return saveRoot(db);
}

async function loadRoot() {
  if (cache.db && Date.now() - cache.at < cacheTtlMs()) return cache.db;

  const cfg = supabaseConfig();
  if (cfg) {
    try {
      let data = await sbGetDocument(cfg);
      if (!isPlainObject(data) || Object.keys(data).length === 0) {
        data = seedDB();                 // first load: row missing or data = {}
        await sbPutDocument(cfg, data);
      }
      if (migrate(data)) {
        try { await sbPutDocument(cfg, data); } catch (e) { console.error("[db] could not save user migration:", e.message); }
      }
      cache.db = data; cache.at = Date.now(); cache.source = "supabase"; cache.lastError = null;
      return data;
    } catch (e) {
      cache.lastError = String(e.message).slice(0, 160);
      console.error("[db] Supabase load failed, using file fallback:", e.message);
    }
  }

  const data = loadFile();
  if (migrate(data)) saveFile(data);
  cache.db = data; cache.at = Date.now(); cache.source = "file";
  return data;
}

async function saveRoot(db) {
  cache.db = db; cache.at = Date.now(); cache.source = null;

  const cfg = supabaseConfig();
  if (cfg) {
    try {
      await sbPutDocument(cfg, db);
      cache.source = "supabase"; cache.lastError = null;
      return;
    } catch (e) {
      cache.lastError = String(e.message).slice(0, 160);
      console.error("[db] Supabase save failed, writing file fallback:", e.message);
    }
  }

  saveFile(db);
  cache.source = "file";
}

// Diagnostics for /api/health. Never includes keys; lastError is a truncated server message.
function dbStatus() {
  return { store: cache.source, supabaseConfigured: !!supabaseConfig(), lastError: cache.lastError };
}

function uid(prefix) {
  return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

module.exports = { loadDB, saveDB, uid, dbStatus, runInMode, currentMode, splitDemo, DEMO_COLLECTIONS };
