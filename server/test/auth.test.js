// Role and permission tests. Run: npm test (in server/).
// Uses file mode with a fresh seed copy: server/data/db.json is reset at the start of the run.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-0123456789";
// Tests use the sample accounts as real accounts, so the one-time real/demo split is off here (tested separately).
process.env.RWA_DEMO_SPLIT = "0";
delete process.env.SUPABASE_URL;
const DB_FILE = path.join(__dirname, "..", "data", "db.json");
try { fs.unlinkSync(DB_FILE); } catch { /* none */ }

const http = require("http");
const app = require("../app");
let server, base, tokenServer;

// Fake Google token endpoint. The code decides which identity it returns.
const fakeIdentity = (code) => ({
  "new-person": { sub: "g-new-1", email: "new.person@gmail.com", email_verified: true, name: "Neha Gupta" },
  "returning-owner": { sub: "g-owner-1", email: "linked.owner@gmail.com", email_verified: true, name: "Linked Owner" },
  "unverified": { sub: "g-bad-1", email: "fake@gmail.com", email_verified: false, name: "Fake" },
  "disabled": { sub: "g-dis-1", email: "disabled.person@gmail.com", email_verified: true, name: "Disabled" },
  "super-admin": { sub: "g-super-1", email: "srsenp00@gmail.com", email_verified: true, name: "Founder" },
  "claim-owner": { sub: "g-claim-owner", email: "claim.owner@gmail.com", email_verified: true, name: "Claim Owner" },
  "claim-owner-2": { sub: "g-claim-owner-2", email: "second.owner@gmail.com", email_verified: true, name: "Second Owner" },
  "claim-family": { sub: "g-claim-family", email: "family.one@gmail.com", email_verified: true, name: "Family One" },
  "claim-family-2": { sub: "g-claim-family-2", email: "family.two@gmail.com", email_verified: true, name: "Family Two" },
  "claim-family-3": { sub: "g-claim-family-3", email: "family.three@gmail.com", email_verified: true, name: "Family Three" },
  "claim-waiting": { sub: "g-claim-waiting", email: "waiting.member@gmail.com", email_verified: true, name: "Waiting Member" },
  "invited-owner": { sub: "g-inv-1", email: "invited.owner@gmail.com", email_verified: true, name: "Invited Owner" },
  "invite-wrong": { sub: "g-inv-2", email: "someone.else@gmail.com", email_verified: true, name: "Someone Else" },
  "manager-claim": { sub: "g-mgr-1", email: "manager.person@gmail.com", email_verified: true, name: "Manager Person" },
  "property-user": { sub: "g-prop-1", email: "property.user@gmail.com", email_verified: true, name: "Property User" },
}[code]);
function fakeIdToken(claims) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const aud = process.env.GOOGLE_CLIENT_ID;
  return `${b({ alg: "RS256" })}.${b({ iss: "https://accounts.google.com", aud, exp: Math.floor(Date.now() / 1000) + 300, ...claims })}.sig`;
}
before(async () => {
  tokenServer = http.createServer((req, res) => {
    let raw = "";
    req.on("data", c => { raw += c; });
    req.on("end", () => {
      const code = new URLSearchParams(raw).get("code");
      const claims = fakeIdentity(code);
      if (!claims) { res.writeHead(400, { "Content-Type": "application/json" }); return res.end("{}"); }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id_token: fakeIdToken(claims), access_token: "unused" }));
    });
  });
  await new Promise((resolve) => tokenServer.listen(0, "127.0.0.1", resolve));
  process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-secret-not-real";
  process.env.GOOGLE_TOKEN_URL = `http://127.0.0.1:${tokenServer.address().port}/token`;
  process.env.PUBLIC_URL = "https://rwasewa.example";
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); tokenServer.close(); try { fs.unlinkSync(DB_FILE); } catch {} });

// Minimal cookie-jar client.
function client() {
  let cookie = "";
  return {
    cookieHeader() { return cookie; },
    async req(method, url, json) {
      const res = await fetch(base + url, {
        method,
        headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) },
        body: json !== undefined ? JSON.stringify(json) : undefined,
      });
      const sc = res.headers.get("set-cookie");
      if (sc) cookie = sc.split(";")[0];
      const data = await res.json().catch(() => null);
      return { status: res.status, data, setCookie: sc };
    },
    clearCookie() { cookie = ""; },
  };
}
async function login(username, password) {
  const c = client();
  const r = await c.req("POST", "/api/auth/login", { username, password });
  assert.equal(r.status, 200, `login ${username} should succeed`);
  return c;
}
const USERS = {
  committee: ["committee", "Committee@2026"],
  owner: ["owner", "Owner@2026"],
  tenant: ["tenant", "Tenant@2026"],
  provider: ["provider", "Provider@2026"],
  guard: ["guard", "Guard@2026"],
};

test("public routes answer without a session; everything else requires sign-in", async () => {
  const c = client();
  assert.equal((await c.req("GET", "/api/health")).status, 200);
  assert.equal((await c.req("GET", "/api/stats")).status, 200);
  assert.equal((await c.req("GET", "/api/auth/roles")).status, 200);
  assert.equal((await c.req("GET", "/api/auth/me")).status, 401);
  for (const url of ["/api/complaints", "/api/dues", "/api/flats", "/api/visitors", "/api/meters", "/api/users", "/api/duty"]) {
    assert.equal((await c.req("GET", url)).status, 401, `${url} must be 401 without a session`);
  }
});

test("login: wrong password is generic 401; right password sets an HttpOnly SameSite cookie", async () => {
  const c = client();
  const bad = await c.req("POST", "/api/auth/login", { username: "owner", password: "nope-nope" });
  assert.equal(bad.status, 401);
  assert.match(bad.data.error, /Wrong username or password/);
  const ok = await c.req("POST", "/api/auth/login", { username: "OWNER", password: USERS.owner[1] });
  assert.equal(ok.status, 200);
  assert.match(ok.setCookie, /rwa_session=.*HttpOnly.*SameSite=Lax/);
  assert.equal(ok.data.user.role, "owner");
  assert.equal(ok.data.user.passwordHash, undefined, "password hash must never be returned");
  assert.ok(!JSON.stringify(ok.data).includes("scrypt$"));
});

test("login is rate-limited after repeated failures", async () => {
  const c = client();
  let last;
  for (let i = 0; i < 6; i++) last = await c.req("POST", "/api/auth/login", { username: "ratelimit-user", password: "wrong-wrong" });
  assert.equal(last.status, 429);
});

test("each live role gets exactly its permissions", async () => {
  const expect = {
    rwa_admin: ["complaints.update", "dues.manage", "users.manage", "duty.roster", "meters.manage"],
    owner: ["dues.read.own", "complaints.create", "meters.recharge.own", "visitors.create"],
    tenant: ["complaints.create", "meters.recharge.own", "visitors.create"],
    service_provider: ["services.create", "bookings.read.provider", "bookings.update"],
    gig_worker: ["duty.checkin", "visitors.update", "duty.read.own"],
  };
  const denied = {
    owner: ["dues.read.all", "complaints.update", "users.manage", "meters.manage", "dues.manage"],
    tenant: ["dues.read.own", "dues.read.all", "flats.read.all"],
    service_provider: ["complaints.read.own", "dues.read.own", "visitors.read.own", "bookings.read.all"],
    gig_worker: ["complaints.read.own", "dues.read.own", "meters.read.own", "duty.roster"],
    rwa_admin: ["bookings.read.provider"],
  };
  for (const [role, perms] of Object.entries(expect)) {
    const c = await login(...USERS[role === "rwa_admin" ? "committee" : role === "service_provider" ? "provider" : role === "gig_worker" ? "guard" : role]);
    const me = await c.req("GET", "/api/auth/me");
    for (const p of perms) assert.ok(me.data.permissions.includes(p), `${role} should have ${p}`);
  }
  for (const [role, perms] of Object.entries(denied)) {
    const key = role === "rwa_admin" ? "committee" : role === "service_provider" ? "provider" : role === "gig_worker" ? "guard" : role;
    const c = await login(...USERS[key]);
    const me = await c.req("GET", "/api/auth/me");
    for (const p of perms) assert.ok(!me.data.permissions.includes(p), `${role} must NOT have ${p}`);
  }
});

test("owner sees only their flat's complaints, dues and visitors; tenant sees no dues", async () => {
  const owner = await login(...USERS.owner); // flat A-103
  const tenant = await login(...USERS.tenant); // flat B-402
  const ownerComplaints = await owner.req("GET", "/api/complaints");
  assert.equal(ownerComplaints.status, 200);
  assert.ok(ownerComplaints.data.every(c => c.flat === "A-103"));
  const ownerDues = await owner.req("GET", "/api/dues");
  assert.ok(ownerDues.data.every(d => d.flat === "A-103"));
  assert.equal((await tenant.req("GET", "/api/dues")).status, 403, "tenants must not see dues");
  const tenantComplaints = await tenant.req("GET", "/api/complaints");
  assert.ok(tenantComplaints.data.every(c => c.flat === "B-402"));
  assert.ok(tenantComplaints.data.length > 0);
});

test("residents cannot raise a complaint for another flat, and cannot resolve complaints", async () => {
  const owner = await login(...USERS.owner);
  const created = await owner.req("POST", "/api/complaints", { title: "Lift stuck", flat: "C-701", raisedBy: "Someone else" });
  assert.equal(created.status, 201);
  assert.equal(created.data.flat, "A-103", "flat is forced to the signed-in resident's flat");
  assert.equal(created.data.raisedBy, "Sunita Sharma");
  const upd = await owner.req("PATCH", `/api/complaints/${created.data.id}`, { status: "Resolved" });
  assert.equal(upd.status, 403);
  const committee = await login(...USERS.committee);
  const ok = await committee.req("PATCH", `/api/complaints/${created.data.id}`, { status: "Resolved" });
  assert.equal(ok.status, 200);
});

