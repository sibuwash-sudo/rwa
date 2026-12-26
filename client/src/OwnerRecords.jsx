import { useEffect, useState } from "react";
import { api } from "./api.js";

// Committee: owners approved but not yet shown their flat's records. Showing them opens the owner's records.
export default function OwnerRecords({ onError }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState("");
  const load = () => api.ownerRecordsPending().then(setList).catch(e => onError(e.message));
  useEffect(() => { load(); }, []);

  const show = async (p) => {
    setBusy(p.id);
    try { await api.showOwnerRecords(p.id); await load(); } catch (e) { onError(e.message); } finally { setBusy(""); }
  };

  return (
    <div className="card">
      <h2>Owners waiting for records</h2>
      <p className="sub">These owners are approved, but cannot see their flat's dues, complaints or visitors yet. Show the records once you have checked the flat.</p>
      {list === null && <div className="empty">Loading…</div>}
      {list && list.length === 0 && <div className="empty">No owner is waiting for records.</div>}
      {list && list.map(p => (
        <div className="item" key={p.id}>
          <div className="item-head"><h3>{p.name} · Flat {p.flat}</h3><span className="pill med">Records waiting</span></div>
          <div className="meta">{[p.email, p.phone && `Mobile ${p.phone}`].filter(Boolean).join(" · ")}</div>
          <div className="actions" style={{ marginTop: 8 }}>
            <button className="btn small" disabled={busy === p.id} onClick={() => show(p)}>{busy === p.id ? "Working…" : "Show records"}</button>
          </div>
        </div>
      ))}
    </div>
  );
}
