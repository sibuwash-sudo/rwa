import { useEffect, useState } from "react";
import { api } from "./api.js";
import { SiteHeader, NavRow } from "./SiteNav.jsx";

// Demo accounts for the sample society (fictional data). Rotate or remove before a real pilot.
const DEMO = {
  rwa_admin: { username: "committee", password: "Committee@2026", who: "Amit Verma · Office" },
  owner: { username: "owner", password: "Owner@2026", who: "Sunita Sharma · flat A-103" },
  tenant: { username: "tenant", password: "Tenant@2026", who: "Rohit Jain · flat B-402" },
  service_provider: { username: "provider", password: "Provider@2026", who: "Rakesh Kumar · Electrician" },
  gig_worker: { username: "guard", password: "Guard@2026", who: "Surender Singh · Night guard" },
};

// Messages for the ?error= values the Google sign-in redirects send back.
const GOOGLE_ERRORS = {
  google_off: "Google sign-in is not set up on this site yet. Use your username and password.",
  google_denied: "Google sign-in was cancelled.",
  google_state: "Google sign-in did not finish. Please try again.",
  google_failed: "Google sign-in could not be completed. Please try again.",
  disabled: "This account is disabled. Contact the RWA office.",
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
  const params = new URLSearchParams(window.location.search);
  const googleStep = params.get("step") === "complete"; // new Google user: choose a role
  const [error, setError] = useState(GOOGLE_ERRORS[params.get("error")] || "");
  const [busy, setBusy] = useState(false);
  const [gInfo, setGInfo] = useState(null);
  const [gForm, setGForm] = useState({ name: "", phone: "", kind: "", flat: "", occupancy: "" });
  const [flatList, setFlatList] = useState([]);

  useEffect(() => {
    api.auth.roles().then(d => { setRoles(d.roles); setUpcoming(d.upcoming || []); }).catch(() => setRoles([]));
    if (googleStep) {
      api.auth.googlePending()
        .then(d => { setGInfo(d); setGForm(f => ({ ...f, name: d.name || "" })); })
        .catch(() => setError("Your Google sign-in has expired. Start again with Continue with Google."));
      api.auth.googleFlats().then(d => setFlatList(d.flats || [])).catch(() => {});
      return;
    }
    // If already signed in, go straight to the dashboard.
    api.auth.me().then(() => window.location.replace(safeNext())).catch(() => {});
  }, []);

  const submitGoogle = async (e) => {
    e?.preventDefault();
    setError(""); setBusy(true);
    try {
      await api.auth.googleComplete(gForm);
      window.location.assign("/app");
    } catch (err) {
      setError(err.message || "Could not create your request.");
      setBusy(false);
    }
  };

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
      <SiteHeader actions={<a className="btn ghost" href="/signup">Sign up</a>} />
      <NavRow items={[{ label: "Home", href: "/" }, { label: googleStep ? "Join" : "Sign in" }]} />

      <main className="lp-wrap login-wrap">
        <section className="login-card" aria-labelledby="login-h">
          <p className="eyebrow">Sign in</p>
          <h1 id="login-h">Sign in to RWA Sewa</h1>
          {googleStep ? (
            <>
              <p className="sub">Signed in with Google as <b>{gInfo?.email || "…"}</b>. Tell us which flat you own or belong to. Owners are checked by the RWA office. Family members are approved by the flat owner.</p>
              <form className="login-form" onSubmit={submitGoogle}>
                <label>Full name
                  <input autoComplete="name" required value={gForm.name} onChange={e => setGForm({ ...gForm, name: e.target.value })} />
                </label>
                <label>Mobile number
                  <input autoComplete="tel" inputMode="tel" required placeholder="10-digit mobile" value={gForm.phone} onChange={e => setGForm({ ...gForm, phone: e.target.value })} />
                </label>
                <fieldset className="choice-set">
                  <legend>Which best describes you?</legend>
                  {[["owner", "I own this flat"], ["family", "I am a family member of the flat owner"], ["none", "Neither. I only want to read notices for now"]].map(([v, l]) => (
                    <label className="choice" key={v}>
                      <input type="radio" name="kind" value={v} checked={gForm.kind === v} onChange={() => setGForm({ ...gForm, kind: v, occupancy: v === "owner" ? gForm.occupancy : "" })} />
                      <span>{l}</span>
                    </label>
                  ))}
                </fieldset>
                {(gForm.kind === "owner" || gForm.kind === "family") && (
                  <label>Flat number
                    <input list="flat-options" required autoComplete="off" placeholder="Pick from the list, e.g. A-103" value={gForm.flat} onChange={e => setGForm({ ...gForm, flat: e.target.value })} />
                    <datalist id="flat-options">{flatList.map(f => <option key={f} value={f} />)}</datalist>
                    {flatList.length === 0 && <span className="sub">The flat list could not be loaded. Try again in a moment.</span>}
                  </label>
                )}
                {gForm.kind === "owner" && (
                  <fieldset className="choice-set">
                    <legend>Is the flat…</legend>
                    {[["self", "Lived in by me"], ["rented", "Rented out"], ["vacant", "Kept empty"]].map(([v, l]) => (
                      <label className="choice" key={v}>
                        <input type="radio" name="occupancy" value={v} checked={gForm.occupancy === v} onChange={() => setGForm({ ...gForm, occupancy: v })} />
                        <span>{l}</span>
                      </label>
                    ))}
                  </fieldset>
                )}
                {gForm.kind === "family" && <p className="sub">Your request goes to the owner's account, which approves it. The committee does not approve family members.</p>}
                {error && <div className="error" role="alert">⚠️ {error}</div>}
                <button className="btn big" type="submit" disabled={busy || !gInfo || !gForm.kind || ((gForm.kind === "owner" || gForm.kind === "family") && !gForm.flat.trim()) || (gForm.kind === "owner" && !gForm.occupancy)}>{busy ? "Sending…" : "Send request"}</button>
              </form>
            </>
          ) : (
            <>
              <p className="sub">Each person sees only what their role allows. Owners and tenants see their own flat. The committee manages the society.</p>
              <a className="btn big ghost google-btn" href="/api/auth/google/start">Continue with Google</a>
              <div className="or-divider"><span>or sign in with a username</span></div>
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
            </>
          )}
          <p className="login-note">New to RWA Sewa? <a href="/signup">Sign up with Google</a>.</p>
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
