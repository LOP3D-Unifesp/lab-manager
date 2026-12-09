import { useEffect, useRef } from "react";
import { CalendarRange, Check, Clock, Wrench, X } from "lucide-react";

import { useT } from "../../i18n";
import { dedicationsOnDay, formatDay, type EquipmentDedication } from "../../lib/dedications";
import { getProjectColor } from "../../lib/projects";
import {
  getAwaitingSpan,
  getBookingStatusLabel,
  getDayTimelineRange,
  getMinutesInDay,
  getScheduleSortOrder,
  INICIO_AGORA,
  isAwaitingCompletion,
  comFimReal,
  getTituloReserva,
  reservaApareceNaAgenda,
  reservaBloqueiaHorario,
  type Equipment,
  type EquipmentBooking,
  type LabSchedulePeriod,
  type MaintenanceBlock,
} from "../../lib/domain";

type Props = {
  /** Períodos em que uma impressora fica reservada para um projeto, e o dia mostrado (AAAA-MM-DD, no fuso do laboratório). */
  dedications?: EquipmentDedication[];
  day?: string;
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
};

const SLOT = 30;
// Manutenção e equipamento fora de operação: cinza listrado, é indisponibilidade e não um aviso.
export const unavailableClassName =
  "border border-border bg-column bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(var(--c-border)/0.6)_6px_12px)] text-muted";

// Reserva para projeto: verde, para não confundir com as reservas (azul), a manutenção (cinza) nem os avisos (amarelo e vermelho).
export const dedicationClassName = "border-success bg-success-soft text-success-dark";

// Azul é reserva de pé; amarelo tracejado ainda espera alguém; cinza já terminou; vermelho claro falhou.
export function getBlockClassName(booking: EquipmentBooking, waiting: boolean) {
  if (booking.status === "pending") return "border-dashed border-warning-dark bg-warning-soft text-warning-dark";
  if (booking.status === "failed") return "border-dashed border-danger bg-danger-soft text-danger-dark";
  if (!reservaBloqueiaHorario(booking)) return "border-dashed border-border bg-column text-muted";
  return ["bg-primary-soft text-primary-dark", waiting ? "border-2 border-warning-dark" : "border-primary"].join(" ");
}
const formatSlot = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

