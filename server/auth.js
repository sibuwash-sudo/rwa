// RWA Sewa — authentication and role-based access control.
//
// Single source of truth for who can do what. Routes call can()/requirePerm();
// the client only hides UI using the permission list returned by /api/auth/me.
//
// Sessions: a signed, expiring token in an HttpOnly cookie (`rwa_session`).
// The role is re-read from the database on every request, so disabling a user
// or changing their role takes effect immediately (no long-lived role in the token).
//
// Passwords: scrypt (Node built-in), per-user random salt. No plaintext is stored
// or returned by any endpoint.
const crypto = require("crypto");

const COOKIE = "rwa_session";
const SESSION_MS = 12 * 60 * 60 * 1000; // 12 hours
const IS_PROD = !!(process.env.VERCEL || process.env.NODE_ENV === "production");

// ---------- roles ----------
// status "live": can log in today. status "next": listed for transparency, no login yet.
const ROLES = {
  rwa_admin: {
    label: "RWA committee & office", status: "live",
    who: "Office-bearers and the RWA secretary who run the society day to day.",
    can: ["Record dues, mark them paid and issue receipts; export CSV for accounts", "Manage the flat registry, vacancies and parking passes", "Post and delete notices; update complaint status", "See all gate visitors, manage the guard roster, see all duty check-ins", "Manage prepaid meters and add users"],
    cannot: [],
  },
  owner: {
    label: "Flat owner (incl. non-resident)", status: "live",
    who: "Owners who live in the flat or live elsewhere and rent it out.",
    can: ["See their own flat's dues and print receipts for paid dues", "Raise complaints for their flat and track them", "Pre-register visitors for their flat", "Book services, read notices, post suggestions", "See their own flat's meter balance and recharge it"],
    cannot: ["See other flats' dues, complaints or visitors", "Change dues, flats, notices or complaint status"],
  },
  tenant: {
    label: "Tenant", status: "live",
    who: "Residents renting a flat from its owner.",
    can: ["Raise complaints for their flat and track them", "Pre-register visitors for their flat", "Book services and read notices", "Post suggestions", "See and recharge their flat's prepaid meter"],
    cannot: ["See dues or receipts (the owner is responsible for maintenance dues)", "See other flats' complaints or visitors", "Change any society record"],
  },
  service_provider: {
    label: "Service provider", status: "live",
    who: "Electricians, plumbers, maids, painters and doctors listed with the society.",
    can: ["List and update their own service", "See bookings for their own service and confirm or complete them", "Read the notice board and the service directory"],
    cannot: ["See residents' flats, dues, complaints or visitors", "See or change bookings for other providers", "Access the RWA office tools"],
  },
  gig_worker: {
    label: "Guard / gig worker", status: "live",
    who: "Security guards, night staff and gig workers on duty.",
    can: ["See the duty roster and their own GPS + photo check-ins", "Record duty check-ins (GPS stamp + photo)", "See expected visitors and mark them entered or exited", "Read the notice board"],
    cannot: ["See dues, complaints, flats or meters", "Record check-ins for other staff", "Post notices or change records"],
  },
};

// Everyone who signs up with Google starts here. No permission to see resident data.
ROLES.visitor = {
  label: "Registered member (not verified)", status: "live",
  who: "Signed up with Google. Can read notices and the service directory. The RWA office can verify you.",
  can: ["Read the notice board", "Read the service directory"],
  cannot: ["See flats, dues, complaints, visitors or meters", "Change any record"],
};

// Super admin: the top official across all societies. Has every permission. Only a super admin can grant it.
ROLES.super_admin = {
  label: "Super admin (top official)", status: "live",
  who: "The top official who can see every society and set what a secretary may do.",
  can: ["Everything an RWA committee member can do", "Choose which permissions the Secretary role has", "Make or remove super admins"],
  cannot: [],
};
// Secretary: the committee's secretary. Its permissions are chosen by the super admin (stored in the database).
ROLES.secretary = {
  label: "Secretary (permissions set by super admin)", status: "live",
  who: "The RWA secretary. The super admin decides exactly what this role can do.",
  can: ["Only the permissions the super admin has ticked for the Secretary role"],
  cannot: ["Anything the super admin has not ticked"],
};

// Family member of a flat owner. Signs up choosing the flat; the owner's own account approves them.
ROLES.family = {
  label: "Family member of a flat owner", status: "live",
  who: "A family member of the flat owner, approved by the owner's account. Sees the flat's dues, notices, complaints, visitors and services.",
  can: ["See the flat's dues and print receipts for paid dues", "Raise complaints for the flat and track them", "Pre-register visitors for the flat", "Book services and read notices", "Post suggestions", "See and recharge the flat's prepaid meter"],
  cannot: ["See other flats' complaints or visitors", "Change any society record"],
};

