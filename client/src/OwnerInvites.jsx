import { useEffect, useState } from "react";
import { api } from "./api.js";

// Committee: invite a flat owner. The invite works only for the Google account with the invited email.
// When the owner accepts, their mobile and email (as entered here) are approved at once.
const OCC = [["self", "Lived in by the owner"], ["rented", "Rented out"], ["vacant", "Kept empty"]];
const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const EMPTY = { flat: "", name: "", email: "", phone: "", occupancy: "" };

export default function OwnerInvites({ onError }) {
  const [form, setForm] = useState(EMPTY);
  const [list, setList] = useState(null);
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api.invites().then(setList).catch(e => onError(e.message));
  useEffect(() => { load(); }, []);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true); setMade(null);
    try { setMade(await api.createInvite(form)); setForm(EMPTY); await load(); }
    catch (err) { onError(err.message); } finally { setBusy(false); }
  };
  const revoke = async (i) => {
    if (!window.confirm(`Cancel the invitation for flat ${i.flat}?`)) return;
    try { await api.revokeInvite(i.id); await load(); } catch (err) { onError(err.message); }
  };

  return (
    <div className="card">
      <h2>Invite a flat owner</h2>
      <p className="sub">Send the owner this link. They sign in with Google using the same email you enter here. Their mobile and email are approved as entered. The link works once and expires in 14 days.</p>
      <form className="form" onSubmit={send}>
        <input placeholder="Flat (e.g. D-1101) *" required value={form.flat} onChange={e => setForm({ ...form, flat: e.target.value })} />
        <input placeholder="Owner's full name *" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        <input type="email" placeholder="Owner's Gmail address *" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        <input inputMode="tel" placeholder="Owner's 10-digit mobile *" required value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
        <select required value={form.occupancy} onChange={e => setForm({ ...form, occupancy: e.target.value })} aria-label="Occupancy">
          <option value="">Is the flat…</option>
          {OCC.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn small" type="submit" disabled={busy}>{busy ? "Creating…" : "Create invitation link"}</button>
      </form>
      {made && (
        <div className="item" style={{ marginTop: 12 }}>
          <div className="meta">Copy this link and send it to the owner. It expires {fmt(made.expiresAt)}.</div>
          <div className="item-head"><input readOnly value={made.link} onFocus={e => e.target.select()} aria-label="Invitation link" /></div>
        </div>
      )}
      <h3 style={{ marginTop: 18 }}>Invitations</h3>
      {list === null && <div className="empty">Loading…</div>}
      {list && list.length === 0 && <div className="empty">No invitations yet.</div>}
      {list && list.map(i => (
        <div className="item" key={i.id}>
          <div className="item-head">
            <h3>Flat {i.flat} · {i.name}</h3>
            <span className="pill">{i.status === "sent" ? "Waiting" : i.status === "accepted" ? "Accepted" : i.status === "expired" ? "Expired" : "Cancelled"}</span>
          </div>
          <div className="meta">{[i.email, i.phone && `Mobile ${i.phone}`, `Sent ${fmt(i.createdAt)} by ${i.createdBy}`, i.acceptedAt && `Accepted ${fmt(i.acceptedAt)}`].filter(Boolean).join(" · ")}</div>
          {i.status === "sent" && <div className="actions" style={{ marginTop: 8 }}>
            {i.link && <button className="btn small secondary" onClick={() => navigator.clipboard?.writeText(i.link)}>Copy link</button>}
            <button className="btn small secondary" onClick={() => revoke(i)}>Cancel invitation</button>
          </div>}
        </div>
      ))}
    </div>
  );
}
