import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { sitePath } from "../paths.js";
import { openReceipt, receiptHtml } from "../duesTools.js";
import { startPayment } from "../upi.js";
import { Avatar, Badge, Brand, Empty, Field, Icon, Modal, SectionHeading, Toast } from "./ui.jsx";
import Property, { CommitteeApprovals, FamilyCard } from "./Property.jsx";
import { DuesPage, ExportPage, MaintenanceRates, ReceiptsPage } from "./Accounts.jsx";
import { DEMO_DATA, DEMO_PROPERTY, DEMO_SOCIETY, DEMO_STORAGE, DEMO_USER, EMPTY_DATA, EMPTY_PROPERTY, NAV_ITEMS, PREF_STORAGE, QUICK_ACTIONS, dateLabel, demoPropertyLookup, flatKey, hasFlat, id, money, propertyAccount, readStored, relativeDate, serviceIcon, statusTone, store, timeLabel } from "./data.js";
import "@fontsource-variable/manrope";
import "./mobile.css";
import "./updates.css";

const VIEWS = ["home", "society", "dues", "receipts", "complaints", "services", "visitors", "property", "rates", "export", "approvals", "profile", "settings"];
const DEMO_PERMISSIONS = ["notices.read", "services.read", "dues.read.own", "complaints.read.own", "complaints.create", "bookings.read.own", "bookings.create", "visitors.read.own", "visitors.create"];
const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === "true";
const NATIVE_APP = import.meta.env.VITE_NATIVE_APP === "true";
const accountPath = STATIC_DEMO ? "https://rwasewa.gritias.com/login?next=/app" : `${sitePath("login/")}?next=${encodeURIComponent(sitePath("mobile/"))}`;
const dashboardPath = STATIC_DEMO ? "https://rwasewa.gritias.com/app" : sitePath("app/");
const websitePath = NATIVE_APP ? "https://rwasewa.gritias.com/" : sitePath("welcome/");
const MOBILE_NAV = ["home", "society", "services", "visitors", "property", "profile"];
const TODAY = new Date();
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const getView = () => { const value = new URLSearchParams(window.location.search).get("view"); return VIEWS.includes(value) ? value : "home"; };
const getPropertySection = () => { const value = new URLSearchParams(window.location.search).get("section"); return ["main", "modify", "add", "family"].includes(value) ? value : "main"; };
const getInitialModal = () => { const value = new URLSearchParams(window.location.search).get("action"); return ["complaint", "visitor"].includes(value) ? { type: value, item: null } : null; };
const activityIcon = (type) => ({ payment: "dues", visitor: "visitors", complaint: "complaints", service: "services" }[type] || "activity");
const activityTone = (type) => ({ payment: "green", visitor: "purple", complaint: "blue", service: "orange" }[type] || "green");
const noticeTone = (notice) => notice.tag === "Utilities" ? "blue" : notice.tag === "Meeting" ? "orange" : "green";
const noticeIcon = (notice) => notice.icon || (notice.tag === "Utilities" ? "water" : notice.tag === "Meeting" ? "meeting" : "security");
const serviceTone = (service) => ({ electrician: "orange", plumber: "blue", cleaning: "purple", ac: "green", painter: "pink", doctor: "red" }[serviceIcon(service.trade)] || "green");
const matchesService = (service, filter) => {
  const type = serviceIcon(service.trade);
  if (filter === "All") return true;
  if (filter === "Other") return !["electrician", "plumber", "cleaning", "ac"].includes(type);
  return type === filter.toLowerCase();
};

function initialData() {
  const stored = readStored(DEMO_STORAGE, {});
  const previousDues = Array.isArray(stored.dues) ? stored.dues : DEMO_DATA.dues;
  const dues = !stored.property && !previousDues.some(due => due.id === "d-b1") ? [...previousDues, DEMO_DATA.dues.find(due => due.id === "d-b1")] : previousDues;
  return { ...DEMO_DATA, ...stored, dues, property: { ...DEMO_PROPERTY, ...stored.property } };
}

function NoticeRow({ notice, onClick, compact = false, read = false }) {
  return <button type="button" className={`mobile-notice-row${compact ? " compact" : ""}`} onClick={() => onClick(notice)}><span className={`mobile-tile ${noticeTone(notice)}`}><Icon name={noticeIcon(notice)} size={22} /></span><span className="mobile-row-main"><strong>{notice.title}</strong><span>{notice.tag || "Notice"}<i />{relativeDate(notice.createdAt)}{notice.createdAt && `, ${timeLabel(notice.createdAt)}`}</span></span>{notice.important ? <Badge tone="orange">Important</Badge> : notice.tag === "Meeting" ? <Badge tone="purple">Meeting</Badge> : <Badge tone="green">{notice.tag || "Notice"}</Badge>}<Icon name="chevronRight" size={18} className="mobile-row-chevron" />{!read && <i className="mobile-unread" aria-label="Unread" />}</button>;
}

function ActivityRow({ item }) {
  return <div className="mobile-activity-row"><span className={`mobile-tile ${activityTone(item.type)}`}><Icon name={activityIcon(item.type)} size={21} /></span><div className="mobile-row-main"><strong>{item.title}</strong><span>{item.description}</span></div><span className="mobile-activity-date">{relativeDate(item.at)}</span></div>;
}

function ComplaintForm({ user, onSubmit, busy }) {
  const [form, setForm] = useState({ title: "", category: "Maintenance", priority: "Medium", notes: "" });
  const [photo, setPhoto] = useState(null);
  const [gps, setGps] = useState(null);
  const [locationMessage, setLocationMessage] = useState("");
  const field = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }));
  const selectPhoto = (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setLocationMessage("Choose a photo smaller than 10 MB."); return; }
    const image = new Image(); const url = URL.createObjectURL(file);
    image.onload = () => { const scale = Math.min(1, 640 / Math.max(image.width, image.height)); const canvas = document.createElement("canvas"); canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale); canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height); setPhoto(canvas.toDataURL("image/jpeg", .72)); URL.revokeObjectURL(url); };
    image.onerror = () => { URL.revokeObjectURL(url); setLocationMessage("That photo could not be opened. Try another image."); };
    image.src = url;
  };
  const locate = () => {
    if (!navigator.geolocation) { setLocationMessage("Location is not available on this device."); return; }
    setLocationMessage("Finding your location…");
    navigator.geolocation.getCurrentPosition(p => { setGps({ lat: +p.coords.latitude.toFixed(4), lng: +p.coords.longitude.toFixed(4), label: `GPS ±${Math.round(p.coords.accuracy || 0)}m` }); setLocationMessage("Location added to your complaint."); }, () => setLocationMessage("Location could not be accessed. You can still submit without it."), { timeout: 7000 });
  };
  return <form className="mobile-form" onSubmit={e => { e.preventDefault(); onSubmit({ ...form, title: form.title.trim(), notes: form.notes.trim(), flat: user.flat, raisedBy: user.name, ...(photo ? { photo } : {}), ...(gps ? { gps } : {}) }); }}><div className="mobile-form-note"><Icon name="info" size={19} /><span>Tell us what needs attention at <b>Flat {user.flat || "—"}</b>.</span></div><Field label="What’s the issue?"><input required maxLength="120" placeholder="e.g. Water leakage in the bathroom" value={form.title} onChange={field("title")} /></Field><div className="mobile-form-grid"><Field label="Category"><select value={form.category} onChange={field("category")}>{["Maintenance", "Electrical", "Plumbing", "Civil", "Cleaning", "Lift", "Safety", "Nuisance", "Other"].map(x => <option key={x}>{x}</option>)}</select></Field><Field label="Priority"><select value={form.priority} onChange={field("priority")}>{["Low", "Medium", "High"].map(x => <option key={x}>{x}</option>)}</select></Field></div><Field label="More details (optional)"><textarea rows="3" placeholder="Anything else we should know?" value={form.notes} onChange={field("notes")} /></Field><div className="mobile-attachments"><label className="mobile-button secondary"><Icon name="camera" size={19} />{photo ? "Change photo" : "Add photo"}<input type="file" accept="image/*" capture="environment" onChange={selectPhoto} /></label><button type="button" className="mobile-button secondary" onClick={locate}><Icon name={gps ? "check" : "location"} size={19} />{gps ? "Location added" : "Add location"}</button></div>{photo && <img className="mobile-photo-preview" src={photo} alt="Complaint attachment preview" />}{locationMessage && <p className="mobile-form-message" role="status">{locationMessage}</p>}<button className="mobile-button primary full" type="submit" disabled={busy || !form.title.trim()}>{busy ? <Icon name="loading" className="mobile-spin" size={20} /> : <Icon name="plus" size={20} />}{busy ? "Submitting…" : "Submit complaint"}</button></form>;
}

