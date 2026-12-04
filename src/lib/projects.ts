import type { RunningTimer } from "./taskTimer";
import { getLocale, t } from "../i18n";
import type { StatusVariant } from "../components/ui/StatusBadge";

export type ProjectStatus = "planning" | "active" | "paused" | "completed" | "archived";

export type ProjectKind = "research" | "teaching" | "extension";

export const projectKindOptions: Array<{ value: ProjectKind; label: string }> = [
  { value: "research", get label() { return t("projects.kind.research"); } },
  { value: "teaching", get label() { return t("projects.kind.teaching"); } },
  { value: "extension", get label() { return t("projects.kind.extension"); } },
];

export function getProjectKindLabel(kind: ProjectKind) {
  return projectKindOptions.find((option) => option.value === kind)?.label ?? kind;
}

/** "current" = projetos em andamento (esconde concluídos e arquivados); é o padrão das listas. */
export type ProjectStatusFilter = ProjectStatus | "all" | "current";
export type ProjectKindFilter = ProjectKind | "all";

export const projectStatusOptions: Array<{ value: ProjectStatus; label: string }> = [
  { value: "planning", get label() { return t("opt.projectStatusOptions.planning"); } },
  { value: "active", get label() { return t("opt.projectStatusOptions.active"); } },
  { value: "paused", get label() { return t("opt.projectStatusOptions.paused"); } },
  { value: "completed", get label() { return t("opt.projectStatusOptions.completed"); } },
  { value: "archived", get label() { return t("opt.projectStatusOptions.archived"); } },
];

export function getProjectStatusLabel(status: ProjectStatus) {
  return projectStatusOptions.find((option) => option.value === status)?.label ?? status;
}

export function getProjectStatusVariant(status: ProjectStatus): StatusVariant {
  if (status === "active") return "success";
  if (status === "planning") return "info";
  if (status === "paused") return "warning";
  return "neutral";
}

// Projetos concluídos ou arquivados não recebem novas impressões.
export function isProjectOpen(status: ProjectStatus) {
  return status === "planning" || status === "active" || status === "paused";
}

export type ProjectSummary = {
  total: number;
  /** Só as situações que têm algum projeto, na ordem de `projectStatusOptions`. */
  byStatus: Array<{ status: ProjectStatus; count: number }>;
  funded: number;
  fundingTotal: number;
  /** Pessoas diferentes que participam de algum projeto em aberto. */
  people: number;
};

export function summarizeProjects(projects: Array<Pick<Project, "status" | "funding" | "members">>): ProjectSummary {
  const people = new Set<string>();
  for (const project of projects) {
    if (isProjectOpen(project.status)) for (const member of project.members) people.add(member.profile_id);
  }
  return {
    total: projects.length,
    byStatus: projectStatusOptions
      .map(({ value }) => ({ status: value, count: projects.filter((project) => project.status === value).length }))
      .filter((item) => item.count > 0),
    funded: projects.filter((project) => project.funding.length > 0).length,
    fundingTotal: projects.reduce((total, project) => total + getProjectFundingTotal(project), 0),
    people: people.size,
  };
}

export type FundingCategory = "capital" | "custeio" | "bolsas" | "passagens" | "diarias" | "reserva_tecnica" | "outros";

export const fundingCategoryOptions: Array<{ value: FundingCategory; label: string; hint: string }> = [
  { value: "capital", get label() { return t("opt.fundingCategoryOptions.capital"); }, get hint() { return t("opt.fundingCategoryOptions.capital.hint"); } },
  { value: "custeio", get label() { return t("opt.fundingCategoryOptions.custeio"); }, get hint() { return t("opt.fundingCategoryOptions.custeio.hint"); } },
  { value: "bolsas", get label() { return t("opt.fundingCategoryOptions.bolsas"); }, get hint() { return t("opt.fundingCategoryOptions.bolsas.hint"); } },
  { value: "passagens", get label() { return t("opt.fundingCategoryOptions.passagens"); }, get hint() { return t("opt.fundingCategoryOptions.passagens.hint"); } },
  { value: "diarias", get label() { return t("opt.fundingCategoryOptions.diarias"); }, get hint() { return t("opt.fundingCategoryOptions.diarias.hint"); } },
  { value: "reserva_tecnica", get label() { return t("opt.fundingCategoryOptions.reserva_tecnica"); }, get hint() { return t("opt.fundingCategoryOptions.reserva_tecnica.hint"); } },
  { value: "outros", get label() { return t("opt.fundingCategoryOptions.outros"); }, get hint() { return t("opt.fundingCategoryOptions.outros.hint"); } },
];

