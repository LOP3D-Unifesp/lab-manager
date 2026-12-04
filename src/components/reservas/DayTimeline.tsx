import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Check, Clock, Wrench, X } from "lucide-react";

import { useT } from "../../i18n";
import { getProjectColor } from "../../lib/projects";
import {
  getAwaitingSpan,
  getBookingStatusLabel,
  getDayTimelineRange,
  getMinutesInDay,
  getScheduleSortOrder,
  INICIO_AGORA,
  isAwaitingCompletion,
  reservaApareceNaAgenda,
  reservaBloqueiaHorario,
  type Equipment,
  type EquipmentBooking,
  type LabSchedulePeriod,
  type MaintenanceBlock,
} from "../../lib/domain";

type Props = {
  /** Meia-noite da data escolhida, no fuso do laboratório. */
  dayStart: Date;
  now: Date;
  equipment: Equipment[];
  bookings: EquipmentBooking[];
  /** Em andamento que já passou do horário, de qualquer data. */
  awaiting: EquipmentBooking[];
  maintenance: MaintenanceBlock[];
  periods: LabSchedulePeriod[];
  selectedId: string | null;
  /** Projeto filtrado: as reservas dele ficam em destaque e as outras esmaecem (não somem, para a máquina não parecer livre). */
  focusProjectId?: string;
  personName: (profileId: string) => string;
  formatRange: (interval: { starts_at: string; ends_at: string }) => string;
  onSelectBooking: (bookingId: string) => void;
  onSelectFree: (equipmentId: string, time: string) => void;
  canMove: (booking: EquipmentBooking) => boolean;
  canExtend: (booking: EquipmentBooking) => boolean;
  onPropose: (booking: EquipmentBooking, equipmentId: string, start: Date, end: Date) => void;
};

type Drag = { booking: EquipmentBooking; mode: "move" | "start" | "end"; x: number; trackWidth: number; equipmentId: string; delta: number };

const SLOT = 30;
const DRAG_SLOT = 15;
// Manutenção e equipamento fora de operação: cinza listrado, é indisponibilidade e não um aviso.
const unavailableClassName =
  "border border-border bg-column bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(var(--c-border)/0.6)_6px_12px)] text-muted";

// Azul é reserva de pé; amarelo tracejado ainda espera alguém; cinza já terminou; vermelho claro falhou.
function getBlockClassName(booking: EquipmentBooking, waiting: boolean) {
  if (booking.status === "pending") return "border-dashed border-warning-dark bg-warning-soft text-warning-dark";
  if (booking.status === "failed") return "border-dashed border-danger bg-danger-soft text-danger-dark";
  if (!reservaBloqueiaHorario(booking)) return "border-dashed border-border bg-column text-muted";
  return ["bg-primary-soft text-primary-dark", waiting ? "border-2 border-warning-dark" : "border-primary"].join(" ");
}
const formatSlot = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

