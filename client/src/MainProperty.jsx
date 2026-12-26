import { useEffect, useState } from "react";
import { api } from "./api.js";
import { dayText } from "./AddProperty.jsx";

// The member's main property (the flat they are working on now), and the other flats on the account.
const rupees = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
export default function MainProperty({ user, onError }) {
  const hasMain = !!user.flat && user.flat !== "-";
  const others = (user.properties || []).filter(p => p !== user.flat);
  const [look, setLook] = useState(null);
  useEffect(() => {
    if (!hasMain) return;
    api.propertyLookup(user.flat).then(setLook).catch(e => onError(e.message));
  }, [user.flat]);
  return (
    <div className="card">
      <h2>Main property{hasMain ? ` · Flat ${user.flat}` : ""}</h2>
      {!hasMain && <div className="empty">Your account has no main property yet. Use Add to add one.</div>}
      {hasMain && !look && <div className="empty">Loading…</div>}
      {hasMain && look && (
        <div className="item">
          <div className="meta"><b>Block:</b> {look.block || "—"} · <b>Floor:</b> {look.floor || "—"} · <b>Type:</b> {look.type || "—"}</div>
          <div className="meta" style={{ marginTop: 6 }}><b>Category:</b> {look.category || "Not set by the society"} · <b>Maintenance:</b> {look.maintenance ? `${rupees(look.maintenance)} per month` : "not set"}</div>
          <div className="meta" style={{ marginTop: 6 }}><b>Allotment date:</b> {dayText(look.allotmentDate)} · <b>Possession date:</b> {dayText(look.possessionDate)}</div>
        </div>
      )}
      {others.length > 0 && (
        <>
          <h3 style={{ marginTop: 16 }}>Other flats on your account</h3>
          {others.map(p => (
            <div className="item" key={p} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Flat {p}</span>
              <button className="btn small secondary" onClick={() => api.switchProperty(p).then(() => window.location.reload()).catch(e => onError(e.message))}>Make main</button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
