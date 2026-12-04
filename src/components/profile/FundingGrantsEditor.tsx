import { ExternalLink, FileText, Paperclip, Plus, Trash2 } from "lucide-react";
import { useRef, type ReactNode } from "react";

import { t } from "../../i18n";
import { formatMoneyField, parseMaskedMoney } from "../../lib/purchases";
import { emptyGrant, fundingAgencyOptions, type FundingAgency, type FundingGrant } from "../../lib/domain";
import { getProjectStatusLabel, isProjectOpen, type ProjectDirectoryEntry } from "../../lib/projects";
import { Button } from "../ui/Button";
import { MoneyInput } from "../ui/MoneyInput";
import { inputClassName } from "../ui/formStyles";

/** Resposta da última tentativa de entrar num projeto, mostrada junto do botão. */
const OTHER_PROJECT = "__other__";

export type JoinFeedback = { projectId: string; ok: boolean; message: string };

type FundingGrantsEditorProps = {
  value: FundingGrant[];
  onChange: (grants: FundingGrant[]) => void;
  /** Projetos que podem receber a bolsa. */
  projects: ProjectDirectoryEntry[];
  onRequestJoin: (projectId: string) => void;
  /** Coordenador entra no projeto sem esperar aprovação. */
  canJoinDirectly: boolean;
  joinFeedback: JoinFeedback | null;
  joiningProjectId: string | null;
  /** Termos já anexados ({ id da bolsa: caminho }). */
  contracts: Record<string, string>;
  /** Há alterações não salvas: o anexo só vale para bolsa já salva e sem edição pendente. */
  dirty: boolean;
  contractBusyId: string | null;
  onUploadContract: (grantId: string, file: File) => void;
  onRemoveContract: (grantId: string) => void;
  onOpenContract: (path: string) => void;
  disabled?: boolean;
};

type ContractRowProps = {
  busy: boolean;
  dirty: boolean;
  disabled?: boolean;
  grantId: string | undefined;
  onOpen: (path: string) => void;
  onRemove: (grantId: string) => void;
  onUpload: (grantId: string, file: File) => void;
  path: string | undefined;
};

// Termo de outorga da bolsa: só vale para bolsa já salva e sem edição pendente (salvar recria as bolsas).
function ContractRow({ busy, dirty, disabled, grantId, onOpen, onRemove, onUpload, path }: ContractRowProps) {
  const input = useRef<HTMLInputElement>(null);
  const canAttach = Boolean(grantId) && !dirty;
  const hint = !grantId ? t("grants.contractSaveFirst") : dirty ? t("grants.contractSaveChanges") : t("grants.contractHint");

  return (
    <div className="grid gap-2 rounded-lg border border-dashed border-border p-3">
      <p className="text-sm font-semibold">{t("grants.contract")}</p>
      <div className="flex flex-wrap items-center gap-2">
        {path ? (
          <>
            <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <Button className="min-h-9 px-3 py-2 text-sm" onClick={() => onOpen(path)} variant="secondary">
              <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
              {t("grants.contractOpen")}
            </Button>
          </>
        ) : (
          <span className="text-sm text-muted">{t("grants.contractNone")}</span>
        )}
        <Button
          className="min-h-9 px-3 py-2 text-sm"
          disabled={disabled || busy || !canAttach}
          onClick={() => input.current?.click()}
          variant="secondary"
        >
          <Paperclip className="mr-2 h-4 w-4" aria-hidden="true" />
          {busy ? t("grants.contractSending") : path ? t("grants.contractReplace") : t("grants.contractAttach")}
        </Button>
        {path && grantId ? (
          <Button className="min-h-9 px-3 py-2 text-sm" disabled={disabled || busy || !canAttach} onClick={() => onRemove(grantId)} variant="ghost">
            {t("grants.contractRemove")}
          </Button>
        ) : null}
        <input
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file && grantId) onUpload(grantId, file);
          }}
          ref={input}
          type="file"
        />
      </div>
      <p className="text-sm text-muted">{hint}</p>
    </div>
  );
}

