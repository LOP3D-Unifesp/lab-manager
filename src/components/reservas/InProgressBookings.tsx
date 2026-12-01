import { Check, X } from "lucide-react";

import { useT } from "../../i18n";
import { isAwaitingCompletion, type BookingStatus, type EquipmentBooking } from "../../lib/domain";
import { ProjectName } from "../projetos/ProjectName";
import { Button } from "../ui/Button";
import { StatusBadge } from "../ui/StatusBadge";

type Props = {
  bookings: EquipmentBooking[];
  now: Date;
  canFinish: boolean;
  disabled: boolean;
  equipmentName: (equipmentId: string) => string;
  personName: (profileId: string) => string;
  formatDateTime: (value: string) => string;
  onChangeStatus: (booking: EquipmentBooking, status: BookingStatus) => void;
};

// Tudo que está em andamento, de qualquer data: o que passou do horário não pode sumir sem alguém marcar o resultado.
export function InProgressBookings({ bookings, canFinish, disabled, equipmentName, formatDateTime, now, onChangeStatus, personName }: Props) {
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
      {waitingCount > 0 && !canFinish ? <p className="mt-1 text-sm font-semibold text-muted">{t("bookings.askCoordinator")}</p> : null}
      <ul className="mt-3 grid gap-2">
        {running.map((booking) => {
          const waiting = isAwaitingCompletion(booking, now);
          return (
            <li key={booking.id} id={`andamento-${booking.id}`} className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <ProjectName projectId={booking.project_id} name={booking.project_name} />
                <p className="break-words text-base font-bold text-text">{equipmentName(booking.equipment_id)}</p>
                <p className="text-sm text-muted">
                  {personName(booking.profile_id)} ·{" "}
                  <span className={waiting ? "font-semibold text-warning-dark" : ""}>
                    {t(waiting ? "bookings.endedAt" : "bookings.endsAt", { time: formatDateTime(booking.ends_at) })}
                  </span>
                </p>
              </div>
              {canFinish ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button className="min-h-11" variant="ghostDanger" disabled={disabled} onClick={() => onChangeStatus(booking, "failed")}>
                    <X className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t("bookings.action.failed")}
                  </Button>
                  <Button className="min-h-11" variant="secondary" disabled={disabled} onClick={() => onChangeStatus(booking, "completed")}>
                    <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t("bookings.action.completed")}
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