test("guards see only expected visitors and their own check-ins; they cannot see complaints", async () => {
  const guard = await login(...USERS.guard);
  assert.equal((await guard.req("GET", "/api/complaints")).status, 403);
  const duty = await guard.req("GET", "/api/duty");
  assert.equal(duty.status, 200);
  assert.ok(duty.data.checkins.every(c => c.staff === "Surender Singh"));
  const forged = await guard.req("POST", "/api/duty/checkins", { staff: "Someone Else", photo: null });
  assert.equal(forged.status, 201);
  assert.equal(forged.data.staff, "Surender Singh", "guards cannot check in as someone else");
  assert.equal((await guard.req("GET", "/api/visitors")).status, 200);
  assert.equal((await guard.req("POST", "/api/dues", { flat: "A-103", amount: 1 })).status, 403);
});

test("providers see bookings only for their own listing and can confirm only those", async () => {
  const provider = await login(...USERS.provider); // owns service s1
  const list = await provider.req("GET", "/api/bookings");
  assert.equal(list.status, 200);
  assert.ok(list.data.every(b => b.serviceId === "s1"));
  // Seed booking b1 is for s1. Create a booking for another provider's service as a resident, then try to change it.
  const owner = await login(...USERS.owner);
  const other = await owner.req("POST", "/api/bookings", { serviceId: "s2", slot: "Tomorrow" });
  assert.equal(other.status, 201);
  assert.equal(other.data.flat, "A-103");
  assert.equal((await provider.req("PATCH", `/api/bookings/${other.data.id}`, { status: "Confirmed" })).status, 403);
  assert.equal((await provider.req("PATCH", "/api/bookings/b1", { status: "Completed" })).status, 200);
  assert.equal((await provider.req("PATCH", "/api/bookings/b1", { slot: "Changed" })).status, 400, "providers can only change status");
  assert.equal((await provider.req("GET", "/api/dues")).status, 403);
});

test("residents can recharge only their own flat's meter; only the committee can deduct usage", async () => {
  const tenant = await login(...USERS.tenant); // flat B-402, meter m1 is on B-402
  const own = await tenant.req("PATCH", "/api/meters/m1", { action: "recharge", amount: 100 });
  assert.equal(own.status, 200);
  assert.equal((await tenant.req("PATCH", "/api/meters/m1", { action: "deduct", amount: 10 })).status, 403);
  const other = await tenant.req("PATCH", "/api/meters/m2", { action: "recharge", amount: 100 });
  assert.equal(other.status, 403);
  const committee = await login(...USERS.committee);
  assert.equal((await committee.req("PATCH", "/api/meters/m1", { action: "deduct", amount: 10 })).status, 200);
});

test("residents' visitor pre-registration is forced to their flat", async () => {
  const owner = await login(...USERS.owner);
  const v = await owner.req("POST", "/api/visitors", { name: "Test Guest", hostFlat: "D-1101", status: "Inside" });
  assert.equal(v.status, 201);
  assert.equal(v.data.hostFlat, "A-103");
  assert.equal(v.data.status, "Expected", "residents cannot mark a visitor as already inside");
});

test("committee manages users: create, duplicate guard, login, disable, and last-admin protection", async () => {
  const owner = await login(...USERS.owner);
  assert.equal((await owner.req("GET", "/api/users")).status, 403);
  const committee = await login(...USERS.committee);
  const created = await committee.req("POST", "/api/users", { name: "New Owner", username: "new.owner", role: "owner", flat: "B-505", password: "NewOwner@2026" });
  assert.equal(created.status, 201);
  assert.equal(created.data.passwordHash, undefined);
  assert.equal((await committee.req("POST", "/api/users", { name: "Dup", username: "new.owner", role: "owner", flat: "B-505", password: "Another@2026" })).status, 409);
  assert.equal((await committee.req("POST", "/api/users", { name: "No flat", username: "noflat", role: "tenant", password: "Another@2026" })).status, 400);
  const newcomer = await login("new.owner", "NewOwner@2026");
  assert.equal((await newcomer.req("GET", "/api/auth/me")).data.user.flat, "B-505");
  assert.equal((await committee.req("PATCH", `/api/users/${created.data.id}`, { active: false })).status, 200);
  const blocked = await client().req("POST", "/api/auth/login", { username: "new.owner", password: "NewOwner@2026" });
  assert.equal(blocked.status, 401, "disabled users cannot log in");
  assert.equal((await newcomer.req("GET", "/api/auth/me")).status, 401, "disabling revokes existing sessions");
  const self = await committee.req("PATCH", `/api/users/${(await committee.req("GET", "/api/auth/me")).data.user.id}`, { role: "owner" });
  assert.equal(self.status, 400, "admins cannot demote themselves");
});

test("logout revokes the session on the server, not just in the browser", async () => {
  const c = await login(...USERS.tenant);
  const copied = c.req; // keep the same cookie jar
  assert.equal((await c.req("GET", "/api/auth/me")).status, 200);
  await c.req("POST", "/api/auth/logout");
  assert.equal((await c.req("GET", "/api/auth/me")).status, 401);
  void copied;
});

test("password change requires the current password and a minimum length", async () => {
  const c = await login(...USERS.provider);
  assert.equal((await c.req("POST", "/api/auth/password", { current: "wrong", new: "Brand-New-1" })).status, 401);
  assert.equal((await c.req("POST", "/api/auth/password", { current: USERS.provider[1], new: "short" })).status, 400);
  assert.equal((await c.req("POST", "/api/auth/password", { current: USERS.provider[1], new: "Brand-New-1" })).status, 200);
  assert.equal((await client().req("POST", "/api/auth/login", { username: "provider", password: "Brand-New-1" })).status, 200);
  await client().req("POST", "/api/auth/login", { username: "provider", password: USERS.provider[1] }); // keep demo login state sane
});

