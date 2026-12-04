import { Lightbulb } from "lucide-react";

import { useT } from "../../i18n";
import { getProjectKindLabel } from "../../lib/projects";
import type { CatalogSuggestion } from "../../lib/catalogSuggestions";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { StatusBadge } from "../ui/StatusBadge";

type PendingSuggestionsProps = {
  title: string;
  items: CatalogSuggestion[];
  busyId: string | null;
  onReview: (item: CatalogSuggestion) => void;
  onDismiss: (item: CatalogSuggestion) => void;
};

// Faixa da coordenação: o que as pessoas sugeriram e ainda espera decisão (criar com ajustes ou descartar).
export function PendingSuggestions({ busyId, items, onDismiss, onReview, title }: PendingSuggestionsProps) {
  const t = useT();
  if (items.length === 0) return null;

  return (
    <Card className="mb-5 border-warning bg-warning-soft">
      <div className="mb-3 flex items-center gap-2">
        <Lightbulb className="h-5 w-5 text-warning-dark" aria-hidden="true" />
        <h2 className="text-lg font-bold text-text">{title}</h2>
      </div>
      <ul className="grid gap-2">
        {items.map((item) => (
          <li key={item.id} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 break-words text-base font-bold text-text">
                {item.name}
                {item.project_kind ? <StatusBadge label={getProjectKindLabel(item.project_kind)} variant="neutral" /> : null}
              </p>
              {item.description ? <p className="line-clamp-2 text-sm text-muted">{item.description}</p> : null}
              <p className="text-sm text-muted">{t("suggest.by", { name: item.author_name ?? "—" })}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button className="min-h-11" disabled={busyId === item.id} onClick={() => onReview(item)}>
                {t("suggest.review")}
              </Button>
              <Button className="min-h-11" variant="secondary" disabled={busyId === item.id} onClick={() => onDismiss(item)}>
                {t("suggest.dismiss")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
