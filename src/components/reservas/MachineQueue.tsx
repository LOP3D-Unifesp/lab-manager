import { useState } from "react";

import { useT } from "../../i18n";
import type { EquipmentBooking, ReservaEsperando } from "../../lib/domain";
import { ProjectName } from "../projetos/ProjectName";
import { Button } from "../ui/Button";

type WaitingProps = {
  waiting: ReservaEsperando[];
  /** Quem reservou e a coordenação podem liberar a máquina. */
  canManage: (booking: EquipmentBooking) => boolean;
  disabled: boolean;
  equipmentName: (equipmentId: string) => string;
  personName: (profileId: string) => string;
  /** Só impressora tem peça para retirar. */
  prints: (equipmentId: string) => boolean;
  formatDateTime: (value: string) => string;
  onRelease: (booking: EquipmentBooking, kind: "free" | "picked_up") => void;
  onChange: (booking: EquipmentBooking) => void;
  onDontUse: (booking: EquipmentBooking) => void;
};

// A hora da reserva chegou, mas a anterior não foi liberada: quem espera escolhe o que fazer.
export function MachineQueue({ canManage, disabled, equipmentName, formatDateTime, onChange, onDontUse, onRelease, personName, prints, waiting }: WaitingProps) {
  const t = useT();
  const [stillBusyId, setStillBusyId] = useState<string | null>(null);
  const mine = waiting.filter(({ booking }) => canManage(booking));
  if (mine.length === 0) return null;

  return (
    <section className="mb-5 rounded-lg border border-warning bg-warning-soft p-4">
      <h3 className="text-xl font-bold text-text">{t("queue.title", { count: mine.length })}</h3>
      <ul className="mt-3 grid gap-2">
        {mine.map(({ blocker, booking }) => {
          const expecting = stillBusyId === booking.id;
          return (
            <li key={booking.id} id={`fila-${booking.id}`} className="grid gap-2 rounded-lg border border-border bg-surface p-3">
              <div className="min-w-0">
                <ProjectName projectId={booking.project_id} name={booking.project_name} className="!text-base" />
                <p className="break-words text-base font-bold text-text">
                  {t("queue.line", {
                    equipment: equipmentName(booking.equipment_id),
                    name: personName(blocker.profile_id),
                    time: formatDateTime(blocker.ends_at),
                  })}
                </p>
                {blocker.expected_free_at ? (
                  <p className="text-sm font-semibold text-warning-dark">
                    {t("queue.forecast", { name: personName(blocker.profile_id), time: formatDateTime(blocker.expected_free_at) })}
                  </p>
                ) : null}
                <p className="mt-1 text-sm text-muted">{t(expecting ? "queue.busyHelp" : "queue.freeHint")}</p>
                {!expecting && prints(booking.equipment_id) ? <p className="text-sm text-muted">{t("queue.pickupHint")}</p> : null}
              </div>
              {expecting ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button className="min-h-11" variant="ghost" disabled={disabled} onClick={() => setStillBusyId(null)}>
                    {t("queue.back")}
                  </Button>
                  <Button className="min-h-11" variant="ghostDanger" disabled={disabled} onClick={() => onDontUse(booking)}>
                    {t("queue.dontUse")}
                  </Button>
                  <Button className="min-h-11" variant="secondary" disabled={disabled} onClick={() => onChange(booking)}>
                    {t("queue.change")}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button className="min-h-11" variant="ghost" disabled={disabled} onClick={() => setStillBusyId(booking.id)}>
                    {t("queue.stillBusy")}
                  </Button>
                  {prints(booking.equipment_id) ? (
                    <Button className="min-h-11" variant="secondary" disabled={disabled} onClick={() => onRelease(booking, "picked_up")}>
                      {t("queue.pickup")}
                    </Button>
                  ) : null}
                  <Button className="min-h-11" disabled={disabled} onClick={() => onRelease(booking, "free")}>
                    {t("queue.free")}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type ResultsProps = {
  bookings: EquipmentBooking[];
  disabled: boolean;
  equipmentName: (equipmentId: string) => string;
  personName: (profileId: string) => string;
  formatRange: (booking: { starts_at: string; ends_at: string }) => string;
  onReport: (booking: EquipmentBooking) => void;
  onSelect: (booking: EquipmentBooking) => void;
  selectedId?: string | null;
};

// Reservas fechadas por outra pessoa: quem reservou conta como terminou e onde deixou a peça.
export function ResultsToReport({ bookings, disabled, equipmentName, formatRange, onReport, onSelect, personName, selectedId }: ResultsProps) {
  const t = useT();
  if (bookings.length === 0) return null;

  return (
    <section className="mb-5 rounded-lg border border-border bg-surface p-4">
      <h3 className="text-xl font-bold text-text">{t("results.title", { count: bookings.length })}</h3>
      <ul className="mt-3 grid gap-2">
        {bookings.map((booking) => {
          const name = booking.released_by ? personName(booking.released_by) : "";
          return (
            <li
              key={booking.id}
              id={`resultado-${booking.id}`}
              className={["flex flex-col gap-2 rounded-lg border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between", selectedId === booking.id ? "border-primary ring-1 ring-primary" : "border-border"].join(" ")}
            >
              <div
                role="button"
                tabIndex={0}
                title={t("bookings.showOnTimeline")}
                className="min-w-0 flex-1 cursor-pointer rounded-md outline-none transition focus-visible:ring-2 focus-visible:ring-primary"
                onClick={() => onSelect(booking)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(booking);
                  }
                }}
              >
                <ProjectName projectId={booking.project_id} name={booking.project_name} className="!text-base" />
                <p className="break-words text-base font-bold text-text">{equipmentName(booking.equipment_id)} · {formatRange(booking)}</p>
                {booking.notes ? <p className="line-clamp-2 break-words text-sm text-text">{booking.notes}</p> : null}
                {name ? <p className="text-sm text-muted">{t(booking.release_kind === "picked_up" ? "results.kindPicked" : "results.kindFree", { name })}</p> : null}
              </div>
              <Button className="min-h-11" variant="secondary" disabled={disabled} onClick={() => onReport(booking)}>
                {t("results.action")}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
