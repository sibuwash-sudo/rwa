import { useEffect, useState } from "react";
import { api } from "./api.js";

// Monthly maintenance for each social category. A flat's amount comes from its block's category.
// Dues for the month are created automatically; the button creates them now (it does not double-bill).
const CATEGORIES = ["EWS", "LIG", "MIG", "HIG", "Commercial", "Other"];
export default function MaintenanceRates({ canEdit, onError, onChanged }) {
  const [form, setForm] = useState(null);
  const [upi, setUpi] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.maintenanceRates().then(d => { setForm(Object.fromEntries(CATEGORIES.map(c => [c, d.rates[c] ?? ""]))); setUpi(d.upiId || ""); }).catch(e => onError(e.message));
  }, []);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setSaved("");
    try {
      const d = await api.saveMaintenanceRates(form, upi.trim());
      setForm(Object.fromEntries(CATEGORIES.map(c => [c, d.rates[c] ?? ""])));
      setUpi(d.upiId || "");
      setSaved("Saved. New dues will use these amounts.");
    } catch (err) { onError(err.message); } finally { setBusy(false); }
  };
  const runNow = async () => {
    setBusy(true); setSaved("");
    try {
      const d = await api.runMonthlyDues();
      setSaved(`${d.created} due(s) created for ${d.month}.`);
      onChanged?.();
    } catch (err) { onError(err.message); } finally { setBusy(false); }
  };
  if (!form) return <div className="empty">Loading maintenance rates…</div>;
  return (
    <form className="form" onSubmit={save} style={{ marginBottom: 14 }}>
      <div className="full"><b>Monthly maintenance by category (₹)</b></div>
      {CATEGORIES.map(c => (
        <label key={c}>{c}
          <input type="number" min="0" step="1" inputMode="numeric" disabled={!canEdit} value={form[c]} placeholder="Not set"
            onChange={e => setForm({ ...form, [c]: e.target.value })} />
        </label>
      ))}
      <label className="full">UPI ID for payments (owners pay to this)
        <input type="text" disabled={!canEdit} value={upi} placeholder="e.g. society@sbi" onChange={e => setUpi(e.target.value)} />
      </label>
      {canEdit && (
        <div className="full actions">
          <button className="btn small" type="submit" disabled={busy}>Save rates</button>
          <button className="btn small secondary" type="button" disabled={busy} onClick={runNow}>Create this month’s dues now</button>
        </div>
      )}
      {saved && <div className="full sub" style={{ color: "var(--teal-dark)" }}>{saved}</div>}
    </form>
  );
}
