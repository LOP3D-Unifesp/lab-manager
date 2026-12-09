import { FormEvent, useState } from "react";

import { useT } from "../../i18n";
import { criarDataNoFuso, getDataNoFuso, getHorarioNoFuso, getMensagemErroReserva, type MaintenanceBlock } from "../../lib/domain";
import { updateMaintenanceBlock } from "../../lib/supabaseRepository";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Field } from "../ui/Field";
import { Input, Textarea } from "../ui/Input";
import { Modal } from "../ui/Modal";

type Props = {
  block: MaintenanceBlock;
  equipmentName: string;
  timezone: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
};

const paraCampo = (iso: string, timezone: string) => `${getDataNoFuso(new Date(iso), timezone)}T${getHorarioNoFuso(new Date(iso), timezone)}`;

// Altera o período, o motivo e as observações de uma manutenção agendada.
export function EditMaintenanceBlockModal({ block, equipmentName, onClose, onSaved, timezone }: Props) {
  const t = useT();
  const [reason, setReason] = useState(block.reason);
  const [notes, setNotes] = useState(block.notes ?? "");
  const [startsAt, setStartsAt] = useState(paraCampo(block.starts_at, timezone));
  const [endsAt, setEndsAt] = useState(paraCampo(block.ends_at, timezone));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const [startDate, startTime] = startsAt.split("T");
    const [endDate, endTime] = endsAt.split("T");
    const start = criarDataNoFuso(startDate ?? "", startTime ?? "", timezone);
    const end = criarDataNoFuso(endDate ?? "", endTime ?? "", timezone);
    if (!start || !end || end <= start) {
      setError(t("bookingError.invalid_interval"));
      return;
    }
    try {
      setSaving(true);
      setError("");
      await updateMaintenanceBlock({ blockId: block.id, startsAt: start.toISOString(), endsAt: end.toISOString(), reason, notes });
      await onSaved();
    } catch (reasonError) {
      setError(getMensagemErroReserva(reasonError));
    } finally {
      setSaving(false);
    }
  }

  const changed = reason !== block.reason || notes !== (block.notes ?? "") || startsAt !== paraCampo(block.starts_at, timezone) || endsAt !== paraCampo(block.ends_at, timezone);

  return (
    <Modal title={t("maintenanceBlock.editTitle", { name: equipmentName })} onClose={onClose} unsaved={changed} trackInputs={false}>
      <form className="grid gap-4" onSubmit={submit}>
        <Field label={t("start.reason")}>
          <Input required autoFocus value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("start.scheduleStart")}>
            <Input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
          </Field>
          <Field label={t("start.scheduleEnd")}>
            <Input required type="datetime-local" min={startsAt || undefined} value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
          </Field>
        </div>
        <Field label={t("start.notes")}>
          <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        {error ? <Alert>{error}</Alert> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" disabled={saving}>{saving ? t("common.saving") : t("common.save")}</Button>
        </div>
      </form>
    </Modal>
  );
}
