import { useEffect, useState } from "react";
import { api } from "./api.js";

// Committee-only panel: manage logins and roles. The server enforces users.manage on every call.
const ROLE_OPTIONS = [
  { id: "rwa_admin", label: "RWA committee & office" },
  { id: "owner", label: "Flat owner" },
  { id: "tenant", label: "Tenant" },
  { id: "service_provider", label: "Service provider" },
  { id: "gig_worker", label: "Guard / gig worker" },
];
const EMPTY = { name: "", username: "", role: "owner", flat: "", password: "", phone: "", email: "" };
const roleLabel = (id) => ROLE_OPTIONS.find(r => r.id === id)?.label || id;

export default function UsersRoles({ users, onChanged, onError, me }) {
  const [form, setForm] = useState(EMPTY);
  const [msg, setMsg] = useState("");
  const [roles, setRoles] = useState([]);
  const [approveFlat, setApproveFlat] = useState({});
  const pending = users.filter(u => u.role === "pending");
  const people = users.filter(u => u.role !== "pending");
  const needsFlat = form.role === "owner" || form.role === "tenant";

  useEffect(() => { api.auth.roles().then(d => setRoles(d.roles)).catch(() => {}); }, []);

  const run = async (fn, ok) => {
    setMsg("");
    try { await fn(); setMsg(ok); await onChanged(); }
    catch (e) { onError(e.message); }
  };

  return (
    <>
      <div className="card">
        <h2>Users &amp; roles</h2>
        <p className="sub">Each person has one role. Owners and tenants are tied to a flat. Only the RWA committee can change roles or add users. At least one active committee member must remain.</p>
        <form className="form" onSubmit={e => {
          e.preventDefault();
          run(async () => {
            await api.createUser({ ...form, flat: needsFlat ? form.flat : "-" });
            setForm(EMPTY);
          }, `Added ${form.name}. Share the username and password with them directly.`);
        }}>
          <input placeholder="Full name *" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          <input placeholder="Username * (letters, digits, . _ -)" required value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} />
          <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
            {ROLE_OPTIONS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          {needsFlat && <input placeholder="Flat (e.g. A-103) *" required value={form.flat} onChange={e => setForm({ ...form, flat: e.target.value })} />}
          <input placeholder="Temporary password * (8+ characters)" required minLength={8} type="text" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
          <input placeholder="Mobile (stored; shown masked)" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
          <input placeholder="Google email (optional, lets them use Continue with Google)" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
          <button className="btn" type="submit">Add user</button>
        </form>
        {msg && <p className="sub" style={{ marginTop: 10 }}>{msg}</p>}

        {pending.length > 0 && (
          <div className="item" style={{ borderColor: "var(--amber)" }}>
            <h3>Waiting for approval ({pending.length})</h3>
            <p className="sub" style={{ margin: "4px 0 10px" }}>These people signed in with Google and picked a role. They see nothing until you approve. Check the name, email and flat before you approve.</p>
            {pending.map(u => {
              const needsFlat = u.requestedRole === "owner" || u.requestedRole === "tenant";
              const flat = approveFlat[u.id] ?? (u.flat && u.flat !== "-" ? u.flat : "");
              return (
                <div className="item" key={u.id}>
                  <div className="item-head">
                    <h3>{u.name} <span className="meta">· {u.email}</span></h3>
                    <span className="pill">{roleLabel(u.requestedRole)}</span>
                  </div>
                  <div className="meta">Requested {needsFlat ? `flat ${u.flat || "—"}` : "no flat"} · Mobile {u.phone || "—"}</div>
                  <div className="actions">
                    {needsFlat && <input placeholder="Flat (e.g. A-103)" value={flat} onChange={e => setApproveFlat({ ...approveFlat, [u.id]: e.target.value })} />}
                    <button className="btn small" onClick={() => run(() => api.updateUser(u.id, { role: u.requestedRole, flat: needsFlat ? flat : "-" }), `${u.name} approved as ${roleLabel(u.requestedRole)}.`)}>Approve</button>
                    <button className="btn small secondary" onClick={() => run(() => api.updateUser(u.id, { active: false }), `${u.name}'s request was declined.`)}>Decline</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {people.map(u => (
          <div className="item" key={u.id}>
            <div className="item-head">
              <h3>{u.name} <span className="meta">· @{u.username}</span></h3>
              <span className={u.active ? "pill done" : "pill high"}>{u.active ? "Active" : "Disabled"}</span>
            </div>
            <div className="meta">
              {u.roleLabel} · Flat {u.flat || "-"} · Contact {u.phone || "—"}{u.email ? ` · ${u.email}` : ""}
            </div>
            {u.id !== me.id && (
              <div className="actions">
                <select value={u.role} onChange={e => run(() => api.updateUser(u.id, { role: e.target.value }), `Role updated for ${u.name}.`)}>
                  {ROLE_OPTIONS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
                <button className="btn small secondary" onClick={() => run(() => api.updateUser(u.id, { active: !u.active }), `${u.name} ${u.active ? "disabled" : "enabled"}.`)}>
                  {u.active ? "Disable login" : "Enable login"}
                </button>
              </div>
            )}
          </div>
        ))}
        {people.length === 0 && pending.length === 0 && <div className="empty">No users yet.</div>}
      </div>

      <div className="card">
        <h2>Role matrix</h2>
        <p className="sub">What each role can and cannot do. The server enforces this on every request.</p>
        <div className="role-grid">
          {roles.map(r => (
            <article className="role-card" key={r.id}>
              <h3>{r.label}</h3>
              <p className="role-who">{r.who}</p>
              <div className="role-cols">
                <div><b>Can</b><ul>{r.can.map(x => <li key={x}>{x}</li>)}</ul></div>
                {r.cannot.length > 0 && <div><b>Cannot</b><ul className="no">{r.cannot.map(x => <li key={x}>{x}</li>)}</ul></div>}
              </div>
            </article>
          ))}
        </div>
      </div>
    </>
  );
}
