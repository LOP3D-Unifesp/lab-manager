import { Check, Clock, X } from "lucide-react";

import { useT } from "../../i18n";
import { getRotuloDaAcao, isAwaitingCompletion, type BookingStatus, type EquipmentBooking } from "../../lib/domain";
import { ProjectName } from "../projetos/ProjectName";
import { Button } from "../ui/Button";
import { StatusBadge } from "../ui/StatusBadge";

type Props = {
  bookings: EquipmentBooking[];
  now: Date;
  /** Quem reservou e a coordenação registram o resultado. */
  canManage: (booking: EquipmentBooking) => boolean;
  canExtend: (booking: EquipmentBooking) => boolean;
  onExtend: (booking: EquipmentBooking) => void;
  /** Quem está usando avisa quando a máquina fica livre. */
  onDelay: (booking: EquipmentBooking) => void;
  disabled: boolean;
  /** Clicar na reserva a destaca na linha do tempo. */
  selectedId: string | null;
  onSelect: (booking: EquipmentBooking) => void;
  equipmentName: (equipmentId: string) => string;
  /** Impressora: o resultado é "Concluir" ou "Falhou"; os demais equipamentos são devolvidos. */
  prints: (equipmentId: string) => boolean;
  personName: (profileId: string) => string;
  formatDateTime: (value: string) => string;
  onChangeStatus: (booking: EquipmentBooking, status: BookingStatus) => void;
};

// Tudo que está em andamento, de qualquer data: o que passou do horário não pode sumir sem alguém marcar o resultado.
export function InProgressBookings({ bookings, canExtend, canManage, disabled, equipmentName, formatDateTime, now, onChangeStatus, onDelay, onExtend, onSelect, personName, prints, selectedId }: Props) {
  const t = useT();
  const running = bookings
    .filter((booking) => booking.status === "in_progress")
    .sort((a, b) => new Date(a.ends_at).getTime() - new Date(b.ends_at).getTime());
  if (running.length === 0) return null;
  const waitingCount = running.filter((booking) => isAwaitingCompletion(booking, now)).length;

  return (
    <section className="mb-5 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-xl font-bold text-text">{t("bookings.inProgressTitle", { count: running.length })}</h3>
        {waitingCount > 0 ? <StatusBadge label={t("bookings.awaitingCount", { count: waitingCount })} variant="warning" /> : null}
      </div>
      {waitingCount > 0 && !running.some((booking) => isAwaitingCompletion(booking, now) && canManage(booking)) ? (
        <p className="mt-1 text-sm font-semibold text-muted">{t("bookings.askOwner")}</p>
      ) : null}
      <ul className="mt-3 grid gap-2">
        {running.map((booking) => {
          const waiting = isAwaitingCompletion(booking, now);
          return (
            <li
              key={booking.id}
              id={`andamento-${booking.id}`}
              className={["flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border bg-surface p-3", selectedId === booking.id ? "border-primary ring-1 ring-primary" : "border-border"].join(" ")}
            >
              {/* Não é um <button> porque o conteúdo tem blocos; o teclado entra com Enter ou Espaço. */}
              <div
                role="button"
                tabIndex={0}
                title={t("bookings.showOnTimeline")}
                className="min-w-[14rem] flex-1 cursor-pointer rounded-md outline-none transition focus-visible:ring-2 focus-visible:ring-primary"
                onClick={() => onSelect(booking)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(booking);
                  }
                }}
              >
                <ProjectName projectId={booking.project_id} name={booking.project_name} className="!text-base" />
                <p className="break-words text-base font-bold text-text">{equipmentName(booking.equipment_id)}</p>
                <p className="text-base text-muted">
                  {personName(booking.profile_id)} ·{" "}
                  <span className={waiting ? "font-semibold text-warning-dark" : ""}>
                    {t(waiting ? "bookings.endedAt" : "bookings.endsAt", { time: formatDateTime(booking.ends_at) })}
                  </span>
                </p>
                {booking.pickup_location ? <p className="break-words text-sm text-muted">{t("bookings.pickupAt", { place: booking.pickup_location })}</p> : null}
                {booking.expected_free_at ? <p className="text-sm font-semibold text-warning-dark">{t("delay.forecast", { time: formatDateTime(booking.expected_free_at) })}</p> : null}
              </div>
              {canManage(booking) ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button className="min-h-11" variant="ghost" disabled={disabled} onClick={() => onDelay(booking)}>
                    <Clock className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t("delay.action")}
                  </Button>
                  {canExtend(booking) ? (
                    <Button className="min-h-11" variant="ghost" disabled={disabled} onClick={() => onExtend(booking)}>
                      <Clock className="mr-2 h-4 w-4" aria-hidden="true" />
                      {t("extend.action")}
                    </Button>
                  ) : null}
                  <Button className="min-h-11" variant="ghostDanger" disabled={disabled} onClick={() => onChangeStatus(booking, "failed")}>
                    <X className="mr-2 h-4 w-4" aria-hidden="true" />
                    {getRotuloDaAcao("failed", prints(booking.equipment_id))}
                  </Button>
                  <Button className="min-h-11" variant="secondary" disabled={disabled} onClick={() => onChangeStatus(booking, "completed")}>
                    <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                    {getRotuloDaAcao("completed", prints(booking.equipment_id))}
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