function VisitorForm({ user, onSubmit, busy }) {
  const [name, setName] = useState(""); const [purpose, setPurpose] = useState("Guest");
  return <form className="mobile-form" onSubmit={e => { e.preventDefault(); onSubmit({ name: name.trim(), purpose, hostFlat: user.flat }); }}><div className="mobile-form-note"><Icon name="security" size={21} /><span>Let the gate know who to expect at <b>Flat {user.flat || "—"}</b>.</span></div><Field label="Visitor’s name"><input required maxLength="80" placeholder="e.g. Anjali Sharma" value={name} onChange={e => setName(e.target.value)} /></Field><Field label="Purpose of visit"><select value={purpose} onChange={e => setPurpose(e.target.value)}>{["Guest", "Delivery", "Plumber visit", "Electrician visit", "Housekeeping", "Family / Friend", "Other"].map(x => <option key={x}>{x}</option>)}</select></Field><button className="mobile-button primary full" type="submit" disabled={busy || !name.trim()}>{busy ? <Icon name="loading" className="mobile-spin" size={20} /> : <Icon name="visitors" size={20} />}{busy ? "Creating pass…" : "Create visitor pass"}</button></form>;
}

function BookingForm({ service, onSubmit, busy }) {
  const [date, setDate] = useState(todayIso()); const [slot, setSlot] = useState("Morning (9 AM – 12 PM)");
  return <form className="mobile-form" onSubmit={e => { e.preventDefault(); onSubmit({ serviceId: service.id, slot: `${dateLabel(`${date}T12:00:00`, true)} · ${slot}` }); }}><div className="mobile-booking-person"><span className={`mobile-tile ${serviceTone(service)}`}><Icon name={serviceIcon(service.trade)} size={27} /></span><div><strong>{service.name}</strong><span>{service.trade}</span></div><Badge tone="green"><Icon name="star" size={13} />{service.rating || "New"}</Badge></div><Field label="Preferred date"><input type="date" required min={todayIso()} value={date} onChange={e => setDate(e.target.value)} /></Field><Field label="Preferred time"><select value={slot} onChange={e => setSlot(e.target.value)}>{["Morning (9 AM – 12 PM)", "Afternoon (12 PM – 4 PM)", "Evening (4 PM – 8 PM)"].map(x => <option key={x}>{x}</option>)}</select></Field><div className="mobile-form-note"><Icon name="info" size={20} /><span>Listed price: <b>{service.price || "Ask provider"}</b>. The provider will confirm availability.</span></div><button className="mobile-button primary full" type="submit" disabled={busy}>{busy ? <Icon name="loading" className="mobile-spin" size={20} /> : <Icon name="calendar" size={20} />}{busy ? "Booking…" : "Request booking"}</button></form>;
}

