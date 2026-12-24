"use client";
import Link from "next/link";

const ROLES = [
  { id: "admin", icon: "🏛️", title: "RWA Admin", desc: "Dues, receipts, flats, notices, roster — full society control." },
  { id: "owner", icon: "🏠", title: "Flat Owner", desc: "Rent, dues, tenant info, complaints & reports." },
  { id: "tenant", icon: "🔑", title: "Tenant", desc: "Book complaints, see notices, parking & dues." },
  { id: "worker", icon: "🔧", title: "Gig Worker", desc: "Plumber / electrician / guard — jobs, duty, ratings." },
  { id: "dealer", icon: "🤝", title: "Property Dealer", desc: "Vacant flats, sale listings & owner contacts." },
];

const FEATURES = [
  ["💰", "Dues & receipts", "Record dues, mark paid, print receipts, WhatsApp reminders — free."],
  ["🏢", "Flat registry", "Ownership, tenants & all 3 vacant types in one register."],
  ["🛠️", "Complaints", "Electrical, plumbing, lift, cleaning… assign to workers, track to done."],
  ["📢", "Notices & good work", "Broadcast updates to the whole society in one tap."],
  ["🚗", "Parking passes", "Issue & print passes with vehicle + validity."],
  ["📋", "Roster & workers", "Duty roster for guards, plumbers, night staff."],
];

export default function Home() {
  return (
    <main>
      <section className="hero">
        <div className="wrap">
          <p style={{ margin: "0 0 8px", fontWeight: 700, letterSpacing: ".06em", fontSize: 13 }}>RWA CONNECT · FREE TO START</p>
          <h1>One app for your whole society.</h1>
          <p>Dues, receipts, flats, complaints, notices, parking and roster — built for Resident Welfare Associations in India. Start free, no app-store fees, no per-user charges.</p>
          <div className="row" style={{ marginTop: 22 }}>
            <Link className="btn" style={{ background: "#fff", color: "#0b3d2e", borderColor: "#fff" }} href="/dashboard">Open live demo →</Link>
            <Link className="btn ghost" style={{ background: "transparent", color: "#fff", borderColor: "rgba(255,255,255,.6)" }} href="/dashboard#roadmap">See roadmap</Link>
          </div>
          <p style={{ fontSize: 13, opacity: .85, marginTop: 16 }}>₹0 to launch · Vercel + Supabase free tiers · WhatsApp reminders (no SMS cost)</p>
        </div>
      </section>

      <section className="wrap" style={{ paddingTop: 36, paddingBottom: 12 }}>
        <h2 style={{ margin: "0 0 6px" }}>Choose your role</h2>
        <p className="muted" style={{ marginTop: 0 }}>One app, five views. Pick a role to preview — no sign-up needed for the demo.</p>
        <div className="grid role-grid">
          {ROLES.map((r) => (
            <Link key={r.id} href={`/dashboard?role=${r.id}`} className="card role-card">
              <div style={{ fontSize: 28 }}>{r.icon}</div>
              <h3>{r.title}</h3>
              <p className="muted" style={{ margin: 0 }}>{r.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ paddingTop: 24, paddingBottom: 40 }}>
        <h2 style={{ margin: "0 0 14px" }}>Phase 1 — what works today</h2>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
          {FEATURES.map(([i, t, d]) => (
            <div key={t} className="card"><div style={{ fontSize: 24 }}>{i}</div><h3 style={{ margin: "6px 0 4px" }}>{t}</h3><p className="muted" style={{ margin: 0 }}>{d}</p></div>
          ))}
        </div>
        <div className="card" style={{ marginTop: 18 }}>
          <h3 style={{ marginTop: 0 }}>How we start for ₹0</h3>
          <ol className="muted" style={{ lineHeight: 1.7, marginBottom: 0 }}>
            <li><b>Hosting:</b> Vercel free (this repo → push → auto-deploy).</li>
            <li><b>Database + login:</b> Supabase free (500 MB, Mumbai region) — see <code>supabase/migrations/001_rwa_core.sql</code>.</li>
            <li><b>Reminders:</b> WhatsApp deep-links (free) instead of paid SMS.</li>
            <li><b>Receipts:</b> browser print / PDF (free) instead of paid printing APIs.</li>
            <li><b>Payments later:</b> Razorpay / UPI when you have your first paying society.</li>
          </ol>
        </div>
      </section>
    </main>
  );
}