// ---------- Continue with Google ----------
// Cookie jar that keeps several cookies and does not follow redirects.
function jar() {
  const cookies = {};
  return {
    cookies,
    async go(method, url, json) {
      const res = await fetch(base + url, {
        method, redirect: "manual",
        headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(Object.keys(cookies).length ? { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") } : {}) },
        body: json !== undefined ? JSON.stringify(json) : undefined,
      });
      for (const sc of res.headers.getSetCookie()) {
        const [pair] = sc.split(";");
        const i = pair.indexOf("=");
        const name = pair.slice(0, i).trim(), value = pair.slice(i + 1);
        if (/Max-Age=0/.test(sc) || value === "") delete cookies[name]; else cookies[name] = value;
      }
      const data = await res.json().catch(() => null);
      return { status: res.status, location: res.headers.get("location"), data };
    },
  };
}
// Runs the Google redirect: start → callback with the given fake Google code.
async function googleSignIn(j, code) {
  const start = await j.go("GET", "/api/auth/google/start");
  assert.equal(start.status, 302);
  const u = new URL(start.location);
  assert.equal(u.origin, "https://accounts.google.com");
  assert.equal(u.searchParams.get("client_id"), process.env.GOOGLE_CLIENT_ID);
  assert.equal(u.searchParams.get("redirect_uri"), "https://rwasewa.example/api/auth/google/callback");
  assert.match(u.searchParams.get("scope"), /openid/);
  return j.go("GET", `/api/auth/google/callback?code=${code}&state=${u.searchParams.get("state")}`);
}

test("Google sign-in is public and refuses a callback without the matching state cookie", async () => {
  const j = jar();
  const r = await j.go("GET", "/api/auth/google/callback?code=new-person&state=forged");
  assert.equal(r.status, 302);
  assert.equal(r.location, "/login?error=google_state");
  assert.equal((await j.go("GET", "/api/auth/google/pending")).status, 401, "no sign-up without Google");
  assert.equal((await j.go("POST", "/api/auth/google/complete", { name: "x", role: "owner", flat: "A-1" })).status, 401);
});

test("a new Google person signs up with name and mobile, is let in as an unverified member, and sees only notices and services", async () => {
  const j = jar();
  const r = await googleSignIn(j, "new-person");
  assert.equal(r.location, "/login?step=complete", "new people go to the sign-up step");
  const form = await j.go("GET", "/api/auth/google/pending");
  assert.equal(form.data.email, "new.person@gmail.com");
  assert.equal((await j.go("POST", "/api/auth/google/complete", { name: "Neha Gupta", phone: "123" })).status, 400, "mobile must have 10 digits");
  const done = await j.go("POST", "/api/auth/google/complete", { name: "Neha Gupta", phone: "9876500001", flat: "a-201" });
  assert.equal(done.status, 201);
  assert.equal(done.data.user.role, "visitor");
  assert.equal(done.data.user.verified, false);
  assert.equal(done.data.user.roleLabel, "Registered member (not verified)");
  assert.ok(done.data.permissions.includes("notices.read"));
  assert.ok(!done.data.permissions.includes("complaints.read.own"));
  assert.equal(done.data.user.passwordHash, undefined);
  assert.equal((await j.go("GET", "/api/auth/me")).data.user.role, "visitor");
  for (const url of ["/api/complaints", "/api/dues", "/api/visitors", "/api/flats", "/api/users", "/api/meters"]) {
    assert.equal((await j.go("GET", url)).status, 403, `${url} must be closed to unverified members`);
  }
  assert.equal((await j.go("GET", "/api/notices")).status, 200);
  assert.equal((await j.go("GET", "/api/services")).status, 200);
  assert.equal((await j.go("GET", "/api/stats")).status, 200, "public aggregate stats still open");
  assert.equal((await j.go("GET", "/api/auth/google/pending")).status, 401, "sign-up cookie is single-use");
});

test("the committee verifies a member (badge) and can assign a role; the change applies at once", async () => {
  const committee = await login(...USERS.committee);
  const list = await committee.req("GET", "/api/users");
  const member = list.data.find(u => u.email === "new.person@gmail.com");
  assert.ok(member, "new member is listed");
  assert.equal(member.verified, false);
  assert.equal((await committee.req("PATCH", `/api/users/${member.id}`, { verified: true })).data.verified, true);
  const j = jar();
  assert.equal((await googleSignIn(j, "new-person")).location, "/app", "a known Google account goes straight to the dashboard");
  assert.equal((await j.go("GET", "/api/auth/me")).data.user.verified, true);
  assert.equal((await committee.req("PATCH", `/api/users/${member.id}`, { role: "owner", flat: "A-201" })).status, 200);
  const me = await j.go("GET", "/api/auth/me");
  assert.equal(me.data.user.role, "owner");
  assert.equal(me.data.user.flat, "A-201");
  assert.equal((await j.go("GET", "/api/complaints")).status, 200);
  assert.equal((await committee.req("PATCH", `/api/users/${member.id}`, { verified: false })).data.verified, false);
});

test("a Google email that matches an existing account signs in to that account", async () => {
  const committee = await login(...USERS.committee);
  const made = await committee.req("POST", "/api/users", { name: "Linked Owner", username: "linked.owner", role: "owner", flat: "C-301", password: "Linked@2026", email: "Linked.Owner@gmail.com" });
  assert.equal(made.status, 201);
  assert.equal((await committee.req("POST", "/api/users", { name: "Copy", username: "copy.owner", role: "owner", flat: "C-302", password: "Copy@2026", email: "linked.owner@gmail.com" })).status, 409, "one email, one account");
  const j = jar();
  const r = await googleSignIn(j, "returning-owner");
  assert.equal(r.location, "/app");
  assert.equal((await j.go("GET", "/api/auth/me")).data.user.flat, "C-301");
});

test("unverified Google emails, disabled accounts and bad codes are refused", async () => {
  const j = jar();
  assert.equal((await googleSignIn(j, "unverified")).location, "/login?error=google_failed");
  assert.equal((await googleSignIn(j, "not-a-real-code")).location, "/login?error=google_failed");
  const committee = await login(...USERS.committee);
  const u = await committee.req("POST", "/api/users", { name: "Disabled", username: "disabled.person", role: "tenant", flat: "D-1", password: "Disabled@2026", email: "disabled.person@gmail.com" });
  await committee.req("PATCH", `/api/users/${u.data.id}`, { active: false });
  assert.equal((await googleSignIn(jar(), "disabled")).location, "/login?error=disabled");
});

test("Google sign-in is off until the client id and secret are set (login page still works)", async () => {
  const saved = process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_ID;
  try {
    const r = await jar().go("GET", "/api/auth/google/start");
    assert.equal(r.location, "/login?error=google_off");
    assert.equal((await client().req("POST", "/api/auth/login", { username: "owner", password: USERS.owner[1] })).status, 200);
  } finally { process.env.GOOGLE_CLIENT_ID = saved; }
});

test("dues payments: mode and amount are checked, partial then full payment issues a receipt, owner sees only own flat", async () => {
  const committee = await login(...USERS.committee);
  const owner = await login(...USERS.owner);
  const dues = await committee.req("GET", "/api/dues");
  const due = (await committee.req("POST", "/api/dues", { flat: "PAY-1", resident: "Test Payer", amount: 1000, month: "Test 2026", dueDate: "2026-12-31" })).data;
  assert.equal(due.status, "Pending");
  const url = `/api/dues/${due.id}/payments`;
  assert.equal((await committee.req("POST", url, { amount: 0, mode: "cash" })).status, 400, "zero amount refused");
  assert.equal((await committee.req("POST", url, { amount: 100, mode: "cheque" })).status, 400, "unknown mode refused");
  assert.equal((await committee.req("POST", url, { amount: 2000, mode: "cash" })).status, 400, "more than balance refused");
  const p1 = await committee.req("POST", url, { amount: 400, mode: "upi", reference: "UPI-1" });
  assert.equal(p1.status, 201);
  assert.equal(p1.data.due.status, "Partly paid");
  assert.equal(p1.data.due.receiptNo ?? null, null, "no receipt until fully paid");
  const p2 = await committee.req("POST", url, { amount: 600, mode: "cash" });
  assert.equal(p2.data.due.status, "Paid");
  assert.match(p2.data.due.receiptNo, /^RS-2026-\d+$/);
  assert.equal((await committee.req("POST", url, { amount: 1, mode: "cash" })).status, 409, "fully paid refused");
  const list = await committee.req("GET", url);
  assert.equal(list.data.length, 2);
  assert.equal((await owner.req("GET", url)).status, 404, "owner of another flat cannot see this payment list");
  assert.ok(Array.isArray(dues.data));
});

test("reminders: committee sends in-app reminders for unpaid dues once a day; owners see their own flat only", async () => {
  const committee = await login(...USERS.committee);
  const owner = await login(...USERS.owner);
  const open = (await committee.req("POST", "/api/dues", { flat: "REM-1", resident: "Reminder Test", amount: 500, month: "Test 2026", dueDate: "2026-12-31" })).data;
  const first = await committee.req("POST", "/api/dues/reminders", {});
  assert.equal(first.status, 200);
  assert.ok(first.data.sent >= 1);
  const again = await committee.req("POST", "/api/dues/reminders", {});
  assert.equal(again.data.sent, 0, "no second reminder for the same due on the same day");
  const mine = await committee.req("GET", "/api/reminders");
  assert.ok(mine.data.some(r => r.dueId === open.id && r.channel === "in-app"));
  const ownerView = await owner.req("GET", "/api/reminders");
  assert.ok(mine.data.some(r => r.flat !== "A-103"), "committee sees other flats too");
  assert.ok(ownerView.data.every(r => r.flat === "A-103"), "owner sees only their flat");
});

test("super admin: pre-created account for the founder email, only a super admin can grant the role, secretary permissions are set by super admin", async () => {
  const committee = await login(...USERS.committee);
  const list = await committee.req("GET", "/api/users");
  const founder = list.data.find(u => u.email === "srsenp00@gmail.com");
  assert.ok(founder, "founder account exists");
  assert.equal(founder.role, "super_admin");
  assert.equal(founder.verified, true);

  // Committee cannot make a super admin or change the founder's account.
  assert.equal((await committee.req("POST", "/api/users", { name: "Wannabe", username: "wannabe.admin", role: "super_admin", password: "Wannabe@2026" })).status, 403);
  assert.equal((await committee.req("PATCH", `/api/users/${founder.id}`, { active: false })).status, 403);
  assert.equal((await committee.req("GET", "/api/roles/secretary")).status, 403, "committee cannot read secretary permissions");

  // Founder signs in with Google and gets every permission.
  const j = jar();
  assert.equal((await googleSignIn(j, "super-admin")).location, "/app");
  const me = await j.go("GET", "/api/auth/me");
  assert.equal(me.data.user.role, "super_admin");
  assert.ok(me.data.permissions.includes("roles.manage") && me.data.permissions.includes("users.manage"));

  // A secretary gets nothing until the super admin ticks permissions.
  const sec = await committee.req("POST", "/api/users", { name: "Secretary Test", username: "secretary.test", role: "secretary", password: "Secretary@2026" });
  assert.equal(sec.status, 201);
  const secretary = await login("secretary.test", "Secretary@2026");
  assert.equal((await secretary.req("GET", "/api/notices")).status, 403);
  assert.equal((await secretary.req("POST", "/api/notices", { title: "x", body: "y" })).status, 403);
  assert.equal((await secretary.req("GET", "/api/roles/secretary")).status, 403);
  assert.deepEqual((await secretary.req("GET", "/api/auth/me")).data.permissions, []);

  // Super admin ticks "notices.manage" and "notices.read" for the secretary; roles.manage cannot be given away.
  assert.equal((await j.go("PUT", "/api/roles/secretary", { permissions: ["notices.read", "notices.manage", "roles.manage"] })).status, 400);
  const put = await j.go("PUT", "/api/roles/secretary", { permissions: ["notices.read", "notices.manage"] });
  assert.equal(put.status, 200);
  assert.deepEqual(put.data.permissions.sort(), ["notices.manage", "notices.read"]);

  // The change applies at once, without the secretary signing in again.
  assert.equal((await secretary.req("GET", "/api/notices")).status, 200);
  assert.equal((await secretary.req("POST", "/api/notices", { title: "Water shutdown", body: "Tuesday" })).status, 201);
  assert.equal((await secretary.req("GET", "/api/users")).status, 403, "secretary still cannot manage users");
  assert.equal((await secretary.req("PUT", "/api/roles/secretary", { permissions: [] })).status, 403);
});

test("societies: super admin adds a society with chairpersons; phones are masked; committee cannot see the list", async () => {
  const committee = await login(...USERS.committee);
  assert.equal((await committee.req("GET", "/api/societies")).status, 403);
  const j = jar();
  await googleSignIn(j, "super-admin");
  const list = await j.go("GET", "/api/societies");
  assert.equal(list.status, 200);
  assert.ok(list.data.length >= 1, "the existing society is listed");
  assert.equal(list.data[0].name, "Green Valley Heights");

  const bad = await j.go("POST", "/api/societies", { name: "", area: "X" });
  assert.equal(bad.status, 400);
  const badPhone = await j.go("POST", "/api/societies", { name: "Test Nagar", area: "Dwarka", towers: 2, flats: 40, chairpersons: [{ title: "Chairman", name: "A", phone: "123" }] });
  assert.equal(badPhone.status, 400);
  const badTitle = await j.go("POST", "/api/societies", { name: "Test Nagar", area: "Dwarka", towers: 2, flats: 40, chairpersons: [{ title: "Boss", name: "A" }] });
  assert.equal(badTitle.status, 400);

  const made = await j.go("POST", "/api/societies", { name: "Test Nagar", area: "Dwarka Sector 9", city: "Delhi", towers: 2, flats: 40,
    chairpersons: [{ title: "Chairman", name: "Ravi Kumar", phone: "9876500011", email: "Ravi@Example.com" }, { title: "Secretary", name: "Asha Singh" }] });
  assert.equal(made.status, 201);
  assert.equal(made.data.chairpersons.length, 2);
  assert.equal(made.data.chairpersons[0].phone, "••••••••11", "phone is masked in the response");
  assert.equal(made.data.chairpersons[0].email, "ravi@example.com");
  assert.equal((await j.go("POST", "/api/societies", { name: "test nagar", area: "dwarka sector 9", towers: 1, flats: 1 })).status, 409, "duplicate refused");

  // Edit: send back the masked phone and the chairperson id; the stored number is kept.
  const cp = made.data.chairpersons[0];
  const edited = await j.go("PATCH", `/api/societies/${made.data.id}`, { name: "Test Nagar", area: "Dwarka Sector 9", towers: 3, flats: 50,
    chairpersons: [{ id: cp.id, title: "President", name: "Ravi Kumar", phone: cp.phone }] });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.towers, 3);
  assert.equal(edited.data.chairpersons.length, 1);
  assert.equal(edited.data.chairpersons[0].title, "President");
  assert.equal(edited.data.chairpersons[0].phone, "••••••••11", "stored phone kept");
  assert.equal((await committee.req("PATCH", `/api/societies/${made.data.id}`, { name: "x", area: "y" })).status, 403);
});

test("super admin can view as another role: limited to that role's permissions, identity unchanged", async () => {
  const j = jar();
  await googleSignIn(j, "super-admin");
  const cookie = Object.entries(j.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  const as = async (method, url, role, flat) => {
    const headers = { Cookie: cookie, "X-View-Role": role };
    if (flat) headers["X-View-Flat"] = flat;
    const r = await fetch(base + url, { method, headers });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  const me = await as("GET", "/api/auth/me", "owner", "A-103");
  assert.equal(me.data.user.role, "owner");
  assert.equal(me.data.user.realRole, "super_admin");
  assert.equal(me.data.user.viewingAs, true);
  assert.equal(me.data.user.name, "Super admin", "identity stays the same");
  const dues = await as("GET", "/api/dues", "owner", "A-103");
  assert.equal(dues.status, 200);
  assert.ok(dues.data.every(d => d.flat === "A-103"), "owner view sees only their flat's dues");
  assert.equal((await as("GET", "/api/societies", "owner", "A-103")).status, 403, "owner view cannot manage societies");
  assert.equal((await as("GET", "/api/societies", "", "")).status, 200, "no header: super admin as usual");
  assert.equal((await as("GET", "/api/auth/me", "super_admin", "")).data.user.viewingAs, false);
  assert.equal((await as("GET", "/api/auth/me", "hacker", "")).data.user.role, "super_admin", "unknown role ignored");
});

test("real and demo data: split keeps sample records as demo, real set empty, sample logins removed from real", () => {
  const db = require("../db");
  const root = {
    society: { id: "soc-1", name: "Green Valley Heights", flats: 320, towers: 4 },
    users: [{ id: "u1", username: "committee", passwordHash: "x" }, { id: "u2", email: "founder@example.com", role: "super_admin" }],
    complaints: [{ id: "c1" }], dues: [{ id: "d1" }], notices: [{ id: "n1" }], societies: [{ id: "soc-1" }],
    secretaryPerms: ["notices.read"],
  };
  assert.equal(db.splitDemo(root), true);
  assert.equal(db.splitDemo(root), false, "idempotent");
  assert.equal(root.demo.complaints.length, 1, "sample complaints kept as demo");
  assert.equal(root.complaints.length, 0, "real complaints start empty");
  assert.equal(root.dues.length, 0);
  assert.deepEqual(root.users.map(u => u.id), ["u2"], "sample logins are not real accounts");
  assert.equal(root.society.name, "");
  assert.deepEqual(root.secretaryPerms, ["notices.read"], "permission settings stay");
  assert.equal(db.currentMode(), "real");
  db.runInMode("demo", () => assert.equal(db.currentMode(), "demo"));
});

test("demo mode: only committee or super admin; records created in demo never appear in real data", async () => {
  const committee = await login(...USERS.committee);
  const owner = await login(...USERS.owner);
  const demoHeader = { "X-Data-Mode": "demo" };
  const asDemo = async (client, method, url, json) => {
    const headers = { "Content-Type": "application/json", ...demoHeader };
    const r = await fetch(base + url, { method, headers: { ...headers, Cookie: client.cookieHeader() }, body: json ? JSON.stringify(json) : undefined });
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  const created = await asDemo(committee, "POST", "/api/notices", { title: "Demo only notice", body: "Presentation" });
  assert.equal(created.status, 201);
  const demoList = await asDemo(committee, "GET", "/api/notices");
  assert.ok(demoList.data.some(n => n.title === "Demo only notice"), "visible in demo");
  const realList = await committee.req("GET", "/api/notices");
  assert.ok(!realList.data.some(n => n.title === "Demo only notice"), "not in real data");
  const ownerTry = await asDemo(owner, "GET", "/api/notices");
  assert.equal(ownerTry.status, 200);
  assert.ok(!ownerTry.data.some(n => n.title === "Demo only notice"), "owner asking for demo gets real data");
});

// ---------- flat claims: one flat, one owner account; family members approved by the owner ----------
test("flat claims: the flat must be in the registry, an owner claim needs the occupancy answer, and a flat with an owner account cannot take another owner", async () => {
  const j1 = jar();
  await googleSignIn(j1, "claim-owner");
  const body = (extra) => ({ name: "Claim Owner", phone: "9876500011", ...extra });
  let r = await j1.go("POST", "/api/auth/google/complete", body({ kind: "owner", flat: "ZZ-999", occupancy: "self" }));
  assert.equal(r.status, 400); assert.match(r.data.error, /not in the society/);
  r = await j1.go("POST", "/api/auth/google/complete", body({ kind: "owner", flat: "c-701" }));
  assert.equal(r.status, 400, "occupancy answer is required for an owner claim");
  r = await j1.go("POST", "/api/auth/google/complete", body({ kind: "owner", flat: "a-103", occupancy: "self" }));
  assert.equal(r.status, 409, "A-103 already has an owner account");
  assert.match(r.data.error, /Only one owner/);
  // The same sign-up is accepted once it asks for a flat with no owner account.
  r = await j1.go("POST", "/api/auth/google/complete", body({ kind: "owner", flat: "c-701", occupancy: "vacant" }));
  assert.equal(r.status, 201);
  assert.equal(r.data.user.role, "visitor", "still waiting for the committee");
  assert.equal(r.data.user.flat, "-", "the flat is attached only after approval");
});

test("a family claim on a flat with no owner account becomes an owner claim for the committee; the committee approves it as owner", async () => {
  const jx = jar();
  await googleSignIn(jx, "claim-family-3");
  const person = { name: "Family Three", phone: "9876500023" };
  let r = await jx.go("POST", "/api/auth/google/complete", { ...person, kind: "family", flat: "A-101" });
  assert.equal(r.status, 400, "the occupancy answer is still required");
  r = await jx.go("POST", "/api/auth/google/complete", { ...person, kind: "family", flat: "A-101", occupancy: "self" });
  assert.equal(r.status, 201);
  const committee = await login(...USERS.committee);
  const queue = await committee.req("GET", "/api/approvals");
  const mine = queue.data.pending.find(p => p.name === "Family Three");
  assert.ok(mine, "waiting in the committee queue");
  assert.equal(mine.claim.kind, "owner");
  assert.equal(mine.claim.flat, "A-101");
  assert.equal(mine.claim.fromFamily, true);
  const ok = await committee.req("POST", `/api/approvals/${mine.id}/approve`, { role: "owner" });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.role, "owner");
  assert.equal(ok.data.user.flat, "A-101");
});

test("family members wait for the flat's owner account; the committee does not decide them; the owner can approve or reject", async () => {
  const jn = jar();
  await googleSignIn(jn, "claim-family");
  const fam = { name: "Family One", phone: "9876500021" };
  let r = await jn.go("POST", "/api/auth/google/complete", { ...fam, kind: "family", flat: "A-103" });
  assert.equal(r.status, 201);
  const id = r.data.user.id;

  const committee = await login(...USERS.committee);
  const queue = await committee.req("GET", "/api/approvals");
  assert.ok(!queue.data.pending.some(p => p.name === "Family One"), "family claims are not in the committee queue");
  assert.equal((await committee.req("POST", `/api/approvals/${id}/approve`, { role: "owner" })).status, 409);
  assert.equal((await committee.req("GET", "/api/family-requests")).status, 403, "only the owner account decides family requests");

  const owner = await login(...USERS.owner);
  const list = await owner.req("GET", "/api/family-requests");
  assert.equal(list.status, 200);
  assert.equal(list.data.flat, "A-103");
  assert.ok(list.data.requests.some(x => x.id === id), "the owner sees the family request for their flat");
  assert.equal((await owner.req("POST", `/api/family-requests/${id}/approve`, {})).status, 200);

  const after = await jn.go("GET", "/api/auth/me");
  assert.equal(after.data.user.role, "family");
  assert.equal(after.data.user.flat, "A-103");
  assert.equal((await jn.go("GET", "/api/dues")).status, 200, "family members see the flat's dues");
  assert.equal((await jn.go("GET", "/api/complaints")).status, 200, "family members see their flat's complaints");
  assert.ok(after.data.permissions.includes("visitors.create"));
  assert.ok(after.data.permissions.includes("dues.read.own"));
});

test("a family request the owner rejects is switched off; the owner sees only their own flat's requests", async () => {
  const j2 = jar();
  await googleSignIn(j2, "claim-family-2");
  const r = await j2.go("POST", "/api/auth/google/complete", { name: "Family Two", phone: "9876500022", kind: "family", flat: "A-103" });
  assert.equal(r.status, 201);
  const owner = await login(...USERS.owner);
  assert.equal((await owner.req("POST", `/api/family-requests/${r.data.user.id}/reject`, {})).status, 200);
  const list = await owner.req("GET", "/api/family-requests");
  assert.ok(!list.data.requests.some(x => x.name === "Family Two"));
  const tenant = await login(...USERS.tenant);
  assert.equal((await tenant.req("GET", "/api/family-requests")).status, 403, "tenants cannot decide family requests");
});

test("the committee approves an owner claim on the flat the person named; a second owner claim on that flat is refused", async () => {
  const committee = await login(...USERS.committee);
  const queue = await committee.req("GET", "/api/approvals");
  const mine = queue.data.pending.find(p => p.name === "Claim Owner");
  assert.ok(mine, "owner claim is in the committee queue");
  assert.equal(mine.claim.kind, "owner");
  assert.equal(mine.claim.flat, "C-701");
  assert.equal(mine.claim.occupancy, "Kept empty");

  const jA = jar();
  await googleSignIn(jA, "claim-owner-2");
  const second = await jA.go("POST", "/api/auth/google/complete", { name: "Second Owner", phone: "9876500031", kind: "owner", flat: "C-701", occupancy: "rented" });
  assert.equal(second.status, 201, "a second claim can wait while the first is decided");

  const ok = await committee.req("POST", `/api/approvals/${mine.id}/approve`, { role: "owner" });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.role, "owner");
  assert.equal(ok.data.user.flat, "C-701");
  const flats = await committee.req("GET", "/api/flats");
  const c701 = flats.data.find(f => f.flat === "C-701");
  assert.equal(c701.occupantType, "Vacant", "the flat record follows the owner's answer");

  const late = await committee.req("POST", `/api/approvals/${second.data.user.id}/approve`, { role: "owner" });
  assert.equal(late.status, 409);
  assert.match(late.data.error, /Only one owner/);

  const users = await committee.req("GET", "/api/users");
  const tenant = users.data.find(u => u.username === "tenant");
  const move = await committee.req("PATCH", `/api/users/${tenant.id}`, { role: "owner", flat: "A-103" });
  assert.equal(move.status, 409, "editing a user into an owner of a flat that has one is refused");
});

test("a member who signed up before the flat question can name a flat; it is not attached until approved; family without an owner is not refused", async () => {
  const jw = jar();
  await googleSignIn(jw, "claim-waiting");
  let r = await jw.go("POST", "/api/auth/google/complete", { name: "Waiting Member", phone: "9876500041" });
  assert.equal(r.status, 201);
  const choices = await jw.go("GET", "/api/claim/flats");
  assert.equal(choices.status, 200);
  const a103 = choices.data.flats.find(f => f.flat === "A-103");
  assert.equal(a103.hasOwner, true, "the list says which flats already have an owner account");
  assert.equal(choices.data.flats.find(f => f.flat === "B-505").hasOwner, false);
  assert.equal((await jw.go("POST", "/api/claim", { kind: "owner", flat: "A-103", occupancy: "self" })).status, 409);
  assert.equal((await jw.go("POST", "/api/claim", { kind: "owner", flat: "ZZ-1", occupancy: "self" })).status, 400);
  r = await jw.go("POST", "/api/claim", { kind: "owner", flat: "b-505", occupancy: "vacant" });
  assert.equal(r.status, 200);
  const committee = await login(...USERS.committee);
  const mine = (await committee.req("GET", "/api/approvals")).data.pending.find(p => p.name === "Waiting Member");
  assert.equal(mine.flat, "", "no flat is attached while waiting");
  assert.equal(mine.claim.flat, "B-505");
  const asCommittee = await committee.req("POST", `/api/approvals/${mine.id}/approve`, { role: "rwa_admin" });
  assert.equal(asCommittee.status, 200);
  assert.equal(asCommittee.data.user.flat, "-", "a committee role never gets a flat from the claim");
  assert.equal((await committee.req("POST", "/api/claim", { kind: "owner", flat: "B-505", occupancy: "vacant" })).status, 403, "only waiting members use this");
});

// Same as googleSignIn, but the sign-in starts from an invitation link.
async function googleSignInWith(j, code, query) {
  const start = await j.go("GET", `/api/auth/google/start${query || ""}`);
  const u = new URL(start.location);
  return j.go("GET", `/api/auth/google/callback?code=${code}&state=${u.searchParams.get("state")}`);
}

test("committee invites an owner: only that Google email can accept, once; the mobile and email entered become approved", async () => {
  const committee = await login(...USERS.committee);
  const bad = await committee.req("POST", "/api/invites", { flat: "D-1101", name: "X", email: "not-an-email", phone: "9876500051", occupancy: "rented" });
  assert.equal(bad.status, 400);
  const sent = await committee.req("POST", "/api/invites", { flat: "d-1101", name: "Invited Owner", email: "Invited.Owner@gmail.com", phone: "9876500051", occupancy: "rented" });
  assert.equal(sent.status, 201);
  const token = sent.data.link.split("invite=")[1];
  assert.ok(token && token.length > 20, "a link with a token");
  assert.equal((await committee.req("POST", "/api/invites", { flat: "D-1101", name: "Again", email: "again@gmail.com", phone: "9876500052", occupancy: "rented" })).status, 409, "one waiting invite per flat");

  const jw = jar();
  const wrong = await googleSignInWith(jw, "invite-wrong", `?invite=${token}`);
  assert.equal(wrong.location, "/login?error=invite_email", "a different Google email cannot use the invite");

  const jo = jar();
  const right = await googleSignInWith(jo, "invited-owner", `?invite=${token}`);
  assert.equal(right.location, "/app");
  const me = await jo.go("GET", "/api/auth/me");
  assert.equal(me.data.user.role, "owner");
  assert.equal(me.data.user.flat, "D-1101");
  assert.equal(me.data.user.verified, true);
  assert.equal(me.data.user.ownerStatus, "approved", "invited owners are approved at once");
  assert.equal((await jo.go("GET", "/api/dues")).status, 200);
  const flats = await committee.req("GET", "/api/flats");
  const d1101 = flats.data.find(f => f.flat === "D-1101");
  assert.equal(d1101.owner, "Invited Owner");
  assert.equal(d1101.occupantType, "Tenant");
  const list = await committee.req("GET", "/api/invites");
  assert.equal(list.data.find(i => i.flat === "D-1101").status, "accepted");

  const again = await googleSignInWith(jar(), "invite-wrong", `?invite=${token}`);
  assert.equal(again.location, "/login?error=invite_invalid", "a used link is refused");
});

test("an owner approved by the committee sees the flat's records at once; the old hold and its routes are gone", async () => {
  const jo = jar();
  await googleSignIn(jo, "claim-owner");
  assert.equal((await jo.go("GET", "/api/dues")).status, 200, "dues are visible on approval");
  assert.equal((await jo.go("GET", "/api/family-requests")).status, 200);
  assert.equal((await jo.go("GET", "/api/owner-preview")).status, 404, "the waiting-owner preview is removed");
  const committee = await login(...USERS.committee);
  assert.equal((await committee.req("GET", "/api/owner-records/pending")).status, 404, "Show records is removed");
});

test("a manager claim goes to the committee and gives owner-level access to the flat, not family approval rights", async () => {
  const jm = jar();
  await googleSignIn(jm, "manager-claim");
  const r = await jm.go("POST", "/api/auth/google/complete", { name: "Manager Person", phone: "9876500061", kind: "manager", flat: "C-802" });
  assert.equal(r.status, 201);
  const committee = await login(...USERS.committee);
  const mine = (await committee.req("GET", "/api/approvals")).data.pending.find(p => p.name === "Manager Person");
  assert.equal(mine.claim.kind, "manager");
  const ok = await committee.req("POST", `/api/approvals/${mine.id}/approve`, { role: "manager" });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.role, "manager");
  assert.equal(ok.data.user.flat, "C-802");
  const after = await jm.go("GET", "/api/auth/me");
  assert.equal(after.data.user.role, "manager");
  assert.ok(after.data.permissions.includes("dues.read.own"));
  assert.ok(after.data.permissions.includes("visitors.create"));
  assert.equal((await jm.go("GET", "/api/family-requests")).status, 403, "managers do not decide family members");
});

test("add property: flat must be in the registry (else committee contacts); block and floor shown; committee approves; account switches between flats", async () => {
  const jp = jar();
  await googleSignIn(jp, "property-user");
  assert.equal((await jp.go("POST", "/api/auth/google/complete", { name: "Property User", phone: "9876500071" })).status, 201);
  const choices = await jp.go("GET", "/api/property/choices");
  assert.equal(choices.status, 200);
  assert.ok(choices.data.flats.includes("D-1101"), "dropdown lists flats the society added");
  assert.ok(choices.data.societies.length >= 1 && choices.data.societies.every(n => n.trim()), "every society has a name");
  const found = await jp.go("GET", "/api/property/lookup?flat=d-1101");
  assert.equal(found.data.found, true);
  assert.equal(found.data.flat, "D-1101");
  assert.equal(typeof found.data.category, "string", "lookup returns the social category");
  const missing = await jp.go("GET", "/api/property/lookup?flat=ZZ-404");
  assert.equal(missing.data.found, false);
  assert.ok(Array.isArray(missing.data.committee) && missing.data.committee.length > 0, "committee contacts shown");
  assert.equal((await jp.go("POST", "/api/property/requests", { kind: "owner", flat: "ZZ-404", occupancy: "self" })).status, 400);
  assert.equal((await jp.go("POST", "/api/property/requests", { kind: "owner", flat: "A-103", occupancy: "self" })).status, 409, "A-103 has an owner");
  const sent = await jp.go("POST", "/api/property/requests", { kind: "owner", flat: "C-802", occupancy: "vacant" });
  assert.equal(sent.status, 201);
  assert.equal((await jp.go("POST", "/api/property/requests", { kind: "owner", flat: "C-802", occupancy: "vacant" })).status, 409, "no duplicate request");

  const committee = await login(...USERS.committee);
  const list = await committee.req("GET", "/api/property/requests");
  const mine = list.data.find(r => r.flat === "C-802" && r.name === "Property User");
  assert.ok(mine, "committee sees the request");
  assert.equal((await committee.req("POST", `/api/property/requests/${sent.data.id}/approve`, {})).status, 200);

  const me = await jp.go("GET", "/api/auth/me");
  assert.equal(me.data.user.flat, "C-802", "first approved flat becomes the main flat");
  assert.equal(me.data.user.role, "owner");
  assert.equal(me.data.user.ownerStatus, "approved", "committee approval opens the owner's records");
  assert.deepEqual(me.data.user.properties, ["C-802"]);

  const tenantReq = await jp.go("POST", "/api/property/requests", { kind: "tenant", flat: "B-402" });
  assert.equal(tenantReq.status, 201);
  assert.equal((await committee.req("POST", `/api/property/requests/${tenantReq.data.id}/approve`, {})).status, 200);
  const after = await jp.go("GET", "/api/auth/me");
  assert.deepEqual(after.data.user.properties, ["C-802", "B-402"]);
  assert.equal(after.data.user.flat, "C-802", "adding a flat does not change the active one");
  assert.equal((await jp.go("POST", "/api/property/switch", { flat: "B-402" })).status, 200);
  assert.equal((await jp.go("GET", "/api/auth/me")).data.user.flat, "B-402", "switched flat applies at once");
  assert.equal((await jp.go("POST", "/api/property/switch", { flat: "A-101" })).status, 403, "only flats on the account");
  assert.equal((await committee.req("GET", "/api/property/choices")).status, 403, "the committee does not add properties");
});

test("view as: the super admin picks a flat from the registry; an unknown flat is ignored; the flat list is for the super admin only", async () => {
  const j = jar();
  await googleSignIn(j, "super-admin");
  const cookie = Object.entries(j.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  const list = await fetch(base + "/api/view-as/flats", { headers: { Cookie: cookie, "X-View-Role": "owner", "X-View-Flat": "A-103" } });
  const flats = await list.json();
  assert.equal(list.status, 200, "still the full list while viewing as an owner");
  assert.ok(flats.flats.some(f => f.flat === "D-1101"), "every registry flat is listed");
  const known = await fetch(base + "/api/auth/me", { headers: { Cookie: cookie, "X-View-Role": "owner", "X-View-Flat": "D-1101" } });
  assert.equal((await known.json()).user.flat, "D-1101");
  const encoded = await fetch(base + "/api/auth/me", { headers: { Cookie: cookie, "X-View-Role": "owner", "X-View-Flat": encodeURIComponent("D-1101") } });
  assert.equal((await encoded.json()).user.flat, "D-1101", "encoded flat is read");
  const unknown = await fetch(base + "/api/auth/me", { headers: { Cookie: cookie, "X-View-Role": "owner", "X-View-Flat": "ZZ-404" } });
  assert.equal((await unknown.json()).user.flat, "-", "a flat that is not in the registry is ignored");
  const committee = await login(...USERS.committee);
  assert.equal((await committee.req("GET", "/api/view-as/flats")).status, 403);
});

test("add property: the society dropdown lists every society the super admin has added", async () => {
  const admin = jar();
  await googleSignIn(admin, "super-admin");
  const made = await admin.go("POST", "/api/societies", { name: "Sector 9 Park", area: "Narela", towers: 1, flats: 10, chairpersons: [] });
  assert.equal(made.status, 201);
  const member = jar();
  await googleSignIn(member, "property-user");
  const choices = await member.go("GET", "/api/property/choices");
  assert.ok(choices.data.societies.includes("Sector 9 Park"), "new society is in the dropdown");
  assert.ok(choices.data.societies.length >= 2, "all societies, not only the first");
});

test("maintenance by category: committee sets rates; flat shows its category and amount; monthly dues follow the category", async () => {
  const committee = await login(...USERS.committee);
  const owner = await login(...USERS.owner);
  const bad = await committee.req("PUT", "/api/maintenance-rates", { rates: { EWS: -5 } });
  assert.equal(bad.status, 400);
  assert.equal((await owner.req("PUT", "/api/maintenance-rates", { rates: { MIG: 1500 } })).status, 403, "owners cannot set rates");
  const set = await committee.req("PUT", "/api/maintenance-rates", { rates: { EWS: 300, MIG: 1500, HIG: "" } });
  assert.equal(set.status, 200);
  assert.equal(set.data.rates.MIG, 1500);
  assert.equal(set.data.rates.HIG, null, "empty means no rate");
  // A block in the MIG category, with one flat placed in it.
  const blk = await committee.req("POST", "/api/blocks", { name: "Tower MIG Test", category: "MIG" });
  assert.equal(blk.status, 201);
  const fl = await committee.req("POST", "/api/flats", { flat: "T-901" });
  assert.equal(fl.status, 201);
  assert.equal((await committee.req("PATCH", `/api/flats/${fl.data.id}/location`, { blockId: blk.data.id })).status, 200);
  const look = await owner.req("GET", "/api/property/lookup?flat=T-901");
  assert.equal(look.data.found, true);
  assert.equal(look.data.category, "MIG");
  assert.equal(look.data.maintenance, 1500, "the flat shows the amount for its category");
  const first = await committee.req("POST", "/api/dues/monthly", {});
  assert.equal(first.status, 200);
  assert.ok(first.data.created >= 1, "monthly dues are created");
  const dues = await committee.req("GET", "/api/dues");
  const mine = dues.data.filter(d => d.flat === "T-901" && d.source === "category");
  assert.equal(mine.length, 1, "one due for the flat this month");
  assert.equal(mine[0].amount, 1500);
  assert.equal(mine[0].status, "Pending");
  const again = await committee.req("POST", "/api/dues/monthly", {});
  assert.equal(again.data.created, 0, "running again creates nothing new");
});

test("add property dates: shown from the registry; a change is only a request until the committee approves; reminders once in 24 hours", async () => {
  const committee = await login(...USERS.committee);
  const jp = jar();
  await googleSignIn(jp, "property-user");
  const flats = await committee.req("GET", "/api/flats");
  const c802 = flats.data.find(f => f.flat === "C-802");
  assert.ok(c802, "C-802 is in the registry");
  assert.equal((await committee.req("PATCH", `/api/flats/${c802.id}/dates`, { allotmentDate: "2020-01-10", possessionDate: "2021-03-01" })).status, 200);
  const look = await jp.go("GET", "/api/property/lookup?flat=C-802");
  assert.equal(look.data.allotmentDate, "2020-01-10", "allotment date is shown");
  assert.equal(look.data.possessionDate, "2021-03-01", "possession date is shown");

  assert.equal((await jp.go("POST", "/api/property/date-requests", { flat: "C-802", allotmentDate: "2021-05-01", possessionDate: "2021-01-01" })).status, 400, "possession cannot be before allotment");
  assert.equal((await jp.go("POST", "/api/property/date-requests", { flat: "D-1101", allotmentDate: "2020-01-01", possessionDate: "2021-01-01" })).status, 403, "only flats on the account");
  const sent = await jp.go("POST", "/api/property/date-requests", { flat: "C-802", allotmentDate: "2020-02-01", possessionDate: "2021-02-01" });
  assert.equal(sent.status, 201);
  assert.equal((await jp.go("POST", "/api/property/date-requests", { flat: "C-802", allotmentDate: "2020-03-01", possessionDate: "2021-03-01" })).status, 409, "one pending change per flat");
  assert.equal((await jp.go("GET", "/api/property/lookup?flat=C-802")).data.allotmentDate, "2020-01-10", "not changed until approved");

  const mine = await jp.go("GET", "/api/property/my-requests");
  assert.ok(mine.data.dateRequests.some(r => r.id === sent.data.id), "the member sees the pending change");
  assert.equal((await jp.go("POST", `/api/property/date-requests/${sent.data.id}/remind`, {})).status, 200, "first reminder is accepted");
  const again = await jp.go("POST", `/api/property/date-requests/${sent.data.id}/remind`, {});
  assert.equal(again.status, 429, "a second reminder within 24 hours is refused");
  assert.ok(again.data.nextAt, "the member is told when to remind again");

  const queue = await committee.req("GET", "/api/property/date-requests");
  const item = queue.data.find(r => r.id === sent.data.id);
  assert.ok(item, "committee sees the request");
  assert.equal(item.current.allotmentDate, "2020-01-10");
  assert.equal(item.requested.allotmentDate, "2020-02-01");
  assert.ok(item.remindedAt, "committee sees the reminder");

  assert.equal((await committee.req("POST", `/api/property/date-requests/${sent.data.id}/approve`, {})).status, 200);
  assert.equal((await jp.go("GET", "/api/property/lookup?flat=C-802")).data.allotmentDate, "2020-02-01", "approved dates apply");
  assert.equal((await committee.req("POST", `/api/property/date-requests/${sent.data.id}/reject`, {})).status, 409, "a decided request cannot be decided again");

  const pr = await jp.go("POST", "/api/property/requests", { kind: "tenant", flat: "A-101" });
  assert.equal(pr.status, 201);
  assert.equal((await jp.go("POST", `/api/property/requests/${pr.data.id}/remind`, {})).status, 200);
  assert.equal((await jp.go("POST", `/api/property/requests/${pr.data.id}/remind`, {})).status, 429);
});

test("payment: the committee sets the society UPI ID; owners get the payee details; others do not", async () => {
  const committee = await login(...USERS.committee);
  const owner = await login(...USERS.owner);
  const tenant = await login(...USERS.tenant);
  assert.equal((await committee.req("PUT", "/api/maintenance-rates", { rates: { MIG: 1500 }, upiId: "not an upi" })).status, 400, "invalid UPI ID is refused");
  assert.equal((await committee.req("PUT", "/api/maintenance-rates", { rates: { MIG: 1500 }, upiId: "sector9.park@sbi" })).status, 200);
  assert.equal((await committee.req("GET", "/api/maintenance-rates")).data.upiId, "sector9.park@sbi");
  assert.equal((await committee.req("PUT", "/api/maintenance-rates", { rates: { MIG: 1500 } })).status, 200);
  const info = await owner.req("GET", "/api/payment-info");
  assert.equal(info.status, 200);
  assert.equal(info.data.upiId, "sector9.park@sbi", "a rates save without a UPI ID keeps the existing one");
  assert.ok(info.data.payee, "payee name is given");
  assert.equal((await tenant.req("GET", "/api/payment-info")).status, 403, "tenants get no payment details");
  assert.equal((await committee.req("PUT", "/api/maintenance-rates", { rates: { MIG: 1500 }, upiId: "" })).status, 200);
  assert.equal((await owner.req("GET", "/api/payment-info")).data.upiId, "", "an empty UPI ID removes it");
});

test("owner home: a member with two flats sees the dues of both in the summary, with the balance after part payment; another owner does not", async () => {
  const committee = await login(...USERS.committee);
  const owner = await login(...USERS.owner);
  const jm = jar();
  await googleSignIn(jm, "property-user");
  const flats = (await committee.req("GET", "/api/flats")).data;
  // Add two flats that have no owner yet (the request is refused for a flat that already has one).
  const added = [];
  for (const f of [...flats].reverse()) {
    if (added.length === 2) break;
    const sent = await jm.go("POST", "/api/property/requests", { kind: "owner", flat: f.flat, occupancy: "self" });
    if (sent.status !== 201) continue;
    assert.equal((await committee.req("POST", `/api/property/requests/${sent.data.id}/approve`, {})).status, 200);
    added.push(f);
  }
  assert.equal(added.length, 2, "two flats could be added");
  const [f1, f2] = added;
  const d1 = (await committee.req("POST", "/api/dues", { flat: f1.flat, resident: "Multi", amount: 700, month: "Sum 2026", dueDate: "2026-12-10" })).data;
  const d2 = (await committee.req("POST", "/api/dues", { flat: f2.flat, resident: "Multi", amount: 900, month: "Sum 2026", dueDate: "2026-12-10" })).data;
  assert.equal((await committee.req("POST", `/api/dues/${d2.id}/payments`, { amount: 300, mode: "cash" })).status, 201);

  const sum = await jm.go("GET", "/api/my-dues-summary");
  assert.equal(sum.status, 200);
  assert.equal(sum.data.multi, true, "two flats: society, flat and category shown");
  const ids = sum.data.flats.flatMap(f => f.dues.map(d => d.id));
  assert.ok(ids.includes(d1.id) && ids.includes(d2.id), "both flats' dues are listed");
  const row2 = sum.data.flats.flatMap(f => f.dues).find(d => d.id === d2.id);
  assert.equal(row2.paid, 300);
  assert.equal(row2.balance, 600, "balance after part payment");
  assert.equal(sum.data.flats.find(f => f.dues.some(d => d.id === d1.id)).dues.find(d => d.id === d1.id).balance, 700);
  const allBalances = sum.data.flats.flatMap(f => f.dues).reduce((t, d) => t + d.balance, 0);
  assert.equal(sum.data.total, allBalances, "total is the sum of the balances listed");
  assert.ok(sum.data.flats.every(f => f.flat && f.society !== undefined && f.category !== undefined), "each flat has its name and category");

  const list = await jm.go("GET", "/api/dues");
  assert.ok(list.data.some(d => d.id === d1.id) && list.data.some(d => d.id === d2.id), "Dues screen shows both flats");

  assert.equal((await committee.req("POST", `/api/dues/${d1.id}/payments`, { amount: 700, mode: "upi", reference: "UPI-FULL" })).status, 201);
  const report = await jm.go("GET", "/api/my-dues-report");
  assert.equal(report.status, 200);
  const r1 = report.data.rows.find(r => r.id === d1.id), r2 = report.data.rows.find(r => r.id === d2.id);
  assert.ok(r1 && r2, "report lists both dues");
  assert.equal(r2.paid, 300);
  assert.equal(r2.balance, 600);
  assert.equal(r2.amount, 900);
  assert.equal(r1.status, "Paid", "a fully paid due is in the report");
  assert.match(r1.receiptNo, /^RS-2026-\d+$/);

  const ownerSum = await owner.req("GET", "/api/my-dues-summary");
  assert.equal(ownerSum.status, 200);
  assert.ok(!ownerSum.data.flats.some(f => f.dues.some(d => d.id === d1.id || d.id === d2.id)), "another owner does not see these dues");
});

test("statement: PAN and TAN are checked; the statement carries the society's tax numbers and a signed code; altered codes are not genuine", async () => {
  const owner = await login(...USERS.owner);
  const j = jar();
  await googleSignIn(j, "super-admin");
  const soc = (await j.go("GET", "/api/societies")).data[0];
  const form = (extra) => ({ name: soc.name, area: soc.area || "Area", city: soc.city || "Delhi", towers: soc.towers || 0, flats: soc.flats || 0, chairpersons: [], ...extra });
  const bad = await j.go("PATCH", `/api/societies/${soc.id}`, form({ panNo: "123" }));
  assert.equal(bad.status, 400, "a bad PAN is refused");
  assert.match(bad.data.error, /PAN/);
  const badTan = await j.go("PATCH", `/api/societies/${soc.id}`, form({ tanNo: "DELA1234B" }));
  assert.equal(badTan.status, 400, "a bad TAN is refused");
  assert.match(badTan.data.error, /TAN/);
  const ok = await j.go("PATCH", `/api/societies/${soc.id}`, form({ panNo: "AAAPL1234C", tanNo: "DELA12345B" }));
  assert.equal(ok.status, 200, "valid PAN and TAN are saved: " + JSON.stringify(ok.data));

  const rep = await owner.req("GET", "/api/my-dues-report");
  assert.equal(rep.status, 200);
  assert.equal(rep.data.soc.panNo, "AAAPL1234C");
  assert.equal(rep.data.soc.tanNo, "DELA12345B");
  assert.match(rep.data.statement.no, /^RWA\/FY\d{4}-\d{2}\/\d{4}$/, "statement number in the financial-year series");
  assert.match(rep.data.statement.fingerprint, /^[0-9A-F]{16}$/, "fingerprint printed on the statement");
  assert.equal(rep.data.statement.validDays, 30);
  const again = await owner.req("GET", "/api/my-dues-report");
  assert.notEqual(again.data.statement.no, rep.data.statement.no, "each statement gets its own number");
  assert.ok(rep.data.verifyToken, "a signed code is issued when the signing key is configured");

  const page = async (token) => (await fetch(base + `/api/report-verify?t=${encodeURIComponent(token)}`)).text();
  const genuine = await fetch(base + `/api/report-verify?t=${encodeURIComponent(rep.data.verifyToken)}`);
  assert.equal(genuine.status, 200);
  assert.match(await genuine.text(), /Genuine statement/, "the code verifies");
  const [payload, sig] = rep.data.verifyToken.split(".");
  const altered = Buffer.from(JSON.stringify({ n: rep.data.statement.no, s: "Hind Appartment", t: 1, i: new Date().toISOString(), f: "A-1" })).toString("base64url");
  assert.match(await page(altered + "." + sig), /Not genuine/, "a changed total is refused");
  assert.match(await page(payload), /Not genuine/, "a code without a signature is refused");
  assert.equal(rep.data.statement.total, rep.data.rows.reduce((t, r) => t + r.balance, 0), "the statement total is the sum of the balances");
});

test("charges: penalty maths (simple or compound, per day or per month); the committee must give a percentage when penalty is on; GST rate range", async () => {
  // Load penaltyFor from the server source, so the test checks the code the server runs.
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "app.js"), "utf8");
  const start = src.indexOf("function penaltyFor(");
  const end = src.indexOf("\n}\n", start) + 3;
  const penaltyFor = new Function(`${src.slice(start, end)}; return penaltyFor;`)();
  const on = (pct, method, period) => ({ penaltyOn: true, penaltyPct: pct, penaltyMethod: method, penaltyPeriod: period, gst: false });
  assert.equal(penaltyFor(1000, "2026-12-15", on(18, "simple", "month"), "2026-12-15"), 0, "no penalty on the pay-by date");
  assert.equal(penaltyFor(1000, "2026-12-15", on(18, "simple", "month"), "2026-12-30"), 0, "less than a month late: no monthly penalty yet");
  assert.equal(penaltyFor(1000, "2026-12-15", on(18, "simple", "month"), "2027-02-20"), 30, "simple, per month: 1.5% a month for 2 months");
  assert.equal(penaltyFor(1000, "2026-12-15", on(18, "simple", "month"), "2027-01-01"), 15, "one change of month (15 Dec to 1 Jan) is one month");
  assert.equal(penaltyFor(1000, "2026-01-15", on(18, "simple", "month"), "2026-12-31"), 165, "11 month changes in 2026 count, whatever the number of days");
  assert.equal(penaltyFor(1000, "2026-12-15", on(18, "simple", "day"), "2027-02-20"), 33, "simple, per day: 18% a year for 67 days");
  assert.equal(penaltyFor(1000, "2026-12-15", on(12, "compound", "month"), "2027-02-20"), 20, "compound, per month: 1% a month, 2 months");
  assert.equal(penaltyFor(1000, "2026-12-15", { ...on(18, "simple", "month"), penaltyOn: false }, "2027-02-20"), 0, "penalty switched off");
  assert.equal(penaltyFor(0, "2026-12-15", on(18, "simple", "month"), "2027-02-20"), 0, "nothing unpaid, no penalty");

  const committee = await login(...USERS.committee);
  const noPct = await committee.req("PUT", "/api/maintenance-rates", { rates: { EWS: 500 }, terms: { EWS: { penaltyOn: true, penaltyPct: "" } } });
  assert.equal(noPct.status, 400, "penalty on needs a percentage");
  assert.match(noPct.data.error, /EWS/);
  const badDate = await committee.req("PUT", "/api/maintenance-rates", { rates: { EWS: 500 }, gstFrom: "01-07-2026" });
  assert.equal(badDate.status, 400, "GST registration date must be a date");
  const dated = await committee.req("PUT", "/api/maintenance-rates", { rates: { EWS: 500 }, gstFrom: "2026-07-01" });
  assert.equal(dated.status, 200, JSON.stringify(dated.data));
  assert.equal(dated.data.gstFrom, "2026-07-01", "GST applies to dues issued from the registration date");
  const badGst = await committee.req("PUT", "/api/maintenance-rates", { rates: { EWS: 500 }, gstRate: 40 });
  assert.equal(badGst.status, 400, "GST rate above 28 is refused");
  const ok = await committee.req("PUT", "/api/maintenance-rates", { rates: { EWS: 500 }, terms: { EWS: { penaltyOn: true, penaltyPct: 18, penaltyMethod: "compound", penaltyPeriod: "day", gst: true } }, gstRate: 18 });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.gstRate, 18);
  assert.deepEqual({ ...ok.data.terms.EWS }, { penaltyOn: true, penaltyPct: 18, penaltyMethod: "compound", penaltyPeriod: "day", gst: true });
  assert.equal(ok.data.terms.LIG.penaltyOn, false, "a category left alone stays disabled");
  const owner = await login(...USERS.owner);
  assert.equal((await owner.req("PUT", "/api/maintenance-rates", { rates: {} })).status, 403, "owners cannot change the rates");
});

