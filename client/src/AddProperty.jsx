import { useEffect, useState } from "react";
import { api } from "./api.js";

// Property screens for a signed-in member (not the committee).
//   only="add":    the add-property form (society, flat, how linked) and the add requests waiting for the committee.
//   only="modify": change the dates of the main flat. Only a request; the committee approves it.
const RELATIONS = [["owner", "I own this flat"], ["family", "I am a family member of the owner"], ["tenant", "I rent this flat"], ["manager", "I look after this flat for the owner"]];
const OCC = [["self", "Lived in by me"], ["rented", "Rented out"], ["vacant", "Kept empty"]];
const DAY_MS = 24 * 60 * 60 * 1000;
export const dayText = (iso) => iso ? new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "Not recorded yet";
const whenText = (ms) => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// A pending request with its reminder. A member can remind the committee once every 24 hours.
function PendingRow({ r, label, onRemind }) {
  const last = r.lastRemindedAt ? Date.parse(r.lastRemindedAt) : 0;
  const canRemind = !last || Date.now() - last >= DAY_MS;
  return (
    <div className="item">
      <div className="item-head">
        <span>{label}</span>
        <button className="btn small secondary" disabled={!canRemind} onClick={() => onRemind(r)}>{canRemind ? "Remind RWA committee" : "Reminded"}</button>
      </div>
      <div className="meta">
        {canRemind
          ? (last ? "You can remind again now." : "Not reminded yet.")
          : `Reminded ${whenText(last)}. You can remind again after ${whenText(last + DAY_MS)}.`}
      </div>
    </div>
  );
}

export default function AddProperty({ user, onError, only = "add" }) {
  const isAdd = only === "add";
  const [choices, setChoices] = useState(null);
  const [society, setSociety] = useState("");
  const [flat, setFlat] = useState("");
  const [look, setLook] = useState(null);
  const [kind, setKind] = useState("");
  const [occupancy, setOccupancy] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [mine, setMine] = useState(null);             // this member's pending requests
  const [mainLook, setMainLook] = useState(null);     // registry details of the main flat
  const [newDates, setNewDates] = useState({ allotmentDate: "", possessionDate: "" });
  const hasMain = !!user.flat && user.flat !== "-";

  const loadMine = () => api.myPropertyRequests().then(setMine).catch(e => onError(e.message));
  useEffect(() => { loadMine(); }, []);
  useEffect(() => {
    if (!isAdd) return;
    api.propertyChoices().then(d => { setChoices(d); setSociety(d.societies[0] || ""); }).catch(e => onError(e.message));
  }, [isAdd]);
  // Look up the flat once the person has typed at least two characters, after a short pause.
  useEffect(() => {
    if (!isAdd) return;
    setLook(null);
    if (flat.trim().length < 2) return;
    const t = setTimeout(() => api.propertyLookup(flat).then(setLook).catch(() => setLook(null)), 300);
    return () => clearTimeout(t);
  }, [flat, isAdd]);
  useEffect(() => {
    if (isAdd || !hasMain) return;
    api.propertyLookup(user.flat).then(d => {
      setMainLook(d);
      setNewDates({ allotmentDate: d.allotmentDate || "", possessionDate: d.possessionDate || "" });
    }).catch(() => {});
  }, [user.flat, isAdd]);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await api.addProperty({ flat, kind, occupancy });
      setMsg(`Sent. The RWA committee will check and add flat ${flat.toUpperCase()} to your account.`);
      setFlat(""); setKind(""); setOccupancy("");
      loadMine();
    } catch (err) { onError(err.message); } finally { setBusy(false); }
  };
  const sendChange = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await api.requestDateChange({ flat: user.flat, ...newDates });
      setMsg(`Sent. The RWA committee will review the new dates for flat ${user.flat}. They change only after approval.`);
      loadMine();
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
  const ready = look?.found && kind && (kind !== "owner" || occupancy);
  const pendingAdd = mine ? mine.requests.map(r => ({ ...r, type: "property" })) : [];
  const pendingDates = mine ? mine.dateRequests.map(r => ({ ...r, type: "date" })) : [];

  if (!isAdd) {
    return (
      <div className="card">
        <h2>Modify main property{hasMain ? ` · Flat ${user.flat}` : ""}</h2>
        <p className="sub">Change the allotment and possession dates of your main flat. This only sends a request. The dates change after the RWA committee approves.</p>
        {msg && <p className="sub" style={{ color: "var(--teal-dark)" }}>{msg}</p>}
        {!hasMain ? <div className="empty">Your account has no main property yet. Add a property first.</div> : (
          <form className="form" onSubmit={sendChange}>
            <div className="full meta">Now: allotment {dayText(mainLook?.allotmentDate)} · possession {dayText(mainLook?.possessionDate)}</div>
            <label>Allotment date<input type="date" required value={newDates.allotmentDate} onChange={e => setNewDates({ ...newDates, allotmentDate: e.target.value })} /></label>
            <label>Possession date<input type="date" required value={newDates.possessionDate} onChange={e => setNewDates({ ...newDates, possessionDate: e.target.value })} /></label>
            <button className="btn small full" type="submit" disabled={busy}>{busy ? "Sending…" : "Send date change to RWA committee"}</button>
          </form>
        )}
        {pendingDates.length > 0 && (
          <>
            <h3 style={{ marginTop: 16 }}>Date changes pending with the RWA committee</h3>
            {pendingDates.map(r => (
              <PendingRow key={`date-${r.id}`} r={r} onRemind={remind}
                label={`Flat ${r.flat}: allotment ${dayText(r.allotmentDate)}, possession ${dayText(r.possessionDate)}`} />
            ))}
          </>
        )}
      </div>
    );
  }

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
      {pendingAdd.length > 0 && (
        <>
          <h3 style={{ marginTop: 16 }}>Pending with the RWA committee</h3>
          {pendingAdd.map(r => (
            <PendingRow key={`prop-${r.id}`} r={r} onRemind={remind}
              label={`Request to add flat ${r.flat}${r.kind ? ` (${RELATIONS.find(x => x[0] === r.kind)?.[1] || r.kind})` : ""}`} />
          ))}
        </>
      )}
    </div>
  );
}
