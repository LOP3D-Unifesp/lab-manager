import { NavLink } from "react-router-dom";

// Abas que são páginas: o mesmo visual de `Tabs`, mas cada uma tem o próprio endereço.
export function NavTabs({ label, tabs }: { label: string; tabs: Array<{ to: string; label: string }> }) {
  return (
    <nav aria-label={label} className="mb-5 flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          end
          to={tab.to}
          className={({ isActive }) =>
            [
              "whitespace-nowrap border-b-2 px-2 py-2.5 text-sm font-semibold transition sm:px-3 sm:text-base",
              isActive ? "border-primary text-primary" : "border-transparent text-muted hover:text-text",
            ].join(" ")
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
