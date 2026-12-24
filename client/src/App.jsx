import { useEffect, useState, useCallback } from "react";
import { api } from "./api.js";

const TABS = ["Dashboard", "Complaints", "Notices", "Services", "Gate / Visitors"];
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

export default function App() {
  const [tab, setTab] = useState("Dashboard");
  const [role, setRole] = useState("resident");
  const [stats, setStats] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [notices, setNotices] = useState([]);
  const [services, setServices] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [visitors, setVisitors] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setError("");
    try {
      const [st, c, n, s, b, v] = await Promise.all([
        api.stats(), api.complaints(), api.notices(), api.services(), api.bookings(), api.visitors(),
      ]);
      setStats(st); setComplaints(c); setNotices(n); setServices(s); setBookings(b); setVisitors(v);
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

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="logo">
            <div className="logo-mark">🏠</div>
            <div>RWA Sewa<small>Apki society, hamari seva</small></div>
          </div>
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
                <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createComplaint(cForm)).then(() => setCForm({ ...cForm, title: "", notes: "" })); }}>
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
                  <button className="btn" type="submit">Raise complaint</button>
                </form>
                {complaints.map(c => (
                  <div className="item" key={c.id}>
                    <div className="item-head">
                      <h3>{c.title}</h3>
                      <span><span className={pillClass(c.priority)}>{c.priority}</span>{" "}<span className={pillClass(c.status)}>{c.status}</span></span>
                    </div>
                    <div className="meta">{c.category} · Flat {c.flat} · Raised by {c.raisedBy} · {fmtDate(c.createdAt)}{c.notes ? <><br />{c.notes}</> : null}</div>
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
                        <div className="meta">{s.trade} · ⭐ {s.rating} ({s.jobs} jobs)<br />{s.price} · {s.area}</div>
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
            )}

            {tab === "Flats & Dues" && (
              <>
                <div className="card">
                  <h2>Flat Registry</h2>
                  <p className="sub">Ownership, occupants/tenants, vacancy status and parking passes for every flat — straight from the founder's idea.</p>
                  <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createFlat({ ...fForm, parking: fForm.parking || `P-${fForm.flat}` })).then(() => setFForm({ flat: "", config: "2 BHK", owner: "", occupantType: "Owner", tenant: "-", status: "Owner Occupied", parking: "" })); }}>
                    <input placeholder="Flat no. *" required value={fForm.flat} onChange={e => setFForm({ ...fForm, flat: e.target.value })} />
                    <input placeholder="Owner name" value={fForm.owner} onChange={e => setFForm({ ...fForm, owner: e.target.value })} />
                    <select value={fForm.status} onChange={e => setFForm({ ...fForm, status: e.target.value, occupantType: e.target.value.startsWith("Vacant") ? "Vacant" : e.target.value === "Tenant Occupied" ? "Tenant" : "Owner" })}>
                      <option>Owner Occupied</option><option>Tenant Occupied</option>
                      {VACANT_STATUSES.map(x => <option key={x}>{x}</option>)}
                    </select>
                    <input placeholder="Tenant name (if rented)" value={fForm.tenant} onChange={e => setFForm({ ...fForm, tenant: e.target.value })} />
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
                        Owner: <b>{f.owner || "—"}</b>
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
                      {d.status !== "Paid" && (
                        <div className="actions">
                          <button className="btn small" onClick={() => act(() => api.updateDue(d.id, { status: "Paid" }))}>Mark paid → issue receipt</button>
                        </div>
                      )}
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
              </>
            )}
          </>
        )}

        <p className="footer">
          <b>RWA Sewa</b> scaffold v0.1 · Frontend (React + Vite) · API (Express) · Data (JSON file store, ready to move to Supabase/Postgres)<br />
          Next: login for Resident / RWA / Provider · Society onboarding · Payments &amp; maintenance bills · WhatsApp/SMS alerts
        </p>
      </main>
    </>
  );
}
