// RWA Sewa — API server
// RWA management + resident services in one platform.
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const { loadDB, saveDB, uid, dbStatus } = require("./db");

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

// ---------- health & stats ----------
app.get("/api/health", (req, res) => res.json({ ok: true, name: "RWA Sewa", version: "0.1.0", time: new Date().toISOString(), db: dbStatus() }));

app.get("/api/stats", wrap(async (req, res) => {
  const db = await loadDB();
  res.json({
    society: db.society,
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
    pendingDuesAmount: (db.dues || []).filter(d => d.status !== "Paid").reduce((s, d) => s + Number(d.amount || 0), 0),
    prepaidMeters: (db.meters || []).filter(m => m.type === "Prepaid").length,
    lowBalanceMeters: (db.meters || []).filter(m => m.type === "Prepaid" && Number(m.balance) < 300).length,
    dutyCheckins: (db.dutyCheckins || []).length,
  });
}));

// ---------- complaints ----------
app.get("/api/complaints", wrap(async (req, res) => res.json((await loadDB()).complaints)));
app.post("/api/complaints", wrap(async (req, res) => {
  if (!req.body?.title) return res.status(400).json({ error: "title is required" });
  const db = await loadDB();
  const item = {
    id: uid("c"), status: "Open", createdAt: new Date().toISOString(),
    ...body(req, ["title", "category", "priority", "flat", "raisedBy", "notes", "photo", "gps"]),
  };
  item.category ||= "General"; item.priority ||= "Medium";
  db.complaints.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/complaints/:id", wrap(async (req, res) => {
  const db = await loadDB();
  const item = db.complaints.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["title", "category", "priority", "status", "notes", "flat"]));
  await saveDB(db); res.json(item);
}));
app.delete("/api/complaints/:id", wrap(async (req, res) => {
  const db = await loadDB();
  db.complaints = db.complaints.filter(x => x.id !== req.params.id);
  await saveDB(db); res.json({ ok: true });
}));

