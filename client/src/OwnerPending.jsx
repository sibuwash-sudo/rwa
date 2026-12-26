import { useEffect, useState } from "react";
import { api } from "./api.js";

// Owner whose records the committee has not shown yet. Shows only the flat number and the owner name.
export default function OwnerPending({ onError }) {
  const [info, setInfo] = useState(null);
  useEffect(() => { api.ownerPreview().then(setInfo).catch(e => onError(e.message)); }, []);
  return (
    <div className="card">
      <h2>Your flat is being checked</h2>
      <p className="sub">Your owner access is approved. The RWA office will show your flat's records (dues, complaints, visitors) once it has checked the flat.</p>
      {info === null ? <div className="empty">Loading…</div> : (
        <div className="item"><div className="item-head"><h3>Flat {info.flat}</h3></div>{info.ownerName && <div className="meta">Owner on record: {info.ownerName}</div>}</div>
      )}
    </div>
  );
}
