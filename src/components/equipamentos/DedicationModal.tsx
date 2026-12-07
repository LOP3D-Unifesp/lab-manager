import { FormEvent, useEffect, useState } from "react";

import { useT } from "../../i18n";
import { formatDay, type EquipmentDedication } from "../../lib/dedications";
import { deleteDedication, listProjects, saveDedication } from "../../lib/supabaseRepository";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

type DedicationModalProps = {
  equipmentId: string;
  equipmentName: string;
  dedications: EquipmentDedication[];
  today: string;
  onChanged: () => Promise<void>;
  onClose: () => void;
};

const fieldClassName = "min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base font-normal text-text outline-none transition focus:border-primary";

export function DedicationModal({ dedications, equipmentId, equipmentName, onChanged, onClose, today }: DedicationModalProps) {
  const t = useT();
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
    <Modal title={t("dedication.title", { name: equipmentName })} description={t("dedication.hint")} onClose={onClose}>
      <div className="grid gap-5">
        {periods.length > 0 ? (
          <ul className="grid gap-2">
            {periods.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-3">
                <p className="min-w-0 text-base">
                  <span className="font-bold">{item.project_name}</span>
                  <span className="block text-sm text-muted">{t("dedication.range", { from: formatDay(item.starts_on), to: formatDay(item.ends_on) })}</span>
                </p>
                <div className="flex gap-2">
                  <Button
                    className="min-h-9 px-3 py-2 text-sm"
                    variant="secondary"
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
                  <Button className="min-h-9 px-3 py-2 text-sm" variant="ghost" disabled={saving} onClick={() => void run(() => deleteDedication(item.id))}>
                    {t("dedication.remove")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        <form className="grid gap-3" onSubmit={submit}>
          <label className="grid gap-1.5 text-base font-semibold">
            {t("dedication.project")}
            <select className={fieldClassName} required value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">{t("dedication.chooseProject")}</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>{project.name}</option>
              ))}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-base font-semibold">
              {t("dedication.from")}
              <input className={fieldClassName} type="date" required value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
            </label>
            <label className="grid gap-1.5 text-base font-semibold">
              {t("dedication.to")}
              <input className={fieldClassName} type="date" required min={startsOn} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
            </label>
          </div>
          {error ? <p role="alert" className="text-sm font-semibold text-danger">{error}</p> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {editingId ? (
              <Button variant="secondary" onClick={reset}>{t("common.cancel")}</Button>
            ) : null}
            <Button type="submit" disabled={saving}>{saving ? t("common.saving") : t(editingId ? "common.save" : "dedication.add")}</Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
