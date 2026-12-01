import { useT } from "../../i18n";
import { FormEvent, useEffect, useMemo, useState } from "react";

import { criarDataNoFuso, getMensagemErroReserva, type Equipment, type MaintenanceBlock } from "../../lib/domain";
import { formatMaintenanceDateTime, getMaintenanceErrorMessage, splitAffectedBookings, type BookingSlot } from "../../lib/maintenance";
import { createMaintenanceBlock, listActiveBookingsForEquipment, startEquipmentMaintenance } from "../../lib/supabaseRepository";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { inputClassName } from "../ui/formStyles";

function BookingList({ bookings, timezone }: { bookings: BookingSlot[]; timezone: string }) {
  const t = useT();
  return (
    <ul className="grid gap-1 text-base text-text">
      {bookings.map((booking) => (
        <li key={booking.id}>
          <span className="font-semibold">{booking.project_name}</span>
          {booking.person ? ` · ${booking.person}` : ""} ·{" "}
          {t("start.bookingLine", { from: formatMaintenanceDateTime(booking.starts_at, timezone), to: formatMaintenanceDateTime(booking.ends_at, timezone) })}
        </li>
      ))}
    </ul>
  );
}

type StartMaintenanceModalProps = {
  equipment: Equipment;
  timezone: string;
  onClose: () => void;
  onDone: () => Promise<void> | void;
  onScheduled?: (block: MaintenanceBlock) => void;
};

// O equipamento entra em manutenção agora e fica assim até ser liberado; a previsão de volta é só um aviso.
export function StartMaintenanceModal({ equipment, onClose, onDone, onScheduled, timezone }: StartMaintenanceModalProps) {
  const t = useT();
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [expectedReturn, setExpectedReturn] = useState("");
  const [bookings, setBookings] = useState<BookingSlot[] | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [agendada, setAgendada] = useState(false);
  const [inicioAgendado, setInicioAgendado] = useState("");
  const [fimAgendado, setFimAgendado] = useState("");

  useEffect(() => {
    let ativo = true;
    listActiveBookingsForEquipment(equipment.id)
      .then((data) => ativo && setBookings(data))
      .catch(() => ativo && setBookings([]));
    return () => {
      ativo = false;
    };
  }, [equipment.id]);

  const { cancellable, running } = useMemo(() => splitAffectedBookings(bookings ?? [], new Date()), [bookings]);

  async function confirmar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (salvando) return;
    if (!reason.trim()) {
      setErro(t("maintenanceError.reason_required"));
      return;
    }
    try {
      setSalvando(true);
      setErro("");
      if (agendada && onScheduled) {
        const [dataInicio, horaInicio] = inicioAgendado.split("T");
        const [dataFim, horaFim] = fimAgendado.split("T");
        const inicio = criarDataNoFuso(dataInicio ?? "", horaInicio ?? "", timezone);
        const fim = criarDataNoFuso(dataFim ?? "", horaFim ?? "", timezone);
        if (!inicio || !fim || fim <= inicio) {
          setErro(t("bookingError.invalid_interval"));
          return;
        }
        const bloco = await createMaintenanceBlock({ equipmentId: equipment.id, startsAt: inicio.toISOString(), endsAt: fim.toISOString(), reason, notes });
        onScheduled(bloco);
        return;
      }
      await startEquipmentMaintenance({
        equipmentId: equipment.id,
        reason: reason.trim(),
        notes: notes.trim() || null,
        expectedReturnOn: expectedReturn || null,
        cancelBookings: cancelar && cancellable.length > 0,
      });
      await onDone();
    } catch (error) {
      setErro(agendada ? getMensagemErroReserva(error) : getMaintenanceErrorMessage(error));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      title={t("start.title", { name: equipment.name })}
      description={t(agendada ? "start.scheduleHint" : "start.hint")}
      onClose={() => { if (!salvando) onClose(); }}
    >
      {onScheduled ? (
        <div role="group" aria-label={t("start.mode")} className="mb-4 flex flex-wrap gap-2">
          {[false, true].map((scheduled) => (
            <Button
              key={String(scheduled)} variant={agendada === scheduled ? "primary" : "secondary"}
              aria-pressed={agendada === scheduled} disabled={salvando}
              onClick={() => { setAgendada(scheduled); setErro(""); }}
            >
              {t(scheduled ? "start.scheduleMode" : "start.nowMode")}
            </Button>
          ))}
        </div>
      ) : null}
      <form className="grid gap-4" onSubmit={confirmar}>
        <label className="grid gap-2 text-base font-semibold text-text">
          {t("start.reason")}
          <input
            autoFocus
            className={inputClassName}
            placeholder={t("start.reasonPlaceholder")}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {agendada ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-2 text-base font-semibold text-text">
              {t("start.scheduleStart")}
              <input required className={inputClassName} type="datetime-local" value={inicioAgendado} onChange={(e) => setInicioAgendado(e.target.value)} />
            </label>
            <label className="grid gap-2 text-base font-semibold text-text">
              {t("start.scheduleEnd")}
              <input required className={inputClassName} type="datetime-local" min={inicioAgendado || undefined} value={fimAgendado} onChange={(e) => setFimAgendado(e.target.value)} />
            </label>
          </div>
        ) : (
          <label className="grid gap-2 text-base font-semibold text-text">
            {t("start.expectedReturn")}
            <input className={inputClassName} type="date" value={expectedReturn} onChange={(e) => setExpectedReturn(e.target.value)} />
            <span className="text-sm font-normal text-muted">{t("start.expectedReturnHint")}</span>
          </label>
        )}
        <label className="grid gap-2 text-base font-semibold text-text">
          {t("start.notes")}
          <textarea className={`${inputClassName} min-h-20 py-3`} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        {!agendada && cancellable.length > 0 ? (
          <div className="grid gap-3 rounded-lg border border-warning-dark bg-warning-soft p-4">
            <p className="text-base font-semibold text-text">
              {t("start.futureBookings", { count: cancellable.length })}
            </p>
            <BookingList bookings={cancellable} timezone={timezone} />
            <label className="flex items-start gap-2 text-base font-semibold text-text">
              <input checked={cancelar} className="mt-1 h-4 w-4 accent-primary" type="checkbox" onChange={(e) => setCancelar(e.target.checked)} />
              {t("start.cancelBookings")}
            </label>
            {!cancelar ? (
              <p className="text-sm text-muted">{t("start.keepBookingsHint")}</p>
            ) : null}
          </div>
        ) : null}

        {!agendada && running.length > 0 ? (
          <div className="grid gap-2 rounded-lg border border-border bg-background p-4">
            <p className="text-base font-semibold text-text">{t("start.running")}</p>
            <BookingList bookings={running} timezone={timezone} />
          </div>
        ) : null}

        {erro ? (
          <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p>
        ) : null}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" disabled={salvando} onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={salvando || (!agendada && bookings === null)}>
            {salvando ? t("common.saving") : t(agendada ? "start.scheduleSubmit" : "equipment.startMaintenance")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
