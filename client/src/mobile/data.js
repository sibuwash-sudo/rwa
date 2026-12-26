export const DEMO_USER = { name: "Sunita Sharma", role: "owner", roleLabel: "Flat owner", flat: "A-103", verified: true };
export const DEMO_SOCIETY = { name: "Green Valley Heights", area: "Dwarka Sector 6, Delhi", city: "Delhi", towers: 4, flats: 320 };

export const DEMO_DATA = {
  notices: [
    { id: "n1", title: "Water supply maintenance", body: "Due to main pipeline maintenance, water supply will remain shut in Towers A & B on Sunday from 10:00 AM to 2:00 PM. Please store water in advance. We apologise for the inconvenience and appreciate your cooperation.", tag: "Utilities", author: "Amit Verma · RWA Office", createdAt: "2026-12-26T09:00:00.000Z", important: true, icon: "water" },
    { id: "n2", title: "Annual general meeting", body: "All residents are invited to the Annual General Meeting at the Community Hall on 28 December at 11:00 AM. Agenda: maintenance accounts, security contract renewal and community activities. We look forward to seeing you there!", tag: "Meeting", author: "Amit Verma · RWA Office", createdAt: "2026-12-25T14:00:00.000Z", icon: "meeting", eventDate: "2026-12-28", eventTime: "11:00 AM", eventLocation: "Community hall" },
    { id: "n3", title: "Updated security timings", body: "Night patrol rounds will now be every 45 minutes between 11:00 PM and 5:00 AM. A gate pass for visitors after 10:00 PM is mandatory. Please pre-register your guests through the Visitors section to help our security team.", tag: "Security", author: "Amit Verma · RWA Office", createdAt: "2026-12-24T16:00:00.000Z", icon: "security" },
  ],
  dues: [
    { id: "d3", flat: "A-103", resident: "Sunita Sharma", amount: 4500, month: "Dec 2026", status: "Overdue", dueDate: "2026-12-10", receiptNo: null, paidAt: null },
    { id: "d5", flat: "A-103", resident: "Sunita Sharma", amount: 4500, month: "Nov 2026", status: "Paid", dueDate: "2026-11-10", receiptNo: "RS-2026-1038", paidAt: "2026-11-08T10:30:00.000Z" },
    { id: "d6", flat: "A-103", resident: "Sunita Sharma", amount: 4500, month: "Oct 2026", status: "Paid", dueDate: "2026-10-10", receiptNo: "RS-2026-1012", paidAt: "2026-10-07T09:15:00.000Z" },
  ],
  complaints: [
    { id: "c2", title: "Lift-C not working since morning", category: "Lift", priority: "High", status: "Open", flat: "A-103", raisedBy: "Sunita Sharma", createdAt: "2026-12-23T08:30:00.000Z", notes: "Lift stops between floors. Senior citizens are unable to go out." },
    { id: "c4", title: "Water leakage in bathroom", category: "Plumbing", priority: "Medium", status: "In Progress", flat: "A-103", raisedBy: "Sunita Sharma", createdAt: "2026-12-20T11:00:00.000Z", notes: "A small leak near the bathroom sink. The maintenance team has been informed." },
  ],
  services: [
    { id: "s1", name: "Rakesh Kumar", trade: "Electrician", rating: 4.8, jobs: 214, price: "₹300 visit", area: "Dwarka", available: true, icon: "electrician", description: "Wiring, switches, fans and electrical repairs." },
    { id: "s3", name: "Arjun Plumbing Works", trade: "Plumber", rating: 4.7, jobs: 167, price: "₹250 visit", area: "Dwarka", available: true, icon: "plumber", description: "Leaks, taps, fittings and bathroom repairs." },
    { id: "s2", name: "Meena Bai", trade: "Housekeeping / Maid", rating: 4.9, jobs: 431, price: "₹6,000 / month", area: "Dwarka / Janakpuri", available: true, icon: "cleaning", description: "Reliable home cleaning and everyday help." },
    { id: "s5", name: "Guru Ji AC Service", trade: "AC Technician", rating: 4.8, jobs: 302, price: "₹499 service", area: "Dwarka", available: true, icon: "ac", description: "AC servicing, cleaning and general repairs." },
    { id: "s4", name: "Shanti Interior Care", trade: "Painter", rating: 4.6, jobs: 89, price: "₹18 / sq ft", area: "South Delhi", available: false, icon: "painter", description: "Interior painting and wall touch-ups." },
    { id: "s6", name: "Family Doctor on Call", trade: "Doctor", rating: 5, jobs: 518, price: "₹500 consult", area: "Dwarka", available: true, icon: "doctor", description: "General consultations at your doorstep." },
  ],
  bookings: [],
  visitors: [
    { id: "v2", name: "Mohd. Salim", purpose: "Plumber visit", hostFlat: "A-103", status: "Expected", inAt: null, createdAt: "2026-12-26T08:15:00.000Z" },
    { id: "v3", name: "Priya Nair", purpose: "Guest", hostFlat: "A-103", status: "Exited", inAt: "2026-12-24T13:15:00.000Z", createdAt: "2026-12-24T12:30:00.000Z" },
  ],
  activity: [
    { id: "a1", type: "payment", title: "November maintenance paid", description: "₹4,500 · Receipt RS-2026-1038", at: "2026-11-08T10:30:00.000Z" },
    { id: "a2", type: "visitor", title: "Visitor pass created", description: "Mohd. Salim · Plumber visit", at: "2026-12-26T08:15:00.000Z" },
  ],
  read: [],
};

