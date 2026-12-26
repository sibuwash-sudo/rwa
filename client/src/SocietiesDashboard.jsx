import { useEffect, useState } from "react";
import { api } from "./api.js";

// Super admin only: every society with full details, and a form to add or edit one.
// Location (latitude and longitude, pincode, locality) lets services be matched to a user's location later.
// The server validates every field too.
const TITLES = ["Chairman", "President", "Secretary", "Treasurer", "Member"];
const TYPES = ["Group housing / apartments", "Builder floors", "DDA flats", "Villas / independent houses", "Mixed"];
const AMENITIES = ["Lift", "Power backup", "Parking", "Visitor parking", "Security guards", "CCTV", "Gym", "Swimming pool", "Park / garden", "Clubhouse", "Community hall", "Kids play area", "Water tanker / borewell", "Rainwater harvesting", "Solar", "EV charging"];
const EMPTY = {
  name: "", type: "", area: "", city: "Delhi", towers: "", flats: "", yearBuilt: "",
  registrationNo: "", rwaRegistrationNo: "", gstNo: "",
  addressLine: "", locality: "", state: "Delhi", pincode: "", landmark: "", nearestMetro: "", latitude: "", longitude: "",
  maintenanceMonthly: "", officePhone: "", officeEmail: "", website: "", notes: "",
};
const EMPTY_CHAIR = { id: "", title: "Chairman", name: "", phone: "", email: "" };
const inr = (n) => (n === null || n === undefined || n === "" ? "" : "₹" + Number(n).toLocaleString("en-IN"));

function Field({ label, children, wide }) {
  return <label className={wide ? "wide" : ""}>{label}{children}</label>;
}

