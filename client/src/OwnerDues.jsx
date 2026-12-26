import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { api } from "./api.js";
import { startPayment, upiLink } from "./upi.js";
import { downloadXlsx, downloadPdf, pendencySummary, flatSummary } from "./reportFiles.js";

// Owner's home: a summary of the unpaid dues, one line per flat (Flat No., Block, Due Duration, Total Due).
// The complete report (every due, paid and unpaid) is downloaded as XLS or PDF.
const rupees = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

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
  const [qr, setQr] = useState(null);
  useEffect(() => {
    api.myDuesSummary().then(setSum).catch(e => onError(e.message));
  }, []);
  // QR code for the total due: scanning it with any UPI app opens a payment of that amount to the society.
  useEffect(() => {
    if (!sum) return;
    const total = sum.flats.reduce((t, f) => t + f.dues.reduce((u, d) => u + d.balance, 0), 0);
    if (total <= 0) { setQr(null); return; }
    let cancelled = false;
    api.paymentInfo().then(async info => {
      if (!info.upiId) { if (!cancelled) setQr(null); return; }
      const link = upiLink({ upiId: info.upiId, payee: info.payee || sum.society || "Society", amount: total,
        note: `RWA maintenance ${sum.flats.map(f => f.flat).join(" ")}`.slice(0, 80), ref: `RWA${Date.now()}` });
      const url = await QRCode.toDataURL(link, { margin: 1, width: 240, errorCorrectionLevel: "M" });
      if (!cancelled) setQr({ url, total });
    }).catch(() => { if (!cancelled) setQr(null); });
    return () => { cancelled = true; };
  }, [sum]);
  if (!sum) return <div className="card" id="owner-dues"><h2>Your dues</h2><div className="empty">Loading…</div></div>;

  // Unpaid dues of every flat on the account, as rows for the summary.
  const rows = sum.flats.flatMap(f => f.dues.map(d => ({ ...d, society: sum.society, block: f.block || "", main: f.main, category: f.category || "" })));
  const count = rows.length;
  const flats = flatSummary(rows);
  const s = pendencySummary(rows);
  const flatCount = sum.flats.length;

  const payAll = async () => {
    setBusy(true);
    try {
      // Pay the balance still due on each due (partly paid dues pay only what is left).
      const err = await startPayment(rows.map(r => ({ id: r.id, flat: r.flat, month: r.month, amount: r.balance, status: "Pending" })));
      if (err) onError(err);
    } catch (e) { onError(e.message); } finally { setBusy(false); }
  };
  // Complete report (all dues, paid and unpaid) for the downloads.
  const download = async (kind) => {
    setBusy(true);
    try {
      const rep = await api.myDuesReport();
      if (kind === "xlsx") downloadXlsx(rep); else await downloadPdf(rep);
    } catch (e) { onError(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="card" id="owner-dues">
      <h2>Your dues</h2>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <p className="sub">{count === 0
            ? (flatCount > 1 ? `No dues pending for your ${flatCount} flats.` : "No dues pending for your flat.")
            : `${rupees(s.total)} pending on ${count} ${count === 1 ? "due" : "dues"}${flatCount > 1 ? ` across ${flatCount} flats` : ""}.`}</p>
          {count > 0 && <p className="sub" style={{ marginTop: -8, marginBottom: 10 }}><b>Pending period:</b> {s.period}</p>}
        </div>
        {qr && count > 0 && (
          <div style={{ textAlign: "center" }}>
            <img src={qr.url} alt={`UPI QR code to pay ${rupees(qr.total)}`} width={120} height={120} style={{ borderRadius: 8, border: "1px solid #e5ece9" }} />
            <div style={{ fontSize: 12, color: "#0f766e", fontWeight: 700, marginTop: 4 }}>Scan to pay {rupees(qr.total)}</div>
          </div>
        )}
      </div>

      {count > 0 && (
        <div className="table-wrap dues-breakup">
          <table>
            <thead>
              <tr>
                <th>Flat No.</th>
                <th>Block</th>
                <th>Due Duration</th>
                <th className="num">Total Due</th>
              </tr>
            </thead>
            <tbody>
              {flats.filter(f => f.total > 0).map(f => (
                <tr key={f.flat}>
                  <td>{f.flat}{f.main ? " (main)" : ""}</td>
                  <td>{f.block || "—"}</td>
                  <td>{f.duration}</td>
                  <td className="num"><b>{rupees(f.total)}</b></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}><b>Total due</b></td>
                <td className="num"><b>{rupees(s.total)}</b></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {count > 0 && <p className="sub" style={{ marginTop: 10, marginBottom: 0 }}>Pay with a UPI app. After you pay, the RWA office confirms it and issues the receipt.</p>}
      <div className="actions" style={{ marginTop: 10 }}>
        {count > 0 && <button className="btn small" disabled={busy} onClick={payAll}>{busy ? "Opening…" : `Pay dues ${rupees(s.total)}`}</button>}
        <button className="btn small secondary" disabled={busy} onClick={() => download("xlsx")} aria-label="Download complete report as XLS"><FileIcon kind="XLS" /> Report XLS</button>
        <button className="btn small secondary" disabled={busy} onClick={() => download("pdf")} aria-label="Download complete report as PDF"><FileIcon kind="PDF" /> Report PDF</button>
        <button className="btn small secondary" onClick={onOpen}>Open dues &amp; receipts</button>
      </div>
    </div>
  );
}