export const NAV_ITEMS = [
  { id: "home", label: "Home", icon: "home" },
  { id: "society", label: "My society", icon: "society" },
  { id: "dues", label: "Dues & payments", icon: "dues" },
  { id: "complaints", label: "Complaints", icon: "complaints" },
  { id: "services", label: "Services", icon: "services" },
  { id: "visitors", label: "Visitors", icon: "visitors" },
];

export const QUICK_ACTIONS = [
  { id: "pay", title: "Pay dues", description: "Stay up to date", icon: "dues", color: "orange", action: "pay" },
  { id: "complaint", title: "Raise complaint", description: "We’re here to help", icon: "complaints", color: "blue", action: "complaint" },
  { id: "visitor", title: "Invite visitor", description: "Make them feel welcome", icon: "visitors", color: "purple", action: "visitor" },
  { id: "service", title: "Book a service", description: "Find trusted help", icon: "services", color: "green", action: "services" },
];

export const EMPTY_DATA = { notices: [], dues: [], complaints: [], services: [], bookings: [], visitors: [], activity: [], read: [] };
export const DEMO_STORAGE = "rwa-mobile-demo-v1";
export const PREF_STORAGE = "rwa-mobile-preferences-v1";

export function readStored(key, fallback) {
  try { const value = window.localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch { return fallback; }
}

export function store(key, value) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* private browsing / quota */ }
}

export function id(prefix) { return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; }
export function money(value) { return `₹${Number(value || 0).toLocaleString("en-IN")}`; }
export function dateLabel(value, withYear = false) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}
export function timeLabel(value) {
  if (!value) return "";
  return new Date(value).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}
export function relativeDate(value) {
  if (!value) return "";
  const d = new Date(value);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return dateLabel(value);
}
export function statusTone(value) {
  if (["Paid", "Resolved", "Completed", "Confirmed", "Inside"].includes(value)) return "green";
  if (["Overdue", "High"].includes(value)) return "red";
  if (["In Progress", "Pending", "Medium", "Requested"].includes(value)) return "orange";
  if (["Expected", "Open"].includes(value)) return "blue";
  return "neutral";
}
export function serviceIcon(trade = "") {
  const t = trade.toLowerCase();
  if (t.includes("electric")) return "electrician";
  if (t.includes("plumb")) return "plumber";
  if (t.includes("maid") || t.includes("clean")) return "cleaning";
  if (t.includes("ac")) return "ac";
  if (t.includes("paint")) return "painter";
  if (t.includes("doctor")) return "doctor";
  return "services";
}
