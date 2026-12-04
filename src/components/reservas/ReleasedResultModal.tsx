import { FormEvent, useState } from "react";

import { useT } from "../../i18n";
import { failureReasons, getFailureReasonLabel, getMensagemErroReserva, type EquipmentBooking, type FailureReason } from "../../lib/domain";
import { updateReleasedBooking } from "../../lib/supabaseRepository";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

type Props = {
  booking: EquipmentBooking;
  equipmentName: string;
  timeRange: string;
  onDone: () => void | Promise<void>;
  onClose: () => void;
};

const fieldClassName = "min-h-11 w-full rounded-lg border border-border bg-background px-3 text-base text-text outline-none transition focus:border-primary";

// Outra pessoa liberou a máquina: quem reservou conta o que aconteceu e onde a peça ficou.
export function ReleasedResultModal({ booking, equipmentName, timeRange, onClose, onDone }: Props) {
  const t = useT();
  const [worked, setWorked] = useState(true);
  const [reason, setReason] = useState<FailureReason>("unknown");
  const [notes, setNotes] = useState("");
  const [place, setPlace] = useState(booking.pickup_location ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      setSaving(true);
      setError("");
      await updateReleasedBooking(booking.id, {
        status: worked ? "completed" : "failed",
        failureReason: worked ? null : reason,
        failureNotes: worked ? null : notes.trim() || null,
        pickupLocation: place.trim() || null,
      });
      await onDone();
    } catch (caught) {
      setError(getMensagemErroReserva(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={t("results.modalTitle")} description={`${equipmentName} · ${timeRange} · ${booking.project_name}${booking.notes ? ` · ${booking.notes}` : ""}`} onClose={onClose}>
      <form className="grid gap-4" onSubmit={save}>
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="sr-only">{t("results.modalTitle")}</legend>
          {[true, false].map((value) => (
            <label
              key={String(value)}
              className={[
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-base font-semibold text-text transition hover:border-primary",
                worked === value ? "border-primary bg-primary-soft" : "border-border bg-surface",
              ].join(" ")}
            >
              <input checked={worked === value} className="h-4 w-4 accent-primary" name="resultado" type="radio" onChange={() => setWorked(value)} />
              {t(value ? "results.worked" : "results.failed")}
            </label>
          ))}
        </fieldset>
        {!worked ? (
          <>
            <label className="grid gap-1 text-base font-semibold text-text">
              {t("results.reason")}
              <select className={fieldClassName} value={reason} onChange={(event) => setReason(event.target.value as FailureReason)}>
                {failureReasons.map((item) => (
                  <option key={item} value={item}>
                    {getFailureReasonLabel(item)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-base font-semibold text-text">
              {t("results.notes")}
              <textarea className={`${fieldClassName} py-2`} maxLength={1000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
            </label>
          </>
        ) : null}
        <label className="grid gap-1 text-base font-semibold text-text">
          {t("bookings.pickupLocation")}
          <input className={fieldClassName} maxLength={200} value={place} onChange={(event) => setPlace(event.target.value)} />
        </label>
        {error ? <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{error}</p> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? t("common.saving") : t("results.save")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
