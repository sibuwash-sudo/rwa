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
  // Due date when the due has one, otherwise the month the due is for (e.g. "Jan 2025").
  const monthIso = (m) => { const d = new Date("1 " + m + " UTC"); return isNaN(d) ? "" : d.toISOString().slice(0, 10); };
  const dates = open.map(r => r.dueDate || monthIso(r.month || "")).filter(Boolean).sort();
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
    if (!byFlat.has(r.flat)) byFlat.set(r.flat, { flat: r.flat, block: r.block || "", category: r.category || "", main: !!r.main, open: [] });
    if (Number(r.balance) > 0) byFlat.get(r.flat).open.push(r);
  }
  return [...byFlat.values()]
    .map(f => {
      const s = pendencySummary(f.open);
      return { flat: f.flat, block: f.block, category: f.category, main: f.main, total: s.total, count: s.count, duration: s.count ? `${s.period} (${s.count} ${s.count === 1 ? "due" : "dues"})` : "No dues" };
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
  const hasDueDate = rep.rows.some(r => r.dueDate);
  const hasReceipt = rep.rows.some(r => r.receiptNo);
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
  doc.text("STATEMENT OF DUES", RIGHT, 13, { align: "right" });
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
  doc.setFont(F, "bold"); doc.setFontSize(7.5); doc.setTextColor(...TEAL); doc.text("TOTAL DUE", 124, 66);
  doc.setFontSize(17); doc.setTextColor(...INK); doc.text(money(s.total), RIGHT - 4, 82, { align: "right" });
  doc.setFont(F, "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED);
  doc.text(`${s.count} ${s.count === 1 ? "due" : "dues"} · ${flats.length} ${flats.length === 1 ? "flat" : "flats"}`, RIGHT - 4, 73, { align: "right" });

  const headStyle = { fillColor: TEAL, textColor: 255, fontStyle: "bold", font: F };
  const bodyStyle = { fontSize: 8.5, cellPadding: 2, textColor: INK, font: F };
  autoTable(doc, {
    startY: 92,
    head: [["Flat No.", "Block", "Category", "Due duration", "Total due"]],
    body: flats.map(f => [f.flat + (f.main ? " (main)" : ""), f.block || "—", f.category || "—", f.duration, money(f.total)]),
    styles: bodyStyle, headStyles: headStyle, alternateRowStyles: { fillColor: [247, 250, 249] },
    columnStyles: { 4: { halign: "right", fontStyle: "bold" } },
    margin: { left: M, right: M },
  });

  const detailHead = ["Flat", "Month", ...(hasDueDate ? ["Due date"] : []), "Amount", "Paid", "Balance", "Status", ...(hasReceipt ? ["Receipt no."] : [])];
  const detailBody = rep.rows.map(r => {
    const cells = [r.flat, r.month || "—", ...(hasDueDate ? [dayMonthYear(r.dueDate) || "—"] : []), money(r.amount), money(r.paid), money(r.balance), r.status || "", ...(hasReceipt ? [r.receiptNo || "—"] : [])];
    return cells;
  });
  const numCols = {};
  const idxAmt = detailHead.indexOf("Amount"), idxPaid = detailHead.indexOf("Paid"), idxBal = detailHead.indexOf("Balance");
  numCols[idxAmt] = { halign: "right" }; numCols[idxPaid] = { halign: "right" }; numCols[idxBal] = { halign: "right", fontStyle: "bold" };
  doc.setFont(F, "bold"); doc.setFontSize(10); doc.setTextColor(...TEAL);
  doc.text("Dues detail", M, doc.lastAutoTable.finalY + 9);
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 12,
    head: [detailHead],
    body: detailBody,
    styles: { ...bodyStyle, fontSize: 8, cellPadding: 1.8 },
    headStyles: headStyle, alternateRowStyles: { fillColor: [247, 250, 249] },
    columnStyles: numCols,
    foot: [["Total", ...Array(detailHead.length - 2).fill(""), money(s.total)]],
    footStyles: { fillColor: [232, 242, 240], textColor: TEAL, fontStyle: "bold" },
    margin: { left: M, right: M },
  });

  // Amount in words and the signature block
  let y = doc.lastAutoTable.finalY + 8;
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
