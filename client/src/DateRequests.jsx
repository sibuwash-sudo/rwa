import { useEffect, useState } from "react";
import { api } from "./api.js";

// Committee: date-change requests from members. Nothing changes on the flat until the committee approves.
const dayText = (iso) => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Not recorded yet";
export default function DateRequests({ onError }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState("");
  const load = () => api.dateRequests().then(setList).catch(e => onError(e.message));
  useEffect(() => { load(); }, []);
  const act = async (r, decision) => {
    setBusy(r.id);
    try { if (decision === "approve") await api.approveDateRequest(r.id); else await api.rejectDateRequest(r.id); await load(); }
    catch (e) { onError(e.message); } finally { setBusy(""); }
  };
  return (
    <div className="card">
      <h2>Date change requests</h2>
      <p className="sub">Members asking to change a flat's allotment or possession date. Approve to apply the new dates; reject to keep the current ones.</p>
      {list === null && <div className="empty">Loading…</div>}
      {list && list.length === 0 && <div className="empty">No date change is waiting.</div>}
      {list && list.map(r => (
        <div className="item" key={r.id}>
          <div className="item-head"><h3>{r.name} · Flat {r.flat}</h3></div>
          <div className="meta">Now: allotment {dayText(r.current.allotmentDate)} · possession {dayText(r.current.possessionDate)}</div>
          <div className="meta"><b>Requested:</b> allotment {dayText(r.requested.allotmentDate)} · possession {dayText(r.requested.possessionDate)}</div>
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
