import { useState, type ReactNode } from "react";
import { ChevronDown, Pencil, RotateCcw, Trash2, Wrench } from "lucide-react";

import { useT } from "../../i18n";
import { formatDay, type EquipmentDedication } from "../../lib/dedications";
import {
  describeFailure,
  getPeriodoProgramadoEReal,
  getTituloReserva,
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
import { getBookingBadge, getPeriodBadge } from "./bookingStatusVariants";

type Props = {
  /** Reservas e manutenções da data escolhida. */
  bookings: EquipmentBooking[];
  maintenance: MaintenanceBlock[];
  /** Impressoras reservadas para um projeto neste dia. */
  dedications?: EquipmentDedication[];
  /** Abre a janela para alterar o período reservado para um projeto (só quem gerencia). */
  onManageDedication?: (equipmentId: string) => void;
  onRemoveDedication?: (item: EquipmentDedication) => void;
  /** Visão da semana: a lista mostra a semana inteira. */
  weekly?: boolean;
  /** Alterar ou excluir uma manutenção agendada (só a coordenação). */
  onEditMaintenance?: (block: MaintenanceBlock) => void;
  onRemoveMaintenance?: (block: MaintenanceBlock) => void;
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

type LinhaProps = {
  id?: string;
  selected?: boolean;
  expanded: boolean;
  onToggle: () => void;
  time: string;
  title: ReactNode;
  subtitle: string;
  badge: ReactNode;
  /** Conteúdo que abre ao clicar na linha. */
  details?: ReactNode;
};

// A linha de "Agora e a seguir": horário, título, apoio, situação e uma seta que abre os detalhes.
function Linha({ badge, details, expanded, id, onToggle, selected = false, subtitle, time, title }: LinhaProps) {
  return (
    <li id={id} className={["rounded-lg border bg-surface", selected ? "border-primary ring-1 ring-primary" : "border-border"].join(" ")}>
      {/* Não é <button> para dar para selecionar e copiar o texto; arrastar para selecionar não abre nem fecha a linha. */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        className="grid w-full cursor-pointer select-text grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2 text-left outline-none transition hover:bg-background focus-visible:ring-2 focus-visible:ring-primary sm:grid-cols-[9.5rem_minmax(0,1fr)_auto_auto]"
        onClick={() => {
          if (window.getSelection()?.toString()) return;
          onToggle();
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onToggle();
          }
        }}
      >
        <span className="col-span-2 text-base font-bold text-text sm:col-span-1">{time}</span>
        <span className="min-w-0">
          {title}
          <span className="block break-words text-base text-muted">{subtitle}</span>
        </span>
        {badge}
        <ChevronDown className={["hidden h-4 w-4 text-muted transition sm:block", expanded ? "rotate-180" : ""].join(" ")} aria-hidden="true" />
      </div>
      {expanded && details ? <div className="grid gap-1 border-t border-border px-3 py-2">{details}</div> : null}
    </li>
  );
}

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
  const dedicated = onlyMine ? [] : props.dedications ?? [];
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

    const periodo = getPeriodoProgramadoEReal(booking);

    return (
      <Linha
        key={booking.id}
        id={`reserva-${booking.id}`}
        selected={selectedId === booking.id}
        expanded={expanded}
        onToggle={() => setOpenId(openId === booking.id ? null : booking.id)}
        time={props.formatRange(booking)}
        title={<ProjectName projectId={booking.project_id} name={getTituloReserva(booking)} className="!text-base" />}
        subtitle={[booking.print_title?.trim() ? booking.project_name : null, equipmentName(booking.equipment_id), props.personName(booking.profile_id)].filter(Boolean).join(" · ")}
        badge={<StatusBadge label={badge.label} variant={badge.variant} />}
        details={
          <>
        {periodo ? (
          <p className="break-words text-sm text-muted">
            {t("bookings.scheduledVsReal", { planned: props.formatRange(periodo.programado), real: props.formatRange(periodo.real), minutes: periodo.minutosReais })}
          </p>
        ) : null}
        {booking.material_id ? <p className="break-words text-sm text-muted">{booking.material?.name ?? t("bookings.removedMaterial")}</p> : null}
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
          </>
        }
      />
    );
  }

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold text-text">{t(props.weekly ? "bookings.weekList" : "bookings.dayList", { count: visible.length })}</h3>
        <label className="flex min-h-11 items-center gap-2 text-base font-semibold text-text">
          <input type="checkbox" className="h-4 w-4" checked={onlyMine} onChange={(event) => setOnlyMine(event.target.checked)} />
          {t("bookings.onlyMine")}
        </label>
      </div>

      {visible.length === 0 && blocks.length === 0 && dedicated.length === 0 ? <p className="mt-2 text-base text-muted">{t("bookings.dayEmpty")}</p> : null}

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

      {dedicated.length > 0 ? (
        <>
          <h4 className="mt-4 text-base font-bold text-text">{t("dedication.dayTitle", { count: dedicated.length })}</h4>
          <ul className="mt-2 grid gap-2">
            {dedicated.map((item) => (
              <Linha
                key={item.id}
                id={`reserva-dedication-${item.id}`}
                selected={selectedId === `dedication-${item.id}`}
                expanded={openId === `dedication-${item.id}` || selectedId === `dedication-${item.id}`}
                onToggle={() => setOpenId(openId === `dedication-${item.id}` ? null : `dedication-${item.id}`)}
                time={props.weekly ? `${formatDay(item.starts_on)} – ${formatDay(item.ends_on)}` : t("dedication.allDay")}
                title={<ProjectName projectId={item.project_id} name={item.project_name} className="!text-base" />}
                subtitle={`${equipmentName(item.equipment_id)} · ${t("dedication.until", { to: formatDay(item.ends_on) })}`}
                badge={<StatusBadge {...getPeriodBadge(new Date(`${item.starts_on}T00:00:00`), new Date(`${item.ends_on}T23:59:59`), props.now)} />}
                details={
                  <>
                    <p className="break-words text-sm text-muted">{t("dedication.range", { from: formatDay(item.starts_on), to: formatDay(item.ends_on) })}</p>
                    <p className="break-words text-sm text-muted">{t("dedication.by", { name: props.personName(item.created_by) })}</p>
                    {props.onManageDedication ? (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button type="button" title={t("dedication.editing")} aria-label={t("dedication.editNamed", { name: item.project_name })} className={iconButtonClassName} onClick={() => props.onManageDedication?.(item.equipment_id)}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button type="button" title={t("dedication.remove")} aria-label={t("dedication.removeNamed", { name: item.project_name })} className={iconButtonClassName} onClick={() => props.onRemoveDedication?.(item)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </>
                }
              />
            ))}
          </ul>
        </>
      ) : null}

      {blocks.length > 0 ? (
        <>
          <h4 className="mt-4 text-base font-bold text-text">{t("bookings.dayMaintenance", { count: blocks.length })}</h4>
          <ul className="mt-2 grid gap-2">
            {blocks.map((block) => (
              <Linha
                key={block.id}
                id={`reserva-maintenance-${block.id}`}
                selected={selectedId === `maintenance-${block.id}`}
                expanded={openId === `maintenance-${block.id}` || selectedId === `maintenance-${block.id}`}
                onToggle={() => setOpenId(openId === `maintenance-${block.id}` ? null : `maintenance-${block.id}`)}
                time={props.formatRange(block)}
                title={
                  <span className="flex items-center gap-2 break-words text-base font-bold text-text">
                    <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {block.reason}
                  </span>
                }
                subtitle={equipmentName(block.equipment_id)}
                badge={<StatusBadge {...getPeriodBadge(new Date(block.starts_at), new Date(block.ends_at), props.now)} />}
                details={
                  <>
                    <p className="break-words text-sm text-muted">{t("bookings.maintenanceBy", { name: props.personName(block.created_by) })}</p>
                    {block.notes ? <p className="break-words text-sm text-muted">{block.notes}</p> : null}
                    {props.onEditMaintenance && props.onRemoveMaintenance ? (
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button type="button" title={t("bookings.edit")} aria-label={t("maintenanceBlock.editNamed", { name: block.reason })} className={iconButtonClassName} onClick={() => props.onEditMaintenance?.(block)}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button type="button" title={t("maintenanceBlock.remove")} aria-label={t("maintenanceBlock.removeNamed", { name: block.reason })} className={iconButtonClassName} onClick={() => props.onRemoveMaintenance?.(block)}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </>
                }
              />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
