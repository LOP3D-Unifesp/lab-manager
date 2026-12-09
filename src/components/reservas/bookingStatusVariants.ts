import { t } from "../../i18n";
import { getBookingStatusLabel, isAwaitingCompletion, type BookingStatus, type EquipmentBooking } from "../../lib/domain";
import type { StatusVariant } from "../ui/StatusBadge";

const bookingStatusVariants: Record<BookingStatus, StatusVariant> = {
  pending: "warning",
  approved: "success",
  in_progress: "info",
  completed: "success",
  cancelled: "danger",
  rejected: "danger",
  failed: "danger",
};

// Rótulo e cor do status, avisando quando uma reserva em andamento já passou do horário.
export function getBookingBadge(
  booking: Pick<EquipmentBooking, "status" | "ends_at"> & Partial<Pick<EquipmentBooking, "release_kind" | "result_confirmed_at" | "cancel_reason">>,
  now: Date = new Date(),
) {
  if (isAwaitingCompletion(booking, now)) return { label: t("bookings.awaitingCompletion"), variant: "warning" as StatusVariant };
  // Outra pessoa liberou a máquina e o dono ainda não disse como terminou.
  if (booking.status === "completed" && booking.release_kind && !booking.result_confirmed_at) return { label: t("bookings.resultUnreported"), variant: "warning" as StatusVariant };
  if (booking.status === "cancelled" && booking.cancel_reason === "not_approved") return { label: t("bookings.expiredNotApproved"), variant: "danger" as StatusVariant };
  return { label: getBookingStatusLabel(booking.status), variant: bookingStatusVariants[booking.status] };
}

// Reserva para projeto e manutenção agendada usam os mesmos rótulos e cores das reservas:
// ainda não começou (Aprovada), em curso (Em andamento) ou já passou (Concluída).
export function getPeriodBadge(startsAt: Date, endsAt: Date, now: Date) {
  const status: BookingStatus = now < startsAt ? "approved" : now < endsAt ? "in_progress" : "completed";
  return { label: getBookingStatusLabel(status), variant: bookingStatusVariants[status] };
}
