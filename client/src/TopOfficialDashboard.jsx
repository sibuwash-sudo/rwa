import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { COMPLAINTS_ENABLED } from "./features.js";

// Super admin only: achieved goals and work still to be done. Stats are shown directly as compact tiles.
// It refreshes itself every 10 seconds and when the window regains focus. The server enforces dashboard.overview.
const REFRESH_MS = 10000;
const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const num = (n) => (Number(n) || 0).toLocaleString("en-IN");

function Tiles({ items }) {
  return (
    <div className="ov-tiles">
      {items.map(t => (
        <div className={`ov-tile ${t.tone || ""}`} key={t.label}>
          <div className="ov-val">{t.value}</div>
          <div className="ov-lbl">{t.label}</div>
          {t.sub && <div className="ov-sub">{t.sub}</div>}
        </div>
      ))}
    </div>
  );
}

function Ranked({ title, rows, empty, render }) {
  return (
    <div className="ov-rank">
      <div className="ov-title">{title}</div>
      {rows.length === 0 && <div className="ov-empty">{empty}</div>}
      {rows.map((r, i) => (
        <div className="ov-row" key={i}>
          <span className="ov-pos">{i + 1}</span>
          <div className="ov-row-main">{render(r)}</div>
        </div>
      ))}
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
    window.addEventListener("focus", load);
    return () => { clearInterval(timer); window.removeEventListener("focus", load); };
  }, [live]);

  if (!data) return <div className="ov-empty">Loading overview…</div>;
  const a = data.achieved, p = data.pending, t = data.topPerformers;

  return (
    <div className="ov">
      <div className="ov-bar">
        <span className={live ? "ov-live on" : "ov-live"}>{live ? "● Live" : "Paused"}</span>
        <span className="ov-time">Updated {updatedAt ? updatedAt.toLocaleTimeString("en-IN") : "—"}</span>
        <div className="ov-actions">
          <button className="btn small secondary" onClick={() => setLive(!live)}>{live ? "Pause" : "Go live"}</button>
          <button className="btn small secondary" onClick={load}>Refresh</button>
        </div>
      </div>

      <section className="ov-section">
        <div className="ov-title">Achieved</div>
        <Tiles items={[
          { label: "Societies", value: num(a.societies), sub: `${num(a.chairpersons)} chairpersons` },
          { label: "Users", value: num(a.users), sub: `${num(a.registeredNotVerified)} not verified` },
          { label: "Owners", value: num(a.owners) },
          { label: "Tenants", value: num(a.tenants) },
          { label: "Gig workers & guards", value: num(a.guardsAndGigWorkers), sub: `${num(a.guardsOnRoster)} on roster` },
          { label: "Service providers", value: num(a.serviceProviders) },
          { label: "RWA committee", value: num(a.committee), sub: `${num(a.secretaries)} secretaries` },
          { label: "Flats", value: num(a.flats), sub: `${num(a.occupiedFlats)} occupied` },
          { label: "Funds collected", value: inr(a.fundsCollected), sub: `${inr(a.fundsThisMonth)} this month`, tone: "good" },
          { label: "Dues paid in full", value: num(a.duesPaidInFull), tone: "good" },
        ]} />
      </section>

      <section className="ov-section">
        <div className="ov-title">Work to be done</div>
        <Tiles items={[
          { label: "Pending dues", value: num(p.pendingDues), sub: `${inr(p.pendingDuesAmount)} to collect`, tone: "warn" },
          ...(COMPLAINTS_ENABLED ? [{ label: "Pending complaints", value: num(p.pendingComplaints), sub: `${num(p.highPriorityComplaints)} high priority`, tone: "warn" }] : []),
          { label: "Waiting for approval", value: num(p.pendingVerifications), sub: "registered members", tone: "warn" },
          { label: "Disabled accounts", value: num(p.disabledAccounts) },
        ]} />
      </section>

      <section className="ov-section">
        <div className="ov-ranks">
          <Ranked title="Top gig workers & providers" rows={t.gigWorkers} empty="No providers yet."
            render={w => <><b>{w.name}</b><span className="ov-meta">{w.trade} · ⭐ {w.rating.toFixed(1)} · {num(w.jobs)} jobs</span></>} />
          <Ranked title="Top guards (duty check-ins)" rows={t.guards} empty="No duty check-ins yet."
            render={g => <><b>{g.name}</b><span className="ov-meta">{num(g.checkins)} check-ins</span></>} />
          <Ranked title="Top flats (dues paid)" rows={t.flats} empty="No paid dues yet."
            render={f => <><b>Flat {f.flat}</b><span className="ov-meta">{num(f.paidDues)} dues paid in full</span></>} />
        </div>
      </section>
    </div>
  );
}
