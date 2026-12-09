import { FormEvent, useEffect, useState } from "react";

import { useT } from "../../i18n";
import { formatDay, type EquipmentDedication } from "../../lib/dedications";
import { deleteDedication, listProjects, saveDedication } from "../../lib/supabaseRepository";
import { Button } from "../ui/Button";
import { Alert } from "../ui/Alert";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { Field } from "../ui/Field";
import { Input, Select } from "../ui/Input";
import { Modal } from "../ui/Modal";

type DedicationModalProps = {
  /** Equipamento já escolhido (tela de Equipamentos). Sem ele, a pessoa escolhe entre `choices`. */
  equipmentId?: string;
  equipmentName?: string;
  choices?: Array<{ id: string; name: string }>;
  dedications: EquipmentDedication[];
  today: string;
  onChanged: () => Promise<void>;
  onClose: () => void;
};

export function DedicationModal({ choices = [], dedications, equipmentId: fixedId, equipmentName, onChanged, onClose, today }: DedicationModalProps) {
  const t = useT();
  const [chosenId, setChosenId] = useState(choices.length === 1 ? choices[0].id : "");
  const equipmentId = fixedId ?? chosenId;
  const name = equipmentName ?? choices.find((choice) => choice.id === equipmentId)?.name ?? "";
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState("");
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const periods = dedications.filter((item) => item.equipment_id === equipmentId && item.ends_on >= today).sort((a, b) => a.starts_on.localeCompare(b.starts_on));

  useEffect(() => {
    listProjects()
      .then((data) => setProjects(data.filter((project) => ["planning", "active", "paused"].includes(project.status))))
      .catch(() => setError(t("dedication.error")));
  }, []);

  function reset() {
    setEditingId(null);
    setProjectId("");
    setStartsOn(today);
    setEndsOn("");
  }

  const [toRemove, setToRemove] = useState<EquipmentDedication | null>(null);

  async function run(action: () => Promise<void>) {
    setSaving(true);
    setError("");
    try {
      await action();
      await onChanged();
      reset();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "";
      setError(message.includes("dedication_overlap") ? t("dedication.overlap") : t("dedication.error"));
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(() => saveDedication({ id: editingId, equipmentId, projectId, startsOn, endsOn }));
  }

  return (
    <Modal title={name ? t("dedication.title", { name }) : t("dedication.titleAny")} description={t("dedication.hint")} onClose={onClose} trackInputs={false} unsaved={projectId !== "" || endsOn !== ""}>
      <div className="grid gap-5">
        {fixedId ? null : (
          <Field label={t("dedication.printer")}>
            <Select value={chosenId} onChange={(event) => { setChosenId(event.target.value); reset(); }}>
              <option value="">{t("dedication.choosePrinter")}</option>
              {choices.map((choice) => (
                <option key={choice.id} value={choice.id}>{choice.name}</option>
              ))}
            </Select>
          </Field>
        )}

        {equipmentId && periods.length > 0 ? (
          <section>
            <h4 className="mb-2 text-base font-bold text-text">{t("dedication.current")}</h4>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {periods.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="break-words text-base font-semibold text-text">{item.project_name}</p>
                    <p className="text-sm text-muted">{t("dedication.range", { from: formatDay(item.starts_on), to: formatDay(item.ends_on) })}</p>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      className="min-h-9 px-3 py-2 text-sm"
                      variant="ghost"
                      disabled={saving}
                      onClick={() => {
                        setEditingId(item.id);
                        setProjectId(item.project_id);
                        setStartsOn(item.starts_on);
                        setEndsOn(item.ends_on);
                      }}
                    >
                      {t("dedication.edit")}
                    </Button>
                    <Button className="min-h-9 px-3 py-2 text-sm" variant="ghost" disabled={saving} onClick={() => setToRemove(item)}>
                      {t("dedication.remove")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {equipmentId ? (
          <form className="grid gap-4" onSubmit={submit}>
            <h4 className="text-base font-bold text-text">{t(editingId ? "dedication.editing" : "dedication.new")}</h4>
            <Field label={t("dedication.project")}>
              <Select required value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                <option value="">{t("dedication.chooseProject")}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("dedication.from")}>
                <Input type="date" required value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
              </Field>
              <Field label={t("dedication.to")}>
                <Input type="date" required min={startsOn} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
              </Field>
            </div>
            {error ? <Alert>{error}</Alert> : null}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              {editingId ? <Button type="button" variant="secondary" onClick={reset}>{t("common.cancel")}</Button> : null}
              <Button type="submit" disabled={saving}>{saving ? t("common.saving") : t(editingId ? "common.save" : "dedication.add")}</Button>
            </div>
          </form>
        ) : null}
      </div>
      {toRemove ? (
        <ConfirmDialog
          title={t("dedication.removeTitle")}
          confirmLabel={t("dedication.remove")}
          busy={saving}
          onCancel={() => setToRemove(null)}
          onConfirm={async () => {
            await run(() => deleteDedication(toRemove.id));
            setToRemove(null);
          }}
        >
          {t("dedication.removeText", { project: toRemove.project_name, equipment: equipmentName ?? "" })}
        </ConfirmDialog>
      ) : null}
    </Modal>
  );
}
