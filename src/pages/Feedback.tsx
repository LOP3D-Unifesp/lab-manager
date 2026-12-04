import { getLocale, t } from "../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MessageSquare } from "lucide-react";

import { FEEDBACK_CHANGED_EVENT } from "../components/feedback/FeedbackProvider";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { PhotoGallery } from "../components/ui/PhotoGallery";
import { StatusBadge } from "../components/ui/StatusBadge";
import {
  FEEDBACK_TASK_PROJECT_NAME,
  canApproveFeedback,
  feedbackKindOptions,
  feedbackStatusOptions,
  filterFeedback,
  getFeedbackErrorMessage,
  getFeedbackKindLabel,
  getFeedbackKindVariant,
  getFeedbackStatusLabel,
  getFeedbackStatusVariant,
  sortFeedback,
  type FeedbackFilters,
  type FeedbackReport,
  type FeedbackStatus,
} from "../lib/feedback";
import { approveFeedbackToTask, getFeedbackPhotoUrls, listFeedback, listPendingCatalogSuggestions, updateFeedback } from "../lib/supabaseRepository";

const selectClassName =
  "min-h-11 min-w-0 rounded-lg border border-border bg-surface px-4 text-base outline-none transition focus:border-primary";

function formatDate(value: string) {
  return new Intl.DateTimeFormat(getLocale(), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(
    new Date(value),
  );
}

function FeedbackCard({ onSaved, report }: { onSaved: (aprovou: boolean) => Promise<void>; report: FeedbackReport }) {
  const [statusEditado, setStatusEditado] = useState<FeedbackStatus | null>(null);
  const [noteEditada, setNoteEditada] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [titulo, setTitulo] = useState(() => report.message.trim().split(/\r?\n/, 1)[0].trim());
  const status = statusEditado ?? report.status;
  const note = noteEditada ?? report.coordinator_note ?? "";
  const temAprovacao = report.kind !== "other";
  const podeAprovar = canApproveFeedback(report);
  const criarTarefa = temAprovacao && status === "planned" && report.task_id === null;
  const alterado = status !== report.status || note.trim() !== (report.coordinator_note ?? "");
  const podeSalvar = !salvando && (criarTarefa ? podeAprovar && Boolean(titulo.trim()) : alterado);

  async function salvar() {
    if (!podeSalvar) return;
    try {
      setSalvando(true);
      setErro("");
      if (criarTarefa) {
        await approveFeedbackToTask(report.id, titulo, note);
      } else {
        await updateFeedback(report.id, { status, coordinator_note: note.trim() || null });
      }
      await onSaved(criarTarefa);
      setStatusEditado(null);
      setNoteEditada(null);
    } catch (error) {
      setErro(getFeedbackErrorMessage(error));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Card className="min-w-0">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={getFeedbackKindLabel(report.kind)} variant={getFeedbackKindVariant(report.kind)} />
            <StatusBadge
              label={report.status === "planned" && report.task_id ? t("feedback.approved") : getFeedbackStatusLabel(report.status)}
              variant={getFeedbackStatusVariant(report.status)}
            />
          </div>
          <p className="text-sm text-muted">
            {report.author_name ?? t("feedback.removedPerson")} · {formatDate(report.created_at)}
          </p>
        </div>

        <p className="whitespace-pre-wrap break-words text-base text-text">{report.message}</p>

        <PhotoGallery
          altFor={(n) => t("feedback.photoAlt", { n, name: report.author_name ?? t("feedback.removedPerson") })}
          loadUrls={getFeedbackPhotoUrls}
          paths={report.photo_paths ?? []}
          zipName={`feedback-${report.author_name ?? "anonimo"}-${report.created_at.slice(0, 10)}`}
        />

        <p className="text-sm text-muted">
          {report.page_path ? (
            <>
              Página:{" "}
              <Link className="font-semibold text-primary underline" to={report.page_path}>
                {report.page_path}
              </Link>
            </>
          ) : null}
          {report.user_agent ? <span className="block max-w-full truncate" title={report.user_agent}>{report.user_agent}</span> : null}
        </p>

        {report.task && report.task_id ? (
          <Link className="w-fit font-semibold text-primary underline" to={`/projetos/${report.task.project_id}?tarefa=${report.task_id}&aba=details`}>
            {t("feedback.openTask")}
          </Link>
        ) : null}
        <form className="grid items-start gap-3 border-t border-border pt-3 sm:grid-cols-[200px_1fr_auto]" onSubmit={(event) => { event.preventDefault(); void salvar(); }}>
          <label className="grid gap-1 text-sm font-semibold text-text">
            {t("feedback.status")}
            <select className={selectClassName} disabled={salvando} value={status} onChange={(e) => setStatusEditado(e.target.value as FeedbackStatus)}>
              {feedbackStatusOptions.map((option) => {
                const aprovada = temAprovacao && option.value === "planned";
                return (
                  <option key={option.value} value={option.value} disabled={aprovada && !podeAprovar && report.task_id === null}>
                    {aprovada ? t("feedback.approved") : option.label}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold text-text">
            {t("feedback.internalNote")}
            <textarea
              className="min-h-11 min-w-0 rounded-lg border border-border bg-background px-4 py-2.5 text-base font-normal text-text outline-none transition focus:border-primary"
              rows={2}
              disabled={salvando}
              value={note}
              onChange={(e) => setNoteEditada(e.target.value)}
            />
          </label>
          {criarTarefa ? (
            <label className="grid gap-1 text-sm font-semibold text-text sm:col-span-2 sm:row-start-2">
              {t("feedback.taskTitle")}
              <input className={selectClassName} disabled={salvando} required value={titulo} onChange={(event) => setTitulo(event.target.value)} />
              <span className="font-normal text-muted">{t("feedback.taskDestination", { project: FEEDBACK_TASK_PROJECT_NAME })}</span>
            </label>
          ) : null}
          <div className="sm:col-start-3 sm:row-start-1 sm:pt-6">
            <Button disabled={!podeSalvar} type="submit">
              {salvando ? t("common.saving") : t("common.save")}
            </Button>
          </div>
        </form>
        {erro ? <p role="alert" className="text-sm font-semibold text-danger">{erro}</p> : null}
      </div>
    </Card>
  );
}

export function Feedback() {
  const [reports, setReports] = useState<FeedbackReport[] | null>(null);
  const [erro, setErro] = useState("");
  const [filtros, setFiltros] = useState<FeedbackFilters>({ kind: "all", status: "pending", search: "" });
  const ultimaConsulta = useRef(0);
  const [pendentesCatalogo, setPendentesCatalogo] = useState<{ projects: number; skills: number }>({ projects: 0, skills: 0 });

  useEffect(() => {
    let ativo = true;
    listPendingCatalogSuggestions()
      .then((itens) => {
        if (ativo) setPendentesCatalogo({ projects: itens.filter((i) => i.kind === "project").length, skills: itens.filter((i) => i.kind === "skill").length });
      })
      .catch(() => undefined);
    return () => {
      ativo = false;
    };
  }, []);

  const carregar = useCallback(async () => {
    const consulta = ++ultimaConsulta.current;
    try {
      const itens = await listFeedback();
      if (consulta !== ultimaConsulta.current) return;
      setReports(itens);
      setErro("");
    } catch (error) {
      if (consulta === ultimaConsulta.current) setErro(getFeedbackErrorMessage(error));
      throw error;
    }
  }, []);

  useEffect(() => {
    const atualizar = () => { void carregar().catch(() => undefined); };
    const aoVoltar = () => { if (document.visibilityState === "visible") atualizar(); };

    window.addEventListener(FEEDBACK_CHANGED_EVENT, atualizar);
    document.addEventListener("visibilitychange", aoVoltar);
    atualizar();

    return () => {
      ultimaConsulta.current += 1;
      window.removeEventListener(FEEDBACK_CHANGED_EVENT, atualizar);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [carregar]);

  const visiveis = useMemo(() => sortFeedback(filterFeedback(reports ?? [], filtros)), [reports, filtros]);
  const novas = (reports ?? []).filter((report) => report.status === "new").length;

  async function aoSalvar(aprovou: boolean) {
    window.dispatchEvent(new Event(FEEDBACK_CHANGED_EVENT));
    await carregar();
    if (aprovou) {
      setFiltros((current) => current.status === "new" || current.status === "seen" ? { ...current, status: "planned" } : current);
    }
  }

  return (
    <>
      <PageHeader
        title={t("feedback.title")}
        description={t("feedback.subtitle")}
      />

      {pendentesCatalogo.projects + pendentesCatalogo.skills > 0 ? (
        <p className="mb-5 rounded-lg border border-warning bg-warning-soft p-3 text-base text-text">
          {t("suggest.pendingOnFeedback", { projects: pendentesCatalogo.projects, skills: pendentesCatalogo.skills })}{" "}
          <Link className="font-semibold text-primary hover:text-primary-dark" to="/projetos?vista=lista">{t("nav.desktop./projetos")}</Link>
          {" · "}
          <Link className="font-semibold text-primary hover:text-primary-dark" to="/habilidades">{t("nav.desktop./habilidades")}</Link>
        </p>
      ) : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_200px]">
        <input
          className={selectClassName}
          placeholder={t("feedback.searchPlaceholder")}
          value={filtros.search}
          onChange={(e) => setFiltros((current) => ({ ...current, search: e.target.value }))}
        />
        <select
          aria-label={t("feedback.type")}
          className={selectClassName}
          value={filtros.kind}
          onChange={(e) => setFiltros((current) => ({ ...current, kind: e.target.value as FeedbackFilters["kind"] }))}
        >
          <option value="all">{t("feedback.allTypes")}</option>
          {feedbackKindOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          aria-label={t("feedback.status")}
          className={selectClassName}
          value={filtros.status}
          onChange={(e) => setFiltros((current) => ({ ...current, status: e.target.value as FeedbackFilters["status"] }))}
        >
          <option value="pending">{t("feedback.pending")}</option>
          <option value="all">{t("feedback.allStatuses")}</option>
          {feedbackStatusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.value === "planned" ? t("feedback.approvedOrPlanned") : option.label}
            </option>
          ))}
        </select>
      </div>

      {novas > 0 ? (
        <p className="mb-4 text-base font-semibold text-warning-dark">{t("feedback.newCount", { count: novas })}</p>
      ) : null}

      {erro ? (
        <p className="mb-4 rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p>
      ) : null}

      {reports === null && !erro ? <p className="text-lg text-muted">{t("feedback.loading")}</p> : null}

      {reports !== null && visiveis.length === 0 ? (
        <Card>
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <MessageSquare className="h-8 w-8 text-muted" aria-hidden="true" />
            <p className="text-lg font-semibold">{reports.length === 0 ? t("feedback.none") : t("feedback.noneFiltered")}</p>
            {reports.length === 0 ? (
              <p className="text-muted">{t("feedback.noneHint")}</p>
            ) : null}
          </div>
        </Card>
      ) : null}

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        {visiveis.map((report) => (
          <FeedbackCard key={report.id} report={report} onSaved={aoSalvar} />
        ))}
      </div>
    </>
  );
}
