// Small helpers that save RWA office time on the Dues ledger:
// reminder text, printable receipts and a CSV export. Pure functions, no network.

const inrNum = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Ready-to-send reminder for a pending due (Hinglish, short enough for WhatsApp/SMS).
export function reminderText(due, societyName = "RWA") {
  return (
    `Namaste ${due.resident || "ji"}, Flat ${due.flat} ka RWA maintenance ${inrNum(due.amount)} ` +
    `(${due.month}) abhi baaki hai. Kripya jald jama karke sahyog dein. Dhanyavaad — ${societyName} RWA Office`
  );
}

// Printable receipt for a paid due. Opens in a new window; the user chooses print or save as PDF.
export function receiptHtml(due, societyName = "RWA") {
  const paid = due.paidAt ? new Date(due.paidAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><title>Receipt ${esc(due.receiptNo)}</title>
<style>
  body{font-family:Inter,system-ui,Arial,sans-serif;color:#13201e;margin:0;padding:40px;background:#fff}
  .box{max-width:620px;margin:auto;border:2px solid #0f766e;border-radius:14px;padding:28px}
  h1{margin:0;font-size:22px;color:#0f766e} .sub{color:#5b6b68;font-size:13px;margin-top:4px}
  table{width:100%;border-collapse:collapse;margin-top:22px;font-size:15px}
  td{padding:10px 4px;border-bottom:1px solid #e2e8e6} td:last-child{text-align:right;font-weight:700}
  .total{font-size:18px;color:#0f766e} .foot{margin-top:26px;font-size:12px;color:#5b6b68}
  @media print{body{padding:0}}
</style></head><body><div class="box">
  <h1>${esc(societyName)}</h1><div class="sub">Maintenance receipt · RWA Sewa</div>
  <table>
    <tr><td>Receipt No.</td><td>${esc(due.receiptNo)}</td></tr>
    <tr><td>Flat</td><td>${esc(due.flat)}</td></tr>
    <tr><td>Resident / owner</td><td>${esc(due.resident || "—")}</td></tr>
    <tr><td>For month</td><td>${esc(due.month)}</td></tr>
    <tr><td>Paid on</td><td>${esc(paid)}</td></tr>
    <tr><td class="total">Amount received</td><td class="total">${esc(inrNum(due.amount))}</td></tr>
  </table>
  <div class="foot">This is a computer-generated receipt. Keep it for your records.</div>
</div></body></html>`;
}

export function openReceipt(due, societyName) {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.open(); w.document.write(receiptHtml(due, societyName)); w.document.close();
  w.focus(); setTimeout(() => w.print(), 200);
  return true;
}

// CSV cells starting with = + - @ are prefixed so spreadsheets do not run them as formulas.
const csvCell = (v) => {
  let s = String(v ?? "");
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};
export function duesCsv(dues) {
  const head = ["Flat", "Resident", "Month", "Amount", "Status", "Receipt No", "Paid At"];
  const rows = dues.map((d) => [d.flat, d.resident, d.month, d.amount, d.status, d.receiptNo || "", d.paidAt || ""]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
// The owner's full report: every due of every flat on the account, paid or not, with receipts.
export function accountReportCsv(rows) {
  const head = ["Society", "Flat", "Main flat", "Social category", "Month", "Due date", "Amount", "Paid", "Balance", "Status", "Receipt No", "Paid At"];
  const body = rows.map((r) => [r.society, r.flat, r.main ? "Yes" : "No", r.category || "", r.month, r.dueDate, r.amount, r.paid, r.balance, r.status, r.receiptNo, r.paidAt]);
  return [head, ...body].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
export function downloadText(text, filename, type = "text/csv;charset=utf-8") {
  const blob = new Blob(["\ufeff" + text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadCsv(dues, filename = "rwa-dues.csv") {
  const blob = new Blob(["\ufeff" + duesCsv(dues)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy"); ta.remove();
    return ok;
  }
}
