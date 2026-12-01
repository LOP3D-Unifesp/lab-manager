import { FormEvent, useState } from "react";

import { useT } from "../../i18n";
import { getMensagemErroReserva, getOpcoesDeAtraso, type EquipmentBooking } from "../../lib/domain";
import { reportBookingDelay } from "../../lib/supabaseRepository";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

type Props = {
  booking: EquipmentBooking;
  equipmentName: string;
  formatDateTime: (value: string) => string;
  onDone: () => void | Promise<void>;
  onClose: () => void;
};

// Quem está usando a máquina diz quando ela fica livre; só a próxima pessoa da fila é avisada.
export function DelayModal({ booking, equipmentName, formatDateTime, onClose, onDone }: Props) {
  const t = useT();
  const [options] = useState(() => getOpcoesDeAtraso(new Date()));
  const [choice, setChoice] = useState<string | null>(options[1]?.expectedFreeAt ?? null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(value: string | null) {
    try {
      setSaving(true);
      setError("");
      await reportBookingDelay(booking.id, value);
      await onDone();
    } catch (caught) {
      setError(getMensagemErroReserva(caught));
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (choice) void save(choice);
  }

  return (
    <Modal title={t("delay.title", { equipment: equipmentName })} description={booking.project_name} onClose={onClose}>
      <form className="grid gap-4" onSubmit={submit}>
        <p className="text-sm text-muted">{t("delay.hint")}</p>
        <fieldset className="grid gap-2">
          <legend className="sr-only">{t("delay.action")}</legend>
          {options.map((option) => (
            <label
              key={option.minutes}
              className={[
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-base font-semibold text-text transition hover:border-primary",
                choice === option.expectedFreeAt ? "border-primary bg-primary-soft" : "border-border bg-surface",
              ].join(" ")}
            >
              <input checked={choice === option.expectedFreeAt} className="h-4 w-4 accent-primary" name="atraso" type="radio" onChange={() => setChoice(option.expectedFreeAt)} />
              {t("delay.option", { time: formatDateTime(option.expectedFreeAt) })}
            </label>
          ))}
        </fieldset>
        {error ? <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{error}</p> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          {booking.expected_free_at ? (
            <Button variant="ghostDanger" disabled={saving} onClick={() => void save(null)}>
              {t("delay.clear")}
            </Button>
          ) : null}
          <Button type="submit" disabled={saving || !choice}>
            {saving ? t("common.saving") : t("delay.confirm")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