// Manager: looks after a flat for the owner. Same access as the owner, except deciding family members (owner account only).
ROLES.manager = {
  label: "Manager of a flat (for the owner)", status: "live",
  who: "Looks after a flat on the owner's behalf, for example a family member or a property manager. Same access as the owner.",
  can: ["See the flat's dues and print receipts for paid dues", "Raise complaints for the flat and track them", "Pre-register visitors for the flat", "Book services and read notices", "Post suggestions", "See and recharge the flat's prepaid meter"],
  cannot: ["Approve family members (only the owner account can)", "See other flats' complaints or visitors", "Change any society record"],
};

const UPCOMING_ROLES = [
  { id: "flat_manager", label: "Flat manager", status: "next", who: "Manages several flats for owners. Coming later." },
  { id: "property_dealer", label: "Property dealer", status: "next", who: "Lists flats for rent or sale. Coming later." },
];

const LIVE_ROLE_IDS = Object.keys(ROLES);

// Permission table. "*.all" = every record, "*.own" = records for the user's flat,
// "*.provider" = records for the provider's own listing. Route code applies the scope.
const PERMS = {
  "society.view":        ["rwa_admin", "owner", "tenant", "service_provider", "gig_worker"],
  "notices.read":        ["rwa_admin", "owner", "tenant", "service_provider", "gig_worker", "visitor"],
  "notices.manage":      ["rwa_admin"],
  "services.read":       ["rwa_admin", "owner", "tenant", "service_provider", "gig_worker", "visitor"],
  "services.create":     ["rwa_admin", "service_provider"],
  "complaints.read.all": ["rwa_admin"],
  "complaints.read.own": ["owner", "tenant"],
  "complaints.create":   ["rwa_admin", "owner", "tenant"],
  "complaints.update":   ["rwa_admin"],
  "bookings.read.all":   ["rwa_admin"],
  "bookings.read.own":   ["owner", "tenant"],
  "bookings.read.provider": ["service_provider"],
  "bookings.create":     ["rwa_admin", "owner", "tenant"],
  "bookings.update":     ["rwa_admin", "service_provider"], // provider: own listing only
  "visitors.read.all":   ["rwa_admin", "gig_worker"],
  "visitors.read.own":   ["owner", "tenant"],
  "visitors.create":     ["rwa_admin", "owner", "tenant"],
  "visitors.update":     ["rwa_admin", "gig_worker"],
  "flats.read.all":      ["rwa_admin"],
  "flats.read.own":      ["owner", "tenant"],
  "flats.manage":        ["rwa_admin"],
  "dues.read.all":       ["rwa_admin"],
  "dues.read.own":       ["owner"],
  "dues.manage":         ["rwa_admin"],
  "suggestions.read":    ["rwa_admin", "owner", "tenant"],
  "suggestions.create":  ["rwa_admin", "owner", "tenant"],
  "suggestions.update":  ["rwa_admin"],
  "duty.read.all":       ["rwa_admin"],
  "duty.read.own":       ["gig_worker"],
  "duty.checkin":        ["rwa_admin", "gig_worker"],
  "duty.roster":         ["rwa_admin"],
  "meters.read.all":     ["rwa_admin"],
  "meters.read.own":     ["owner", "tenant"],
  "meters.recharge.own": ["owner", "tenant"],
  "meters.manage":       ["rwa_admin"],
  "users.manage":        ["rwa_admin"],
  "roles.manage":        ["super_admin"], // choose Secretary permissions; super admin only
  "dashboard.overview":  ["super_admin"], // top official dashboard (achieved goals, work to be done); super admin only
  "society.request":     ["rwa_admin", "super_admin"], // committee asks for society detail and office-bearer changes
  "society.approve":     ["super_admin"], // only the super admin applies those changes
  "societies.manage":    ["super_admin"], // list and add societies and their chairpersons; super admin only
};
// Permissions a super admin may give to the Secretary role (roles.manage is never given away).
// Family members get the same access as a tenant (their flat only). Dues are added below.
for (const p of Object.keys(PERMS)) if (PERMS[p].includes("tenant") && !PERMS[p].includes("family")) PERMS[p].push("family");
PERMS["dues.read.own"].push("family"); // family members see the flat's dues (as the RWA office asked)
// Managers get everything an owner gets (the family-approval route checks for the owner role itself).
for (const p of Object.keys(PERMS)) if (PERMS[p].includes("owner") && !PERMS[p].includes("manager")) PERMS[p].push("manager");
const SECRETARY_NEVER = ["roles.manage", "dashboard.overview", "societies.manage", "society.approve"]; // super admin only
const SECRETARY_GRANTABLE = Object.keys(PERMS).filter(p => !SECRETARY_NEVER.includes(p));

// Effective permissions for a role. Super admin: all. Secretary: the list the super admin chose.
function effectivePerms(role, secretaryPerms) {
  if (role === "super_admin") return Object.keys(PERMS);
  if (role === "secretary") {
    const granted = Array.isArray(secretaryPerms) ? secretaryPerms : [];
    return granted.filter(p => SECRETARY_GRANTABLE.includes(p));
  }
  return Object.keys(PERMS).filter(p => PERMS[p].includes(role));
}
function permissionsFor(role, secretaryPerms) {
  return effectivePerms(role, secretaryPerms);
}
// A user object from requireUser carries .perms (computed for the current database state).
function can(user, perm) {
  if (!user || PERMS[perm] === undefined) return false;
  if (Array.isArray(user.perms)) return user.perms.includes(perm);
  return PERMS[perm].includes(user.role);
}
// True if the user has any of the given permissions.
function canAny(user, perms) {
  return perms.some(p => can(user, p));
}