test("platform charge: only the super admin sets it and sees the platform report; owners and the committee never see it", async () => {
  const committee = await login(...USERS.committee);
  const owner = await login(...USERS.owner);
  const j = jar();
  await googleSignIn(j, "super-admin");
  assert.equal((await committee.req("PUT", "/api/platform-charge", { percent: 5 })).status, 403, "committee cannot set the platform charge");
  assert.equal((await committee.req("GET", "/api/platform-report")).status, 403, "committee cannot open the platform report");
  assert.equal((await owner.req("GET", "/api/platform-report")).status, 403, "owners cannot open the platform report");
  const set = await j.go("PUT", "/api/platform-charge", { percent: 5 });
  assert.equal(set.status, 200, JSON.stringify(set.data));
  assert.equal(set.data.percent, 5);
  // The platform charge is on what the person pays: record a payment of 200, then the charge is 5% of it.
  const dues = await j.go("GET", "/api/dues");
  const due = dues.data.find(d => d.payable >= 200);
  assert.ok(due, "a due to pay against");
  const before = (await j.go("GET", "/api/platform-report")).data.rows.find(r => r.id === due.id).platform;
  const paid = await j.go("POST", `/api/dues/${due.id}/payments`, { amount: 200, mode: "cash", paidOn: "2026-12-20" });
  assert.ok(paid.status < 300, JSON.stringify(paid.data));
  const rep = await j.go("GET", "/api/platform-report");
  assert.equal(rep.status, 200);
  assert.equal(rep.data.platform, true);
  assert.equal(rep.data.platformPercent, 5);
  // The platform report carries the same statement details as the owner's: number, fingerprint and QR token.
  assert.match(rep.data.statement.no, /^RWA\/FY\d{4}-\d{2}\/\d{4}$/, "statement number");
  assert.equal(typeof rep.data.statement.fingerprint, "string");
  assert.ok(rep.data.statement.fingerprint.length === 16, "fingerprint");
  assert.equal(typeof rep.data.verifyToken, "string", "QR token");
  // The charge is 5% of the payment (10 on 200), with GST on it where the due has GST. The total is the charge only.
  const row = rep.data.rows.find(r => r.id === due.id);
  assert.equal(row.platform - before, 10, "5% of the 200 paid");
  assert.equal(row.platformGst > 0, row.gst > 0, "GST on the charge where the due has GST");
  const shown = rep.data.rows.reduce((t, r) => t + r.platform + r.platformGst, 0);
  assert.equal(rep.data.statement.total, shown, "the statement total is the platform charge and its GST");
  const ownerReport = await owner.req("GET", "/api/my-dues-report");
  assert.equal(ownerReport.status, 200);
  assert.equal(JSON.stringify(ownerReport.data).includes("platform"), false, "the owner's report never carries the platform charge");
  const ownerSummary = await owner.req("GET", "/api/my-dues-summary");
  assert.equal(JSON.stringify(ownerSummary.data).includes("platform"), false, "the owner's summary never carries the platform charge");
  const committeeRates = await committee.req("GET", "/api/maintenance-rates");
  assert.equal(JSON.stringify(committeeRates.data).includes("platform"), false, "the committee's rates screen never carries the platform charge");
});

