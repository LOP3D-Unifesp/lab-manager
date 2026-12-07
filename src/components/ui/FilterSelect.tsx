import type { SelectHTMLAttributes } from "react";

// Filtro ou ordenação compacta, ao lado do título ou acima de uma lista.
export function FilterSelect({ children, label, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-muted">
      {label}
      <select
        className="min-h-9 min-w-0 flex-1 rounded-md border-0 bg-surface text-sm font-semibold text-text outline-none focus-visible:outline-2 focus-visible:outline-primary"
        {...props}
      >
        {children}
      </select>
    </label>
  );
}
