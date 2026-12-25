import { useEffect, useState } from "react";
import { api } from "./api.js";

// Flats screen (committee): flat types, blocks/buildings, floors, and where each flat sits.
// The server enforces flats.manage on every call and refuses deletes that would leave a flat without its place.
export default function FlatSetup({ onError }) {
  const [setup, setSetup] = useState(null);   // { types, blocks, floors }
  const [flats, setFlats] = useState(null);
  const [msg, setMsg] = useState("");
  const [typeName, setTypeName] = useState("");
  const [blockName, setBlockName] = useState("");
  const [floorText, setFloorText] = useState({});  // blockId -> "Ground, 1, 2"
  const [query, setQuery] = useState("");

  const load = () => Promise.all([api.flatSetup(), api.flats()])
    .then(([s, f]) => { setSetup(s); setFlats(f); })
    .catch(e => onError(e.message));
  useEffect(() => { load(); }, []);

  // Resolves true when the change was saved, so a box can clear only after success.
  const run = async (fn, ok) => {
    setMsg("");
    try { const r = await fn(); setMsg(typeof ok === "function" ? ok(r) : ok); await load(); return true; }
    catch (e) { onError(e.message); return false; }
  };

  if (!setup || !flats) return <div className="card"><div className="empty">Loading…</div></div>;

  const { types, blocks, floors } = setup;
  const floorsOf = (blockId) => floors.filter(f => f.blockId === blockId);
  const placed = flats.filter(f => f.blockId).length;
  const q = query.trim().toLowerCase();
  const visible = flats.filter(f => !q || [f.flat, f.owner, f.tenant, f.config].join(" ").toLowerCase().includes(q));
  const blockName_ = (id) => blocks.find(b => b.id === id)?.name || "Not placed";
  const floorLabel = (id) => floors.find(f => f.id === id)?.label || "";
  const typeName_ = (id) => types.find(t => t.id === id)?.name || "";

  return (
    <>
      {msg && <div className="card"><p className="sub" style={{ margin: 0, color: "var(--teal-dark)" }}>{msg}</p></div>}

      <div className="stats">
        <div className="stat"><div className="num">{types.length}</div><div className="label">Flat types</div></div>
        <div className="stat"><div className="num">{blocks.length}</div><div className="label">Blocks / buildings</div></div>
        <div className="stat"><div className="num">{floors.length}</div><div className="label">Floors</div></div>
        <div className="stat"><div className="num">{placed} / {flats.length}</div><div className="label">Flats placed</div></div>
      </div>

      <div className="card">
        <h2>Flat types</h2>
        <p className="sub">The kinds of flat in the society, for example 1 BHK, 2 BHK, 3 BHK or a shop.</p>
        <div className="actions" style={{ marginTop: 0 }}>
          <input placeholder="e.g. 3 BHK" value={typeName} onChange={e => setTypeName(e.target.value)} aria-label="New flat type" />
          <button className="btn small" disabled={!typeName.trim()} onClick={async () => { if (await run(() => api.addFlatType(typeName), "Flat type added.")) setTypeName(""); }}>Add type</button>
        </div>
        <div className="actions">
          {types.length === 0 && <span className="meta">No types yet.</span>}
          {types.map(t => (
            <span key={t.id} className="pill">{t.name}{" "}
              <button type="button" className="btn small secondary" aria-label={`Remove ${t.name}`}
                onClick={() => { if (window.confirm(`Remove the flat type "${t.name}"?`)) run(() => api.deleteFlatType(t.id), `${t.name} removed.`); }}>Remove</button>
            </span>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Blocks and buildings</h2>
        <p className="sub">Each block or building of the society, for example Block A or Tower 2.</p>
        <div className="actions" style={{ marginTop: 0 }}>
          <input placeholder="e.g. Block A" value={blockName} onChange={e => setBlockName(e.target.value)} aria-label="New block or building" />
          <button className="btn small" disabled={!blockName.trim()} onClick={async () => { if (await run(() => api.addBlock(blockName), "Block added.")) setBlockName(""); }}>Add block</button>
        </div>
        {blocks.length === 0 && <div className="empty">No blocks yet.</div>}

        {blocks.map(b => (
          <div className="item" key={b.id}>
            <div className="item-head">
              <h3>{b.name} <span className="meta">· {floorsOf(b.id).length} floors · {flats.filter(f => f.blockId === b.id).length} flats</span></h3>
              <button type="button" className="btn small secondary" aria-label={`Remove ${b.name}`}
                onClick={() => { if (window.confirm(`Remove ${b.name}?`)) run(() => api.deleteBlock(b.id), `${b.name} removed.`); }}>Remove block</button>
            </div>
            <div className="actions">
              {floorsOf(b.id).map(fl => (
                <span key={fl.id} className="pill">Floor {fl.label}{" "}
                  <button type="button" className="btn small secondary" aria-label={`Remove floor ${fl.label} of ${b.name}`}
                    onClick={() => { if (window.confirm(`Remove floor ${fl.label} of ${b.name}?`)) run(() => api.deleteFloor(fl.id), `Floor ${fl.label} removed.`); }}>Remove</button>
                </span>
              ))}
              {floorsOf(b.id).length === 0 && <span className="meta">No floors yet.</span>}
            </div>
            <div className="actions">
              <input placeholder="Floors, e.g. Ground, 1, 2, 3" value={floorText[b.id] || ""} aria-label={`Floors for ${b.name}`}
                onChange={e => setFloorText({ ...floorText, [b.id]: e.target.value })} />
              <button type="button" className="btn small" disabled={!(floorText[b.id] || "").trim()}
                onClick={async () => { if (await run(() => api.addFloors(b.id, floorText[b.id]), r => `${r.added} floor(s) added${r.skipped ? `, ${r.skipped} already there` : ""}.`)) setFloorText({ ...floorText, [b.id]: "" }); }}>Add floors</button>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Flats</h2>
        <p className="sub">Place each flat in its block, on its floor, and give it a type. Floors are the ones you added for that block.</p>
        <div className="user-search">
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by flat no., owner, tenant or config" aria-label="Search flats" />
          <span className="meta">{visible.length} of {flats.length}</span>
        </div>
        {visible.map(f => {
          const blockFloors = f.blockId ? floorsOf(f.blockId) : [];
          const change = (patch) => {
            const next = { blockId: f.blockId || "", floorId: f.floorId || "", typeId: f.typeId || "", ...patch };
            if (patch.blockId !== undefined && patch.blockId !== f.blockId) next.floorId = "";
            run(() => api.setFlatLocation(f.id, next), `${f.flat} updated.`);
          };
          return (
            <div className="item" key={f.id}>
              <div className="item-head">
                <h3>{f.flat} <span className="meta">· {f.owner || f.tenant || "—"}</span></h3>
                <span className="meta">{[blockName_(f.blockId), floorLabel(f.floorId) && `Floor ${floorLabel(f.floorId)}`, typeName_(f.typeId) || f.config].filter(Boolean).join(" · ")}</span>
              </div>
              <div className="actions">
                <select value={f.blockId || ""} aria-label={`Block of ${f.flat}`} onChange={e => change({ blockId: e.target.value })}>
                  <option value="">Not placed</option>
                  {blocks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <select value={f.floorId || ""} aria-label={`Floor of ${f.flat}`} disabled={!f.blockId} onChange={e => change({ floorId: e.target.value })}>
                  <option value="">{f.blockId ? (blockFloors.length ? "Choose floor" : "No floors in this block") : "Choose a block first"}</option>
                  {blockFloors.map(fl => <option key={fl.id} value={fl.id}>Floor {fl.label}</option>)}
                </select>
                <select value={f.typeId || ""} aria-label={`Type of ${f.flat}`} onChange={e => change({ typeId: e.target.value })}>
                  <option value="">{f.config ? `Type: ${f.config} (as entered)` : "Choose type"}</option>
                  {types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </div>
          );
        })}
        {visible.length === 0 && <div className="empty">{q ? `No flat matches "${query.trim()}".` : "No flats in the registry yet."}</div>}
      </div>
    </>
  );
}
