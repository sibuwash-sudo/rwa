// Owner's dues report: XLSX and PDF, built in the browser from the report rows.
import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const monthYear = (iso) => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }) : "";
const dayMonthYear = (iso) => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
const inr = (n) => Number(n || 0).toLocaleString("en-IN");

// Totals and the pendency period, from the rows that still have a balance.
// Platform report rows carry the platform charge. Its total is that charge (on payments) and its GST, not the dues.
const isPlatformRows = (rows) => rows.some(r => r.platform !== undefined);
const chargeOf = (r) => Number(r.platform || 0) + Number(r.platformGst || 0);
export function pendencySummary(rows) {
  const platform = isPlatformRows(rows);
  const open = platform ? rows.filter(r => chargeOf(r) > 0) : rows.filter(r => Number(r.balance) > 0);
  // Due date when the due has one, otherwise the month the due is for (e.g. "Jan 2025").
  const monthIso = (m) => { const d = new Date("1 " + m + " UTC"); return isNaN(d) ? "" : d.toISOString().slice(0, 10); };
  const dates = open.map(r => r.dueDate || monthIso(r.month || "")).filter(Boolean).sort();
  const from = dates[0] || "", to = dates[dates.length - 1] || "";
  const flats = new Set(open.map(r => r.flat)).size;
  return {
    total: platform ? open.reduce((t, r) => t + chargeOf(r), 0) : open.reduce((t, r) => t + Number(r.payable ?? r.balance ?? 0), 0),
    count: open.length,
    flats,
    from, to,
    period: from ? (monthYear(from) === monthYear(to) ? monthYear(from) : `${monthYear(from)} – ${monthYear(to)}`) : "",
  };
}


function fileStamp() { return new Date().toISOString().slice(0, 10); }

// Dues detail: one row per due with a serial number. No flat column: each flat gets a heading line above its dues.
// fmt formats the money cells (the PDF uses ₹ text, the spreadsheet keeps numbers).
export function buildDetail(rows, platform, fmt = (n) => n, date = dayMonthYear) {
  const head = ["S. No.", "Month", "Issued", "Due date", "Base amount", "GST", "Paid", "Balance", "Penalty", "Payable",
    ...(platform ? ["Platform charge", "Platform GST"] : []), "Status", "Receipt No."];
  const body = [];
  const sum = { base: 0, gst: 0, paid: 0, balance: 0, penalty: 0, payable: 0, platform: 0, platformGst: 0 };
  let n = 0, last = null;
  for (const r of rows) {
    if (r.flat !== last) { body.push({ group: `${r.flat}${r.main ? " (main)" : ""}  ·  ${r.block || "—"}  ·  ${r.category || "—"}` }); last = r.flat; }
    n++;
    for (const k of Object.keys(sum)) sum[k] += Number(r[k] || 0);
    body.push([n, r.month || "—", date(r.issuedOn) || "—", date(r.dueDate) || "—", fmt(Number(r.base ?? r.amount ?? 0)), fmt(Number(r.gst || 0)),
      fmt(Number(r.paid || 0)), fmt(Number(r.balance || 0)), fmt(Number(r.penalty || 0)), fmt(Number(r.payable ?? r.balance ?? 0)),
      ...(platform ? [fmt(Number(r.platform || 0)), fmt(Number(r.platformGst || 0))] : []), r.status || "", r.receiptNo || "—"]);
  }
  const foot = ["Total", "", "", "", fmt(sum.base), fmt(sum.gst), fmt(sum.paid), fmt(sum.balance), fmt(sum.penalty), fmt(sum.payable),
    ...(platform ? [fmt(sum.platform), fmt(sum.platformGst)] : []), "", ""];
  return { head, body, foot, sum };
}

// Charges per category: penalty and GST, each enabled or disabled, for the categories on this report.
export function termsRows(rep) {
  const cats = [...new Set((rep.rows || []).map(r => r.category).filter(Boolean))];
  return cats.map(c => {
    const t = rep.terms?.[c] || {};
    return [c,
      t.penaltyOn ? `Enabled: ${t.penaltyPct}% per annum, ${t.penaltyMethod === "compound" ? "compound" : "simple"} interest, charged per ${t.penaltyPeriod === "day" ? "day" : "month"}, from the day after the pay-by date` : "Disabled",
      t.gst ? `Enabled: GST ${rep.gstRate || 0}%` : "Disabled"];
  });
}

