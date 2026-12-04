import { LayoutGrid, List } from "lucide-react";
import { useState } from "react";

import { useT } from "../../i18n";

export type ViewMode = "cards" | "lista";

// Escolha entre cards e lista, lembrada neste navegador (uma chave por tela).
export function useViewMode(storageKey: string): [ViewMode, (mode: ViewMode) => void] {
  const [mode, setMode] = useState<ViewMode>(() => {
    try {
      return window.localStorage.getItem(storageKey) === "lista" ? "lista" : "cards";
    } catch {
      return "cards";
    }
  });

  function change(next: ViewMode) {
    setMode(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      // Sem armazenamento local, a escolha só vale nesta visita.
    }
  }

  return [mode, change];
}

export function ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
  const t = useT();
  const options: Array<{ id: ViewMode; label: string; icon: typeof List }> = [
    { id: "cards", label: t("projects.viewCards"), icon: LayoutGrid },
    { id: "lista", label: t("projects.viewList"), icon: List },
  ];
  return (
    <div role="group" aria-label={t("projects.viewMode")} className="inline-flex rounded-lg border border-border bg-surface p-1">
      {options.map(({ icon: Icon, id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={mode === id}
          title={label}
          className={[
            "inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-semibold transition",
            mode === id ? "bg-primary-dark text-white dark:bg-primary" : "text-muted hover:text-text",
          ].join(" ")}
          onClick={() => onChange(id)}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}
