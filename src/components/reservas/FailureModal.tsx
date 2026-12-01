import { FormEvent, useState } from "react";

import { useT } from "../../i18n";
import { failureReasons, getMensagemErroReserva, type EquipmentBooking, type FailureReason } from "../../lib/domain";
import { formatAmount, getSpoolLabel, parseAmount, type MaterialSpool } from "../../lib/inventory";
import { recordBookingUsage, reportBookingFailure } from "../../lib/supabaseRepository";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { inputClassName } from "../ui/formStyles";

type Props = {
  booking: EquipmentBooking;
  spool: MaterialSpool | null;
  /** Motivo já gravado: a janela passa a mostrar o que fazer em seguida. */
  registered: FailureReason | null;
  ticketOpened: boolean;
  /** Só impressoras têm "problema na impressão"; os demais equipamentos só têm problema no equipamento. */
  prints: boolean;
  /** Só quem reservou refaz a reserva: ela é criada no nome de quem clica. */
  canRetry: boolean;
  onRegistered: (reason: FailureReason, notes: string) => void | Promise<void>;
  onRetry: (changeEquipment: boolean) => void;
  onOpenTicket: () => void;
  onClose: () => void;
};

export function FailureModal({ booking, canRetry, onClose, onOpenTicket, onRegistered, onRetry, prints, registered, spool, ticketOpened }: Props) {
  const t = useT();
  const [reason, setReason] = useState<FailureReason | null>(null);
  const [notes, setNotes] = useState("");
  const [amount, setAmount] = useState(booking.consumed_amount ? String(booking.consumed_amount) : "");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason) {
      setErro(t("bookingError.invalid_failure_reason"));
      return;
    }
    const quantidade = spool && amount.trim() ? parseAmount(amount) : null;
    if (spool && amount.trim() && quantidade === null) {
      setErro(t("failure.errAmount"));
      return;
    }
    try {
      setSalvando(true);
      setErro("");
      await reportBookingFailure(booking.id, reason, notes.trim() || null);
      // Registrar de novo é permitido: se só o abatimento falhar, a pessoa pode tentar outra vez.
      if (quantidade !== null) await recordBookingUsage(booking.id, quantidade);
      await onRegistered(reason, notes.trim());
    } catch (error) {
      setErro(getMensagemErroReserva(error));
    } finally {
      setSalvando(false);
    }
  }

  if (registered) {
    const proximo = registered === "print" ? "failure.nextPrint" : registered === "machine" ? "failure.nextMachine" : "failure.nextUnknown";
    return (
      <Modal title={t("failure.saved")} description={booking.project_name} onClose={onClose}>
        <div className="grid gap-4">
          {ticketOpened ? <p className="text-base font-semibold text-text">{t("failure.ticketOpened")}</p> : null}
          <p className="text-base text-text">{t(!canRetry && registered !== "unknown" ? "failure.ownerRetries" : proximo)}</p>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:flex-wrap sm:justify-end">
            <Button variant="ghost" onClick={onClose}>
              {t("common.close")}
            </Button>
            {registered === "print" && canRetry ? <Button onClick={() => onRetry(false)}>{t("failure.retry")}</Button> : null}
            {registered === "machine" && canRetry ? (
              <Button variant={ticketOpened ? "primary" : "secondary"} onClick={() => onRetry(true)}>
                {t("failure.rebook")}
              </Button>
            ) : null}
            {registered === "machine" && !ticketOpened ? <Button onClick={onOpenTicket}>{t("failure.openTicket")}</Button> : null}
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={t(prints ? "failure.save" : "failure.saveProblem")} description={booking.project_name} onClose={onClose} unsaved={Boolean(notes)}>
      <form className="grid gap-4" onSubmit={salvar}>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-base font-semibold text-text">{t("failure.question")}</legend>
          {failureReasons.filter((option) => prints || option !== "print").map((option) => (
            <label
              key={option}
              className={[
                "grid cursor-pointer gap-1 rounded-lg border p-3 transition",
                reason === option ? "border-primary bg-primary-soft" : "border-border bg-surface hover:border-primary",
              ].join(" ")}
            >
              <span className="flex items-center gap-2 text-base font-semibold text-text">
                <input checked={reason === option} className="h-4 w-4 accent-primary" name="motivo" type="radio" onChange={() => setReason(option)} />
                {t(`failureReason.${option}`)}
              </span>
              <span className="text-sm text-muted">{t(`failureHint.${option}`)}</span>
            </label>
          ))}
        </fieldset>
        <label className="grid gap-2 text-base font-semibold text-text">
          {t("failure.notes")}
          <textarea
            className="min-h-20 min-w-0 rounded-lg border border-border bg-background px-4 py-3 text-base font-normal text-text outline-none transition focus:border-primary"
            maxLength={1000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
        {spool ? (
          <label className="grid gap-2 text-base font-semibold text-text">
            {t("failure.amountOptional", { unit: spool.unit })}
            <input className={inputClassName} inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
            <span className="text-sm font-normal text-muted">
              {t("bookings.spoolRemaining", { item: getSpoolLabel(spool), amount: formatAmount(spool.current_amount, spool.unit) })}
            </span>
          </label>
        ) : null}
        {erro ? <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="danger" disabled={salvando}>
            {salvando ? t("common.saving") : t(prints ? "failure.save" : "failure.saveProblem")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
