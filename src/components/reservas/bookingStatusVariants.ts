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
export function getBookingBadge(booking: Pick<EquipmentBooking, "status" | "ends_at">, now: Date = new Date()) {
  if (isAwaitingCompletion(booking, now)) return { label: t("bookings.awaitingCompletion"), variant: "warning" as StatusVariant };
  return { label: getBookingStatusLabel(booking.status), variant: bookingStatusVariants[booking.status] };
}