test("pay-by date: a due without one is payable by the 15th of its month, and carries the same penalty", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "app.js"), "utf8");
  const grab = (name) => { const a = src.indexOf(`function ${name}(`); return src.slice(a, src.indexOf("\n}\n", a) + 3); };
  const payPrelude = src.slice(src.indexOf("const MONTH_ABBR"), src.indexOf("\nconst monthLabelOf"));
  const T = { penaltyOn: true, penaltyPct: 18, penaltyMethod: "simple", penaltyPeriod: "month", gst: false };
  const dueLedger = new Function("termsFor", "flatCategory", "flatKey", "todayIST", "gstRateOf", "currentSocietyRecord", `${payPrelude}\n${grab("payByOf")}\n${grab("dueLedger")}; return dueLedger;`)(() => T, () => "", k => k, () => "", () => 0, () => ({}));
  const db = { flats: [], payments: [] };
  const withDate = dueLedger(db, { id: "a", flat: "A1", amount: 1000, dueDate: "2026-11-15", month: "Nov 2026" }, "2026-12-26");
  const noDate = dueLedger(db, { id: "b", flat: "A1", amount: 1000, dueDate: "", month: "Nov 2026" }, "2026-12-26");
  assert.ok(withDate.penalty > 0, "penalty builds up");
  assert.equal(noDate.penalty, withDate.penalty, "same penalty as the due with a stored pay-by date");
  const noMonth = dueLedger(db, { id: "c", flat: "A1", amount: 1000, dueDate: "", month: "" }, "2026-12-26");
  assert.equal(noMonth.penalty, 0, "no pay-by date and no month: no penalty");
});