export default function SocietiesDashboard({ onError, view = "list" }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [amenities, setAmenities] = useState([]);
  const [chairs, setChairs] = useState([{ ...EMPTY_CHAIR }]);
  const [editingId, setEditingId] = useState(null);
  const [msg, setMsg] = useState("");
  const [locating, setLocating] = useState(false);

  const load = () => api.societies().then(setList).catch(e => onError(e.message));
  useEffect(() => { load(); }, []);
  // "Add new society" opens a clean add form, not a leftover edit.
  useEffect(() => { if (view === "add") reset(); }, [view]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const reset = () => { setForm(EMPTY); setAmenities([]); setChairs([{ ...EMPTY_CHAIR }]); setEditingId(null); };
  const edit = (s) => {
    setEditingId(s.id);
    const f = { ...EMPTY };
    for (const k of Object.keys(EMPTY)) if (s[k] !== undefined && s[k] !== null) f[k] = String(s[k]);
    setForm(f);
    setAmenities(s.amenities || []);
    setChairs(s.chairpersons?.length ? s.chairpersons.map(c => ({ ...c })) : [{ ...EMPTY_CHAIR }]);
    setMsg("");
    setTimeout(() => document.getElementById("add-society")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };
  const setChair = (i, k, v) => setChairs(cs => cs.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  const toggleAmenity = (a) => setAmenities(list => (list.includes(a) ? list.filter(x => x !== a) : [...list, a]));

  const useCurrentLocation = () => {
    if (!navigator.geolocation) return onError("This browser cannot share location. Enter the latitude and longitude instead.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { set("latitude", pos.coords.latitude.toFixed(6)); set("longitude", pos.coords.longitude.toFixed(6)); setLocating(false); },
      () => { setLocating(false); onError("Could not get the location. Allow location access, or enter the coordinates."); },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  };

  const save = async (e) => {
    e.preventDefault(); setMsg("");
    const body = { ...form, amenities, chairpersons: chairs.filter(c => c.name.trim()) };
    try {
      if (editingId) await api.updateSociety(editingId, body); else await api.addSociety(body);
      setMsg(editingId ? "Society updated." : "Society added.");
      reset(); await load();
    } catch (err) { onError(err.message); }
  };

  const totalFlats = (list || []).reduce((n, s) => n + Number(s.flats || 0), 0);
  const totalChairs = (list || []).reduce((n, s) => n + (s.chairpersons || []).length, 0);
  const located = (list || []).filter(s => s.latitude !== null && s.latitude !== undefined).length;

  return (
    <>
      <div className="stats">
        <div className="stat"><div className="num">{list ? list.length : "—"}</div><div className="label">Societies onboarded</div></div>
        <div className="stat"><div className="num">{totalFlats}</div><div className="label">Flats across societies</div></div>
        <div className="stat"><div className="num">{totalChairs}</div><div className="label">Office-bearers recorded</div></div>
        <div className="stat"><div className="num">{located}</div><div className="label">With map location</div></div>
      </div>

      {view !== "add" && (
      <div className="card" id="society-list">
        <h2>Societies</h2>
        <p className="sub">Full profile of each society. Mobile numbers are masked. Location is used to match services to residents near them.</p>
        {list && list.length > 0 ? list.map(s => (
          <div className="item" key={s.id}>
            <div className="item-head">
              <h3>{s.name} {s.type && <span className="pill open">{s.type}</span>}</h3>
              <button type="button" className="btn small secondary" onClick={() => edit(s)}>Edit</button>
            </div>
            <div className="meta">{[s.addressLine, s.locality, s.area, s.city, s.state, s.pincode && `PIN ${s.pincode}`].filter(Boolean).join(" · ")}</div>
            <div className="meta">
              {s.latitude != null ? `Location ${Number(s.latitude).toFixed(5)}, ${Number(s.longitude).toFixed(5)}` : "Location not set"}
              {s.landmark ? ` · Landmark: ${s.landmark}` : ""}{s.nearestMetro ? ` · Metro: ${s.nearestMetro}` : ""}
            </div>
            <div className="meta">
              {s.towers} towers · {s.flats} flats{s.yearBuilt ? ` · Built ${s.yearBuilt}` : ""}
              {s.maintenanceMonthly != null ? ` · Maintenance ${inr(s.maintenanceMonthly)}/month` : ""}
            </div>
            <div className="meta">
              {s.registrationNo ? `Registration ${s.registrationNo}` : "Registration not recorded"}
              {s.rwaRegistrationNo ? ` · RWA registration ${s.rwaRegistrationNo}` : ""}{s.gstNo ? ` · GSTIN ${s.gstNo}` : ""}
            </div>
            <div className="meta">
              {[s.officePhone && `Office ${s.officePhone}`, s.officeEmail, s.website].filter(Boolean).join(" · ") || "No office contact recorded"}
            </div>
            {s.amenities?.length > 0 && <div className="actions" style={{ flexWrap: "wrap" }}>{s.amenities.map(a => <span className="pill" key={a}>{a}</span>)}</div>}
            {s.notes && <div className="meta">Notes: {s.notes}</div>}
            <div className="meta" style={{ marginTop: 6 }}>
              <b>Office-bearers:</b>{" "}
              {(s.chairpersons || []).length === 0 ? "None yet" : (s.chairpersons || []).map(c => `${c.title} ${c.name} (${c.phone || "no mobile"})`).join(" · ")}
            </div>
          </div>
        )) : <div className="empty">{list ? "No societies yet. Add one below." : "Loading…"}</div>}
      </div>
      )}

      {(view === "add" || editingId) && (
      <div className="card" id="add-society">
        <h2>{editingId ? "Edit society" : "Add a new society"}</h2>
        <p className="sub">Fill in what you know. Only the society name and area are required. You can add the rest later.</p>
        <form className="form-stack" onSubmit={save}>
          <section className="soc-section">
            <h3>Basics</h3>
            <div className="field-grid">
              <Field label="Society name *"><input required value={form.name} onChange={e => set("name", e.target.value)} /></Field>
              <Field label="Type">
                <select value={form.type} onChange={e => set("type", e.target.value)}>
                  <option value="">Choose…</option>
                  {TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Area *"><input required value={form.area} onChange={e => set("area", e.target.value)} placeholder="e.g. Dwarka Sector 9" /></Field>
              <Field label="City"><input value={form.city} onChange={e => set("city", e.target.value)} /></Field>
              <Field label="Towers"><input type="number" min="0" value={form.towers} onChange={e => set("towers", e.target.value)} /></Field>
              <Field label="Flats"><input type="number" min="0" value={form.flats} onChange={e => set("flats", e.target.value)} /></Field>
              <Field label="Year built"><input type="number" min="1900" value={form.yearBuilt} onChange={e => set("yearBuilt", e.target.value)} /></Field>
            </div>
          </section>

          <section className="soc-section">
            <h3>Registration</h3>
            <div className="field-grid">
              <Field label="Society registration no."><input value={form.registrationNo} onChange={e => set("registrationNo", e.target.value)} /></Field>
              <Field label="RWA registration no."><input value={form.rwaRegistrationNo} onChange={e => set("rwaRegistrationNo", e.target.value)} /></Field>
              <Field label="GST number (GSTIN)"><input maxLength={15} value={form.gstNo} onChange={e => set("gstNo", e.target.value.toUpperCase())} placeholder="e.g. 07AAAAA0000A1Z5" /></Field>
            </div>
          </section>

          <section className="soc-section">
            <h3>Address and location</h3>
            <div className="field-grid">
              <Field label="Address line" wide><input value={form.addressLine} onChange={e => set("addressLine", e.target.value)} placeholder="Block, road, house or plot number" /></Field>
              <Field label="Locality"><input value={form.locality} onChange={e => set("locality", e.target.value)} /></Field>
              <Field label="State"><input value={form.state} onChange={e => set("state", e.target.value)} /></Field>
              <Field label="Pincode"><input inputMode="numeric" maxLength={6} value={form.pincode} onChange={e => set("pincode", e.target.value)} /></Field>
              <Field label="Landmark"><input value={form.landmark} onChange={e => set("landmark", e.target.value)} /></Field>
              <Field label="Nearest metro station"><input value={form.nearestMetro} onChange={e => set("nearestMetro", e.target.value)} /></Field>
              <Field label="Latitude"><input inputMode="decimal" value={form.latitude} onChange={e => set("latitude", e.target.value)} placeholder="e.g. 28.5921" /></Field>
              <Field label="Longitude"><input inputMode="decimal" value={form.longitude} onChange={e => set("longitude", e.target.value)} placeholder="e.g. 77.0460" /></Field>
            </div>
            <div className="actions"><button type="button" className="btn small secondary" disabled={locating} onClick={useCurrentLocation}>{locating ? "Getting location…" : "Use my current location"}</button></div>
          </section>

          <section className="soc-section">
            <h3>Facilities</h3>
            <div className="chip-list">
              {AMENITIES.map(a => (
                <label key={a} className="chip"><input type="checkbox" checked={amenities.includes(a)} onChange={() => toggleAmenity(a)} /> {a}</label>
              ))}
            </div>
          </section>

          <section className="soc-section">
            <h3>Money and contact</h3>
            <div className="field-grid">
              <Field label="Maintenance per month (₹)"><input type="number" min="0" value={form.maintenanceMonthly} onChange={e => set("maintenanceMonthly", e.target.value)} /></Field>
              <Field label="Office phone (10 digits)"><input inputMode="numeric" value={form.officePhone} onChange={e => set("officePhone", e.target.value)} /></Field>
              <Field label="Office email"><input type="email" value={form.officeEmail} onChange={e => set("officeEmail", e.target.value)} /></Field>
              <Field label="Website"><input value={form.website} onChange={e => set("website", e.target.value)} placeholder="https://" /></Field>
              <Field label="Notes" wide><textarea rows={3} value={form.notes} onChange={e => set("notes", e.target.value)} /></Field>
            </div>
          </section>

          <section className="soc-section">
            <h3>Office-bearers</h3>
            {chairs.map((c, i) => (
              <div className="chair-block" key={i}>
                <div className="field-grid">
                  <Field label="Title"><select value={c.title} onChange={e => setChair(i, "title", e.target.value)}>{TITLES.map(t => <option key={t}>{t}</option>)}</select></Field>
                  <Field label="Name"><input value={c.name} onChange={e => setChair(i, "name", e.target.value)} /></Field>
                  <Field label="Mobile (10 digits)"><input inputMode="numeric" value={c.phone} onChange={e => setChair(i, "phone", e.target.value)} placeholder={c.id ? "Leave as is to keep" : ""} /></Field>
                  <Field label="Email"><input type="email" value={c.email} onChange={e => setChair(i, "email", e.target.value)} /></Field>
                </div>
                <div className="actions"><button type="button" className="btn small secondary" onClick={() => setChairs(cs => cs.filter((_, j) => j !== i))}>Remove office-bearer</button></div>
              </div>
            ))}
            <div className="actions"><button type="button" className="btn small secondary" onClick={() => setChairs(cs => [...cs, { ...EMPTY_CHAIR }])}>+ Add office-bearer</button></div>
          </section>

          <div className="setup-actions">
            <button className="btn" type="submit">{editingId ? "Save changes" : "Add society"}</button>
            {editingId && <button type="button" className="btn secondary" onClick={reset}>Cancel</button>}
            {msg && <span className="meta">{msg}</span>}
          </div>
        </form>
      </div>
      )}
    </>
  );
}
