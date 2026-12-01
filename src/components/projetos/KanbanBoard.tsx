import { getLocale, useT } from "../../i18n";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ListChecks,
  MessageSquare,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react";

import {
  getChecklistProgress,
  getProjectColor,
  getTaskStatusLabel,
  taskPriorityOptions,
  groupTasksByStatus,
  isTaskOverdue,
  taskStatusOptions,
  type PersonalOrder,
  type ProjectTask,
  type TaskPriority,
  type TaskSort,
  type TaskStatus,
} from "../../lib/projects";
import { Avatar } from "../ui/Avatar";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { formatLeadTime, getLeadTimeSeconds } from "../../lib/taskLeadTime";
import { TaskTimer } from "./TaskTimer";

function todayLocal() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// Responsáveis e, além deles, quem estiver com o timer ligado; quem está trabalhando agora ganha destaque.
function getTaskPeople(task: ProjectTask) {
  const people = new Map<string, { profile_id: string; full_name: string; avatar_url: string | null; working: boolean }>();
  for (const assignee of task.assignees) {
    people.set(assignee.profile_id, { profile_id: assignee.profile_id, full_name: assignee.full_name, avatar_url: assignee.avatar_url, working: false });
  }
  for (const timer of task.running) {
    const current = people.get(timer.profile_id);
    people.set(timer.profile_id, { profile_id: timer.profile_id, full_name: timer.full_name, avatar_url: timer.avatar_url, ...current, working: true });
  }
  return [...people.values()];
}

