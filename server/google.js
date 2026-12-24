// RWA Sewa — "Continue with Google" (OpenID Connect, authorization code flow).
//
// Google only tells us who the person is (a verified email and a stable subject id).
// What they can see is still decided by the role stored in the database (server/auth.js).
// A brand-new Google sign-up gets role "pending" until the RWA committee approves it.
//
// Configuration (server environment only, never sent to the browser):
//   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET  — OAuth 2.0 Web client from Google Cloud Console
//   PUBLIC_URL                              — e.g. https://rwasewa.gritias.com (optional; derived from the request if unset)
//   GOOGLE_TOKEN_URL                        — tests only: point at a fake token endpoint
const crypto = require("crypto");
const A = require("./auth");

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const DEFAULT_TOKEN_URL = "https://oauth2.googleapis.com/token";
const STATE_COOKIE = "rwa_oauth";
const SIGNUP_COOKIE = "rwa_gsignup";
const STATE_MS = 10 * 60 * 1000;   // time allowed to finish the Google screen
const SIGNUP_MS = 20 * 60 * 1000;  // time allowed to fill in the sign-up form
const SIGNUP_ROLES = ["owner", "tenant", "service_provider", "gig_worker"]; // committee-only roles are never self-selected

function config() {
  return {
    clientId: (process.env.GOOGLE_CLIENT_ID || "").trim(),
    clientSecret: (process.env.GOOGLE_CLIENT_SECRET || "").trim(),
    tokenUrl: process.env.GOOGLE_TOKEN_URL || DEFAULT_TOKEN_URL,
  };
}
function configured() {
  const c = config();
  return !!(c.clientId && c.clientSecret) && A.authConfigured();
}

// Base URL used for the redirect. Prefer PUBLIC_URL so the redirect URI is fixed and matches Google's list.
function baseUrl(req) {
  const fixed = (process.env.PUBLIC_URL || "").trim().replace(/\/+$/, "");
  if (fixed) return fixed;
  const proto = req.headers["x-forwarded-proto"] || (req.secure ? "https" : "http");
  return `${proto}://${req.headers.host}`;
}
function redirectUri(req) { return `${baseUrl(req)}/api/auth/google/callback`; }

function authUrl(req, state) {
  const p = new URLSearchParams({
    client_id: config().clientId,
    redirect_uri: redirectUri(req),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
    access_type: "online",
  });
  return `${AUTH_URL}?${p.toString()}`;
}

function cookieHeader(name, value, maxAgeMs, req) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/api/auth/google", "HttpOnly", "SameSite=Lax", `Max-Age=${Math.floor(maxAgeMs / 1000)}`];
  if (baseUrl(req).startsWith("https://")) parts.push("Secure");
  return parts.join("; ");
}
function clearHeader(name, req) {
  const parts = [`${name}=`, "Path=/api/auth/google", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (baseUrl(req).startsWith("https://")) parts.push("Secure");
  return parts.join("; ");
}

// Exchange the authorization code for tokens. Google sends the id_token over TLS from the token
// endpoint, so reading its claims here is acceptable (OIDC Core 3.1.3.7).
async function exchangeCode(req, code) {
  const c = config();
  const res = await fetch(c.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: c.clientId, client_secret: c.clientSecret,
      redirect_uri: redirectUri(req), grant_type: "authorization_code",
    }).toString(),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Google token exchange failed (${res.status})`);
  const json = await res.json();
  if (!json.id_token) throw new Error("Google did not return an identity");
  return json.id_token;
}

// Checks the claims we rely on. Returns { sub, email, name } or throws.
function verifyClaims(idToken) {
  const parts = String(idToken).split(".");
  if (parts.length !== 3) throw new Error("bad id_token");
  const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  const c = config();
  const issuerOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!issuerOk) throw new Error("bad issuer");
  if (claims.aud !== c.clientId) throw new Error("bad audience");
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new Error("expired identity");
  if (!claims.sub) throw new Error("no subject");
  if (claims.email_verified !== true && claims.email_verified !== "true") throw new Error("email not verified");
  return {
    sub: String(claims.sub),
    email: String(claims.email || "").trim().toLowerCase(),
    name: String(claims.name || claims.given_name || "").trim(),
  };
}

function newState() { return crypto.randomBytes(24).toString("base64url"); }

module.exports = {
  STATE_COOKIE, SIGNUP_COOKIE, STATE_MS, SIGNUP_MS, SIGNUP_ROLES,
  configured, authUrl, cookieHeader, clearHeader, exchangeCode, verifyClaims, newState, redirectUri,
};