// Um equipamento por linha e as horas na horizontal: o dia inteiro do laboratório numa tela.
export function DayTimeline({ awaiting, bookings, dayStart, equipment, formatRange, maintenance, now, onSelectBooking, onSelectFree, periods, personName, selectedId, focusProjectId, canMove, canExtend, onPropose }: Props) {
  const t = useT();
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => {
    function cancel(event: KeyboardEvent) {
      if (event.key === "Escape" && dragRef.current) {
        dragRef.current = null;
        setDrag(null);
        suppressClick.current = true;
      }
    }
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, []);
  const visible = bookings.filter(reservaApareceNaAgenda);
  const nowMinute = (now.getTime() - dayStart.getTime()) / 60000;
  const isToday = nowMinute >= 0 && nowMinute < 24 * 60;
  // Hoje a faixa sempre inclui o meio-período em curso, para dar para reservar "agora" em qualquer hora.
  const currentSlot = dayStart.getTime() + Math.floor(nowMinute / SLOT) * SLOT * 60000;
  const nowInterval = isToday ? [{ starts_at: new Date(currentSlot).toISOString(), ends_at: new Date(currentSlot + SLOT * 60000).toISOString() }] : [];
  const range = getDayTimelineRange(periods, [...visible, ...maintenance, ...nowInterval], dayStart);
  // Hoje ou no futuro: equipamento fora de operação não aceita reserva.
  const notOver = dayStart.getTime() + 24 * 60 * 60000 > now.getTime();
  const total = range.to - range.from;
  const hours = Array.from({ length: total / 60 }, (_, index) => range.from + index * 60);
  const slots = Array.from({ length: total / SLOT }, (_, index) => range.from + index * SLOT);
  const showNow = nowMinute >= range.from && nowMinute <= range.to;
  // Em tela estreita a linha do tempo rola para o lado: começa perto de agora (hoje) ou do primeiro turno.
  const scrollRef = useRef<HTMLDivElement>(null);
  const firstShift = Math.min(...periods.filter((period) => period.is_active).map((period) => getScheduleSortOrder(period.starts_at)), 24 * 60);
  const focusMinute = isToday ? nowMinute - 60 : firstShift;
  useEffect(() => {
    const element = scrollRef.current;
    const names = element?.querySelector<HTMLElement>("[data-names]");
    if (!element || !names) return;
    const trackWidth = element.scrollWidth - names.offsetWidth;
    element.scrollLeft = Math.max(0, ((focusMinute - range.from) / total) * trackWidth);
    // Só ao trocar de data ou de faixa: depois disso a rolagem é de quem está usando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayStart.getTime(), range.from, range.to]);

  const left = (minute: number) => `${((minute - range.from) / total) * 100}%`;
  const width = (minutes: number) => `${(minutes / total) * 100}%`;

  function startDrag(event: PointerEvent<HTMLButtonElement>, booking: EquipmentBooking) {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const track = event.currentTarget.parentElement;
    if (!track) return;
    const atStart = event.clientX - rect.left < Math.min(10, rect.width / 4);
    const atEnd = rect.right - event.clientX < Math.min(10, rect.width / 4);
    const mode = atStart && canMove(booking) ? "start" : atEnd && (canMove(booking) || canExtend(booking)) ? "end" : canMove(booking) ? "move" : null;
    if (!mode) return;
    if (mode === "start" && new Date(booking.starts_at).getTime() < dayStart.getTime()) return;
    if (mode === "end" && new Date(booking.ends_at).getTime() > dayStart.getTime() + 86400000) return;
    const value: Drag = { booking, mode, x: event.clientX, trackWidth: track.getBoundingClientRect().width, equipmentId: booking.equipment_id, delta: 0 };
    dragRef.current = value;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = dragRef.current;
    if (!current) return;
    const delta = Math.round(((event.clientX - current.x) / current.trackWidth * total) / DRAG_SLOT) * DRAG_SLOT;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-equipment-row]");
    const equipmentId = current.mode === "move" ? row?.dataset.equipmentRow ?? current.booking.equipment_id : current.booking.equipment_id;
    const next = { ...current, delta, equipmentId };
    dragRef.current = next;
    setDrag(next);
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const current = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!current || cancelled) return;
    const changed = current.delta !== 0 || current.equipmentId !== current.booking.equipment_id;
    if (!changed) return;
    suppressClick.current = true;
    const start = new Date(new Date(current.booking.starts_at).getTime() + (current.mode === "end" ? 0 : current.delta * 60000));
    const end = new Date(new Date(current.booking.ends_at).getTime() + (current.mode === "start" ? 0 : current.delta * 60000));
    onPropose(current.booking, current.equipmentId, start, end);
    event.preventDefault();
  }

  // `isolate`: as colunas fixas da linha do tempo não passam por cima do cabeçalho do app.
  return (
    <div ref={scrollRef} className="isolate overflow-x-auto">
      <div style={{ minWidth: `${9 + hours.length * 2.25}rem` }}>
        <div className="flex">
          <div data-names className="sticky left-0 z-20 w-28 shrink-0 bg-surface sm:w-36" />
          <div className="relative h-6 flex-1">
            {hours.map((minute) => (
              <span key={minute} className="absolute top-0 border-l border-border pl-1 text-sm font-bold text-muted" style={{ left: left(minute) }}>
                {Math.floor(minute / 60)}h
              </span>
            ))}
          </div>
        </div>

        {equipment.map((item) => {
          const active = item.status === "active";
          // As encerradas vêm primeiro para uma reserva nova no mesmo horário ficar por cima.
          const mine = visible
            .filter((booking) => booking.equipment_id === item.id)
            .sort((a, b) => Number(reservaBloqueiaHorario(a)) - Number(reservaBloqueiaHorario(b)));
          const blocks = maintenance.filter((block) => block.equipment_id === item.id);
          const unavailable = !active && notOver;
          const waitingHere = awaiting.filter((booking) => booking.equipment_id === item.id);

          return (
            <div key={item.id} className="flex border-t border-border">
              <div className="sticky left-0 z-20 flex w-28 shrink-0 flex-col justify-center bg-surface py-1 pr-2 sm:w-36">
                <span className="truncate text-sm font-bold text-text" title={item.name}>
                  {item.name}
                </span>
                <span className="truncate text-sm font-semibold text-muted">
                  {active ? (item.model ?? "") : t(`equipmentStatus.${item.status}`)}
                </span>
              </div>

              <div data-equipment-row={item.id} className="relative h-14 flex-1">
                {slots.map((minute) => {
                  const start = dayStart.getTime() + minute * 60000;
                  const past = start + SLOT * 60000 <= now.getTime();
                  // No meio-período em curso a reserva começa agora, não no horário que já passou.
                  const current = !past && start < now.getTime();
                  const time = current ? INICIO_AGORA : formatSlot(minute);
                  const label = current
                    ? t("bookings.bookNow", { equipment: item.name })
                    : t("bookings.bookAt", { equipment: item.name, time });
                  return (
                    <button
                      key={minute}
                      type="button"
                      // O teclado usa o botão "Criar reserva"; aqui seriam centenas de paradas de Tab.
                      tabIndex={-1}
                      aria-label={label}
                      title={label}
                      disabled={!active || past}
                      className={[
                        "absolute inset-y-0 transition enabled:hover:bg-primary-soft disabled:cursor-default",
                        minute % 60 === 0 ? "border-l border-border" : "",
                        past || !active ? "bg-background" : "",
                      ].join(" ")}
                      style={{ left: left(minute), width: width(SLOT) }}
                      onClick={() => onSelectFree(item.id, time)}
                    />
                  );
                })}

                {unavailable ? (
                  <div className={`absolute inset-y-1 left-0 right-0 z-10 flex items-center gap-1 overflow-hidden rounded-md px-2 text-xs font-bold ${unavailableClassName}`}>
                    <Wrench className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t(`equipmentStatus.${item.status}`)}</span>
                  </div>
                ) : null}

                {waitingHere.map((booking) => {
                  const span = getAwaitingSpan(booking, dayStart, now);
                  if (!span) return null;
                  const from = Math.max(span.from, range.from);
                  if (span.to <= from) return null;
                  const label = `${item.name}: ${booking.project_name}, ${personName(booking.profile_id)}, ${t("bookings.awaitingCompletion")}`;
                  return (
                    <button
                      key={`awaiting-${booking.id}`}
                      type="button"
                      aria-label={label}
                      title={label}
                      id={`linha-espera-${booking.id}`}
                      className={[
                        "absolute inset-y-1 z-10 flex min-w-0 items-center gap-1 overflow-hidden rounded-md border border-dashed border-warning-dark bg-warning-soft px-1.5 text-left text-xs font-bold text-warning-dark",
                        selectedId === booking.id ? "ring-2 ring-primary" : "",
                        focusProjectId && booking.project_id !== focusProjectId ? "opacity-40" : "",
                      ].join(" ")}
                      style={{ left: left(from), width: width(span.to - from) }}
                      onClick={() => onSelectBooking(booking.id)}
                    >
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t("bookings.awaitingCompletion")}</span>
                    </button>
                  );
                })}

                {mine.map((booking) => {
                  const inDay = getMinutesInDay(booking, dayStart);
                  if (!inDay) return null;
                  const waiting = isAwaitingCompletion(booking, now);
                  const Icon = booking.status === "completed" ? Check : booking.status === "failed" ? X : booking.status === "pending" || waiting ? Clock : null;
                  const status = waiting ? t("bookings.awaitingCompletion") : getBookingStatusLabel(booking.status);
                  const label = `${item.name}: ${booking.project_name}, ${personName(booking.profile_id)}, ${formatRange(booking)}, ${status}`;
                  return (
                    <button
                      key={booking.id}
                      id={`linha-${booking.id}`}
                      type="button"
                      aria-label={label}
                      title={label}
                      className={[
                        "absolute inset-y-1 z-10 flex min-w-0 flex-col justify-center overflow-hidden rounded-md border px-1.5 text-left",
                        getBlockClassName(booking, waiting),
                        canMove(booking) ? "pl-3" : "",
                        canMove(booking) || canExtend(booking) ? "pr-3" : "",
                        selectedId === booking.id ? "ring-2 ring-primary" : "",
                        focusProjectId && booking.project_id !== focusProjectId ? "opacity-40" : "",
                      ].join(" ")}
                      style={{ left: left(inDay.from), width: width(inDay.to - inDay.from), touchAction: canMove(booking) || canExtend(booking) ? "none" : undefined }}
                      onPointerDown={(event) => startDrag(event, booking)}
                      onPointerMove={moveDrag}
                      onPointerUp={(event) => finishDrag(event)}
                      onPointerCancel={(event) => finishDrag(event, true)}
                      onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } onSelectBooking(booking.id); }}
                    >
                      <span className="flex min-w-0 items-center gap-1 text-sm font-bold">
                        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: getProjectColor(booking.project_id) }} />
                        {Icon ? <Icon className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
                        <span className="truncate">{booking.project_name}</span>
                      </span>
                      <span className="truncate text-xs font-semibold opacity-80">{personName(booking.profile_id)}</span>
                      {(canMove(booking) || canExtend(booking)) && <span aria-hidden="true" className="absolute inset-y-0 right-0 w-2 cursor-ew-resize border-l border-current opacity-40" />}
                      {canMove(booking) && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-2 cursor-ew-resize border-r border-current opacity-40" />}
                    </button>
                  );
                })}

                {drag && drag.equipmentId === item.id && (() => {
                  const start = new Date(drag.booking.starts_at).getTime() + (drag.mode === "end" ? 0 : drag.delta * 60000);
                  const end = new Date(drag.booking.ends_at).getTime() + (drag.mode === "start" ? 0 : drag.delta * 60000);
                  const from = Math.max(range.from, (start - dayStart.getTime()) / 60000);
                  const to = Math.min(range.to, (end - dayStart.getTime()) / 60000);
                  if (to <= from) return null;
                  return <div aria-live="polite" className="pointer-events-none absolute inset-y-1 z-20 overflow-hidden rounded-md border-2 border-primary bg-primary-soft px-2 text-xs font-bold" style={{ left: left(from), width: width(to - from) }}>{formatRange({ starts_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString() })}</div>;
                })()}

                {blocks.map((block) => {
                  const inDay = getMinutesInDay(block, dayStart);
                  if (!inDay) return null;
                  const label = `${item.name}: ${t("bookings.maintenanceColon", { reason: block.reason })}, ${formatRange(block)}`;
                  return (
                    <div
                      key={block.id}
                      title={label}
                      aria-label={label}
                      role="img"
                      className={`absolute inset-y-1 z-10 flex min-w-0 items-center gap-1 overflow-hidden rounded-md px-1.5 text-xs font-bold ${unavailableClassName}`}
                      style={{ left: left(inDay.from), width: width(inDay.to - inDay.from) }}
                    >
                      <Wrench className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{block.reason}</span>
                    </div>
                  );
                })}

                {showNow ? <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-danger" style={{ left: left(nowMinute) }} /> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
