import { useEffect, useState } from "react";
import { api } from "./api.js";

// Committee: ask for changes to the society's details and office-bearers. Nothing changes until the super admin
// approves. Super admin: approve or reject the pending requests here. The server enforces every permission.
const TITLES = ["Chairman", "President", "Secretary", "Treasurer", "Member"];
const KIND = { details: "Society details", add_office_bearer: "New office-bearer", end_office_bearer: "End of tenure" };
const STATUS = { pending: ["Pending", "pill open"], approved: ["Approved", "pill done"], rejected: ["Rejected", "pill high"] };
const DETAIL_FIELDS = [
  ["name", "Society name"], ["type", "Type"], ["area", "Area"], ["city", "City"], ["towers", "Towers"], ["flats", "Flats"],
  ["yearBuilt", "Year built"], ["registrationNo", "Society registration no."], ["rwaRegistrationNo", "RWA registration no."], ["gstNo", "GST number (GSTIN)"],
  ["addressLine", "Address line"], ["locality", "Locality"], ["state", "State"], ["pincode", "Pincode"], ["landmark", "Landmark"],
  ["nearestMetro", "Nearest metro"], ["latitude", "Latitude"], ["longitude", "Longitude"], ["maintenanceMonthly", "Maintenance per month (₹)"],
  ["officePhone", "Office phone"], ["officeEmail", "Office email"], ["website", "Website"], ["notes", "Notes"],
];
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");
const str = (v) => (v === null || v === undefined ? "" : String(v));

function summary(r) {
  if (r.kind === "details") return Object.entries(r.payload.changes).map(([k, v]) => `${DETAIL_FIELDS.find(f => f[0] === k)?.[1] || k}: ${Array.isArray(v) ? v.join(", ") || "none" : str(v) || "—"}`).join(" · ");
  if (r.kind === "add_office_bearer") { const c = r.payload.chairperson; return `${c.title} ${c.name} · tenure from ${c.tenureStart}${c.tenureEnd ? ` to ${c.tenureEnd}` : ""}${c.userId ? " · gets committee access" : ""}`; }
  return `Tenure ends ${r.payload.endDate} · access removed unless they hold another current post`;
}

// view: "details" (Request changes), "office" (Office-bearers) or "pending" (super admin queue).
// Each view shows only its own requests, so the two topics stay apart.
const DETAILS_KINDS = ["details"];
const OFFICE_KINDS = ["add_office_bearer", "end_office_bearer"];

