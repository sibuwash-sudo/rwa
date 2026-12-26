import { useEffect, useState } from "react";
import { api } from "../api.js";
import { downloadCsv, duesCsv, copyText } from "../duesTools.js";
import { Badge, Empty, Field, Icon, SectionHeading } from "./ui.jsx";
import { dateLabel, money, statusTone } from "./data.js";

const CATEGORIES = ["EWS", "LIG", "MIG", "HIG", "Commercial", "Other"];
const dueAmount = due => Number(due.remaining ?? due.balance ?? due.amount ?? 0);
const matches = (due, query) => [due.flat, due.resident, due.month, due.status, due.receiptNo].some(value => String(value || "").toLowerCase().includes(query));
const sortDues = list => [...list].sort((a, b) => String(b.dueDate || b.paidAt || "").localeCompare(String(a.dueDate || a.paidAt || "")));

function Search({ value, onChange, label }) {
  return <div className="mobile-account-search"><Icon name="search" size={20} /><input aria-label={label} placeholder="Search flat, name, month, status or receipt…" value={value} onChange={e => onChange(e.target.value)} />{value && <button type="button" aria-label="Clear search" onClick={() => onChange("")}><Icon name="close" size={17} /></button>}</div>;
}

function DueRow({ due, onPay, onReceipt, onMarkPaid, canManage, canPay = true, receipt = false }) {
  const paid = due.status === "Paid";
  return <div className="mobile-payment-row"><span className={`mobile-tile ${paid ? "green" : "orange"}`}><Icon name={paid ? "success" : "dues"} size={23} /></span><div className="mobile-row-main"><strong>{due.month || "Maintenance"}{canManage && due.flat ? ` · ${due.flat}` : ""}</strong><span>{paid ? `Paid ${dateLabel(due.paidAt, true)} · ${due.receiptNo || "Receipt available"}` : `Due ${dateLabel(due.dueDate, true)}${due.flat ? ` · Flat ${due.flat}` : ""}`}</span></div><strong className="mobile-payment-amount">{money(dueAmount(due))}</strong><Badge tone={statusTone(due.status)}>{due.status}</Badge>{paid ? <button type="button" className="mobile-icon-button" title="Open receipt" aria-label={`Open receipt for ${due.month || "maintenance"}`} onClick={() => onReceipt(due)}><Icon name="download" size={21} /></button> : <div className="mobile-due-actions">{!receipt && canPay && <button type="button" className="mobile-button orange small" onClick={() => onPay(due)}>Pay now</button>}{canManage && <button type="button" className="mobile-button secondary small" onClick={() => onMarkPaid(due)}>Mark paid</button>}</div>}</div>;
}

