// The flat question used at sign-up and on Home for members who are still waiting.
// Owner: names a flat that has no owner account, and says lived in / rented / kept empty.
// Family member: names a flat. If the flat has an owner account, the owner approves. If not, the RWA office approves them as owner.
export const CLAIM_KINDS = [
  ["owner", "I own this flat"],
  ["family", "I am a family member of the flat owner"],
  ["manager", "I look after this flat for the owner (manager)"],
  ["none", "Neither. I only want to read notices for now"],
];
export const OCCUPANCY_CHOICES = [["self", "Lived in by me"], ["rented", "Rented out"], ["vacant", "Kept empty"]];

const norm = (v) => String(v || "").trim().toUpperCase().replace(/\s+/g, "");
export const flatInfo = (flats, flat) => flats.find(f => norm(f.flat) === norm(flat)) || null;
// The occupancy question is asked for owners, and for family members of a flat with no owner account yet.
export function needsOccupancy(value, flats) {
  if (value.kind === "owner") return true;
  if (value.kind === "family") { const f = flatInfo(flats, value.flat); return !!f && !f.hasOwner; }
  return false;
}
// True when the form can be sent. Mirrors the server rules.
export function claimReady(value, flats) {
  if (!value.kind) return false;
  if (value.kind === "none") return true;
  const f = flatInfo(flats, value.flat);
  if (!f) return false;
  if (value.kind === "manager") return true;
  if (value.kind === "owner" && f.hasOwner) return false;
  return !needsOccupancy(value, flats) || !!value.occupancy;
}

export default function FlatClaimFields({ value, onChange, flats, kinds = CLAIM_KINDS }) {
  const info = flatInfo(flats, value.flat);
  const showFlat = value.kind === "owner" || value.kind === "family" || value.kind === "manager";
  return (
    <>
      <fieldset className="choice-set">
        <legend>Which best describes you?</legend>
        {kinds.map(([v, l]) => (
          <label className="choice" key={v}>
            <input type="radio" name="claim-kind" value={v} checked={value.kind === v}
              onChange={() => onChange({ kind: v, occupancy: v === "none" ? "" : value.occupancy || "" })} />
            <span>{l}</span>
          </label>
        ))}
      </fieldset>
      {showFlat && (
        <label>Flat number
          <input list="claim-flat-options" required autoComplete="off" placeholder="Pick from the list, e.g. A-103"
            value={value.flat} onChange={e => onChange({ flat: e.target.value })} />
          <datalist id="claim-flat-options">{flats.map(f => <option key={f.flat} value={f.flat} />)}</datalist>
          {flats.length === 0 && <span className="sub">The flat list could not be loaded. Try again in a moment.</span>}
          {info && value.kind === "owner" && info.hasOwner && <span className="sub">This flat already has an owner account. If you are a family member, choose “I am a family member of the flat owner”.</span>}
          {info && value.kind === "family" && info.hasOwner && <span className="sub">The flat's owner account approves you. The committee does not.</span>}
          {value.kind === "manager" && <span className="sub">The RWA office approves managers. The flat's owner stays the owner.</span>}
          {info && value.kind === "family" && !info.hasOwner && <span className="sub">This flat has no owner account yet, so the RWA office will approve you as the owner. Answer the question below.</span>}
        </label>
      )}
      {showFlat && needsOccupancy(value, flats) && (
        <fieldset className="choice-set">
          <legend>Is the flat…</legend>
          {OCCUPANCY_CHOICES.map(([v, l]) => (
            <label className="choice" key={v}>
              <input type="radio" name="occupancy" value={v} checked={value.occupancy === v} onChange={() => onChange({ occupancy: v })} />
              <span>{l}</span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}
