import { useEffect, useState } from "react";
import { api } from "./api.js";
import { downloadPdf, downloadXlsx } from "./reportFiles.js";

// Super admin only. The platform charge is a percentage of each maintenance due. It is not shown to the committee or
// owners; it appears only in the platform report.
export default function PlatformCharge({ onError }) {
  const [percent, setPercent] = useState("");
  const [society, setSociety] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.platformCharge().then(d => { setPercent(d.percent ? String(d.percent) : ""); setSociety(d.society || ""); }).catch(e => onError(e.message));
  }, []);
  const save = async (e) => {
    e.preventDefault(); setSaved("");
    const pct = Number(percent || 0);
    if (!(pct >= 0 && pct <= 100)) { onError("Enter a percentage from 0 to 100."); return; }
    setBusy(true);
    try {
      const d = await api.savePlatformCharge(pct);
      setPercent(d.percent ? String(d.percent) : "");
      setSaved("Saved. The platform report will use this percentage.");
    } catch (err) { onError(err.message); } finally { setBusy(false); }
  };
  const download = async (kind) => {
    setBusy(true);
    try {
      const rep = await api.platformReport();
      if (kind === "pdf") await downloadPdf(rep); else downloadXlsx(rep);
    } catch (err) { onError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="card" id="platform-charge">
      <h2>Platform charge (super admin only)</h2>
      <p className="sub">{society ? `${society}: ` : ""}Not shown to the committee or owners. It appears only in the platform report, with GST where the category has GST.</p>
      <form className="form" onSubmit={save}>
        <label>Platform charge (% of each maintenance due)
          <input type="number" min="0" max="100" step="0.01" inputMode="decimal" value={percent} placeholder="e.g. 5" onChange={e => setPercent(e.target.value)} />
        </label>
        <div className="full actions">
          <button className="btn small" type="submit" disabled={busy}>Save platform charge</button>
          <button className="btn small secondary" type="button" disabled={busy} onClick={() => download("xlsx")}>Platform report (Excel)</button>
          <button className="btn small secondary" type="button" disabled={busy} onClick={() => download("pdf")}>Platform report (PDF)</button>
        </div>
        {saved && <div className="full sub" style={{ color: "var(--teal-dark)" }}>{saved}</div>}
      </form>
    </div>
  );
}
