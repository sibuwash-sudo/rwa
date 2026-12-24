// RWA Sewa client — relative /api URLs so the same build works
// in dev (Vite proxy) and production (server serves client/dist).
async function req(path, options = {}) {
  const res = await fetch(path, {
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
};
