// Demo-mode store: works with ZERO backend (localStorage in browser).
// When Supabase env vars are set, the app still uses this store for the
// demo, and lib/db.js mirrors writes to Supabase tables (see README).

export const FLAT_STATUSES = [
  { value: "occupied", label: "Occupied" },
  { value: "vacant_handed", label: "Vacant — Handed over, not occupied" },
  { value: "vacant_booked", label: "Vacant — Booked, not handed over" },
  { value: "vacant_open", label: "Vacant — Not booked / returned / lapsed" },
];

export const COMPLAINT_CATEGORIES = [
  "Electrical",
  "Plumbing",
  "Civil",
  "Cleaning",
  "Maintenance",
  "Lift not working",
  "Notice / nuisance",
  "Other",
];

const KEY = "instarwa-demo-v1";

export const SEED = {
  society: { name: "Green Valley Heights", city: "Delhi", towers: "A, B", flats: 12 },
  flats: [
    { id: "f1", block: "A", no: "A-101", owner: "Ramesh Gupta", ownerPhone: "9811000001", tenant: "Amit Sharma", tenantPhone: "9811000011", status: "occupied", listing: "none", rent: 18000, salePrice: 6500000 },
    { id: "f2", block: "A", no: "A-102", owner: "Sunita Verma", ownerPhone: "9811000002", tenant: "", tenantPhone: "", status: "vacant_handed", listing: "rent", rent: 15000, salePrice: 0 },
    { id: "f3", block: "A", no: "A-103", owner: "Vikram Singh", ownerPhone: "9811000003", tenant: "", tenantPhone: "", status: "vacant_booked", listing: "none", rent: 0, salePrice: 0 },
    { id: "f4", block: "A", no: "A-104", owner: "Priya Nair", ownerPhone: "9811000004", tenant: "Rahul Mehta", tenantPhone: "9811000014", status: "occupied", listing: "none", rent: 22000, salePrice: 0 },
    { id: "f5", block: "A", no: "A-105", owner: "Anil Kapoor", ownerPhone: "9811000005", tenant: "", tenantPhone: "", status: "vacant_open", listing: "sale", rent: 0, salePrice: 7200000 },
    { id: "f6", block: "A", no: "A-106", owner: "Kavita Joshi", ownerPhone: "9811000006", tenant: "Deepak Yadav", tenantPhone: "9811000016", status: "occupied", listing: "none", rent: 16000, salePrice: 0 },
    { id: "f7", block: "B", no: "B-201", owner: "Manoj Tiwari", ownerPhone: "9811000007", tenant: "", tenantPhone: "", status: "vacant_handed", listing: "rent", rent: 14000, salePrice: 0 },
    { id: "f8", block: "B", no: "B-202", owner: "Neha Bansal", ownerPhone: "9811000008", tenant: "Sanjay Patel", tenantPhone: "9811000018", status: "occupied", listing: "none", rent: 20000, salePrice: 0 },
    { id: "f9", block: "B", no: "B-203", owner: "Arjun Malhotra", ownerPhone: "9811000009", tenant: "", tenantPhone: "", status: "vacant_open", listing: "sale", rent: 0, salePrice: 6800000 },
    { id: "f10", block: "B", no: "B-204", owner: "Divya Rao", ownerPhone: "9811000010", tenant: "Karan Arora", tenantPhone: "9811000020", status: "occupied", listing: "none", rent: 17500, salePrice: 0 },
    { id: "f11", block: "B", no: "B-205", owner: "Suresh Chandra", ownerPhone: "9811000012", tenant: "", tenantPhone: "", status: "vacant_booked", listing: "none", rent: 0, salePrice: 0 },
    { id: "f12", block: "B", no: "B-206", owner: "Pooja Khanna", ownerPhone: "9811000013", tenant: "Nikhil Bose", tenantPhone: "9811000023", status: "occupied", listing: "none", rent: 19000, salePrice: 0 },
  ],
  dues: [
    { id: "d1", flatId: "f1", amount: 2500, dueDate: "2026-12-05", paidDate: "2026-12-03", status: "paid", mode: "UPI", receiptNo: "RWA/2026/001" },
    { id: "d2", flatId: "f2", amount: 2500, dueDate: "2026-12-05", paidDate: "", status: "pending", mode: "", receiptNo: "" },
    { id: "d3", flatId: "f4", amount: 2500, dueDate: "2026-12-05", paidDate: "2026-12-04", status: "paid", mode: "Cash", receiptNo: "RWA/2026/002" },
    { id: "d4", flatId: "f5", amount: 2500, dueDate: "2026-12-05", paidDate: "", status: "pending", mode: "", receiptNo: "" },
    { id: "d5", flatId: "f6", amount: 2500, dueDate: "2026-12-05", paidDate: "2026-12-02", status: "paid", mode: "Bank transfer", receiptNo: "RWA/2026/003" },
    { id: "d6", flatId: "f8", amount: 2500, dueDate: "2026-12-05", paidDate: "", status: "pending", mode: "", receiptNo: "" },
    { id: "d7", flatId: "f10", amount: 2500, dueDate: "2026-12-05", paidDate: "2026-12-05", status: "paid", mode: "UPI", receiptNo: "RWA/2026/004" },
    { id: "d8", flatId: "f12", amount: 2500, dueDate: "2026-12-05", paidDate: "", status: "pending", mode: "", receiptNo: "" },
  ],
  complaints: [
    { id: "c1", flatId: "f1", category: "Plumbing", title: "Bathroom tap leaking", desc: "Kitchen tap dripping since 2 days", status: "assigned", assignedTo: "Raju Plumber", rating: 0, created: "2026-12-20" },
    { id: "c2", flatId: "f4", category: "Lift not working", title: "Lift stopped between floors", desc: "Tower A lift stuck near 3rd floor", status: "in-progress", assignedTo: "Imran Electrician", rating: 0, created: "2026-12-22" },
    { id: "c3", flatId: "f8", category: "Cleaning", title: "Corridor not cleaned", desc: "3rd floor corridor dirty for a week", status: "open", assignedTo: "", rating: 0, created: "2026-12-23" },
    { id: "c4", flatId: "f10", category: "Electrical", title: "Fan not working in bedroom", desc: "Switch board sparking sound", status: "resolved", assignedTo: "Imran Electrician", rating: 5, created: "2026-12-15" },
    { id: "c5", flatId: "f6", category: "Maintenance", title: "Water tank cleaning due", desc: "Annual tank cleaning pending", status: "open", assignedTo: "", rating: 0, created: "2026-12-23" },
  ],
  notices: [
    { id: "n1", title: "Water supply maintenance — Sunday 10 AM", body: "Underground tank cleaning on Sunday. Water will be unavailable 10 AM–1 PM. Please store water.", type: "notice", date: "2026-12-23" },
    { id: "n2", title: "Good work: Tower B corridor painting completed", body: "Thanks to the maintenance team for completing corridor painting ahead of schedule.", type: "goodwork", date: "2026-12-21" },
    { id: "n3", title: "Monthly dues reminder — December", body: "Please pay December maintenance dues (₹2,500) by 5th. Pay via UPI / cash at office.", type: "notice", date: "2026-12-01" },
  ],
  workers: [
    { id: "w1", name: "Raju Plumber", phone: "9812000001", skill: "Plumber", rating: 4.6, jobs: 42 },
    { id: "w2", name: "Imran Electrician", phone: "9812000002", skill: "Electrician", rating: 4.8, jobs: 67 },
    { id: "w3", name: "Suresh Kumar", phone: "9812000003", skill: "Maintenance / Civil", rating: 4.3, jobs: 35 },
    { id: "w4", name: "Bablu Guard", phone: "9812000004", skill: "Security", rating: 4.5, jobs: 0 },
  ],
  roster: [
    { id: "r1", workerId: "w4", date: "2026-12-24", shift: "Night 10 PM – 6 AM", duty: "Gate duty — Tower A/B" },
    { id: "r2", workerId: "w1", date: "2026-12-24", shift: "Morning 9 AM – 1 PM", duty: "Plumbing round — Tower A" },
    { id: "r3", workerId: "w2", date: "2026-12-24", shift: "Morning 9 AM – 1 PM", duty: "Lift + electrical check" },
    { id: "r4", workerId: "w3", date: "2026-12-24", shift: "Evening 4 PM – 8 PM", duty: "Cleaning supervision" },
  ],
  parking: [
    { id: "p1", flatId: "f1", vehicle: "DL 1RT 1234", type: "Car", validTo: "2027-03-31", passNo: "PARK/001" },
    { id: "p2", flatId: "f4", vehicle: "DL 5S 5678", type: "Bike", validTo: "2027-03-31", passNo: "PARK/002" },
    { id: "p3", flatId: "f8", vehicle: "HR 26 9012", type: "Car", validTo: "2027-03-31", passNo: "PARK/003" },
  ],
};

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return JSON.parse(JSON.stringify(SEED));
}

export function saveState(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
}

export function resetState() {
  try { localStorage.removeItem(KEY); } catch {}
}

// Real UUIDs — required by Supabase uuid columns (prefix arg kept for
// backwards compatibility with existing calls but ignored).
export const uid = () => {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
};
export const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

export function flatLabel(f) { return f ? `${f.block}-${f.no}` : "—"; }
