import { useEffect, useState } from "react";
import { api } from "./api.js";

// Owner's account only: family members who claim this flat wait here. The owner approves or rejects them.
// The server limits the list to this owner's flat.
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");

export default function FamilyRequests({ onError }) {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");

  const load = () => api.familyRequests().then(setData).catch(e => onError(e.message));
  useEffect(() => { load(); }, []);

  const act = async (r, decision) => {
    if (decision === "reject" && !window.confirm(`Reject ${r.name}? They will not be able to sign in for this flat.`)) return;
    setBusy(r.id); setMsg("");
    try {
      if (decision === "approve") await api.approveFamily(r.id); else await api.rejectFamily(r.id);
      setMsg(decision === "approve" ? `${r.name} is approved as a family member of your flat.` : `${r.name} is rejected.`);
      await load();
    } catch (e) { onError(e.message); } finally { setBusy(""); }
  };

  // Nothing waiting: the card is not shown (a message stays visible right after the last decision).
  if (data && data.requests.length === 0 && !msg) return null;
  return (
    <div className="card">
      <h2>Family member requests</h2>
      <p className="sub">Family members who want to join your flat wait here. Only you can approve them. Approved members see your flat's dues, notices, complaints, visitors and services.</p>
      {msg && <p className="sub" style={{ color: "var(--teal-dark)" }}>{msg}</p>}
      {data === null && <div className="empty">Loading…</div>}
      {data && data.requests.length === 0 && <div className="empty">No family member is waiting for your approval.</div>}
      {data && data.requests.map(r => (
        <div className="item" key={r.id}>
          <div className="item-head"><h3>{r.name}</h3><span className="meta">Requested {fmt(r.requestedAt)}</span></div>
          <div className="meta">{[r.email, r.phone && `Mobile ${r.phone}`].filter(Boolean).join(" · ")}</div>
          <div className="actions" style={{ marginTop: 10 }}>
            <button className="btn small" disabled={busy === r.id} onClick={() => act(r, "approve")}>{busy === r.id ? "Working…" : "Approve ✓"}</button>
            <button className="btn small secondary" disabled={busy === r.id} onClick={() => act(r, "reject")}>Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}
