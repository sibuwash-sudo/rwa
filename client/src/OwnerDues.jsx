import { useEffect, useState } from "react";
import { api } from "./api.js";
import { startPayment } from "./upi.js";
import { downloadXlsx, downloadPdf, pendencySummary } from "./reportFiles.js";

// Owner's home: the unpaid dues of every flat on the account. A compact breakup table sits under the total,
// then the Pay option. Society, flat and social category are shown only when the account has more than one flat.
const rupees = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const dueDay = (iso) => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }) : "";
const SHOWN = 12;

// Small file-type badge for the report buttons (XLS green, PDF red).
function FileIcon({ kind }) {
  const color = kind === "XLS" ? "#1d7a45" : "#c0392b";
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style={{ verticalAlign: "-3px", marginRight: 4 }}>
      <path d="M6 2h8l6 6v14H6z" fill="#fff" stroke={color} strokeWidth="1.6" />
      <path d="M14 2v6h6" fill="none" stroke={color} strokeWidth="1.6" />
      <rect x="4" y="12" width="14" height="7" rx="1.5" fill={color} />
      <text x="11" y="17.6" textAnchor="middle" fontSize="5.5" fontWeight="700" fill="#fff" fontFamily="Arial, sans-serif">{kind}</text>
    </svg>
  );
}

export default function OwnerDues({ onOpen, onError }) {
  const [sum, setSum] = useState(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => {
    api.myDuesSummary().then(setSum).catch(e => onError(e.message));
  }, []);
  if (!sum) return <div className="card" id="owner-dues"><h2>Your dues</h2><div className="empty">Loading…</div></div>;

  // Each row: one unpaid due of one flat. Flats in the table are ordered main first.
  const rows = sum.flats.flatMap(f => f.dues.map(d => ({ ...d, society: sum.society, category: f.category || "Not set" })));
  const count = rows.length;
  const shown = all ? rows : rows.slice(0, SHOWN);
  const payAll = async () => {
    setBusy(true);
    try {
      // Pay the balance still due on each due (partly paid dues pay only what is left).
      const err = await startPayment(rows.map(r => ({ id: r.id, flat: r.flat, month: r.month, amount: r.balance, status: "Pending" })));
      if (err) onError(err);
    } catch (e) { onError(e.message); } finally { setBusy(false); }
  };
  const flatCount = sum.flats.length;
  const period = pendencySummary(rows).period;
  // Full report (all dues, paid and unpaid) for the XLS and PDF downloads.
  const download = async (kind) => {
    setBusy(true);
    try {
      const rep = await api.myDuesReport();
      if (kind === "xlsx") downloadXlsx(rep); else downloadPdf(rep);
    } catch (e) { onError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="card" id="owner-dues">
      <h2>Your dues</h2>
      <p className="sub">{count === 0
        ? (flatCount > 1 ? `No dues pending for your ${flatCount} flats.` : "No dues pending for your flat.")
        : `${rupees(sum.total)} pending on ${count} ${count === 1 ? "due" : "dues"}${flatCount > 1 ? ` across ${flatCount} flats` : ""}.`}</p>

      {count > 0 && <p className="sub" style={{ marginTop: -8, marginBottom: 10 }}><b>Pending period:</b> {period}</p>}

      {count > 0 && (
        <div className="table-wrap dues-breakup">
          <table>
            <thead>
              <tr>
                {sum.multi && <th>Society</th>}
                {sum.multi && <th>Flat</th>}
                {sum.multi && <th>Category</th>}
                <th>Month</th>
                <th className="num">Amount</th>
                <th className="num">Paid</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.id}>
                  {sum.multi && <td>{r.society}</td>}
                  {sum.multi && <td>{r.flat}{sum.flats.find(f => f.flat === r.flat)?.main ? " (main)" : ""}</td>}
                  {sum.multi && <td>{r.category}</td>}
                  <td>{r.month || "—"}{r.dueDate ? <span className="meta"> · due {dueDay(r.dueDate)}</span> : null}</td>
                  <td className="num">{rupees(r.amount)}</td>
                  <td className="num">{r.paid ? rupees(r.paid) : "—"}</td>
                  <td className="num"><b>{rupees(r.balance)}</b></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={sum.multi ? 6 : 4}><b>Total pending</b></td>
                <td className="num"><b>{rupees(sum.total)}</b></td>
              </tr>
            </tfoot>
          </table>
          {rows.length > SHOWN && (
            <button className="btn small secondary" style={{ marginTop: 8 }} onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${rows.length} dues`}
            </button>
          )}
        </div>
      )}

      {count > 0 && <p className="sub" style={{ marginTop: 10, marginBottom: 0 }}>Pay with a UPI app. After you pay, the RWA office confirms it and issues the receipt.</p>}
      <div className="actions" style={{ marginTop: 10 }}>
        {count > 0 && <button className="btn small" disabled={busy} onClick={payAll}>{busy ? "Opening…" : `Pay dues ${rupees(sum.total)}`}</button>}
        <button className="btn small secondary" disabled={busy} onClick={() => download("xlsx")} aria-label="Download Report as XLS"><FileIcon kind="XLS" /> Report XLS</button>
        <button className="btn small secondary" disabled={busy} onClick={() => download("pdf")} aria-label="Download Report as PDF"><FileIcon kind="PDF" /> Report PDF</button>
        <button className="btn small secondary" onClick={onOpen}>Open dues &amp; receipts</button>
      </div>
    </div>
  );
}
