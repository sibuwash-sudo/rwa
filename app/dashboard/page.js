"use client";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { COMPLAINT_CATEGORIES, FLAT_STATUSES, flatLabel, inr, loadState, uid } from "../../lib/store";
import { loadAll, persist, reset } from "../../lib/db";
import { isSupabaseConfigured } from "../../lib/supabase";

const TABS = [
  ["home", "📊 Dashboard"],
  ["flats", "🏢 Flats"],
  ["dues", "💰 Dues & Receipts"],
  ["complaints", "🛠️ Complaints"],
  ["notices", "📢 Notices"],
  ["parking", "🚗 Parking"],
  ["roster", "📋 Roster & Workers"],
  ["reports", "📈 Reports"],
  ["roadmap", "🗺️ Roadmap"],
];

const PRIMARY_NAV = [
  ["home", "🏠", "Home"],
  ["flats", "🏢", "Flats"],
  ["dues", "💰", "Dues"],
  ["complaints", "🛠️", "Fix"],
];
const MORE_ITEMS = [
  ["notices", "📢 Notices & updates"],
  ["parking", "🚗 Parking passes"],
  ["roster", "📋 Roster & workers"],
  ["reports", "📈 Reports"],
  ["roadmap", "🗺️ Roadmap"],
];

const ROLES = [["admin", "RWA Admin"], ["owner", "Owner"], ["tenant", "Tenant"], ["worker", "Gig Worker"], ["dealer", "Dealer"]];

function statusBadge(s) {
  const map = { occupied: ["ok", "Occupied"], vacant_handed: ["warn", "Vacant · handed"], vacant_booked: ["info", "Vacant · booked"], vacant_open: ["danger", "Vacant · open"] };
  const [c, l] = map[s] || ["", s];
  return <span className={`badge ${c}`}>{l}</span>;
}

