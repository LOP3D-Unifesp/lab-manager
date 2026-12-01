import { useState } from "react";
import { Pencil, RotateCcw, Trash2, Wrench } from "lucide-react";

import { useT } from "../../i18n";
import {
  describeFailure,
  getAcoesDaReserva,
  getRotuloDaAcao,
  reservaPodeSerCancelada,
  reservaPodeSerEditada,
  type BookingStatus,
  type EquipmentBooking,
  type MaintenanceBlock,
} from "../../lib/domain";
import { ProjectName } from "../projetos/ProjectName";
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
  /** Impressora: "Concluir", "Falhou" e "Reimprimir"; os demais equipamentos são devolvidos. */
  prints: (equipmentId: string) => boolean;
  personName: (profileId: string) => string;
  formatRange: (interval: { starts_at: string; ends_at: string }) => string;
  onEdit: (booking: EquipmentBooking) => void;
  onCancel: (booking: EquipmentBooking) => void;
  onChangeStatus: (booking: EquipmentBooking, status: BookingStatus) => void;
  /** Reservas que já ganharam uma nova tentativa. */
  retriedIds: Set<string>;
  onRetry: (booking: EquipmentBooking) => void;
};

const iconButtonClassName = "inline-flex h-11 w-11 items-center justify-center rounded-md text-muted transition hover:bg-background hover:text-text";
const isNegative = (status: BookingStatus) => status === "rejected" || status === "failed";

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
          // A ação negativa vem antes, para a principal ficar sempre no mesmo canto.
          const next = getAcoesDaReserva(booking, currentProfileId, isCoordinator, now).sort((a, b) => Number(isNegative(b)) - Number(isNegative(a)));
          const falha = describeFailure(booking);
          const imprime = props.prints(booking.equipment_id);
          const podeRefazer = imprime && booking.status === "failed" && booking.profile_id === currentProfileId && !props.retriedIds.has(booking.id);
          return (
            <li
              key={booking.id}
              id={`reserva-${booking.id}`}
              className={["grid grid-cols-[minmax(0,1fr)] content-start gap-1 rounded-lg border border-border bg-surface px-3 py-2", selectedId === booking.id ? "ring-2 ring-primary" : ""].join(" ")}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                <ProjectName projectId={booking.project_id} name={booking.project_name} className="flex-1 basis-32" />
                <StatusBadge label={badge.label} variant={badge.variant} />
              </div>
              <p className="break-words pt-1 text-base font-bold text-text">
                {equipmentName(booking.equipment_id)} · {formatRange(booking)}
              </p>
              <p className="break-words text-sm text-muted">
                {personName(booking.profile_id)}
                {booking.material_id ? ` · ${booking.material?.name ?? t("bookings.removedMaterial")}` : ""}
              </p>
              {booking.pickup_location ? <p className="break-words text-sm text-muted">{t("bookings.pickupAt", { place: booking.pickup_location })}</p> : null}
              {falha ? <p className="break-words text-sm font-semibold text-danger-dark">{falha}</p> : null}
              {booking.retry_of ? <p className="text-sm text-muted">{t("failure.retryNote")}</p> : null}
              {next.length > 0 || podeRefazer || (manages && (reservaPodeSerEditada(booking) || reservaPodeSerCancelada(booking))) ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {next.map((status) => (
                    <Button key={status} className="min-h-11" variant={isNegative(status) ? "ghostDanger" : "secondary"} disabled={disabled} onClick={() => props.onChangeStatus(booking, status)}>
                      {getRotuloDaAcao(status, imprime)}
                    </Button>
                  ))}
                  {podeRefazer ? (
                    <Button className="min-h-11" variant="secondary" disabled={disabled} aria-label={t("failure.retryNamed", { name: booking.project_name })} onClick={() => props.onRetry(booking)}>
                      <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
                      {t("failure.retry")}
                    </Button>
                  ) : null}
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
          <li key={block.id} className="flex items-start gap-2 rounded-lg border border-border bg-column px-3 py-2 text-text">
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
