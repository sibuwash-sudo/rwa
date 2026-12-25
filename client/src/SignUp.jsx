import { VerifyBadge } from "./VerifyBadge.jsx";

// Public sign-up page. Anyone can join with Google and their basic details; no role question.
// The RWA office can verify members. Verified members show a ✓ badge.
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
          <h1 id="signup-h">Join RWA Sewa in under a minute</h1>
          <p className="sub">Sign up with Google, add your name and mobile, and you are in. No forms to fill in.</p>
          <ol className="steps-mini">
            <li><b>1.</b> Sign up with Google</li>
            <li><b>2.</b> Add your name and mobile</li>
            <li><b>3.</b> Get verified by your RWA office for a ✓ badge</li>
          </ol>
          {/* If Google is not set up on the server, the start route sends the visitor back to /login with a message. */}
          <a className="btn big google-btn" href="/api/auth/google/start">Sign up with Google</a>
          <p className="login-note">Already have an account? <a href="/login">Sign in</a></p>
        </section>

        <section className="login-roles" aria-labelledby="badge-h">
          <h2 id="badge-h">What the badges mean</h2>
          <div className="role-grid">
            <article className="role-card">
              <h3><VerifyBadge verified={false} /></h3>
              <p className="role-who">You have signed up. You can read the notice board and the service directory.</p>
            </article>
            <article className="role-card">
              <h3><VerifyBadge verified={true} /></h3>
              <p className="role-who">The RWA office has checked who you are and approved your role. Your flat, dues and complaints are then open to you as your role allows.</p>
            </article>
          </div>
          <p className="login-note">Residents' details are protected. Phone numbers are always shown masked.</p>
        </section>
      </main>
    </div>
  );
}
