import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";

// Super admin only: achieved goals and the work still to be done, across the app.
// It refreshes itself every few seconds (live view) and when the tab regains focus.
// The server enforces dashboard.overview on every call.
const REFRESH_MS = 10000;
const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const num = (n) => (Number(n) || 0).toLocaleString("en-IN");

function Stat({ label, value, sub, tone }) {
  return (
    <div className={`stat-card ${tone || ""}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export default function TopOfficialDashboard({ onError }) {
  const [data, setData] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [live, setLive] = useState(true);
  const failing = useRef(false);

  const load = () => api.overview()
    .then(d => { failing.current = false; setData(d); setUpdatedAt(new Date()); })
    .catch(e => { if (!failing.current) onError(e.message); failing.current = true; });

  useEffect(() => {
    load();
    if (!live) return;
    const timer = setInterval(load, REFRESH_MS);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [live]);

  if (!data) return <div className="card"><div className="empty">Loading the top dashboard…</div></div>;
  const a = data.achieved, p = data.pending, t = data.topPerformers;

  return (
    <>
      <div className="card">
        <div className="item-head">
          <h2>Top official dashboard</h2>
          <div className="actions">
            <span className={live ? "pill done" : "pill"}>{live ? "● Live" : "Paused"}</span>
            <button className="btn small ghost" onClick={() => setLive(!live)}>{live ? "Pause" : "Go live"}</button>
            <button className="btn small" onClick={load}>Refresh now</button>
          </div>
        </div>
        <p className="sub">Updated {updatedAt ? updatedAt.toLocaleTimeString("en-IN") : "—"}. Refreshes every 10 seconds. Shows the data in the mode you are in (real or demo).</p>
      </div>

      <div className="card">
        <h2>✅ Achieved so far</h2>
        <div className="stat-grid">
          <Stat label="Registered societies" value={num(a.societies)} sub={`${num(a.chairpersons)} chairpersons`} />
          <Stat label="Users" value={num(a.users)} sub={`${num(a.registeredNotVerified)} not verified yet`} />
          <Stat label="Owners" value={num(a.owners)} />
          <Stat label="Tenants" value={num(a.tenants)} />
          <Stat label="Gig workers & guards" value={num(a.guardsAndGigWorkers)} sub={`${num(a.guardsOnRoster)} on duty roster`} />
          <Stat label="Service providers" value={num(a.serviceProviders)} />
          <Stat label="RWA committee" value={num(a.committee)} sub={`${num(a.secretaries)} secretaries`} />
          <Stat label="Flats" value={num(a.flats)} sub={`${num(a.occupiedFlats)} occupied`} />
          <Stat label="Funds collected" value={inr(a.fundsCollected)} sub={`${inr(a.fundsThisMonth)} this month`} tone="good" />
          <Stat label="Dues paid in full" value={num(a.duesPaidInFull)} tone="good" />
        </div>
      </div>

      <div className="card">
        <h2>⏳ Work to be done</h2>
        <div className="stat-grid">
          <Stat label="Pending dues" value={num(p.pendingDues)} sub={`${inr(p.pendingDuesAmount)} to collect`} tone="warn" />
          <Stat label="Pending complaints" value={num(p.pendingComplaints)} sub={`${num(p.highPriorityComplaints)} high priority`} tone="warn" />
          <Stat label="Waiting for verification" value={num(p.pendingVerifications)} sub="registered members" tone="warn" />
          <Stat label="Disabled accounts" value={num(p.disabledAccounts)} />
        </div>
      </div>

      <div className="card">
        <h2>🏆 Top performers</h2>
        <div className="grid-3">
          <div>
            <h3>Gig workers & providers</h3>
            {t.gigWorkers.map((w, i) => <div className="item" key={i}><b>{i + 1}. {w.name}</b><div className="meta">{w.trade} · ⭐ {w.rating.toFixed(1)} · {num(w.jobs)} jobs</div></div>)}
            {t.gigWorkers.length === 0 && <div className="empty">No providers yet.</div>}
          </div>
          <div>
            <h3>Guards (duty check-ins)</h3>
            {t.guards.map((g, i) => <div className="item" key={i}><b>{i + 1}. {g.name}</b><div className="meta">{num(g.checkins)} check-ins</div></div>)}
            {t.guards.length === 0 && <div className="empty">No duty check-ins yet.</div>}
          </div>
          <div>
            <h3>Flats (dues paid)</h3>
            {t.flats.map((f, i) => <div className="item" key={i}><b>{i + 1}. Flat {f.flat}</b><div className="meta">{num(f.paidDues)} dues paid in full</div></div>)}
            {t.flats.length === 0 && <div className="empty">No paid dues yet.</div>}
          </div>
        </div>
      </div>
    </>
  );
}