function rupeeCols(ws, cols, fromRow, toRow) {
  for (let r = fromRow; r <= toRow; r++) for (const c of cols) { const cell = ws[`${c}${r}`]; if (cell && typeof cell.v === "number") cell.z = '"₹"#,##0'; }
}

export function buildXlsx(rep) {
  const s = pendencySummary(rep.rows);
  const flats = flatSummary(rep.rows);
  const platform = !!rep.platform;
  const wb = XLSX.utils.book_new();
  const title = platform ? "RWA Sewa — Platform charge report" : "RWA Sewa — Complete dues report";

  // Sheet 1: one line per flat.
  const sumHead = [[platform ? "RWA Sewa — Platform charge report" : "RWA Sewa — Dues summary"], ["Society", rep.society || ""], [platform ? "Platform charge due" : "Total payable", s.total], ["Pending period", s.period || "No dues pending"], []];
  const sumTable = [["Flat No.", "Block", "Category", "Main", "Due duration", "Penalty", "Total payable"],
    ...flats.map(f => [f.flat, f.block || "", f.category || "", f.main ? "Yes" : "No", f.duration, f.penalty || 0, f.total]),
    ["Total", "", "", "", "", flats.reduce((t, f) => t + (f.penalty || 0), 0), s.total]];
  const sumWs = XLSX.utils.aoa_to_sheet([...sumHead, ...sumTable]);
  sumWs["!cols"] = [12, 10, 12, 8, 40, 12, 16].map(w => ({ wch: w }));
  rupeeCols(sumWs, ["F", "G"], sumHead.length + 1, sumHead.length + sumTable.length);
  rupeeCols(sumWs, ["B"], 3, 3);
  XLSX.utils.book_append_sheet(wb, sumWs, "Summary");

  // Sheet 2: every due, paid and unpaid, with serial numbers and a heading per flat.
  const det = buildDetail(rep.rows, platform);
  const head = [[title], ["Society", rep.society || ""], ["Pending period", s.period || "No dues pending"], [platform ? "Platform charge due" : "Total payable", s.total],
    ["Flats", [...new Set(rep.rows.map(r => r.flat))].join(", ")], ["Generated", dayMonthYear(rep.generatedAt?.slice(0, 10))], []];
  const detail = buildDetail(rep.rows, platform, (n) => n);
  const body = detail.body.map(r => (r.group !== undefined ? [r.group] : r));
  const ws = XLSX.utils.aoa_to_sheet([...head, detail.head, ...body, detail.foot]);
  ws["!cols"] = [8, 12, 12, 12, 12, 10, 12, 12, 12, 14, ...(platform ? [14, 12] : []), 10, 12].map(w => ({ wch: w }));
  const first = head.length + 2, last = head.length + 1 + body.length + 1;
  const money = ["E", "F", "G", "H", "I", "J", ...(platform ? ["K", "L"] : [])];
  rupeeCols(ws, money, first, last);
  rupeeCols(ws, ["B"], 4, 4);
  XLSX.utils.book_append_sheet(wb, ws, "Dues");

  // Sheet 3: charges applied (penalty and GST, enabled or disabled).
  const terms = [["RWA Sewa — Charges applied"], ["Society", rep.society || ""], ["GST rate", `${rep.gstRate || 0}%`],
    ["Dues issued on", "1st of each month"], ["Pay by", "15th of each month"], [],
    ["Category", "Penalty on delay", "GST"], ...termsRows(rep)];
  if (platform) terms.push([], ["Platform charge", `${rep.platformPercent || 0}% of each payment received, with GST on the charge where the due has GST`, `Total ${detail.sum.platform + detail.sum.platformGst}`]);
  const tws = XLSX.utils.aoa_to_sheet(terms);
  tws["!cols"] = [16, 80, 20].map(w => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, tws, "Charges");
  return wb;
}

export function downloadXlsx(rep) {
  XLSX.writeFile(buildXlsx(rep), `rwa-dues-report-${fileStamp()}.xlsx`);
}

