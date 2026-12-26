import { useEffect, useState } from "react";
import { api } from "./api.js";

// Any signed-in member (not the committee) can add a flat. Society and flat come from the society's own list.
// Block and floor fill in from the registry. A flat that is not in the registry shows the committee's contacts.
const RELATIONS = [["owner", "I own this flat"], ["family", "I am a family member of the owner"], ["tenant", "I rent this flat"], ["manager", "I look after this flat for the owner"]];
const OCC = [["self", "Lived in by me"], ["rented", "Rented out"], ["vacant", "Kept empty"]];
const DAY_MS = 24 * 60 * 60 * 1000;
// Dates are shown as calendar days; "Not recorded yet" when the registry has none.
const dayText = (iso) => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Not recorded yet";
const whenText = (ms) => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function AddProperty({ user, onError }) {
  const [choices, setChoices] = useState(null);
  const [society, setSociety] = useState("");
  const [flat, setFlat] = useState("");
  const [look, setLook] = useState(null);
  const [kind, setKind] = useState("");
  const [occupancy, setOccupancy] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [mine, setMine] = useState(null);          // this member's pending requests
  const [flatDates, setFlatDates] = useState({});  // registry dates for each flat on the account
  const [changing, setChanging] = useState(null);  // flat whose dates are being changed
  const [newDates, setNewDates] = useState({ allotmentDate: "", possessionDate: "" });

  const loadMine = () => api.myPropertyRequests().then(setMine).catch(e => onError(e.message));
  useEffect(() => {
    api.propertyChoices().then(d => { setChoices(d); setSociety(d.societies[0] || ""); }).catch(e => onError(e.message));
    loadMine();
  }, []);
  useEffect(() => {
    (user.properties || []).forEach(p => api.propertyLookup(p).then(d => setFlatDates(m => ({ ...m, [p]: d }))).catch(() => {}));
  }, [user.properties?.join(",")]);

  const startChange = (p) => {
    const d = flatDates[p] || {};
    setChanging(p); setNewDates({ allotmentDate: d.allotmentDate || "", possessionDate: d.possessionDate || "" });
  };
  const sendChange = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await api.requestDateChange({ flat: changing, ...newDates });
      setMsg(`Sent. The RWA committee will review the new dates for flat ${changing}. They change only after approval.`);
      setChanging(null); loadMine();
    } catch (err) { onError(err.message); } finally { setBusy(false); }
  };
  const remind = async (r) => {
    setMsg("");
    try {
      if (r.type === "date") await api.remindDateRequest(r.id); else await api.remindPropertyRequest(r.id);
      setMsg("Reminder sent to the RWA committee.");
      loadMine();
    } catch (err) { onError(err.message); }
  };
  const pending = mine ? [
    ...mine.requests.map(r => ({ ...r, type: "property" })),
    ...mine.dateRequests.map(r => ({ ...r, type: "date" })),
  ] : [];

  // Look up the flat once the person has typed at least two characters, after a short pause.
  useEffect(() => {
    setLook(null);
    if (flat.trim().length < 2) return;
    const t = setTimeout(() => api.propertyLookup(flat).then(setLook).catch(() => setLook(null)), 300);
    return () => clearTimeout(t);
  }, [flat]);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await api.addProperty({ flat, kind, occupancy });
      setMsg(`Sent. The RWA committee will check and add flat ${flat.toUpperCase()} to your account.`);
      setFlat(""); setKind(""); setOccupancy("");
    } catch (err) { onError(err.message); } finally { setBusy(false); }
  };
  const ready = look?.found && kind && (kind !== "owner" || occupancy);

  return (
    <div className="card">
      <h2>Add property</h2>
      <p className="sub">Add a flat you own, rent or look after. The RWA committee checks it before it is added to your account.</p>
      {msg && <p className="sub" style={{ color: "var(--teal-dark)" }}>{msg}</p>}
      {choices === null ? <div className="empty">Loading…</div> : (
        <form className="form" onSubmit={send}>
          <label>Society
            <select value={society} onChange={e => setSociety(e.target.value)}>
              {choices.societies.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label>Flat no.
            <input list="property-flat-options" autoComplete="off" required placeholder="Start typing, e.g. A-103" value={flat} onChange={e => setFlat(e.target.value)} />
            <datalist id="property-flat-options">{choices.flats.map(f => <option key={f} value={f} />)}</datalist>
          </label>

          {look?.found && (
            <div className="item full">
              <div className="meta"><b>Block:</b> {look.block || "—"} · <b>Floor:</b> {look.floor || "—"} · <b>Type:</b> {look.type || "—"} · <b>Category:</b> {look.category || "Not set by the society"}</div>
              <div className="meta" style={{ marginTop: 6 }}><b>Allotment date:</b> {dayText(look.allotmentDate)} · <b>Possession date:</b> {dayText(look.possessionDate)}</div>
              <div className="meta" style={{ marginTop: 6 }}>{look.maintenance
                ? <><b>Maintenance:</b> ₹{Number(look.maintenance).toLocaleString("en-IN")} per month</>
                : "Monthly maintenance is not set for this category yet."}</div>
            </div>
          )}
          {look && !look.found && (
            <div className="error full" role="alert">
              ⚠️ Flat {look.flat} is not added by the society yet. Please contact the RWA members:
              <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {look.committee.length === 0 && <li>The RWA office (no contact recorded yet)</li>}
                {look.committee.map((c, i) => (
                  <li key={i}><b>{c.name}</b>{c.phone && <> · <a href={`tel:${c.phone}`}>{c.phone}</a></>}{c.email && <> · <a href={`mailto:${c.email}`}>{c.email}</a></>}</li>
                ))}
              </ul>
            </div>
          )}

          {look?.found && (
            <fieldset className="choice-set full">
              <legend>How are you linked to this flat?</legend>
              {RELATIONS.map(([v, l]) => (
                <label className="choice" key={v}>
                  <input type="radio" name="property-kind" value={v} checked={kind === v} onChange={() => setKind(v)} /><span>{l}</span>
                </label>
              ))}
            </fieldset>
          )}
          {look?.found && kind === "owner" && (
            <fieldset className="choice-set full">
              <legend>Is the flat…</legend>
              {OCC.map(([v, l]) => (
                <label className="choice" key={v}>
                  <input type="radio" name="property-occ" value={v} checked={occupancy === v} onChange={() => setOccupancy(v)} /><span>{l}</span>
                </label>
              ))}
            </fieldset>
          )}
          {look?.found && <button className="btn small full" type="submit" disabled={busy || !ready}>{busy ? "Sending…" : "Send to RWA committee"}</button>}
        </form>
      )}
      {user.properties?.length > 0 && (
        <>
          <h3 style={{ marginTop: 16 }}>Your flats</h3>
          {user.properties.map(p => (
            <div className="item" key={p}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span>Flat {p}{p === user.flat ? " (showing now)" : ""}</span>
                <span style={{ display: "flex", gap: 6 }}>
                  {p !== user.flat && <button className="btn small secondary" onClick={() => api.switchProperty(p).then(() => window.location.reload()).catch(e => onError(e.message))}>Switch</button>}
                  <button className="btn small secondary" onClick={() => (changing === p ? setChanging(null) : startChange(p))}>Change dates</button>
                </span>
              </div>
              <div className="meta" style={{ marginTop: 6 }}><b>Allotment date:</b> {dayText(flatDates[p]?.allotmentDate)} · <b>Possession date:</b> {dayText(flatDates[p]?.possessionDate)}</div>
              {changing === p && (
                <form className="form" onSubmit={sendChange} style={{ marginTop: 10, marginBottom: 0 }}>
                  <label>Allotment date<input type="date" required value={newDates.allotmentDate} onChange={e => setNewDates({ ...newDates, allotmentDate: e.target.value })} /></label>
                  <label>Possession date<input type="date" required value={newDates.possessionDate} onChange={e => setNewDates({ ...newDates, possessionDate: e.target.value })} /></label>
                  <div className="full meta">This only sends a request. The RWA committee approves it before the dates change.</div>
                  <button className="btn small full" type="submit" disabled={busy}>{busy ? "Sending…" : "Send date change to RWA committee"}</button>
                </form>
              )}
            </div>
          ))}
        </>
      )}
      {pending.length > 0 && (
        <>
          <h3 style={{ marginTop: 16 }}>Pending with the RWA committee</h3>
          {pending.map(r => {
            const last = r.lastRemindedAt ? Date.parse(r.lastRemindedAt) : 0;
            const canRemind = !last || Date.now() - last >= DAY_MS;
            return (
              <div className="item" key={`${r.type}-${r.id}`}>
                <div className="item-head">
                  <span>{r.type === "date"
                    ? <>Date change for flat {r.flat}: allotment {dayText(r.allotmentDate)}, possession {dayText(r.possessionDate)}</>
                    : <>Request to add flat {r.flat}{r.kind ? ` (${RELATIONS.find(x => x[0] === r.kind)?.[1] || r.kind})` : ""}</>}</span>
                  <button className="btn small secondary" disabled={!canRemind} onClick={() => remind(r)}>{canRemind ? "Remind RWA committee" : "Reminded"}</button>
                </div>
                <div className="meta">
                  {canRemind
                    ? (last ? "You can remind again now." : "Not reminded yet.")
                    : `Reminded ${whenText(last)}. You can remind again after ${whenText(last + DAY_MS)}.`}
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
