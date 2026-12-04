import { Link } from "react-router-dom";

import { useT } from "../../i18n";
import type { MyCatalogSuggestion } from "../../lib/catalogSuggestions";
import { Card } from "../ui/Card";
import { StatusBadge } from "../ui/StatusBadge";

// "Minhas sugestões": o que a pessoa já enviou e em que pé está (aguardando, criada ou descartada).
export function MySuggestions({ items, title }: { items: MyCatalogSuggestion[]; title: string }) {
  const t = useT();
  if (items.length === 0) return null;

  return (
    <Card className="mb-5">
      <h2 className="mb-3 text-lg font-bold text-text">{title}</h2>
      <ul className="grid gap-2">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-3">
            <span className="min-w-0 break-words text-base font-semibold text-text">{item.name}</span>
            <span className="flex items-center gap-2">
              {item.status === "approved" && item.project_id ? (
                <Link className="text-sm font-semibold text-primary hover:text-primary-dark" to={`/projetos/${item.project_id}`}>
                  {t("suggest.openProject")}
                </Link>
              ) : null}
              <StatusBadge
                label={t(`suggest.status.${item.status}` as Parameters<typeof t>[0])}
                variant={item.status === "approved" ? "success" : item.status === "pending" ? "warning" : "neutral"}
              />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