test("gst: a due stored before the GST rate was set gets GST from the registration date; earlier and paid dues do not", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "app.js"), "utf8");
  const grab = (name) => { const a = src.indexOf(`function ${name}(`); return src.slice(a, src.indexOf("\n}\n", a) + 3); };
  const payPrelude = src.slice(src.indexOf("const MONTH_ABBR"), src.indexOf("\nconst monthLabelOf"));
  const T = { penaltyOn: false, penaltyPct: 0, penaltyMethod: "simple", penaltyPeriod: "month", gst: true };
  const chargeOf = new Function("termsFor", "flatCategory", "flatKey", "todayIST", "gstRateOf", "currentSocietyRecord", `${payPrelude}\n${grab("chargeOf")}; return chargeOf;`)(() => T, () => "LIG", k => k, () => "", () => 18, () => ({ gstFrom: "2026-12-01" }));
  const db = { flats: [{ flat: "A1" }], payments: [] };
  const dec = chargeOf(db, { id: "1", flat: "A1", amount: 500, month: "Dec 2026" });
  assert.equal(dec.gst, 90, "issued on the registration date or later: 18% GST");
  assert.equal(dec.amount, 590);
  const nov = chargeOf(db, { id: "2", flat: "A1", amount: 500, month: "Nov 2026" });
  assert.equal(nov.gst, 0, "issued before the registration date: no GST");
  const paid = chargeOf(db, { id: "3", flat: "A1", amount: 500, month: "Dec 2026", status: "Paid" });
  assert.equal(paid.amount, 500, "a due already paid keeps its amount");
  const split = chargeOf(db, { id: "4", flat: "A1", amount: 500, base: 500, gst: 0, month: "Dec 2026" });
  assert.equal(split.amount, 500, "a due with a stored split is not changed");
});