// ---------- notices ----------
app.get("/api/notices", wrap(async (req, res) => res.json((await loadDB()).notices)));
app.post("/api/notices", wrap(async (req, res) => {
  if (!req.body?.title) return res.status(400).json({ error: "title is required" });
  const db = await loadDB();
  const item = { id: uid("n"), createdAt: new Date().toISOString(), author: "RWA Office", tag: "Notice",
    ...body(req, ["title", "body", "tag", "author"]) };
  db.notices.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.delete("/api/notices/:id", wrap(async (req, res) => {
  const db = await loadDB();
  db.notices = db.notices.filter(x => x.id !== req.params.id);
  await saveDB(db); res.json({ ok: true });
}));

// ---------- services (providers) ----------
app.get("/api/services", wrap(async (req, res) => res.json(maskPhonesDeep((await loadDB()).services))));
app.post("/api/services", wrap(async (req, res) => {
  if (!req.body?.name || !req.body?.trade) return res.status(400).json({ error: "name and trade are required" });
  const db = await loadDB();
  const item = { id: uid("s"), icon: "🛠️", rating: 5.0, jobs: 0, price: "—", area: "Delhi", available: true,
    ...body(req, ["name", "trade", "icon", "rating", "jobs", "price", "area", "available", "phone"]) };
  db.services.unshift(item); await saveDB(db); res.status(201).json(item);
}));

// ---------- bookings ----------
app.get("/api/bookings", wrap(async (req, res) => res.json((await loadDB()).bookings)));
app.post("/api/bookings", wrap(async (req, res) => {
  const db = await loadDB();
  const svc = db.services.find(s => s.id === req.body?.serviceId);
  if (!svc) return res.status(400).json({ error: "valid serviceId is required" });
  const item = {
    id: uid("b"), serviceId: svc.id, serviceName: `${svc.name} — ${svc.trade}`,
    status: "Requested", createdAt: new Date().toISOString(),
    bookedBy: req.body.bookedBy || "Resident", slot: req.body.slot || "Today",
  };
  db.bookings.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/bookings/:id", wrap(async (req, res) => {
  const db = await loadDB();
  const item = db.bookings.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["status", "slot"]));
  await saveDB(db); res.json(item);
}));

// ---------- visitors / gate ----------
app.get("/api/visitors", wrap(async (req, res) => res.json((await loadDB()).visitors)));
app.post("/api/visitors", wrap(async (req, res) => {
  if (!req.body?.name) return res.status(400).json({ error: "name is required" });
  const db = await loadDB();
  const item = { id: uid("v"), status: "Expected", inAt: null,
    ...body(req, ["name", "purpose", "hostFlat", "status"]) };
  db.visitors.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/visitors/:id", wrap(async (req, res) => {
  const db = await loadDB();
  const item = db.visitors.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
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
app.get("/api/flats", wrap(async (req, res) => res.json(maskPhonesDeep((await loadDB()).flats || []))));
app.post("/api/flats", wrap(async (req, res) => {
  if (!req.body?.flat) return res.status(400).json({ error: "flat is required" });
  const db = await loadDB(); db.flats ||= [];
  const item = { id: uid("f"), config: "2 BHK", occupantType: "Owner", tenant: "-", status: "Owner Occupied", parking: "—",
    ...body(req, ["flat", "config", "owner", "occupantType", "tenant", "status", "parking"]) };
  db.flats.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/flats/:id", wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.flats || []).find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["owner", "occupantType", "tenant", "status", "parking", "config"]));
  await saveDB(db); res.json(item);
}));

// ---------- RWA dues (record / payment / receipt / reminders) ----------
app.get("/api/dues", wrap(async (req, res) => res.json((await loadDB()).dues || [])));
app.post("/api/dues", wrap(async (req, res) => {
  if (!req.body?.flat || !req.body?.amount) return res.status(400).json({ error: "flat and amount are required" });
  const db = await loadDB(); db.dues ||= [];
  const item = { id: uid("d"), month: "Dec 2026", status: "Pending", resident: "", dueDate: "", receiptNo: null, paidAt: null,
    ...body(req, ["flat", "resident", "amount", "month", "dueDate"]) };
  db.dues.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/dues/:id", wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.dues || []).find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["status", "amount", "month", "dueDate", "resident"]));
  if (item.status === "Paid" && !item.receiptNo) {
    item.receiptNo = "RS-2026-" + String(1044 + db.dues.filter(d => d.receiptNo).length);
    item.paidAt = new Date().toISOString();
  }
  await saveDB(db); res.json(item);
}));

// ---------- suggestion box ----------
app.get("/api/suggestions", wrap(async (req, res) => res.json((await loadDB()).suggestions || [])));
app.post("/api/suggestions", wrap(async (req, res) => {
  if (!req.body?.title) return res.status(400).json({ error: "title is required" });
  const db = await loadDB(); db.suggestions ||= [];
  const anonymous = !!req.body.anonymous;
  const item = { id: uid("sg"), status: "Open", createdAt: new Date().toISOString(), anonymous,
    title: req.body.title, by: anonymous ? "Anonymous resident" : (req.body.by || "Resident") };
  db.suggestions.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/suggestions/:id", wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.suggestions || []).find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["status"]));
  await saveDB(db); res.json(item);
}));

// ---------- duty roster + GPS/camera check-in (founder decision: BOTH) ----------
// Guards/gig workers check in with a GPS stamp + photo. Complaints can carry a geo-tagged photo.
app.get("/api/duty", wrap(async (req, res) => {
  const db = await loadDB();
  res.json({ roster: db.roster || [], checkins: db.dutyCheckins || [] });
}));
app.post("/api/duty/roster", wrap(async (req, res) => {
  if (!req.body?.name) return res.status(400).json({ error: "name is required" });
  const db = await loadDB(); db.roster ||= [];
  const item = { id: uid("r"), role: "Security Guard", shift: "Day", ...body(req, ["name", "role", "shift"]) };
  db.roster.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.post("/api/duty/checkins", wrap(async (req, res) => {
  if (!req.body?.staff) return res.status(400).json({ error: "staff is required" });
  const db = await loadDB(); db.dutyCheckins ||= [];
  const item = {
    id: uid("dc"), at: new Date().toISOString(), action: "Check-in", role: "", photo: null,
    gps: req.body.gps || { lat: 28.5921, lng: 77.046, label: "Main Gate, Dwarka (demo tag)" },
    ...body(req, ["staff", "role", "action", "photo"]),
  };
  db.dutyCheckins.unshift(item); await saveDB(db); res.status(201).json(item);
}));

// ---------- prepaid electricity meters (Delhi pilot — founder decision) ----------
// Pay-before-use: recharge adds balance, usage deducts. Low balance (<₹300) flags a reminder.
app.get("/api/meters", wrap(async (req, res) => res.json((await loadDB()).meters || [])));
app.post("/api/meters", wrap(async (req, res) => {
  if (!req.body?.flat) return res.status(400).json({ error: "flat is required" });
  const db = await loadDB(); db.meters ||= [];
  const item = { id: uid("m"), type: "Prepaid", balance: 0, holder: "Resident", meterNo: "DL-prepaid-" + Math.floor(1000 + Math.random() * 9000), transactions: [],
    ...body(req, ["flat", "holder", "type", "meterNo"]) };
  if (Number(req.body.balance) > 0) { item.balance = Number(req.body.balance); item.transactions.push({ type: "Recharge", amount: item.balance, at: new Date().toISOString() }); }
  db.meters.unshift(item); await saveDB(db); res.status(201).json(item);
}));
app.patch("/api/meters/:id", wrap(async (req, res) => {
  const db = await loadDB();
  const item = (db.meters || []).find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  const amount = Math.abs(Number(req.body?.amount || 0));
  if (!amount) return res.status(400).json({ error: "amount is required" });
  if (req.body.action === "deduct") {
    item.balance = Math.max(0, Number(item.balance) - amount);
    item.transactions.unshift({ type: "Usage", amount: -amount, at: new Date().toISOString() });
  } else {
    item.balance = Number(item.balance) + amount;
    item.transactions.unshift({ type: "Recharge", amount, at: new Date().toISOString() });
  }
  await saveDB(db); res.json(item);
}));

// ---------- serve built client in production ----------
const clientDist = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(clientDist)) {
  app.get(["/app", "/app/*"], (req, res, next) => {
    const shell = path.join(clientDist, "app", "index.html");
    return fs.existsSync(shell) ? res.sendFile(shell) : next();
  });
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

module.exports = app;
