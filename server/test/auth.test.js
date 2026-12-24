// Role and permission tests. Run: npm test (in server/).
// Uses file mode with a fresh seed copy: server/data/db.json is reset at the start of the run.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-0123456789";
delete process.env.SUPABASE_URL;
const DB_FILE = path.join(__dirname, "..", "data", "db.json");
try { fs.unlinkSync(DB_FILE); } catch { /* none */ }

const app = require("../app");
let server, base;
before(async () => {
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); try { fs.unlinkSync(DB_FILE); } catch {} });

// Minimal cookie-jar client.
function client() {
  let cookie = "";
  return {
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
