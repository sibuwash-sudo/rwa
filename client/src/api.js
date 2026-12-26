// RWA Sewa client — relative /api URLs so the same build works
// in dev (Vite proxy) and production (server serves client/dist).
const BASE = import.meta.env.VITE_API_BASE_URL || "";
// Session cookie (HttpOnly) is sent automatically on same-origin requests.
// Errors carry the HTTP status so callers can handle 401 (sign in) and 403 (role not allowed).
// Super admin "view as": the chosen role and flat are sent on every request (see server currentUser).
const VIEW_KEY = "rwa-view-as";
export function getViewAs() {
  try { return JSON.parse(localStorage.getItem(VIEW_KEY) || "null"); } catch { return null; }
}
export function setViewAs(v) {
  if (v) localStorage.setItem(VIEW_KEY, JSON.stringify(v)); else localStorage.removeItem(VIEW_KEY);
}
// Demo society: dummy records for presentations. Only committee and super admin can turn it on (server checks).
const DEMO_KEY = "rwa-demo";
export function getDemo() { return localStorage.getItem(DEMO_KEY) === "1"; }
export function setDemo(on) { if (on) localStorage.setItem(DEMO_KEY, "1"); else localStorage.removeItem(DEMO_KEY); }
async function req(path, options = {}) {
  const view = getViewAs();
  const viewHeaders = view ? { "X-View-Role": view.role, "X-View-Flat": encodeURIComponent(view.flat || "-") } : {};
  const demoHeaders = getDemo() ? { "X-Data-Mode": "demo" } : {};
  const res = await fetch(BASE + path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...viewHeaders, ...demoHeaders },
    ...options,
  });
  if (!res.ok) {
    const err = new Error((await res.json().catch(() => ({}))).error || res.statusText);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export const api = {
  auth: {
    roles: () => req("/api/auth/roles"),
    me: () => req("/api/auth/me"),
    login: (b) => req("/api/auth/login", { method: "POST", body: JSON.stringify(b) }),
    logout: () => req("/api/auth/logout", { method: "POST", body: "{}" }),
    changePassword: (b) => req("/api/auth/password", { method: "POST", body: JSON.stringify(b) }),
    googlePending: () => req("/api/auth/google/pending"),
    googleComplete: (b) => req("/api/auth/google/complete", { method: "POST", body: JSON.stringify(b) }),
    googleFlats: () => req("/api/auth/google/flats"),
  },
  users: (q) => req(`/api/users${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  flatSetup: () => req("/api/flat-setup"),
  addFlatType: (name) => req("/api/flat-types", { method: "POST", body: JSON.stringify({ name }) }),
  deleteFlatType: (id) => req(`/api/flat-types/${id}`, { method: "DELETE" }),
  addBlock: (name, category) => req("/api/blocks", { method: "POST", body: JSON.stringify({ name, category }) }),
  updateBlock: (id, b) => req(`/api/blocks/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  addFlatsBulk: (rows) => req("/api/flats/bulk", { method: "POST", body: JSON.stringify({ rows }) }),
  deleteBlock: (id) => req(`/api/blocks/${id}`, { method: "DELETE" }),
  addFloors: (blockId, labels) => req("/api/floors", { method: "POST", body: JSON.stringify({ blockId, labels }) }),
  deleteFloor: (id) => req(`/api/floors/${id}`, { method: "DELETE" }),
  setFlatDates: (id, d) => req(`/api/flats/${id}/dates`, { method: "PATCH", body: JSON.stringify(d) }),
  setFlatLocation: (id, b) => req(`/api/flats/${id}/location`, { method: "PATCH", body: JSON.stringify(b) }),
  approvals: (q) => req(`/api/approvals${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  approvalHistory: (q) => req(`/api/approvals/history${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  socRequestContext: () => req("/api/society-requests/context"),
  socRequests: () => req("/api/society-requests"),
  createSocRequest: (b) => req("/api/society-requests", { method: "POST", body: JSON.stringify(b) }),
  approveSocRequest: (id) => req(`/api/society-requests/${id}/approve`, { method: "POST", body: "{}" }),
  rejectSocRequest: (id, note) => req(`/api/society-requests/${id}/reject`, { method: "POST", body: JSON.stringify({ note }) }),
  approveUser: (id, b) => req(`/api/approvals/${id}/approve`, { method: "POST", body: JSON.stringify(b) }),
  rejectUser: (id) => req(`/api/approvals/${id}/reject`, { method: "POST", body: "{}" }),
  familyRequests: () => req("/api/family-requests"),
  claimFlats: () => req("/api/claim/flats"),
  invites: () => req("/api/invites"),
  createInvite: (b) => req("/api/invites", { method: "POST", body: JSON.stringify(b) }),
  revokeInvite: (id) => req(`/api/invites/${id}/revoke`, { method: "POST", body: "{}" }),
  propertyChoices: () => req("/api/property/choices"),
  viewAsFlats: () => req("/api/view-as/flats"),
  maintenanceRates: () => req("/api/maintenance-rates"),
  saveMaintenanceRates: (rates, upiId, terms, gstRate, gstFrom) => req("/api/maintenance-rates", { method: "PUT", body: JSON.stringify({ rates, upiId, terms, gstRate, gstFrom }) }),
  platformCharge: () => req("/api/platform-charge"),
  savePlatformCharge: (percent) => req("/api/platform-charge", { method: "PUT", body: JSON.stringify({ percent }) }),
  platformReport: () => req("/api/platform-report"),
  paymentInfo: () => req("/api/payment-info"),
  myDuesSummary: () => req("/api/my-dues-summary"),
  myDuesReport: () => req("/api/my-dues-report"),
  runMonthlyDues: () => req("/api/dues/monthly", { method: "POST", body: "{}" }),
  propertyLookup: (flat) => req(`/api/property/lookup?flat=${encodeURIComponent(flat)}`),
  addProperty: (b) => req("/api/property/requests", { method: "POST", body: JSON.stringify(b) }),
  propertyRequests: () => req("/api/property/requests"),
  myPropertyRequests: () => req("/api/property/my-requests"),
  remindPropertyRequest: (id) => req(`/api/property/requests/${id}/remind`, { method: "POST", body: "{}" }),
  requestDateChange: (b) => req("/api/property/date-requests", { method: "POST", body: JSON.stringify(b) }),
  dateRequests: () => req("/api/property/date-requests"),
  remindDateRequest: (id) => req(`/api/property/date-requests/${id}/remind`, { method: "POST", body: "{}" }),
  approveDateRequest: (id) => req(`/api/property/date-requests/${id}/approve`, { method: "POST", body: "{}" }),
  rejectDateRequest: (id) => req(`/api/property/date-requests/${id}/reject`, { method: "POST", body: "{}" }),
  approveProperty: (id) => req(`/api/property/requests/${id}/approve`, { method: "POST", body: "{}" }),
  rejectProperty: (id) => req(`/api/property/requests/${id}/reject`, { method: "POST", body: "{}" }),
  switchProperty: (flat) => req("/api/property/switch", { method: "POST", body: JSON.stringify({ flat }) }),
  submitClaim: (b) => req("/api/claim", { method: "POST", body: JSON.stringify(b) }),
  approveFamily: (id) => req(`/api/family-requests/${id}/approve`, { method: "POST", body: "{}" }),
  rejectFamily: (id) => req(`/api/family-requests/${id}/reject`, { method: "POST", body: "{}" }),
  createUser: (b) => req("/api/users", { method: "POST", body: JSON.stringify(b) }),
  updateUser: (id, b) => req(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  societies: () => req("/api/societies"),
  addSociety: (b) => req("/api/societies", { method: "POST", body: JSON.stringify(b) }),
  updateSociety: (id, b) => req(`/api/societies/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  secretary: () => req("/api/roles/secretary"),
  saveSecretary: (permissions) => req("/api/roles/secretary", { method: "PUT", body: JSON.stringify({ permissions }) }),
  stats: () => req("/api/stats"),
  overview: () => req("/api/overview"),
  complaints: () => req("/api/complaints"),
  createComplaint: (b) => req("/api/complaints", { method: "POST", body: JSON.stringify(b) }),
  updateComplaint: (id, b) => req(`/api/complaints/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  notices: () => req("/api/notices"),
  createNotice: (b) => req("/api/notices", { method: "POST", body: JSON.stringify(b) }),
  deleteNotice: (id) => req(`/api/notices/${id}`, { method: "DELETE" }),
  services: () => req("/api/services"),
  createService: (b) => req("/api/services", { method: "POST", body: JSON.stringify(b) }),
  bookings: () => req("/api/bookings"),
  createBooking: (b) => req("/api/bookings", { method: "POST", body: JSON.stringify(b) }),
  updateBooking: (id, b) => req(`/api/bookings/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  visitors: () => req("/api/visitors"),
  createVisitor: (b) => req("/api/visitors", { method: "POST", body: JSON.stringify(b) }),
  updateVisitor: (id, b) => req(`/api/visitors/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  flats: () => req("/api/flats"),
  createFlat: (b) => req("/api/flats", { method: "POST", body: JSON.stringify(b) }),
  updateFlat: (id, b) => req(`/api/flats/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  dues: () => req("/api/dues"),
  createDue: (b) => req("/api/dues", { method: "POST", body: JSON.stringify(b) }),
  updateDue: (id, b) => req(`/api/dues/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  recordPayment: (id, b) => req(`/api/dues/${id}/payments`, { method: "POST", body: JSON.stringify(b) }),
  suggestions: () => req("/api/suggestions"),
  createSuggestion: (b) => req("/api/suggestions", { method: "POST", body: JSON.stringify(b) }),
  updateSuggestion: (id, b) => req(`/api/suggestions/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  duty: () => req("/api/duty"),
  createCheckin: (b) => req("/api/duty/checkins", { method: "POST", body: JSON.stringify(b) }),
  createRoster: (b) => req("/api/duty/roster", { method: "POST", body: JSON.stringify(b) }),
  meters: () => req("/api/meters"),
  createMeter: (b) => req("/api/meters", { method: "POST", body: JSON.stringify(b) }),
  updateMeter: (id, b) => req(`/api/meters/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
};
