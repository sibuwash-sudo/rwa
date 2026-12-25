import React, { useEffect, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App.jsx";
import Landing from "./Landing.jsx";
import Login from "./Login.jsx";
import SignUp from "./SignUp.jsx";
import { api } from "./api.js";
import "./index.css";
import "./landing.css";

// Path-based routing without a router library:
//   "/"       → public landing page (prerendered at build time, hydrated here)
//   "/login"  → sign-in page with the role explainer (noindex)
//   "/signup" → how to join: Google sign-up, role choice, committee approval (noindex)
//   "/app"    → the RWA Sewa dashboard; requires sign-in (noindex)
const path = window.location.pathname.replace(/\/+$/, "") || "/";
const root = document.getElementById("root");

function setNoindex(title) {
  let robots = document.querySelector('meta[name="robots"]');
  if (!robots) { robots = document.createElement("meta"); robots.name = "robots"; document.head.appendChild(robots); }
  robots.content = "noindex, nofollow";
  document.title = title;
}

// Checks the session before showing the dashboard. No session → /login, then back here.
function AppGate() {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    api.auth.me()
      .then((me) => setState({ loading: false, me }))
      .catch((err) => {
        if (err.status === 401) {
          window.location.replace("/login?next=" + encodeURIComponent(window.location.pathname));
        } else {
          setState({ loading: false, error: err.message });
        }
      });
  }, []);
  if (state.loading) return <div className="empty" style={{ margin: 40 }}>Checking your sign-in…</div>;
  if (state.error) return <div className="error" style={{ margin: 40 }}>⚠️ {state.error}</div>;
  if (state.me.user.role === "pending") {
    const logout = async () => { try { await api.auth.logout(); } catch { /* ignore */ } window.location.replace("/login"); };
    return (
      <div className="lp login-page"><main className="lp-wrap login-wrap"><section className="login-card" style={{ margin: "40px auto", maxWidth: 560 }}>
        <p className="eyebrow">Request received</p>
        <h1>Thanks, {state.me.user.name}</h1>
        <p className="sub">Your request as <b>{state.me.user.requestedRole ? (state.me.user.requestedRole === "service_provider" ? "service provider" : state.me.user.requestedRole.replace("_", " ")) : "a resident"}</b> is waiting for the RWA office to approve it. You will see your dashboard as soon as it is approved. Nothing about the society is shown until then.</p>
        <button className="btn big ghost" type="button" onClick={logout}>Sign out</button>
      </section></main></div>
    );
  }
  return <App me={state.me} onLogout={async () => { try { await api.auth.logout(); } catch { /* ignore */ } window.location.replace("/login"); }} />;
}

let tree;
if (path === "/") {
  tree = <React.StrictMode><Landing /></React.StrictMode>;
  if (root.childElementCount > 0) hydrateRoot(root, tree); else createRoot(root).render(tree);
} else {
  if (path === "/login") setNoindex("Sign in — RWA Sewa");
  else if (path === "/signup") setNoindex("Sign up — RWA Sewa");
  else setNoindex("RWA Sewa Dashboard — Live demo");
  tree = <React.StrictMode>{path === "/login" ? <Login /> : path === "/signup" ? <SignUp /> : <AppGate />}</React.StrictMode>;
  createRoot(root).render(tree);
}
