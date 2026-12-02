import { useState } from "react";
import { ChevronDown, Pencil, RotateCcw, Trash2, Wrench } from "lucide-react";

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
  /** Nova reserva igual a uma que terminou bem, começando agora. */
  onRepeat: (booking: EquipmentBooking) => void;
};

const iconButtonClassName = "inline-flex h-11 w-11 items-center justify-center rounded-md text-muted transition hover:bg-background hover:text-text";
const isNegative = (status: BookingStatus) => status === "rejected" || status === "failed";
const isActive = (booking: EquipmentBooking) => ["pending", "approved", "in_progress"].includes(booking.status);

// Detalhes e ações de tudo que acontece na data: o que está em aberto primeiro, o encerrado recolhido por equipamento.
export function DayBookingsList(props: Props) {
  const { bookings, currentProfileId, equipmentName, maintenance, selectedId } = props;
  const t = useT();
  const [onlyMine, setOnlyMine] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showEnded, setShowEnded] = useState(false);

  const visible = bookings
    .filter((booking) => !onlyMine || booking.profile_id === currentProfileId)
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  const blocks = onlyMine ? [] : maintenance;
  const active = visible.filter(isActive);
  const ended = visible.filter((booking) => !isActive(booking));
  // A reserva escolhida na linha do tempo aparece mesmo que esteja entre as encerradas.
  const endedOpen = showEnded || ended.some((booking) => booking.id === selectedId);

  const endedByEquipment = [...ended.reduce((groups, booking) => groups.set(booking.equipment_id, [...(groups.get(booking.equipment_id) ?? []), booking]), new Map<string, EquipmentBooking[]>())].sort(
    ([a], [b]) => equipmentName(a).localeCompare(equipmentName(b)),
  );

  function renderRow(booking: EquipmentBooking) {
    const manages = props.isCoordinator || booking.profile_id === currentProfileId;
    const badge = getBookingBadge(booking, props.now);
    // A ação negativa vem antes, para a principal ficar sempre no mesmo canto.
    const next = getAcoesDaReserva(booking, currentProfileId, props.isCoordinator, props.now).sort((a, b) => Number(isNegative(b)) - Number(isNegative(a)));
    const falha = describeFailure(booking);
    const imprime = props.prints(booking.equipment_id);
    const podeRefazer = imprime && booking.status === "failed" && booking.profile_id === currentProfileId && !props.retriedIds.has(booking.id);
    const podeRepetir = booking.status === "completed" && booking.profile_id === currentProfileId;
    const expanded = openId === booking.id || selectedId === booking.id;
    const naoUsou = booking.status === "approved" && new Date(booking.starts_at).getTime() <= props.now.getTime();
    const temAcoes = next.length > 0 || podeRefazer || podeRepetir || (manages && (reservaPodeSerEditada(booking) || reservaPodeSerCancelada(booking)));

    return (
      <li key={booking.id} id={`reserva-${booking.id}`} className={["rounded-lg border bg-surface", selectedId === booking.id ? "border-primary ring-1 ring-primary" : "border-border"].join(" ")}>
        <button
          type="button"
          aria-expanded={expanded}
          className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-left outline-none transition hover:bg-background focus-visible:ring-2 focus-visible:ring-primary sm:grid-cols-[9.5rem_minmax(0,1fr)_auto_auto]"
          onClick={() => setOpenId(openId === booking.id ? null : booking.id)}
        >
          <span className="col-span-2 text-base font-bold text-text sm:col-span-1">{props.formatRange(booking)}</span>
          <span className="min-w-0">
            <ProjectName projectId={booking.project_id} name={booking.project_name} className="!text-base" />
            <span className="block break-words text-base text-muted">
              {equipmentName(booking.equipment_id)} · {props.personName(booking.profile_id)}
            </span>
          </span>
          <StatusBadge label={badge.label} variant={badge.variant} />
          <ChevronDown className={["hidden h-4 w-4 text-muted transition sm:block", expanded ? "rotate-180" : ""].join(" ")} aria-hidden="true" />
        </button>
        {expanded ? (
          <div className="grid gap-1 border-t border-border px-3 py-2">
            {booking.material_id ? <p className="break-words text-sm text-muted">{booking.material?.name ?? t("bookings.removedMaterial")}</p> : null}
            {booking.duration_adjustment_minutes ? <p className="text-sm text-muted">{t("bookings.durationAdjustment", { minutes: booking.duration_adjustment_minutes })}</p> : null}
            {booking.pickup_location ? <p className="break-words text-sm text-muted">{t("bookings.pickupAt", { place: booking.pickup_location })}</p> : null}
            {falha ? <p className="break-words text-sm font-semibold text-danger-dark">{falha}</p> : null}
            {booking.retry_of ? <p className="text-sm text-muted">{t("failure.retryNote")}</p> : null}
            {temAcoes ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {next.map((status) => (
                  <Button key={status} className="min-h-11" variant={isNegative(status) ? "ghostDanger" : "secondary"} disabled={props.disabled} onClick={() => props.onChangeStatus(booking, status)}>
                    {getRotuloDaAcao(status, imprime)}
                  </Button>
                ))}
                {podeRefazer ? (
                  <Button className="min-h-11" variant="secondary" disabled={props.disabled} aria-label={t("failure.retryNamed", { name: booking.project_name })} onClick={() => props.onRetry(booking)}>
                    <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t("failure.retry")}
                  </Button>
                ) : null}
                {podeRepetir ? (
                  <Button className="min-h-11" variant="secondary" disabled={props.disabled} aria-label={t("bookings.repeatNamed", { name: booking.project_name })} onClick={() => props.onRepeat(booking)}>
                    <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t("bookings.repeat")}
                  </Button>
                ) : null}
                {manages && reservaPodeSerEditada(booking) ? (
                  <button type="button" title={t("bookings.edit")} aria-label={t("bookings.editNamed", { name: booking.project_name })} className={iconButtonClassName} onClick={() => props.onEdit(booking)}>
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
                {manages && reservaPodeSerCancelada(booking) ? (
                  <button
                    type="button"
                    title={naoUsou ? t("bookings.notUsed") : t("bookings.cancel")}
                    aria-label={t("bookings.cancelNamed", { name: booking.project_name })}
                    className={iconButtonClassName}
                    onClick={() => props.onCancel(booking)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </li>
    );
  }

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

      {active.length > 0 ? (
        <>
          <h4 className="mt-3 text-base font-bold text-text">{t("bookings.dayActive", { count: active.length })}</h4>
          <ul className="mt-2 grid gap-2">{active.map(renderRow)}</ul>
        </>
      ) : null}

      {ended.length > 0 ? (
        <>
          <button
            type="button"
            aria-expanded={endedOpen}
            className="mt-4 flex min-h-11 items-center gap-2 rounded-md text-base font-bold text-text outline-none transition hover:text-primary focus-visible:ring-2 focus-visible:ring-primary"
            onClick={() => setShowEnded(!endedOpen)}
          >
            <ChevronDown className={["h-4 w-4 transition", endedOpen ? "rotate-180" : ""].join(" ")} aria-hidden="true" />
            {t(endedOpen ? "bookings.dayHideEnded" : "bookings.dayShowEnded", { count: ended.length })}
          </button>
          {endedOpen
            ? endedByEquipment.map(([equipmentId, list]) => (
                <div key={equipmentId} className="mt-2">
                  <h5 className="text-sm font-bold text-muted">{equipmentName(equipmentId)}</h5>
                  <ul className="mt-1 grid gap-2">{list.map(renderRow)}</ul>
                </div>
              ))
            : null}
        </>
      ) : null}

      {blocks.length > 0 ? (
        <>
          <h4 className="mt-4 text-base font-bold text-text">{t("bookings.dayMaintenance", { count: blocks.length })}</h4>
          <ul className="mt-2 grid gap-2 lg:grid-cols-2">
            {blocks.map((block) => (
              <li key={block.id} className="flex items-start gap-2 rounded-lg border border-border bg-column px-3 py-2 text-text">
                <Wrench className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="break-words text-sm font-bold">
                    {props.formatRange(block)} · {equipmentName(block.equipment_id)}
                  </p>
                  <p className="break-words text-sm font-semibold">{t("bookings.maintenanceColon", { reason: block.reason })}</p>
                  {block.notes ? <p className="break-words text-xs">{block.notes}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