function DashboardInner() {
  const sp = useSearchParams();
  const [role, setRole] = useState(sp.get("role") || "admin");
  const [tab, setTab] = useState("home");
  const [state, setState] = useState(null);
  const [mode, setMode] = useState("demo");
  const [more, setMore] = useState(false);
  const [showForm, setShowForm] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [pass, setPass] = useState(null);
  const [filter, setFilter] = useState("");
  const loadedRef = useRef(false);

  useEffect(() => {
    let alive = true;
    loadAll()
      .then(({ state: s, mode: m }) => { if (!alive) return; setMode(m); setState(s); })
      .catch(() => { if (alive) setState(loadState()); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!state) return;
    if (!loadedRef.current) { loadedRef.current = true; return; } // first paint: data already in the DB
    persist(state);
  }, [state]);
  useEffect(() => {
    const h = window.location.hash.replace("#", "");
    if (h) setTab(h);
  }, []);

  const flatById = useMemo(() => {
    const m = {};
    (state?.flats || []).forEach((f) => (m[f.id] = f));
    return m;
  }, [state]);

  if (!state) return <p style={{ padding: 30 }}>Loading…</p>;

  const live = mode === "live";
  const flats = state.flats;
  const dues = state.dues;
  const complaints = state.complaints;
  const paid = dues.filter((d) => d.status === "paid");
  const pending = dues.filter((d) => d.status === "pending");
  const collected = paid.reduce((a, d) => a + Number(d.amount), 0);
  const outstanding = pending.reduce((a, d) => a + Number(d.amount), 0);
  const openComplaints = complaints.filter((c) => c.status !== "resolved");

  const upd = (fn) => setState((s) => fn(JSON.parse(JSON.stringify(s))));

  const go = (id) => {
    setTab(id);
    setShowForm(null);
    setMore(false);
    window.history.replaceState(null, "", `#${id}`);
  };

  const doReset = async () => {
    const { state: s, mode: m } = await reset();
    setMode(m);
    setState(s);
    setMore(false);
    setShowForm(null);
  };

  const waLink = (phone, text) => `https://wa.me/91${String(phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;

  const stats = [
    ["Total flats", flats.length],
    ["Occupied", flats.filter((f) => f.status === "occupied").length],
    ["Vacant (all types)", flats.filter((f) => f.status !== "occupied").length],
    ["Dues collected", inr(collected)],
    ["Outstanding", inr(outstanding)],
    ["Open complaints", openComplaints.length],
  ];

  /* ---- report numbers ---- */
  const monthly = {};
  dues.forEach((d) => {
    const m = (d.dueDate || "").slice(0, 7) || "—";
    if (!monthly[m]) monthly[m] = { collected: 0, pending: 0, n: 0 };
    monthly[m].n++;
    if (d.status === "paid") monthly[m].collected += Number(d.amount);
    else monthly[m].pending += Number(d.amount);
  });
  const byFlat = flats
    .map((f) => {
      const ds = dues.filter((d) => d.flatId === f.id);
      return {
        f,
        n: ds.length,
        paid: ds.filter((d) => d.status === "paid").reduce((a, d) => a + Number(d.amount), 0),
        pending: ds.filter((d) => d.status === "pending").reduce((a, d) => a + Number(d.amount), 0),
      };
    })
    .filter((x) => x.n > 0);
  const occ = { occupied: 0, vacant_handed: 0, vacant_booked: 0, vacant_open: 0 };
  flats.forEach((f) => { occ[f.status] = (occ[f.status] || 0) + 1; });
  const byCat = {};
  complaints.forEach((c) => {
    if (!byCat[c.category]) byCat[c.category] = { total: 0, resolved: 0, open: 0, rSum: 0, rN: 0 };
    const b = byCat[c.category];
    b.total++;
    if (c.status === "resolved") b.resolved++;
    else b.open++;
    if (Number(c.rating) > 0) { b.rSum += Number(c.rating); b.rN++; }
  });
  const rated = complaints.filter((c) => Number(c.rating) > 0);
  const avgRating = rated.length ? (rated.reduce((a, c) => a + Number(c.rating), 0) / rated.length).toFixed(1) : "—";
  const occPct = flats.length ? Math.round((occ.occupied / flats.length) * 100) : 0;

  return (
    <div className="layout">
      <aside className="side">
        <h2>⚡ InstaRWA</h2>
        <p className="sub">{state.society.name} · {state.society.city}</p>
        {TABS.map(([id, label]) => (
          <button key={id} className={`navbtn ${tab === id ? "active" : ""}`} onClick={() => go(id)}>{label}</button>
        ))}
        <div style={{ marginTop: 18, padding: "0 8px" }}>
          <label style={{ color: "#d9efe6" }}>Viewing as</label>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn small ghost" style={{ marginTop: 10, width: "100%" }} onClick={doReset}>↺ Reset data</button>
          <Link href="/" style={{ color: "#d9efe6", fontSize: 13, display: "block", marginTop: 10 }}>← Back to home</Link>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <h1>{TABS.find((t) => t[0] === tab)?.[1]}</h1>
          <div className="row">
            <span className={`badge ${live ? "ok" : "info"}`}>{live ? "LIVE · shared via Supabase" : "FREE DEMO MODE · this browser only"}</span>
            <select className="role-mobile" value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map(([v, l]) => <option key={v} value={v}>👤 {l}</option>)}
            </select>
          </div>
        </div>
        <div className="demo-banner">
          {live ? (
            <><b>Live data:</b> This device reads & writes the free Supabase database — everyone with this link sees the same society data, on any phone. Nothing here costs money.</>
          ) : (
            <><b>₹0 launch:</b> Demo runs in this browser only (no server needed). Connect the free Supabase project (see README) to share data across phones.</>
          )}
        </div>

        {tab === "home" && (
          <>
            <div className="grid stats">
              {stats.map(([l, v]) => <div key={l} className="card stat"><b>{v}</b><span>{l}</span></div>)}
            </div>
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", marginTop: 14 }}>
              <div className="card">
                <h3 style={{ marginTop: 0 }}>⚠️ Needs attention</h3>
                {pending.slice(0, 5).map((d) => (
                  <p key={d.id} className="muted" style={{ margin: "6px 0" }}>
                    <b>{flatLabel(flatById[d.flatId])}</b> — {inr(d.amount)} pending ·{" "}
                    <a href={waLink(flatById[d.flatId]?.ownerPhone, `Namaste, this is ${state.society.name} RWA. Maintenance dues of ${inr(d.amount)} for ${flatLabel(flatById[d.flatId])} are pending. Please pay at office / UPI. Thank you.`)} target="_blank" rel="noreferrer">WhatsApp reminder ↗</a>
                  </p>
                ))}
                {pending.length === 0 && <p className="muted">No pending dues. 🎉</p>}
                <h3 style={{ marginTop: 16 }}>🛠️ Open complaints</h3>
                {openComplaints.slice(0, 5).map((c) => <p key={c.id} className="muted" style={{ margin: "6px 0" }}><b>{c.category}</b> · {c.title} ({flatLabel(flatById[c.flatId])})</p>)}
                {openComplaints.length === 0 && <p className="muted">All resolved. 🎉</p>}
              </div>
              <div className="card">
                <h3 style={{ marginTop: 0 }}>📢 Latest notices</h3>
                {state.notices.slice(0, 4).map((n) => (
                  <div key={n.id} style={{ marginBottom: 12 }}>
                    <b>{n.title}</b> <span className={`badge ${n.type === "goodwork" ? "ok" : "info"}`}>{n.type === "goodwork" ? "Good work" : "Notice"}</span>
                    <p className="muted" style={{ margin: "4px 0 0" }}>{n.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === "flats" && (
          <>
            <div className="toolbar">
              <input placeholder="Search flat / owner / tenant…" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 320 }} />
              <button className="btn" onClick={() => setShowForm(showForm === "flat" ? null : "flat")}>+ Add flat</button>
            </div>
            {showForm === "flat" && (
              <form className="card" style={{ marginBottom: 14 }} onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.target);
                const flat = { id: uid(), block: fd.get("block"), no: fd.get("no"), owner: fd.get("owner"), ownerPhone: fd.get("ownerPhone"), tenant: fd.get("tenant") || "", tenantPhone: fd.get("tenantPhone") || "", status: fd.get("status"), listing: fd.get("listing"), rent: Number(fd.get("rent") || 0), salePrice: Number(fd.get("salePrice") || 0) };
                upd((s) => { s.flats.push(flat); return s; });
                setShowForm(null);
              }}>
                <div className="form-grid">
                  <div><label>Block</label><input name="block" required placeholder="A" /></div>
                  <div><label>Flat no.</label><input name="no" required placeholder="A-107" /></div>
                  <div><label>Owner name</label><input name="owner" required /></div>
                  <div><label>Owner phone</label><input name="ownerPhone" required /></div>
                  <div><label>Tenant name (if any)</label><input name="tenant" /></div>
                  <div><label>Tenant phone</label><input name="tenantPhone" /></div>
                  <div><label>Status</label><select name="status">{FLAT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
                  <div><label>Listing</label><select name="listing"><option value="none">Not listed</option><option value="rent">For rent</option><option value="sale">For sale</option></select></div>
                  <div><label>Rent ₹/month</label><input name="rent" type="number" inputMode="numeric" /></div>
                  <div><label>Sale price ₹</label><input name="salePrice" type="number" inputMode="numeric" /></div>
                </div>
                <button className="btn" style={{ marginTop: 12 }}>Save flat</button>
              </form>
            )}
            <div className="card" style={{ overflowX: "auto" }}>
              <table className="tbl-cards">
                <thead><tr><th>Flat</th><th>Owner</th><th>Tenant</th><th>Status</th><th>Listing</th><th>Rent / Sale</th><th></th></tr></thead>
                <tbody>
                  {flats.filter((f) => JSON.stringify(f).toLowerCase().includes(filter.toLowerCase())).map((f) => (
                    <tr key={f.id}>
                      <td data-label="Flat"><b>{flatLabel(f)}</b></td>
                      <td data-label="Owner">{f.owner}<br /><span className="muted">{f.ownerPhone}</span></td>
                      <td data-label="Tenant">{f.tenant || "—"}<br /><span className="muted">{f.tenantPhone || ""}</span></td>
                      <td data-label="Status">{statusBadge(f.status)}</td>
                      <td data-label="Listing">{f.listing === "rent" ? <span className="badge info">For rent</span> : f.listing === "sale" ? <span className="badge warn">For sale</span> : "—"}</td>
                      <td data-label="Rent / Sale">{f.rent ? inr(f.rent) + "/mo" : f.salePrice ? inr(f.salePrice) : "—"}</td>
                      <td data-label=""><button className="btn small danger" onClick={() => upd((s) => { s.flats = s.flats.filter((x) => x.id !== f.id); return s; })}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "dues" && (
          <>
            <div className="toolbar">
              <p className="muted" style={{ margin: 0 }}>Collected <b>{inr(collected)}</b> · Outstanding <b>{inr(outstanding)}</b></p>
              <button className="btn" onClick={() => setShowForm(showForm === "due" ? null : "due")}>+ Record dues</button>
            </div>
            {showForm === "due" && (
              <form className="card" style={{ marginBottom: 14 }} onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.target);
                upd((s) => { s.dues.push({ id: uid(), flatId: fd.get("flatId"), amount: Number(fd.get("amount")), dueDate: fd.get("dueDate"), paidDate: "", status: "pending", mode: "", receiptNo: "" }); return s; });
                setShowForm(null);
              }}>
                <div className="form-grid">
                  <div><label>Flat</label><select name="flatId">{flats.map((f) => <option key={f.id} value={f.id}>{flatLabel(f)} — {f.owner}</option>)}</select></div>
                  <div><label>Amount ₹</label><input name="amount" type="number" inputMode="numeric" required defaultValue={2500} /></div>
                  <div><label>Due date</label><input name="dueDate" type="date" required defaultValue="2026-12-05" /></div>
                </div>
                <button className="btn" style={{ marginTop: 12 }}>Save dues</button>
              </form>
            )}
            <div className="card" style={{ overflowX: "auto" }}>
              <table className="tbl-cards">
                <thead><tr><th>Flat</th><th>Amount</th><th>Due</th><th>Status</th><th>Receipt</th><th>Actions</th></tr></thead>
                <tbody>
                  {dues.map((d) => {
                    const f = flatById[d.flatId];
                    return (
                      <tr key={d.id}>
                        <td data-label="Flat"><b>{flatLabel(f)}</b><br /><span className="muted">{f?.owner}</span></td>
                        <td data-label="Amount">{inr(d.amount)}</td>
                        <td data-label="Due">{d.dueDate}</td>
                        <td data-label="Status">{d.status === "paid" ? <span className="badge ok">Paid · {d.mode}</span> : <span className="badge danger">Pending</span>}</td>
                        <td data-label="Receipt">{d.receiptNo || "—"}</td>
                        <td data-label="Actions">
                          <div className="row">
                            {d.status === "pending" && (
                              <>
                                <button className="btn small" onClick={() => upd((s) => { const x = s.dues.find((y) => y.id === d.id); x.status = "paid"; x.paidDate = new Date().toISOString().slice(0, 10); x.mode = "UPI"; x.receiptNo = `RWA/2026/${String(s.dues.filter((y) => y.status === "paid").length + 1).padStart(3, "0")}`; return s; })}>Mark paid</button>
                                <a className="btn small ghost" target="_blank" rel="noreferrer" href={waLink(f?.ownerPhone, `Namaste, ${state.society.name} RWA: dues of ${inr(d.amount)} for ${flatLabel(f)} are pending (due ${d.dueDate}). Please pay soon. Thank you.`)}>WhatsApp ↗</a>
                              </>
                            )}
                            {d.status === "paid" && <button className="btn small ghost" onClick={() => setReceipt({ d, f })}>Receipt</button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {receipt && (
              <div className="card" style={{ marginTop: 14, maxWidth: 560 }}>
                <h3 style={{ marginTop: 0 }}>🧾 RWA Dues Receipt</h3>
                <p><b>{state.society.name}</b> · {state.society.city}<br />Receipt no: <b>{receipt.d.receiptNo}</b></p>
                <p>Received from <b>{receipt.f?.owner}</b> ({flatLabel(receipt.f)})<br />Amount: <b>{inr(receipt.d.amount)}</b> · Mode: {receipt.d.mode}<br />Date: {receipt.d.paidDate} · Due date: {receipt.d.dueDate}</p>
                <div className="row no-print">
                  <button className="btn" onClick={() => window.print()}>🖨️ Print / Save PDF</button>
                  <button className="btn ghost" onClick={() => setReceipt(null)}>Close</button>
                </div>
              </div>
            )}
          </>
        )}

        {tab === "complaints" && (
          <>
            <div className="toolbar">
              <p className="muted" style={{ margin: 0 }}>{openComplaints.length} open · {complaints.filter((c) => c.status === "resolved").length} resolved</p>
              <button className="btn" onClick={() => setShowForm(showForm === "complaint" ? null : "complaint")}>+ Book complaint</button>
            </div>
            {showForm === "complaint" && (
              <form className="card" style={{ marginBottom: 14 }} onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.target);
                upd((s) => { s.complaints.unshift({ id: uid(), flatId: fd.get("flatId"), category: fd.get("category"), title: fd.get("title"), desc: fd.get("desc"), status: "open", assignedTo: "", rating: 0, created: new Date().toISOString().slice(0, 10) }); return s; });
                setShowForm(null);
              }}>
                <div className="form-grid">
                  <div><label>Flat</label><select name="flatId">{flats.map((f) => <option key={f.id} value={f.id}>{flatLabel(f)}</option>)}</select></div>
                  <div><label>Category</label><select name="category">{COMPLAINT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
                  <div><label>Title</label><input name="title" required /></div>
                  <div><label>Details</label><input name="desc" /></div>
                </div>
                <button className="btn" style={{ marginTop: 12 }}>Submit complaint</button>
              </form>
            )}
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
              {complaints.map((c) => (
                <div key={c.id} className="card">
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <b>{c.category}</b>
                    <span className={`badge ${c.status === "resolved" ? "ok" : c.status === "open" ? "danger" : "info"}`}>{c.status}</span>
                  </div>
                  <p style={{ margin: "8px 0 2px" }}><b>{c.title}</b></p>
                  <p className="muted" style={{ margin: "0 0 8px" }}>{c.desc} · {flatLabel(flatById[c.flatId])} · {c.created}</p>
                  <div className="row">
                    <select value={c.assignedTo} onChange={(e) => upd((s) => { const x = s.complaints.find((y) => y.id === c.id); x.assignedTo = e.target.value; if (x.status === "open" && x.assignedTo) x.status = "assigned"; return s; })} style={{ maxWidth: 200 }}>
                      <option value="">Assign worker…</option>
                      {state.workers.map((w) => <option key={w.id} value={w.name}>{w.name} ({w.skill})</option>)}
                    </select>
                    <select value={c.status} onChange={(e) => upd((s) => { s.complaints.find((y) => y.id === c.id).status = e.target.value; return s; })} style={{ maxWidth: 150 }}>
                      <option value="open">Open</option><option value="assigned">Assigned</option><option value="in-progress">In progress</option><option value="resolved">Resolved</option>
                    </select>
                    {c.status === "resolved" && (
                      <select value={c.rating} onChange={(e) => upd((s) => { s.complaints.find((y) => y.id === c.id).rating = Number(e.target.value); return s; })} style={{ maxWidth: 110 }}>
                        <option value={0}>Rate ★</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} ★</option>)}
                      </select>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "notices" && (
          <>
            <div className="toolbar"><p className="muted" style={{ margin: 0 }}>Broadcast to all members</p><button className="btn" onClick={() => setShowForm(showForm === "notice" ? null : "notice")}>+ New notice</button></div>
            {showForm === "notice" && (
              <form className="card" style={{ marginBottom: 14 }} onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.target);
                upd((s) => { s.notices.unshift({ id: uid(), title: fd.get("title"), body: fd.get("body"), type: fd.get("type"), date: new Date().toISOString().slice(0, 10) }); return s; });
                setShowForm(null);
              }}>
                <div className="form-grid">
                  <div><label>Title</label><input name="title" required /></div>
                  <div><label>Type</label><select name="type"><option value="notice">Notice</option><option value="goodwork">Good work update</option></select></div>
                  <div style={{ gridColumn: "1 / -1" }}><label>Message</label><textarea name="body" rows={3} required /></div>
                </div>
                <button className="btn" style={{ marginTop: 12 }}>Publish</button>
              </form>
            )}
            {state.notices.map((n) => (
              <div key={n.id} className="card" style={{ marginBottom: 12 }}>
                <b>{n.title}</b> <span className={`badge ${n.type === "goodwork" ? "ok" : "info"}`}>{n.type === "goodwork" ? "Good work" : "Notice"}</span> <span className="muted">{n.date}</span>
                <p className="muted" style={{ margin: "6px 0 0" }}>{n.body}</p>
              </div>
            ))}
          </>
        )}

        {tab === "parking" && (
          <>
            <div className="toolbar"><p className="muted" style={{ margin: 0 }}>Issue & print parking passes</p><button className="btn" onClick={() => setShowForm(showForm === "pass" ? null : "pass")}>+ Issue pass</button></div>
            {showForm === "pass" && (
              <form className="card" style={{ marginBottom: 14 }} onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.target);
                upd((s) => { s.parking.push({ id: uid(), flatId: fd.get("flatId"), vehicle: fd.get("vehicle"), type: fd.get("type"), validTo: fd.get("validTo"), passNo: `PARK/${String(s.parking.length + 1).padStart(3, "0")}` }); return s; });
                setShowForm(null);
              }}>
                <div className="form-grid">
                  <div><label>Flat</label><select name="flatId">{flats.map((f) => <option key={f.id} value={f.id}>{flatLabel(f)}</option>)}</select></div>
                  <div><label>Vehicle no.</label><input name="vehicle" required placeholder="DL 1RT 1234" /></div>
                  <div><label>Type</label><select name="type"><option>Car</option><option>Bike</option><option>SUV</option></select></div>
                  <div><label>Valid till</label><input name="validTo" type="date" required defaultValue="2027-03-31" /></div>
                </div>
                <button className="btn" style={{ marginTop: 12 }}>Issue pass</button>
              </form>
            )}
            <div className="card" style={{ overflowX: "auto" }}>
              <table className="tbl-cards"><thead><tr><th>Pass</th><th>Flat</th><th>Vehicle</th><th>Valid till</th><th></th></tr></thead>
                <tbody>{state.parking.map((p) => <tr key={p.id}><td data-label="Pass"><b>{p.passNo}</b></td><td data-label="Flat">{flatLabel(flatById[p.flatId])}</td><td data-label="Vehicle">{p.vehicle} ({p.type})</td><td data-label="Valid till">{p.validTo}</td><td data-label=""><button className="btn small ghost" onClick={() => setPass({ p, f: flatById[p.flatId] })}>View pass</button></td></tr>)}</tbody>
              </table>
            </div>
            {pass && (
              <div className="card" style={{ marginTop: 14, maxWidth: 480, border: "2px dashed var(--brand)" }}>
                <h3 style={{ marginTop: 0 }}>🚗 Parking Pass — {pass.p.passNo}</h3>
                <p>{state.society.name}<br />Flat: <b>{flatLabel(pass.f)}</b> · Owner: {pass.f?.owner}<br />Vehicle: <b>{pass.p.vehicle}</b> ({pass.p.type})<br />Valid till: {pass.p.validTo}</p>
                <div className="row no-print"><button className="btn" onClick={() => window.print()}>🖨️ Print pass</button><button className="btn ghost" onClick={() => setPass(null)}>Close</button></div>
              </div>
            )}
          </>
        )}

        {tab === "roster" && (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>📋 Today's roster</h3>
              {state.roster.map((r) => { const w = state.workers.find((x) => x.id === r.workerId); return <p key={r.id} className="muted" style={{ margin: "8px 0" }}><b>{w?.name}</b> · {r.shift}<br />{r.duty}</p>; })}
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>🔧 Workers directory</h3>
              {state.workers.map((w) => (
                <p key={w.id} style={{ margin: "8px 0" }}><b>{w.name}</b> · {w.skill} · ★ {w.rating} ({w.jobs} jobs)<br /><a href={waLink(w.phone, `Namaste ${w.name}, ${state.society.name} RWA.`)} target="_blank" rel="noreferrer">WhatsApp ↗</a> <span className="muted">{w.phone}</span></p>
              ))}
              <form className="row" style={{ marginTop: 12 }} onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.target);
                upd((s) => { s.workers.push({ id: uid(), name: fd.get("name"), phone: fd.get("phone"), skill: fd.get("skill"), rating: 0, jobs: 0 }); return s; });
                e.target.reset();
              }}>
                <input name="name" required placeholder="Worker name" style={{ maxWidth: 170 }} />
                <input name="phone" required placeholder="Phone" inputMode="tel" style={{ maxWidth: 130 }} />
                <input name="skill" required placeholder="Skill (Plumber…)" style={{ maxWidth: 170 }} />
                <button className="btn small">+ Add</button>
              </form>
            </div>
          </div>
        )}

        {tab === "reports" && (
          <>
            <div className="grid stats">
              <div className="card stat"><b>{inr(collected)}</b><span>Collected (all time)</span></div>
              <div className="card stat"><b>{inr(outstanding)}</b><span>Outstanding</span></div>
              <div className="card stat"><b>{occPct}%</b><span>Occupancy</span></div>
              <div className="card stat"><b>{occ.occupied}/{flats.length}</b><span>Occupied flats</span></div>
              <div className="card stat"><b>{openComplaints.length}</b><span>Open complaints</span></div>
              <div className="card stat"><b>{avgRating}</b><span>Avg complaint rating ★</span></div>
            </div>

            <div className="card report-mobile-note" style={{ marginTop: 14 }}>
              📊 <b>Built for big screens:</b> full report tables — monthly collection, dues by flat, occupancy breakdown and complaints by category — are shown on laptops &amp; desktops (and print nicely to PDF from there). Open this link on a computer for the complete view; the summary cards above cover the key numbers on mobile.
            </div>

            <div className="report-full">
              <div className="toolbar" style={{ marginTop: 14 }}>
                <p className="muted" style={{ margin: 0 }}>Reports · {state.society.name} — monthly / quarterly view</p>
                <button className="btn" onClick={() => window.print()}>🖨️ Print / Save PDF</button>
              </div>

              <div className="card" style={{ marginBottom: 14, overflowX: "auto" }}>
                <h3 style={{ marginTop: 0 }}>📅 Monthly dues collection</h3>
                {Object.keys(monthly).length === 0 && <p className="muted">No dues recorded yet.</p>}
                {Object.keys(monthly).length > 0 && (
                  <table className="tbl-cards">
                    <thead><tr><th>Month</th><th>Collected</th><th>Pending</th><th>Entries</th></tr></thead>
                    <tbody>
                      {Object.entries(monthly).sort().map(([m, v]) => (
                        <tr key={m}>
                          <td data-label="Month"><b>{m}</b></td>
                          <td data-label="Collected">{inr(v.collected)}</td>
                          <td data-label="Pending">{inr(v.pending)}</td>
                          <td data-label="Entries">{v.n}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="card" style={{ marginBottom: 14, overflowX: "auto" }}>
                <h3 style={{ marginTop: 0 }}>🏠 Dues by flat</h3>
                {byFlat.length === 0 && <p className="muted">No dues recorded yet.</p>}
                {byFlat.length > 0 && (
                  <table className="tbl-cards">
                    <thead><tr><th>Flat</th><th>Owner</th><th>Paid</th><th>Pending</th><th>Status</th></tr></thead>
                    <tbody>
                      {byFlat.map(({ f, paid: p, pending: pe }) => (
                        <tr key={f.id}>
                          <td data-label="Flat"><b>{flatLabel(f)}</b></td>
                          <td data-label="Owner">{f.owner}</td>
                          <td data-label="Paid">{inr(p)}</td>
                          <td data-label="Pending">{inr(pe)}</td>
                          <td data-label="Status">{pe > 0 ? <span className="badge danger">Due</span> : <span className="badge ok">Clear</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
                <div className="card">
                  <h3 style={{ marginTop: 0 }}>🏢 Occupancy breakdown</h3>
                  <table className="tbl-cards">
                    <thead><tr><th>Status</th><th>Flats</th><th>Share</th></tr></thead>
                    <tbody>
                      {Object.entries(occ).map(([k, v]) => (
                        <tr key={k}>
                          <td data-label="Status">{statusBadge(k)}</td>
                          <td data-label="Flats">{v}</td>
                          <td data-label="Share">
                            <span style={{ display: "inline-block", width: 90, height: 8, background: "var(--line)", borderRadius: 6, verticalAlign: "middle", marginRight: 8 }}>
                              <span style={{ display: "block", width: `${flats.length ? (v / flats.length) * 100 : 0}%`, height: 8, background: "var(--brand)", borderRadius: 6 }} />
                            </span>
                            {flats.length ? Math.round((v / flats.length) * 100) : 0}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="card">
                  <h3 style={{ marginTop: 0 }}>🛠️ Complaints by category</h3>
                  {Object.keys(byCat).length === 0 && <p className="muted">No complaints yet.</p>}
                  {Object.keys(byCat).length > 0 && (
                    <table className="tbl-cards">
                      <thead><tr><th>Category</th><th>Total</th><th>Resolved</th><th>Open</th><th>Avg ★</th></tr></thead>
                      <tbody>
                        {Object.entries(byCat).map(([k, b]) => (
                          <tr key={k}>
                            <td data-label="Category"><b>{k}</b></td>
                            <td data-label="Total">{b.total}</td>
                            <td data-label="Resolved">{b.resolved}</td>
                            <td data-label="Open">{b.open}</td>
                            <td data-label="Avg ★">{b.rN ? (b.rSum / b.rN).toFixed(1) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {tab === "roadmap" && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>🗺️ Your PDF idea → phased plan (all free to start)</h3>
            <table className="tbl-cards">
              <thead><tr><th>Phase</th><th>Features from your idea</th><th>Free tools</th></tr></thead>
              <tbody>
                <tr><td data-label="Phase"><span className="badge ok">Phase 1 · DONE</span></td><td data-label="Features">RWA dues + receipts + reminders · Flat registry (all 3 vacant types) · Complaints · Notices · Parking · Roster · Worker ratings</td><td data-label="Tools">Vercel + Supabase free, WhatsApp links, browser print</td></tr>
                <tr><td data-label="Phase"><span className="badge info">Phase 2 · NOW</span></td><td data-label="Features">Live shared data on every phone · Mobile-first app shell · Reports (monthly/quarterly) on desktop · Print to PDF</td><td data-label="Tools">Supabase free (Mumbai), Vercel free</td></tr>
                <tr><td data-label="Phase"><span className="badge info">Phase 3</span></td><td data-label="Features">Owner: rent collection, tenant verification docs, bills, suggestion box · Tenant: guest mgmt, security deposit, anonymous chat</td><td data-label="Tools">Supabase Storage free, Supabase Realtime free, Razorpay (after revenue)</td></tr>
                <tr><td data-label="Phase"><span className="badge warn">Phase 4</span></td><td data-label="Features">Dealers, flat managers, service providers, virtual cybercafe + home delivery, anonymous calls, GPS camera</td><td data-label="Tools">Twilio/Vonage free trials → paid only after revenue</td></tr>
              </tbody>
            </table>
            <p className="muted">Rule: <b>no feature goes paid until it earns money.</b> Each phase is one free-tier upgrade at a time.</p>
          </div>
        )}
      </main>

      {/* Mobile bottom navigation */}
      <nav className="bottomnav no-print">
        {PRIMARY_NAV.map(([id, ico, label]) => (
          <button key={id} className={tab === id ? "active" : ""} onClick={() => go(id)}>
            <span className="ico">{ico}</span>{label}
          </button>
        ))}
        <button className={MORE_ITEMS.some((m) => m[0] === tab) ? "active" : ""} onClick={() => setMore(true)}>
          <span className="ico">⋯</span>More
        </button>
      </nav>

      {more && (
        <div className="sheet-backdrop open no-print" onClick={() => setMore(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <b style={{ display: "block", marginBottom: 10, fontSize: 15 }}>More</b>
            {MORE_ITEMS.map(([id, label]) => (
              <button key={id} onClick={() => go(id)}>{label}</button>
            ))}
            <div style={{ borderTop: "1px solid var(--line)", margin: "10px 0" }} />
            <button onClick={doReset}>↺ Reset data</button>
            <Link href="/" style={{ display: "block", textAlign: "center", padding: 12, fontSize: 15 }}>← Back to home</Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p style={{ padding: 30 }}>Loading…</p>}>
      <DashboardInner />
    </Suspense>
  );
}