function Field({ children, label, required }: { children: ReactNode; label: string; required?: boolean }) {
  return (
    <label className="grid min-w-0 gap-2 text-sm font-semibold">
      <span>
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-0.5 text-danger">
            *
          </span>
        ) : null}
      </span>
      {children}
    </label>
  );
}

export function FundingGrantsEditor({
  canJoinDirectly,
  contractBusyId,
  contracts,
  dirty,
  disabled,
  joinFeedback,
  joiningProjectId,
  onChange,
  onOpenContract,
  onRemoveContract,
  onRequestJoin,
  onUploadContract,
  projects,
  value,
}: FundingGrantsEditorProps) {
  function updateGrant(index: number, patch: Partial<FundingGrant>) {
    onChange(value.map((grant, i) => (i === index ? { ...grant, ...patch } : grant)));
  }

  return (
    <div className="grid gap-3">
      {value.length > 0 ? <p className="text-sm text-muted">{t("grants.requiredLegend")}</p> : null}
      {value.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-background p-3 text-base text-muted">{t("grants.none")}</p>
      ) : (
        value.map((grant, index) => {
          const project = projects.find((item) => item.id === grant.project_id);
          const feedback = project && joinFeedback?.projectId === project.id ? joinFeedback : null;
          const waiting = project?.my_request_status === "pending" && !canJoinDirectly;
          return (
            <div key={index} className="grid gap-3 rounded-lg border border-border bg-background p-3 sm:p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-base font-bold text-text">{t("grants.itemTitle", { n: index + 1 })}</p>
                <Button
                  aria-label={t("grants.remove")}
                  className="min-h-9 px-3 py-2 text-sm"
                  disabled={disabled}
                  onClick={() => onChange(value.filter((_, i) => i !== index))}
                  variant="danger"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("grants.project")} required>
                  <select
                    className={inputClassName}
                    disabled={disabled}
                    onChange={(event) => {
                      const chosen = event.target.value;
                      if (chosen === OTHER_PROJECT) updateGrant(index, { project_id: null, suggested_project_name: grant.suggested_project_name ?? "" });
                      else updateGrant(index, { project_id: chosen || null, suggested_project_name: null });
                    }}
                    value={grant.project_id ?? (grant.suggested_project_name != null ? OTHER_PROJECT : "")}
                  >
                    <option value="">{t("grants.chooseProject")}</option>
                    <option value={OTHER_PROJECT}>{t("grants.otherProject")}</option>
                    {projects.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                        {isProjectOpen(item.status) ? "" : ` · ${getProjectStatusLabel(item.status)}`}
                        {item.is_member ? "" : ` (${t("grants.notMember")})`}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label={t("grants.agency")} required>
                  <select
                    className={inputClassName}
                    disabled={disabled}
                    onChange={(event) => {
                      const agency = event.target.value as FundingAgency;
                      updateGrant(index, { agency, agency_other: agency === "other" ? grant.agency_other : null });
                    }}
                    value={grant.agency === "sus" ? "fap" : grant.agency}
                  >
                    {fundingAgencyOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {!grant.project_id && grant.suggested_project_name != null ? (
                <div className="grid gap-2 rounded-lg border border-border bg-surface p-3">
                  <Field label={t("grants.otherName")} required>
                    <input
                      className={inputClassName}
                      disabled={disabled}
                      maxLength={200}
                      onChange={(event) => updateGrant(index, { suggested_project_name: event.target.value })}
                      value={grant.suggested_project_name}
                    />
                  </Field>
                  <p className="text-sm text-muted">{t("grants.otherHint")}</p>
                </div>
              ) : null}
              {project && !project.is_member ? (
                <div className="grid gap-2 rounded-lg border border-warning bg-warning-soft p-3 text-sm text-text">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="min-w-0">
                      {waiting ? t("grants.joinPending") : canJoinDirectly ? t("grants.joinHintCoordinator") : t("grants.joinHint")}
                    </span>
                    {waiting ? null : (
                      <Button
                        className="min-h-11"
                        disabled={disabled || joiningProjectId === project.id}
                        onClick={() => onRequestJoin(project.id)}
                        variant="secondary"
                      >
                        {canJoinDirectly ? t("grants.joinNow") : t("grants.requestJoin")}
                      </Button>
                    )}
                  </div>
                  {feedback && !feedback.ok ? (
                    <p role="alert" className="font-semibold text-danger-dark">
                      {feedback.message}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {feedback?.ok ? (
                <p role="status" className="rounded-lg border border-success bg-success-soft p-3 text-sm font-semibold text-success-dark">
                  {feedback.message}
                </p>
              ) : null}

              {grant.agency === "other" ? (
                <Field label={t("grants.whichAgency")} required>
                  <input
                    className={inputClassName}
                    disabled={disabled}
                    maxLength={120}
                    onChange={(event) => updateGrant(index, { agency_other: event.target.value })}
                    value={grant.agency_other ?? ""}
                  />
                </Field>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label={t("grants.monthlyValue")} required>
                  <MoneyInput
                    className={inputClassName}
                    disabled={disabled}
                    onChange={(text) => updateGrant(index, { monthly_value: parseMaskedMoney(text) })}
                    value={grant.monthly_value === null ? "" : formatMoneyField(grant.monthly_value)}
                  />
                </Field>
                <Field label={t("grants.weeklyHours")} required>
                  <input
                    className={inputClassName}
                    disabled={disabled}
                    inputMode="numeric"
                    max={60}
                    min={1}
                    onChange={(event) => updateGrant(index, { weekly_hours: event.target.value ? Number(event.target.value) : null })}
                    type="number"
                    value={grant.weekly_hours ?? ""}
                  />
                </Field>
                <Field label={t("grants.startDate")} required>
                  <input
                    className={inputClassName}
                    disabled={disabled}
                    onChange={(event) => updateGrant(index, { start_date: event.target.value || null })}
                    type="date"
                    value={grant.start_date ?? ""}
                  />
                </Field>
                <Field label={t("grants.endDate")} required>
                  <input
                    className={inputClassName}
                    disabled={disabled}
                    min={grant.start_date ?? undefined}
                    onChange={(event) => updateGrant(index, { end_date: event.target.value || null })}
                    type="date"
                    value={grant.end_date ?? ""}
                  />
                </Field>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("grants.name")}>
                  <input
                    className={inputClassName}
                    disabled={disabled}
                    maxLength={120}
                    onChange={(event) => updateGrant(index, { grant_name: event.target.value || null })}
                    placeholder={t("profile.optional")}
                    value={grant.grant_name ?? ""}
                  />
                </Field>
                <Field label={t("grants.processNumber")}>
                  <input
                    className={inputClassName}
                    disabled={disabled}
                    maxLength={60}
                    onChange={(event) => updateGrant(index, { process_number: event.target.value || null })}
                    placeholder={t("profile.optional")}
                    value={grant.process_number ?? ""}
                  />
                </Field>
              </div>

              <ContractRow
                busy={contractBusyId !== null && contractBusyId === grant.id}
                dirty={dirty}
                disabled={disabled}
                grantId={grant.id}
                onOpen={onOpenContract}
                onRemove={onRemoveContract}
                onUpload={onUploadContract}
                path={grant.id ? contracts[grant.id] : undefined}
              />
            </div>
          );
        })
      )}

      <div>
        <Button className="min-h-9 px-3 py-2 text-sm" disabled={disabled} onClick={() => onChange([...value, emptyGrant()])} variant="secondary">
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          {t("grants.add")}
        </Button>
      </div>
    </div>
  );
}
