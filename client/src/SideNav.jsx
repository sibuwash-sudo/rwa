// Side panel: grouped sections (heading, then items). Items jump to a screen and, where it helps,
// to one section on it. Items a role cannot use are hidden, and groups with no visible items are hidden too.
// Item kinds: tab (opens a screen, optional anchor), href (plain link), action (named callback).
const GROUPS = [
  { heading: "Dashboards", items: [
    { label: "Overview", tab: "Overview" },
    { label: "Home", tab: "Home" },
  ] },
  { heading: "Society", items: [
    { label: "All societies", tab: "Societies" },
    { label: "Add new society", tab: "Societies", anchor: "add-society" },
    { label: "Modify society", tab: "Societies", anchor: "society-list" },
    { label: "Request changes", tab: "Request changes" },
    { label: "Office-bearers", tab: "Office-bearers" },
    { label: "Pending requests", tab: "Pending requests", needs: "society.approve", badge: "requests" },
    { label: "Change permissions", tab: "Users & Roles", anchor: "secretary-permissions", needs: "roles.manage" },
  ] },
  { heading: "Members", items: [
    { label: "Approvals", tab: "Approvals", badge: "approvals" },
    { label: "Users & Roles", tab: "Users & Roles" },
    { label: "Add new", tab: "Add user" },
  ] },
  { heading: "Owner", items: [
    { label: "Main property", tab: "My property", anchor: "main-property" },
    { label: "Modify", tab: "My property", anchor: "modify-property" },
    { label: "Add", tab: "My property", anchor: "add-property" },
  ] },
  { heading: "Flats / Inventory", items: [
    { label: "Flats", tab: "Flats setup", needs: "flats.manage" },
    { label: "Flat types", tab: "Flats setup", anchor: "flat-types", needs: "flats.manage" },
    { label: "Blocks and buildings", tab: "Flats setup", anchor: "blocks-buildings", needs: "flats.manage" },
    { label: "Bulk flat add", tab: "Flats setup", anchor: "bulk-flats", needs: "flats.manage" },
  ] },
  { heading: "Work", items: [
    { label: "Complaints", tab: "Complaints", badge: "complaints" },
    { label: "Notices", tab: "Notices" },
    { label: "Services", tab: "Services" },
    { label: "Gate / Visitors", tab: "Gate / Visitors" },
  ] },
  { heading: "Accounts", items: [
    // Committee sees every flat's dues; an owner or family member sees their own flat's dues (the server filters).
    { label: "Dues", tab: "Flats & Dues", anchor: "dues-list", badge: "dues", needsAny: ["dues.read.all", "dues.read.own"] },
    { label: "Receipts", tab: "Flats & Dues", anchor: "receipts", needsAny: ["dues.read.all", "dues.read.own"] },
    { label: "Maintenance rates", tab: "Flats & Dues", anchor: "maintenance-rates", needs: "dues.read.all" },
    { label: "Export CSV", tab: "Flats & Dues", anchor: "export-csv", needs: "dues.read.all" },
  ] },
  { heading: "Settings", items: [
    { label: "Change password", action: "changePassword" },
    { label: "Help & contact", href: "/contact.html" },
    { label: "Privacy", href: "/privacy.html" },
    { label: "Sitemap", href: "/sitemap.html" },
  ] },
];

import { useState } from "react";
import { COMPLAINTS_ENABLED, NOTICES_ENABLED } from "./features.js";

export default function SideNav({ tabs, tab, target, go, can, badges = {}, actions = {}, open = false, onClose = () => {} }) {
  // Each heading opens and closes like a tree branch. Groups start open; a group can be closed.
  const [closed, setClosed] = useState({});
  const toggle = (h) => setClosed(c => ({ ...c, [h]: !c[h] }));
  const visible = (item) => {
    if (item.tab && !tabs.includes(item.tab)) return false;
    if (item.tab === "Complaints" && !COMPLAINTS_ENABLED) return false;
    if (item.tab === "Notices" && !NOTICES_ENABLED) return false;
    if (item.needsAny) return item.needsAny.some(p => can(p));
    return !item.needs || can(item.needs);
  };
  // Highlight: a section item is active only while its tab is open and it was the last one picked.
  const isActive = (item) => {
    if (!item.tab || item.tab !== tab) return false;
    const picked = target.tab === tab;
    return item.anchor ? picked && target.anchor === item.anchor : !(picked && target.anchor);
  };
  const body = (item) => (
    <>
      <span>{item.label}</span>
      {item.badge && badges[item.badge] > 0 && <span className="side-badge">{badges[item.badge]}</span>}
    </>
  );
  return (
    <>
    {open && <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />}
    <aside className={`side${open ? " open" : ""}`} aria-label="Sections">
      {GROUPS.map(g => {
        const items = g.items.filter(visible);
        if (items.length === 0) return null;
        return (
          <div className="side-group" key={g.heading}>
            <button type="button" className="side-heading" aria-expanded={!closed[g.heading]} onClick={() => toggle(g.heading)}>
              <span>{g.heading}</span>
              <span className={`side-chev${closed[g.heading] ? " shut" : ""}`} aria-hidden="true">▾</span>
            </button>
            {!closed[g.heading] && <div className="side-items">
            {items.map(item => {
              const key = `${g.heading}-${item.label}`;
              if (item.href) return <a key={key} className="side-item" href={item.href}>{body(item)}</a>;
              if (item.action) return <button key={key} type="button" className="side-item" onClick={() => { actions[item.action]?.(); onClose(); }}>{body(item)}</button>;
              const active = isActive(item);
              return (
                <button key={key} type="button" title={item.hint || item.label}
                  className={`side-item${active ? " active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  onClick={() => { go(item.tab, item.anchor || null); onClose(); }}>
                  {body(item)}
                </button>
              );
            })}
            </div>}
          </div>
        );
      })}
    </aside>
    </>
  );
}
