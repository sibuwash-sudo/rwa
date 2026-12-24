// InstaRWA data layer — Phase 2
// Live mode: reads/writes the free Supabase project (shared across phones).
// Demo mode: localStorage (used when env vars are missing or the network fails).
// Seeding is idempotent (fixed UUIDs) so two phones first-loading at the same
// time converge on the same society instead of creating duplicates.

import { getSupabase, isSupabaseConfigured } from "./supabase";
import { SEED, loadState, saveState, resetState } from "./store";

const SOCIETY_FIXED = "00000000-0000-4000-8000-000000000000";
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

// Deterministic seed ids: 00000000-0000-4000-8000-<ns><10 digits>
const seedId = (ns, i) => `00000000-0000-4000-8000-${ns}${String(i + 1).padStart(10, "0")}`;

let societyId = null;
let known = null; // { table: Set(ids) } — what we last saw in the DB
let queue = Promise.resolve(); // serialise writes

/* ---------- store shape ↔ db rows ---------- */

const flatToDb = (f, sid) => ({
  id: f.id, society_id: sid, block: f.block, flat_no: f.no,
  owner_name: f.owner, owner_phone: f.ownerPhone,
  tenant_name: f.tenant || "", tenant_phone: f.tenantPhone || "",
  status: f.status, listing: f.listing, rent: f.rent || 0, sale_price: f.salePrice || 0,
});
const flatFromDb = (r) => ({
  id: r.id, block: r.block, no: r.flat_no, owner: r.owner_name, ownerPhone: r.owner_phone,
  tenant: r.tenant_name || "", tenantPhone: r.tenant_phone || "",
  status: r.status, listing: r.listing, rent: r.rent || 0, salePrice: r.sale_price || 0,
});

const dueToDb = (d, sid) => ({
  id: d.id, society_id: sid, flat_id: d.flatId, amount: d.amount,
  due_date: d.dueDate, paid_date: d.paidDate || null,
  status: d.status, mode: d.mode || "", receipt_no: d.receiptNo || "",
});
const dueFromDb = (r) => ({
  id: r.id, flatId: r.flat_id, amount: r.amount, dueDate: r.due_date,
  paidDate: r.paid_date || "", status: r.status, mode: r.mode || "", receiptNo: r.receipt_no || "",
});

const cmpToDb = (c, sid) => ({
  id: c.id, society_id: sid, flat_id: c.flatId, category: c.category,
  title: c.title, description: c.desc || "", status: c.status,
  assigned_to: c.assignedTo || "", rating: c.rating || 0, created_at: c.created,
});
const cmpFromDb = (r) => ({
  id: r.id, flatId: r.flat_id, category: r.category, title: r.title,
  desc: r.description || "", status: r.status, assignedTo: r.assigned_to || "",
  rating: r.rating || 0, created: (r.created_at || "").slice(0, 10),
});

const notToDb = (n, sid) => ({
  id: n.id, society_id: sid, title: n.title, body: n.body, type: n.type, created_at: n.date,
});
const notFromDb = (r) => ({
  id: r.id, title: r.title, body: r.body, type: r.type, date: (r.created_at || "").slice(0, 10),
});

const wrkToDb = (w, sid) => ({
  id: w.id, society_id: sid, name: w.name, phone: w.phone, skill: w.skill,
  rating: w.rating || 0, jobs: w.jobs || 0,
});
const wrkFromDb = (r) => ({
  id: r.id, name: r.name, phone: r.phone, skill: r.skill,
  rating: Number(r.rating) || 0, jobs: r.jobs || 0,
});

const rosToDb = (r, sid) => ({
  id: r.id, society_id: sid, worker_id: r.workerId, duty_date: r.date, shift: r.shift, duty: r.duty || "",
});
const rosFromDb = (r) => ({
  id: r.id, workerId: r.worker_id, date: r.duty_date, shift: r.shift, duty: r.duty || "",
});

