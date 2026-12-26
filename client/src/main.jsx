import React, { useEffect, useState } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App.jsx";
import Landing from "./Landing.jsx";
import Login from "./Login.jsx";
import SignUp from "./SignUp.jsx";
import MobileApp from "./mobile/MobileApp.jsx";
import { api } from "./api.js";
import { routePath, sitePath } from "./paths.js";
import "./index.css";
import "./landing.css";

// Path-based routing without a router library:
//   "/"       → mobile-first resident app (the prerendered landing remains for crawlers/no JS)
//   "/mobile" → the installable resident app (also its PWA start URL)
//   "/welcome"→ the original public landing page (prerendered at build time)
//   "/login"  → sign-in page with the role explainer (noindex)
//   "/signup" → how to join: Google sign-up, role choice, committee approval (noindex)
//   "/app"    → the original RWA Sewa dashboard; requires sign-in (noindex)
const path = routePath(window.location.pathname);
const mobileRoute = path === "/" || path === "/mobile" || path.startsWith("/mobile/");
const welcomeRoute = path === "/welcome" || path.startsWith("/welcome/");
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
          window.location.replace(sitePath("login") + "?next=" + encodeURIComponent(window.location.pathname));
        } else {
          setState({ loading: false, error: err.message });
        }
      });
  }, []);
  if (state.loading) return <div className="empty" style={{ margin: 40 }}>Checking your sign-in…</div>;
  if (state.error) return <div className="error" style={{ margin: 40 }}>⚠️ {state.error}</div>;
  return <App me={state.me} onLogout={async () => { try { await api.auth.logout(); } catch { /* ignore */ } window.location.replace(sitePath("login")); }} />;
}

let tree;
if (mobileRoute) {
  if (path !== "/") setNoindex("RWA Sewa — Your society, connected");
  // The root HTML keeps the existing SEO landing markup; replace it once JavaScript is available.
  if (root.childElementCount > 0) root.replaceChildren();
  tree = <React.StrictMode><MobileApp /></React.StrictMode>;
  createRoot(root).render(tree);
} else if (welcomeRoute) {
  tree = <React.StrictMode><Landing /></React.StrictMode>;
  if (root.childElementCount > 0) hydrateRoot(root, tree); else createRoot(root).render(tree);
} else {
  if (path === "/login") setNoindex("Sign in — RWA Sewa");
  else if (path === "/signup") setNoindex("Sign up — RWA Sewa");
  else setNoindex("RWA Sewa Dashboard — Live demo");
  tree = <React.StrictMode>{path === "/login" ? <Login /> : path === "/signup" ? <SignUp /> : <AppGate />}</React.StrictMode>;
  createRoot(root).render(tree);
}

if ("serviceWorker" in navigator && mobileRoute && import.meta.env.VITE_NATIVE_APP !== "true") {
  const register = () => { navigator.serviceWorker.register(sitePath("sw.js")).catch(() => {}); };
  if (document.readyState === "complete") register(); else window.addEventListener("load", register, { once: true });
}