// Um equipamento por linha e as horas na horizontal: o dia inteiro do laboratório numa tela.
export function DayTimeline({ awaiting, bookings, day, dayStart, dedications = [], equipment, formatRange, maintenance, now, onSelectBooking, onSelectFree, periods, personName, selectedId, focusProjectId }: Props) {
  const t = useT();
  const visible = bookings.filter(reservaApareceNaAgenda).map(comFimReal);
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

  // `isolate`: as colunas fixas da linha do tempo não passam por cima do cabeçalho do app.
  return (
    <div ref={scrollRef} className="isolate overflow-x-auto">
      <div style={{ minWidth: `${12 + hours.length * 4}rem` }}>
        <div className="flex">
          <div data-names className="sticky left-0 z-20 w-32 shrink-0 bg-surface sm:w-44" />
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
          const dedicated = day ? dedicationsOnDay(dedications, day).find((entry) => entry.equipment_id === item.id) : undefined;

          return (
            <div key={item.id} className="flex border-t border-border">
              <div className="sticky left-0 z-20 flex w-32 shrink-0 flex-col justify-center bg-surface py-1 pr-2 sm:w-44">
                <span className="break-words text-base font-bold leading-tight text-text" title={item.name}>
                  {item.name}
                </span>
                <span className="break-words text-sm font-semibold leading-tight text-muted">
                  {active ? (item.model ?? "") : t(`equipmentStatus.${item.status}`)}
                </span>
              </div>

              <div className="relative h-20 flex-1">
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

                {dedicated ? (
                  <button
                    type="button"
                    aria-label={`${item.name}: ${t("dedication.timeline", { project: dedicated.project_name, to: formatDay(dedicated.ends_on) })}`}
                    title={t("dedication.badge", { project: dedicated.project_name, from: formatDay(dedicated.starts_on), to: formatDay(dedicated.ends_on) })}
                    className={`absolute inset-y-1 left-0 right-0 z-[5] flex flex-col justify-center rounded-md border px-1.5 text-left ${dedicationClassName} ${selectedId === `dedication-${dedicated.id}` ? "ring-2 ring-primary" : ""}`}
                    onClick={() => onSelectBooking(`dedication-${dedicated.id}`)}
                  >
                    {/* O texto acompanha a rolagem, ao lado do nome do equipamento. */}
                    <span className="sticky left-[8.5rem] grid w-fit max-w-full sm:left-[11.5rem]">
                      <span className="flex min-w-0 items-start gap-1 text-sm font-bold leading-tight">
                        <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: getProjectColor(dedicated.project_id) }} />
                        <CalendarRange className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="break-words">{dedicated.project_name}</span>
                      </span>
                      <span className="text-sm font-semibold opacity-80">{t("dedication.until", { to: formatDay(dedicated.ends_on) })}</span>
                    </span>
                  </button>
                ) : null}

                {unavailable ? (
                  <div className={`absolute inset-y-1 left-0 right-0 z-10 flex items-center gap-1 overflow-hidden rounded-md px-2 text-sm font-bold ${unavailableClassName}`}>
                    <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t(`equipmentStatus.${item.status}`)}</span>
                  </div>
                ) : null}

                {waitingHere.map((booking) => {
                  const span = getAwaitingSpan(booking, dayStart, now);
                  if (!span) return null;
                  const from = Math.max(span.from, range.from);
                  if (span.to <= from) return null;
                  const label = `${item.name}: ${getTituloReserva(booking)}, ${personName(booking.profile_id)}, ${t("bookings.awaitingCompletion")}`;
                  return (
                    <button
                      key={`awaiting-${booking.id}`}
                      type="button"
                      aria-label={label}
                      title={label}
                      id={`linha-espera-${booking.id}`}
                      className={[
                        "absolute inset-y-1 z-10 flex min-w-0 items-center gap-1 overflow-hidden rounded-md border border-dashed border-warning-dark bg-warning-soft px-1.5 text-left text-sm font-bold text-warning-dark",
                        selectedId === booking.id ? "ring-2 ring-primary" : "",
                        focusProjectId && booking.project_id !== focusProjectId ? "opacity-40" : "",
                      ].join(" ")}
                      style={{ left: left(from), width: width(span.to - from) }}
                      onClick={() => onSelectBooking(booking.id)}
                    >
                      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{t("bookings.awaitingCompletion")}</span>
                    </button>
                  );
                })}

                {mine.map((booking) => {
                  const inDay = getMinutesInDay(booking, dayStart);
                  if (!inDay) return null;
                  const waiting = isAwaitingCompletion(booking, now);
                  const Icon = booking.status === "completed" ? Check : booking.status === "failed" || booking.status === "cancelled" ? X : booking.status === "pending" || waiting ? Clock : null;
                  const status = waiting ? t("bookings.awaitingCompletion") : getBookingStatusLabel(booking.status);
                  const label = `${item.name}: ${getTituloReserva(booking)}, ${personName(booking.profile_id)}, ${formatRange(booking)}, ${status}`;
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
                        selectedId === booking.id ? "ring-2 ring-primary" : "",
                        focusProjectId && booking.project_id !== focusProjectId ? "opacity-40" : "",
                      ].join(" ")}
                      style={{ left: left(inDay.from), width: width(inDay.to - inDay.from) }}
                      onClick={() => onSelectBooking(booking.id)}
                    >
                      <span className="flex min-w-0 items-start gap-1 text-sm font-bold leading-tight">
                        <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: getProjectColor(booking.project_id) }} />
                        {Icon ? <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : null}
                        <span className="line-clamp-2 break-words">{getTituloReserva(booking)}</span>
                      </span>
                      {inDay.to - inDay.from >= 120 ? <span className="truncate text-sm font-semibold opacity-80">{personName(booking.profile_id)}</span> : null}
                    </button>
                  );
                })}

                {blocks.map((block) => {
                  const inDay = getMinutesInDay(block, dayStart);
                  if (!inDay) return null;
                  const label = `${item.name}: ${t("bookings.maintenanceColon", { reason: block.reason })}, ${formatRange(block)}`;
                  return (
                    <button
                      key={block.id}
                      type="button"
                      title={label}
                      aria-label={label}
                      className={`absolute inset-y-1 z-10 flex min-w-0 items-center gap-1 overflow-hidden rounded-md px-1.5 text-left text-sm font-bold ${unavailableClassName} ${selectedId === `maintenance-${block.id}` ? "ring-2 ring-primary" : ""}`}
                      style={{ left: left(inDay.from), width: width(inDay.to - inDay.from) }}
                      onClick={() => onSelectBooking(`maintenance-${block.id}`)}
                    >
                      <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{block.reason}</span>
                    </button>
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