function DueForm({ onRecord }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ flat: "", resident: "", amount: "", month: "", dueDate: "" });
  const field = key => e => setForm(value => ({ ...value, [key]: e.target.value }));
  const submit = async e => { e.preventDefault(); setBusy(true); setError(""); try { await onRecord({ ...form, flat: form.flat.trim().toUpperCase(), resident: form.resident.trim(), amount: Number(form.amount) }); setForm({ flat: "", resident: "", amount: "", month: "", dueDate: "" }); setOpen(false); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return <details className="mobile-account-form" open={open} onToggle={e => setOpen(e.currentTarget.open)}><summary><Icon name="plus" size={19} />Record a due<Icon name="chevronDown" size={18} /></summary><form className="mobile-form" onSubmit={submit}><div className="mobile-form-grid"><Field label="Flat"><input required value={form.flat} onChange={field("flat")} placeholder="e.g. A-103" /></Field><Field label="Resident / owner"><input value={form.resident} onChange={field("resident")} placeholder="Optional" /></Field><Field label="Amount (₹)"><input type="number" min="1" step="1" required value={form.amount} onChange={field("amount")} /></Field><Field label="Month"><input required value={form.month} onChange={field("month")} placeholder="e.g. Dec 2026" /></Field><Field label="Due date"><input type="date" value={form.dueDate} onChange={field("dueDate")} /></Field></div>{error && <p className="mobile-form-error" role="alert">{error}</p>}<button type="submit" className="mobile-button primary" disabled={busy}>{busy ? "Saving…" : "Record due"}</button></form></details>;
}

export function DuesPage({ dues, isDemo, canManage, canPay, onPay, onReceipt, onMarkPaid, onRecord, onReceipts }) {
  const [search, setSearch] = useState("");
  const unpaid = dues.filter(due => due.status !== "Paid");
  const paid = dues.filter(due => due.status === "Paid");
  const query = search.trim().toLowerCase();
  const filtered = sortDues(unpaid.filter(due => !query || matches(due, query)));
  const visible = query ? filtered : filtered.slice(0, 10);
  return <><div className="mobile-summary-grid"><div className="mobile-summary"><span className="mobile-tile orange"><Icon name="dues" size={24} /></span><div><span>Outstanding balance</span><strong>{money(unpaid.reduce((sum, due) => sum + dueAmount(due), 0))}</strong></div></div><div className="mobile-summary"><span className="mobile-tile green"><Icon name="success" size={24} /></span><div><span>Collected / paid</span><strong>{money(paid.reduce((sum, due) => sum + Number(due.amount || 0), 0))}</strong></div></div></div><section className="mobile-panel mobile-full-panel"><SectionHeading icon="dues" title="Dues" subtitle={unpaid.length ? `${unpaid.length} unpaid ${unpaid.length === 1 ? "due" : "dues"}. ${isDemo ? "Demo payments do not charge money." : "The RWA office confirms payments and issues receipts."}` : "There are no unpaid dues right now."} />{canManage && <DueForm onRecord={onRecord} />}<Search value={search} onChange={setSearch} label="Search dues" />{query && <p className="mobile-account-count">{filtered.length} {filtered.length === 1 ? "match" : "matches"}</p>}{visible.length ? visible.map(due => <DueRow key={due.id} due={due} onPay={onPay} onReceipt={onReceipt} onMarkPaid={onMarkPaid} canManage={canManage} canPay={canPay} />) : <Empty icon="dues" title={query ? "No matching dues" : "You’re all caught up!"}>{query ? "Try a flat, month or status." : "There are no outstanding maintenance dues."}</Empty>}{!query && filtered.length > 10 && <p className="mobile-account-count">Showing the latest 10 of {filtered.length} dues. Use search to find older dues.</p>}{unpaid.length > 0 && canPay && <button type="button" className="mobile-button orange full mobile-account-pay" onClick={() => onPay({ items: unpaid })}>Pay now {money(unpaid.reduce((sum, due) => sum + dueAmount(due), 0))}<Icon name="arrow" size={19} /></button>}<button type="button" className="mobile-text-button mobile-account-link" onClick={onReceipts}>View receipts <Icon name="chevronRight" size={17} /></button></section></>;
}

export function ReceiptsPage({ dues, onReceipt, onDues }) {
  const [search, setSearch] = useState("");
  const paid = dues.filter(due => due.status === "Paid");
  const query = search.trim().toLowerCase();
  const filtered = sortDues(paid.filter(due => !query || matches(due, query)));
  const visible = query ? filtered : filtered.slice(0, 10);
  return <><div className="mobile-summary-grid"><div className="mobile-summary"><span className="mobile-tile green"><Icon name="receipt" size={24} /></span><div><span>Receipts</span><strong>{paid.length}</strong></div></div><div className="mobile-summary"><span className="mobile-tile green"><Icon name="success" size={24} /></span><div><span>Collected / paid</span><strong>{money(paid.reduce((sum, due) => sum + Number(due.amount || 0), 0))}</strong></div></div></div><section className="mobile-panel mobile-full-panel"><SectionHeading icon="receipt" title="Receipts" subtitle="Paid dues and their receipt numbers." /><Search value={search} onChange={setSearch} label="Search receipts" />{query && <p className="mobile-account-count">{filtered.length} {filtered.length === 1 ? "match" : "matches"}</p>}{visible.length ? visible.map(due => <DueRow key={due.id} due={due} onReceipt={onReceipt} receipt />) : <Empty icon="receipt" title={query ? "No matching receipts" : "No receipts yet"}>{query ? "Try a flat, month or receipt number." : "A receipt appears here after the RWA office confirms a payment."}</Empty>}{!query && filtered.length > 10 && <p className="mobile-account-count">Showing the latest 10 of {filtered.length} receipts. Use search to find older receipts.</p>}<button type="button" className="mobile-text-button mobile-account-link" onClick={onDues}>View unpaid dues <Icon name="chevronRight" size={17} /></button></section></>;
}

export function MaintenanceRates({ canEdit, onChanged, notify }) {
  const [form, setForm] = useState(null);
  const [upi, setUpi] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { let alive = true; api.maintenanceRates().then(value => { if (alive) { setForm(Object.fromEntries(CATEGORIES.map(key => [key, value.rates?.[key] ?? ""]))); setUpi(value.upiId || ""); } }).catch(e => { if (alive) setError(e.message); }); return () => { alive = false; }; }, []);
  const save = async e => { e.preventDefault(); setBusy(true); setError(""); try { const value = await api.saveMaintenanceRates(form, upi.trim()); setForm(Object.fromEntries(CATEGORIES.map(key => [key, value.rates?.[key] ?? ""]))); setUpi(value.upiId || ""); notify("Maintenance rates saved."); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const run = async () => { setBusy(true); setError(""); try { const value = await api.runMonthlyDues(); notify(`${value.created} due(s) created for ${value.month}.`); await onChanged?.(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return <section className="mobile-panel mobile-full-panel"><SectionHeading icon="settings" title="Maintenance rates" subtitle="Monthly maintenance by social category and the society UPI ID." />{error && <p className="mobile-form-error" role="alert">{error}</p>}{form ? <form className="mobile-form" onSubmit={save}><div className="mobile-form-grid">{CATEGORIES.map(key => <Field key={key} label={key}><input type="number" min="0" step="1" inputMode="numeric" disabled={!canEdit} placeholder="Not set" value={form[key]} onChange={e => setForm(value => ({ ...value, [key]: e.target.value }))} /></Field>)}</div><Field label="UPI ID for payments"><input disabled={!canEdit} placeholder="e.g. society@sbi" value={upi} onChange={e => setUpi(e.target.value)} /></Field>{canEdit && <div className="mobile-dialog-actions"><button type="button" className="mobile-button secondary" disabled={busy} onClick={run}>Create this month’s dues now</button><button type="submit" className="mobile-button primary" disabled={busy}>{busy ? "Saving…" : "Save rates"}</button></div>}</form> : <p className="mobile-property-muted">Loading maintenance rates…</p>}</section>;
}

export function ExportPage({ dues, notify }) {
  const [copied, setCopied] = useState(false);
  return <section className="mobile-panel mobile-full-panel"><SectionHeading icon="download" title="Export CSV" subtitle="Download dues and receipts for accounts." /><p className="mobile-detail-text">{dues.length} records are available, including flat, resident, month, amount, status and receipt number.</p><div className="mobile-dialog-actions"><button type="button" className="mobile-button secondary" onClick={async () => { const ok = await copyText(duesCsv(dues)); setCopied(ok); notify(ok ? "CSV copied to clipboard." : "Clipboard unavailable. Use the download button."); }}>Copy CSV</button><button type="button" className="mobile-button primary" onClick={() => { downloadCsv(dues); notify("CSV download requested."); }}><Icon name="download" size={19} />Download CSV</button></div>{copied && <p className="mobile-form-message">CSV copied.</p>}</section>;
}
