// RWA Sewa client — relative /api URLs so the same build works
// in dev (Vite proxy) and production (server serves client/dist).
const BASE = import.meta.env.VITE_API_BASE_URL || "";
async function req(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

export const api = {
  stats: () => req("/api/stats"),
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
