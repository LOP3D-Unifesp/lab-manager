import { Check, X } from "lucide-react";

import { useT } from "../../i18n";
import { isAwaitingCompletion, type BookingStatus, type EquipmentBooking } from "../../lib/domain";
import { Button } from "../ui/Button";
import { StatusBadge } from "../ui/StatusBadge";
import { getBookingBadge } from "./bookingStatusVariants";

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
  const anyWaiting = running.some((booking) => isAwaitingCompletion(booking, now));

  return (
    <section className={["mb-5 rounded-lg border p-4", anyWaiting ? "border-warning-dark bg-warning-soft" : "border-border bg-surface"].join(" ")}>
      <h3 className="text-xl font-bold text-text">{t("bookings.inProgressTitle", { count: running.length })}</h3>
      {anyWaiting && !canFinish ? <p className="mt-1 text-sm font-semibold text-muted">{t("bookings.askCoordinator")}</p> : null}
      <ul className="mt-3 grid gap-2">
        {running.map((booking) => {
          const waiting = isAwaitingCompletion(booking, now);
          const badge = getBookingBadge(booking, now);
          return (
            <li key={booking.id} id={`andamento-${booking.id}`} className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="break-words text-base font-bold text-text">
                  {equipmentName(booking.equipment_id)} · {booking.project_name}
                </p>
                <p className="text-sm font-semibold text-muted">
                  {personName(booking.profile_id)} ·{" "}
                  {t(waiting ? "bookings.endedAt" : "bookings.endsAt", { time: formatDateTime(booking.ends_at) })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge label={badge.label} variant={badge.variant} />
                {canFinish ? (
                  <>
                    <Button className="min-h-11" variant="success" disabled={disabled} onClick={() => onChangeStatus(booking, "completed")}>
                      <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                      {t("bookings.action.completed")}
                    </Button>
                    <Button className="min-h-11" variant="danger" disabled={disabled} onClick={() => onChangeStatus(booking, "failed")}>
                      <X className="mr-2 h-4 w-4" aria-hidden="true" />
                      {t("bookings.action.failed")}
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
