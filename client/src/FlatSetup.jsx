import { useEffect, useState } from "react";
import { api } from "./api.js";

const CATEGORIES = ["EWS", "LIG", "MIG", "HIG", "Commercial", "Other"];
// Flat number for a floor: a number floor keeps its number (1 -> 101), "Ground" becomes G (G01).
const floorCode = (label) => (/^\d+$/.test(label) ? label : label.charAt(0).toUpperCase());

// Flats screen (committee): flat types, blocks/buildings, floors, and where each flat sits.
// The server enforces flats.manage on every call and refuses deletes that would leave a flat without its place.
export default function FlatSetup({ onError }) {
  const [setup, setSetup] = useState(null);   // { types, blocks, floors }
  const [flats, setFlats] = useState(null);
  const [msg, setMsg] = useState("");
  const [typeName, setTypeName] = useState("");
  const [blockName, setBlockName] = useState("");
  const [floorText, setFloorText] = useState({});  // blockId -> "Ground, 1, 2"
  const [floorRange, setFloorRange] = useState({}); // blockId -> { ground: true, top: "24" }
  const [query, setQuery] = useState("");
  const [blockCat, setBlockCat] = useState("");
  const [bulk, setBulk] = useState({ blockId: "", prefix: "", perFloor: "", typeId: "" });
  const [bulkBusy, setBulkBusy] = useState(false);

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

      <div className="card" id="flat-types">
        <h2>Flat types</h2>
        <p className="sub">The kinds of flat in the society, for example 1 BHK, 2 BHK, 3 BHK or a shop.</p>
        <div className="actions" style={{ marginTop: 0 }}>
          <input placeholder="e.g. 3 BHK" value={typeName} onChange={e => setTypeName(e.target.value)} aria-label="New flat type" />
          <button className="btn small" disabled={!typeName.trim()} onClick={async () => { if (await run(() => api.addFlatType(typeName), "Flat type added.")) setTypeName(""); }}>Add type</button>
        </div>
        <div className="actions">
          {types.length === 0 && <span className="meta">No types yet.</span>}
          {types.map(t => (
            <span key={t.id} className="chip">
              <span className="chip-text">{t.name}</span>
              <button type="button" className="chip-remove" aria-label={`Remove ${t.name}`} title={`Remove ${t.name}`}
                onClick={() => { if (window.confirm(`Remove the flat type "${t.name}"?`)) run(() => api.deleteFlatType(t.id), `${t.name} removed.`); }}>×</button>
            </span>
          ))}
        </div>
      </div>

      <div className="card" id="blocks-buildings">
        <h2>Blocks and buildings</h2>
        <p className="sub">Each block or building of the society, for example Block A or Tower 2.</p>
        <div className="setup-row">
          <label className="setup-field">Block or building name
            <input placeholder="e.g. Block A" value={blockName} onChange={e => setBlockName(e.target.value)} />
          </label>
          <label className="setup-field">Category
            <select value={blockCat} onChange={e => setBlockCat(e.target.value)}>
              <option value="">Not set</option>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <button className="btn small setup-btn" disabled={!blockName.trim()} onClick={async () => { if (await run(() => api.addBlock(blockName, blockCat), "Block added.")) { setBlockName(""); setBlockCat(""); } }}>Add block</button>
        </div>
        {blocks.length === 0 && <div className="empty">No blocks yet.</div>}

        {blocks.map(b => (
          <div className="item" key={b.id}>
            <div className="item-head">
              <h3>{b.name} <span className="meta">· {floorsOf(b.id).length} floors · {flats.filter(f => f.blockId === b.id).length} flats</span></h3>
              <div className="setup-actions">
                <label className="setup-inline">Category
                  <select value={b.category || ""} aria-label={`Category of ${b.name}`}
                    onChange={e => run(() => api.updateBlock(b.id, { category: e.target.value }), `${b.name} category saved.`)}>
                    <option value="">Not set</option>
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <button type="button" className="btn small secondary setup-btn" aria-label={`Remove ${b.name}`}
                  onClick={() => { if (window.confirm(`Remove ${b.name}?`)) run(() => api.deleteBlock(b.id), `${b.name} removed.`); }}>Remove block</button>
              </div>
            </div>
            <div className="floor-section">
              <div className="floor-label">Floors in {b.name}</div>
              <div className="chip-list">
                {floorsOf(b.id).map(fl => (
                  <span key={fl.id} className="chip">
                    <span className="chip-text">{/^\d+$/.test(fl.label) ? `Floor ${fl.label}` : fl.label}</span>
                    <button type="button" className="chip-remove" aria-label={`Remove floor ${fl.label} of ${b.name}`} title={`Remove floor ${fl.label}`}
                      onClick={() => { if (window.confirm(`Remove floor ${fl.label} of ${b.name}?`)) run(() => api.deleteFloor(fl.id), `Floor ${fl.label} removed.`); }}>×</button>
                  </span>
                ))}
                {floorsOf(b.id).length === 0 && <span className="meta">No floors yet.</span>}
              </div>

              <div className="setup-row">
                <label className="setup-field">Quick range
                  <span className="setup-range">
                    <label className="setup-check">
                      <input type="checkbox" checked={(floorRange[b.id] || { ground: true }).ground}
                        onChange={e => setFloorRange({ ...floorRange, [b.id]: { ...(floorRange[b.id] || { ground: true }), ground: e.target.checked } })} />
                      Ground floor
                    </label>
                    <span className="setup-to">then floor 1 to</span>
                    <input type="number" min="1" max="99" inputMode="numeric" placeholder="Top floor" aria-label={`Top floor for ${b.name}`}
                      value={(floorRange[b.id] || {}).top || ""}
                      onChange={e => setFloorRange({ ...floorRange, [b.id]: { ...(floorRange[b.id] || { ground: true }), top: e.target.value } })} />
                  </span>
                </label>
                <button type="button" className="btn small secondary setup-btn"
                  disabled={!(Number.isInteger(Number((floorRange[b.id] || {}).top)) && Number((floorRange[b.id] || {}).top) >= 1)}
                  onClick={async () => {
                    const r = floorRange[b.id] || { ground: true };
                    const labels = [...(r.ground ? ["Ground"] : []), ...Array.from({ length: Number(r.top) }, (_, i) => String(i + 1))].join(", ");
                    if (await run(() => api.addFloors(b.id, labels), x => `${x.added} floor(s) added${x.skipped ? `, ${x.skipped} already there` : ""}.`)) setFloorRange({ ...floorRange, [b.id]: { ...r, top: "" } });
                  }}>Add range</button>
              </div>

              <div className="setup-row">
                <label className="setup-field">Or list them, e.g. Ground, 1, 2, 3
                  <input placeholder="Ground, 1, 2, 3" value={floorText[b.id] || ""} aria-label={`Floors for ${b.name}`}
                    onChange={e => setFloorText({ ...floorText, [b.id]: e.target.value })} />
                </label>
                <button type="button" className="btn small setup-btn" disabled={!(floorText[b.id] || "").trim()}
                  onClick={async () => { if (await run(() => api.addFloors(b.id, floorText[b.id]), r => `${r.added} floor(s) added${r.skipped ? `, ${r.skipped} already there` : ""}.`)) setFloorText({ ...floorText, [b.id]: "" }); }}>Add floors</button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card" id="bulk-flats">
        <h2>Add all flats of a block at once</h2>
        <p className="sub">Floors must be added to the block first. Each floor gets the same number of flats, numbered from the prefix. Flats are created as vacant; owner, tenant and status can be filled in afterwards.</p>
        {(() => {
          const block = blocks.find(b => b.id === bulk.blockId);
          const floorList = block ? floorsOf(block.id) : [];
          const prefix = (bulk.prefix || (block ? block.name.replace(/^block\s*/i, "").trim() : "")).toUpperCase();
          const perFloor = Number(bulk.perFloor);
          const validCount = Number.isInteger(perFloor) && perFloor >= 1 && perFloor <= 200;
          const rows = [];
          if (block && validCount && prefix) {
            for (const fl of floorList) for (let i = 1; i <= perFloor; i++) {
              rows.push({ flat: `${prefix}-${floorCode(fl.label)}${String(i).padStart(2, "0")}`, blockId: block.id, floorId: fl.id, typeId: bulk.typeId || "" });
            }
          }
          const ready = rows.length > 0 && !bulkBusy;
          const preview = rows.length ? [...rows.slice(0, 5).map(r => r.flat), ...(rows.length > 6 ? ["…"] : []), ...(rows.length > 5 ? [rows[rows.length - 1].flat] : [])].join(", ") : "";
          const addAll = async () => {
            if (!window.confirm(`Create ${rows.length} flats in ${block.name}? Existing flat numbers are not changed. If any number already exists, nothing is created.`)) return;
            setBulkBusy(true);
            try {
              const r = await api.addFlatsBulk(rows);
              setMsg(`${r.added} flats added to ${block.name}.`);
              setBulk({ ...bulk, perFloor: "" });
              await load();
            } catch (e) { onError(e.message); }
            finally { setBulkBusy(false); }
          };
          return (
            <>
              <div className="field-grid">
                <label>Block
                  <select value={bulk.blockId} onChange={e => setBulk({ ...bulk, blockId: e.target.value })}>
                    <option value="">Choose a block</option>
                    {blocks.map(b => <option key={b.id} value={b.id}>{b.name}{b.category ? ` (${b.category})` : ""}</option>)}
                  </select>
                </label>
                <label>Flats on each floor
                  <input type="number" min="1" max="200" inputMode="numeric" value={bulk.perFloor} placeholder="e.g. 4"
                    onChange={e => setBulk({ ...bulk, perFloor: e.target.value })} />
                </label>
                <label>Flat number prefix
                  <input value={bulk.prefix} placeholder={block ? block.name.replace(/^block\s*/i, "").trim() : "e.g. A"}
                    onChange={e => setBulk({ ...bulk, prefix: e.target.value })} />
                </label>
                <label>Type for all of them (optional)
                  <select value={bulk.typeId} onChange={e => setBulk({ ...bulk, typeId: e.target.value })}>
                    <option value="">Not set</option>
                    {types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
              </div>
              {block && floorList.length === 0 && <p className="sub" style={{ color: "var(--amber, #b45309)" }}>{block.name} has no floors yet. Add its floors above first.</p>}
              {ready && <p className="sub">Will create {rows.length} flats on {floorList.length} floors: {preview}</p>}
              <div className="actions">
                <button className="btn" disabled={!ready} onClick={addAll}>{bulkBusy ? "Creating…" : `Create ${rows.length || ""} flats`}</button>
              </div>
            </>
          );
        })()}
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
              <div className="setup-row">
                <label className="setup-field">Allotment date
                  <input type="date" value={f.allotmentDate || ""} aria-label={`Allotment date of ${f.flat}`}
                    onChange={e => run(() => api.setFlatDates(f.id, { allotmentDate: e.target.value, possessionDate: f.possessionDate || "" }), `${f.flat} allotment date saved.`)} />
                </label>
                <label className="setup-field">Possession date
                  <input type="date" value={f.possessionDate || ""} min={f.allotmentDate || undefined} aria-label={`Possession date of ${f.flat}`}
                    onChange={e => run(() => api.setFlatDates(f.id, { allotmentDate: f.allotmentDate || "", possessionDate: e.target.value }), `${f.flat} possession date saved.`)} />
                </label>
              </div>
            </div>
          );
        })}
        {visible.length === 0 && <div className="empty">{q ? `No flat matches "${query.trim()}".` : "No flats in the registry yet."}</div>}
      </div>
    </>
  );
}
