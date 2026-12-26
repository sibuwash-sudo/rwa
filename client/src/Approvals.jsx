import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import OwnerInvites from "./OwnerInvites.jsx";
import OwnerRecords from "./OwnerRecords.jsx";
import PropertyRequests from "./PropertyRequests.jsx";

// Committee approvals: people who signed up with Google wait here until a committee member
// gives them a role (and flat), which also marks them verified. The server enforces users.manage.
const REFRESH_MS = 15000;
const ROLE_OPTIONS = [
  { id: "owner", label: "Flat owner" },
  { id: "tenant", label: "Tenant" },
  { id: "manager", label: "Manager of a flat" },
  { id: "service_provider", label: "Service provider" },
  { id: "gig_worker", label: "Guard / gig worker" },
  { id: "rwa_admin", label: "RWA committee & office" },
  { id: "secretary", label: "Secretary (permissions set by super admin)" },
];
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");

function PendingCard({ person, isSuper, onDone, onError }) {
  const claim = person.claim;
  const ownerClaim = claim?.kind === "owner";
  const [role, setRole] = useState(ownerClaim ? "owner" : claim?.kind === "manager" ? "manager" : "");
  const [flat, setFlat] = useState(claim?.flat || "");
  const [busy, setBusy] = useState(false);
  const needsFlat = role === "owner" || role === "tenant" || role === "manager";
  const options = isSuper ? [...ROLE_OPTIONS, { id: "super_admin", label: "Super admin (top official)" }] : ROLE_OPTIONS;

  const approve = async () => {
    setBusy(true);
    try { await api.approveUser(person.id, { role, flat: needsFlat ? flat : "" }); onDone(`${person.name} is approved.`); }
    catch (e) { onError(e.message); } finally { setBusy(false); }
  };
  const reject = async () => {
    if (!window.confirm(`Reject ${person.name}? Their login will be disabled. You can re-enable it later on Users & Roles.`)) return;
    setBusy(true);
    try { await api.rejectUser(person.id); onDone(`${person.name} is rejected.`); }
    catch (e) { onError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="item">
      <div className="item-head">
        <h3>{person.name} <span className="pill med">Waiting</span></h3>
        <span className="meta">Requested {fmt(person.requestedAt)}</span>
      </div>
      <div className="meta">{[person.email, person.phone && `Mobile ${person.phone}`, person.flat && !claim && `Flat typed at sign-up: ${person.flat} (not attached)`].filter(Boolean).join(" · ") || "No details given"}</div>
      {ownerClaim && !claim.fromFamily && <div className="meta"><b>Says they own flat {claim.flat}</b> · {claim.occupancy}. Check the flat is theirs, then approve. A flat can have only one owner account.</div>}
      {ownerClaim && claim.fromFamily && <div className="meta"><b>Family member of flat {claim.flat}</b>, which has no owner account yet · {claim.occupancy}. Approving makes them the flat's owner.</div>}
      {claim && claim.kind === "family" && <div className="meta">Family member claim for flat {claim.flat}. The owner's account decides this one.</div>}
      {claim && claim.kind === "manager" && <div className="meta"><b>Manager of flat {claim.flat}</b>. Approve only if the owner has asked for this person to look after the flat.</div>}
      <div className="actions" style={{ marginTop: 10 }}>
        <select value={role} onChange={e => setRole(e.target.value)} aria-label="Role to give">
          <option value="">Choose a role…</option>
          {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        {needsFlat && <input placeholder="Flat (e.g. A-103) *" value={flat} readOnly={!!claim} onChange={e => setFlat(e.target.value)} />}
        <button className="btn small" disabled={busy || !role || (needsFlat && !flat.trim())} onClick={approve}>Approve ✓</button>
        <button className="btn small secondary" disabled={busy} onClick={reject}>Reject</button>
      </div>
    </div>
  );
}

export default function Approvals({ me, onError }) {
  const [list, setList] = useState(null);
  const [waitingTotal, setWaitingTotal] = useState(null);
  const [history, setHistory] = useState(null);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [msg, setMsg] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const failing = useRef(false);
  const queryRef = useRef("");
  const isSuper = me?.role === "super_admin";

  // Reads the current search term, so the refresh timer and focus refresh keep the same search.
  const load = () => {
    const q = queryRef.current;
    return Promise.all([api.approvals(q), api.approvalHistory(q)])
      .then(([a, h]) => {
        failing.current = false;
        setList(a.pending); setWaitingTotal(a.count);
        setHistory(h.history); setHistoryTotal(h.total);
        setUpdatedAt(new Date());
      })
      .catch(e => { if (!failing.current) onError(e.message); failing.current = true; });
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    window.addEventListener("focus", load);
    return () => { clearInterval(timer); window.removeEventListener("focus", load); };
  }, []);

  // Search: wait a moment after typing, then ask the server.
  useEffect(() => {
    const t = setTimeout(() => { queryRef.current = query.trim(); load(); }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const done = (text) => { setMsg(text); load(); };
  const searching = query.trim() !== "";

  return (
    <>
      <div className="card">
        <div className="item-head">
          <h2>Approvals</h2>
          <span className={waitingTotal ? "pill med" : "pill done"}>{waitingTotal === null ? "…" : `${waitingTotal} waiting`}</span>
        </div>
        <p className="sub">New people who sign up with Google wait here. Check who they are, give them a role (and flat for owners and tenants), and approve. Approving also marks them verified. Updated {updatedAt ? updatedAt.toLocaleTimeString("en-IN") : "—"}, refreshes every 15 seconds.</p>
        <div className="user-search">
          <input type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Search by name, email, mobile number, flat, role or who approved"
            aria-label="Search approvals" />
        </div>
        {msg && <p className="sub" style={{ color: "var(--teal-dark)" }}>{msg}</p>}
        {list === null && <div className="empty">Loading…</div>}
        {list && list.map(p => <PendingCard key={p.id} person={p} isSuper={isSuper} onDone={done} onError={onError} />)}
        {list && list.length === 0 && <div className="empty">{searching ? `Nobody waiting matches "${query.trim()}".` : "Nobody is waiting for approval."}</div>}
      </div>

      <OwnerInvites onError={onError} />
      <OwnerRecords onError={onError} />
      <PropertyRequests onError={onError} />

      <div className="card">
        <div className="item-head">
          <h2>Approval history</h2>
          <span className="pill">{history ? (searching ? `${historyTotal} matching` : `${historyTotal} decided`) : "…"}</span>
        </div>
        <p className="sub">Everyone the committee has approved or rejected, newest first. Use the search above to find someone.</p>
        {history === null && <div className="empty">Loading…</div>}
        {history && history.map(h => (
          <div className="item" key={h.id}>
            <div className="item-head">
              <h3>{h.name} <span className="meta">· @{h.username}</span></h3>
              <span className={h.decision === "approved" ? "pill done" : "pill high"}>{h.decision === "approved" ? "Approved" : "Rejected"}</span>
            </div>
            <div className="meta">
              {[h.roleLabel, h.flat && `Flat ${h.flat}`, h.email, h.phone && `Mobile ${h.phone}`].filter(Boolean).join(" · ")}
            </div>
            <div className="meta">{h.decision === "approved" ? "Approved" : "Rejected"} by @{h.by || "—"} on {fmt(h.at)}</div>
          </div>
        ))}
        {history && history.length === 0 && <div className="empty">{searching ? `No decision matches "${query.trim()}".` : "No approvals or rejections yet."}</div>}
      </div>
    </>
  );
}
