// RWA Sewa — API server
// RWA management + resident services in one platform.
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const { loadDB, saveDB, uid } = require("./db");

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
app.use(express.json());

// ---------- helpers ----------
const wrap = (fn) => (req, res) => {
  try { fn(req, res); }
  catch (e) { console.error(e); res.status(500).json({ error: e.message }); }
};
const body = (req, allowed) =>
  Object.fromEntries(allowed.filter(k => req.body && req.body[k] !== undefined).map(k => [k, req.body[k]]));

// ---------- health & stats ----------
app.get("/api/health", (req, res) => res.json({ ok: true, name: "RWA Sewa", version: "0.1.0", time: new Date().toISOString() }));

app.get("/api/stats", wrap((req, res) => {
  const db = loadDB();
  res.json({
    society: db.society,
    openComplaints: db.complaints.filter(c => c.status !== "Resolved").length,
    totalComplaints: db.complaints.length,
    notices: db.notices.length,
    providers: db.services.length,
    availableProviders: db.services.filter(s => s.available).length,
    bookings: db.bookings.length,
    expectedVisitors: db.visitors.filter(v => v.status === "Expected").length,
  });
}));

// ---------- complaints ----------
app.get("/api/complaints", wrap((req, res) => res.json(loadDB().complaints)));
app.post("/api/complaints", wrap((req, res) => {
  if (!req.body?.title) return res.status(400).json({ error: "title is required" });
  const db = loadDB();
  const item = {
    id: uid("c"), status: "Open", createdAt: new Date().toISOString(),
    ...body(req, ["title", "category", "priority", "flat", "raisedBy", "notes"]),
  };
  item.category ||= "General"; item.priority ||= "Medium";
  db.complaints.unshift(item); saveDB(db); res.status(201).json(item);
}));
app.patch("/api/complaints/:id", wrap((req, res) => {
  const db = loadDB();
  const item = db.complaints.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["title", "category", "priority", "status", "notes", "flat"]));
  saveDB(db); res.json(item);
}));
app.delete("/api/complaints/:id", wrap((req, res) => {
  const db = loadDB();
  db.complaints = db.complaints.filter(x => x.id !== req.params.id);
  saveDB(db); res.json({ ok: true });
}));

// ---------- notices ----------
app.get("/api/notices", wrap((req, res) => res.json(loadDB().notices)));
app.post("/api/notices", wrap((req, res) => {
  if (!req.body?.title) return res.status(400).json({ error: "title is required" });
  const db = loadDB();
  const item = { id: uid("n"), createdAt: new Date().toISOString(), author: "RWA Office", tag: "Notice",
    ...body(req, ["title", "body", "tag", "author"]) };
  db.notices.unshift(item); saveDB(db); res.status(201).json(item);
}));
app.delete("/api/notices/:id", wrap((req, res) => {
  const db = loadDB();
  db.notices = db.notices.filter(x => x.id !== req.params.id);
  saveDB(db); res.json({ ok: true });
}));

// ---------- services (providers) ----------
app.get("/api/services", wrap((req, res) => res.json(loadDB().services)));
app.post("/api/services", wrap((req, res) => {
  if (!req.body?.name || !req.body?.trade) return res.status(400).json({ error: "name and trade are required" });
  const db = loadDB();
  const item = { id: uid("s"), icon: "🛠️", rating: 5.0, jobs: 0, price: "—", area: "Delhi", available: true,
    ...body(req, ["name", "trade", "icon", "rating", "jobs", "price", "area", "available", "phone"]) };
  db.services.unshift(item); saveDB(db); res.status(201).json(item);
}));

// ---------- bookings ----------
app.get("/api/bookings", wrap((req, res) => res.json(loadDB().bookings)));
app.post("/api/bookings", wrap((req, res) => {
  const db = loadDB();
  const svc = db.services.find(s => s.id === req.body?.serviceId);
  if (!svc) return res.status(400).json({ error: "valid serviceId is required" });
  const item = {
    id: uid("b"), serviceId: svc.id, serviceName: `${svc.name} — ${svc.trade}`,
    status: "Requested", createdAt: new Date().toISOString(),
    bookedBy: req.body.bookedBy || "Resident", slot: req.body.slot || "Today",
  };
  db.bookings.unshift(item); saveDB(db); res.status(201).json(item);
}));
app.patch("/api/bookings/:id", wrap((req, res) => {
  const db = loadDB();
  const item = db.bookings.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["status", "slot"]));
  saveDB(db); res.json(item);
}));

// ---------- visitors / gate ----------
app.get("/api/visitors", wrap((req, res) => res.json(loadDB().visitors)));
app.post("/api/visitors", wrap((req, res) => {
  if (!req.body?.name) return res.status(400).json({ error: "name is required" });
  const db = loadDB();
  const item = { id: uid("v"), status: "Expected", inAt: null,
    ...body(req, ["name", "purpose", "hostFlat", "status"]) };
  db.visitors.unshift(item); saveDB(db); res.status(201).json(item);
}));
app.patch("/api/visitors/:id", wrap((req, res) => {
  const db = loadDB();
  const item = db.visitors.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: "not found" });
  Object.assign(item, body(req, ["status"]));
  if (item.status === "Inside") item.inAt = new Date().toISOString();
  saveDB(db); res.json(item);
}));

// ---------- serve built client in production ----------
const clientDist = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (req, res) => res.sendFile(path.join(clientDist, "index.html")));
} else {
  app.get("/", (req, res) =>
    res.type("html").send(`<h1>RWA Sewa API running</h1><p>Client not built yet. Run <code>npm run build</code> or start the dev client.</p>`));
}

app.listen(PORT, "0.0.0.0", () => console.log(`RWA Sewa server listening on http://0.0.0.0:${PORT}`));
