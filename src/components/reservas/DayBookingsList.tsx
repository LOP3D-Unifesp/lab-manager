import { useState } from "react";
import { Pencil, Trash2, Wrench } from "lucide-react";

import { useT } from "../../i18n";
import {
  getCorReserva,
  getProximosStatusReserva,
  reservaPodeSerCancelada,
  reservaPodeSerEditada,
  type BookingStatus,
  type EquipmentBooking,
  type MaintenanceBlock,
} from "../../lib/domain";
import { Button } from "../ui/Button";
import { StatusBadge } from "../ui/StatusBadge";
import { getBookingBadge } from "./bookingStatusVariants";

type Props = {
  /** Reservas e manutenções da data escolhida. */
  bookings: EquipmentBooking[];
  maintenance: MaintenanceBlock[];
  now: Date;
  currentProfileId: string | undefined;
  isCoordinator: boolean;
  disabled: boolean;
  selectedId: string | null;
  equipmentName: (equipmentId: string) => string;
  personName: (profileId: string) => string;
  formatRange: (interval: { starts_at: string; ends_at: string }) => string;
  onEdit: (booking: EquipmentBooking) => void;
  onCancel: (booking: EquipmentBooking) => void;
  onChangeStatus: (booking: EquipmentBooking, status: BookingStatus) => void;
};

const iconButtonClassName = "inline-flex h-11 w-11 items-center justify-center rounded-md text-current opacity-70 transition hover:bg-surface/60 hover:opacity-100";

// Detalhes e ações de tudo que acontece na data, em ordem de horário.
export function DayBookingsList(props: Props) {
  const { bookings, currentProfileId, disabled, equipmentName, formatRange, isCoordinator, maintenance, now, personName, selectedId } = props;
  const t = useT();
  const [onlyMine, setOnlyMine] = useState(false);
  const visible = bookings
    .filter((booking) => !onlyMine || booking.profile_id === currentProfileId)
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  const blocks = onlyMine ? [] : maintenance;

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold text-text">{t("bookings.dayList", { count: visible.length })}</h3>
        <label className="flex min-h-11 items-center gap-2 text-base font-semibold text-text">
          <input type="checkbox" className="h-4 w-4" checked={onlyMine} onChange={(event) => setOnlyMine(event.target.checked)} />
          {t("bookings.onlyMine")}
        </label>
      </div>

      {visible.length === 0 && blocks.length === 0 ? <p className="mt-2 text-base text-muted">{t("bookings.dayEmpty")}</p> : null}

      <ul className="mt-2 grid gap-2 lg:grid-cols-2">
        {visible.map((booking) => {
          const manages = isCoordinator || booking.profile_id === currentProfileId;
          const badge = getBookingBadge(booking, now);
          // Cancelar já tem o botão da lixeira, com confirmação.
          const next = isCoordinator ? getProximosStatusReserva(booking.status).filter((status) => status !== "cancelled") : [];
          return (
            <li
              key={booking.id}
              id={`reserva-${booking.id}`}
              className={["grid content-start gap-2 rounded-md border px-3 py-2", getCorReserva(booking.id), selectedId === booking.id ? "ring-2 ring-primary" : ""].join(" ")}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-words text-sm font-bold">
                    {formatRange(booking)} · {equipmentName(booking.equipment_id)}
                  </p>
                  <p className="break-words text-sm font-semibold">{booking.project_name}</p>
                  <p className="break-words text-xs font-semibold opacity-80">
                    {personName(booking.profile_id)}
                    {booking.material_id ? ` · ${booking.material?.name ?? t("bookings.removedMaterial")}` : ""}
                  </p>
                </div>
                <StatusBadge label={badge.label} variant={badge.variant} />
              </div>
              {next.length > 0 || (manages && (reservaPodeSerEditada(booking) || reservaPodeSerCancelada(booking))) ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {next.map((status) => (
                    <Button key={status} className="min-h-11" variant={status === "rejected" || status === "failed" ? "danger" : "secondary"} disabled={disabled} onClick={() => props.onChangeStatus(booking, status)}>
                      {t(`bookings.action.${status as "approved" | "rejected" | "in_progress" | "completed" | "failed"}`)}
                    </Button>
                  ))}
                  {manages && reservaPodeSerEditada(booking) ? (
                    <button type="button" title={t("bookings.edit")} aria-label={t("bookings.editNamed", { name: booking.project_name })} className={iconButtonClassName} onClick={() => props.onEdit(booking)}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                  {manages && reservaPodeSerCancelada(booking) ? (
                    <button type="button" title={t("bookings.cancel")} aria-label={t("bookings.cancelNamed", { name: booking.project_name })} className={iconButtonClassName} onClick={() => props.onCancel(booking)}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
        {blocks.map((block) => (
          <li key={block.id} className="flex items-start gap-2 rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-amber-950">
            <Wrench className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="break-words text-sm font-bold">
                {formatRange(block)} · {equipmentName(block.equipment_id)}
              </p>
              <p className="break-words text-sm font-semibold">{t("bookings.maintenanceColon", { reason: block.reason })}</p>
              {block.notes ? <p className="break-words text-xs">{block.notes}</p> : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
