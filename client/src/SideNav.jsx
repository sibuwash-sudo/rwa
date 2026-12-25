// Side panel: grouped sections (heading, then items). Items jump to a screen and, where it helps,
// to one section on it (for example Society → Add goes to the add-society form).
// Items a role cannot use are hidden, and groups with no visible items are hidden too.
const GROUPS = [
  { heading: "Dashboards", items: [
    { label: "Overview", tab: "Overview", needs: null },
    { label: "Home", tab: "Home" },
  ] },
  { heading: "Society", items: [
    { label: "Societies", tab: "Societies" },
    { label: "Add", tab: "Societies", anchor: "add-society" },
    { label: "Modify", tab: "Societies", anchor: "society-list" },
    { label: "Change permissions", tab: "Users & Roles", anchor: "secretary-permissions", needs: "roles.manage" },
  ] },
  { heading: "Members", items: [
    { label: "Approvals", tab: "Approvals" },
    { label: "Users & Roles", tab: "Users & Roles" },
    { label: "Add new", tab: "Users & Roles", anchor: "add-user" },
    { label: "Modify", tab: "Users & Roles", anchor: "people" },
    { label: "Remove", tab: "Users & Roles", anchor: "people", hint: "Disables the login. It can be re-enabled." },
  ] },
  { heading: "Work", items: [
    { label: "Complaints", tab: "Complaints" },
    { label: "Notices", tab: "Notices" },
    { label: "Services", tab: "Services" },
    { label: "Gate / Visitors", tab: "Gate / Visitors" },
    { label: "Flats & Dues", tab: "Flats & Dues" },
  ] },
];

export default function SideNav({ tabs, tab, target, go, can }) {
  const visible = (item) => tabs.includes(item.tab) && (!item.needs || can(item.needs));
  // Highlight: a section item is active only while its tab is open and it was the last one picked.
  const isActive = (item) => {
    if (item.tab !== tab) return false;
    const picked = target.tab === tab;
    return item.anchor ? picked && target.anchor === item.anchor : !(picked && target.anchor);
  };
  return (
    <aside className="side" aria-label="Sections">
      {GROUPS.map(g => {
        const items = g.items.filter(visible);
        if (items.length === 0) return null;
        return (
          <div className="side-group" key={g.heading}>
            <div className="side-heading">{g.heading}</div>
            {items.map(item => (
              <button key={`${item.tab}-${item.label}`} type="button" title={item.hint || item.label}
                className={`side-item${isActive(item) ? " active" : ""}`}
                aria-current={isActive(item) ? "page" : undefined}
                onClick={() => go(item.tab, item.anchor || null)}>
                {item.label}
              </button>
            ))}
          </div>
        );
      })}
    </aside>
  );
}
