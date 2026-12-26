import { useEffect, useState } from "react";
import { api } from "./api.js";

// Any signed-in member (not the committee) can add a flat. Society and flat come from the society's own list.
// Block and floor fill in from the registry. A flat that is not in the registry shows the committee's contacts.
const RELATIONS = [["owner", "I own this flat"], ["family", "I am a family member of the owner"], ["tenant", "I rent this flat"], ["manager", "I look after this flat for the owner"]];
const OCC = [["self", "Lived in by me"], ["rented", "Rented out"], ["vacant", "Kept empty"]];

export default function AddProperty({ user, onError }) {
  const [choices, setChoices] = useState(null);
  const [society, setSociety] = useState("");
  const [flat, setFlat] = useState("");
  const [look, setLook] = useState(null);
  const [kind, setKind] = useState("");
  const [occupancy, setOccupancy] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api.propertyChoices().then(d => { setChoices(d); setSociety(d.societies[0] || ""); }).catch(e => onError(e.message));
  }, []);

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
            <div className="item" key={p} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Flat {p}{p === user.flat ? " (showing now)" : ""}</span>
              {p !== user.flat && <button className="btn small secondary" onClick={() => api.switchProperty(p).then(() => window.location.reload()).catch(e => onError(e.message))}>Switch</button>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
