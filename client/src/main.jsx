import React from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import App from "./App.jsx";
import Landing from "./Landing.jsx";
import "./index.css";
import "./landing.css";

// Path-based routing without a router library:
//   "/"     → public landing page (prerendered at build time, hydrated here)
//   "/app"  → the RWA Sewa dashboard (client-only, not indexed)
const path = window.location.pathname.replace(/\/+$/, "") || "/";
const root = document.getElementById("root");

if (path !== "/") {
  let robots = document.querySelector('meta[name="robots"]');
  if (!robots) { robots = document.createElement("meta"); robots.name = "robots"; document.head.appendChild(robots); }
  robots.content = "noindex, nofollow";
  document.title = "RWA Sewa Dashboard — Live demo";
}

const tree = <React.StrictMode>{path === "/" ? <Landing /> : <App />}</React.StrictMode>;
if (path === "/" && root.childElementCount > 0) {
  hydrateRoot(root, tree);
} else {
  createRoot(root).render(tree);
}
