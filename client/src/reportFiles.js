// Owner's dues report: XLSX and PDF, built in the browser from the report rows.
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const monthYear = (iso) => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }) : "";
const dayMonthYear = (iso) => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
const inr = (n) => Number(n || 0).toLocaleString("en-IN");

// Totals and the pendency period, from the rows that still have a balance.
export function pendencySummary(rows) {
  const open = rows.filter(r => Number(r.balance) > 0);
  const dates = open.map(r => r.dueDate).filter(Boolean).sort();
  const from = dates[0] || "", to = dates[dates.length - 1] || "";
  const flats = new Set(open.map(r => r.flat)).size;
  return {
    total: open.reduce((t, r) => t + Number(r.balance || 0), 0),
    count: open.length,
    flats,
    from, to,
    period: from ? (monthYear(from) === monthYear(to) ? monthYear(from) : `${monthYear(from)} – ${monthYear(to)}`) : "",
  };
}

const COLS = ["Society", "Flat", "Main", "Category", "Month", "Due date", "Amount", "Paid", "Balance", "Status", "Receipt No"];
const rowValues = (r) => [r.society, r.flat, r.main ? "Yes" : "No", r.category || "-", r.month || "", dayMonthYear(r.dueDate), Number(r.amount || 0), Number(r.paid || 0), Number(r.balance || 0), r.status || "", r.receiptNo || ""];

function fileStamp() { return new Date().toISOString().slice(0, 10); }

export function buildXlsx(rep) {
  const s = pendencySummary(rep.rows);
  const head = [
    ["RWA Sewa — Dues report"],
    ["Society", rep.society || ""],
    ["Pending period", s.period || "No dues pending"],
    ["Total pending", s.total],
    ["Flats", [...new Set(rep.rows.map(r => r.flat))].join(", ")],
    ["Generated", dayMonthYear(rep.generatedAt?.slice(0, 10))],
    [],
    COLS,
  ];
  const body = rep.rows.map(rowValues);
  const ws = XLSX.utils.aoa_to_sheet([...head, ...body]);
  ws["!cols"] = [14, 10, 8, 12, 12, 13, 12, 12, 12, 12, 14].map(w => ({ wch: w }));
  const first = head.length + 1;
  // Money columns (Amount, Paid, Balance) as rupee numbers.
  for (let r = first; r <= first + body.length; r++) {
    for (const c of ["G", "H", "I"]) {
      const cell = ws[`${c}${r}`];
      if (cell && typeof cell.v === "number") cell.z = '"₹"#,##0';
    }
  }
  if (ws["B4"]) ws["B4"].z = '"₹"#,##0';
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Dues report");
  return wb;
}
export function downloadXlsx(rep) {
  XLSX.writeFile(buildXlsx(rep), `rwa-dues-report-${fileStamp()}.xlsx`);
}

export function buildPdf(rep) {
  const s = pendencySummary(rep.rows);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(15, 118, 110);
  doc.text("RWA Sewa — Dues report", 14, 16);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(40, 40, 40);
  const lines = [
    `Society: ${rep.society || "-"}`,
    `Pending period: ${s.period || "No dues pending"}`,
    `Total pending: Rs. ${inr(s.total)} on ${s.count} ${s.count === 1 ? "due" : "dues"}${s.flats > 1 ? ` across ${s.flats} flats` : ""}`,
    `Generated: ${dayMonthYear(rep.generatedAt?.slice(0, 10))}`,
  ];
  lines.forEach((t, i) => doc.text(t, 14, 24 + i * 6));
  const money = (n) => `Rs. ${inr(n)}`;
  autoTable(doc, {
    startY: 24 + lines.length * 6 + 4,
    head: [COLS],
    body: rep.rows.map(r => {
      const v = rowValues(r);
      v[6] = money(v[6]); v[7] = money(v[7]); v[8] = money(v[8]);
      return v;
    }),
    styles: { fontSize: 8, cellPadding: 1.8, textColor: [20, 30, 30] },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    alternateRowStyles: { fillColor: [245, 248, 247] },
    columnStyles: { 6: { halign: "right" }, 7: { halign: "right" }, 8: { halign: "right", fontStyle: "bold" } },
    foot: [["", "", "", "", "", "Total", "", "", money(s.total), "", ""]],
    footStyles: { fillColor: [232, 242, 240], textColor: [15, 118, 110], fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });
  return doc;
}
export function downloadPdf(rep) {
  buildPdf(rep).save(`rwa-dues-report-${fileStamp()}.pdf`);
}
