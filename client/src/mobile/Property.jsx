import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Badge, Empty, Field, Icon, SectionHeading } from "./ui.jsx";
import { DEMO_PROPERTY_REGISTRY, DEMO_SOCIETY, dateLabel, demoPropertyLookup, flatKey, hasFlat, id, money, propertyDate, reminderReady } from "./data.js";

export const PROPERTY_TABS = [
  { id: "main", label: "Main property", icon: "home" },
  { id: "modify", label: "Modify", icon: "calendar" },
  { id: "add", label: "Add", icon: "plus" },
  { id: "family", label: "Family requests", icon: "users" },
];
const RELATIONS = [["owner", "I own this flat"], ["family", "I am a family member of the owner"], ["tenant", "I rent this flat"], ["manager", "I look after this flat for the owner"]];
const OCCUPANCY = [["self", "Lived in by me"], ["rented", "Rented out"], ["vacant", "Kept empty"]];
const relationLabel = value => RELATIONS.find(([key]) => key === value)?.[1] || value;

function Details({ item }) {
  if (!item?.found) return null;
  return <dl className="mobile-property-details"><div><dt>Block</dt><dd>{item.block || "—"}</dd></div><div><dt>Floor</dt><dd>{item.floor || "—"}</dd></div><div><dt>Type</dt><dd>{item.type || "—"}</dd></div><div><dt>Category</dt><dd>{item.category || "Not set"}</dd></div><div><dt>Monthly maintenance</dt><dd>{item.maintenance ? `${money(item.maintenance)} / month` : "Not set yet"}</dd></div><div><dt>Allotment date</dt><dd>{propertyDate(item.allotmentDate)}</dd></div><div><dt>Possession date</dt><dd>{propertyDate(item.possessionDate)}</dd></div></dl>;
}

function Pending({ items, type, onRemind, busy }) {
  if (!items?.length) return null;
  return <section className="mobile-property-pending"><h3>{type === "date" ? "Date changes pending with the RWA committee" : "Pending with the RWA committee"}</h3>{items.map(item => {
    const ready = reminderReady(item.lastRemindedAt);
    return <article className="mobile-property-request" key={item.id}><div><strong>{type === "date" ? `Flat ${item.flat}: date change` : `Add flat ${item.flat}`}</strong><span>{type === "date" ? `Allotment ${propertyDate(item.allotmentDate)} · Possession ${propertyDate(item.possessionDate)}` : relationLabel(item.kind)}</span>{item.lastRemindedAt && <small>Last reminded {dateLabel(item.lastRemindedAt, true)}. {ready ? "You can remind again now." : "You can remind once every 24 hours."}</small>}</div><button type="button" className="mobile-button secondary small" disabled={!ready || busy === item.id} onClick={() => onRemind(item, type)}>{busy === item.id ? "Sending…" : ready ? "Remind RWA committee" : "Reminded"}</button></article>;
  })}</section>;
}

export function FamilyCard({ requests = [], onDecision, busy = "", compact = false }) {
  if (!requests.length && compact) return null;
  return <section className={`mobile-panel ${compact ? "mobile-family-card" : "mobile-full-panel"}`}><SectionHeading icon="users" title="Family member requests" subtitle={compact ? "People waiting to join your flat." : "Only the owner can approve family members for this flat."} count={requests.length || undefined} />{requests.length ? requests.map(request => <article className="mobile-family-row" key={request.id}><span className="mobile-tile purple"><Icon name="users" size={23} /></span><div><strong>{request.name}</strong><span>{[request.email, request.phone && `Mobile ${request.phone}`].filter(Boolean).join(" · ")}</span></div><div className="mobile-family-actions"><button type="button" className="mobile-button primary small" disabled={busy === request.id} onClick={() => onDecision(request, "approve")}>{busy === request.id ? "Working…" : "Approve"}</button><button type="button" className="mobile-button secondary small" disabled={busy === request.id} onClick={() => onDecision(request, "reject")}>Reject</button></div></article>) : <Empty icon="users" title="No family requests waiting">Approved family members can see this flat’s dues, notices, complaints, visitors and services.</Empty>}</section>;
}