// One line per flat: Flat No., Block, Due Duration, Total Due. Built with the RWA logo.
export function flatSummary(rows) {
  const byFlat = new Map();
  for (const r of rows) {
    if (!byFlat.has(r.flat)) byFlat.set(r.flat, { flat: r.flat, block: r.block || "", category: r.category || "", main: !!r.main, open: [] });
    if (isPlatformRows(rows) ? chargeOf(r) > 0 : Number(r.balance) > 0) byFlat.get(r.flat).open.push(r);
  }
  return [...byFlat.values()]
    .map(f => {
      const s = pendencySummary(f.open);
      return { flat: f.flat, block: f.block, category: f.category, main: f.main, total: s.total, penalty: f.open.reduce((t, r) => t + Number(r.penalty || 0), 0), count: s.count, duration: s.count ? `${s.period} (${s.count} ${s.count === 1 ? "due" : "dues"})` : "No dues" };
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

// Amount in words for Indian rupees (e.g. 4800 -> "Rupees Four Thousand Eight Hundred Only").
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function under1000(n) {
  const h = Math.floor(n / 100), r = n % 100;
  const parts = [];
  if (h) parts.push(ONES[h] + " Hundred");
  if (r) parts.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? " " + ONES[r % 10] : ""));
  return parts.join(" ");
}
export function amountInWords(n) {
  let x = Math.round(Number(n) || 0);
  if (x === 0) return "Rupees Zero Only";
  const parts = [];
  const crore = Math.floor(x / 10000000); x %= 10000000;
  const lakh = Math.floor(x / 100000); x %= 100000;
  const thousand = Math.floor(x / 1000); x %= 1000;
  if (crore) parts.push(under1000(crore) + " Crore");
  if (lakh) parts.push(under1000(lakh) + " Lakh");
  if (thousand) parts.push(under1000(thousand) + " Thousand");
  if (x) parts.push(under1000(x));
  return "Rupees " + parts.join(" ") + " Only";
}

async function qrDataUrl(text) {
  try {
    const QRCode = (await import("qrcode")).default;
    return await QRCode.toDataURL(text, { margin: 1, width: 300, errorCorrectionLevel: "M" });
  } catch { return null; }
}

// Portrait statement in invoice style: letterhead, GSTIN/PAN/TAN and registration numbers, bill to,
// summary by flat, detail of every due, totals in words, President's signature space, QR code, PENDING watermark.
// Embedded DejaVu Sans (subset with the ₹ sign) from /fonts. Returns the family to use; Helvetica if the fonts cannot load.
async function loadPdfFonts(doc) {
  try {
    const toBase64 = (buf) => {
      const bytes = new Uint8Array(buf); let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    };
    for (const [file, style] of [["DejaVuSans.ttf", "normal"], ["DejaVuSans-Bold.ttf", "bold"]]) {
      const r = await fetch(`/fonts/${file}`);
      if (!r.ok) throw new Error(`font ${file}: ${r.status}`);
      doc.addFileToVFS(file, toBase64(await r.arrayBuffer()));
      doc.addFont(file, "DejaVu", style);
    }
    return "DejaVu";
  } catch {
    return "helvetica";
  }
}

export async function buildPdf(rep) {
  const s = pendencySummary(rep.rows);
  const flats = flatSummary(rep.rows);
  const soc = rep.soc || {};
  const st = rep.statement || { no: "", issued: rep.generatedAt, owner: "", flats: [] };
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const F = await loadPdfFonts(doc);
  const SYM = F === "DejaVu" ? "₹" : "Rs.";
  const W = 210, M = 14, RIGHT = W - M;
  const TEAL = [15, 118, 110], INK = [20, 30, 30], MUTED = [90, 107, 104];
  const money = (n) => `${SYM} ${inr(n)}`;
  const dash = (v) => (v && String(v).trim()) || "—";
  const issuedDate = dayMonthYear(String(st.issued || rep.generatedAt || "").slice(0, 10));

  // Letterhead band
  doc.setFillColor(...TEAL); doc.rect(0, 0, W, 34, "F");
  doc.setFillColor(255, 255, 255); doc.roundedRect(M, 6, 22, 22, 3, 3, "F");
  const logo = await logoDataUrl();
  if (logo) doc.addImage(logo, "PNG", M + 2.5, 8.5, 17, 17);
  doc.setTextColor(255, 255, 255);
  doc.setFont(F, "bold"); doc.setFontSize(15);
  doc.text(soc.name || rep.society || "Society", 41, 13);
  doc.setFont(F, "normal"); doc.setFontSize(8.5);
  const addr = [soc.addressLine, soc.locality, [soc.city, soc.state, soc.pincode].filter(Boolean).join(", ")].filter(Boolean).join(", ");
  if (addr) doc.text(addr, 41, 18.5, { maxWidth: 110 });
  const contact = [soc.officePhone && `Ph: ${soc.officePhone}`, soc.officeEmail].filter(Boolean).join("  ·  ");
  if (contact) doc.text(contact, 41, 26);
  doc.setFont(F, "bold"); doc.setFontSize(13);
  doc.text(rep.platform ? "PLATFORM CHARGE REPORT" : "STATEMENT OF DUES", RIGHT, 13, { align: "right" });
  doc.setFont(F, "normal"); doc.setFontSize(9);
  doc.text(`No. ${st.no || "—"}`, RIGHT, 19, { align: "right" });
  doc.text(`Date: ${issuedDate}`, RIGHT, 24, { align: "right" });
  doc.setFontSize(8); doc.text(`Valid for ${st.validDays || 30} days from issue`, RIGHT, 29, { align: "right" });

  // Tax and registration numbers
  doc.setTextColor(...INK);
  const reg = [
    ["GSTIN", dash(soc.gstNo)], ["PAN", dash(soc.panNo)], ["TAN", dash(soc.tanNo)],
    ["Society reg. no.", dash(soc.registrationNo)], ["RWA reg. no.", dash(soc.rwaRegistrationNo)], ["UPI ID", dash(soc.upiId)],
  ];
  doc.setFillColor(243, 248, 247); doc.roundedRect(M, 39, RIGHT - M, 18, 2, 2, "F");
  reg.forEach(([k, v], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = M + 4 + col * 62, y = 45 + row * 8;
    doc.setFont(F, "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUTED); doc.text(k.toUpperCase(), x, y);
    // Shrink long values (such as a UPI ID) so they stay inside the box.
    let fs = 9; doc.setFont(F, "bold"); doc.setFontSize(fs);
    while (doc.getTextWidth(v) > 26 && fs > 6) { fs -= 0.5; doc.setFontSize(fs); }
    doc.setTextColor(...INK); doc.text(v, x + 26, y);
  });

  // Bill to and totals
  doc.setFont(F, "bold"); doc.setFontSize(7.5); doc.setTextColor(...TEAL); doc.text("BILLED TO", M, 66);
  doc.setFont(F, "bold"); doc.setFontSize(11); doc.setTextColor(...INK); doc.text(dash(st.owner), M, 72);
  doc.setFont(F, "normal"); doc.setFontSize(9);
  doc.text(`Flats: ${st.flats && st.flats.length ? st.flats.join(", ") : "—"}`, M, 78);
  doc.text(`Pending period: ${s.period || "No dues pending"}`, M, 83);

  // Payment QR on the first page, to the right of the owner's name: scanning it in any UPI app opens a payment of the total due.
  if (st.upiId && s.total > 0) {
    const payee = encodeURIComponent(soc.name || "Society");
    const note = encodeURIComponent(`RWA maintenance ${st.no || ""}`.trim()).slice(0, 80);
    const link = `upi://pay?pa=${encodeURIComponent(st.upiId)}&pn=${payee}&am=${Number(s.total).toFixed(2)}&cu=INR&tn=${note}`;
    const payQr = await qrDataUrl(link);
    doc.addImage(payQr, "PNG", 84, 58, 23, 23);
    doc.setFont(F, "bold"); doc.setFontSize(7); doc.setTextColor(...INK);
    doc.text(`Scan to pay ${SYM} ${s.total}`, 84, 84);
  }

  doc.setFillColor(232, 242, 240); doc.roundedRect(118, 60, RIGHT - 118, 26, 2, 2, "F");
  doc.setFont(F, "bold"); doc.setFontSize(7.5); doc.setTextColor(...TEAL); doc.text(rep.platform ? "PLATFORM CHARGE" : "TOTAL DUE", 124, 66);
  doc.setFontSize(17); doc.setTextColor(...INK); doc.text(money(s.total), RIGHT - 4, 82, { align: "right" });
  doc.setFont(F, "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED);
  doc.text(`${s.count} ${s.count === 1 ? "due" : "dues"} · ${flats.length} ${flats.length === 1 ? "flat" : "flats"}`, RIGHT - 4, 73, { align: "right" });

  const headStyle = { fillColor: TEAL, textColor: 255, fontStyle: "bold", font: F };
  const bodyStyle = { fontSize: 8.5, cellPadding: 2, textColor: INK, font: F };
  autoTable(doc, {
    startY: 92,
    head: [["Flat No.", "Block", "Category", "Due duration", "Penalty", "Total due"]],
    body: flats.map(f => [f.flat + (f.main ? " (main)" : ""), f.block || "—", f.category || "—", f.duration, money(f.penalty || 0), money(f.total)]),
    styles: { ...bodyStyle, halign: "center" }, headStyles: { ...headStyle, halign: "center" }, alternateRowStyles: { fillColor: [247, 250, 249] },
    columnStyles: { 5: { fontStyle: "bold" } },
    margin: { left: M, right: M },
  });

  // Dues detail: serial numbers, a heading line per flat instead of a flat column, every cell centred.
  // Amounts in the table are plain numbers (the heading says ₹) so they fit on one line.
  const shortDate = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : "");
  const det = buildDetail(rep.rows, !!rep.platform, (n) => inr(n), shortDate);
  const shortHead = { "S. No.": "No.", "Base amount": "Base", "Platform charge": "Platform", "Platform GST": "Plat. GST", "Receipt No.": "Receipt" };
  det.head = det.head.map(h => shortHead[h] || h);
  // Column widths (mm, scaled to the page width) so dates and amounts stay on one line.
  const baseW = { "No.": 12, "Month": 15, "Issued": 17, "Due date": 17, "Base": 14, "GST": 12, "Paid": 13, "Balance": 16, "Penalty": 15, "Payable": 16, "Platform": 18, "Plat. GST": 14, "Status": 16, "Receipt": 17 };
  const widths = det.head.map(h => baseW[h] || 14);
  const widthTotal = widths.reduce((a, b) => a + b, 0);
  const detCols = Object.fromEntries(widths.map((w, i) => [i, { cellWidth: (w * (RIGHT - M)) / widthTotal }]));
  const detBody = det.body.map(r => (r.group !== undefined
    ? [{ content: r.group, colSpan: det.head.length, styles: { fontStyle: "bold", halign: "left", fillColor: [232, 242, 240], textColor: TEAL } }]
    : r));
  doc.setFont(F, "bold"); doc.setFontSize(10); doc.setTextColor(...TEAL);
  doc.text("Dues detail (amounts in ₹)", M, doc.lastAutoTable.finalY + 9);
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 12,
    head: [det.head],
    body: detBody,
    styles: { ...bodyStyle, fontSize: 7, cellPadding: 1.2, halign: "center", overflow: "linebreak" },
    headStyles: { ...headStyle, halign: "center", fontSize: 7 },
    columnStyles: detCols,
    alternateRowStyles: { fillColor: [247, 250, 249] },
    foot: [det.foot],
    footStyles: { fillColor: [232, 242, 240], textColor: TEAL, fontStyle: "bold", halign: "center" },
    margin: { left: M, right: M },
  });

  // Charges applied: penalty and GST per category, enabled or disabled.
  let cy = doc.lastAutoTable.finalY + 9;
  if (cy > 282 - 50) { doc.addPage(); cy = 20; }
  doc.setFont(F, "bold"); doc.setFontSize(10); doc.setTextColor(...TEAL);
  doc.text("Charges applied", M, cy);
  autoTable(doc, {
    startY: cy + 3,
    head: [["Category", "Penalty on delay", "GST"]],
    body: termsRows(rep),
    styles: { ...bodyStyle, fontSize: 7.5, cellPadding: 1.5, halign: "center" },
    headStyles: { ...headStyle, halign: "center" },
    margin: { left: M, right: M },
  });
  if (rep.platform) {
    doc.setFont(F, "normal"); doc.setFontSize(8); doc.setTextColor(...INK);
    doc.text(`Platform charge: ${rep.platformPercent || 0}% of each payment received, with GST on the charge where the due has GST. Total ${money(det.sum.platform + det.sum.platformGst)}.`, M, doc.lastAutoTable.finalY + 6, { maxWidth: RIGHT - M });
  }
  doc.setFont(F, "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
  const noteY = doc.lastAutoTable.finalY + (rep.platform ? 11 : 6);
  doc.text("Dues are issued on the 1st of each month and must be paid by the 15th. A penalty, where enabled, starts the day after the 15th.", M, noteY, { maxWidth: RIGHT - M });
  const belowNotes = noteY + 8;

  // Amount in words and the signature block
  let y = Math.max(belowNotes, doc.lastAutoTable.finalY + 8);
  if (y > 282 - 60) { doc.addPage(); y = 20; }
  doc.setFont(F, "bold"); doc.setFontSize(8.5); doc.setTextColor(...INK);
  doc.text("Amount in words:", M, y);
  doc.setFont(F, "normal"); doc.setFontSize(9);
  doc.text(amountInWords(s.total), M, y + 5, { maxWidth: RIGHT - M });
  if (st.upiId) {
    doc.setFont(F, "normal"); doc.setFontSize(8.5); doc.setTextColor(...INK);
    doc.text(`Pay by UPI to ${st.upiId} (${soc.name || "Society"}). Quote ${st.no} with your payment.`, M, y + 11, { maxWidth: RIGHT - M });
  }

  y += 20;
  const qr = st.no && rep.verifyToken ? await qrDataUrl(`${window.location.origin}/api/report-verify?t=${rep.verifyToken}`) : null;
  if (qr) {
    doc.addImage(qr, "PNG", M, y, 32, 32);
    doc.setFont(F, "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
    doc.text("Scan to verify this statement.", M, y + 36);
    doc.text(`Statement no. ${st.no}`, M, y + 40);
  }
  const sigX = 120;
  doc.setDrawColor(...INK); doc.setLineWidth(0.3);
  doc.line(sigX, y + 26, RIGHT, y + 26);
  doc.setFont(F, "bold"); doc.setFontSize(9); doc.setTextColor(...INK);
  doc.text("President, RWA", sigX, y + 31);
  doc.setFont(F, "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED);
  doc.text(`${soc.name || rep.society || "Residents' Welfare Association"}`, sigX, y + 35, { maxWidth: RIGHT - sigX });
  doc.text("Name: ______________________     Date: ____________", sigX, y + 41);
  doc.text("Signature and official seal", sigX, y + 48);

  // Footer, watermark and page numbers on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    if (s.total > 0) {
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.09 }));
      doc.setFont(F, "bold"); doc.setFontSize(96); doc.setTextColor(200, 40, 40);
      // Text is drawn from its left end, so start it half its length back from the page centre:
      // the rotated word then sits in the middle of the page.
      const angle = 40, rad = angle * Math.PI / 180, len = doc.getTextWidth("PENDING");
      doc.text("PENDING", W / 2 - (len / 2) * Math.cos(rad), 148.5 + (len / 2) * Math.sin(rad), { angle });
      doc.restoreGraphicsState();
    }
    doc.setDrawColor(...TEAL); doc.setLineWidth(0.4); doc.line(M, 284, RIGHT, 284);
    doc.setFont(F, "normal"); doc.setFontSize(7.5); doc.setTextColor(...MUTED);
    doc.text(`Computer-generated statement${st.no ? ` · ${st.no}` : ""}${st.fingerprint ? ` · Fingerprint ${st.fingerprint}` : ""}. Verify with the QR code.`, M, 288);
    doc.text(`Page ${p} of ${pages}`, RIGHT, 288, { align: "right" });
  }
  return doc;
}

export async function downloadPdf(rep) {
  const doc = await buildPdf(rep);
  doc.save(`rwa-dues-report-${fileStamp()}.pdf`);
}