export function getFundingCategoryLabel(category: FundingCategory) {
  return fundingCategoryOptions.find((option) => option.value === category)?.label ?? category;
}

export type FundingAgencyRecord = {
  id: string;
  acronym: string;
  name: string | null;
  is_active: boolean;
};

export type ProjectFundingItem = {
  category: FundingCategory;
  description: string | null;
  amount: number;
};

export type ProjectFunding = {
  agency_id: string;
  agency_acronym: string;
  process_number: string | null;
  grant_name: string | null;
  starts_on: string | null;
  ends_on: string | null;
  items: ProjectFundingItem[];
};

export type ProjectMember = {
  profile_id: string;
  full_name: string;
  avatar_url: string | null;
};

/** Responsável por uma tarefa; `assigned_by` vazio = atribuído antes de o sistema registrar quem atribuiu. */
export type TaskAssignee = ProjectMember & {
  assigned_by?: string | null;
  assigned_by_name?: string | null;
};

export type Project = {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  kind: ProjectKind | null;
  starts_on: string | null;
  ends_on: string | null;
  created_at: string;
  updated_at: string;
  members: ProjectMember[];
  funding: ProjectFunding[];
};

export function getFundingTotal(funding: Pick<ProjectFunding, "items">) {
  return funding.items.reduce((total, item) => total + item.amount, 0);
}

export function getProjectFundingTotal(project: Pick<Project, "funding">) {
  return project.funding.reduce((total, funding) => total + getFundingTotal(funding), 0);
}

export function formatCurrencyBRL(value: number) {
  return new Intl.NumberFormat(getLocale(), { style: "currency", currency: "BRL" }).format(value);
}

