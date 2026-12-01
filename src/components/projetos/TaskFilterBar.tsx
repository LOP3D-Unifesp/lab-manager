import { t } from "../../i18n";
import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { taskPriorityOptions, taskSortOptions, type Project, type TaskFilters, type TaskSort } from "../../lib/projects";

const selectClassName =
  "min-h-11 min-w-0 rounded-lg border border-border bg-surface px-4 text-base outline-none transition focus:border-primary";

type TaskFilterBarProps = {
  filters: TaskFilters;
  onChange: (filters: TaskFilters) => void;
  /** Projetos para o seletor; sem a lista, o filtro de projeto não aparece. */
  projects?: Project[];
  /** Responsáveis para o seletor; sem a lista, o filtro de responsável não aparece. */
  assignees?: Array<{ profile_id: string; full_name: string }>;
  /** Quem criou as tarefas e quem atribuiu responsáveis; sem a lista, o filtro não aparece. */
  creators?: Array<{ profile_id: string; full_name: string }>;
  assigners?: Array<{ profile_id: string; full_name: string }>;
  profileId: string;
  sort: TaskSort;
  onSortChange: (sort: TaskSort) => void;
};

function Toggle({ checked, danger = false, label, onChange }: { checked: boolean; danger?: boolean; label: string; onChange: (checked: boolean) => void }) {
  return (
    <label
      className={[
        "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-base font-semibold transition",
        checked ? (danger ? "border-danger bg-danger-soft text-danger-dark" : "border-primary bg-primary-soft text-primary-dark") : "border-border bg-surface text-text",
      ].join(" ")}
    >
      <input checked={checked} className="h-4 w-4 accent-primary" type="checkbox" onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

// Filtros dos quadros de tarefas: o quadro geral usa todos; a Início, só os que fazem sentido para as tarefas da pessoa.
export function TaskFilterBar({ assigners, assignees, creators, filters, onChange, onSortChange, profileId, projects, sort }: TaskFilterBarProps) {
  const set = (patch: Partial<TaskFilters>) => onChange({ ...filters, ...patch });
  // No celular só o responsável fica à vista; os demais abrem no botão, para o quadro aparecer sem rolar tanto.
  const [aberto, setAberto] = useState(false);
  const recolhidos = [filters.projectId !== "all", filters.createdBy !== "all", filters.assignedBy !== "all", filters.priority !== "all", sort !== "manual", filters.overdueOnly, filters.showArchived].filter(Boolean).length;

  return (
    <div className="flex flex-wrap items-stretch gap-3">
      {assignees ? (
        <select aria-label={t("tasks.filterAssignee")} className={`${selectClassName} flex-1 sm:min-w-56`} value={filters.assignee} onChange={(event) => set({ assignee: event.target.value })}>
          <option value="all">{t("tasks.allAssignees")}</option>
          <option value="me">{t("tasks.onlyMine")}</option>
          {assignees
            .filter((pessoa) => pessoa.profile_id !== profileId)
            .map((pessoa) => (
              <option key={pessoa.profile_id} value={pessoa.profile_id}>
                {pessoa.full_name}
              </option>
            ))}
        </select>
      ) : null}
      <button
        type="button"
        aria-expanded={aberto}
        className={[
          "flex min-h-11 items-center justify-center gap-2 rounded-lg border px-4 text-base font-semibold transition sm:hidden",
          assignees ? "" : "flex-1",
          recolhidos > 0 ? "border-primary bg-primary-soft text-primary-dark" : "border-border bg-surface text-text",
        ].join(" ")}
        onClick={() => setAberto((valor) => !valor)}
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
        {recolhidos > 0 ? t("tasks.filtersCount", { count: recolhidos }) : t("tasks.filters")}
      </button>
      <div className={aberto ? "contents" : "hidden sm:contents"}>
        {projects ? (
          <select aria-label={t("tasks.filterProject")} className={`${selectClassName} min-w-56 flex-1`} value={filters.projectId} onChange={(event) => set({ projectId: event.target.value })}>
            <option value="all">{t("tasks.allProjects")}</option>
            {projects.map((projeto) => (
              <option key={projeto.id} value={projeto.id}>
                {projeto.name}
              </option>
            ))}
          </select>
        ) : null}
        {creators ? (
          <select aria-label={t("tasks.filterCreator")} className={`${selectClassName} min-w-56 flex-1`} value={filters.createdBy} onChange={(event) => set({ createdBy: event.target.value })}>
            <option value="all">{t("tasks.allCreators")}</option>
            <option value="me">{t("tasks.onlyMine")}</option>
            {creators
              .filter((pessoa) => pessoa.profile_id !== profileId)
              .map((pessoa) => (
                <option key={pessoa.profile_id} value={pessoa.profile_id}>
                  {pessoa.full_name}
                </option>
              ))}
          </select>
        ) : null}
        {assigners ? (
          <select aria-label={t("tasks.filterAssigner")} className={`${selectClassName} min-w-56 flex-1`} value={filters.assignedBy} onChange={(event) => set({ assignedBy: event.target.value })}>
            <option value="all">{t("tasks.allAssigners")}</option>
            <option value="me">{t("tasks.onlyMine")}</option>
            {assigners
              .filter((pessoa) => pessoa.profile_id !== profileId)
              .map((pessoa) => (
                <option key={pessoa.profile_id} value={pessoa.profile_id}>
                  {pessoa.full_name}
                </option>
              ))}
          </select>
        ) : null}
        <select
          aria-label={t("tasks.filterPriority")}
          className={`${selectClassName} min-w-56 flex-1`}
          value={filters.priority}
          onChange={(event) => set({ priority: event.target.value as TaskFilters["priority"] })}
        >
          <option value="all">{t("tasks.allPriorities")}</option>
          {taskPriorityOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          aria-label={t("tasks.sortLabel")}
          className={`${selectClassName} min-w-56 flex-1`}
          value={sort}
          onChange={(event) => onSortChange(event.target.value as TaskSort)}
        >
          {taskSortOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Toggle checked={filters.overdueOnly} danger label={t("tasks.onlyLate")} onChange={(overdueOnly) => set({ overdueOnly })} />
        <Toggle checked={filters.showArchived} label={t("tasks.showArchived")} onChange={(showArchived) => set({ showArchived })} />
        {sort === "manual" ? null : <p className="w-full text-sm text-muted">{t("tasks.sortHint")}</p>}
      </div>
    </div>
  );
}
