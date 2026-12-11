// Grouped, collapsible admin sidebar. The group holding the current page opens automatically;
// other groups remember whether the admin opened or closed them (per browser).
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { ChevronDown, LogOut, Menu, X } from "lucide-react";
import { navGroups, groupOf } from "./navGroups";

const KEY = "ssc-admin:nav-open";
const readOpen = (): Record<string, boolean> => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
};

export default function Sidebar({ onSignOut }: { onSignOut: () => void }) {
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const saved = readOpen();
    const current = groupOf(window.location.pathname)?.id;
    return current ? { ...saved, [current]: true } : saved;
  });

  // Navigating somewhere opens that page's group and closes the mobile menu.
  useEffect(() => {
    const current = groupOf(pathname)?.id;
    if (current) setOpenGroups((g) => (g[current] ? g : { ...g, [current]: true }));
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(openGroups)); } catch { /* storage unavailable */ }
  }, [openGroups]);

  const toggle = (id: string) => setOpenGroups((g) => ({ ...g, [id]: !g[id] }));
  const activeGroup = groupOf(pathname)?.id;

  return (
    <aside className={mobileOpen ? "open" : ""}>
      <div className="brand">
        <span className="plate"><img src="/logo.png" alt="" /></span><b>Skill Training Center</b>
        <button className="burger" aria-label={mobileOpen ? "Close menu" : "Open menu"} aria-expanded={mobileOpen} aria-controls="admin-nav" onClick={() => setMobileOpen(!mobileOpen)}>
          {mobileOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        </button>
      </div>

      <nav id="admin-nav" aria-label="Main" className="side-nav">
        {navGroups.map((g) => {
          // A one-page "Overview" group is shown as a plain top-level link.
          if (g.id === "overview") {
            return g.items.map((i) => (
              <NavLink key={i.to} to={`/${i.to}`} className="nav-link top">
                <i.icon size={17} aria-hidden="true" /><span>{i.label}</span>
              </NavLink>
            ));
          }
          const open = !!openGroups[g.id];
          return (
            <div key={g.id} className={`nav-group${activeGroup === g.id ? " has-active" : ""}`}>
              <button type="button" className="nav-group-btn" aria-expanded={open} aria-controls={`nav-${g.id}`} onClick={() => toggle(g.id)}>
                <g.icon size={17} aria-hidden="true" />
                <span>{g.label}</span>
                <ChevronDown size={15} className="chev" aria-hidden="true" />
              </button>
              <div id={`nav-${g.id}`} className="nav-items" hidden={!open}>
                {g.items.map((i) => (
                  <NavLink key={i.to} to={`/${i.to}`} className="nav-link">
                    <i.icon size={15} aria-hidden="true" /><span>{i.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="who">
        <button onClick={onSignOut}><LogOut size={15} aria-hidden="true" /> Sign out</button>
      </div>
    </aside>
  );
}
