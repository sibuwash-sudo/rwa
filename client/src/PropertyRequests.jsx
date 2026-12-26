import { useEffect, useState } from "react";
import { api } from "./api.js";

// Committee: add-property requests from members. Approve adds the flat to that member's account.
const KIND = { owner: "Owner", family: "Family member", tenant: "Tenant", manager: "Manager" };
export default function PropertyRequests({ onError }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState("");
  const load = () => api.propertyRequests().then(setList).catch(e => onError(e.message));
  useEffect(() => { load(); }, []);
  const act = async (r, decision) => {
    setBusy(r.id);
    try { if (decision === "approve") await api.approveProperty(r.id); else await api.rejectProperty(r.id); await load(); }
    catch (e) { onError(e.message); } finally { setBusy(""); }
  };
  return (
    <div className="card">
      <h2>Add-property requests</h2>
      <p className="sub">Members who want a flat added to their account. Check the flat is theirs, then approve.</p>
      {list === null && <div className="empty">Loading…</div>}
      {list && list.length === 0 && <div className="empty">No request is waiting.</div>}
      {list && list.map(r => (
        <div className="item" key={r.id}>
          <div className="item-head"><h3>{r.name} · Flat {r.flat}</h3><span className="pill med">{KIND[r.kind] || r.kind}</span></div>
          {r.occupancy && <div className="meta">{r.occupancy}</div>}
          {r.remindedAt && <div className="meta" style={{ color: "var(--teal-dark)" }}>Member reminded you on {new Date(r.remindedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</div>}
          <div className="actions" style={{ marginTop: 8 }}>
            <button className="btn small" disabled={busy === r.id} onClick={() => act(r, "approve")}>Approve ✓</button>
            <button className="btn small secondary" disabled={busy === r.id} onClick={() => act(r, "reject")}>Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}
