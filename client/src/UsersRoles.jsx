import { useEffect, useState } from "react";
import { api } from "./api.js";
import { VerifyBadge } from "./VerifyBadge.jsx";

// Committee-only panel: manage logins and roles. The server enforces users.manage on every call.
const ROLE_OPTIONS = [
  { id: "rwa_admin", label: "RWA committee & office" },
  { id: "secretary", label: "Secretary (permissions set by super admin)" },
  { id: "owner", label: "Flat owner" },
  { id: "tenant", label: "Tenant" },
  { id: "manager", label: "Manager of a flat" },
  { id: "service_provider", label: "Service provider" },
  { id: "gig_worker", label: "Guard / gig worker" },
  { id: "visitor", label: "Registered member (not verified)" },
];
const EMPTY = { name: "", username: "", role: "owner", flat: "", password: "", phone: "", email: "" };

// "Add user" screen: only the form for creating a login. The list of people is on the Users & Roles screen.
export function AddUser({ onChanged, onError, me }) {
  const [form, setForm] = useState(EMPTY);
  const [msg, setMsg] = useState("");
  const isSuper = me?.role === "super_admin";
  // Super admin sees the top-official choices. Others see only the committee roles.
  const options = isSuper
    ? [...ROLE_OPTIONS, { id: "super_admin", label: "Super admin (top official)" }]
    : ROLE_OPTIONS;
  const needsFlat = form.role === "owner" || form.role === "tenant";

  const submit = async (e) => {
    e.preventDefault();
    setMsg("");
    try {
      await api.createUser({ ...form, flat: needsFlat ? form.flat : "-" });
      setMsg(`Added ${form.name}. Share the username and password with them directly. You can see them on Users & Roles.`);
      setForm(EMPTY);
      await onChanged();
    } catch (err) { onError(err.message); }
  };

  return (
    <div className="card" id="add-user">
      <h2>Add user</h2>
      <p className="sub">Create a login for a new member, owner, tenant or committee member. To change or remove someone who already has a login, go to Users &amp; Roles.</p>
      <form className="form" onSubmit={submit}>
        <input placeholder="Full name *" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
        <input placeholder="Username * (letters, digits, . _ -)" required value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} />
        <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
          {options.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        {needsFlat && <input placeholder="Flat (e.g. A-103) *" required value={form.flat} onChange={e => setForm({ ...form, flat: e.target.value })} />}
        <input placeholder="Temporary password * (8+ characters)" required minLength={8} type="text" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
        <input placeholder="Mobile (stored; shown masked)" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
        <input placeholder="Google email (optional, lets them use Continue with Google)" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        <button className="btn" type="submit">Add user</button>
      </form>
      {msg && <p className="sub" style={{ marginTop: 10 }}>{msg}</p>}
    </div>
  );
}

// "Users & Roles" screen: the list of people with their role, verification and login status. No add form here.
export default function UsersRoles({ users, onChanged, onError, me }) {
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(null);   // server search results; null when no search is active
  const [version, setVersion] = useState(0);  // bumps after a change so an active search refreshes
  const people = found ?? users;
  const isSuper = me?.role === "super_admin";
  // Super admin sees the top-official choices. Others see only the committee roles.
  const options = isSuper
    ? [...ROLE_OPTIONS, { id: "super_admin", label: "Super admin (top official)" }]
    : ROLE_OPTIONS;

  // Search runs on the server, so mobile numbers match on the full number even though the list shows them masked.
  useEffect(() => {
    const q = query.trim();
    if (!q) { setFound(null); return undefined; }
    const timer = setTimeout(() => {
      api.users(q).then(setFound).catch(e => onError(e.message));
    }, 250);
    return () => clearTimeout(timer);
  }, [query, version]);

  const run = async (fn, ok) => {
    setMsg("");
    try { await fn(); setMsg(ok); setVersion(v => v + 1); await onChanged(); }
    catch (e) { onError(e.message); }
  };

  return (
    <>
      {isSuper && <SecretaryPermissions onError={onError} />}
      <div className="card" id="people">
        <h2>Users &amp; roles</h2>
        <p className="sub">Everyone with a login is listed here. Verify a member after you check who they are, and the ✓ Verified badge shows on their account. Owners and tenants are tied to a flat. At least one active committee member must remain. To create a new login, use Add user.</p>
        {msg && <p className="sub" style={{ marginTop: 10 }}>{msg}</p>}

        <div className="user-search">
          <input type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Search by name, username, email, mobile number, flat or role"
            aria-label="Search users" />
          <span className="meta">{query.trim() ? `${people.length} found` : `${users.length} users`}</span>
        </div>

        {people.map(u => (
          <div className="item" key={u.id}>
            <div className="item-head">
              <h3>{u.name} <span className="meta">· @{u.username}</span> <VerifyBadge verified={u.verified} /></h3>
              <span className={u.active ? "pill done" : "pill high"}>{u.active ? "Active" : "Disabled"}</span>
            </div>
            <div className="meta">
              {u.roleLabel} · Flat {u.flat || "-"} · Contact {u.phone || "—"}{u.email ? ` · ${u.email}` : ""}
            </div>
            {u.id !== me.id && (
              <div className="actions">
                <select value={u.role} onChange={e => run(() => api.updateUser(u.id, { role: e.target.value }), `Role updated for ${u.name}.`)}>
                  {options.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
                <button className="btn small" onClick={() => run(() => api.updateUser(u.id, { verified: !u.verified }), `${u.name} is ${u.verified ? "no longer verified" : "now verified"}.`)}>
                  {u.verified ? "Remove verification" : "Mark verified ✓"}
                </button>
                <button className="btn small secondary" onClick={() => run(() => api.updateUser(u.id, { active: !u.active }), `${u.name} ${u.active ? "disabled" : "enabled"}.`)}>
                  {u.active ? "Disable login" : "Enable login"}
                </button>
              </div>
            )}
          </div>
        ))}
        {people.length === 0 && <div className="empty">{query.trim() ? `No user matches "${query.trim()}".` : "No users yet."}</div>}
      </div>

    </>
  );
}

// Super admin only: ticks which permissions the Secretary role has. The server enforces it too.
function SecretaryPermissions({ onError }) {
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api.secretary().then(d => { setData(d); setPicked(d.permissions); }).catch(e => onError(e.message));
  }, []);

  if (!data) return null;
  const toggle = (p) => setPicked(list => list.includes(p) ? list.filter(x => x !== p) : [...list, p]);
  const save = async () => {
    setMsg("");
    try {
      const d = await api.saveSecretary(picked);
      setData(d); setPicked(d.permissions); setMsg("Secretary permissions saved. They apply at once.");
    } catch (e) { onError(e.message); }
  };

  return (
    <div className="card" id="secretary-permissions">
      <h2>Secretary permissions</h2>
      <p className="sub">Tick what the Secretary role may do. Anything not ticked is blocked. Only you (super admin) can change this.</p>
      <div className="perm-grid">
        {data.available.map(p => (
          <label key={p} className="perm-item">
            <input type="checkbox" checked={picked.includes(p)} onChange={() => toggle(p)} /> <code>{p}</code>
          </label>
        ))}
      </div>
      <div style={{ marginTop: 12 }}>
        <button type="button" className="btn small" onClick={save}>Save secretary permissions</button>
        {msg && <span className="sub" style={{ marginLeft: 12 }}>{msg}</span>}
      </div>
    </div>
  );
}
