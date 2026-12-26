import { useEffect, useState } from "react";
import { api } from "./api.js";
import FlatClaimFields, { claimReady, flatInfo, CLAIM_KINDS } from "./FlatClaimFields.jsx";

// Shown to a signed-in member who is still waiting. They name their flat from the list.
// The flat is attached only after the society approves.
const OWNER_KINDS = CLAIM_KINDS.filter(([v]) => v !== "none");

export default function ClaimFlatCard({ onError }) {
  const [flats, setFlats] = useState(null);
  const [form, setForm] = useState({ kind: "", flat: "", occupancy: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api.claimFlats().then(d => setFlats(d.flats || [])).catch(e => { setFlats([]); onError(e.message); });
  }, []);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await api.submitClaim(form);
      const info = flatInfo(flats || [], form.flat);
      setMsg(form.kind === "family" && info?.hasOwner
        ? `Sent. The owner of flat ${info.flat} will approve you.`
        : `Sent. The RWA office will check your answer and attach flat ${form.flat} after approval.`);
    } catch (err) { onError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="card">
      <h2>Tell us your flat</h2>
      <p className="sub">The RWA office attaches your flat only after it checks and approves you. Pick your flat number from the list.</p>
      {msg && <p className="sub" style={{ color: "var(--teal-dark)" }}>{msg}</p>}
      {flats === null ? <div className="empty">Loading…</div> : (
        <form onSubmit={send}>
          <FlatClaimFields value={form} onChange={p => setForm(f => ({ ...f, ...p }))} flats={flats} kinds={OWNER_KINDS} />
          <button className="btn small" type="submit" disabled={busy || !claimReady(form, flats)}>{busy ? "Sending…" : "Send"}</button>
        </form>
      )}
    </div>
  );
}