export function CommitteeApprovals({ notify }) {
  const [propertyRequests, setPropertyRequests] = useState([]);
  const [dates, setDates] = useState([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const load = async () => { const [properties, dateRows] = await Promise.all([api.propertyRequests(), api.dateRequests()]); setPropertyRequests(properties); setDates(dateRows); };
  useEffect(() => { load().catch(e => setError(e.message)); }, []);
  const decide = async (item, type, decision) => { setBusy(item.id); setError(""); try { if (type === "date") { if (decision === "approve") await api.approveDateRequest(item.id); else await api.rejectDateRequest(item.id); } else if (decision === "approve") await api.approveProperty(item.id); else await api.rejectProperty(item.id); await load(); notify(decision === "approve" ? "Request approved." : "Request rejected."); } catch (e) { setError(e.message); } finally { setBusy(""); } };
  const rows = (items, type) => items.length ? items.map(item => <article className="mobile-property-request" key={item.id}><div><strong>{item.name} · Flat {item.flat}</strong><span>{type === "date" ? `Now: ${propertyDate(item.current?.allotmentDate)} / ${propertyDate(item.current?.possessionDate)}; requested: ${propertyDate(item.requested?.allotmentDate)} / ${propertyDate(item.requested?.possessionDate)}` : `${relationLabel(item.kind)}${item.occupancy ? ` · ${item.occupancy}` : ""}`}</span>{item.remindedAt && <small>Member reminded you {dateLabel(item.remindedAt, true)}.</small>}</div><div className="mobile-family-actions"><button type="button" className="mobile-button primary small" disabled={busy === item.id} onClick={() => decide(item, type, "approve")}>Approve</button><button type="button" className="mobile-button secondary small" disabled={busy === item.id} onClick={() => decide(item, type, "reject")}>Reject</button></div></article>) : <Empty icon="success" title="No requests waiting">New requests will appear here.</Empty>;
  return <>{error && <p className="mobile-form-error mobile-page-error" role="alert">{error}</p>}<section className="mobile-panel mobile-full-panel"><SectionHeading icon="home" title="Add-property requests" subtitle="Members asking to add a flat to their account." />{rows(propertyRequests, "property")}</section><section className="mobile-panel mobile-full-panel"><SectionHeading icon="calendar" title="Date change requests" subtitle="Dates change only after approval." />{rows(dates, "date")}</section></>;
}

export default function Property({ user, society, isDemo, property, section, onSection, onChange, refresh, notify }) {
  const [choices, setChoices] = useState(null);
  const [societyName, setSocietyName] = useState(society?.name || DEMO_SOCIETY.name);
  const [flat, setFlat] = useState("");
  const [lookup, setLookup] = useState(null);
  const [kind, setKind] = useState("");
  const [occupancy, setOccupancy] = useState("");
  const [dates, setDates] = useState({ allotmentDate: "", possessionDate: "" });
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const main = isDemo ? demoPropertyLookup(user.flat) : property?.main;
  const hasMain = hasFlat(user);
  const others = (user.properties || []).filter(item => item !== user.flat);
  const requests = property?.requests || [];
  const dateRequests = property?.dateRequests || [];
  const familyRequests = property?.familyRequests || [];

  useEffect(() => { setError(""); setMessage(""); }, [section]);
  useEffect(() => {
    if (section !== "add") return;
    if (isDemo) { const list = Object.keys(DEMO_PROPERTY_REGISTRY); setChoices({ societies: [DEMO_SOCIETY.name], flats: list }); setSocietyName(DEMO_SOCIETY.name); return; }
    let active = true;
    api.propertyChoices().then(value => { if (active) { setChoices(value); setSocietyName(value.societies?.[0] || society?.name || ""); } }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [section, isDemo, society?.name]);
  useEffect(() => {
    if (section !== "add") return undefined;
    setLookup(null);
    const key = flatKey(flat);
    if (key.length < 2) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      if (isDemo) { if (active) setLookup(demoPropertyLookup(key)); return; }
      api.propertyLookup(key).then(value => { if (active) setLookup(value); }).catch(() => { if (active) setLookup(null); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [flat, section, isDemo]);
  useEffect(() => { setDates({ allotmentDate: main?.allotmentDate || "", possessionDate: main?.possessionDate || "" }); }, [user.flat, main?.allotmentDate, main?.possessionDate]);

  const sendAdd = async e => {
    e.preventDefault(); setBusy("add"); setError(""); setMessage("");
    try {
      const key = flatKey(flat);
      if (!lookup?.found) throw new Error("Choose a flat from the society registry.");
      if (!kind) throw new Error("Choose how you are linked to this flat.");
      if (kind === "owner" && !occupancy) throw new Error("Tell us whether the flat is lived in, rented out, or kept empty.");
      if (isDemo) {
        if (key === flatKey(user.flat) || (user.properties || []).some(item => flatKey(item) === key)) throw new Error(`Flat ${key} is already on your account.`);
        if (requests.some(item => flatKey(item.flat) === key)) throw new Error(`You already sent a request for flat ${key}. Wait for the committee.`);
        onChange(value => ({ ...value, requests: [...value.requests, { id: id("pr"), flat: key, kind, occupancy, requestedAt: new Date().toISOString(), lastRemindedAt: null }] }));
      } else await api.addProperty({ flat: key, kind, occupancy });
      setFlat(""); setKind(""); setOccupancy(""); setLookup(null);
      setMessage(`Sent. The RWA committee will check and add flat ${key} to your account.`);
      notify("Property request sent to the RWA committee.");
      if (!isDemo) await refresh();
    } catch (e) { setError(e.message); } finally { setBusy(""); }
  };

  const sendDates = async e => {
    e.preventDefault(); setBusy("dates"); setError(""); setMessage("");
    try {
      if (!dates.allotmentDate || !dates.possessionDate) throw new Error("Enter both dates.");
      if (dates.possessionDate < dates.allotmentDate) throw new Error("Possession date cannot be before the allotment date.");
      if (isDemo) {
        if (dateRequests.some(item => flatKey(item.flat) === flatKey(user.flat))) throw new Error(`You already sent a date change for flat ${user.flat}. Wait for the committee.`);
        onChange(value => ({ ...value, dateRequests: [...value.dateRequests, { id: id("dr"), flat: user.flat, ...dates, requestedAt: new Date().toISOString(), lastRemindedAt: null }] }));
      } else await api.requestDateChange({ flat: user.flat, ...dates });
      setMessage(`Sent. The RWA committee will review the new dates for flat ${user.flat}. They change only after approval.`);
      notify("Date change sent to the RWA committee.");
      if (!isDemo) await refresh();
    } catch (e) { setError(e.message); } finally { setBusy(""); }
  };

  const remind = async (item, type) => {
    setBusy(item.id); setError("");
    try {
      if (isDemo) {
        if (!reminderReady(item.lastRemindedAt)) throw new Error("You can remind the committee once every 24 hours.");
        const key = type === "date" ? "dateRequests" : "requests";
        onChange(value => ({ ...value, [key]: value[key].map(row => row.id === item.id ? { ...row, lastRemindedAt: new Date().toISOString() } : row) }));
      } else if (type === "date") await api.remindDateRequest(item.id); else await api.remindPropertyRequest(item.id);
      notify("Reminder recorded for the RWA committee.");
      if (!isDemo) await refresh();
    } catch (e) { setError(e.message); } finally { setBusy(""); }
  };

  const switchFlat = async value => {
    setBusy(value); setError("");
    try {
      if (isDemo) onChange(previous => ({ ...previous, flat: value }));
      else { await api.switchProperty(value); await refresh(); }
      notify(`Flat ${value} is now your main property.`);
    } catch (e) { setError(e.message); } finally { setBusy(""); }
  };

  const familyDecision = async (request, decision) => {
    if (decision === "reject" && !window.confirm(`Reject ${request.name}? They will not be able to sign in for this flat.`)) return;
    setBusy(request.id); setError("");
    try {
      if (isDemo) onChange(value => ({ ...value, familyRequests: value.familyRequests.filter(item => item.id !== request.id) }));
      else { if (decision === "approve") await api.approveFamily(request.id); else await api.rejectFamily(request.id); await refresh(); }
      notify(decision === "approve" ? `${request.name} is approved as a family member.` : `${request.name} was rejected.`);
    } catch (e) { setError(e.message); } finally { setBusy(""); }
  };

  const tabs = PROPERTY_TABS.filter(tab => tab.id !== "family" || user.role === "owner");
  return <><div className="mobile-property-tabs" aria-label="Owner options">{tabs.map(tab => <button type="button" key={tab.id} className={section === tab.id ? "active" : ""} aria-pressed={section === tab.id} onClick={() => onSection(tab.id)}><Icon name={tab.icon} size={19} />{tab.label}{tab.id === "family" && familyRequests.length > 0 && <b>{familyRequests.length}</b>}</button>)}</div>{error && <p className="mobile-form-error mobile-page-error" role="alert">{error}</p>}{message && <p className="mobile-form-note mobile-page-message" role="status"><Icon name="success" size={19} />{message}</p>}
    {section === "main" && <section className="mobile-panel mobile-full-panel"><SectionHeading icon="home" title={hasMain ? `Main property · Flat ${user.flat}` : "Main property"} subtitle="The flat you are working on now." />{!hasMain ? <Empty icon="home" title="No main property yet" action="Add property" onAction={() => onSection("add")}>Add a flat to your account to see its details here.</Empty> : <><div className="mobile-property-address"><span className="mobile-tile green"><Icon name="society" size={28} /></span><div><strong>{society?.name || "Your society"}</strong><span>Flat {user.flat}</span></div><Badge tone="green">Main property</Badge></div>{main?.found ? <Details item={main} /> : <p className="mobile-property-muted">Property details are not available yet.</p>}<button type="button" className="mobile-button secondary" onClick={() => onSection("modify")}><Icon name="calendar" size={18} />Modify dates</button></>}{others.length > 0 && <div className="mobile-other-properties"><h3>Other flats on your account</h3>{others.map(item => <article className="mobile-property-request" key={item}><div><strong>Flat {item}</strong><span>Available on your account</span></div><button type="button" className="mobile-button secondary small" disabled={busy === item} onClick={() => switchFlat(item)}>{busy === item ? "Switching…" : "Make main"}</button></article>)}</div>}</section>}
    {section === "modify" && <section className="mobile-panel mobile-full-panel"><SectionHeading icon="calendar" title={hasMain ? `Modify main property · Flat ${user.flat}` : "Modify main property"} subtitle="Change the allotment and possession dates. The RWA committee must approve the request." />{!hasMain ? <Empty icon="home" title="Add a property first" action="Add property" onAction={() => onSection("add")}>A main flat is needed before its dates can be changed.</Empty> : <><div className="mobile-form-note"><Icon name="info" size={19} /><span>Now: allotment <b>{propertyDate(main?.allotmentDate)}</b> · possession <b>{propertyDate(main?.possessionDate)}</b>.</span></div><form className="mobile-form mobile-property-form" onSubmit={sendDates}><div className="mobile-form-grid"><Field label="Allotment date"><input type="date" required value={dates.allotmentDate} onChange={e => setDates({ ...dates, allotmentDate: e.target.value })} /></Field><Field label="Possession date"><input type="date" required value={dates.possessionDate} onChange={e => setDates({ ...dates, possessionDate: e.target.value })} /></Field></div><button type="submit" className="mobile-button primary" disabled={busy === "dates"}>{busy === "dates" ? "Sending…" : "Send date change to RWA committee"}<Icon name="arrow" size={18} /></button></form></>}<Pending items={dateRequests} type="date" onRemind={remind} busy={busy} /></section>}
    {section === "add" && <section className="mobile-panel mobile-full-panel"><SectionHeading icon="plus" title="Add property" subtitle="Add a flat you own, rent or look after. The RWA committee checks it before it is added." />{choices ? <form className="mobile-form mobile-property-form" onSubmit={sendAdd}><Field label="Society"><select value={societyName} onChange={e => setSocietyName(e.target.value)}>{(choices.societies?.length ? choices.societies : [society?.name || "Your society"]).map(item => <option key={item}>{item}</option>)}</select></Field><Field label="Flat no."><input list="mobile-property-flats" autoComplete="off" required placeholder="Start typing, e.g. A-103" value={flat} onChange={e => setFlat(e.target.value)} /><datalist id="mobile-property-flats">{(choices.flats || []).map(item => <option key={item} value={item} />)}</datalist></Field>{lookup?.found && <><Details item={lookup} /><fieldset className="mobile-property-choice"><legend>How are you linked to this flat?</legend>{RELATIONS.map(([value, label]) => <label key={value}><input type="radio" name="mobile-property-kind" value={value} checked={kind === value} onChange={() => setKind(value)} />{label}</label>)}</fieldset>{kind === "owner" && <fieldset className="mobile-property-choice"><legend>Is the flat…</legend>{OCCUPANCY.map(([value, label]) => <label key={value}><input type="radio" name="mobile-property-occupancy" value={value} checked={occupancy === value} onChange={() => setOccupancy(value)} />{label}</label>)}</fieldset>}<button type="submit" className="mobile-button primary" disabled={busy === "add" || !kind || (kind === "owner" && !occupancy)}>{busy === "add" ? "Sending…" : "Send to RWA committee"}<Icon name="arrow" size={18} /></button></>}{lookup && !lookup.found && <div className="mobile-form-note"><Icon name="alert" size={19} /><span>Flat {lookup.flat} is not added by the society yet. Please contact the RWA office.{lookup.committee?.length > 0 && <span className="mobile-property-contacts">{lookup.committee.map((item, index) => <span key={index}>{item.name}{item.phone && <> · <a href={`tel:${item.phone}`}>{item.phone}</a></>}</span>)}</span>}</span></div>}</form> : <p className="mobile-property-muted">Loading property options…</p>}<Pending items={requests} type="property" onRemind={remind} busy={busy} /></section>}
    {section === "family" && user.role === "owner" && <FamilyCard requests={familyRequests} onDecision={familyDecision} busy={busy} />}
  </>;
}
