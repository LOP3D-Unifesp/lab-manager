import { t } from "../i18n";
import type { ProjectKind } from "./projects";

export type CatalogSuggestionKind = "project" | "skill";

/** Sugestão pendente de projeto ou de habilidade, vista pela coordenação. */
export type CatalogSuggestion = {
  id: string;
  kind: CatalogSuggestionKind;
  name: string;
  description: string | null;
  project_kind: ProjectKind | null;
  starts_on: string | null;
  ends_on: string | null;
  created_by: string | null;
  author_name: string | null;
  created_at: string;
};

/** Sugestão enviada pela própria pessoa, em qualquer situação. */
export type MyCatalogSuggestion = {
  id: string;
  kind: CatalogSuggestionKind;
  name: string;
  status: "pending" | "approved" | "dismissed";
  project_id: string | null;
  created_at: string;
};

export function getCatalogSuggestionErrorMessage(error: unknown) {
  const text = error instanceof Error ? error.message : typeof error === "object" && error ? JSON.stringify(error) : String(error ?? "");
  if (text.includes("project_exists")) return t("suggest.errProjectExists");
  if (text.includes("skill_exists")) return t("suggest.errSkillExists");
  if (text.includes("invalid_suggestion")) return t("suggest.errInvalid");
  if (text.includes("suggestion_not_pending")) return t("suggest.errNotPending");
  return t("suggest.errFallback");
}