test("payments: each payment clears the penalty owed first, then the principal; partial payments carry the penalty on the rest", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "app.js"), "utf8");
  const grab = (name) => { const a = src.indexOf(`function ${name}(`); return src.slice(a, src.indexOf("\n}\n", a) + 3); };
  const payPrelude = src.slice(src.indexOf("const MONTH_ABBR"), src.indexOf("\nconst monthLabelOf"));
  const T = { penaltyOn: true, penaltyPct: 18, penaltyMethod: "simple", penaltyPeriod: "month", gst: false };
  const dueLedger = new Function("termsFor", "flatCategory", "flatKey", "todayIST", "gstRateOf", "currentSocietyRecord", `${payPrelude}\n${grab("payByOf")}\n${grab("dueLedger")}; return dueLedger;`)(() => T, () => "", k => k, () => "", () => 0, () => ({}));
  const due = { id: "d1", flat: "A1", amount: 1000, dueDate: "2026-12-15" };
  const none = dueLedger({ flats: [], payments: [] }, due, "2027-02-20");
  assert.equal(none.penalty, 30, "no payments: same penalty as before");
  assert.equal(none.payable, 1030);

  // 100 paid on 10 Jan: the 15 penalty of 1 Jan is cleared first, the other 85 reduces the principal.
  const withPay = dueLedger({ flats: [], payments: [{ id: "p1", dueId: "d1", amount: 100, paidOn: "2027-01-10", createdAt: "2027-01-10T10:00:00Z" }] }, due, "2027-02-20");
  assert.equal(Math.round(withPay.penaltyPaid), 15, "penalty is paid first");
  assert.equal(Math.round(withPay.principalPaid), 85, "the rest goes to principal");
  assert.equal(withPay.balance, 915, "principal left after the payment");
  assert.equal(withPay.penalty, 14, "1 Feb penalty on 915 is 13.725, shown as 14");
  assert.equal(withPay.payable, 929);
  assert.equal(withPay.paid, 100);

  // 20 paid on 10 Jan: only 15 of penalty can be cleared, 5 goes to principal.
  const small = dueLedger({ flats: [], payments: [{ id: "p2", dueId: "d1", amount: 20, paidOn: "2027-01-10", createdAt: "x" }] }, due, "2027-01-20");
  assert.equal(small.penalty, 0, "the penalty of 15 is cleared");
  assert.equal(small.balance, 995, "5 more goes to principal");
});