export default function SocietyRequests({ me, onError, view }) {
  const [ctx, setCtx] = useState(null);
  const [requests, setRequests] = useState(null);
  const [msg, setMsg] = useState("");
  const [detail, setDetail] = useState({});
  const [detailReason, setDetailReason] = useState("");
  const [newRep, setNewRep] = useState({ title: "President", name: "", phone: "", email: "", tenureStart: "", tenureEnd: "", username: "" });
  const [newRepReason, setNewRepReason] = useState("");
  const [endDates, setEndDates] = useState({});
  const [sending, setSending] = useState(false);
  const isSuper = me?.role === "super_admin";

  const load = () => {
    api.socRequestContext().then(setCtx).catch(e => onError(e.message));
    api.socRequests().then(setRequests).catch(e => onError(e.message));
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!ctx?.society) return;
    const d = {}; for (const [k] of DETAIL_FIELDS) d[k] = Array.isArray(ctx.society[k]) ? ctx.society[k].join(", ") : str(ctx.society[k]);
    setDetail(d);
  }, [ctx]);

  const run = async (fn, ok) => {
    if (sending) return;
    setMsg(""); setSending(true);
    try { await fn(); setMsg(ok); load(); } catch (e) { onError(e.message); } finally { setSending(false); }
  };

  const pending = (requests || []).filter(r => r.status === "pending");
  const others = (requests || []).filter(r => r.status !== "pending");

  const submitDetails = (e) => {
    e.preventDefault();
    // Only the fields that differ from what is stored are sent.
    const changes = {};
    for (const [k] of DETAIL_FIELDS) {
      const before = Array.isArray(ctx.society[k]) ? ctx.society[k].join(", ") : str(ctx.society[k]);
      if (str(detail[k]) !== before) changes[k] = detail[k];
    }
    if (sending) return;
    if (Object.keys(changes).length === 0) return onError("Change at least one detail first.");
    run(async () => { await api.createSocRequest({ kind: "details", reason: detailReason, changes }); setDetailReason(""); }, "Request sent to the super admin for approval.");
  };
  const submitNewRep = (e) => {
    e.preventDefault();
    run(async () => {
      await api.createSocRequest({ kind: "add_office_bearer", reason: newRepReason, chairperson: newRep });
      setNewRep({ title: "President", name: "", phone: "", email: "", tenureStart: "", tenureEnd: "", username: "" }); setNewRepReason("");
    }, "New office-bearer request sent for approval.");
  };
  const requestEnd = (cp) => {
    const endDate = endDates[cp.id];
    if (!endDate) return onError("Pick the date the tenure ends.");
    run(() => api.createSocRequest({ kind: "end_office_bearer", chairpersonId: cp.id, endDate, reason: "" }), `Request to end ${cp.name}'s tenure sent for approval.`);
  };
  const approve = (r) => run(() => api.approveSocRequest(r.id), "Approved and applied.");
  const reject = (r) => {
    const note = window.prompt("Reason for rejecting (optional):", "") ?? null;
    if (note === null) return;
    run(() => api.rejectSocRequest(r.id, note), "Request rejected.");
  };

  if (!ctx) return <div className="card"><div className="empty">Loading…</div></div>;

  const kinds = view === "details" ? DETAILS_KINDS : OFFICE_KINDS;
  const mine = (requests || []).filter(r => kinds.includes(r.kind));
  const history = (list, title) => (
    <div className="card">
      <h2>{title}</h2>
      {list.length === 0 && <div className="empty">No requests yet.</div>}
      {list.slice(0, 20).map(r => (
        <div className="item" key={r.id}>
          <div className="item-head">
            <h3>{KIND[r.kind]} <span className={STATUS[r.status]?.[1] || "pill"}>{STATUS[r.status]?.[0] || r.status}</span></h3>
            <span className="meta">{fmt(r.createdAt)}</span>
          </div>
          <div className="meta">{summary(r)}</div>
        </div>
      ))}
    </div>
  );

  return (
    <>
      {msg && <div className="card"><p className="sub" style={{ margin: 0, color: "var(--teal-dark)" }}>{msg}</p></div>}

      {view === "pending" && (
        <>
          <div className="card">
            <h2>Pending approval <span className={pending.length ? "pill med" : "pill done"}>{pending.length}</span></h2>
            <p className="sub">Nothing changes until you approve. Approving applies the change to the society.</p>
            {pending.length === 0 && <div className="empty">No requests waiting.</div>}
            {pending.map(r => (
              <div className="item" key={r.id}>
                <div className="item-head">
                  <h3>{KIND[r.kind]} <span className="meta">· from {r.requestedByName || r.requestedBy}</span></h3>
                  <span className="meta">{fmt(r.createdAt)}</span>
                </div>
                <div className="meta">{summary(r)}</div>
                {r.reason && <div className="meta">Reason: {r.reason}</div>}
                <div className="actions">
                  <button className="btn small" onClick={() => approve(r)}>Approve ✓</button>
                  <button className="btn small secondary" onClick={() => reject(r)}>Reject</button>
                </div>
              </div>
            ))}
          </div>
          {history(others, "Decided requests")}
        </>
      )}

      {view === "details" && (
        <>
          <div className="card">
            <h2>Request changes to society details</h2>
            <p className="sub">Change what is wrong, for example the society name or a member detail. Only changed fields are sent.</p>
            <form className="form-stack" onSubmit={submitDetails}>
              <div className="field-grid">
                {DETAIL_FIELDS.map(([k, label]) => (
                  <label key={k} className={k === "notes" ? "wide" : ""}>{label}
                    {k === "notes"
                      ? <textarea rows={2} value={detail[k] ?? ""} onChange={e => setDetail({ ...detail, [k]: e.target.value })} />
                      : <input value={detail[k] ?? ""} onChange={e => setDetail({ ...detail, [k]: e.target.value })} />}
                  </label>
                ))}
                <label className="wide">Why this change? (shown to the super admin)<input value={detailReason} onChange={e => setDetailReason(e.target.value)} /></label>
              </div>
              <div><button className="btn" type="submit" disabled={sending}>{sending ? "Sending…" : "Send request"}</button></div>
            </form>
          </div>
          {history(mine, isSuper ? "Recent change requests" : "My change requests")}
        </>
      )}

      {view === "office" && (
        <>
          <div className="card">
            <h2>Office-bearers and tenure</h2>
            <p className="sub">Current and past office-bearers. Ending a tenure removes that person's committee access, unless they hold another current post.</p>
            {(ctx.officeBearers || []).length === 0 && <div className="empty">No office-bearers recorded yet.</div>}
            {(ctx.officeBearers || []).map(cp => (
              <div className="item" key={cp.id}>
                <div className="item-head">
                  <h3>{cp.name} <span className="meta">· {cp.title}</span></h3>
                  <span className={cp.current ? "pill done" : "pill"}>{cp.current ? "Current" : "Ended"}</span>
                </div>
                <div className="meta">Tenure {cp.tenureStart || "—"} to {cp.tenureEnd || "ongoing"}{cp.phone ? ` · Mobile ${cp.phone}` : ""}</div>
                {cp.current && (
                  <div className="actions">
                    <input type="date" value={endDates[cp.id] || ""} onChange={e => setEndDates({ ...endDates, [cp.id]: e.target.value })} aria-label="Tenure end date" />
                    <button className="btn small secondary" disabled={sending} onClick={() => requestEnd(cp)}>{sending ? "Sending…" : "Request end of tenure"}</button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="card">
            <h2>Add a newly elected representative</h2>
            <p className="sub">Sends a request to the super admin. The person gets committee access only after approval, and only if they have a login.</p>
            <form className="form-stack" onSubmit={submitNewRep}>
              <div className="field-grid">
                <label>Post<select value={newRep.title} onChange={e => setNewRep({ ...newRep, title: e.target.value })}>{TITLES.map(t => <option key={t}>{t}</option>)}</select></label>
                <label>Name *<input required value={newRep.name} onChange={e => setNewRep({ ...newRep, name: e.target.value })} /></label>
                <label>Mobile (10 digits)<input inputMode="numeric" value={newRep.phone} onChange={e => setNewRep({ ...newRep, phone: e.target.value })} /></label>
                <label>Email<input type="email" value={newRep.email} onChange={e => setNewRep({ ...newRep, email: e.target.value })} /></label>
                <label>Tenure starts *<input type="date" required value={newRep.tenureStart} onChange={e => setNewRep({ ...newRep, tenureStart: e.target.value })} /></label>
                <label>Tenure ends (if known)<input type="date" value={newRep.tenureEnd} onChange={e => setNewRep({ ...newRep, tenureEnd: e.target.value })} /></label>
                <label>Their login username (gives committee access)<input value={newRep.username} onChange={e => setNewRep({ ...newRep, username: e.target.value })} placeholder="They must sign up first" /></label>
                <label className="wide">Notes for the super admin<input value={newRepReason} onChange={e => setNewRepReason(e.target.value)} /></label>
              </div>
              <div><button className="btn" type="submit" disabled={sending}>{sending ? "Sending…" : "Send request"}</button></div>
            </form>
          </div>
          {history(mine, isSuper ? "Recent office-bearer requests" : "My office-bearer requests")}
        </>
      )}
    </>
  );
}
