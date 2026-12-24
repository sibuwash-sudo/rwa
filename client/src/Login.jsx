import { useEffect, useState } from "react";
import { api } from "./api.js";

// Demo accounts for the sample society (fictional data). Rotate or remove before a real pilot.
const DEMO = {
  rwa_admin: { username: "committee", password: "Committee@2026", who: "Amit Verma · Office" },
  owner: { username: "owner", password: "Owner@2026", who: "Sunita Sharma · flat A-103" },
  tenant: { username: "tenant", password: "Tenant@2026", who: "Rohit Jain · flat B-402" },
  service_provider: { username: "provider", password: "Provider@2026", who: "Rakesh Kumar · Electrician" },
  gig_worker: { username: "guard", password: "Guard@2026", who: "Surender Singh · Night guard" },
};

// Only same-site paths are allowed after sign-in (no open redirects).
function safeNext() {
  const next = new URLSearchParams(window.location.search).get("next") || "/app";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/app";
}

export default function Login() {
  const [roles, setRoles] = useState(null);
  const [upcoming, setUpcoming] = useState([]);
  const [form, setForm] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.auth.roles().then(d => { setRoles(d.roles); setUpcoming(d.upcoming || []); }).catch(() => setRoles([]));
    // If already signed in, go straight to the dashboard.
    api.auth.me().then(() => window.location.replace(safeNext())).catch(() => {});
  }, []);

  const submit = async (e) => {
    e?.preventDefault();
    setError(""); setBusy(true);
    try {
      await api.auth.login({ username: form.username.trim(), password: form.password });
      window.location.assign(safeNext());
    } catch (err) {
      setError(err.message || "Could not sign in.");
      setBusy(false);
    }
  };

  const useDemo = (roleId) => {
    const d = DEMO[roleId];
    setForm({ username: d.username, password: d.password });
    setError("");
  };

  return (
    <div className="lp login-page">
      <header className="lp-top">
        <div className="lp-wrap lp-top-in">
          <a className="logo" href="/" aria-label="RWA Sewa home">
            <span className="logo-mark" aria-hidden="true">🏠</span>
            <span>RWA Sewa<small>Apki society, hamari seva</small></span>
          </a>
        </div>
      </header>

      <main className="lp-wrap login-wrap">
        <section className="login-card" aria-labelledby="login-h">
          <p className="eyebrow">Sign in</p>
          <h1 id="login-h">Sign in to RWA Sewa</h1>
          <p className="sub">Each person sees only what their role allows. Owners and tenants see their own flat. The committee manages the society.</p>
          <form className="login-form" onSubmit={submit}>
            <label>Username
              <input autoComplete="username" required value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} />
            </label>
            <label>Password
              <input type="password" autoComplete="current-password" required value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
            </label>
            {error && <div className="error" role="alert">⚠️ {error}</div>}
            <button className="btn big" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          </form>
          <p className="login-note">Demo society: the accounts below use sample data for a fictional society. A real society gets its own accounts from the RWA office.</p>
        </section>

        <section className="login-roles" aria-labelledby="roles-h">
          <h2 id="roles-h">What each role can do</h2>
          <p className="sub">Roles are separate. A person has one role, and the RWA office assigns it.</p>
          {roles === null && <div className="empty">Loading roles…</div>}
          <div className="role-grid">
            {(roles || []).map(r => (
              <article className="role-card" key={r.id}>
                <h3>{r.label}</h3>
                <p className="role-who">{r.who}</p>
                <div className="role-cols">
                  <div>
                    <b>Can</b>
                    <ul>{r.can.map(x => <li key={x}>{x}</li>)}</ul>
                  </div>
                  {r.cannot.length > 0 && (
                    <div>
                      <b>Cannot</b>
                      <ul className="no">{r.cannot.map(x => <li key={x}>{x}</li>)}</ul>
                    </div>
                  )}
                </div>
                {DEMO[r.id] && (
                  <button type="button" className="btn small secondary" onClick={() => useDemo(r.id)}>
                    Try as {DEMO[r.id].who.split(" · ")[0]} →
                  </button>
                )}
              </article>
            ))}
            {upcoming.map(r => (
              <article className="role-card role-next" key={r.id}>
                <h3>{r.label} <span className="badge next">Next</span></h3>
                <p className="role-who">{r.who}</p>
              </article>
            ))}
          </div>
          <p className="login-note">“Try as” fills in the demo login for that role. Demo accounts are for the sample society only.</p>
        </section>
      </main>
    </div>
  );
}
