import { useState } from "react";
import { startPayment } from "./upi.js";

// Owner's home: a summary of the flat's unpaid dues. The list is on the Dues screen.
const rupees = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
export default function OwnerDues({ dues, onOpen, onError }) {
  const [busy, setBusy] = useState(false);
  const unpaid = dues.filter(d => d.status !== "Paid");
  const total = unpaid.reduce((t, d) => t + Number(d.amount || 0), 0);
  const payAll = async () => {
    setBusy(true);
    try { const err = await startPayment(unpaid); if (err) onError(err); } catch (e) { onError(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="card" id="owner-dues">
      <h2>Your dues</h2>
      <p className="sub">{unpaid.length === 0 ? "No dues pending for your flat." : `${rupees(total)} pending on ${unpaid.length} ${unpaid.length === 1 ? "due" : "dues"} for your flat.`}</p>
      {unpaid.length > 0 && <p className="sub" style={{ marginTop: 6 }}>Pay with a UPI app. After you pay, the RWA office confirms it and issues the receipt.</p>}
      <div className="actions" style={{ marginTop: 10 }}>
        {unpaid.length > 0 && <button className="btn small" disabled={busy} onClick={payAll}>{busy ? "Opening…" : `Pay now ${rupees(total)}`}</button>}
        <button className="btn small secondary" onClick={onOpen}>Open dues &amp; receipts</button>
      </div>
    </div>
  );
}
