// Public sign-up page. Sign-up is with Google only; the RWA office approves every new person
// before they see any society details. Password accounts are created by the committee.
const JOIN_ROLES = [
  { id: "owner", label: "Flat owner", who: "You own a flat, live in it or rent it out. Pay dues, raise complaints, pre-register guests." },
  { id: "tenant", label: "Tenant", who: "You rent a flat. Raise complaints, pre-register guests, read notices." },
  { id: "service_provider", label: "Service provider", who: "Electrician, plumber, maid, painter or doctor. List your service and get bookings." },
  { id: "gig_worker", label: "Guard / gig worker", who: "Security guard or night staff. See your duty roster and record check-ins." },
];

export default function SignUp() {
  return (
    <div className="lp login-page">
      <header className="lp-top">
        <div className="lp-wrap lp-top-in">
          <a className="logo" href="/" aria-label="RWA Sewa home">
            <span className="logo-mark" aria-hidden="true">🏠</span>
            <span>RWA Sewa<small>Apki society, hamari seva</small></span>
          </a>
          <a className="btn ghost" href="/login">Sign in</a>
        </div>
      </header>

      <main className="lp-wrap login-wrap">
        <section className="login-card" aria-labelledby="signup-h">
          <p className="eyebrow">Sign up</p>
          <h1 id="signup-h">Join your society on RWA Sewa</h1>
          <p className="sub">Sign up with your Google account, choose your role, and the RWA office approves your request. You see no society details until it is approved.</p>
          <ol className="steps-mini">
            <li><b>1.</b> Sign up with Google</li>
            <li><b>2.</b> Choose your role and flat</li>
            <li><b>3.</b> The committee approves you</li>
          </ol>
          {/* If Google is not set up on the server, the start route sends the visitor back to /login with a message. */}
          <a className="btn big google-btn" href="/api/auth/google/start">Sign up with Google</a>
          <p className="login-note">Already have an account? <a href="/login">Sign in</a></p>
        </section>

        <section className="login-roles" aria-labelledby="join-h">
          <h2 id="join-h">Which role are you?</h2>
          <p className="sub">Each person has one role. The committee can change it later.</p>
          <div className="role-grid">
            {JOIN_ROLES.map(r => (
              <article className="role-card" key={r.id}>
                <h3>{r.label}</h3>
                <p className="role-who">{r.who}</p>
              </article>
            ))}
          </div>
          <p className="login-note">The RWA committee and office are set up by the society itself and cannot be chosen here.</p>
        </section>
      </main>
    </div>
  );
}