// Aceita "1234.56" (campo numérico) e "1.234,56" (digitado à mão). Retorna null se inválido.
export function parseAmountInput(value: string) {
  const text = value.trim();
  if (!text) return null;
  const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function formatProjectDate(value: string | null) {
  if (!value) return null;
  const [year, month, day] = value.split("-");
  if (!(year && month && day)) return value;
  return new Intl.DateTimeFormat(getLocale(), { timeZone: "UTC" }).format(new Date(`${year}-${month}-${day}T00:00:00Z`));
}

export function formatProjectPeriod(startsOn: string | null, endsOn: string | null) {
  const start = formatProjectDate(startsOn);
  const end = formatProjectDate(endsOn);
  if (start && end) return `${start} a ${end}`;
  if (start) return `desde ${start}`;
  if (end) return `até ${end}`;
  return null;
}

export type ProjectFundingFilter = "all" | "funded" | "unfunded";

export function matchesStatusFilter(status: ProjectStatus, filter: ProjectStatusFilter) {
  if (filter === "all") return true;
  if (filter === "current") return isProjectOpen(status);
  return status === filter;
}

export function filterProjects(
  projects: Project[],
  filters: { status: ProjectStatusFilter; funding: ProjectFundingFilter; search: string; kind?: ProjectKindFilter },
) {
  const search = filters.search.trim().toLowerCase();
  return projects.filter((project) => {
    if (!matchesStatusFilter(project.status, filters.status)) return false;
    if (filters.kind && filters.kind !== "all" && project.kind !== filters.kind) return false;
    if (filters.funding === "funded" && project.funding.length === 0) return false;
    if (filters.funding === "unfunded" && project.funding.length > 0) return false;
    return !search || project.name.toLowerCase().includes(search);
  });
}

export function sortProjects(projects: Project[]) {
  const order: Record<ProjectStatus, number> = {
    active: 0,
    planning: 1,
    paused: 2,
    completed: 3,
    archived: 4,
  };
  return [...projects].sort(
    (a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name, getLocale()),
  );
}

// Resumo de um projeto para qualquer pessoa ativa (sem financiamento, tarefas nem compras).
export type ProjectDirectoryEntry = {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  kind: ProjectKind | null;
  starts_on: string | null;
  ends_on: string | null;
  members: ProjectMember[];
  is_member: boolean;
  my_request_id: string | null;
  my_request_status: "pending" | null;
  /** Pedidos de entrada pendentes (0 para quem não pode decidir). */
  pending_count: number;
};

export type ProjectJoinRequest = {
  id: string;
  project_id: string;
  profile_id: string;
  message: string | null;
  created_at: string;
  requester_name: string;
  requester_avatar_url: string | null;
};

const JOIN_ERROR_CODES = [
  "request_already_pending",
  "already_member",
  "request_not_found",
  "not_allowed",
  "own_request",
  "active_profile_required",
] as const;

export function getProjectErrorMessage(error: unknown) {
  const text = error instanceof Error ? error.message : String(error ?? "");
  const joinCode = JOIN_ERROR_CODES.find((code) => text.includes(code));
  if (joinCode) return t(`projectError.${joinCode}` as Parameters<typeof t>[0]);
  if (text.includes("projects_name_key")) return t("projectError.projects_name_key");
  if (text.includes("funding_agencies_acronym_key")) return t("projectError.funding_agencies_acronym_key");
  if (text.includes("coordinator_required")) return t("projectError.coordinator_required");
  if (text.includes("project_not_found")) return t("projectError.project_not_found");
  if (text.includes("invalid_project_members")) return t("projectError.invalid_project_members");
  if (text.includes("invalid_funding")) return t("projectError.invalid_funding");
  if (text.includes("projects_dates_check") || text.includes("project_funding_dates_check")) {
    return t("projectError.dates");
  }
  return text || t("projectError.fallback");
}

// ---------------------------------------------------------------------------
// Tarefas (kanban)
// ---------------------------------------------------------------------------

export type TaskStatus = "todo" | "in_progress" | "review" | "done";

export const taskStatusOptions: Array<{ value: TaskStatus; label: string }> = [
  { value: "todo", get label() { return t("opt.taskStatusOptions.todo"); } },
  { value: "in_progress", get label() { return t("opt.taskStatusOptions.in_progress"); } },
  { value: "review", get label() { return t("opt.taskStatusOptions.review"); } },
  { value: "done", get label() { return t("opt.taskStatusOptions.done"); } },
];

export function getTaskStatusLabel(status: TaskStatus) {
  return taskStatusOptions.find((option) => option.value === status)?.label ?? status;
}

export type TaskPriority = "low" | "normal" | "high" | "urgent";

// Quatro níveis, do mais ao menos importante. Baixa, Normal e Urgente têm os rótulos dos pedidos de compra.
export const taskPriorityOptions: Array<{ value: TaskPriority; label: string }> = [
  { value: "urgent", get label() { return t("opt.purchaseUrgencyOptions.urgent"); } },
  { value: "high", get label() { return t("opt.taskPriorityOptions.high"); } },
  { value: "normal", get label() { return t("opt.purchaseUrgencyOptions.normal"); } },
  { value: "low", get label() { return t("opt.purchaseUrgencyOptions.low"); } },
];

export function getTaskPriorityLabel(priority: TaskPriority) {
  return taskPriorityOptions.find((option) => option.value === priority)?.label ?? priority;
}

export function getTaskPriorityVariant(priority: TaskPriority): StatusVariant {
  if (priority === "urgent") return "danger";
  if (priority === "high") return "warning";
  if (priority === "low") return "neutral";
  return "info";
}

export type ProjectTask = {
  id: string;
  project_id: string;
  project_name: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  due_on: string | null;
  created_by: string;
  created_by_name: string | null;
  assignees: TaskAssignee[];
  /** Quando foi arquivada (null = ativa). Arquivar guarda a tarefa fora do quadro sem apagá-la. */
  archived_at: string | null;
  /** Subtarefas da checklist, na ordem em que a pessoa as organizou. */
  checklist: ChecklistItem[];
  comment_count: number;
  attachment_count: number;
  created_at: string;
  /** Quando entrou em Finalizado (null enquanto não concluída; reabrir limpa). */
  completed_at: string | null;
  /** Cronômetro: segundos já fechados (de todos) de trabalho e de revisão, e quem está com o timer ligado agora. */
  work_seconds: number;
  review_seconds: number;
  running: RunningTimer[];
};

export type ChecklistItem = { id: string; title: string; done: boolean; position: number };

export function getChecklistProgress(items: Array<Pick<ChecklistItem, "done">>) {
  const done = items.filter((item) => item.done).length;
  return { done, total: items.length, percent: items.length === 0 ? 0 : Math.round((done / items.length) * 100) };
}

// Ordem dos cartões nas colunas, sempre de quem está vendo. "manual" é a que a pessoa arrumou.
export type TaskSort = "manual" | "due" | "urgency";

export const taskSortOptions: Array<{ value: TaskSort; label: string }> = [
  { value: "manual", get label() { return t("tasks.sort.manual"); } },
  { value: "due", get label() { return t("tasks.sort.due"); } },
  { value: "urgency", get label() { return t("tasks.sort.urgency"); } },
];

export function isTaskSort(value: unknown): value is TaskSort {
  return taskSortOptions.some((option) => option.value === value);
}

const TASK_PRIORITY_RANK: Record<TaskPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

type TaskComparator = (a: ProjectTask, b: ProjectTask) => number;

// A ordem manual que cada pessoa montou: por coluna, os ids na ordem dela.
export type PersonalOrder = Partial<Record<TaskStatus, string[]>>;

// Primeiro o que a pessoa arrumou; o que ela nunca moveu vem depois, na ordem de chegada na coluna.
function manualComparator(personal: PersonalOrder): TaskComparator {
  const ranks = new Map<string, number>();
  for (const [status, ids] of Object.entries(personal)) ids.forEach((id, index) => ranks.set(`${status}:${id}`, index));
  const rank = (task: ProjectTask) => ranks.get(`${task.status}:${task.id}`) ?? Number.MAX_SAFE_INTEGER;
  return (a, b) => rank(a) - rank(b) || a.position - b.position || a.title.localeCompare(b.title, getLocale());
}

// Sem prazo vai para o fim.
function compareDue(a: ProjectTask, b: ProjectTask) {
  if (a.due_on === b.due_on) return 0;
  if (a.due_on === null) return 1;
  if (b.due_on === null) return -1;
  return a.due_on < b.due_on ? -1 : 1;
}

const compareUrgency = (a: ProjectTask, b: ProjectTask) => TASK_PRIORITY_RANK[a.priority] - TASK_PRIORITY_RANK[b.priority];

// Por prazo, o mais próximo primeiro e a urgência desempata; por urgência, o contrário. A ordem manual é o último critério.
function getTaskComparator(sort: TaskSort, personal: PersonalOrder): TaskComparator {
  const manual = manualComparator(personal);
  if (sort === "due") return (a, b) => compareDue(a, b) || compareUrgency(a, b) || manual(a, b);
  if (sort === "urgency") return (a, b) => compareUrgency(a, b) || compareDue(a, b) || manual(a, b);
  return manual;
}

export function groupTasksByStatus(tasks: ProjectTask[], sort: TaskSort = "manual", personal: PersonalOrder = {}) {
  const groups: Record<TaskStatus, ProjectTask[]> = { todo: [], in_progress: [], review: [], done: [] };
  for (const task of tasks) groups[task.status].push(task);
  const compare = getTaskComparator(sort, personal);
  for (const status of Object.keys(groups) as TaskStatus[]) groups[status].sort(compare);
  return groups;
}

// Uma tarefa que muda de coluna vai para o fim dela na ordem comum, como faz o banco.
export function moveTaskToStatus(tasks: ProjectTask[], taskId: string, status: TaskStatus) {
  const moved = tasks.find((item) => item.id === taskId);
  if (!moved || moved.status === status) return tasks;
  const position = Math.max(0, ...tasks.filter((item) => item.status === status).map((item) => item.position)) + 1;
  return tasks.map((item) => (item.id === taskId ? { ...item, status, position } : item));
}

// Aplica a sequência de `ordered` sobre a ordem salva sem tirar do lugar o que não está nela (tarefas de outro projeto,
// no quadro de um projeto só, ou escondidas por um filtro).
export function mergeColumnOrder(saved: string[], ordered: string[]) {
  const moving = new Set(ordered);
  const had = new Set(saved);
  let next = 0;
  return [...saved, ...ordered.filter((id) => !had.has(id))].map((id) => (moving.has(id) ? ordered[next++] : id));
}

// A coluna depois de a pessoa soltar a tarefa antes de `beforeId` (null = fim).
export function getMovedColumnOrder(tasks: ProjectTask[], personal: PersonalOrder, taskId: string, status: TaskStatus, beforeId: string | null) {
  const column = groupTasksByStatus(tasks, "manual", personal)[status].map((item) => item.id).filter((id) => id !== taskId);
  const index = beforeId === null ? -1 : column.indexOf(beforeId);
  const ordered = index === -1 ? [...column, taskId] : [...column.slice(0, index), taskId, ...column.slice(index)];
  return mergeColumnOrder(personal[status] ?? [], ordered);
}

// Ao sair de uma ordem automática para a manual, o que está na tela vira a ordem da pessoa.
export function getScreenColumnOrders(tasks: ProjectTask[], visible: ProjectTask[], personal: PersonalOrder, sort: TaskSort) {
  const all = groupTasksByStatus(tasks, "manual", personal);
  const screen = groupTasksByStatus(visible, sort, personal);
  const orders: PersonalOrder = {};
  for (const status of Object.keys(screen) as TaskStatus[]) {
    if (screen[status].length < 2) continue;
    const base = mergeColumnOrder(personal[status] ?? [], all[status].map((item) => item.id));
    orders[status] = mergeColumnOrder(base, screen[status].map((item) => item.id));
  }
  return orders;
}

// `today` no formato AAAA-MM-DD; tarefa concluída nunca está atrasada.
export function isTaskOverdue(task: Pick<ProjectTask, "due_on" | "status">, today: string) {
  return task.status !== "done" && task.due_on !== null && task.due_on < today;
}

// Data de hoje no relógio de quem usa, no formato de `due_on` (AAAA-MM-DD).
export function toLocalDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// Pendências de tarefas da campainha: as urgentes, as atrasadas e as que vencem hoje, só de projetos em aberto.
// Recebe tarefas ainda não concluídas; cada uma conta uma vez, mesmo sendo urgente e atrasada.
export function countPendingTasks(tasks: Array<{ due_on: string | null; priority: TaskPriority; project_status: ProjectStatus }>, today: string) {
  const pending = tasks.filter(
    (task) => isProjectOpen(task.project_status) && (task.priority === "urgent" || (task.due_on !== null && task.due_on <= today)),
  );
  return {
    total: pending.length,
    urgent: pending.filter((task) => task.priority === "urgent").length,
    overdue: pending.filter((task) => task.due_on !== null && task.due_on < today).length,
  };
}

export function getTaskErrorMessage(error: unknown) {
  const text = error instanceof Error ? error.message : String(error ?? "");
  if (text.includes("assignee_must_be_project_member")) return t("taskError.assignee_must_be_project_member");
  if (text.includes("project_access_required")) return t("taskError.project_access_required");
  if (text.includes("task_not_found")) return t("taskError.task_not_found");
  if (text.includes("task_link_invalid")) return t("taskError.task_link_invalid");
  if (text.includes("task_creator_locked")) return t("taskError.task_creator_locked");
  if (text.includes("timer_not_available")) return t("taskError.timer_not_available");
  if (text.includes("project_tasks_title_check")) return t("taskError.title_check");
  if (text.includes("row-level security")) return t("taskError.rls");
  return getProjectErrorMessage(error);
}

// ---------------------------------------------------------------------------
// Quadro geral de tarefas
// ---------------------------------------------------------------------------

// Cor estável por projeto (derivada do id) para o ponto ao lado do nome, em tarefas e reservas.
export function getProjectColor(projectId: string | null) {
  if (!projectId) return "rgb(var(--c-muted))";
  let hash = 0;
  for (let i = 0; i < projectId.length; i += 1) hash = (hash * 31 + projectId.charCodeAt(i)) >>> 0;
  const hue = hash % 360;
  return `hsl(${hue} 55% 50%)`;
}

export type TaskFilters = {
  projectId: string; // "all" ou id do projeto
  assignee: string; // "all", "me" ou id da pessoa
  createdBy: string; // "all", "me" ou id da pessoa que criou a tarefa
  assignedBy: string; // "all", "me" ou id da pessoa que atribuiu algum responsável
  priority: "all" | TaskPriority;
  overdueOnly: boolean;
  /** Inclui as tarefas arquivadas (por padrão ficam escondidas). */
  showArchived: boolean;
};

export const emptyTaskFilters: TaskFilters = { projectId: "all", assignee: "all", createdBy: "all", assignedBy: "all", priority: "all", overdueOnly: false, showArchived: false };

// Há algum filtro ligado (o "mostrar arquivadas" também conta, porque muda o que aparece).
export function hasActiveTaskFilters(filters: TaskFilters) {
  return (
    filters.projectId !== "all" ||
    filters.assignee !== "all" ||
    filters.createdBy !== "all" ||
    filters.assignedBy !== "all" ||
    filters.priority !== "all" ||
    filters.overdueOnly ||
    filters.showArchived
  );
}

// O quadro geral abre nas tarefas da própria pessoa; as dos demais ficam a um toque.
export const myTaskFilters: TaskFilters = { ...emptyTaskFilters, assignee: "me" };

// Há filtro além do que o quadro geral já traz ligado e do "ver de todos".
export function hasExtraTaskFilters(filters: TaskFilters) {
  return hasActiveTaskFilters({ ...filters, assignee: filters.assignee === "me" ? "all" : filters.assignee });
}

// `today` no formato AAAA-MM-DD.
export function filterTasks(tasks: ProjectTask[], filters: TaskFilters, meId: string | null, today: string) {
  return tasks.filter((task) => {
    if (task.archived_at && !filters.showArchived) return false;
    if (filters.projectId !== "all" && task.project_id !== filters.projectId) return false;
    if (filters.priority !== "all" && task.priority !== filters.priority) return false;
    if (filters.assignee !== "all") {
      const wanted = filters.assignee === "me" ? meId : filters.assignee;
      if (!wanted || !task.assignees.some((assignee) => assignee.profile_id === wanted)) return false;
    }
    if (filters.createdBy !== "all") {
      const wanted = filters.createdBy === "me" ? meId : filters.createdBy;
      if (!wanted || task.created_by !== wanted) return false;
    }
    if (filters.assignedBy !== "all") {
      const wanted = filters.assignedBy === "me" ? meId : filters.assignedBy;
      if (!wanted || !task.assignees.some((assignee) => assignee.assigned_by === wanted)) return false;
    }
    return !filters.overdueOnly || isTaskOverdue(task, today);
  });
}

// Pessoas que criaram alguma das tarefas, para o filtro "Criada por".
export function getTaskCreatorOptions(tasks: ProjectTask[]) {
  const byId = new Map<string, string>();
  for (const task of tasks) if (task.created_by_name) byId.set(task.created_by, task.created_by_name);
  return [...byId.entries()]
    .map(([profile_id, full_name]) => ({ profile_id, full_name }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, getLocale()));
}

// Pessoas que atribuíram algum responsável, para o filtro "Atribuída por".
export function getTaskAssignerOptions(tasks: ProjectTask[]) {
  const byId = new Map<string, string>();
  for (const task of tasks) {
    for (const assignee of task.assignees) if (assignee.assigned_by && assignee.assigned_by_name) byId.set(assignee.assigned_by, assignee.assigned_by_name);
  }
  return [...byId.entries()]
    .map(([profile_id, full_name]) => ({ profile_id, full_name }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, getLocale()));
}

// Pessoas que aparecem como responsáveis em alguma tarefa, para o filtro do quadro.
export function getTaskAssigneeOptions(tasks: ProjectTask[]) {
  const byId = new Map<string, string>();
  for (const task of tasks) for (const assignee of task.assignees) byId.set(assignee.profile_id, assignee.full_name);
  return [...byId.entries()]
    .map(([profile_id, full_name]) => ({ profile_id, full_name }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, getLocale()));
}