// ---------- passwords ----------
const SCRYPT_KEYLEN = 64;
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN).toString("hex");
  return `scrypt$${salt}$${hash}`;
}
function verifyPassword(password, stored) {
  if (typeof stored !== "string" || !stored.startsWith("scrypt$")) return false;
  const [, salt, hash] = stored.split("$");
  if (!salt || !hash) return false;
  const actual = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(hash, "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}

// ---------- session tokens ----------
// Secret: AUTH_SECRET (required in production). In local development a random
// per-process secret is used, so sessions end when the dev server restarts.
// Order: AUTH_SECRET (explicit, recommended) → key derived from the server-side Supabase key
// (already secret, so no extra setup is needed) → random per-process secret in development only.
// The derived key is HMAC(service key, label): it never leaves the server and is not stored.
let devSecret = null;
function secret() {
  const s = (process.env.AUTH_SECRET || "").trim();
  if (s.length >= 32) return s;
  const serverKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim();
  if (serverKey.length >= 20) return crypto.createHmac("sha256", serverKey).update("rwa-sewa session signing v1").digest("hex");
  if (IS_PROD) return null; // fail closed: sign-in is unavailable until a secret is configured
  if (!devSecret) {
    devSecret = crypto.randomBytes(32).toString("hex");
    console.warn("[auth] AUTH_SECRET not set; using a temporary development secret.");
  }
  return devSecret;
}
function authConfigured() { return !!secret(); }

const b64 = (buf) => Buffer.from(buf).toString("base64url");
// `v` is the user's sessionVersion. Logout and password change bump it, which revokes older tokens.
function signToken(uid, v = 0) {
  const payload = b64(JSON.stringify({ uid, v, exp: Date.now() + SESSION_MS }));
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
// Generic signed, expiring payload (used for session tokens and Google sign-in state).
function signData(data, ttlMs) {
  const payload = b64(JSON.stringify({ ...data, exp: Date.now() + ttlMs }));
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
// Signed record with no expiry (a statement stays verifiable). Null when no signing secret is configured.
function signRecord(data) {
  const key = secret();
  if (!key) return null;
  const payload = b64(JSON.stringify(data));
  const sig = crypto.createHmac("sha256", key).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}
function readRecord(token) {
  const key = secret();
  if (!key || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", key).update(payload).digest("base64url");
  const a = Buffer.from(sig || ""), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return null; }
}
function readData(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch { return null; }
}
function readToken(token) {
  const data = readData(token);
  return data && data.uid ? data : null;
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function sessionCookie(token) {
  const parts = [`${COOKIE}=${encodeURIComponent(token)}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${SESSION_MS / 1000}`];
  if (IS_PROD) parts.push("Secure");
  return parts.join("; ");
}
function clearCookie() {
  const parts = [`${COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (IS_PROD) parts.push("Secure");
  return parts.join("; ");
}

// Public view of a user: never includes passwordHash.
// `verified` is set only by the RWA committee (users.manage). It is shown as a badge.
function publicUser(u) {
  return {
    id: u.id, name: u.name, username: u.username, role: u.role,
    roleLabel: ROLES[u.role]?.label || u.role,
    flat: u.flat || "-", active: u.active !== false,
    email: u.email || "", verified: u.verified === true,
    ownerStatus: u.role === "owner" ? (u.ownerStatus || "approved") : undefined,
    properties: Array.isArray(u.properties) ? u.properties.map(p => p.flat) : [],
  };
}

// ---------- login rate limit (best effort, per process) ----------
const attempts = new Map(); // key -> { count, until }
const MAX_FAILS = 5, WINDOW_MS = 15 * 60 * 1000;
function throttleKey(ip, username) { return `${ip}|${String(username || "").toLowerCase()}`; }
function isThrottled(key) {
  const a = attempts.get(key);
  return !!a && a.count >= MAX_FAILS && Date.now() < a.until;
}
function recordFailure(key) {
  const a = attempts.get(key);
  if (!a || Date.now() >= a.until) attempts.set(key, { count: 1, until: Date.now() + WINDOW_MS });
  else a.count += 1;
}
function clearFailures(key) { attempts.delete(key); }

module.exports = {
  COOKIE, ROLES, UPCOMING_ROLES, LIVE_ROLE_IDS, PERMS,
  permissionsFor, effectivePerms, can, canAny, SECRETARY_GRANTABLE,
  hashPassword, verifyPassword,
  authConfigured, signToken, readToken, signData, readData, signRecord, readRecord, parseCookies, sessionCookie, clearCookie,
  publicUser, throttleKey, isThrottled, recordFailure, clearFailures,
};