const prkToDb = (p, sid) => ({
  id: p.id, society_id: sid, flat_id: p.flatId, vehicle_no: p.vehicle,
  vehicle_type: p.type || "Car", valid_to: p.validTo, pass_no: p.passNo,
});
const prkFromDb = (r) => ({
  id: r.id, flatId: r.flat_id, vehicle: r.vehicle_no, type: r.vehicle_type || "Car",
  validTo: r.valid_to, passNo: r.pass_no,
});

/* ---------- seed (idempotent) ---------- */

function seedState() {
  const fMap = {};
  const wMap = {};
  const flats = SEED.flats.map((f, i) => {
    const id = seedId("01", i);
    fMap[f.id] = id;
    return { ...f, id };
  });
  const workers = SEED.workers.map((w, i) => {
    const id = seedId("05", i);
    wMap[w.id] = id;
    return { ...w, id };
  });
  return {
    society: { ...SEED.society },
    flats,
    dues: SEED.dues.map((d, i) => ({ ...d, id: seedId("02", i), flatId: fMap[d.flatId] })),
    complaints: SEED.complaints.map((c, i) => ({ ...c, id: seedId("03", i), flatId: fMap[c.flatId] })),
    notices: SEED.notices.map((n, i) => ({ ...n, id: seedId("04", i) })),
    workers,
    roster: SEED.roster.map((r, i) => ({ ...r, id: seedId("06", i), workerId: wMap[r.workerId] })),
    parking: SEED.parking.map((p, i) => ({ ...p, id: seedId("07", i), flatId: fMap[p.flatId] })),
  };
}

/**
 * Row-shaped seed (same ids/mappers the app uses) — consumed by
 * scripts/seed-sql.mjs to pre-seed a fresh Supabase project from SQL.
 */
export function seedRows() {
  const st = seedState();
  const sid = SOCIETY_FIXED;
  return {
    societies: [{ id: sid, name: st.society.name, city: st.society.city }],
    flats: st.flats.map((f) => flatToDb(f, sid)),
    dues: st.dues.map((d) => dueToDb(d, sid)),
    complaints: st.complaints.map((c) => cmpToDb(c, sid)),
    notices: st.notices.map((n) => notToDb(n, sid)),
    workers: st.workers.map((w) => wrkToDb(w, sid)),
    roster: st.roster.map((r) => rosToDb(r, sid)),
    parking_passes: st.parking.map((p) => prkToDb(p, sid)),
  };
}

function mark(state) {
  known = {
    flats: new Set(state.flats.map((r) => r.id)),
    dues: new Set(state.dues.map((r) => r.id)),
    complaints: new Set(state.complaints.map((r) => r.id)),
    notices: new Set(state.notices.map((r) => r.id)),
    workers: new Set(state.workers.map((r) => r.id)),
    roster: new Set(state.roster.map((r) => r.id)),
    parking: new Set(state.parking.map((r) => r.id)),
  };
  return known;
}

async function seed(sb) {
  const st = seedState();
  const { error: e0 } = await sb
    .from("societies")
    .upsert({ id: SOCIETY_FIXED, name: st.society.name, city: st.society.city }, { onConflict: "id" });
  if (e0) throw e0;
  societyId = SOCIETY_FIXED;

  const { data: existing, error: cErr } = await sb
    .from("flats").select("id").eq("society_id", SOCIETY_FIXED).limit(1);
  if (cErr) throw cErr;

  if (!existing || existing.length === 0) {
    const ins = async (table, rows) => {
      const { error } = await sb.from(table).upsert(rows, { onConflict: "id" });
      if (error) throw error;
    };
    await ins("flats", st.flats.map((f) => flatToDb(f, societyId)));
    await ins("dues", st.dues.map((d) => dueToDb(d, societyId)));
    await ins("complaints", st.complaints.map((c) => cmpToDb(c, societyId)));
    await ins("notices", st.notices.map((n) => notToDb(n, societyId)));
    await ins("workers", st.workers.map((w) => wrkToDb(w, societyId)));
    await ins("roster", st.roster.map((r) => rosToDb(r, societyId)));
    await ins("parking_passes", st.parking.map((p) => prkToDb(p, societyId)));
    mark(st);
    return st;
  }
  // Another device already seeded — read the shared data instead.
  return (await loadAll()).state;
}

