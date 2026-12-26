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
  const flats = flatSummary(rep.rows);
  const wb = XLSX.utils.book_new();

  // Sheet 1: one line per flat.
  const sumHead = [["RWA Sewa — Dues summary"], ["Society", rep.society || ""], ["Total due", s.total], ["Pending period", s.period || "No dues pending"], []];
  const sumBody = flats.map(f => [f.flat, f.block || "", f.main ? "Yes" : "No", f.duration, f.total]);
  const sumWs = XLSX.utils.aoa_to_sheet([...sumHead, ["Flat No.", "Block", "Main", "Due Duration", "Total Due"], ...sumBody, ["Total", "", "", "", s.total]]);
  sumWs["!cols"] = [12, 10, 8, 40, 14].map(w => ({ wch: w }));
  for (let r = sumHead.length + 2; r <= sumHead.length + 1 + sumBody.length + 1; r++) {
    const c = sumWs[`E${r}`]; if (c && typeof c.v === "number") c.z = '"₹"#,##0';
  }
  if (sumWs["B3"]) sumWs["B3"].z = '"₹"#,##0';
  XLSX.utils.book_append_sheet(wb, sumWs, "Summary");

  // Sheet 2: every due, paid and unpaid.
  const head = [
    ["RWA Sewa — Complete dues report"],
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
  for (let r = first; r <= first + body.length; r++) {
    for (const c of ["G", "H", "I"]) {
      const cell = ws[`${c}${r}`];
      if (cell && typeof cell.v === "number") cell.z = '"₹"#,##0';
    }
  }
  if (ws["B4"]) ws["B4"].z = '"₹"#,##0';
  XLSX.utils.book_append_sheet(wb, ws, "Dues");
  return wb;
}
export function downloadXlsx(rep) {
  XLSX.writeFile(buildXlsx(rep), `rwa-dues-report-${fileStamp()}.xlsx`);
}

// One line per flat: Flat No., Block, Due Duration, Total Due. Built with the RWA logo.
export function flatSummary(rows) {
  const byFlat = new Map();
  for (const r of rows) {
    if (!byFlat.has(r.flat)) byFlat.set(r.flat, { flat: r.flat, block: r.block || "", main: !!r.main, open: [] });
    if (Number(r.balance) > 0) byFlat.get(r.flat).open.push(r);
  }
  return [...byFlat.values()]
    .map(f => {
      const s = pendencySummary(f.open);
      return { flat: f.flat, block: f.block, main: f.main, total: s.total, count: s.count, duration: s.count ? `${s.period} (${s.count} ${s.count === 1 ? "due" : "dues"})` : "No dues" };
    })
    .sort((a, b) => Number(b.main) - Number(a.main) || a.flat.localeCompare(b.flat));
}

async function logoDataUrl() {
  try {
    const res = await fetch("/brand/logo-mark.png");
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  } catch { return null; }
}

export async function buildPdf(rep) {
  const s = pendencySummary(rep.rows);
  const flats = flatSummary(rep.rows);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const logo = await logoDataUrl();
  if (logo) doc.addImage(logo, "PNG", 14, 10, 14, 14);
  const x = logo ? 32 : 14;
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.setTextColor(15, 118, 110);
  doc.text("RWA Sewa — Complete dues report", x, 17);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(60, 60, 60);
  doc.text(`${rep.society || ""}`, x, 23);
  doc.text(`Generated ${dayMonthYear(rep.generatedAt?.slice(0, 10))}`, 14, 31);
  doc.text(`Total due: Rs. ${inr(s.total)}${s.period ? `  ·  Pending period: ${s.period}` : ""}`, 14, 37);
  const money = (n) => `Rs. ${inr(n)}`;

  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(15, 118, 110);
  doc.text("Summary by flat", 14, 46);
  autoTable(doc, {
    startY: 49,
    head: [["Flat No.", "Block", "Due Duration", "Total Due"]],
    body: flats.map(f => [f.flat + (f.main ? " (main)" : ""), f.block || "-", f.duration, money(f.total)]),
    styles: { fontSize: 9, cellPadding: 2.5, textColor: [20, 30, 30] },
    headStyles: { fillColor: [15, 118, 110], textColor: 255 },
    alternateRowStyles: { fillColor: [245, 248, 247] },
    columnStyles: { 3: { halign: "right", fontStyle: "bold" } },
    foot: [["Total", "", "", money(s.total)]],
    footStyles: { fillColor: [232, 242, 240], textColor: [15, 118, 110], fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });

  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(15, 118, 110);
  doc.text("All dues (paid and unpaid)", 14, doc.lastAutoTable.finalY + 10);
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 13,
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

export async function downloadPdf(rep) {
  const doc = await buildPdf(rep);
  doc.save(`rwa-dues-report-${fileStamp()}.pdf`);
}
