import { useState } from "react";
import { api } from "./api.js";

// Records money received for one due. It is settled penalty first, then principal, and the form shows the split.
const MODES = ["cash", "upi", "bank", "online"];
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const inr = (n) => Number(n || 0).toLocaleString("en-IN");

export default function RecordPayment({ due, onChanged, onError }) {
  const owed = Number(due.payable ?? due.amount ?? 0);
  const [amount, setAmount] = useState(String(owed));
  const [mode, setMode] = useState("cash");
  const [paidOn, setPaidOn] = useState(today());
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const a = Number(amount || 0);
  const toPenalty = Math.min(Math.max(a, 0), Number(due.penalty || 0));
  const toPrincipal = Math.max(a, 0) - toPenalty;
  const save = async (e) => {
    e.preventDefault();
    if (!(a > 0)) { onError("Enter the amount received."); return; }
    if (a > owed) { onError(`The amount is more than what is owed (₹${inr(owed)}).`); return; }
    setBusy(true);
    try {
      await api.recordPayment(due.id, { amount: a, mode, paidOn, reference });
      setReference("");
      onChanged?.();
    } catch (err) { onError(err.message); } finally { setBusy(false); }
  };
  if (owed <= 0) return null;
  return (
    <form className="form" onSubmit={save} style={{ marginTop: 8 }}>
      <div className="full sub">Record a payment. It clears the penalty first (₹{inr(toPenalty)}), then the principal (₹{inr(toPrincipal)}).</div>
      <label>Amount received (₹)
        <input type="number" min="1" max={owed} step="1" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} />
      </label>
      <label>Mode
        <select value={mode} onChange={e => setMode(e.target.value)}>
          {MODES.map(m => <option key={m} value={m}>{m.toUpperCase()}</option>)}
        </select>
      </label>
      <label>Date received
        <input type="date" value={paidOn} onChange={e => setPaidOn(e.target.value)} />
      </label>
      <label>Reference (optional)
        <input type="text" value={reference} onChange={e => setReference(e.target.value)} placeholder="UTR / cheque no." />
      </label>
      <div className="full actions">
        <button className="btn small" type="submit" disabled={busy}>Record payment</button>
      </div>
    </form>
  );
}
