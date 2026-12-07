import { getLocale, t } from "../i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { FEEDBACK_CHANGED_EVENT } from "../components/feedback/FeedbackProvider";
import { FeedbackSummary } from "../components/feedback/FeedbackSummary";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { Field } from "../components/ui/Field";
import { Input, Select, Textarea } from "../components/ui/Input";
import {
  FEEDBACK_TASK_PROJECT_NAME,
  canApproveFeedback,
  feedbackKindOptions,
  feedbackStatusOptions,
  filterFeedback,
  getFeedbackErrorMessage,
  sortFeedback,
  type FeedbackFilters,
  type FeedbackReport,
  type FeedbackStatus,
} from "../lib/feedback";
import { describeUserAgent } from "../lib/userAgent";
import { approveFeedbackToTask, listFeedback, updateFeedback } from "../lib/supabaseRepository";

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
    <FeedbackSummary
      author={report.author_name ?? t("feedback.removedPerson")}
      meta={`${report.author_name ?? t("feedback.removedPerson")} · ${formatDate(report.created_at)}`}
      report={report}
    >
      <p className="text-sm text-muted">
        {report.page_path ? (
          <>
            Página:{" "}
            <Link className="font-semibold text-primary underline" to={report.page_path}>
              {report.page_path}
            </Link>
          </>
        ) : null}
        {report.user_agent ? <span className="block max-w-full truncate" title={report.user_agent}>{describeUserAgent(report.user_agent)}</span> : null}
      </p>

      {report.task && report.task_id ? (
        <Link className="w-fit font-semibold text-primary underline" to={`/projetos/${report.task.project_id}?tarefa=${report.task_id}&aba=details`}>
          {t("feedback.openTask")}
        </Link>
      ) : null}
      <form className="grid items-start gap-3 border-t border-border pt-3 sm:grid-cols-[200px_1fr_auto]" onSubmit={(event) => { event.preventDefault(); void salvar(); }}>
        <Field label={t("feedback.status")}>
          <Select disabled={salvando} value={status} onChange={(e) => setStatusEditado(e.target.value as FeedbackStatus)}>
            {feedbackStatusOptions.map((option) => {
              const aprovada = temAprovacao && option.value === "planned" && !(report.status === "planned" && report.task_id === null);
              return (
                <option key={option.value} value={option.value} disabled={aprovada && !podeAprovar && report.task_id === null}>
                  {aprovada ? t("feedback.approved") : option.label}
                </option>
              );
            })}
          </Select>
        </Field>
        <Field label={t("feedback.internalNote")}>
          <Textarea
            rows={2}
            disabled={salvando}
            value={note}
            onChange={(e) => setNoteEditada(e.target.value)}
          />
        </Field>
        {criarTarefa ? (
          <Field className="sm:col-span-2 sm:row-start-2" label={t("feedback.taskTitle")} hint={t("feedback.taskDestination", { project: FEEDBACK_TASK_PROJECT_NAME })}>
            <Input disabled={salvando} required value={titulo} onChange={(event) => setTitulo(event.target.value)} />
          </Field>
        ) : null}
        <div className="sm:col-start-3 sm:row-start-1 sm:pt-8">
          <Button disabled={!podeSalvar} type="submit">
            {salvando ? t("common.saving") : criarTarefa ? t("feedback.createTask") : t("common.save")}
          </Button>
        </div>
      </form>
      {erro ? <Alert>{erro}</Alert> : null}
    </FeedbackSummary>
  );
}

export function Feedback() {
  const [reports, setReports] = useState<FeedbackReport[] | null>(null);
  const [erro, setErro] = useState("");
  const [filtros, setFiltros] = useState<FeedbackFilters>({ kind: "all", status: "pending", search: "" });
  const ultimaConsulta = useRef(0);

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
      <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_200px]">
        <Input
          placeholder={t("feedback.searchPlaceholder")}
          value={filtros.search}
          onChange={(e) => setFiltros((current) => ({ ...current, search: e.target.value }))}
        />
        <Select
          aria-label={t("feedback.type")}
          value={filtros.kind}
          onChange={(e) => setFiltros((current) => ({ ...current, kind: e.target.value as FeedbackFilters["kind"] }))}
        >
          <option value="all">{t("feedback.allTypes")}</option>
          {feedbackKindOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t("feedback.status")}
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
        </Select>
      </div>

      {novas > 0 ? (
        <p className="mb-4 text-base font-semibold text-warning-dark">{t("feedback.newCount", { count: novas })}</p>
      ) : null}

      {erro ? <Alert className="mb-4">{erro}</Alert> : null}

      {reports === null && !erro ? <p className="text-lg text-muted">{t("feedback.loading")}</p> : null}

      {reports !== null && visiveis.length === 0 ? (
        <EmptyState title={reports.length === 0 ? t("feedback.none") : t("feedback.noneFiltered")}>
          {reports.length === 0 ? t("feedback.noneHint") : null}
        </EmptyState>
      ) : null}

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        {visiveis.map((report) => (
          <FeedbackCard key={report.id} report={report} onSaved={aoSalvar} />
        ))}
      </div>
    </>
  );
}