function formatDueDate(value: string) {
  return new Intl.DateTimeFormat(getLocale(), { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

// A cor do cartão fica só para o que pede atenção: esta etiqueta e a data atrasada.
const priorityClasses: Record<TaskPriority, string> = {
  urgent: "border-transparent bg-danger-soft text-danger-dark",
  high: "border-transparent bg-warning-soft text-warning-dark",
  normal: "border-transparent bg-transparent text-muted hover:border-border",
  low: "border-transparent bg-transparent text-muted hover:border-border",
};

type StepButton = {
  to: TaskStatus;
  label: "tasks.stepBack" | "tasks.stepStart" | "tasks.stepReview" | "tasks.stepDone" | "tasks.stepReopen";
  icon: LucideIcon;
  /** Avançar fica à direita, com o ícone depois do texto; voltar fica à esquerda e mais discreto. */
  forward?: boolean;
};

// Botões no topo do cartão: voltar uma coluna à esquerda, avançar à direita.
const stepButtons: Record<TaskStatus, StepButton[]> = {
  todo: [{ to: "in_progress", label: "tasks.stepStart", icon: ArrowRight, forward: true }],
  in_progress: [
    { to: "todo", label: "tasks.stepBack", icon: ArrowLeft },
    { to: "review", label: "tasks.stepReview", icon: ArrowRight, forward: true },
  ],
  review: [
    { to: "in_progress", label: "tasks.stepBack", icon: ArrowLeft },
    { to: "done", label: "tasks.stepDone", icon: Check, forward: true },
  ],
  done: [{ to: "review", label: "tasks.stepReopen", icon: Undo2 }],
};

type KanbanBoardProps = {
  tasks: ProjectTask[];
  /** `antesDe`: cartão à frente do qual a tarefa foi posta (null = fim); ausente quando só a coluna muda. */
  onMove: (task: ProjectTask, status: TaskStatus, antesDe?: string | null) => void;
  /** Avisa quando um arrasto começa/termina (o quadro ao vivo espera o arrasto acabar para recarregar). */
  onDragChange?: (arrastando: boolean) => void;
  /** Quando informado, o cartão ganha o botão de pausar/retomar o cronômetro. */
  onToggleTimer?: (task: ProjectTask, running: boolean) => void;
  /** Quando informado, os itens da checklist podem ser marcados direto no cartão. */
  onToggleChecklistItem?: (task: ProjectTask, itemId: string, done: boolean) => void;
  /** Quando informado, o cartão ganha um seletor de prioridade. */
  onPriorityChange?: (task: ProjectTask, priority: TaskPriority) => void;
  /** Com "comments", a tarefa abre direto nos comentários. */
  onOpen?: (task: ProjectTask, tab?: "comments") => void;
  /** Quando informado, o cartão ganha o botão de arquivar (e de desarquivar, nas arquivadas). */
  onArchive?: (task: ProjectTask, archived: boolean) => void;
  /** Quando informado, o cartão ganha a lixeira nas tarefas em que `canDelete` for verdadeiro (com confirmação). */
  onDelete?: (task: ProjectTask) => void;
  canDelete?: (task: ProjectTask) => boolean;
  showProject?: boolean;
  /** Fora da ordem manual, arrastar só troca a coluna: a posição dentro dela é automática. */
  sort?: TaskSort;
  /** A ordem manual de quem está vendo. */
  personalOrder?: PersonalOrder;
};

export function KanbanBoard({ canDelete, onArchive, onDelete, onDragChange, onMove, onOpen, onPriorityChange, onToggleChecklistItem, onToggleTimer, personalOrder, showProject = false, sort = "manual", tasks }: KanbanBoardProps) {
  const t = useT();
  const groups = groupTasksByStatus(tasks, sort, personalOrder);
  const manual = sort === "manual";
  const today = todayLocal();
  const [arrastando, setArrastando] = useState<string | null>(null);
  // Onde o cartão cairia: coluna e cartão à frente do qual entra (null = fim da coluna).
  const [destino, setDestino] = useState<{ status: TaskStatus; antesDe: string | null } | null>(null);
  const [checklistsAbertas, setChecklistsAbertas] = useState<Set<string>>(new Set());
  const [apagando, setApagando] = useState<ProjectTask | null>(null);

  function terminarArrasto() {
    setArrastando(null);
    setDestino(null);
    onDragChange?.(false);
  }

  function soltar() {
    const task = tasks.find((item) => item.id === arrastando);
    const alvo = destino;
    terminarArrasto();
    if (!task || !alvo || alvo.antesDe === task.id) return;
    if (!manual) {
      // A posição é automática: só a troca de coluna grava alguma coisa.
      if (task.status !== alvo.status) onMove(task, alvo.status);
      return;
    }
    const coluna = groups[alvo.status];
    const indice = coluna.findIndex((item) => item.id === task.id);
    // Soltar no mesmo lugar (logo antes do cartão que já vem depois) não muda nada.
    if (task.status === alvo.status && indice !== -1 && (coluna[indice + 1]?.id ?? null) === alvo.antesDe) return;
    onMove(task, alvo.status, alvo.antesDe);
  }

  function alternarChecklist(id: string) {
    setChecklistsAbertas((atual) => {
      const novo = new Set(atual);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });
  }

  // As quatro colunas ficam sempre lado a lado (como no Trello): com espaço dividem a largura; em tela estreita cada uma
  // mantém 16rem e o quadro rola na horizontal.
  return (
    <div className="grid auto-cols-[minmax(16rem,1fr)] grid-flow-col gap-4 overflow-x-auto pb-2 [scroll-snap-type:x_proximity]">
      {taskStatusOptions.map((column) => (
        <section
          key={column.value}
          aria-label={column.label}
          onDragOver={(event) => {
            event.preventDefault();
            if (!arrastando) return;
            if (!manual) {
              setDestino((atual) => (atual?.status === column.value ? atual : { status: column.value, antesDe: null }));
              return;
            }
            // Fora dos cartões: acima do primeiro (título da coluna) = entra no topo; abaixo do último = entra no fim;
            // no espaço entre cartões mantém o destino que já estava marcado.
            const artigos = event.currentTarget.querySelectorAll("article");
            const primeiro = artigos[0];
            const ultimo = artigos[artigos.length - 1];
            const outros = groups[column.value].filter((item) => item.id !== arrastando);
            if (primeiro && event.clientY < primeiro.getBoundingClientRect().top) {
              const antesDe = outros[0]?.id ?? null;
              setDestino((atual) => (atual?.status === column.value && atual.antesDe === antesDe ? atual : { status: column.value, antesDe }));
            } else if (!ultimo || event.clientY > ultimo.getBoundingClientRect().bottom) {
              setDestino((atual) => (atual?.status === column.value && atual.antesDe === null ? atual : { status: column.value, antesDe: null }));
            } else {
              setDestino((atual) => (atual?.status === column.value ? atual : { status: column.value, antesDe: null }));
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            soltar();
          }}
          className={[
            "flex min-h-40 flex-col gap-3 rounded-lg border p-3 transition [scroll-snap-align:start]",
            destino?.status === column.value ? "border-primary bg-primary-soft" : "border-border bg-background",
          ].join(" ")}
        >
          <header className="flex items-center justify-between">
            <h4 className="text-base font-bold text-text">{column.label}</h4>
            <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-sm font-semibold text-muted">
              {groups[column.value].length}
            </span>
          </header>

          {groups[column.value].map((task, indice) => {
            const coluna = groups[column.value];
            const marcaAntes = manual && destino?.status === column.value && destino.antesDe === task.id;
            const marcaFim = manual && destino?.status === column.value && destino.antesDe === null && indice === coluna.length - 1 && arrastando !== task.id;
            const progresso = getChecklistProgress(task.checklist);
            const aberta = checklistsAbertas.has(task.id);
            const arquivada = task.archived_at !== null;
            const atrasada = !arquivada && isTaskOverdue(task, today);
            const podeApagar = Boolean(onDelete && canDelete?.(task));
            return (
              <article
                key={task.id}
                draggable={!arquivada}
                onDragStart={() => {
                  setArrastando(task.id);
                  onDragChange?.(true);
                }}
                onDragEnd={terminarArrasto}
                onDragOver={(event) => {
                  // Em ordem automática o evento sobe para a coluna, que é o único destino possível.
                  if (!arrastando || !manual) return;
                  event.preventDefault();
                  event.stopPropagation();
                  // Sobre o próprio cartão arrastado: mantém o destino atual.
                  if (arrastando === task.id) return;
                  // Metade de cima: entra antes deste cartão; metade de baixo: antes do próximo.
                  const caixa = event.currentTarget.getBoundingClientRect();
                  const emBaixo = event.clientY > caixa.top + caixa.height / 2;
                  const proximo = coluna.slice(indice + 1).find((item) => item.id !== arrastando);
                  const antesDe = emBaixo ? (proximo?.id ?? null) : task.id;
                  setDestino((atual) => (atual?.status === column.value && atual.antesDe === antesDe ? atual : { status: column.value, antesDe }));
                }}
                className={[
                  "group relative grid grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border border-border bg-surface p-3 shadow-sm transition hover:shadow-md",
                  arquivada ? "opacity-70" : "cursor-grab",
                  arrastando === task.id ? "opacity-50" : "",
                ].join(" ")}
              >
                {marcaAntes ? <span aria-hidden="true" className="pointer-events-none absolute -top-2 left-0 right-0 h-1 rounded-full bg-primary" /> : null}
                {marcaFim ? <span aria-hidden="true" className="pointer-events-none absolute -bottom-2 left-0 right-0 h-1 rounded-full bg-primary" /> : null}
                {/* Um toque leva o cartão à coluna vizinha, sem arrastar nem abrir a tarefa. */}
                {arquivada ? null : (
                  <div className="-mx-1.5 -mt-1 flex justify-between gap-2">
                    {stepButtons[task.status].map((step) => {
                      const acao = t(step.label);
                      const colunaDestino = getTaskStatusLabel(step.to);
                      return (
                        <button
                          key={step.to}
                          type="button"
                          aria-label={t("tasks.stepAria", { action: acao, title: task.title, column: colunaDestino })}
                          title={t("tasks.stepHint", { column: colunaDestino })}
                          className={[
                            "inline-flex min-h-9 items-center gap-1.5 rounded-md px-1.5 text-sm transition hover:bg-background hover:text-primary",
                            step.forward ? "ml-auto flex-row-reverse font-semibold text-text" : "text-muted",
                          ].join(" ")}
                          onClick={() => onMove(task, step.to)}
                        >
                          <step.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                          {acao}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    className="min-w-0 text-left text-base font-semibold text-text [overflow-wrap:anywhere] hover:text-primary"
                    onClick={() => onOpen?.(task)}
                  >
                    {task.title}
                  </button>
                  {onArchive || podeApagar ? (
                    <div className="-mr-1 -mt-1 flex shrink-0 items-center transition [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
                      {onArchive ? (
                        <button
                          type="button"
                          aria-label={arquivada ? t("tasks.unarchiveTask", { title: task.title }) : t("tasks.archiveTask", { title: task.title })}
                          title={arquivada ? t("tasks.unarchive") : t("tasks.archive")}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted transition hover:bg-background hover:text-text"
                          onClick={() => onArchive(task, !arquivada)}
                        >
                          {arquivada ? <ArchiveRestore className="h-4 w-4" aria-hidden="true" /> : <Archive className="h-4 w-4" aria-hidden="true" />}
                        </button>
                      ) : null}
                      {podeApagar ? (
                        <button
                          type="button"
                          aria-label={t("tasks.deleteTask", { title: task.title })}
                          title={t("tasks.delete")}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-danger-dark transition hover:bg-danger-soft"
                          onClick={() => setApagando(task)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                {arquivada ? (
                  <span className="w-fit rounded-full border border-border bg-background px-2 py-0.5 text-xs font-semibold text-muted">
                    {t("tasks.archivedBadge")}
                  </span>
                ) : null}
                {(showProject && task.project_name) || task.due_on ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {showProject && task.project_name ? (
                      <span className="flex min-w-0 max-w-full items-center gap-1.5 text-sm text-muted">
                        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: getProjectColor(task.project_id) }} />
                        <span className="truncate">{task.project_name}</span>
                      </span>
                    ) : null}
                    {task.due_on ? (
                      <p className={["flex items-center gap-1 text-sm", atrasada ? "font-semibold text-danger" : "text-muted"].join(" ")}>
                        <CalendarDays className="h-4 w-4" aria-hidden="true" />
                        {atrasada ? t("tasks.late") : ""}
                        {formatDueDate(task.due_on)}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {progresso.total > 0 ? (
                  <div className="grid gap-1">
                    <button
                      type="button"
                      aria-expanded={aberta}
                      aria-label={t("tasks.checklistToggle", { title: task.title })}
                      className="flex items-center gap-2 text-sm text-muted hover:text-text"
                      onClick={() => alternarChecklist(task.id)}
                    >
                      <ListChecks className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className={progresso.done === progresso.total ? "font-semibold text-success-dark" : ""}>
                        {progresso.done}/{progresso.total}
                      </span>
                      <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-border" aria-hidden="true">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${progresso.percent}%` }} />
                      </span>
                    </button>
                    {aberta ? (
                      <ul className="grid gap-1">
                        {task.checklist.map((item) => (
                          <li key={item.id}>
                            <label className="flex items-start gap-2 text-sm text-text">
                              <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                                checked={item.done}
                                disabled={!onToggleChecklistItem}
                                onChange={(event) => onToggleChecklistItem?.(task, item.id, event.target.checked)}
                              />
                              <span className={["min-w-0 break-words", item.done ? "text-muted line-through" : ""].join(" ")}>{item.title}</span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
                {task.comment_count > 0 ? (
                  <button
                    type="button"
                    aria-label={`${task.title} · ${t("tasks.commentCount", { count: task.comment_count })}`}
                    title={t("tasks.commentCount", { count: task.comment_count })}
                    className="flex w-fit items-center gap-1.5 text-sm text-muted hover:text-text"
                    onClick={() => onOpen?.(task, "comments")}
                  >
                    <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {task.comment_count}
                  </button>
                ) : null}
                <TaskTimer
                  task={task}
                  onToggle={onToggleTimer}
                  trailing={
                    task.status === "done" && getLeadTimeSeconds(task) !== null ? t("tasks.leadDone", { time: formatLeadTime(getLeadTimeSeconds(task) ?? 0) }) : null
                  }
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex -space-x-2">
                    {getTaskPeople(task).map((person) => (
                      <span
                        key={person.profile_id}
                        className="relative"
                        title={person.working ? t("tasks.workingNow", { name: person.full_name }) : person.full_name}
                      >
                        <Avatar
                          avatarUrl={person.avatar_url}
                          name={person.full_name}
                          className={["h-7 w-7 ring-2", person.working ? "ring-success" : "ring-surface"].join(" ")}
                        />
                        {person.working ? (
                          <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-surface bg-success" />
                        ) : null}
                      </span>
                    ))}
                  </div>
                  {onPriorityChange ? (
                    <select
                      aria-label={t("tasks.setPriority", { title: task.title })}
                      className={["min-h-8 w-auto min-w-0 max-w-[8.5rem] shrink rounded-md border px-2 text-xs font-semibold transition", priorityClasses[task.priority]].join(" ")}
                      value={task.priority}
                      onChange={(event) => onPriorityChange(task, event.target.value as TaskPriority)}
                    >
                      {taskPriorityOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
                {/* No toque não existe arrastar de verdade: celular e tablet trocam a coluna por este seletor
                    (no computador, a coluna muda arrastando o cartão ou em Editar). */}
                {arquivada || !manual ? null : (
                  <div className="hidden items-center gap-2 text-sm text-muted [@media(pointer:coarse)]:flex">
                    <span className="shrink-0">{t("tasks.orderLabel")}</span>
                    <button
                      type="button"
                      aria-label={t("tasks.moveUp", { title: task.title })}
                      disabled={indice === 0}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background disabled:opacity-40"
                      onClick={() => onMove(task, task.status, coluna[indice - 1]?.id ?? null)}
                    >
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t("tasks.moveDown", { title: task.title })}
                      disabled={indice === coluna.length - 1}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background disabled:opacity-40"
                      onClick={() => onMove(task, task.status, coluna[indice + 2]?.id ?? null)}
                    >
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
                {arquivada ? null : (
                  <label className={onPriorityChange ? "hidden items-center gap-2 text-sm text-muted [@media(pointer:coarse)]:flex" : "flex items-center gap-2 text-sm text-muted"}>
                    <span className="shrink-0">{t("tasks.moveLabel")}</span>
                    <select
                      aria-label={t("tasks.moveTo", { title: task.title })}
                      className="min-h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm"
                      value={task.status}
                      onChange={(event) => onMove(task, event.target.value as TaskStatus)}
                    >
                      {taskStatusOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {getTaskStatusLabel(option.value)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </article>
            );
          })}

          {groups[column.value].length === 0 ? <p className="text-sm text-muted">{t("tasks.noTasks")}</p> : null}
        </section>
      ))}

      {apagando ? (
        <ConfirmDialog
          confirmLabel={t("tasks.deleteConfirmButton")}
          onCancel={() => setApagando(null)}
          onConfirm={() => {
            const task = apagando;
            setApagando(null);
            onDelete?.(task);
          }}
          title={t("tasks.deleteTitle")}
        >
          <p className="font-semibold">{apagando.title}</p>
          <p className="mt-2 text-muted">{t("tasks.deleteWarning")}</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
