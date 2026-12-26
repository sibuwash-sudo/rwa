import { useEffect, useState } from "react";
import { api } from "./api.js";

// Monthly maintenance, penalty and GST for each social category. A flat's amount comes from its block's category.
// Dues are issued on the 1st of each month and must be paid by the 15th; a penalty, if enabled, starts the day after.
const CATEGORIES = ["EWS", "LIG", "MIG", "HIG", "Commercial", "Other"];
const blankTerms = { penaltyOn: false, penaltyPct: "", penaltyMethod: "simple", penaltyPeriod: "month", gst: false };

function toForm(d) {
  return {
    rates: Object.fromEntries(CATEGORIES.map(c => [c, d.rates[c] ?? ""])),
    terms: Object.fromEntries(CATEGORIES.map(c => {
      const t = d.terms?.[c] || {};
      return [c, { ...blankTerms, ...t, penaltyPct: t.penaltyOn && t.penaltyPct ? String(t.penaltyPct) : "" }];
    })),
    gstRate: d.gstRate ? String(d.gstRate) : "",
    gstFrom: d.gstFrom || "",
  };
}

export default function MaintenanceRates({ canEdit, onError, onChanged }) {
  const [form, setForm] = useState(null);
  const [upi, setUpi] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.maintenanceRates().then(d => { setForm(toForm(d)); setUpi(d.upiId || ""); }).catch(e => onError(e.message));
  }, []);
  const setTerm = (c, patch) => setForm({ ...form, terms: { ...form.terms, [c]: { ...form.terms[c], ...patch } } });

  const save = async (e) => {
    e.preventDefault(); setSaved("");
    for (const c of CATEGORIES) {
      const t = form.terms[c];
      if (t.penaltyOn) {
        const pct = Number(t.penaltyPct);
        if (!(pct > 0 && pct <= 100)) { onError(`${c}: penalty is on, so enter its percentage per annum (more than 0, up to 100).`); return; }
      }
    }
    const gst = Number(form.gstRate || 0);
    if (!(gst >= 0 && gst <= 28)) { onError("GST rate must be from 0 to 28."); return; }
    setBusy(true);
    const terms = Object.fromEntries(CATEGORIES.map(c => {
      const t = form.terms[c];
      return [c, { penaltyOn: !!t.penaltyOn, penaltyPct: t.penaltyOn ? Number(t.penaltyPct) : 0, penaltyMethod: t.penaltyMethod, penaltyPeriod: t.penaltyPeriod, gst: !!t.gst }];
    }));
    try {
      const d = await api.saveMaintenanceRates(form.rates, upi.trim(), terms, gst, form.gstFrom || "");
      setForm(toForm(d)); setUpi(d.upiId || "");
      setSaved("Saved. New dues will use these amounts, GST and penalty settings.");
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
  const cell = { textAlign: "center", verticalAlign: "middle" };
  return (
    <form className="form" onSubmit={save} style={{ marginBottom: 14 }}>
      <div className="full sub">Dues are issued on the 1st of each month and must be paid by the 15th. A penalty starts the day after the 15th.</div>
      <div className="full table-wrap">
        <table>
          <thead>
            <tr>
              <th style={cell}>Category</th>
              <th style={cell}>Monthly amount (₹)</th>
              <th style={cell}>Penalty on delay</th>
              <th style={cell}>Penalty % per annum</th>
              <th style={cell}>Interest</th>
              <th style={cell}>Charged per</th>
              <th style={cell}>GST</th>
            </tr>
          </thead>
          <tbody>
            {CATEGORIES.map(c => {
              const t = form.terms[c];
              return (
                <tr key={c}>
                  <td style={cell}><b>{c}</b></td>
                  <td style={cell}>
                    <input type="number" min="0" step="1" inputMode="numeric" disabled={!canEdit} value={form.rates[c]} placeholder="Not set"
                      onChange={e => setForm({ ...form, rates: { ...form.rates, [c]: e.target.value } })} />
                  </td>
                  <td style={cell}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: canEdit ? "pointer" : "default" }}>
                      <input type="checkbox" disabled={!canEdit} checked={t.penaltyOn} onChange={e => setTerm(c, { penaltyOn: e.target.checked })} />
                      <span className={t.penaltyOn ? "pill done" : "pill med"}>{t.penaltyOn ? "Enabled" : "Disabled"}</span>
                    </label>
                  </td>
                  <td style={cell}>
                    <input type="number" min="0.01" max="100" step="0.01" inputMode="decimal" disabled={!canEdit || !t.penaltyOn}
                      value={t.penaltyPct} placeholder={t.penaltyOn ? "e.g. 18" : "—"} onChange={e => setTerm(c, { penaltyPct: e.target.value })} />
                  </td>
                  <td style={cell}>
                    <select disabled={!canEdit || !t.penaltyOn} value={t.penaltyMethod} onChange={e => setTerm(c, { penaltyMethod: e.target.value })}>
                      <option value="simple">Simple</option>
                      <option value="compound">Compound</option>
                    </select>
                  </td>
                  <td style={cell}>
                    <select disabled={!canEdit || !t.penaltyOn} value={t.penaltyPeriod} onChange={e => setTerm(c, { penaltyPeriod: e.target.value })}>
                      <option value="day">Per day</option>
                      <option value="month">Per month</option>
                    </select>
                  </td>
                  <td style={cell}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: canEdit ? "pointer" : "default" }}>
                      <input type="checkbox" disabled={!canEdit} checked={t.gst} onChange={e => setTerm(c, { gst: e.target.checked })} />
                      <span className={t.gst ? "pill done" : "pill med"}>{t.gst ? "Yes" : "No"}</span>
                    </label>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <label>GST rate for the society (%)
        <input type="number" min="0" max="28" step="0.01" inputMode="decimal" disabled={!canEdit} value={form.gstRate} placeholder="e.g. 18"
          onChange={e => setForm({ ...form, gstRate: e.target.value })} />
      </label>
      <label>GST applies to dues issued from (society's GST registration date)
        <input type="date" disabled={!canEdit} value={form.gstFrom} onChange={e => setForm({ ...form, gstFrom: e.target.value })} />
      </label>
      <label>UPI ID for payments (owners pay to this)
        <input type="text" disabled={!canEdit} value={upi} placeholder="e.g. society@sbi" onChange={e => setUpi(e.target.value)} />
      </label>
      {canEdit && (
        <div className="full actions">
          <button className="btn small" type="submit" disabled={busy}>Save rates and charges</button>
          <button className="btn small secondary" type="button" disabled={busy} onClick={runNow}>Create this month’s dues now</button>
        </div>
      )}
      {saved && <div className="full sub" style={{ color: "var(--teal-dark)" }}>{saved}</div>}
    </form>
  );
}
