import { useEffect, useState, useCallback, useMemo } from "react";
import UsersRoles, { AddUser } from "./UsersRoles.jsx";
import SocietiesDashboard from "./SocietiesDashboard.jsx";
import PlatformCharge from "./PlatformCharge.jsx";
import TopOfficialDashboard from "./TopOfficialDashboard.jsx";
import SideNav from "./SideNav.jsx";
import Approvals from "./Approvals.jsx";
import SocietyRequests from "./SocietyRequests.jsx";
import FlatSetup from "./FlatSetup.jsx";
import FamilyRequests from "./FamilyRequests.jsx";
import OwnerDues from "./OwnerDues.jsx";
import { startPayment } from "./upi.js";
import RecordPayment from "./RecordPayment.jsx";
import ClaimFlatCard from "./ClaimFlatCard.jsx";
import AddProperty from "./AddProperty.jsx";
import MainProperty from "./MainProperty.jsx";
import { setViewAs, getViewAs, getDemo, setDemo } from "./api.js";

// Shown for features that are not part of Phase 1 yet.
function ComingSoon({ name }) {
  const body = (
    <>
      <h2 style={{ marginTop: 0 }}>{name} <span className="soon-tag">Coming soon</span></h2>
      <p className="sub">This part of RWA Sewa is planned after Phase 1 (dues, flats, notices, complaints and committee users).</p>
    </>
  );
  return <div className="card">{body}</div>;
}

// Committee and super admin only: switch the app to the dummy demo society for presentations.
function DemoSwitch() {
  const on = getDemo();
  return (
    <button type="button" className="account-menu-item" onClick={() => { setDemo(!on); window.location.reload(); }}>
      {on ? "Leave demo" : "Demo society"}
    </button>
  );
}

