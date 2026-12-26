// Owner's home: the flat's unpaid dues, above the family requests. The server already limits dues to the owner's flat.
const rupees = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
export default function OwnerDues({ dues, onOpen }) {
  const unpaid = dues.filter(d => d.status !== "Paid");
  const total = unpaid.reduce((t, d) => t + Number(d.amount || 0), 0);
  const recent = unpaid.slice(0, 3);
  return (
    <div className="card" id="owner-dues">
      <h2>Your dues</h2>
      <p className="sub">Dues for your flat that are not paid yet.</p>
      <div className="dues-bar">
        <span><b>{rupees(total)}</b> pending ({unpaid.length} {unpaid.length === 1 ? "due" : "dues"})</span>
      </div>
      {recent.map(d => (
        <div className="item" key={d.id}>
          <div className="item-head">
            <h3>Flat {d.flat} — {rupees(d.amount)} <span className="meta">· {d.month}</span></h3>
            <span className={d.status === "Overdue" ? "pill high" : "pill open"}>{d.status}</span>
          </div>
          <div className="meta">{d.dueDate ? `Due ${d.dueDate}` : "Due date not set"}</div>
        </div>
      ))}
      {unpaid.length === 0 && <div className="empty">No dues pending for your flat.</div>}
      <div className="actions" style={{ marginTop: 10 }}>
        <button className="btn small" onClick={onOpen}>Open dues &amp; receipts</button>
      </div>
    </div>
  );
}
