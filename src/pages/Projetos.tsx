import { useT } from "../i18n";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { FolderKanban, LayoutGrid, Lightbulb, List, Plus } from "lucide-react";

import { GeneralTasksBoard } from "../components/projetos/GeneralTasksBoard";
import { MySuggestions } from "../components/catalogo/MySuggestions";
import { PendingSuggestions } from "../components/catalogo/PendingSuggestions";
import { ProjectFormModal } from "../components/projetos/ProjectFormModal";
import { ProjectRow } from "../components/projetos/ProjectRow";
import { ProjectStats } from "../components/projetos/ProjectStats";
import { Avatar } from "../components/ui/Avatar";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../lib/auth";
import {
  filterProjects,
  formatCurrencyBRL,
  formatProjectPeriod,
  getProjectErrorMessage,
  getProjectFundingTotal,
  getProjectKindLabel,
  getProjectStatusLabel,
  getProjectStatusVariant,
  matchesStatusFilter,
  projectKindOptions,
  projectStatusOptions,
  sortProjects,
  type Project,
  type ProjectDirectoryEntry,
  type ProjectFundingFilter,
  type ProjectKindFilter,
  type ProjectStatus,
  type ProjectStatusFilter,
} from "../lib/projects";
import { getCatalogSuggestionErrorMessage, type CatalogSuggestion, type MyCatalogSuggestion } from "../lib/catalogSuggestions";
import { listMyCatalogSuggestions, listPendingCatalogSuggestions, listProjectDirectory, listProjects, resolveCatalogSuggestion } from "../lib/supabaseRepository";

type ViewMode = "cards" | "lista";
const VIEW_KEY = "lab-manager:projects-view";

function readViewMode(): ViewMode {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "lista" ? "lista" : "cards";
  } catch {
    return "cards";
  }
}

function ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (mode: ViewMode) => void }) {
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

const selectClassName =
  "min-h-11 rounded-lg border border-border bg-surface px-4 text-base outline-none transition focus:border-primary";

export function Projetos() {
  const t = useT();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isCoordinator = profile?.role === "coordinator";
  const vistaParam = searchParams.get("vista");
  // "todos" (resumo de todos os projetos, para pedir entrada) só existe para quem não é coordenador: eles já veem tudo.
  // O quadro de tarefas é a entrada de Projetos; "lista" e "todos" ficam nas outras abas.
  const vista = vistaParam === "lista" ? "lista" : vistaParam === "todos" && !isCoordinator ? "todos" : "quadro";
  const [diretorio, setDiretorio] = useState<ProjectDirectoryEntry[] | null>(null);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [erro, setErro] = useState("");
  const [modalAberto, setModalAberto] = useState(false);
  const [status, setStatus] = useState<ProjectStatusFilter>("current");
  const [kind, setKind] = useState<ProjectKindFilter>("all");
  const [funding, setFunding] = useState<ProjectFundingFilter>("all");
  const [busca, setBusca] = useState("");
  const [modo, setModo] = useState<ViewMode>(readViewMode);
  const [sugestoes, setSugestoes] = useState<CatalogSuggestion[]>([]);
  const [sugestaoEmRevisao, setSugestaoEmRevisao] = useState<CatalogSuggestion | null>(null);
  const [sugestaoOcupada, setSugestaoOcupada] = useState<string | null>(null);
  const [sugerindo, setSugerindo] = useState(false);
  const [aviso, setAviso] = useState("");
  const [minhasSugestoes, setMinhasSugestoes] = useState<MyCatalogSuggestion[]>([]);

  function carregarMinhasSugestoes() {
    if (!profile?.id) return;
    listMyCatalogSuggestions(profile.id, "project")
      .then(setMinhasSugestoes)
      .catch(() => undefined);
  }

  useEffect(carregarMinhasSugestoes, [profile?.id, sugestoes]);

  useEffect(() => {
    if (!isCoordinator) return undefined;
    let ativo = true;
    listPendingCatalogSuggestions("project")
      .then((data) => ativo && setSugestoes(data))
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, [isCoordinator]);

  async function descartarSugestao(item: CatalogSuggestion) {
    setSugestaoOcupada(item.id);
    try {
      await resolveCatalogSuggestion(item.id, "dismissed");
      setSugestoes((atuais) => atuais.filter((s) => s.id !== item.id));
    } catch (error) {
      setErro(getCatalogSuggestionErrorMessage(error));
    } finally {
      setSugestaoOcupada(null);
    }
  }

  function changeMode(next: ViewMode) {
    setModo(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Sem armazenamento local, a escolha só vale nesta visita.
    }
  }

  useEffect(() => {
    let ativo = true;
    listProjects()
      .then((data) => ativo && setProjects(data))
      .catch((error) => ativo && setErro(getProjectErrorMessage(error)));
    return () => {
      ativo = false;
    };
  }, []);

  useEffect(() => {
    if (vista !== "todos" || diretorio !== null) return undefined;
    let ativo = true;
    listProjectDirectory()
      .then((data) => ativo && setDiretorio(data))
      .catch((error) => ativo && setErro(getProjectErrorMessage(error)));
    return () => {
      ativo = false;
    };
  }, [vista, diretorio]);

  const diretorioVisivel = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (diretorio ?? []).filter(
      (item) => matchesStatusFilter(item.status, status) && (kind === "all" || item.kind === kind) && (!termo || item.name.toLowerCase().includes(termo)),
    );
  }, [diretorio, status, kind, busca]);

  const visiveis = useMemo(
    () => sortProjects(filterProjects(projects ?? [], { status, funding, search: busca, kind })),
    [projects, status, funding, busca, kind],
  );

  return (
    <>
      <PageHeader
        title={t("projects.title")}
        description={
          isCoordinator
            ? t("projects.subtitleCoordinator")
            : vista === "todos"
              ? t("projects.allHint")
              : t("projects.subtitleResearcher")
        }
        action={
          isCoordinator && vista === "lista" ? (
            <Button onClick={() => setModalAberto(true)}>
              <Plus className="mr-2 h-5 w-5" aria-hidden="true" />
              {t("projects.new")}
            </Button>
          ) : !isCoordinator ? (
            <Button variant="secondary" onClick={() => setSugerindo(true)}>
              <Lightbulb className="mr-2 h-5 w-5" aria-hidden="true" />
              {t("suggest.projectTitle")}
            </Button>
          ) : undefined
        }
      />

      {aviso ? (
        <p role="status" className="mb-5 rounded-lg border border-success bg-success-soft p-3 text-base font-semibold text-success-dark">{aviso}</p>
      ) : null}

      <MySuggestions title={t("suggest.mineProjects")} items={minhasSugestoes} />

      {isCoordinator ? (
        <PendingSuggestions
          title={t("suggest.pendingProjects", { count: sugestoes.length })}
          items={sugestoes}
          busyId={sugestaoOcupada}
          onReview={setSugestaoEmRevisao}
          onDismiss={descartarSugestao}
        />
      ) : null}

      <div role="tablist" aria-label={t("projects.view")} className="mb-5 inline-flex rounded-lg border border-border bg-surface p-1">
        {(
          [
            { id: "quadro", label: t("projects.tabBoard") },
            { id: "lista", label: t("projects.tabList") },
            ...(isCoordinator ? [] : [{ id: "todos", label: t("projects.tabAll") }]),
          ] as ReadonlyArray<{ id: "quadro" | "lista" | "todos"; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={vista === item.id}
            className={[
              "rounded-md px-4 py-2 text-base font-semibold transition",
              vista === item.id ? "bg-primary-dark text-white dark:bg-primary" : "text-muted hover:text-text",
            ].join(" ")}
            onClick={() => setSearchParams(item.id === "quadro" ? {} : { vista: item.id }, { replace: true })}
          >
            {item.label}
          </button>
        ))}
      </div>

      {vista === "lista" && projects !== null && projects.length > 0 ? (
        <ProjectStats
          label={t(isCoordinator ? "projects.statsLab" : "projects.statsMine")}
          projects={projects}
          onSelect={(filter) => {
            setBusca("");
            setKind("all");
            setStatus(filter.status ?? "all");
            setFunding(filter.funding ?? "all");
          }}
        />
      ) : null}

      {vista === "todos" ? (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <input
              className={`${selectClassName} min-w-[14rem] flex-1`}
              placeholder={t("projects.searchByName")}
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
            />
            <select
              aria-label={t("projects.filterStatus")}
              className={selectClassName}
              value={status}
              onChange={(event) => setStatus(event.target.value as ProjectStatusFilter)}
            >
              <option value="current">{t("projects.currentStatuses")}</option>
              <option value="all">{t("projects.allStatuses")}</option>
              {projectStatusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              aria-label={t("projects.filterKind")}
              className={selectClassName}
              value={kind}
              onChange={(event) => setKind(event.target.value as ProjectKindFilter)}
            >
              <option value="all">{t("projects.allKinds")}</option>
              {projectKindOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ViewToggle mode={modo} onChange={changeMode} />
          </div>
          {erro ? (
            <p className="mb-4 rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p>
          ) : null}
          {diretorio === null && !erro ? <p className="text-lg text-muted">{t("projects.loading")}</p> : null}
          {diretorio !== null && diretorioVisivel.length === 0 ? (
            <Card>
              <p className="py-4 text-center text-lg font-semibold">{t("projects.noneFiltered")}</p>
            </Card>
          ) : null}
          <div className={modo === "lista" ? "grid gap-2" : "grid gap-4 md:grid-cols-2 xl:grid-cols-3"}>
            {diretorioVisivel.map((project) => {
              const periodo = formatProjectPeriod(project.starts_on, project.ends_on);
              if (modo === "lista") {
                return (
                  <ProjectRow
                    key={project.id}
                    to={`/projetos/${project.id}`}
                    name={project.name}
                    description={project.description}
                    kind={project.kind}
                    status={project.status}
                    period={periodo}
                    members={project.members}
                    extra={
                      <>
                        {project.is_member ? <StatusBadge label={t("projects.badgeMember")} variant="success" /> : null}
                        {project.my_request_id ? <StatusBadge label={t("projects.badgeRequested")} variant="warning" /> : null}
                      </>
                    }
                  />
                );
              }
              return (
                <Link key={project.id} to={`/projetos/${project.id}`} className="block h-full min-w-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <Card className="h-full transition hover:border-primary">
                    <div className="flex h-full flex-col gap-3">
                      <div className="grid gap-2">
                        <h3 className="line-clamp-2 min-h-[3.25rem] break-words text-xl font-bold leading-snug text-text" title={project.name}>
                          {project.name}
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          {project.kind ? <StatusBadge label={getProjectKindLabel(project.kind)} variant="neutral" /> : null}
                          <StatusBadge label={getProjectStatusLabel(project.status)} variant={getProjectStatusVariant(project.status)} />
                        </div>
                      </div>
                      {/* Descrição e período reservam o espaço mesmo vazios, para as linhas seguintes alinharem entre os cartões. */}
                      <p className="line-clamp-2 min-h-[3rem] text-base text-muted">{project.description ?? ""}</p>
                      <p className="min-h-5 text-sm text-muted">{periodo ?? ""}</p>
                      <div className="flex min-h-7 flex-wrap items-center gap-2">
                        {project.is_member ? <StatusBadge label={t("projects.badgeMember")} variant="success" /> : null}
                        {project.my_request_id ? <StatusBadge label={t("projects.badgeRequested")} variant="warning" /> : null}
                        {project.pending_count > 0 ? (
                          <StatusBadge label={t("projects.pendingRequests", { count: project.pending_count })} variant="info" />
                        ) : null}
                      </div>
                      <div className="mt-auto flex items-center gap-2 border-t border-border pt-3">
                        <div className="flex -space-x-2">
                          {project.members.slice(0, 5).map((member) => (
                            <Avatar key={member.profile_id} avatarUrl={member.avatar_url} name={member.full_name} className="h-8 w-8 ring-2 ring-surface" />
                          ))}
                        </div>
                        <span className="text-sm text-muted">{t("projects.peopleCount", { count: project.members.length })}</span>
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </>
      ) : vista === "quadro" ? (
        projects === null ? (
          erro ? (
            <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p>
          ) : (
            <p className="text-lg text-muted">{t("projects.loading")}</p>
          )
        ) : (
          <GeneralTasksBoard isCoordinator={Boolean(isCoordinator)} profileId={profile?.id ?? ""} projects={projects} />
        )
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <input
              className={`${selectClassName} min-w-[14rem] flex-1`}
              placeholder={t("projects.searchByName")}
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
            />
            <select
              aria-label={t("projects.filterStatus")}
              className={selectClassName}
              value={status}
              onChange={(event) => setStatus(event.target.value as ProjectStatusFilter)}
            >
              <option value="current">{t("projects.currentStatuses")}</option>
              <option value="all">{t("projects.allStatuses")}</option>
              {projectStatusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              aria-label={t("projects.filterKind")}
              className={selectClassName}
              value={kind}
              onChange={(event) => setKind(event.target.value as ProjectKindFilter)}
            >
              <option value="all">{t("projects.allKinds")}</option>
              {projectKindOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              aria-label={t("projects.filterFunding")}
              className={selectClassName}
              value={funding}
              onChange={(event) => setFunding(event.target.value as ProjectFundingFilter)}
            >
              <option value="all">{t("projects.fundingAll")}</option>
              <option value="funded">{t("projects.fundingYes")}</option>
              <option value="unfunded">{t("projects.fundingNo")}</option>
            </select>
            <ViewToggle mode={modo} onChange={changeMode} />
          </div>

          {erro ? (
            <p className="mb-4 rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p>
          ) : null}

          {projects === null && !erro ? <p className="text-lg text-muted">{t("projects.loading")}</p> : null}

          {projects !== null && visiveis.length === 0 ? (
            <Card>
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <FolderKanban className="h-8 w-8 text-muted" aria-hidden="true" />
                <p className="text-lg font-semibold">
                  {projects.length === 0 ? t("projects.none") : t("projects.noneFiltered")}
                </p>
                {projects.length === 0 && !isCoordinator ? (
                  <p className="text-muted">{t("projects.askCoordinator")}</p>
                ) : null}
              </div>
            </Card>
          ) : null}

          <div className={modo === "lista" ? "grid gap-2" : "grid gap-4 md:grid-cols-2 xl:grid-cols-3"}>
            {visiveis.map((project) => {
              const total = getProjectFundingTotal(project);
              const agencias = [...new Set(project.funding.map((entry) => entry.agency_acronym))];
              const periodo = formatProjectPeriod(project.starts_on, project.ends_on);
              if (modo === "lista") {
                return (
                  <ProjectRow
                    key={project.id}
                    to={`/projetos/${project.id}`}
                    name={project.name}
                    description={project.description}
                    kind={project.kind}
                    status={project.status}
                    period={periodo}
                    members={project.members}
                    extra={
                      <>
                        {agencias.map((acronym) => (
                          <StatusBadge key={acronym} label={acronym} variant="info" />
                        ))}
                        {total > 0 ? <span className="text-sm font-semibold text-text">{formatCurrencyBRL(total)}</span> : null}
                      </>
                    }
                  />
                );
              }
              return (
                <Link key={project.id} to={`/projetos/${project.id}`} className="block h-full min-w-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <Card className="h-full transition hover:border-primary">
                    <div className="flex h-full flex-col gap-3">
                      <div className="grid gap-2">
                        <h3 className="line-clamp-2 min-h-[3.25rem] break-words text-xl font-bold leading-snug text-text" title={project.name}>
                          {project.name}
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          {project.kind ? <StatusBadge label={getProjectKindLabel(project.kind)} variant="neutral" /> : null}
                          <StatusBadge label={getProjectStatusLabel(project.status)} variant={getProjectStatusVariant(project.status)} />
                        </div>
                      </div>
                      {/* Descrição e período reservam o espaço mesmo vazios, para as linhas seguintes alinharem entre os cartões. */}
                      <p className="line-clamp-2 min-h-[3rem] text-base text-muted">{project.description ?? ""}</p>
                      <p className="min-h-5 text-sm text-muted">{periodo ?? ""}</p>
                      <div className="flex min-h-7 flex-wrap items-center gap-2">
                        {agencias.length > 0 ? (
                          agencias.map((acronym) => <StatusBadge key={acronym} label={acronym} variant="info" />)
                        ) : (
                          <StatusBadge label={t("projects.fundingNo")} />
                        )}
                        {total > 0 ? <span className="text-sm font-semibold text-text">{formatCurrencyBRL(total)}</span> : null}
                      </div>
                      <div className="mt-auto flex items-center gap-2 border-t border-border pt-3">
                        <div className="flex -space-x-2">
                          {project.members.slice(0, 5).map((member) => (
                            <Avatar
                              key={member.profile_id}
                              avatarUrl={member.avatar_url}
                              name={member.full_name}
                              className="h-8 w-8 ring-2 ring-surface"
                            />
                          ))}
                        </div>
                        <span className="text-sm text-muted">
                          {t("projects.peopleCount", { count: project.members.length })}
                        </span>
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>

        </>
      )}

      {sugerindo ? (
        <ProjectFormModal
          suggestOnly
          onClose={() => setSugerindo(false)}
          onSaved={() => undefined}
          onSuggested={() => {
            setSugerindo(false);
            setAviso(t("suggest.sent"));
            carregarMinhasSugestoes();
          }}
        />
      ) : null}

      {sugestaoEmRevisao ? (
        <ProjectFormModal
          suggestion={sugestaoEmRevisao}
          onClose={() => setSugestaoEmRevisao(null)}
          onSaved={(id) => {
            setSugestoes((atuais) => atuais.filter((s) => s.id !== sugestaoEmRevisao.id));
            setSugestaoEmRevisao(null);
            navigate(`/projetos/${id}`);
          }}
        />
      ) : null}

      {modalAberto ? (
        <ProjectFormModal
          onClose={() => setModalAberto(false)}
          onSaved={(id) => {
            setModalAberto(false);
            navigate(`/projetos/${id}`);
          }}
        />
      ) : null}
    </>
  );
}
