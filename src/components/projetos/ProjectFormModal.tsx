import { useT } from "../../i18n";
import { FormEvent, useState } from "react";

import { getCatalogSuggestionErrorMessage, type CatalogSuggestion } from "../../lib/catalogSuggestions";
import { createCatalogSuggestion, createProject, resolveCatalogSuggestion, updateProject } from "../../lib/supabaseRepository";
import {
  getProjectErrorMessage,
  projectKindOptions,
  projectStatusOptions,
  type Project,
  type ProjectKind,
  type ProjectStatus,
} from "../../lib/projects";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { inputClassName } from "../ui/formStyles";

type ProjectFormModalProps = {
  project?: Project | null;
  /** Coordenação revisando uma sugestão: o formulário abre preenchido e, ao criar, a sugestão é marcada como atendida. */
  suggestion?: CatalogSuggestion | null;
  /** Quem não é coordenador: o mesmo formulário, mas envia uma sugestão em vez de criar o projeto. */
  suggestOnly?: boolean;
  onClose: () => void;
  onSaved: (projectId: string) => void;
  onSuggested?: () => void;
};

export function ProjectFormModal({ onClose, onSaved, onSuggested, project, suggestOnly, suggestion }: ProjectFormModalProps) {
  const t = useT();
  const [name, setName] = useState(project?.name ?? suggestion?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? suggestion?.description ?? "");
  const [status, setStatus] = useState<ProjectStatus>(project?.status ?? "active");
  const [kind, setKind] = useState<ProjectKind | "">(project?.kind ?? suggestion?.project_kind ?? "");
  const [startsOn, setStartsOn] = useState(project?.starts_on ?? suggestion?.starts_on ?? "");
  const [endsOn, setEndsOn] = useState(project?.ends_on ?? suggestion?.ends_on ?? "");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErro(t("projectForm.errName"));
      return;
    }
    if (startsOn && endsOn && endsOn < startsOn) {
      setErro(t("projectForm.errDates"));
      return;
    }

    const input = {
      name: trimmedName,
      description: description.trim() || null,
      status,
      kind: kind || null,
      starts_on: startsOn || null,
      ends_on: endsOn || null,
    };

    try {
      setSalvando(true);
      setErro("");
      if (suggestOnly) {
        try {
          await createCatalogSuggestion({
            kind: "project",
            name: trimmedName,
            description: input.description,
            projectKind: kind || null,
            startsOn: input.starts_on,
            endsOn: input.ends_on,
          });
        } catch (error) {
          setErro(getCatalogSuggestionErrorMessage(error));
          return;
        }
        onSuggested?.();
        return;
      }
      if (project) {
        await updateProject(project.id, input);
        onSaved(project.id);
      } else {
        const id = await createProject(input);
        if (suggestion) await resolveCatalogSuggestion(suggestion.id, "approved", { projectId: id });
        onSaved(id);
      }
    } catch (error) {
      setErro(getProjectErrorMessage(error));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      title={suggestOnly ? t("suggest.projectTitle") : project ? t("projectForm.edit") : t("projectForm.new")}
      description={
        suggestOnly
          ? t("suggest.projectHint")
          : suggestion
            ? t("suggest.reviewHint", { name: suggestion.author_name ?? "—" })
            : t("projectForm.hint")
      }
      onClose={onClose}
    >
      <form className="grid gap-4" onSubmit={salvar}>
        <label className="grid gap-2 text-base font-semibold text-text">
          {t("projectForm.name")}
          <input className={inputClassName} required value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="grid gap-2 text-base font-semibold text-text">
          {t("projectForm.description")}
          <textarea
            className={`${inputClassName} min-h-24 py-3`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label className="grid gap-2 text-base font-semibold text-text">
          {t("projectForm.kind")}
          <select className={inputClassName} value={kind} onChange={(e) => setKind(e.target.value as ProjectKind | "")}>
            <option value="">{t("projectForm.kindNone")}</option>
            {projectKindOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <div className={suggestOnly ? "grid items-start gap-4 sm:grid-cols-2" : "grid items-start gap-4 sm:grid-cols-3"}>
          {suggestOnly ? null : <label className="grid gap-2 text-base font-semibold text-text">
            {t("projectForm.status")}
            <select className={inputClassName} value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
              {projectStatusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>}
          <label className="grid gap-2 text-base font-semibold text-text">
            {t("projectForm.start")}
            <input className={inputClassName} type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </label>
          <label className="grid gap-2 text-base font-semibold text-text">
            {t("projectForm.end")}
            <input className={inputClassName} type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </label>
        </div>

        {erro ? (
          <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p>
        ) : null}

        <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={salvando}>
            {salvando ? t("common.saving") : suggestOnly ? t("suggest.send") : t("projectForm.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