/* ---------- public API ---------- */

export async function loadAll() {
  if (!isSupabaseConfigured()) return { state: loadState(), mode: "demo" };
  try {
    const sb = getSupabase();
    const { data: socRows, error: socErr } = await sb.from("societies").select("*").limit(1);
    if (socErr) throw socErr;
    if (!socRows || socRows.length === 0) {
      return { state: await seed(sb), mode: "live" };
    }
    const sid = socRows[0].id;
    societyId = sid;
    const q = async (table) => {
      const { data, error } = await sb.from(table).select("*").eq("society_id", sid);
      if (error) throw error;
      return data || [];
    };
    const [flatsR, duesR, cmpR, notR, wrkR, rosR, prkR] = await Promise.all([
      q("flats"), q("dues"), q("complaints"), q("notices"), q("workers"), q("roster"), q("parking_passes"),
    ]);
    const flats = flatsR.map(flatFromDb);
    const state = {
      society: {
        name: socRows[0].name,
        city: socRows[0].city || "",
        towers: [...new Set(flats.map((f) => f.block))].join(", "),
        flats: flats.length,
      },
      flats,
      dues: duesR.map(dueFromDb),
      complaints: cmpR.map(cmpFromDb),
      notices: notR.map(notFromDb),
      workers: wrkR.map(wrkFromDb),
      roster: rosR.map(rosFromDb),
      parking: prkR.map(prkFromDb),
    };
    mark(state);
    return { state, mode: "live" };
  } catch (e) {
    console.warn("[InstaRWA] Supabase load failed → local demo fallback", e);
    return { state: loadState(), mode: "demo" };
  }
}

export function persist(state) {
  queue = queue.then(() => doPersist(state)).catch((e) => console.warn("[InstaRWA] persist failed", e));
  return queue;
}

async function doPersist(state) {
  saveState(state); // always keep a local mirror (works offline)
  if (!isSupabaseConfigured() || !societyId || !known) return;
  const sb = getSupabase();
  const { error: sErr } = await sb
    .from("societies")
    .update({ name: state.society.name, city: state.society.city })
    .eq("id", societyId);
  if (sErr) throw sErr;

  const fids = new Set(state.flats.map((f) => f.id));
  const wids = new Set(state.workers.map((w) => w.id));
  await sync(sb, "flats", state.flats, flatToDb);
  await sync(sb, "dues", state.dues.filter((d) => fids.has(d.flatId)), dueToDb);
  await sync(sb, "complaints", state.complaints.filter((c) => fids.has(c.flatId)), cmpToDb);
  await sync(sb, "notices", state.notices, notToDb);
  await sync(sb, "workers", state.workers, wrkToDb);
  await sync(sb, "roster", state.roster.filter((r) => wids.has(r.workerId)), rosToDb);
  await sync(sb, "parking_passes", state.parking.filter((p) => fids.has(p.flatId)), prkToDb);
}

async function sync(sb, table, rows, map) {
  const rowSet = new Set(rows.map((r) => r.id));
  const prev = known[table] || new Set();
  const toDelete = [...prev].filter((id) => !rowSet.has(id));
  if (rows.length) {
    const { error } = await sb.from(table).upsert(rows.map((r) => map(r, societyId)), { onConflict: "id" });
    if (error) throw error;
  }
  if (toDelete.length) {
    const { error } = await sb.from(table).delete().in("id", toDelete);
    if (error) throw error;
  }
  known[table] = rowSet;
}

export async function reset() {
  if (!isSupabaseConfigured()) {
    resetState();
    return { state: loadState(), mode: "demo" };
  }
  try {
    const sb = getSupabase();
    for (const t of ["roster", "parking_passes", "dues", "complaints", "notices", "flats", "workers", "societies"]) {
      const { error } = await sb.from(t).delete().neq("id", ZERO_UUID);
      if (error) throw error;
    }
    societyId = null;
    known = null;
    return await loadAll(); // reseeds with the sample society
  } catch (e) {
    console.warn("[InstaRWA] live reset failed → local reset", e);
    resetState();
    return { state: loadState(), mode: "demo" };
  }
}