// Super admin only: pick a role to see the app as that role. Reloads so every screen follows the choice.
const VIEW_OPTIONS = [
  { id: "rwa_admin", label: "RWA committee & office" },
  { id: "secretary", label: "Secretary" },
  { id: "owner", label: "Flat owner" },
  { id: "tenant", label: "Tenant" },
  { id: "family", label: "Family member" },
  { id: "manager", label: "Manager of a flat" },
  { id: "service_provider", label: "Service provider" },
  { id: "gig_worker", label: "Guard / gig worker" },
  { id: "visitor", label: "Registered member" },
];
function ViewAsPicker({ viewingAs, currentRole, currentFlat }) {
  // The select shows the role the server is actually using. A pending pick (owner/tenant) waits for a flat.
  const [pending, setPending] = useState(null);
  const [flat, setFlat] = useState(viewingAs && currentFlat !== "-" ? currentFlat : "");
  const [flats, setFlats] = useState(null);
  const shown = pending ?? (viewingAs ? currentRole : "");
  const needsFlat = ["owner", "tenant", "family", "manager"].includes(shown);
  const apply = (r, f) => { setViewAs(r ? { role: r, flat: f || "-" } : null); window.location.reload(); };
  // Flats come from the society's registry, so the super admin can open any flat.
  useEffect(() => { if (needsFlat && flats === null) api.viewAsFlats().then(d => setFlats(d.flats || [])).catch(() => setFlats([])); }, [needsFlat]);
  return (
    <label className="view-as">
      <span>View as</span>
      <select value={shown} onChange={e => {
        const r = e.target.value;
        if (!r) { setPending(null); apply("", ""); return; }
        if (["owner", "tenant", "family", "manager"].includes(r)) { setPending(r); return; }
        setPending(null); apply(r, "-");
      }}>
        <option value="">Super admin (me)</option>
        {VIEW_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      {needsFlat && (
        <select className="view-flat" value={flat} aria-label="Flat to view"
          onChange={e => { setFlat(e.target.value); if (e.target.value) apply(shown, e.target.value); }}>
          <option value="">{flats === null ? "Loading flats…" : flats.length ? "Choose a flat…" : "No flats in the society list yet"}</option>
          {(flats || []).map(f => <option key={f.flat} value={f.flat}>{f.flat}{f.block || f.floor ? ` · ${[f.block, f.floor].filter(Boolean).join(", ")}` : ""}</option>)}
        </select>
      )}
    </label>
  );
}
import { api } from "./api.js";
import { reminderText, openReceipt, downloadCsv, copyText } from "./duesTools.js";
import { VerifyBadge } from "./VerifyBadge.jsx";
import MaintenanceRates from "./MaintenanceRates.jsx";
import { COMPLAINTS_ENABLED, NOTICES_ENABLED } from "./features.js";

const TABS = ["Overview", "Home", "My property", "Approvals", "Request changes", "Office-bearers", "Pending requests", "Complaints", "Notices", "Services", "Gate / Visitors", "Flats & Dues", "Users & Roles", "Add user", "Flats setup", "Societies"];
// Which tabs a role sees. Mirrors the server permissions in server/auth.js.
// A member with at least one flat on the account has the owner section (My property).
const hasOwnFlat = (u) => !!(u && ((u.properties && u.properties.length) || (u.flat && u.flat !== "-")));
const TAB_ACCESS = {
  "Overview": ({ can }) => can("dashboard.overview"),
  "Home": () => true,
  "My property": ({ user }) => hasOwnFlat(user),
  "Complaints": ({ canAny }) => canAny("complaints.read.all", "complaints.read.own", "complaints.create"),
  "Notices": ({ can }) => can("notices.read"),
  "Services": ({ can }) => can("services.read"),
  "Gate / Visitors": ({ canAny }) => canAny("visitors.read.all", "visitors.read.own", "visitors.create", "duty.read.all", "duty.read.own"),
  "Flats & Dues": ({ canAny }) => canAny("flats.read.all", "flats.read.own", "dues.read.all", "dues.read.own", "suggestions.read", "meters.read.all", "meters.read.own"),
  "Approvals": ({ can }) => can("users.manage"),
  "Request changes": ({ can }) => can("society.request"),
  "Office-bearers": ({ can }) => can("society.request"),
  "Pending requests": ({ can }) => can("society.approve"),
  "Users & Roles": ({ can }) => can("users.manage"),
  "Add user": ({ can }) => can("users.manage"),
  "Flats setup": ({ can }) => can("flats.manage"),
  "Societies": ({ can }) => can("societies.manage"),
};
const VACANT_STATUSES = [
  "Vacant — Handovered, not occupied",
  "Vacant — Booked, not handed over",
  "Vacant — Not booked / returned / lapsed",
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

export default function App({ me, onLogout }) {
  const user = me.user;
  const perms = useMemo(() => new Set(me.permissions), [me]);
  const can = (p) => perms.has(p);
  const canAny = (...ps) => ps.some(p => perms.has(p));
  const admin = user.role === "rwa_admin" || user.role === "super_admin";
  const isProvider = user.role === "service_provider";
  const tabs = TABS.filter(t => (COMPLAINTS_ENABLED || t !== "Complaints") && (NOTICES_ENABLED || t !== "Notices") && TAB_ACCESS[t]({ can, canAny, user }));
  const [tab, setTab] = useState("Home");
  // Side panel jumps: remember the tab and the section to scroll to (highlight + scroll).
  const [target, setTarget] = useState({ tab: null, anchor: null, n: 0 });
  const [drawer, setDrawer] = useState(false); // phones: the side panel slides out from the left
  const go = (t, anchor = null) => { setTab(t); setTarget({ tab: t, anchor, n: Date.now() }); };
  useEffect(() => {
    if (!target.anchor) return undefined;
    const id = setTimeout(() => document.getElementById(target.anchor)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    return () => clearTimeout(id);
  }, [target]);
  const [users, setUsers] = useState([]);
  const [pwOpen, setPwOpen] = useState(false);
  const [approvalCount, setApprovalCount] = useState(0);
  const canApproveRequests = perms.has("society.approve");
  const [requestCount, setRequestCount] = useState(0);
  useEffect(() => {
    if (!canApproveRequests) return undefined;
    const load = () => api.socRequests().then(list => setRequestCount(list.filter(r => r.status === "pending").length)).catch(() => {});
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [canApproveRequests]);
  const canManageUsers = perms.has("users.manage");
  useEffect(() => {
    if (!canManageUsers) return undefined;
    const load = () => api.approvals().then(d => setApprovalCount(d.count)).catch(() => {});
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [canManageUsers]);
  const [accountOpen, setAccountOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ current: "", new: "" });
  const [pwMsg, setPwMsg] = useState("");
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
    // Only request what this role may see. Anything else would be refused by the server anyway.
    const gate = (ok, fn, fallback) => (ok ? fn() : Promise.resolve(fallback));
    try {
      const [st, c, n, s, b, v, f, d, sg, du, mt, us] = await Promise.all([
        api.stats(),
        gate(COMPLAINTS_ENABLED && canAny("complaints.read.all", "complaints.read.own"), api.complaints, []),
        gate(NOTICES_ENABLED && can("notices.read"), api.notices, []),
        gate(can("services.read"), api.services, []),
        gate(canAny("bookings.read.all", "bookings.read.own", "bookings.read.provider"), api.bookings, []),
        gate(canAny("visitors.read.all", "visitors.read.own"), api.visitors, []),
        gate(canAny("flats.read.all", "flats.read.own"), api.flats, []),
        gate(canAny("dues.read.all", "dues.read.own"), api.dues, []),
        gate(can("suggestions.read"), api.suggestions, []),
        gate(canAny("duty.read.all", "duty.read.own"), api.duty, { roster: [], checkins: [] }),
        gate(canAny("meters.read.all", "meters.read.own"), api.meters, []),
        gate(can("users.manage"), api.users, []),
      ]);
      setStats(st); setComplaints(c); setNotices(n); setServices(s); setBookings(b); setVisitors(v);
      setFlats(f); setDues(d); setSuggestions(sg); setRoster(du.roster); setCheckins(du.checkins); setMeters(mt); setUsers(us);
    } catch (e) {
      if (e.status === 401) return window.location.replace("/login?next=/app");
      setError(`Could not reach the RWA Sewa server (${e.message}). Is the API running on port 4000?`);
    } finally { setLoading(false); }
  }, [perms]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const act = async (fn) => {
    try { await fn(); await loadAll(); }
    catch (e) { if (e.status === 401) return window.location.replace("/login?next=/app"); setError(e.message); }
  };

  const [cForm, setCForm] = useState({ title: "", category: "Maintenance", priority: "Medium", flat: user.flat, raisedBy: user.name, notes: "" });
  const [nForm, setNForm] = useState({ title: "", body: "", tag: "Notice" });
  const [vForm, setVForm] = useState({ name: "", purpose: "", hostFlat: user.flat });
  const [sForm, setSForm] = useState({ name: "", trade: "Electrician", price: "", area: "Dwarka", phone: "" });
  const [fForm, setFForm] = useState({ flat: "", config: "2 BHK", owner: "", ownerPhone: "", occupantType: "Owner", tenant: "-", status: "Owner Occupied", parking: "" });
  const [dForm, setDForm] = useState({ flat: "", resident: "", amount: "", month: "Dec 2026", dueDate: "" });
  const [duesQuery, setDuesQuery] = useState("");
  const [receiptsQuery, setReceiptsQuery] = useState("");
  const [sgForm, setSgForm] = useState({ title: "", by: `${user.name} (${user.flat})`, anonymous: false });
  const [cPhoto, setCPhoto] = useState({ photo: null, gps: null });
  const [dutyForm, setDutyForm] = useState({ staff: user.role === "gig_worker" ? user.name : "", role: "Security Guard", action: "Check-in", photo: null, gps: null });
  const [mForm, setMForm] = useState({ flat: "", holder: "", balance: "" });
  const [reminded, setReminded] = useState(null);
  // Dues list: search across all dues; without a search, the latest 10 only.
  const DUES_SHOWN = 10;
  const matchDues = (list, term) => {
    const t = term.trim().toLowerCase();
    return t ? list.filter(d => [d.flat, d.resident, d.month, d.status, d.receiptNo].some(v => String(v ?? "").toLowerCase().includes(t))) : list;
  };
  const unpaidDues = dues.filter(d => d.status !== "Paid");
  const paidDues = dues.filter(d => d.status === "Paid");
  const pendingAmount = unpaidDues.reduce((t, d) => t + Number(d.payable ?? d.amount ?? 0), 0);
  const collectedAmount = paidDues.reduce((t, d) => t + Number(d.amount || 0), 0);
  const duesTerm = duesQuery.trim();
  const duesMatched = matchDues(unpaidDues, duesTerm);
  const duesShown = duesMatched.slice(0, DUES_SHOWN);
  const receiptsTerm = receiptsQuery.trim();
  const receiptsMatched = matchDues(paidDues, receiptsTerm);
  const receiptsShown = receiptsMatched.slice(0, DUES_SHOWN);
  // Accounts sub-option picked in the side menu (dues-receipts, maintenance-rates, export-csv). Only that section shows.
  const dSub = target.tab === "Flats & Dues" ? target.anchor : null;
  // Owner section sub-option (main-property, modify-property, add-property). Only that section shows.
  const pSub = target.tab === "My property" ? target.anchor : null;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="menu-btn" aria-label={drawer ? "Close menu" : "Open menu"} aria-expanded={drawer} onClick={() => setDrawer(d => !d)}>
            <span aria-hidden="true">☰</span>
          </button>
          <a className="logo" href="/" title="RWA Sewa home">
            <img className="logo-mark" src="/brand/logo-mark.png" alt="" width="38" height="38" />
            <div><span className="brand-name">RWA Sewa</span><small>Apki society, hamari seva</small></div>
          </a>
          {stats?.society?.name && <span className="society-pill">📍 {stats.society.name}{stats.society.area ? `, ${stats.society.area}` : ""}</span>}
          <div className="account" aria-label="Your account">
            <button type="button" className="avatar-btn" aria-haspopup="menu" aria-expanded={accountOpen}
              title={user.name} onClick={() => setAccountOpen(o => !o)}>
              <span className="avatar" aria-hidden="true">{(user.name || "?").trim().charAt(0).toUpperCase()}</span>
            </button>
            {accountOpen && (
              <div className="account-menu" role="menu">
                <div className="account-menu-head">
                  <span className="avatar big" aria-hidden="true">{(user.name || "?").trim().charAt(0).toUpperCase()}</span>
                  <div>
                    <div className="account-name">{user.name} <VerifyBadge compact verified={user.verified} /></div>
                    <div className="account-role">
                      {user.role === "visitor"
                        ? "Waiting for committee approval"
                        : `${user.roleLabel}${user.flat && user.flat !== "-" ? ` · Flat ${user.flat}` : ""}`}
                    </div>
                  </div>
                </div>
                {user.viewingAs && (
                  <button type="button" className="account-menu-item" onClick={() => { setViewAs(null); window.location.reload(); }}>← Back to super admin</button>
                )}
                {user.realRole === "super_admin" && (
                  <div className="account-menu-row"><ViewAsPicker viewingAs={user.viewingAs} currentRole={user.role} currentFlat={user.flat} /></div>
                )}
                {["rwa_admin", "super_admin"].includes(user.realRole || user.role) && (
                  <div className="account-menu-row"><DemoSwitch /></div>
                )}
                <button type="button" role="menuitem" className="account-menu-item" onClick={() => { setPwOpen(o => !o); setPwMsg(""); setAccountOpen(false); }}>Change password</button>
                <a role="menuitem" className="account-menu-item" href="/sitemap.html">Sitemap</a>
                <a role="menuitem" className="account-menu-item" href="/">RWA Sewa home</a>
                <button type="button" role="menuitem" className="account-menu-item danger" onClick={onLogout}>Sign out</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="app-shell">
        <SideNav open={drawer} onClose={() => setDrawer(false)} tabs={tabs} tab={tab} target={target} go={go} can={can}
          badges={admin ? { complaints: stats?.openComplaints ?? 0, dues: stats?.pendingDues ?? 0, approvals: approvalCount, requests: requestCount } : {}}
          actions={{ changePassword: () => { setPwOpen(o => !o); setPwMsg(""); } }} />
      <main className="wrap">
        {getDemo() && ["rwa_admin", "super_admin"].includes(user.realRole || user.role) && (
          <div className="view-banner demo-banner">
            <b>Demo society</b> — dummy records for presentations only. Nothing here is real, and changes do not touch real data.
          </div>
        )}
        {user.viewingAs && (
          <div className="view-banner">
            You are viewing as <b>{user.roleLabel}</b>{user.flat && user.flat !== "-" ? ` · Flat ${user.flat}` : ""}. This shows only what that role can see.
          </div>
        )}

        {pwOpen && (
          <div className="session-pw-wrap">
            <form className="session-pw" onSubmit={async e => {
              e.preventDefault(); setPwMsg("");
              try { await api.auth.changePassword(pwForm); setPwForm({ current: "", new: "" }); setPwMsg("Password changed. Other devices are signed out."); }
              catch (err) { setPwMsg(err.message); }
            }}>
              <input type="password" placeholder="Current password" autoComplete="current-password" required value={pwForm.current} onChange={e => setPwForm({ ...pwForm, current: e.target.value })} />
              <input type="password" placeholder="New password (8+ characters)" autoComplete="new-password" required minLength={8} value={pwForm.new} onChange={e => setPwForm({ ...pwForm, new: e.target.value })} />
              <button className="btn small" type="submit">Save password</button>
              {pwMsg && <span className="meta">{pwMsg}</span>}
            </form>
          </div>
        )}

        {error && <div className="error">⚠️ {error}</div>}
        {loading && <div className="empty">Loading RWA Sewa…</div>}

        {!loading && (
          <>
            <div className="stats">
              {COMPLAINTS_ENABLED && <button type="button" className="stat stat-link" onClick={() => go("Complaints")}><span className="num">{stats?.openComplaints ?? 0}</span><span className="label">Open complaints</span></button>}
              {NOTICES_ENABLED && <button type="button" className="stat stat-link" onClick={() => go("Notices")}><span className="num">{stats?.notices ?? 0}</span><span className="label">Notice board posts</span></button>}
              {admin && <button type="button" className="stat stat-link" onClick={() => go("Flats & Dues")}><span className="num">{stats?.totalFlats ?? 0}</span><span className="label">Flats in registry · {stats?.vacantFlats ?? 0} vacant</span></button>}
              {admin && <button type="button" className="stat stat-link" onClick={() => go("Flats & Dues", "dues-list")}><span className="num">{inr(stats?.pendingDuesAmount)}</span><span className="label">Dues pending ({stats?.pendingDues ?? 0} dues · {stats?.pendingDuesFlats ?? 0} flats)</span></button>}
            </div>

            {tab === "My property" && (
              <div>
                {(!pSub || pSub === "main-property") && <MainProperty user={user} onError={setError} />}
                {(!pSub || pSub === "modify-property") && <AddProperty user={user} onError={setError} only="modify" />}
                {(!pSub || pSub === "add-property") && <AddProperty user={user} onError={setError} only="add" />}
              </div>
            )}

            {tab === "Home" && (
              <div className="grid2">
                {user.role === "owner" && <OwnerDues onError={setError} onOpen={() => go("Flats & Dues", "dues-list")} />}
                {user.role === "owner" && <FamilyRequests onError={setError} />}
                {user.role === "visitor" && <ClaimFlatCard onError={setError} />}
                {!["rwa_admin", "super_admin", "secretary"].includes(user.role) && !hasOwnFlat(user) && <AddProperty user={user} onError={setError} only="add" />}
                {COMPLAINTS_ENABLED && canAny("complaints.read.all", "complaints.read.own") && <div className="card">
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
                </div>}
                {NOTICES_ENABLED && can("notices.read") && <div className="card">
                  <h2>Latest notice</h2>
                  <p className="sub">From the RWA notice board.</p>
                  {notices[0] ? (
                    <div className="item">
                      <div className="item-head"><h3>{notices[0].title}</h3><span className="pill notice-tag">{notices[0].tag}</span></div>
                      <p className="meta">{notices[0].body}</p>
                    </div>
                  ) : <div className="empty">No notices yet.</div>}
                  <button className="btn secondary" onClick={() => setTab("Notices")}>Open notice board →</button>
                </div>}
              </div>
            )}

            {COMPLAINTS_ENABLED && tab === "Complaints" && (
              <div className="card">
                <h2>Complaints / Requests</h2>
                <p className="sub">{admin ? "Every complaint in the society. Start work or mark it resolved." : "Raise an issue for your flat. The RWA office tracks it until it is resolved."}</p>
                {can("complaints.create") && <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createComplaint({ ...cForm, photo: cPhoto.photo, gps: cPhoto.gps })).then(() => { setCForm({ ...cForm, title: "", notes: "" }); setCPhoto({ photo: null, gps: null }); }); }}>
                  <input placeholder="Complaint title *" required value={cForm.title} onChange={e => setCForm({ ...cForm, title: e.target.value })} />
                  <select value={cForm.category} onChange={e => setCForm({ ...cForm, category: e.target.value })}>
                    {["Electrical", "Plumbing", "Civil", "Non-Cleaning", "Maintenance", "Lift Not Working", "Nuisance", "General"].map(x => <option key={x}>{x}</option>)}
                  </select>
                  {admin && <input placeholder="Your name" value={cForm.raisedBy} onChange={e => setCForm({ ...cForm, raisedBy: e.target.value })} />}
                  {admin && <input placeholder="Flat (e.g. B-402)" value={cForm.flat} onChange={e => setCForm({ ...cForm, flat: e.target.value })} />}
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
                </form>}
                {complaints.map(c => (
                  <div className="item" key={c.id}>
                    <div className="item-head">
                      <h3>{c.title}</h3>
                      <span><span className={pillClass(c.priority)}>{c.priority}</span>{" "}<span className={pillClass(c.status)}>{c.status}</span></span>
                    </div>
                    <div className="meta">{c.category} · Flat {c.flat} · Raised by {c.raisedBy} · {fmtDate(c.createdAt)}{c.notes ? <><br />{c.notes}</> : null}{c.gps ? <><br />📍 {c.gps.label || `${c.gps.lat}, ${c.gps.lng}`}</> : null}</div>
                    {c.photo && <img src={c.photo} alt="Complaint" style={{ width: 180, borderRadius: 10, marginTop: 8, border: "1px solid var(--line)" }} />}
                    <div className="actions">
                      {can("complaints.update") && c.status !== "Resolved" && <button className="btn small" onClick={() => act(() => api.updateComplaint(c.id, { status: "In Progress" }))}>Start work</button>}
                      {can("complaints.update") && c.status !== "Resolved" && <button className="btn small amber" onClick={() => act(() => api.updateComplaint(c.id, { status: "Resolved" }))}>Mark resolved ✓</button>}
                    </div>
                  </div>
                ))}
                {complaints.length === 0 && <div className="empty">No complaints yet — raise the first one above.</div>}
              </div>
            )}

            {NOTICES_ENABLED && tab === "Notices" && (
              <div className="card">
                <h2>Notice Board</h2>
                <p className="sub">Announcements from the RWA office — water shutdowns, meetings, security updates.</p>
                {admin && (
                  <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createNotice(nForm)).then(() => setNForm({ title: "", body: "", tag: "Notice" })); }}>
                    <input className="full" placeholder="Notice title *" required value={nForm.title} onChange={e => setNForm({ ...nForm, title: e.target.value })} />
                    <textarea className="full" placeholder="Notice details…" value={nForm.body} onChange={e => setNForm({ ...nForm, body: e.target.value })} />
                    <select value={nForm.tag} onChange={e => setNForm({ ...nForm, tag: e.target.value })}>
                      {["Notice", "Utilities", "Meeting", "Security", "Event"].map(x => <option key={x}>{x}</option>)}
                    </select>
                    <button className="btn" type="submit">Post notice</button>
                  </form>
                )}
                {!admin && <p className="sub">Notices are posted by the RWA office.</p>}
                {notices.map(n => (
                  <div className="item" key={n.id}>
                    <div className="item-head"><h3>{n.title}</h3><span className="pill notice-tag">{n.tag}</span></div>
                    <p className="meta">{n.body}</p>
                    <div className="meta">{n.author} · {fmtDate(n.createdAt)}</div>
                    {admin && <div className="actions"><button className="btn small secondary" onClick={() => act(() => api.deleteNotice(n.id))}>Delete</button></div>}
                  </div>
                ))}
                {notices.length === 0 && <div className="empty">No notices on the board yet.</div>}
              </div>
            )}

            {tab === "Services" && <ComingSoon name="Services and bookings" />}
            {false && tab === "Services" && (
              <>
                <div className="card">
                  <h2>Seva — Services for Residents</h2>
                  <p className="sub">Trusted nearby providers the society has verified. Book a slot in one tap.</p>
                  {can("services.create") && (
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
                  {!can("services.create") && <p className="sub">Service providers sign in to list their own service here.</p>}
                  <div className="services">
                    {services.map(s => (
                      <div className="svc" key={s.id}>
                        <div className="icon">{s.icon || "🛠️"}</div>
                        <h3>{s.name}</h3>
                        <div className="meta">{s.trade} · ⭐ {s.rating} ({s.jobs} jobs)<br />{s.price} · {s.area}<br />📞 {maskPhone(s.phone)} <span title="Masked contact — only last 2 digits visible">(masked)</span></div>
                        <span className={s.available ? "pill done" : "pill med"}>{s.available ? "Available now" : "Busy today"}</span>
                        {s.available && can("bookings.create") && (
                          <div className="actions">
                            <button className="btn small" onClick={() => act(() => api.createBooking({ serviceId: s.id, slot: "Today, 6 PM" }))}>Book for today</button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {services.length === 0 && <div className="empty">No providers listed yet.</div>}
                </div>
                {canAny("bookings.read.all", "bookings.read.own", "bookings.read.provider") && <div className="card">
                  <h2>Bookings</h2>
                  <p className="sub">{isProvider ? "Bookings for your service. Confirm, then mark completed." : "Requests placed with providers."}</p>
                  {bookings.map(b => (
                    <div className="item" key={b.id}>
                      <div className="item-head"><h3>{b.serviceName}</h3><span className={pillClass(b.status)}>{b.status}</span></div>
                      <div className="meta">{b.bookedBy} · {b.slot} · {fmtDate(b.createdAt)}</div>
                      {can("bookings.update") && (b.status === "Requested" || b.status === "Confirmed") && <div className="actions">
                        {b.status === "Requested" && <button className="btn small" onClick={() => act(() => api.updateBooking(b.id, { status: "Confirmed" }))}>Confirm</button>}
                        {b.status === "Confirmed" && <button className="btn small secondary" onClick={() => act(() => api.updateBooking(b.id, { status: "Completed" }))}>Mark completed</button>}
                      </div>}
                    </div>
                  ))}
                  {bookings.length === 0 && <div className="empty">No bookings yet.</div>}
                </div>}
              </>
            )}

            {tab === "Gate / Visitors" && <ComingSoon name="Gate, visitors and duty roster" />}
            {false && tab === "Gate / Visitors" && (
              <>
              {canAny("visitors.read.all", "visitors.read.own", "visitors.create") && <div className="card">
                <h2>Gate &amp; Visitors</h2>
                <p className="sub">Pre-intimate your visitor or delivery so the guard lets them straight in. Security marks entry/exit here.</p>
                {can("visitors.create") && <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createVisitor(vForm)).then(() => setVForm({ name: "", purpose: "", hostFlat: user.flat })); }}>
                  <input placeholder="Visitor name *" required value={vForm.name} onChange={e => setVForm({ ...vForm, name: e.target.value })} />
                  <input placeholder="Purpose (e.g. Delivery — Amazon)" value={vForm.purpose} onChange={e => setVForm({ ...vForm, purpose: e.target.value })} />
                  {admin && <input placeholder="Host flat" value={vForm.hostFlat} onChange={e => setVForm({ ...vForm, hostFlat: e.target.value })} />}
                  <button className="btn" type="submit">Pre-intimate visitor</button>
                </form>}
                {visitors.map(v => (
                  <div className="item" key={v.id}>
                    <div className="item-head"><h3>{v.name}</h3><span className={pillClass(v.status)}>{v.status}</span></div>
                    <div className="meta">{v.purpose || "Visit"} · Host flat {v.hostFlat}{v.inAt ? ` · Entered ${fmtDate(v.inAt)}` : ""}</div>
                    <div className="actions">
                      {can("visitors.update") && v.status === "Expected" && <button className="btn small" onClick={() => act(() => api.updateVisitor(v.id, { status: "Inside" }))}>Mark entered (guard)</button>}
                      {can("visitors.update") && v.status === "Inside" && <button className="btn small secondary" onClick={() => act(() => api.updateVisitor(v.id, { status: "Exited" }))}>Mark exited</button>}
                    </div>
                  </div>
                ))}
                {visitors.length === 0 && <div className="empty">No visitors yet.</div>}
              </div>}

              {canAny("duty.read.all", "duty.read.own") && <div className="card">
                <h2>Duty Roster &amp; GPS Check-in</h2>
                <p className="sub">Guards, night staff and gig workers check in with a <b>GPS stamp + photo</b> — founder's “GPS Camera” feature. Roster below is who is on duty.</p>
                <p className="sub" style={{ marginBottom: 8 }}>
                  {roster.map(r => <span key={r.id} className="pill" style={{ margin: "0 6px 6px 0" }}>{r.name} · {r.role} · {r.shift}</span>)}
                  {roster.length === 0 && "No roster yet."}
                </p>
                {can("duty.checkin") && <form className="form" onSubmit={e => { e.preventDefault(); if (!dutyForm.staff) return setError("Pick a staff member from the roster"); act(() => api.createCheckin(dutyForm)).then(() => setDutyForm({ staff: user.role === "gig_worker" ? user.name : "", role: "Security Guard", action: "Check-in", photo: null, gps: null })); }}>
                  {admin && <select value={dutyForm.staff} required onChange={e => { const p = roster.find(r => r.name === e.target.value); setDutyForm({ ...dutyForm, staff: e.target.value, role: p ? p.role : dutyForm.role }); }}>
                    <option value="">Select staff *</option>
                    {roster.map(r => <option key={r.id} value={r.name}>{r.name} — {r.role}</option>)}
                  </select>}
                  {!admin && <p className="sub" style={{ margin: 0 }}>Checking in as <b>{user.name}</b>.</p>}
                  <select value={dutyForm.action} onChange={e => setDutyForm({ ...dutyForm, action: e.target.value })}>
                    <option>Check-in</option><option>Check-out</option><option>Patrol point</option>
                  </select>
                  <label className="btn secondary" style={{ textAlign: "center" }}>
                    📷 {dutyForm.photo ? "Duty photo attached ✓" : "Take / attach duty photo"}
                    <input type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={e => { const f = e.target.files[0]; if (f) fileToPhoto(f, (photo) => setDutyForm(p => ({ ...p, photo }))); }} />
                  </label>
                  <button type="button" className="btn secondary" onClick={() => captureGps((gps) => setDutyForm(p => ({ ...p, gps })))}>📍 {dutyForm.gps ? `GPS: ${dutyForm.gps.lat}, ${dutyForm.gps.lng}` : "Capture GPS location"}</button>
                  <button className="btn" type="submit">Record duty check-in</button>
                </form>}
                {checkins.map(c => (
                  <div className="item" key={c.id}>
                    <div className="item-head"><h3>{c.staff} <span className="meta">· {c.role}</span></h3><span className="pill open">{c.action}</span></div>
                    <div className="meta">📍 {c.gps ? `${c.gps.label || ""} (${c.gps.lat}, ${c.gps.lng})` : "No GPS"} · {fmtDate(c.at)}</div>
                    {c.photo && <img src={c.photo} alt="Duty check-in" style={{ width: 150, borderRadius: 10, marginTop: 8, border: "1px solid var(--line)" }} />}
                  </div>
                ))}
                {checkins.length === 0 && <div className="empty">No check-ins yet.</div>}
              </div>}
              </>
            )}

            {tab === "Flats & Dues" && (
              <>
                {!dSub && canAny("flats.read.all", "flats.read.own") && <div className="card">
                  <h2>Flat Registry</h2>
                  <p className="sub">Ownership, occupants/tenants, vacancy status and parking passes for every flat — straight from the founder's idea.</p>
                  {admin && <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createFlat({ ...fForm, parking: fForm.parking || `P-${fForm.flat}` })).then(() => setFForm({ flat: "", config: "2 BHK", owner: "", ownerPhone: "", occupantType: "Owner", tenant: "-", status: "Owner Occupied", parking: "" })); }}>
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
                  </form>}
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
                </div>}

                {can("dues.read.all") && (!dSub || dSub === "maintenance-rates") && <div className="card" id="maintenance-rates">
                  <h2>Maintenance rates</h2>
                  <p className="sub">Monthly maintenance for each social category. A flat takes the category of its block (set under Flats setup).</p>
                  <MaintenanceRates canEdit={can("dues.manage")} onError={setError} onChanged={() => api.dues().then(setDues).catch(() => {})} />
                </div>}

                {canAny("dues.read.all", "dues.read.own") && (!dSub || dSub === "dues-list") && <div className="card" id="dues-list">
                  <h2>Dues</h2>
                  <p className="sub">Unpaid dues for the flats. Mark a due paid to issue its receipt — it then moves to Receipts.</p>
                  <div className="dues-bar">
                    <span><b>{inr(pendingAmount)}</b> pending ({unpaidDues.length} dues)</span>
                  </div>
                  {admin && <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createDue({ ...dForm, amount: Number(dForm.amount) })).then(() => setDForm({ flat: "", resident: "", amount: "", month: "Dec 2026", dueDate: "" })); }}>
                    <input placeholder="Flat no. *" required value={dForm.flat} onChange={e => setDForm({ ...dForm, flat: e.target.value })} />
                    <input placeholder="Resident / owner name" value={dForm.resident} onChange={e => setDForm({ ...dForm, resident: e.target.value })} />
                    <input placeholder="Amount ₹ *" required type="number" min="1" value={dForm.amount} onChange={e => setDForm({ ...dForm, amount: e.target.value })} />
                    <input placeholder="Month" value={dForm.month} onChange={e => setDForm({ ...dForm, month: e.target.value })} />
                    <input type="date" title="Pay-by date *" aria-label="Pay-by date" required value={dForm.dueDate} onChange={e => setDForm({ ...dForm, dueDate: e.target.value })} />
                    <button className="btn" type="submit">Record due</button>
                  </form>}
                  <input type="search" className="dues-search" placeholder="Search dues by flat, name, month or status" aria-label="Search dues"
                    value={duesQuery} onChange={e => setDuesQuery(e.target.value)} />
                  {unpaidDues.length > 0 && <div className="meta" style={{ margin: "6px 0 10px" }}>
                    {duesTerm ? `${duesMatched.length} matching` : `Latest ${Math.min(DUES_SHOWN, unpaidDues.length)} of ${unpaidDues.length}`}{duesMatched.length > DUES_SHOWN ? ` · showing ${DUES_SHOWN} — search to find others` : ""}
                  </div>}
                  {duesShown.map(d => (
                    <div className="item" key={d.id}>
                      <div className="item-head">
                        <h3>Flat {d.flat} — {inr(d.amount)} <span className="meta">· {d.month}</span></h3>
                        <span className={pillClass(d.status)}>{d.status}</span>
                      </div>
                      {Number(d.penalty) > 0 && <div className="meta" style={{ color: "#b42318" }}>Penalty {inr(d.penalty)} so far · payable {inr(d.payable)}</div>}
                      <div className="meta">
                        {d.resident || "Resident"} · Reminder due
                      </div>
                      <div className="actions">
                        {!admin && <button className="btn small" onClick={() => startPayment([{ ...d, amount: d.payable ?? d.amount }]).then(err => err && setError(err)).catch(e => setError(e.message))}>Pay now {inr(d.payable ?? d.amount)}</button>}
                        {admin && (
                          <>
                            <button className="btn small" onClick={() => act(() => api.updateDue(d.id, { status: "Paid" }))}>Mark paid → issue receipt</button>
                            <RecordPayment due={d} onError={setError} onChanged={() => api.dues().then(setDues).catch(() => {})} />
                            <button className="btn small secondary" onClick={async () => { const ok = await copyText(reminderText(d, stats?.society?.name)); setError(ok ? "" : "Could not copy automatically — select the text from the reminder manually."); setReminded(d.id); }}>{reminded === d.id ? "Reminder copied ✓" : "Copy reminder message"}</button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  {unpaidDues.length === 0 && <div className="empty">No unpaid dues.</div>}
                  {unpaidDues.length > 0 && duesMatched.length === 0 && <div className="empty">No dues match “{duesQuery}”.</div>}
                </div>}

                {canAny("dues.read.all", "dues.read.own") && (!dSub || dSub === "receipts") && <div className="card" id="receipts">
                  <h2>Receipts</h2>
                  <p className="sub">Dues paid in full, with their receipt numbers. Print any receipt again.</p>
                  <div className="dues-bar">
                    <span><b>{inr(collectedAmount)}</b> collected ({paidDues.length} receipts)</span>
                  </div>
                  <input type="search" className="dues-search" placeholder="Search receipts by flat, name, month or receipt no." aria-label="Search receipts"
                    value={receiptsQuery} onChange={e => setReceiptsQuery(e.target.value)} />
                  {paidDues.length > 0 && <div className="meta" style={{ margin: "6px 0 10px" }}>
                    {receiptsTerm ? `${receiptsMatched.length} matching` : `Latest ${Math.min(DUES_SHOWN, paidDues.length)} of ${paidDues.length}`}{receiptsMatched.length > DUES_SHOWN ? ` · showing ${DUES_SHOWN} — search to find others` : ""}
                  </div>}
                  {receiptsShown.map(d => (
                    <div className="item" key={d.id}>
                      <div className="item-head">
                        <h3>Flat {d.flat} — {inr(d.amount)} <span className="meta">· {d.month}</span></h3>
                        <span className={pillClass(d.status)}>{d.status}</span>
                      </div>
                      {Number(d.penalty) > 0 && <div className="meta" style={{ color: "#b42318" }}>Penalty {inr(d.penalty)} so far · payable {inr(d.payable)}</div>}
                      <div className="meta">
                        {d.resident || "Resident"} · 🧾 Receipt <b>{d.receiptNo}</b> · Paid {fmtDate(d.paidAt)}
                      </div>
                      <div className="actions">
                        {d.receiptNo && (
                          <button className="btn small secondary" onClick={() => { if (!openReceipt(d, stats?.society?.name)) setError("Allow pop-ups for this site to print the receipt."); }}>🖨️ Print receipt {d.receiptNo}</button>
                        )}
                      </div>
                    </div>
                  ))}
                  {paidDues.length === 0 && <div className="empty">No receipts yet.</div>}
                  {paidDues.length > 0 && receiptsMatched.length === 0 && <div className="empty">No receipts match “{receiptsQuery}”.</div>}
                </div>}

                {admin && (!dSub || dSub === "export-csv") && <div className="card" id="export-csv">
                  <h2>Export CSV</h2>
                  <p className="sub">Download every due and its status as a CSV file for the accounts team.</p>
                  <button type="button" className="btn small secondary" disabled={dues.length === 0} onClick={() => downloadCsv(dues)}>⬇ Export CSV for accounts</button>
                </div>}

                {!dSub && <ComingSoon name="Suggestion box" />}
                {false && can("suggestions.read") && <div className="card">
                  <h2>Suggestion Box</h2>
                  <p className="sub">Ideas from owners &amp; tenants — post with your name, or anonymously.</p>
                  {can("suggestions.create") && <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createSuggestion(sgForm)).then(() => setSgForm({ ...sgForm, title: "" })); }}>
                    <input className="full" placeholder="Your suggestion *" required value={sgForm.title} onChange={e => setSgForm({ ...sgForm, title: e.target.value })} />
                    {admin && <input placeholder="Name shown (committee only)" disabled={sgForm.anonymous} value={sgForm.by} onChange={e => setSgForm({ ...sgForm, by: e.target.value })} />}
                    <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                      <input type="checkbox" checked={sgForm.anonymous} onChange={e => setSgForm({ ...sgForm, anonymous: e.target.checked })} /> Post anonymously
                    </label>
                    <button className="btn" type="submit">Add suggestion</button>
                  </form>}
                  {suggestions.map(s => (
                    <div className="item" key={s.id}>
                      <div className="item-head"><h3>{s.title}</h3><span className={pillClass(s.status)}>{s.status}</span></div>
                      <div className="meta">{s.by} · {fmtDate(s.createdAt)}</div>
                      {can("suggestions.update") && s.status === "Open" && (
                        <div className="actions"><button className="btn small" onClick={() => act(() => api.updateSuggestion(s.id, { status: "Under review" }))}>Mark under review</button></div>
                      )}
                    </div>
                  ))}
                  {suggestions.length === 0 && <div className="empty">No suggestions yet.</div>}
                </div>}

                {!dSub && <ComingSoon name="Prepaid electricity meters" />}
                {false && canAny("meters.read.all", "meters.read.own") && <div className="card">
                  <h2>⚡ Prepaid Electricity Meters — Delhi Pilot</h2>
                  <p className="sub">Pay <b>before</b> use — no overdues, no hassle (esp. owner ↔ tenant). Recharge adds balance; “usage” deducts it, like a real prepaid meter wallet. Low balance under ₹300 is flagged for a reminder. Pilot city: <b>Delhi</b> (founder decision) — production would integrate with the Delhi DISCOM/smart-meter system.</p>
                  {can("meters.manage") && <form className="form" onSubmit={e => { e.preventDefault(); act(() => api.createMeter({ ...mForm, balance: Number(mForm.balance || 0) })).then(() => setMForm({ flat: "", holder: "", balance: "" })); }}>
                    <input placeholder="Flat no. *" required value={mForm.flat} onChange={e => setMForm({ ...mForm, flat: e.target.value })} />
                    <input placeholder="Holder (owner/tenant)" value={mForm.holder} onChange={e => setMForm({ ...mForm, holder: e.target.value })} />
                    <input placeholder="Opening recharge ₹" type="number" min="0" value={mForm.balance} onChange={e => setMForm({ ...mForm, balance: e.target.value })} />
                    <button className="btn" type="submit">Add prepaid meter</button>
                  </form>}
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
                          {canAny("meters.recharge.own", "meters.manage") && <button className="btn small" onClick={() => act(() => api.updateMeter(m.id, { action: "recharge", amount: 500 }))}>Recharge ₹500</button>}
                          {can("meters.manage") && <button className="btn small amber" onClick={() => act(() => api.updateMeter(m.id, { action: "deduct", amount: 120 }))}>Deduct ₹120 usage (demo)</button>}
                        </div>
                      )}
                    </div>
                  ))}
                  {meters.length === 0 && <div className="empty">No meters yet.</div>}
                </div>}
              </>
            )}
          </>
        )}

        {tab === "Approvals" && can("users.manage") && <Approvals me={user} onError={setError} />}
        {tab === "Request changes" && can("society.request") && <SocietyRequests me={user} onError={setError} view="details" />}
        {tab === "Office-bearers" && can("society.request") && <SocietyRequests me={user} onError={setError} view="office" />}
        {tab === "Pending requests" && can("society.approve") && <SocietyRequests me={user} onError={setError} view="pending" />}
        {tab === "Users & Roles" && admin && <UsersRoles users={users} onChanged={loadAll} onError={setError} me={user} />}
        {tab === "Add user" && admin && <AddUser onChanged={loadAll} onError={setError} me={user} />}
        {tab === "Flats setup" && can("flats.manage") && <FlatSetup onError={setError} />}
        {tab === "Societies" && can("societies.manage") && <SocietiesDashboard onError={setError} view={target.anchor === "add-society" ? "add" : "list"} />}
        {tab === "Societies" && can("societies.manage") && <PlatformCharge onError={setError} />}
        {tab === "Overview" && can("dashboard.overview") && <TopOfficialDashboard onError={setError} />}

        <footer className="app-footer">
          <span>© {new Date().getFullYear()} RWA Sewa</span>
          <nav aria-label="Footer">
            <a href="/privacy.html">Privacy</a>
            <a href="/contact.html">Contact</a>
            <a href="/sitemap.html">Sitemap</a>
          </nav>
        </footer>
      </main>
      </div>
    </>
  );
}