export default function MobileApp() {
  const [view, setView] = useState(getView);
  const [propertySection, setPropertySection] = useState(getPropertySection);
  const [data, setData] = useState(initialData);
  const [session, setSession] = useState(null);
  const [society, setSociety] = useState(DEMO_SOCIETY);
  const [preferences, setPreferences] = useState(() => ({ notifications: true, ...readStored(PREF_STORAGE, {}) }));
  const [modal, setModal] = useState(getInitialModal);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [familyBusy, setFamilyBusy] = useState("");
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [filters, setFilters] = useState({ complaints: "All", services: "All", visitors: "All", society: "All notices" });
  const [installEvent, setInstallEvent] = useState(null);
  const mainRef = useRef(null);
  const searchRef = useRef(null);
  const isDemo = !session;
  const user = session?.user || { ...DEMO_USER, flat: data.property?.flat || DEMO_USER.flat, properties: data.property?.properties || DEMO_PROPERTY.properties };
  const can = (...permissions) => permissions.some(p => isDemo ? DEMO_PERMISSIONS.includes(p) : session?.permissions?.includes(p));
  const memberAccount = isDemo || propertyAccount(user);
  const hasProperties = hasFlat(user) || (user.properties || []).length > 0;
  const showProperty = memberAccount && hasProperties;
  const showDues = can("dues.read.all", "dues.read.own");
  const canPay = isDemo || can("dues.read.own");
  const navVisible = item => item.id === "property" ? showProperty : ["dues", "receipts"].includes(item.id) ? showDues : ["rates", "export"].includes(item.id) ? can("dues.read.all") : item.id === "approvals" ? can("users.manage") : true;
  const visibleNav = NAV_ITEMS.filter(navVisible);
  const open = (type, item = null) => { setError(""); setModal({ type, item }); };
  const close = useCallback(() => { setModal(null); setError(""); const url = new URL(window.location.href); if (url.searchParams.has("action")) { url.searchParams.delete("action"); window.history.replaceState({}, "", url); } }, []);
  const notify = useCallback((message) => setToast(message), []);
  const dismissToast = useCallback(() => setToast(""), []);

  const navigate = useCallback((next, section) => {
    if (!VIEWS.includes(next)) return;
    const propertyTab = section || "main";
    setView(next); setPropertySection(propertyTab); setSearch(""); setSearchFocused(false); setModal(null); setError("");
    const url = new URL(window.location.href); url.searchParams.delete("action"); url.searchParams.delete("section"); if (next === "home") url.searchParams.delete("view"); else url.searchParams.set("view", next); if (next === "property" && propertyTab !== "main") url.searchParams.set("section", propertyTab);
    if (url.href !== window.location.href) window.history.pushState({}, "", url);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  useEffect(() => { const pop = () => { setView(getView()); setPropertySection(getPropertySection()); setModal(null); }; window.addEventListener("popstate", pop); return () => window.removeEventListener("popstate", pop); }, []);
  useEffect(() => {
    const shortcut = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (window.matchMedia("(max-width: 760px)").matches) { setModal({ type: "search", item: null }); } else { searchRef.current?.querySelector("input")?.focus(); } } };
    window.addEventListener("keydown", shortcut); return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => { if (isDemo) store(DEMO_STORAGE, data); }, [data, isDemo]);
  useEffect(() => { store(PREF_STORAGE, preferences); }, [preferences]);
  useEffect(() => { document.title = "RWA Sewa — Your society, connected"; }, []);
  useEffect(() => {
    const install = e => { e.preventDefault(); setInstallEvent(e); };
    window.addEventListener("beforeinstallprompt", install);
    return () => window.removeEventListener("beforeinstallprompt", install);
  }, []);
  useEffect(() => {
    const outside = e => { if (searchRef.current && !searchRef.current.contains(e.target)) setSearchFocused(false); };
    document.addEventListener("mousedown", outside); return () => document.removeEventListener("mousedown", outside);
  }, []);

  const loadLive = useCallback(async (me) => {
    const allowed = (...p) => p.some(x => me.permissions?.includes(x));
    const safe = (ok, fn, fallback = []) => ok ? fn().catch(() => fallback) : Promise.resolve(fallback);
    const propertyAllowed = propertyAccount(me.user);
    const [stats, notices, dues, complaints, services, visitors, bookings, propertyRequests, mainProperty, family] = await Promise.all([
      api.stats().catch(() => null), safe(allowed("notices.read"), api.notices), safe(allowed("dues.read.all", "dues.read.own"), api.dues), safe(allowed("complaints.read.all", "complaints.read.own"), api.complaints), safe(allowed("services.read"), api.services), safe(allowed("visitors.read.all", "visitors.read.own"), api.visitors), safe(allowed("bookings.read.all", "bookings.read.own", "bookings.read.provider"), api.bookings),
      safe(propertyAllowed, api.myPropertyRequests, {}), safe(propertyAllowed && hasFlat(me.user), () => api.propertyLookup(me.user.flat), null), safe(me.user.role === "owner", api.familyRequests, {}),
    ]);
    setSociety(stats?.society?.name ? stats.society : { name: "Your society", area: "", city: "", towers: 0, flats: 0 });
    setData({ ...EMPTY_DATA, notices, dues, complaints, services, visitors, bookings, property: { ...EMPTY_PROPERTY, flat: me.user.flat, properties: me.user.properties || [], main: mainProperty?.found ? mainProperty : null, requests: propertyRequests.requests || [], dateRequests: propertyRequests.dateRequests || [], familyRequests: family.requests || [] } });
  }, []);

  const refresh = useCallback(async () => {
    const me = await api.auth.session();
    if (me.user) { setSession(me); await loadLive(me); }
  }, [loadLive]);

  useEffect(() => {
    let alive = true;
    const check = () => { if (!navigator.onLine) return; api.auth.session().then(async me => { if (!alive || !me.user) return; setSession(me); await loadLive(me); }).catch(() => {}); };
    check(); window.addEventListener("online", check);
    return () => { alive = false; window.removeEventListener("online", check); };
  }, [loadLive]);

  const setFilter = (page, value) => setFilters(f => ({ ...f, [page]: value }));
  const addActivity = (previous, type, title, description) => [{ id: id("a"), type, title, description, at: new Date().toISOString() }, ...(previous.activity || [])];
  const showNotice = (notice) => { setData(d => ({ ...d, read: [...new Set([...(d.read || []), notice.id])] })); open("notice", notice); };
  const unread = data.notices.filter(n => !(data.read || []).includes(n.id)).length;
  const property = data.property || (isDemo ? DEMO_PROPERTY : EMPTY_PROPERTY);
  const scope = item => flatKey(item.flat || item.hostFlat) === flatKey(user.flat);
  const scopedDues = isDemo || !can("dues.read.all") ? data.dues.filter(scope) : data.dues;
  const scopedComplaints = isDemo || !can("complaints.read.all") ? data.complaints.filter(scope) : data.complaints;
  const scopedVisitors = isDemo || !can("visitors.read.all") ? data.visitors.filter(scope) : data.visitors;
  const pending = scopedDues.filter(d => d.status !== "Paid");
  const pendingTotal = pending.reduce((sum, due) => sum + Number(due.remaining ?? due.balance ?? due.amount ?? 0), 0);
  const activeDue = pending[0] || scopedDues[0];
  const openComplaints = scopedComplaints.filter(c => c.status !== "Resolved").length;
  const upcoming = data.notices.find(n => n.tag === "Meeting") || null;
  const updateProperty = updater => setData(previous => ({ ...previous, property: updater(previous.property || DEMO_PROPERTY) }));
  const decideFamily = async (request, decision) => {
    if (decision === "reject" && !window.confirm(`Reject ${request.name}? They will not be able to sign in for this flat.`)) return;
    setFamilyBusy(request.id);
    try {
      if (isDemo) updateProperty(value => ({ ...value, familyRequests: value.familyRequests.filter(item => item.id !== request.id) }));
      else { if (decision === "approve") await api.approveFamily(request.id); else await api.rejectFamily(request.id); await refresh(); }
      notify(decision === "approve" ? `${request.name} is approved as a family member.` : `${request.name} was rejected.`);
    } catch (e) { notify(e.message); } finally { setFamilyBusy(""); }
  };

  const action = async (type, payload) => {
    setBusy(true); setError("");
    try {
      if (type === "complaint") {
        if (!can("complaints.create")) throw new Error("Your role cannot raise complaints.");
        const item = isDemo ? { id: id("c"), status: "Open", createdAt: new Date().toISOString(), ...payload } : await api.createComplaint(payload);
        setData(d => ({ ...d, complaints: [item, ...d.complaints], activity: addActivity(d, "complaint", "Complaint raised", item.title) }));
        notify("Your complaint has been submitted.");
      } else if (type === "visitor") {
        if (!can("visitors.create")) throw new Error("Your role cannot create visitor passes.");
        const item = isDemo ? { id: id("v"), status: "Expected", inAt: null, createdAt: new Date().toISOString(), ...payload } : await api.createVisitor(payload);
        setData(d => ({ ...d, visitors: [item, ...d.visitors], activity: addActivity(d, "visitor", "Visitor pass created", `${item.name} · ${item.purpose}`) }));
        notify(`Visitor pass created for ${item.name}.`);
      } else if (type === "service") {
        if (!can("bookings.create")) throw new Error("Your role cannot book services.");
        const service = data.services.find(s => s.id === payload.serviceId);
        const item = isDemo ? { id: id("b"), serviceName: `${service.name} — ${service.trade}`, status: "Requested", createdAt: new Date().toISOString(), ...payload } : await api.createBooking(payload);
        setData(d => ({ ...d, bookings: [item, ...d.bookings], activity: addActivity(d, "service", "Service requested", service.name) }));
        notify(`Booking requested with ${service.name}.`);
      } else if (type === "pay") {
        const items = (payload?.items || (payload ? [payload] : pending)).filter(due => due && due.status !== "Paid");
        if (!items.length) return close();
        if (isDemo) {
          const paidAt = new Date().toISOString();
          const paid = items.map((due, index) => ({ ...due, status: "Paid", receiptNo: `RS-DEMO-${String(Date.now()).slice(-6)}${items.length > 1 ? `-${index + 1}` : ""}`, paidAt }));
          setData(d => ({ ...d, dues: d.dues.map(due => paid.find(item => item.id === due.id) || due), activity: addActivity(d, "payment", "Maintenance paid", `${money(paid.reduce((sum, item) => sum + Number(item.amount || 0), 0))} · ${paid.length === 1 ? paid[0].receiptNo : `${paid.length} receipts`}`) }));
          notify("Demo payment recorded. No money was charged.");
        } else {
          const message = await startPayment(items);
          if (message) throw new Error(message);
          notify("UPI app requested. The RWA office will confirm your payment and issue a receipt.");
        }
      }
      setModal(null);
    } catch (e) { setError(e.message || "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  };

  const showReceipt = (due) => { if (NATIVE_APP) open("receipt", due); else if (!openReceipt(due, society.name)) notify("Please allow pop-ups to open your receipt."); };
  const recordDue = async payload => {
    try { const item = await api.createDue(payload); setData(d => ({ ...d, dues: [item, ...d.dues] })); notify("Due recorded."); }
    catch (e) { notify(e.message); throw e; }
  };
  const markPaid = async due => {
    if (!window.confirm(`Mark ${due.month || "this due"} for flat ${due.flat} as paid?`)) return;
    try { const item = await api.updateDue(due.id, { status: "Paid" }); setData(d => ({ ...d, dues: d.dues.map(row => row.id === item.id ? item : row) })); notify("Payment marked paid and receipt issued."); }
    catch (e) { notify(e.message); }
  };

  const install = async () => {
    if (NATIVE_APP || window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone) { notify("RWA Sewa is already installed on this device."); return; }
    if (installEvent) { try { await installEvent.prompt(); const choice = await installEvent.userChoice; if (choice.outcome === "accepted") notify("RWA Sewa was added to your home screen."); setInstallEvent(null); } catch { open("install"); } }
    else open("install");
  };

  const doQuick = (item) => { if (VIEWS.includes(item.action)) navigate(item.action, item.section); else open(item.action); };
  const quickActions = QUICK_ACTIONS.filter(item => item.id !== "pay" || canPay);
  const moreActions = [...quickActions, ...(showProperty ? [{ id: "property", title: "My property", description: "Main property, Modify and Add", icon: "home", color: "green", action: "property" }] : []), ...(showDues ? [{ id: "dues", title: "Dues", description: "Unpaid maintenance dues", icon: "dues", color: "orange", action: "dues" }, { id: "receipts", title: "Receipts", description: "Paid dues and receipts", icon: "receipt", color: "blue", action: "receipts" }] : [])];
  const logout = async () => { try { await api.auth.logout(); } catch { /* still leave the local screen */ } window.location.assign(sitePath("mobile")); };
  const resetDemo = () => { setData(DEMO_DATA); store(DEMO_STORAGE, DEMO_DATA); close(); notify("The demo has been reset."); };
  const allRead = () => { setData(d => ({ ...d, read: d.notices.map(n => n.id) })); notify("All notifications marked as read."); };
  const getSearch = () => {
    const q = search.trim().toLowerCase(); if (!q) return [];
    const nav = visibleNav.filter(x => x.label.toLowerCase().includes(q)).map(x => ({ key: x.id, title: x.label, subtitle: "Go to page", icon: x.icon, action: () => navigate(x.id) }));
    const shortcuts = showProperty ? [{ id: "main", title: "Main property", icon: "home" }, { id: "modify", title: "Modify property dates", icon: "calendar" }, { id: "add", title: "Add property", icon: "plus" }, ...(user.role === "owner" ? [{ id: "family", title: "Family member requests", icon: "users" }] : [])].filter(item => item.title.toLowerCase().includes(q)).map(item => ({ key: `property-${item.id}`, title: item.title, subtitle: "Owner", icon: item.icon, action: () => navigate("property", item.id) })) : [];
    const notices = data.notices.filter(n => `${n.title} ${n.tag}`.toLowerCase().includes(q)).map(n => ({ key: n.id, title: n.title, subtitle: "Society notice", icon: "notice", action: () => { setSearch(""); setSearchFocused(false); showNotice(n); } }));
    const services = data.services.filter(s => `${s.name} ${s.trade}`.toLowerCase().includes(q)).map(s => ({ key: s.id, title: s.name, subtitle: s.trade, icon: serviceIcon(s.trade), action: () => { setSearch(""); setSearchFocused(false); open("service", s); } }));
    return [...nav, ...shortcuts, ...notices, ...services].slice(0, 7);
  };

  const renderSearch = () => <div className="mobile-search-results">{getSearch().length ? getSearch().map(item => <button type="button" key={item.key} onClick={item.action}><span className="mobile-tile green"><Icon name={item.icon} size={19} /></span><span><strong>{item.title}</strong><small>{item.subtitle}</small></span><Icon name="chevronRight" size={17} /></button>) : <p>No matches for “{search}”. Try dues, visitors or a service.</p>}</div>;

  const renderHome = () => <>
    <div className="mobile-page-heading"><div><div className="mobile-eyebrow">YOUR NEIGHBOURHOOD, A LITTLE CLOSER.</div><h1>Good morning, {user.name?.split(" ")[0] || "resident"}! <Icon name="sun" size={27} className="mobile-wave" /></h1><p>Here’s what’s happening in your society today.</p></div><div className="mobile-today"><Icon name="calendar" size={19} /><div><strong>{TODAY.toLocaleDateString("en-IN", { weekday: "long" })}</strong><span>{TODAY.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</span></div></div></div>
    <section className="mobile-hero" aria-labelledby="mobile-hero-title"><div className="mobile-hero-copy"><div className="mobile-hero-kicker"><span /> BETTER LIVING STARTS HERE.</div><h2 id="mobile-hero-title">A little closer<br />to <em>home.</em></h2><p>Everything you need for a happier,<br className="mobile-desktop-break" /> better-connected society.</p><button type="button" className="mobile-hero-button" onClick={() => navigate("society")}>Explore your society <Icon name="arrowUp" size={18} /></button></div><div className="mobile-hero-art"><img src={sitePath("images/mobile-community.svg")} alt="Illustration of homes and trees in a green neighbourhood" width="490" height="290" /></div><div className="mobile-hero-stamp"><Icon name="heart" size={17} /><span>Made for<br /><b>better together.</b></span></div></section>
    <section className="mobile-quick" aria-labelledby="mobile-quick-title"><SectionHeading title="Quick actions" subtitle="Little things that make life easier." id="mobile-quick-title" action="View all" onAction={() => open("more")} /><div className="mobile-quick-grid">{quickActions.map(item => <button type="button" key={item.id} className="mobile-quick-card" onClick={() => doQuick(item)}><span className={`mobile-tile ${item.color}`}><Icon name={item.icon} size={23} /></span><Icon name="arrowUp" size={18} className="mobile-quick-arrow" /><strong>{item.title}</strong><small>{item.description}</small></button>)}</div></section>
    {memberAccount && !hasProperties && <section className="mobile-panel mobile-home-property"><SectionHeading icon="home" title="Add property" subtitle="Link a flat to your account so you can see its dues and details." action="Add property" onAction={() => navigate("property", "add")} /></section>}
    {user.role === "owner" && property.familyRequests?.length > 0 && <FamilyCard requests={property.familyRequests} onDecision={decideFamily} busy={familyBusy} compact />}
    <div className="mobile-home-grid"><div className="mobile-home-main"><section className="mobile-panel mobile-notices" aria-labelledby="mobile-notices-title"><SectionHeading icon="notice" title="Society noticeboard" count={unread || undefined} id="mobile-notices-title" action="View all" onAction={() => navigate("society")} />{data.notices.length ? <div className="mobile-notice-list">{data.notices.slice(0, 3).map(n => <NoticeRow key={n.id} notice={n} onClick={showNotice} compact read={(data.read || []).includes(n.id)} />)}</div> : <Empty icon="notice" title="All quiet for now">New society updates will appear here.</Empty>}</section><section className="mobile-panel mobile-activity" aria-labelledby="mobile-activity-title"><SectionHeading icon="activity" title="Recent activity" id="mobile-activity-title" action="View all" onAction={() => open("activity")} />{data.activity.length ? <div>{[...data.activity].sort((a,b) => new Date(b.at) - new Date(a.at)).slice(0, 2).map(a => <ActivityRow key={a.id} item={a} />)}</div> : <Empty icon="activity" title="Nothing to show yet">Your recent activity will appear here.</Empty>}</section></div><div className="mobile-home-aside">{showDues && <section className="mobile-panel mobile-dues-card" aria-labelledby="mobile-dues-title"><SectionHeading icon="dues" title="My dues" id="mobile-dues-title" /><div className="mobile-due-top"><div><span>{pending.length ? `${pending.length} ${pending.length === 1 ? "due" : "dues"} pending` : "Maintenance"}</span><strong>{money(pendingTotal)}</strong><small>{pending.length ? (can("dues.read.all") && !isDemo ? "Outstanding across the society" : `Outstanding · Flat ${activeDue?.flat || user.flat}`) : "No maintenance dues pending"}</small></div><Badge tone={activeDue?.status === "Paid" ? "green" : pending.length ? "orange" : "green"} dot>{activeDue?.status === "Paid" || !pending.length ? "All paid" : activeDue?.status === "Overdue" ? "Overdue" : "Due"}</Badge></div><div className="mobile-due-date"><Icon name="clock" size={17} /><span>{activeDue?.status === "Paid" ? `Paid ${dateLabel(activeDue.paidAt, true)}` : activeDue?.dueDate ? `Due on ${dateLabel(activeDue.dueDate, true)}` : "No payment due right now"}</span></div><button type="button" className="mobile-button orange full" onClick={() => pending.length ? open("pay", pending.length > 1 ? { items: pending } : activeDue) : navigate("dues")}>{pending.length ? `Pay now ${money(pendingTotal)}` : "View payments"}<Icon name="arrow" size={19} /></button><div className="mobile-payment-note"><Icon name="security" size={15} />{isDemo ? "Demo payment · no money is charged" : "Pay with UPI; the RWA office confirms it"}</div><button type="button" className="mobile-text-button mobile-home-dues-link" onClick={() => navigate("dues")}>Open dues & receipts <Icon name="chevronRight" size={15} /></button></section>}<section className="mobile-panel mobile-event" aria-labelledby="mobile-event-title"><SectionHeading icon="calendar" title="Coming up" id="mobile-event-title" />{upcoming ? <><div className="mobile-event-body"><div className="mobile-event-date"><span>{upcoming.eventDate ? new Date(`${upcoming.eventDate}T12:00:00`).toLocaleDateString("en-IN", { month: "short" }).toUpperCase() : "RWA"}</span><strong>{upcoming.eventDate ? new Date(`${upcoming.eventDate}T12:00:00`).getDate() : "•"}</strong></div><div><h3>{upcoming.title}</h3><p>{upcoming.eventTime ? `${upcoming.eventTime} · ${upcoming.eventLocation || "Society"}` : "See the notice for details"}</p></div></div><button type="button" className="mobile-text-button" onClick={() => showNotice(upcoming)}>View details <Icon name="arrow" size={17} /></button></> : <p className="mobile-event-empty">No upcoming events right now.</p>}</section></div></div>
    <footer className="mobile-footer"><span>Made for better together. <Icon name="heart" size={14} /></span><span>RWA Sewa · {isDemo ? "Resident demo" : "Resident app"}</span></footer>
  </>;

  const pageHeader = (title, subtitle, actionText, actionIcon, actionFn) => <div className="mobile-page-heading"><div><div className="mobile-eyebrow">YOUR SOCIETY, CONNECTED.</div><h1>{title}<span className="mobile-title-dot">.</span></h1><p>{subtitle}</p></div>{actionText && <button type="button" className="mobile-button primary" onClick={actionFn}><Icon name={actionIcon || "plus"} size={20} />{actionText}</button>}</div>;
  const tabs = (page, items) => <div className="mobile-filters" aria-label={`${page} filters`}>{items.map(item => <button type="button" key={item} className={filters[page] === item ? "active" : ""} aria-pressed={filters[page] === item} onClick={() => setFilter(page, item)}>{item}</button>)}</div>;

  const renderSociety = () => <>{pageHeader("My society", "Good things happen when we stay connected.")}<div className="mobile-society-banner"><span className="mobile-tile green"><Icon name="society" size={29} /></span><div><h2>{society.name}</h2><p><Icon name="map" size={17} />{society.area || "Your neighbourhood"}</p></div><Badge tone="green" dot>{isDemo ? "Demo society" : "Your society"}</Badge></div><section className="mobile-panel mobile-full-panel"><SectionHeading icon="notice" title="Noticeboard" subtitle="The latest updates from your RWA office." count={data.notices.length} />{tabs("society", ["All notices", "Utilities", "Meeting", "Security"])}{data.notices.filter(n => filters.society === "All notices" || n.tag === filters.society).length ? data.notices.filter(n => filters.society === "All notices" || n.tag === filters.society).map(n => <NoticeRow key={n.id} notice={n} onClick={showNotice} read={(data.read || []).includes(n.id)} />) : <Empty icon="notice" title="No notices here yet">Check back soon for updates from your society.</Empty>}</section></>;

  const renderDues = () => <>{pageHeader("Dues & payments", "A clearer picture of what’s due and what’s paid.")}{showDues ? <DuesPage dues={scopedDues} isDemo={isDemo} canManage={can("dues.manage")} canPay={canPay} onPay={due => open("pay", due)} onReceipt={showReceipt} onMarkPaid={markPaid} onRecord={recordDue} onReceipts={() => navigate("receipts")} /> : <section className="mobile-panel"><Empty icon="dues" title="Dues are managed by the owner">Your role does not have access to maintenance dues.</Empty></section>}</>;
  const renderReceipts = () => <>{pageHeader("Receipts", "Paid dues and the receipts issued by your RWA office.")}{showDues ? <ReceiptsPage dues={scopedDues} onReceipt={showReceipt} onDues={() => navigate("dues")} /> : <section className="mobile-panel"><Empty icon="receipt" title="Dues are managed by the owner">Your role does not have access to maintenance receipts.</Empty></section>}</>;
  const renderProperty = () => <>{pageHeader("Owner", "Manage your main property, dates and family requests.")}{memberAccount ? <Property user={user} society={society} isDemo={isDemo} property={property} section={propertySection === "family" && user.role !== "owner" ? "main" : propertySection} onSection={section => navigate("property", section)} onChange={updateProperty} refresh={refresh} notify={notify} /> : <section className="mobile-panel"><Empty icon="home" title="Property options are for members">Committee accounts can review requests under Approvals.</Empty></section>}</>;

  const renderComplaints = () => <>{pageHeader("Complaints", "Tell us what needs attention. We’ll help you track it.", can("complaints.create") ? "Raise complaint" : null, "plus", () => open("complaint"))}<section className="mobile-panel mobile-full-panel"><SectionHeading icon="complaints" title="My complaints" count={scopedComplaints.length} />{tabs("complaints", ["All", "Open", "In Progress", "Resolved"])}{scopedComplaints.filter(c => filters.complaints === "All" || c.status === filters.complaints).length ? scopedComplaints.filter(c => filters.complaints === "All" || c.status === filters.complaints).map(c => <button type="button" className="mobile-complaint-row" key={c.id} onClick={() => open("complaintDetail", c)}><span className={`mobile-tile ${statusTone(c.priority)}`}><Icon name="complaints" size={23} /></span><div className="mobile-row-main"><strong>{c.title}</strong><span>{c.category} <i /> {dateLabel(c.createdAt, true)} <i /> Flat {c.flat}</span></div><Badge tone={statusTone(c.status)} dot>{c.status}</Badge><Icon name="chevronRight" size={19} /></button>) : <Empty icon="complaints" title={filters.complaints === "All" ? "No complaints yet" : `No ${filters.complaints.toLowerCase()} complaints`} action={can("complaints.create") ? "Raise a complaint" : null} onAction={() => open("complaint")}>We’re here if something needs fixing.</Empty>}</section></>;

  const renderServices = () => <>{pageHeader("Services", "Trusted people for the little things that matter.")}<section className="mobile-panel mobile-full-panel"><SectionHeading icon="services" title="Find a little help" subtitle="Local service providers for your society." />{tabs("services", ["All", "Electrician", "Plumber", "Cleaning", "AC", "Other"])}<div className="mobile-service-grid">{data.services.filter(s => matchesService(s, filters.services)).map(s => <article className="mobile-service-card" key={s.id}><div><span className={`mobile-tile ${serviceTone(s)}`}><Icon name={serviceIcon(s.trade)} size={26} /></span><Badge tone={s.available ? "green" : "neutral"} dot>{s.available ? "Available" : "Unavailable"}</Badge></div><h3>{s.name}</h3><p>{s.trade}</p><div className="mobile-service-rating"><Icon name="star" size={16} /><strong>{s.rating || "New"}</strong><span>({s.jobs || 0} jobs)</span></div><div className="mobile-service-bottom"><strong>{s.price || "Ask provider"}</strong><button type="button" className="mobile-button secondary small" disabled={!s.available || !can("bookings.create")} onClick={() => open("service", s)}>Book <Icon name="arrow" size={16} /></button></div></article>)}</div>{!data.services.length && <Empty icon="services" title="No services listed yet">Your RWA office can add local service providers.</Empty>}</section>{data.bookings.length > 0 && <section className="mobile-panel mobile-full-panel"><SectionHeading icon="calendar" title="My bookings" count={data.bookings.length} />{data.bookings.map(b => <div key={b.id} className="mobile-payment-row"><span className="mobile-tile orange"><Icon name="services" size={22} /></span><div className="mobile-row-main"><strong>{b.serviceName}</strong><span>{b.slot}</span></div><Badge tone={statusTone(b.status)}>{b.status}</Badge></div>)}</section>}</>;

  const renderVisitors = () => <>{pageHeader("Visitors", "A warm welcome starts at the gate.", can("visitors.create") ? "Invite visitor" : null, "visitors", () => open("visitor"))}<section className="mobile-panel mobile-full-panel"><SectionHeading icon="visitors" title="Visitor passes" count={scopedVisitors.length} />{tabs("visitors", ["All", "Expected", "Inside", "Exited"])}{scopedVisitors.filter(v => filters.visitors === "All" || v.status === filters.visitors).length ? scopedVisitors.filter(v => filters.visitors === "All" || v.status === filters.visitors).map(v => <div className="mobile-visitor-row" key={v.id}><span className="mobile-tile purple"><Icon name="visitors" size={23} /></span><div className="mobile-row-main"><strong>{v.name}</strong><span>{v.purpose} <i /> Flat {v.hostFlat}</span></div><Badge tone={statusTone(v.status)} dot>{v.status}</Badge></div>) : <Empty icon="visitors" title="No visitors here yet" action={can("visitors.create") ? "Invite a visitor" : null} onAction={() => open("visitor")}>Create a pass so the gate knows who to expect.</Empty>}</section></>;

  const renderProfile = () => <>{pageHeader(view === "settings" ? "Settings" : "My profile", view === "settings" ? "Make RWA Sewa feel a little more like you." : "A little more about you and your home.")}<section className="mobile-panel mobile-profile"><Avatar name={user.name} /><div><h2>{user.name}</h2><p>{user.roleLabel || "Resident"} · Flat {user.flat || "—"}</p><Badge tone="green"><Icon name="security" size={15} />{user.verified ? "Verified resident" : "Registered member"}</Badge></div></section>{(showProperty || showDues) && <section className="mobile-panel mobile-full-panel"><SectionHeading icon="home" title="Your account" />{showProperty && <button type="button" className="mobile-setting-row clickable" onClick={() => navigate("property")}><span className="mobile-tile green"><Icon name="home" size={23} /></span><div><strong>Owner / My property</strong><span>Main property, Modify, Add and family requests.</span></div><Icon name="chevronRight" size={20} /></button>}{showDues && <><button type="button" className="mobile-setting-row clickable" onClick={() => navigate("dues")}><span className="mobile-tile orange"><Icon name="dues" size={23} /></span><div><strong>Dues & payments</strong><span>See unpaid dues and payment options.</span></div><Icon name="chevronRight" size={20} /></button><button type="button" className="mobile-setting-row clickable" onClick={() => navigate("receipts")}><span className="mobile-tile blue"><Icon name="receipt" size={23} /></span><div><strong>Receipts</strong><span>View paid dues and receipt numbers.</span></div><Icon name="chevronRight" size={20} /></button></>}</section>}<section className="mobile-panel mobile-full-panel"><SectionHeading icon="settings" title="Preferences" /><div className="mobile-setting-row"><span className="mobile-tile green"><Icon name="bell" size={23} /></span><div><strong>In-app notifications</strong><span>Show unread society updates in your notification bell.</span></div><button type="button" role="switch" aria-label="In-app notifications" aria-checked={preferences.notifications} className={`mobile-toggle${preferences.notifications ? " on" : ""}`} onClick={() => setPreferences(p => ({ ...p, notifications: !p.notifications }))}><i /></button></div><button type="button" className="mobile-setting-row clickable" onClick={install}><span className="mobile-tile orange"><Icon name="mobile" size={23} /></span><div><strong>{NATIVE_APP ? "Android app installed" : "Install RWA Sewa"}</strong><span>{NATIVE_APP ? "You’re using the RWA Sewa Android app." : "Add the app to your home screen."}</span></div><Icon name="chevronRight" size={20} /></button><a className="mobile-setting-row clickable" href={websitePath} target={NATIVE_APP ? "_blank" : undefined} rel={NATIVE_APP ? "noopener noreferrer" : undefined}><span className="mobile-tile blue"><Icon name="globe" size={23} /></span><div><strong>Visit the RWA Sewa website</strong><span>Learn more about the platform.</span></div><Icon name="external" size={19} /></a><a className="mobile-setting-row clickable" href={dashboardPath}><span className="mobile-tile purple"><Icon name="society" size={23} /></span><div><strong>Open the web dashboard</strong><span>Access the full RWA office dashboard.</span></div><Icon name="external" size={19} /></a></section><section className="mobile-panel mobile-full-panel"><SectionHeading icon="help" title="Help & account" /><button type="button" className="mobile-setting-row clickable" onClick={() => open("help")}><span className="mobile-tile green"><Icon name="help" size={23} /></span><div><strong>Help & support</strong><span>We’re here when you need us.</span></div><Icon name="chevronRight" size={20} /></button>{isDemo ? <><a className="mobile-setting-row clickable" href={accountPath}><span className="mobile-tile orange"><Icon name="login" size={23} /></span><div><strong>Sign in to your account</strong><span>Use your own society and flat.</span></div><Icon name="chevronRight" size={20} /></a><button type="button" className="mobile-setting-row clickable" onClick={() => open("reset")}><span className="mobile-tile blue"><Icon name="activity" size={23} /></span><div><strong>Reset demo data</strong><span>Start over with the sample society.</span></div><Icon name="chevronRight" size={20} /></button></> : <button type="button" className="mobile-setting-row clickable" onClick={logout}><span className="mobile-tile red"><Icon name="logout" size={23} /></span><div><strong>Sign out</strong><span>Leave your account on this device.</span></div><Icon name="chevronRight" size={20} /></button>}</section></>;

  const renderModal = () => {
    if (!modal) return null;
    const { type, item } = modal;
    if (type === "complaint") return <Modal title="Raise a complaint" subtitle="A better home starts with being heard." onClose={close}><ComplaintForm user={user} onSubmit={p => action("complaint", p)} busy={busy} />{error && <p className="mobile-form-error" role="alert">{error}</p>}</Modal>;
    if (type === "visitor") return <Modal title="Invite a visitor" subtitle="Give your guests a smoother arrival." onClose={close}><VisitorForm user={user} onSubmit={p => action("visitor", p)} busy={busy} />{error && <p className="mobile-form-error" role="alert">{error}</p>}</Modal>;
    if (type === "service") return <Modal title="Book a service" subtitle="A little help goes a long way." onClose={close}><BookingForm service={item} onSubmit={p => action("service", p)} busy={busy} />{error && <p className="mobile-form-error" role="alert">{error}</p>}</Modal>;
    if (type === "notice") return <Modal title={item.title} subtitle={`${item.tag || "Notice"} · ${dateLabel(item.createdAt, true)}`} onClose={close}><div className={`mobile-modal-feature ${noticeTone(item)}`}><Icon name={noticeIcon(item)} size={31} /></div><p className="mobile-detail-text">{item.body}</p><div className="mobile-detail-author"><Icon name="society" size={19} /><span>Posted by <b>{item.author || "RWA Office"}</b></span></div><button type="button" className="mobile-button primary full" onClick={close}>Got it <Icon name="check" size={19} /></button></Modal>;
    if (type === "complaintDetail") return <Modal title={item.title} subtitle={`${item.category} · ${dateLabel(item.createdAt, true)}`} onClose={close}><div className="mobile-detail-badges"><Badge tone={statusTone(item.status)} dot>{item.status}</Badge><Badge tone={statusTone(item.priority)}>{item.priority} priority</Badge></div><p className="mobile-detail-text">{item.notes || "No additional details were provided."}</p><div className="mobile-detail-author"><Icon name="home" size={19} /><span>Flat <b>{item.flat}</b> · {item.raisedBy}</span></div>{item.photo && <img className="mobile-photo-preview" src={item.photo} alt="Complaint attachment" />}{item.gps && <p className="mobile-form-message"><Icon name="map" size={18} />{item.gps.label || `${item.gps.lat}, ${item.gps.lng}`}</p>}<button type="button" className="mobile-button primary full" onClick={close}>Done <Icon name="check" size={19} /></button></Modal>;
    if (type === "pay") {
      const items = (item?.items || [item || activeDue]).filter(due => due && due.status !== "Paid");
      const total = items.reduce((sum, due) => sum + Number(due.remaining ?? due.balance ?? due.amount ?? 0), 0);
      return <Modal title={items.length ? "Pay maintenance dues" : "All caught up!"} subtitle={items.length ? "A little care keeps our society running." : "Your maintenance payments are up to date."} onClose={close}>{items.length ? <><div className="mobile-pay-amount"><span>{items.length === 1 ? `Maintenance · ${items[0].month}` : `${items.length} maintenance dues`}</span><strong>{money(total)}</strong><small>Flat {items[0].flat || user.flat} · {society.name}</small></div><div className="mobile-form-note"><Icon name="info" size={21} /><span>{isDemo ? "This is a demo payment. No money will be charged and you’ll get a sample receipt." : "This opens your UPI app. The RWA office confirms the payment and issues the receipt; the app cannot confirm it automatically."}</span></div>{error && <p className="mobile-form-error" role="alert">{error}</p>}<button type="button" className="mobile-button orange full" disabled={busy} onClick={() => action("pay", items.length === 1 ? items[0] : { items })}>{busy ? <Icon name="loading" className="mobile-spin" size={20} /> : <Icon name="card" size={21} />}{busy ? (isDemo ? "Recording…" : "Opening UPI…") : isDemo ? `Pay ${money(total)} (demo)` : `Pay now ${money(total)} with UPI`}</button></> : <><Empty icon="success" title="You’re all paid up!">There are no outstanding maintenance dues.</Empty><button type="button" className="mobile-button primary full" onClick={() => navigate("dues")}>View payments <Icon name="arrow" size={19} /></button></>}</Modal>;
    }
    if (type === "receipt") return <Modal title="Maintenance receipt" subtitle={item.receiptNo || item.month} onClose={close}><iframe className="mobile-receipt-frame" title="Maintenance receipt" srcDoc={receiptHtml(item, society.name)} /><button type="button" className="mobile-button primary full" onClick={close}>Done <Icon name="check" size={19} /></button></Modal>;
    if (type === "activity") return <Modal title="Recent activity" subtitle="The little things happening around your home." onClose={close}>{data.activity.length ? [...data.activity].sort((a,b) => new Date(b.at) - new Date(a.at)).map(a => <ActivityRow key={a.id} item={a} />) : <Empty icon="activity" title="Nothing to show yet">Your recent activity will appear here.</Empty>}</Modal>;
    if (type === "notifications") return <Modal title="Notifications" subtitle="A little update from your neighbourhood." onClose={close}>{preferences.notifications && data.notices.length ? <><button type="button" className="mobile-text-button mobile-mark-read" onClick={allRead}>Mark all as read <Icon name="check" size={17} /></button>{data.notices.map(n => <NoticeRow key={n.id} notice={n} onClick={showNotice} read={(data.read || []).includes(n.id)} />)}</> : <Empty icon="bell" title={preferences.notifications ? "You’re all caught up!" : "Notifications are off"}>{preferences.notifications ? "New society updates will appear here." : "Turn on in-app notifications in Settings to see updates."}</Empty>}</Modal>;
    if (type === "install") return <Modal title="Take Sewa with you." subtitle="Add RWA Sewa to your home screen for a little more convenience." onClose={close}><div className="mobile-install-art"><img src={sitePath("brand/logo-mark.png")} alt="RWA Sewa" width="78" height="78" /><Icon name="mobile" size={37} /></div><div className="mobile-install-step"><b>01</b><div><strong>On iPhone or iPad</strong><p>Open this page in Safari, tap Share, then choose <b>Add to Home Screen</b>.</p></div></div><div className="mobile-install-step"><b>02</b><div><strong>On Android or desktop</strong><p>Open your browser menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p></div></div><button type="button" className="mobile-button primary full" onClick={close}>Got it <Icon name="check" size={19} /></button></Modal>;
    if (type === "help") return <Modal title="We’re here to help." subtitle="A little support goes a long way." onClose={close}><a className="mobile-setting-row clickable" href="mailto:help@rwasewa.in"><span className="mobile-tile green"><Icon name="mail" size={24} /></span><div><strong>Email us</strong><span>help@rwasewa.in</span></div><Icon name="external" size={19} /></a><a className="mobile-setting-row clickable" href="tel:+919354547375"><span className="mobile-tile orange"><Icon name="phone" size={24} /></span><div><strong>Call or text</strong><span>+91 93545 47375</span></div><Icon name="external" size={19} /></a><details className="mobile-help-faq"><summary>How do I join my society?</summary><p>Sign in with your account or sign up with Google. The RWA office can verify you and link your flat.</p></details><details className="mobile-help-faq"><summary>Is this real resident data?</summary><p>The resident demo uses fictional data. When signed in, the app shows only the information your role is allowed to see.</p></details></Modal>;
    if (type === "society") return <Modal title="Your society" subtitle="A place to call home." onClose={close}><div className="mobile-society-choice"><span className="mobile-tile green"><Icon name="society" size={27} /></span><div><strong>{society.name}</strong><span>{society.area || "Your neighbourhood"}</span></div><Icon name="check" size={22} /></div>{isDemo && <div className="mobile-form-note"><Icon name="info" size={20} /><span>You’re exploring a fictional society. Sign in to use your own.</span></div>}<a className="mobile-button primary full" href={accountPath}>{isDemo ? "Sign in to your society" : "Manage account"}<Icon name="arrow" size={19} /></a></Modal>;
    if (type === "more") return <Modal title="What can we help with?" subtitle="A few little things to make today easier." onClose={close}><div className="mobile-more-grid">{moreActions.map(a => <button type="button" key={a.id} onClick={() => doQuick(a)}><span className={`mobile-tile ${a.color}`}><Icon name={a.icon} size={25} /></span><strong>{a.title}</strong><Icon name="chevronRight" size={18} /></button>)}</div></Modal>;
    if (type === "search") return <Modal title="Find something" subtitle="Search your society, services and more." onClose={close}><div className="mobile-modal-search"><Icon name="search" size={21} /><input aria-label="Search RWA Sewa" placeholder="Try dues, visitors or a service…" value={search} onChange={e => setSearch(e.target.value)} /></div>{search ? renderSearch() : <p className="mobile-search-hint">Start typing to find what you need.</p>}</Modal>;
    if (type === "reset") return <Modal title="Reset the demo?" subtitle="This only resets sample data on this device." onClose={close}><p className="mobile-detail-text">Your demo complaints, visitor passes, bookings, payments, property requests and family requests will return to their original sample values.</p><div className="mobile-dialog-actions"><button type="button" className="mobile-button secondary" onClick={close}>Cancel</button><button type="button" className="mobile-button orange" onClick={resetDemo}>Reset demo <Icon name="arrow" size={18} /></button></div></Modal>;
    return null;
  };

  return <div className="mobile-app"><a className="mobile-skip" href="#mobile-main">Skip to content</a><aside className="mobile-sidebar"><button type="button" className="mobile-brand-button" onClick={() => navigate("home")} aria-label="RWA Sewa home"><Brand /></button><button type="button" className="mobile-society-switch" onClick={() => open("society")}><span className="mobile-society-icon"><Icon name="society" size={22} /></span><span><strong>{society.name}</strong><small>{society.area?.split(",")[0] || "Your neighbourhood"}</small></span><Icon name="chevronDown" size={17} /></button><div className="mobile-nav-label">WORKSPACE</div><nav aria-label="Main navigation">{visibleNav.map(item => <button type="button" key={item.id} className={`mobile-nav-item${view === item.id ? " active" : ""}`} aria-current={view === item.id ? "page" : undefined} onClick={() => navigate(item.id)}><Icon name={item.icon} size={21} /><span>{item.label}</span>{item.id === "complaints" && openComplaints > 0 && <b>{openComplaints}</b>}{item.id === "dues" && pending.length > 0 && <i />}</button>)}</nav><div className="mobile-nav-label support">SUPPORT</div><nav aria-label="Support"><button type="button" className="mobile-nav-item" onClick={() => open("help")}><Icon name="help" size={21} /><span>Help & support</span></button><button type="button" className={`mobile-nav-item${view === "settings" || view === "profile" ? " active" : ""}`} onClick={() => navigate("settings")}><Icon name="settings" size={21} /><span>Settings</span></button></nav><div className="mobile-sidebar-bottom"><div className="mobile-install-card"><span className="mobile-install-icon"><Icon name="mobile" size={23} /></span><strong>Take Sewa with you.</strong><p>Add RWA Sewa to your<br />home screen.</p><button type="button" onClick={install}>Install app <Icon name="arrowUp" size={17} /></button></div><button type="button" className="mobile-sidebar-profile" onClick={() => navigate("profile")}><Avatar name={user.name} /><span><strong>{user.name}</strong><small>Flat {user.flat || "—"} · Resident</small></span><Icon name="chevronRight" size={19} /></button></div></aside><div className="mobile-workspace"><header className="mobile-topbar"><div className="mobile-breadcrumb"><Icon name="home" size={19} /><span>/</span><strong>{view === "home" ? "Overview" : NAV_ITEMS.find(x => x.id === view)?.label || (view === "profile" ? "My profile" : "Settings")}</strong></div><button type="button" className="mobile-brand-button mobile-mobile-brand" onClick={() => navigate("home")} aria-label="RWA Sewa home"><Brand compact /></button><div className="mobile-top-actions"><div className="mobile-search" ref={searchRef}><Icon name="search" size={20} /><input aria-label="Search RWA Sewa" placeholder="Search anything…" value={search} onFocus={() => setSearchFocused(true)} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === "Escape") setSearchFocused(false); if (e.key === "Enter" && getSearch()[0]) getSearch()[0].action(); }} /><kbd>⌘ K</kbd>{searchFocused && search && renderSearch()}</div><button type="button" className="mobile-icon-button mobile-mobile-search" aria-label="Search" onClick={() => open("search")}><Icon name="search" size={23} /></button><button type="button" className="mobile-icon-button mobile-notification-button" aria-label="Notifications" onClick={() => open("notifications")}><Icon name="bell" size={23} />{preferences.notifications && unread > 0 && <i />}</button><span className="mobile-top-divider" /><button type="button" className="mobile-avatar-button" aria-label="Open profile" onClick={() => navigate("profile")}><Avatar name={user.name} small /><Icon name="chevronDown" size={16} /></button></div></header><main className="mobile-main" id="mobile-main" ref={mainRef}>{view === "home" ? renderHome() : view === "society" ? renderSociety() : view === "dues" ? renderDues() : view === "receipts" ? renderReceipts() : view === "complaints" ? renderComplaints() : view === "services" ? renderServices() : view === "visitors" ? renderVisitors() : view === "property" ? renderProperty() : view === "rates" ? <>{pageHeader("Maintenance rates", "Manage society maintenance and UPI payments.")}{can("dues.read.all") ? <MaintenanceRates canEdit={can("dues.manage")} onChanged={refresh} notify={notify} /> : <Empty icon="settings" title="Committee access required">Only the RWA office can manage maintenance rates.</Empty>}</> : view === "export" ? <>{pageHeader("Export CSV", "Export dues and receipts for accounts.")}{can("dues.read.all") ? <ExportPage dues={scopedDues} notify={notify} /> : <Empty icon="download" title="Committee access required">Only the RWA office can export society dues.</Empty>}</> : view === "approvals" ? <>{pageHeader("Approvals", "Review property and date-change requests.")}{can("users.manage") ? <CommitteeApprovals notify={notify} /> : <Empty icon="users" title="Committee access required">Only the RWA office can review these requests.</Empty>}</> : renderProfile()}</main></div><nav className="mobile-bottom-nav" aria-label="Mobile navigation">{MOBILE_NAV.filter(item => item !== "property" || showProperty).map(item => { const nav = item === "profile" ? { id: "profile", label: "Profile", icon: "users" } : NAV_ITEMS.find(n => n.id === item); return <button type="button" key={item} className={view === item || (item === "profile" && view === "settings") ? "active" : ""} aria-current={view === item ? "page" : undefined} onClick={() => navigate(item)}><Icon name={nav.icon} size={23} /><span>{nav.label === "My society" ? "Society" : nav.label}</span></button>; })}</nav>{renderModal()}<Toast message={toast} onClose={dismissToast} /></div>;
}
