import { useEffect, useState } from "react";
import { api } from "./api.js";

// Super admin only: every onboarded society, its chairpersons, and a form to add or edit one.
// The server enforces societies.manage on every call.
const TITLES = ["Chairman", "President", "Secretary", "Treasurer", "Member"];
const EMPTY = { name: "", area: "", city: "Delhi", towers: "", flats: "" };
const EMPTY_CHAIR = { id: "", title: "Chairman", name: "", phone: "", email: "" };

export default function SocietiesDashboard({ onError }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [chairs, setChairs] = useState([{ ...EMPTY_CHAIR }]);
  const [editingId, setEditingId] = useState(null);
  const [msg, setMsg] = useState("");

  const load = () => api.societies().then(setList).catch(e => onError(e.message));
  useEffect(() => { load(); }, []);

  const reset = () => { setForm(EMPTY); setChairs([{ ...EMPTY_CHAIR }]); setEditingId(null); };
  const edit = (s) => {
    setEditingId(s.id);
    setForm({ name: s.name, area: s.area, city: s.city || "Delhi", towers: String(s.towers ?? ""), flats: String(s.flats ?? "") });
    setChairs(s.chairpersons?.length ? s.chairpersons.map(c => ({ ...c })) : [{ ...EMPTY_CHAIR }]);
    setMsg("");
  };
  const setChair = (i, k, v) => setChairs(cs => cs.map((c, j) => (j === i ? { ...c, [k]: v } : c)));

  const save = async (e) => {
    e.preventDefault(); setMsg("");
    const body = {
      ...form, towers: Number(form.towers || 0), flats: Number(form.flats || 0),
      chairpersons: chairs.filter(c => c.name.trim()),
    };
    try {
      if (editingId) await api.updateSociety(editingId, body); else await api.addSociety(body);
      setMsg(editingId ? "Society updated." : "Society added.");
      reset(); await load();
    } catch (err) { onError(err.message); }
  };

  const totalFlats = (list || []).reduce((n, s) => n + Number(s.flats || 0), 0);
  const totalChairs = (list || []).reduce((n, s) => n + (s.chairpersons || []).length, 0);

  return (
    <>
      <div className="stats">
        <div className="stat"><div className="num">{list ? list.length : "—"}</div><div className="label">Societies onboarded</div></div>
        <div className="stat"><div className="num">{totalFlats}</div><div className="label">Flats across societies</div></div>
        <div className="stat"><div className="num">{totalChairs}</div><div className="label">Office-bearers recorded</div></div>
      </div>

      <div className="card" id="society-list">
        <h2>Onboarded societies</h2>
        <p className="sub">Each society and its chairperson, president, secretary and treasurer. Mobile numbers are masked. Complaint and dues figures are shown in each society once its records are kept separately (next step).</p>
        {list && list.length > 0 ? (
          <div className="table-wrap"><table>
            <thead><tr><th>Society</th><th>Area</th><th>Towers</th><th>Flats</th><th>Office-bearers</th><th></th></tr></thead>
            <tbody>
              {list.map(s => (
                <tr key={s.id}>
                  <td><b>{s.name}</b></td>
                  <td>{s.area}, {s.city}</td>
                  <td>{s.towers}</td>
                  <td>{s.flats}</td>
                  <td>{(s.chairpersons || []).length === 0 ? <span className="sub">None yet</span> : (s.chairpersons || []).map(c => (
                    <div key={c.id}><b>{c.title}:</b> {c.name} <span className="sub">{c.phone}</span></div>
                  ))}</td>
                  <td><button type="button" className="btn small secondary" onClick={() => edit(s)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <div className="empty">{list ? "No societies yet." : "Loading…"}</div>}
      </div>

      <div className="card" id="add-society">
        <h2>{editingId ? "Edit society" : "Add a society"}</h2>
        <form className="form" onSubmit={save}>
          <div className="row">
            <label>Society name<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
            <label>Area<input required value={form.area} onChange={e => setForm({ ...form, area: e.target.value })} placeholder="e.g. Dwarka Sector 9" /></label>
            <label>City<input value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} /></label>
            <label>Towers<input type="number" min="0" value={form.towers} onChange={e => setForm({ ...form, towers: e.target.value })} /></label>
            <label>Flats<input type="number" min="0" value={form.flats} onChange={e => setForm({ ...form, flats: e.target.value })} /></label>
          </div>
          <h3>Chairperson and office-bearers</h3>
          {chairs.map((c, i) => (
            <div className="row" key={i}>
              <label>Title<select value={c.title} onChange={e => setChair(i, "title", e.target.value)}>{TITLES.map(t => <option key={t}>{t}</option>)}</select></label>
              <label>Name<input value={c.name} onChange={e => setChair(i, "name", e.target.value)} /></label>
              <label>Mobile (10 digits)<input inputMode="numeric" value={c.phone} onChange={e => setChair(i, "phone", e.target.value)} placeholder={c.id ? "Leave as is to keep" : ""} /></label>
              <label>Email<input type="email" value={c.email} onChange={e => setChair(i, "email", e.target.value)} /></label>
              <button type="button" className="btn small secondary" onClick={() => setChairs(cs => cs.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
          <div><button type="button" className="btn small secondary" onClick={() => setChairs(cs => [...cs, { ...EMPTY_CHAIR }])}>+ Add office-bearer</button></div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button className="btn" type="submit">{editingId ? "Save changes" : "Add society"}</button>
            {editingId && <button type="button" className="btn secondary" onClick={reset}>Cancel</button>}
            {msg && <span className="sub">{msg}</span>}
          </div>
        </form>
      </div>
    </>
  );
}
