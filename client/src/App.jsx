import { useEffect, useState, useCallback } from "react";
import { api } from "./api.js";
import { reminderText, openReceipt, downloadCsv, copyText } from "./duesTools.js";

const TABS = ["Dashboard", "Complaints", "Notices", "Services", "Gate / Visitors", "Flats & Dues"];
const VACANT_STATUSES = [
  "Vacant — Handovered, not occupied",
  "Vacant — Booked, not handed over",
  "Vacant — Not booked / returned / lapsed",
];
const ROLES = [
  { id: "resident", label: "Resident" },
  { id: "rwa_admin", label: "RWA Admin" },
  { id: "provider", label: "Service Provider" },
];
const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—";
const pillClass = (v) =>
  v === "Resolved" || v === "Confirmed" || v === "Inside" || v === "Completed" || v === "Paid" ? "pill done"
  : v === "Open" || v === "Requested" || v === "Expected" || v === "Pending" || v === "Under review" ? "pill open"
  : v === "High" || v === "Overdue" ? "pill high"
  : v === "Medium" || (typeof v === "string" && v.startsWith("Vacant")) ? "pill med" : "pill";
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
// Masked contacts (founder decision): only the last 2 digits are ever visible.
const maskPhone = (p) => {
  if (!p) return "—";
  const d = String(p).replace(/\D/g, "");
  return "••••••••" + (d.length >= 2 ? d.slice(-2) : d);
};
// GPS: try the device location; fall back to a Dwarka demo tag (e.g. inside a preview iframe).
function captureGps(onDone, onFail) {
  const fallback = () => onDone({ lat: 28.5921, lng: 77.046, label: "Dwarka, Delhi (demo tag)" });
  if (!navigator.geolocation) return fallback();
  navigator.geolocation.getCurrentPosition(
    (pos) => onDone({ lat: +pos.coords.latitude.toFixed(4), lng: +pos.coords.longitude.toFixed(4), label: `GPS ±${Math.round(pos.coords.accuracy || 0)}m` }),
    () => onFail ? onFail() : fallback(),
    { timeout: 6000 }
  );
}
// Photo: downscale in-browser so the demo DB stays small.
function fileToPhoto(file, onDone) {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const max = 480, scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    onDone(c.toDataURL("image/jpeg", 0.72));
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

export default function App() {
  const [tab, setTab] = useState("Dashboard");
  const [role, setRole] = useState("resident");
  const [stats, setStats] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [notices, setNotices] = useState([]);
  const [services, setServices] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [visitors, setVisitors] = useState([]);
  const [flats, setFlats] = useState([]);
  const [dues, setDues] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [roster, setRoster] = useState([]);
  const [checkins, setCheckins] = useState([]);
  const [meters, setMeters] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setError("");
    try {
      const [st, c, n, s, b, v, f, d, sg, du, mt] = await Promise.all([
        api.stats(), api.complaints(), api.notices(), api.services(), api.bookings(), api.visitors(),
        api.flats(), api.dues(), api.suggestions(), api.duty(), api.meters(),
      ]);
      setStats(st); setComplaints(c); setNotices(n); setServices(s); setBookings(b); setVisitors(v);
      setFlats(f); setDues(d); setSuggestions(sg); setRoster(du.roster); setCheckins(du.checkins); setMeters(mt);
    } catch (e) {
      setError(`Could not reach the RWA Sewa server (${e.message}). Is the API running on port 4000?`);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const act = async (fn) => { try { await fn(); await loadAll(); } catch (e) { setError(e.message); } };

  const [cForm, setCForm] = useState({ title: "", category: "Maintenance", priority: "Medium", flat: "B-402", raisedBy: "Ramesh Gupta", notes: "" });
  const [nForm, setNForm] = useState({ title: "", body: "", tag: "Notice" });
  const [vForm, setVForm] = useState({ name: "", purpose: "", hostFlat: "B-402" });
  const [sForm, setSForm] = useState({ name: "", trade: "Electrician", price: "", area: "Dwarka", phone: "" });
  const [fForm, setFForm] = useState({ flat: "", config: "2 BHK", owner: "", ownerPhone: "", occupantType: "Owner", tenant: "-", status: "Owner Occupied", parking: "" });
  const [dForm, setDForm] = useState({ flat: "", resident: "", amount: "", month: "Dec 2026" });
  const [sgForm, setSgForm] = useState({ title: "", by: "Ramesh Gupta (B-402)", anonymous: false });
  const [cPhoto, setCPhoto] = useState({ photo: null, gps: null });
  const [dutyForm, setDutyForm] = useState({ staff: "", role: "Security Guard", action: "Check-in", photo: null, gps: null });
  const [mForm, setMForm] = useState({ flat: "", holder: "", balance: "" });
  const [reminded, setReminded] = useState(null);

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="logo" href="/" title="Back to the RWA Sewa home page">
            <div className="logo-mark">🏠</div>
            <div>RWA Sewa<small>Apki society, hamari seva</small></div>
          </a>
          <span className="society-pill">📍 {stats?.society?.name || "Green Valley Heights"}, {stats?.society?.area || "Delhi"}</span>
          <nav className="nav">
            {TABS.map(t => (
              <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{t}</button>
            ))}
          </nav>
        </div>
      </header>

      <main className="wrap">
        <section className="hero">
          <div>
            <h1>RWA Sewa — society management<br />+ resident services, ek saath.</h1>
            <p>
              Complaints, notice board, gate visitors and trusted local services (electrician, plumber,
              maid, doctor…) — one simple platform for residents, the RWA committee, and service providers.
            </p>
          </div>
          <div className="hero-card">
            <b>{stats?.society?.flats ?? "—"} flats</b>
            {stats?.society?.towers ?? "—"} towers · {stats?.society?.city || "Delhi"}<br />
            <span style={{ opacity: 0.85, fontSize: 13 }}>Demo society — live data from the RWA Sewa API below.</span>
          </div>
        </section>

        <div className="role-row">
          <span>Viewing as:</span>
          {ROLES.map(r => (
            <button key={r.id} className={`role-btn ${role === r.id ? "active" : ""}`} onClick={() => setRole(r.id)}>{r.label}</button>
          ))}
          <span style={{ fontWeight: 400 }}>(demo role — login/auth comes next)</span>
        </div>

        {error && <div className="error">⚠️ {error}</div>}
        {loading && <div className="empty">Loading RWA Sewa…</div>}

        {!loading && (
          <>
            <div className="stats">
              <div className="stat"><div className="num">{stats?.openComplaints ?? 0}</div><div className="label">Open complaints</div></div>
              <div className="stat"><div className="num">{stats?.notices ?? 0}</div><div className="label">Notice board posts</div></div>
              <div className="stat"><div className="num">{stats?.availableProviders ?? 0}</div><div className="label">Providers available now</div></div>
              <div className="stat"><div className="num">{stats?.bookings ?? 0}</div><div className="label">Service bookings</div></div>
              <div className="stat"><div className="num">{stats?.expectedVisitors ?? 0}</div><div className="label">Visitors expected</div></div>
              <div className="stat"><div className="num">{stats?.totalFlats ?? 0}</div><div className="label">Flats in registry · {stats?.vacantFlats ?? 0} vacant</div></div>
              <div className="stat"><div className="num">{inr(stats?.pendingDuesAmount)}</div><div className="label">Dues pending ({stats?.pendingDues ?? 0} flats)</div></div>
              <div className="stat"><div className="num">{stats?.prepaidMeters ?? 0}</div><div className="label">Prepaid meters, Delhi pilot ({stats?.lowBalanceMeters ?? 0} low balance)</div></div>
              <div className="stat"><div className="num">{stats?.dutyCheckins ?? 0}</div><div className="label">GPS duty check-ins</div></div>
            </div>

            {tab === "Dashboard" && (
              <div className="grid2">
                <div className="card">
                  <h2>Latest complaints</h2>
                  <p className="sub">Recently raised by residents.</p>
                  {complaints.slice(0, 3).map(c => (
                    <div className="item" key={c.id}>
                      <div className="item-head"><h3>{c.title}</h3><span className={pillClass(c.status)}>{c.status}</span></div>
                      <div className="meta">{c.category} · {c.flat} · {fmtDate(c.createdAt)}</div>
                    </div>
                  ))}
                  {complaints.length === 0 && <div className="empty">No complaints yet.</div>}
                  <button className="btn secondary" onClick={() => setTab("Complaints")}>View all complaints →</button>
                </div>
                <div className="card">
                  <h2>Latest notice</h2>
                  <p className="sub">From the RWA notice board.</p>
                  {notices[0] ? (
                    <div className="item">
                      <div className="item-head"><h3>{notices[0].title}</h3><span className="pill notice-tag">{notices[0].tag}</span></div>
                      <p className="meta">{notices[0].body}</p>
                    </div>
                  ) : <div className="empty">No notices yet.</div>}
                  <button className="btn secondary" onClick={() => setTab("Notices")}>Open notice board →</button>
                </div>
              </div>
            )}

            {tab === "Complaints" && (
              <div className="card">
                <h2>Complaints / Requests</h2>
                <p className="sub">Raise an issue for your flat — the RWA tracks it here. Try it: add one, then mark it resolved.</p>
                <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createComplaint({ ...cForm, photo: cPhoto.photo, gps: cPhoto.gps })).then(() => { setCForm({ ...cForm, title: "", notes: "" }); setCPhoto({ photo: null, gps: null }); }); }}>
                  <input placeholder="Complaint title *" required value={cForm.title} onChange={e => setCForm({ ...cForm, title: e.target.value })} />
                  <select value={cForm.category} onChange={e => setCForm({ ...cForm, category: e.target.value })}>
                    {["Electrical", "Plumbing", "Civil", "Non-Cleaning", "Maintenance", "Lift Not Working", "Nuisance", "General"].map(x => <option key={x}>{x}</option>)}
                  </select>
                  <input placeholder="Your name" value={cForm.raisedBy} onChange={e => setCForm({ ...cForm, raisedBy: e.target.value })} />
                  <input placeholder="Flat (e.g. B-402)" value={cForm.flat} onChange={e => setCForm({ ...cForm, flat: e.target.value })} />
                  <select value={cForm.priority} onChange={e => setCForm({ ...cForm, priority: e.target.value })}>
                    <option>Low</option><option>Medium</option><option>High</option>
                  </select>
                  <textarea className="full" placeholder="Details (optional)" value={cForm.notes} onChange={e => setCForm({ ...cForm, notes: e.target.value })} />
                  <label className="btn secondary" style={{ textAlign: "center" }}>
                    📷 {cPhoto.photo ? "Photo attached ✓" : "Attach photo"}
                    <input type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={e => { const f = e.target.files[0]; if (f) fileToPhoto(f, (photo) => setCPhoto(p => ({ ...p, photo }))); }} />
                  </label>
                  <button type="button" className="btn secondary" onClick={() => captureGps((gps) => setCPhoto(p => ({ ...p, gps })))}>📍 {cPhoto.gps ? `GPS: ${cPhoto.gps.lat}, ${cPhoto.gps.lng}` : "Capture GPS location"}</button>
                  <button className="btn" type="submit">Raise complaint</button>
                </form>
                {complaints.map(c => (
                  <div className="item" key={c.id}>
                    <div className="item-head">
                      <h3>{c.title}</h3>
                      <span><span className={pillClass(c.priority)}>{c.priority}</span>{" "}<span className={pillClass(c.status)}>{c.status}</span></span>
                    </div>
                    <div className="meta">{c.category} · Flat {c.flat} · Raised by {c.raisedBy} · {fmtDate(c.createdAt)}{c.notes ? <><br />{c.notes}</> : null}{c.gps ? <><br />📍 {c.gps.label || `${c.gps.lat}, ${c.gps.lng}`}</> : null}</div>
                    {c.photo && <img src={c.photo} alt="Complaint" style={{ width: 180, borderRadius: 10, marginTop: 8, border: "1px solid var(--line)" }} />}
                    <div className="actions">
                      {c.status !== "Resolved" && <button className="btn small" onClick={() => act(() => api.updateComplaint(c.id, { status: "In Progress" }))}>Start work</button>}
                      {c.status !== "Resolved" && <button className="btn small amber" onClick={() => act(() => api.updateComplaint(c.id, { status: "Resolved" }))}>Mark resolved ✓</button>}
                    </div>
                  </div>
                ))}
                {complaints.length === 0 && <div className="empty">No complaints yet — raise the first one above.</div>}
              </div>
            )}

            {tab === "Notices" && (
              <div className="card">
                <h2>Notice Board</h2>
                <p className="sub">Announcements from the RWA office — water shutdowns, meetings, security updates.</p>
                {role === "rwa_admin" && (
                  <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createNotice(nForm)).then(() => setNForm({ title: "", body: "", tag: "Notice" })); }}>
                    <input className="full" placeholder="Notice title *" required value={nForm.title} onChange={e => setNForm({ ...nForm, title: e.target.value })} />
                    <textarea className="full" placeholder="Notice details…" value={nForm.body} onChange={e => setNForm({ ...nForm, body: e.target.value })} />
                    <select value={nForm.tag} onChange={e => setNForm({ ...nForm, tag: e.target.value })}>
                      {["Notice", "Utilities", "Meeting", "Security", "Event"].map(x => <option key={x}>{x}</option>)}
                    </select>
                    <button className="btn" type="submit">Post notice</button>
                  </form>
                )}
                {role !== "rwa_admin" && <p className="sub">Switch to “RWA Admin” above to post a notice.</p>}
                {notices.map(n => (
                  <div className="item" key={n.id}>
                    <div className="item-head"><h3>{n.title}</h3><span className="pill notice-tag">{n.tag}</span></div>
                    <p className="meta">{n.body}</p>
                    <div className="meta">{n.author} · {fmtDate(n.createdAt)}</div>
                    {role === "rwa_admin" && <div className="actions"><button className="btn small secondary" onClick={() => act(() => api.deleteNotice(n.id))}>Delete</button></div>}
                  </div>
                ))}
                {notices.length === 0 && <div className="empty">No notices on the board yet.</div>}
              </div>
            )}

            {tab === "Services" && (
              <>
                <div className="card">
                  <h2>Seva — Services for Residents</h2>
                  <p className="sub">Trusted nearby providers the society has verified. Book a slot in one tap.</p>
                  {role === "provider" && (
                    <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createService(sForm)).then(() => setSForm({ name: "", trade: "Electrician", price: "", area: "Dwarka", phone: "" })); }}>
                      <input placeholder="Your / shop name *" required value={sForm.name} onChange={e => setSForm({ ...sForm, name: e.target.value })} />
                      <select value={sForm.trade} onChange={e => setSForm({ ...sForm, trade: e.target.value })}>
                        {["Electrician", "Plumber", "Housekeeping / Maid", "AC Technician", "Painter", "Doctor", "Carpenter", "Other"].map(x => <option key={x}>{x}</option>)}
                      </select>
                      <input placeholder="Price (e.g. ₹300 visit)" value={sForm.price} onChange={e => setSForm({ ...sForm, price: e.target.value })} />
                      <input placeholder="Area" value={sForm.area} onChange={e => setSForm({ ...sForm, area: e.target.value })} />
                      <input placeholder="Phone" value={sForm.phone} onChange={e => setSForm({ ...sForm, phone: e.target.value })} />
                      <button className="btn" type="submit">Register as provider</button>
                    </form>
                  )}
                  {role !== "provider" && <p className="sub">Are you a service provider? Switch to “Service Provider” above to list yourself.</p>}
                  <div className="services">
                    {services.map(s => (
                      <div className="svc" key={s.id}>
                        <div className="icon">{s.icon || "🛠️"}</div>
                        <h3>{s.name}</h3>
                        <div className="meta">{s.trade} · ⭐ {s.rating} ({s.jobs} jobs)<br />{s.price} · {s.area}<br />📞 {maskPhone(s.phone)} <span title="Masked contact — only last 2 digits visible">(masked)</span></div>
                        <span className={s.available ? "pill done" : "pill med"}>{s.available ? "Available now" : "Busy today"}</span>
                        {s.available && (
                          <div className="actions">
                            <button className="btn small" onClick={() => act(() => api.createBooking({ serviceId: s.id, bookedBy: "Ramesh Gupta (B-402)", slot: "Today, 6 PM" }))}>Book for today</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {services.length === 0 && <div className="empty">No providers listed yet.</div>}
                </div>
                <div className="card">
                  <h2>My bookings</h2>
                  <p className="sub">Requests you have placed with providers.</p>
                  {bookings.map(b => (
                    <div className="item" key={b.id}>
                      <div className="item-head"><h3>{b.serviceName}</h3><span className={pillClass(b.status)}>{b.status}</span></div>
                      <div className="meta">{b.bookedBy} · {b.slot} · {fmtDate(b.createdAt)}</div>
                      {b.status === "Requested" && <div className="actions"><button className="btn small" onClick={() => act(() => api.updateBooking(b.id, { status: "Confirmed" }))}>Confirm (provider)</button></div>}
                    </div>
                  ))}
                  {bookings.length === 0 && <div className="empty">No bookings yet — book a service above.</div>}
                </div>
              </>
            )}

            {tab === "Gate / Visitors" && (
              <>
              <div className="card">
                <h2>Gate &amp; Visitors</h2>
                <p className="sub">Pre-intimate your visitor or delivery so the guard lets them straight in. Security marks entry/exit here.</p>
                <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createVisitor(vForm)).then(() => setVForm({ name: "", purpose: "", hostFlat: "B-402" })); }}>
                  <input placeholder="Visitor name *" required value={vForm.name} onChange={e => setVForm({ ...vForm, name: e.target.value })} />
                  <input placeholder="Purpose (e.g. Delivery — Amazon)" value={vForm.purpose} onChange={e => setVForm({ ...vForm, purpose: e.target.value })} />
                  <input placeholder="Host flat" value={vForm.hostFlat} onChange={e => setVForm({ ...vForm, hostFlat: e.target.value })} />
                  <button className="btn" type="submit">Pre-intimate visitor</button>
                </form>
                {visitors.map(v => (
                  <div className="item" key={v.id}>
                    <div className="item-head"><h3>{v.name}</h3><span className={pillClass(v.status)}>{v.status}</span></div>
                    <div className="meta">{v.purpose || "Visit"} · Host flat {v.hostFlat}{v.inAt ? ` · Entered ${fmtDate(v.inAt)}` : ""}</div>
                    <div className="actions">
                      {v.status === "Expected" && <button className="btn small" onClick={() => act(() => api.updateVisitor(v.id, { status: "Inside" }))}>Mark entered (guard)</button>}
                      {v.status === "Inside" && <button className="btn small secondary" onClick={() => act(() => api.updateVisitor(v.id, { status: "Exited" }))}>Mark exited</button>}
                    </div>
                  </div>
                ))}
                {visitors.length === 0 && <div className="empty">No visitors yet.</div>}
              </div>

              <div className="card">
                <h2>Duty Roster &amp; GPS Check-in</h2>
                <p className="sub">Guards, night staff and gig workers check in with a <b>GPS stamp + photo</b> — founder's “GPS Camera” feature. Roster below is who is on duty.</p>
                <p className="sub" style={{ marginBottom: 8 }}>
                  {roster.map(r => <span key={r.id} className="pill" style={{ margin: "0 6px 6px 0" }}>{r.name} · {r.role} · {r.shift}</span>)}
                  {roster.length === 0 && "No roster yet."}
                </p>
                <form className="form" onSubmit={e => { e.preventDefault(); if (!dutyForm.staff) return setError("Pick a staff member from the roster"); act(() => api.createCheckin(dutyForm)).then(() => setDutyForm({ staff: "", role: "Security Guard", action: "Check-in", photo: null, gps: null })); }}>
                  <select value={dutyForm.staff} required onChange={e => { const p = roster.find(r => r.name === e.target.value); setDutyForm({ ...dutyForm, staff: e.target.value, role: p ? p.role : dutyForm.role }); }}>
                    <option value="">Select staff *</option>
                    {roster.map(r => <option key={r.id} value={r.name}>{r.name} — {r.role}</option>)}
                  </select>
                  <select value={dutyForm.action} onChange={e => setDutyForm({ ...dutyForm, action: e.target.value })}>
                    <option>Check-in</option><option>Check-out</option><option>Patrol point</option>
                  </select>
                  <label className="btn secondary" style={{ textAlign: "center" }}>
                    📷 {dutyForm.photo ? "Duty photo attached ✓" : "Take / attach duty photo"}
                    <input type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={e => { const f = e.target.files[0]; if (f) fileToPhoto(f, (photo) => setDutyForm(p => ({ ...p, photo }))); }} />
                  </label>
                  <button type="button" className="btn secondary" onClick={() => captureGps((gps) => setDutyForm(p => ({ ...p, gps })))}>📍 {dutyForm.gps ? `GPS: ${dutyForm.gps.lat}, ${dutyForm.gps.lng}` : "Capture GPS location"}</button>
                  <button className="btn" type="submit">Record duty check-in</button>
                </form>
                {checkins.map(c => (
                  <div className="item" key={c.id}>
                    <div className="item-head"><h3>{c.staff} <span className="meta">· {c.role}</span></h3><span className="pill open">{c.action}</span></div>
                    <div className="meta">📍 {c.gps ? `${c.gps.label || ""} (${c.gps.lat}, ${c.gps.lng})` : "No GPS"} · {fmtDate(c.at)}</div>
                    {c.photo && <img src={c.photo} alt="Duty check-in" style={{ width: 150, borderRadius: 10, marginTop: 8, border: "1px solid var(--line)" }} />}
                  </div>
                ))}
                {checkins.length === 0 && <div className="empty">No check-ins yet — record the first duty check-in above.</div>}
              </div>
              </>
            )}

            {tab === "Flats & Dues" && (
              <>
                <div className="card">
                  <h2>Flat Registry</h2>
                  <p className="sub">Ownership, occupants/tenants, vacancy status and parking passes for every flat — straight from the founder's idea.</p>
                  <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createFlat({ ...fForm, parking: fForm.parking || `P-${fForm.flat}` })).then(() => setFForm({ flat: "", config: "2 BHK", owner: "", ownerPhone: "", occupantType: "Owner", tenant: "-", status: "Owner Occupied", parking: "" })); }}>
                    <input placeholder="Flat no. *" required value={fForm.flat} onChange={e => setFForm({ ...fForm, flat: e.target.value })} />
                    <input placeholder="Owner name" value={fForm.owner} onChange={e => setFForm({ ...fForm, owner: e.target.value })} />
                    <select value={fForm.status} onChange={e => setFForm({ ...fForm, status: e.target.value, occupantType: e.target.value.startsWith("Vacant") ? "Vacant" : e.target.value === "Tenant Occupied" ? "Tenant" : "Owner" })}>
                      <option>Owner Occupied</option><option>Tenant Occupied</option>
                      {VACANT_STATUSES.map(x => <option key={x}>{x}</option>)}
                    </select>
                    <input placeholder="Tenant name (if rented)" value={fForm.tenant} onChange={e => setFForm({ ...fForm, tenant: e.target.value })} />
                    <input placeholder="Owner phone (stored masked — only last 2 digits ever shown)" value={fForm.ownerPhone} onChange={e => setFForm({ ...fForm, ownerPhone: e.target.value })} />
                    <input placeholder="Parking pass no. (auto if left blank)" value={fForm.parking} onChange={e => setFForm({ ...fForm, parking: e.target.value })} />
                    <button className="btn" type="submit">Add flat to registry</button>
                  </form>
                  {flats.map(f => (
                    <div className="item" key={f.id}>
                      <div className="item-head">
                        <h3>Flat {f.flat} <span className="meta">· {f.config}</span></h3>
                        <span className={pillClass(f.status)}>{f.status}</span>
                      </div>
                      <div className="meta">
                        Owner: <b>{f.owner || "—"}</b> · Contact: <b>{maskPhone(f.ownerPhone)}</b> (only last 2 digits shown)
                        {f.occupantType === "Tenant" && <> · Tenant: <b>{f.tenant}</b></>}
                        {" "}· Parking pass: <b>{f.parking || "—"}</b>
                      </div>
                    </div>
                  ))}
                  {flats.length === 0 && <div className="empty">No flats in the registry yet.</div>}
                </div>

                <div className="card">
                  <h2>RWA Dues</h2>
                  <p className="sub">Record monthly dues, collect payment, and issue a receipt — pending &amp; overdue flats are your reminder list.</p>
                  <div className="dues-bar">
                    <span><b>{inr(dues.filter(d => d.status === "Paid").reduce((s, d) => s + Number(d.amount || 0), 0))}</b> collected · <b>{inr(dues.filter(d => d.status !== "Paid").reduce((s, d) => s + Number(d.amount || 0), 0))}</b> pending ({dues.filter(d => d.status !== "Paid").length} flats)</span>
                    <button type="button" className="btn small secondary" disabled={dues.length === 0} onClick={() => downloadCsv(dues)}>⬇ Export CSV for accounts</button>
                  </div>
                  <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createDue({ ...dForm, amount: Number(dForm.amount) })).then(() => setDForm({ flat: "", resident: "", amount: "", month: "Dec 2026" })); }}>
                    <input placeholder="Flat no. *" required value={dForm.flat} onChange={e => setDForm({ ...dForm, flat: e.target.value })} />
                    <input placeholder="Resident / owner name" value={dForm.resident} onChange={e => setDForm({ ...dForm, resident: e.target.value })} />
                    <input placeholder="Amount ₹ *" required type="number" min="1" value={dForm.amount} onChange={e => setDForm({ ...dForm, amount: e.target.value })} />
                    <input placeholder="Month" value={dForm.month} onChange={e => setDForm({ ...dForm, month: e.target.value })} />
                    <button className="btn" type="submit">Record due</button>
                  </form>
                  {dues.map(d => (
                    <div className="item" key={d.id}>
                      <div className="item-head">
                        <h3>Flat {d.flat} — {inr(d.amount)} <span className="meta">· {d.month}</span></h3>
                        <span className={pillClass(d.status)}>{d.status}</span>
                      </div>
                      <div className="meta">
                        {d.resident || "Resident"}
                        {d.receiptNo ? <> · 🧾 Receipt <b>{d.receiptNo}</b> · Paid {fmtDate(d.paidAt)}</> : <> · Reminder due</>}
                      </div>
                      <div className="actions">
                        {d.status !== "Paid" && (
                          <>
                            <button className="btn small" onClick={() => act(() => api.updateDue(d.id, { status: "Paid" }))}>Mark paid → issue receipt</button>
                            <button className="btn small secondary" onClick={async () => { const ok = await copyText(reminderText(d, stats?.society?.name)); setError(ok ? "" : "Could not copy automatically — select the text from the reminder manually."); setReminded(d.id); }}>{reminded === d.id ? "Reminder copied ✓" : "Copy reminder message"}</button>
                          </>
                        )}
                        {d.status === "Paid" && d.receiptNo && (
                          <button className="btn small secondary" onClick={() => { if (!openReceipt(d, stats?.society?.name)) setError("Allow pop-ups for this site to print the receipt."); }}>🖨️ Print receipt {d.receiptNo}</button>
                        )}
                      </div>
                    </div>
                  ))}
                  {dues.length === 0 && <div className="empty">No dues recorded yet.</div>}
                </div>

                <div className="card">
                  <h2>Suggestion Box</h2>
                  <p className="sub">Ideas from owners &amp; tenants — post with your name, or anonymously.</p>
                  <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createSuggestion(sgForm)).then(() => setSgForm({ ...sgForm, title: "" })); }}>
                    <input className="full" placeholder="Your suggestion *" required value={sgForm.title} onChange={e => setSgForm({ ...sgForm, title: e.target.value })} />
                    <input placeholder="Your name (e.g. Ramesh Gupta, B-402)" disabled={sgForm.anonymous} value={sgForm.by} onChange={e => setSgForm({ ...sgForm, by: e.target.value })} />
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                      <input type="checkbox" checked={sgForm.anonymous} onChange={e => setSgForm({ ...sgForm, anonymous: e.target.checked })} /> Post anonymously
                    </label>
                    <button className="btn" type="submit">Add suggestion</button>
                  </form>
                  {suggestions.map(s => (
                    <div className="item" key={s.id}>
                      <div className="item-head"><h3>{s.title}</h3><span className={pillClass(s.status)}>{s.status}</span></div>
                      <div className="meta">{s.by} · {fmtDate(s.createdAt)}</div>
                      {role === "rwa_admin" && s.status === "Open" && (
                        <div className="actions"><button className="btn small" onClick={() => act(() => api.updateSuggestion(s.id, { status: "Under review" }))}>Mark under review</button></div>
                      )}
                    </div>
                  ))}
                  {suggestions.length === 0 && <div className="empty">No suggestions yet.</div>}
                </div>

                <div className="card">
                  <h2>⚡ Prepaid Electricity Meters — Delhi Pilot</h2>
                  <p className="sub">Pay <b>before</b> use — no overdues, no hassle (esp. owner ↔ tenant). Recharge adds balance; “usage” deducts it, like a real prepaid meter wallet. Low balance under ₹300 is flagged for a reminder. Pilot city: <b>Delhi</b> (founder decision) — production would integrate with the Delhi DISCOM/smart-meter system.</p>
                  <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createMeter({ ...mForm, balance: Number(mForm.balance || 0) })).then(() => setMForm({ flat: "", holder: "", balance: "" })); }}>
                    <input placeholder="Flat no. *" required value={mForm.flat} onChange={e => setMForm({ ...mForm, flat: e.target.value })} />
                    <input placeholder="Holder (owner/tenant)" value={mForm.holder} onChange={e => setMForm({ ...mForm, holder: e.target.value })} />
                    <input placeholder="Opening recharge ₹" type="number" min="0" value={mForm.balance} onChange={e => setMForm({ ...mForm, balance: e.target.value })} />
                    <button className="btn" type="submit">Add prepaid meter</button>
                  </form>
                  {meters.map(m => (
                    <div className="item" key={m.id}>
                      <div className="item-head">
                        <h3>Flat {m.flat} · {m.meterNo}</h3>
                        <span className={m.type === "Prepaid" ? (Number(m.balance) < 300 ? "pill high" : "pill done") : "pill med"}>{m.type}{m.type === "Prepaid" ? ` · ${inr(m.balance)} balance` : " · billed monthly"}</span>
                      </div>
                      <div className="meta">{m.holder}{m.type === "Prepaid" && Number(m.balance) < 300 ? " · ⚠️ Low balance — send recharge reminder" : ""}</div>
                      {m.transactions?.length > 0 && <div className="meta">{m.transactions.slice(0, 3).map((t, i) => <span key={i}>{t.type} {inr(Math.abs(t.amount))}{t.amount < 0 ? " used" : ""} · {fmtDate(t.at)}{i < 2 ? " · " : ""}</span>)}</div>}
                      {m.type === "Prepaid" && (
                        <div className="actions">
                          <button className="btn small" onClick={() => act(() => api.updateMeter(m.id, { action: "recharge", amount: 500 }))}>Recharge ₹500</button>
                          <button className="btn small amber" onClick={() => act(() => api.updateMeter(m.id, { action: "deduct", amount: 120 }))}>Deduct ₹120 usage (demo)</button>
                        </div>
                      )}
                    </div>
                  ))}
                  {meters.length === 0 && <div className="empty">No meters yet — add the first prepaid meter above.</div>}
                </div>
              </>
            )}
          </>
        )}

        <p className="footer">
          <b>RWA Sewa</b> v0.3 — GPS Camera (both: duty check-in + geo-tagged complaint photos) · Masked contacts (only last 2 digits visible) · Prepaid electricity meters (Delhi pilot)<br />
          Next: login &amp; roles · complaint assignment + escalate/upvote · UPI dues payment &amp; reminders · owner/tenant console
        </p>
      </main>
    </>
  );
}
