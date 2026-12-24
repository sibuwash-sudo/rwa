"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { COMPLAINT_CATEGORIES, FLAT_STATUSES, flatLabel, inr, loadState, resetState, saveState, uid } from "../../lib/store";

const TABS = [
  ["home", "📊 Dashboard"],
  ["flats", "🏢 Flats"],
  ["dues", "💰 Dues & Receipts"],
  ["complaints", "🛠️ Complaints"],
  ["notices", "📢 Notices"],
  ["parking", "🚗 Parking"],
  ["roster", "📋 Roster & Workers"],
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
  const [showForm, setShowForm] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [pass, setPass] = useState(null);
  const [filter, setFilter] = useState("");

  useEffect(() => { setState(loadState()); }, []);
  useEffect(() => { if (state) saveState(state); }, [state]);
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

  const flats = state.flats;
  const dues = state.dues;
  const complaints = state.complaints;
  const paid = dues.filter((d) => d.status === "paid");
  const pending = dues.filter((d) => d.status === "pending");
  const collected = paid.reduce((a, d) => a + Number(d.amount), 0);
  const outstanding = pending.reduce((a, d) => a + Number(d.amount), 0);
  const openComplaints = complaints.filter((c) => c.status !== "resolved");

  const upd = (fn) => setState((s) => fn(JSON.parse(JSON.stringify(s))));

  const waLink = (phone, text) => `https://wa.me/91${String(phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;

  const stats = [
    ["Total flats", flats.length],
    ["Occupied", flats.filter((f) => f.status === "occupied").length],
    ["Vacant (all types)", flats.filter((f) => f.status !== "occupied").length],
    ["Dues collected", inr(collected)],
    ["Outstanding", inr(outstanding)],
    ["Open complaints", openComplaints.length],
  ];

  return (
    <div className="layout">
      <aside className="side">
        <h2>🏛️ RWA Connect</h2>
        <p className="sub">{state.society.name} · {state.society.city}</p>
        {TABS.map(([id, label]) => (
          <button key={id} className={`navbtn ${tab === id ? "active" : ""}`} onClick={() => { setTab(id); setShowForm(null); window.history.replaceState(null, "", `#${id}`); }}>{label}</button>
        ))}
        <div style={{ marginTop: 18, padding: "0 8px" }}>
          <label style={{ color: "#d9efe6" }}>Viewing as</label>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button className="btn small ghost" style={{ marginTop: 10, width: "100%" }} onClick={() => { resetState(); setState(loadState()); }}>↺ Reset demo data</button>
          <Link href="/" style={{ color: "#d9efe6", fontSize: 13, display: "block", marginTop: 10 }}>← Back to home</Link>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <h1>{TABS.find((t) => t[0] === tab)?.[1]}</h1>
          <span className="badge info">FREE DEMO MODE · data stays in this browser</span>
        </div>
        <div className="demo-banner">
          <b>₹0 launch:</b> This demo runs without any server. When you connect the free Supabase project (see README), data becomes shared across phones. Nothing here costs money yet.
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
                const flat = { id: uid("f"), block: fd.get("block"), no: fd.get("no"), owner: fd.get("owner"), ownerPhone: fd.get("ownerPhone"), tenant: fd.get("tenant") || "", tenantPhone: fd.get("tenantPhone") || "", status: fd.get("status"), listing: fd.get("listing"), rent: Number(fd.get("rent") || 0), salePrice: Number(fd.get("salePrice") || 0) };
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
                  <div><label>Rent ₹/month</label><input name="rent" type="number" /></div>
                  <div><label>Sale price ₹</label><input name="salePrice" type="number" /></div>
                </div>
                <button className="btn" style={{ marginTop: 12 }}>Save flat</button>
              </form>
            )}
            <div className="card" style={{ overflowX: "auto" }}>
              <table>
                <thead><tr><th>Flat</th><th>Owner</th><th>Tenant</th><th>Status</th><th>Listing</th><th>Rent / Sale</th><th></th></tr></thead>
                <tbody>
                  {flats.filter((f) => JSON.stringify(f).toLowerCase().includes(filter.toLowerCase())).map((f) => (
                    <tr key={f.id}>
                      <td><b>{flatLabel(f)}</b></td>
                      <td>{f.owner}<br /><span className="muted">{f.ownerPhone}</span></td>
                      <td>{f.tenant || "—"}<br /><span className="muted">{f.tenantPhone || ""}</span></td>
                      <td>{statusBadge(f.status)}</td>
                      <td>{f.listing === "rent" ? <span className="badge info">For rent</span> : f.listing === "sale" ? <span className="badge warn">For sale</span> : "—"}</td>
                      <td>{f.rent ? inr(f.rent) + "/mo" : f.salePrice ? inr(f.salePrice) : "—"}</td>
                      <td><button className="btn small danger" onClick={() => upd((s) => { s.flats = s.flats.filter((x) => x.id !== f.id); return s; })}>Remove</button></td>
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
                upd((s) => { s.dues.push({ id: uid("d"), flatId: fd.get("flatId"), amount: Number(fd.get("amount")), dueDate: fd.get("dueDate"), paidDate: "", status: "pending", mode: "", receiptNo: "" }); return s; });
                setShowForm(null);
              }}>
                <div className="form-grid">
                  <div><label>Flat</label><select name="flatId">{flats.map((f) => <option key={f.id} value={f.id}>{flatLabel(f)} — {f.owner}</option>)}</select></div>
                  <div><label>Amount ₹</label><input name="amount" type="number" required defaultValue={2500} /></div>
                  <div><label>Due date</label><input name="dueDate" type="date" required defaultValue="2026-12-05" /></div>
                </div>
                <button className="btn" style={{ marginTop: 12 }}>Save dues</button>
              </form>
            )}
            <div className="card" style={{ overflowX: "auto" }}>
              <table>
                <thead><tr><th>Flat</th><th>Amount</th><th>Due</th><th>Status</th><th>Receipt</th><th>Actions</th></tr></thead>
                <tbody>
                  {dues.map((d) => {
                    const f = flatById[d.flatId];
                    return (
                      <tr key={d.id}>
                        <td><b>{flatLabel(f)}</b><br /><span className="muted">{f?.owner}</span></td>
                        <td>{inr(d.amount)}</td>
                        <td>{d.dueDate}</td>
                        <td>{d.status === "paid" ? <span className="badge ok">Paid · {d.mode}</span> : <span className="badge danger">Pending</span>}</td>
                        <td>{d.receiptNo || "—"}</td>
                        <td>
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
                upd((s) => { s.complaints.unshift({ id: uid("c"), flatId: fd.get("flatId"), category: fd.get("category"), title: fd.get("title"), desc: fd.get("desc"), status: "open", assignedTo: "", rating: 0, created: new Date().toISOString().slice(0, 10) }); return s; });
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
                upd((s) => { s.notices.unshift({ id: uid("n"), title: fd.get("title"), body: fd.get("body"), type: fd.get("type"), date: new Date().toISOString().slice(0, 10) }); return s; });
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
                upd((s) => { s.parking.push({ id: uid("p"), flatId: fd.get("flatId"), vehicle: fd.get("vehicle"), type: fd.get("type"), validTo: fd.get("validTo"), passNo: `PARK/${String(s.parking.length + 1).padStart(3, "0")}` }); return s; });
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
              <table><thead><tr><th>Pass</th><th>Flat</th><th>Vehicle</th><th>Valid till</th><th></th></tr></thead>
                <tbody>{state.parking.map((p) => <tr key={p.id}><td><b>{p.passNo}</b></td><td>{flatLabel(flatById[p.flatId])}</td><td>{p.vehicle} ({p.type})</td><td>{p.validTo}</td><td><button className="btn small ghost" onClick={() => setPass({ p, f: flatById[p.flatId] })}>View pass</button></td></tr>)}</tbody>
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
                upd((s) => { s.workers.push({ id: uid("w"), name: fd.get("name"), phone: fd.get("phone"), skill: fd.get("skill"), rating: 0, jobs: 0 }); return s; });
                e.target.reset();
              }}>
                <input name="name" required placeholder="Worker name" style={{ maxWidth: 170 }} />
                <input name="phone" required placeholder="Phone" style={{ maxWidth: 130 }} />
                <input name="skill" required placeholder="Skill (Plumber…)" style={{ maxWidth: 170 }} />
                <button className="btn small">+ Add</button>
              </form>
            </div>
          </div>
        )}

        {tab === "roadmap" && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>🗺️ Your PDF idea → phased plan (all free to start)</h3>
            <table>
              <thead><tr><th>Phase</th><th>Features from your idea</th><th>Free tools</th></tr></thead>
              <tbody>
                <tr><td><span className="badge ok">Phase 1 · NOW</span></td><td>RWA dues + receipts + reminders · Flat registry (all 3 vacant types) · Complaints · Notices · Parking · Roster · Worker ratings</td><td>Vercel + Supabase free, WhatsApp links, browser print</td></tr>
                <tr><td><span className="badge info">Phase 2</span></td><td>Owner: rent collection, tenant verification docs, monthly reports, bills, suggestion box, services list</td><td>Supabase Storage free (docs), Razorpay free till ₹… (UPI), Google Sheets export</td></tr>
                <tr><td><span className="badge info">Phase 3</span></td><td>Tenant: rent a flat, guest management, security deposit, anonymous group chat, gig leads, grocery discounts</td><td>Supabase Realtime free, Cloudflare R2 free tier</td></tr>
                <tr><td><span className="badge warn">Phase 4</span></td><td>Dealers, flat managers, service providers, virtual cybercafe + home delivery, anonymous calls, GPS camera</td><td>Twilio/Vonage free trials → paid only after revenue</td></tr>
              </tbody>
            </table>
            <p className="muted">Rule: <b>no feature goes paid until it earns money.</b> Each phase is one free-tier upgrade at a time.</p>
          </div>
        )}
      </main>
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
