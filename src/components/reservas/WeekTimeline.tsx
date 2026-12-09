import { CalendarRange, Wrench } from "lucide-react";

import { useT } from "../../i18n";
import { dedicationsOnDay, formatDay, type EquipmentDedication } from "../../lib/dedications";
import {
  getMinutesInDay,
  comFimReal,
  getTituloReserva,
  reservaApareceNaAgenda,
  reservaBloqueiaHorario,
  type Equipment,
  type EquipmentBooking,
  type MaintenanceBlock,
} from "../../lib/domain";
import { getProjectColor } from "../../lib/projects";
import { dedicationClassName, getBlockClassName, unavailableClassName } from "./DayTimeline";

type Day = { date: string; dayStart: Date };

type Props = {
  days: Day[];
  today: string;
  equipment: Equipment[];
  bookings: EquipmentBooking[];
  maintenance: MaintenanceBlock[];
  dedications: EquipmentDedication[];
  selectedId: string | null;
  focusProjectId?: string;
  personName: (profileId: string) => string;
  formatRange: (interval: { starts_at: string; ends_at: string }) => string;
  onSelectBooking: (bookingId: string, date: string) => void;
  onSelectDay: (date: string) => void;
};

// A semana: um equipamento por linha e um dia por coluna, com as reservas de cada dia em ordem de horário.
export function WeekTimeline({ bookings, dedications, days, equipment, focusProjectId, formatRange, maintenance, onSelectBooking, onSelectDay, personName, selectedId, today }: Props) {
  const t = useT();
  const visible = bookings.filter(reservaApareceNaAgenda).map(comFimReal);

  return (
    <div className="isolate overflow-x-auto">
      <div className="grid min-w-[64rem]" style={{ gridTemplateColumns: `11rem repeat(${days.length}, minmax(8.5rem, 1fr))` }}>
        <div className="sticky left-0 z-20 bg-surface" />
        {days.map((day) => {
          const weekday = new Date(`${day.date}T12:00:00Z`).getUTCDay();
          const isToday = day.date === today;
          return (
            <button
              key={day.date}
              type="button"
              onClick={() => onSelectDay(day.date)}
              className={[
                "border-l border-border px-2 py-2 text-left text-base font-bold transition hover:bg-primary-soft",
                isToday ? "text-primary" : "text-text",
              ].join(" ")}
            >
              {t(`weekday.${weekday}` as Parameters<typeof t>[0])}
              <span className="ml-2 text-sm font-semibold text-muted">{day.date.slice(8, 10)}/{day.date.slice(5, 7)}</span>
            </button>
          );
        })}

        {equipment.map((item) => (
          <div key={item.id} className="contents">
            <div className="sticky left-0 z-20 flex flex-col justify-center border-t border-border bg-surface py-2 pr-2">
              <span className="break-words text-base font-bold leading-tight text-text">{item.name}</span>
              <span className="break-words text-sm font-semibold leading-tight text-muted">
                {item.status === "active" ? (item.model ?? "") : t(`equipmentStatus.${item.status}`)}
              </span>
            </div>
            {(() => {
              // A reserva para projeto é uma faixa só, atravessando os dias, como na linha do tempo do dia.
              const primeiro = days[0]?.date ?? "";
              const ultimo = days[days.length - 1]?.date ?? "";
              const faixas = dedications
                .filter((entry) => entry.equipment_id === item.id && entry.starts_on <= ultimo && entry.ends_on >= primeiro)
                .map((entry) => {
                  const de = Math.max(0, days.findIndex((day) => day.date >= entry.starts_on));
                  const ateIndice = days.map((day) => day.date <= entry.ends_on).lastIndexOf(true);
                  return { entry, de, ate: Math.max(de, ateIndice) };
                });
              const temFaixa = faixas.length > 0;
              return (
                <div className="relative col-span-7 grid grid-cols-7 border-t border-border" style={{ gridColumn: `2 / span ${days.length}`, gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                  {faixas.map(({ ate, de, entry }) => (
                    <button
                      key={entry.id}
                      type="button"
                      aria-label={`${item.name}: ${t("dedication.timeline", { project: entry.project_name, to: formatDay(entry.ends_on) })}`}
                      title={t("dedication.badge", { project: entry.project_name, from: formatDay(entry.starts_on), to: formatDay(entry.ends_on) })}
                      className={`absolute inset-y-1 z-0 overflow-hidden rounded-md border px-1.5 py-1 text-left text-sm leading-tight ${dedicationClassName} ${selectedId === `dedication-${entry.id}` ? "ring-2 ring-primary" : ""}`}
                      style={{ left: `calc(${(de / days.length) * 100}% + 2px)`, width: `calc(${((ate - de + 1) / days.length) * 100}% - 4px)` }}
                      onClick={() => onSelectBooking(`dedication-${entry.id}`, days[de]?.date ?? primeiro)}
                    >
                      <span className="flex items-start gap-1 font-bold">
                        <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: getProjectColor(entry.project_id) }} />
                        <CalendarRange className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="break-words">{entry.project_name}</span>
                        <span className="font-semibold opacity-80">· {t("dedication.until", { to: formatDay(entry.ends_on) })}</span>
                      </span>
                    </button>
                  ))}
                  {days.map((day) => {
              const doDia = visible
                .filter((booking) => booking.equipment_id === item.id && getMinutesInDay(booking, day.dayStart))
                .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
              const bloqueios = maintenance.filter((block) => block.equipment_id === item.id && getMinutesInDay(block, day.dayStart));
              return (
                <div key={day.date} className={`pointer-events-none relative z-10 grid min-h-20 content-start gap-1 border-l border-border p-1 ${temFaixa ? "pt-11" : ""} ${day.date === today ? "bg-primary-soft/30" : ""}`}>
                  {bloqueios.map((block) => (
                    <button
                      key={block.id}
                      type="button"
                      title={`${item.name}: ${block.reason}, ${formatRange(block)}`}
                      className={`pointer-events-auto flex items-start gap-1 rounded-md px-1.5 py-1 text-left text-sm font-bold leading-tight ${unavailableClassName} ${selectedId === `maintenance-${block.id}` ? "ring-2 ring-primary" : ""}`}
                      onClick={() => onSelectBooking(`maintenance-${block.id}`, day.date)}
                    >
                      <Wrench className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="break-words">{block.reason}</span>
                    </button>
                  ))}
                  {doDia.map((booking) => (
                    <button
                      key={booking.id}
                      type="button"
                      title={`${item.name}: ${getTituloReserva(booking)}, ${personName(booking.profile_id)}, ${formatRange(booking)}`}
                      className={[
                        "pointer-events-auto grid gap-0.5 rounded-md border px-1.5 py-1 text-left text-sm leading-tight",
                        getBlockClassName(booking, false),
                        selectedId === booking.id ? "ring-2 ring-primary" : "",
                        focusProjectId && booking.project_id !== focusProjectId ? "opacity-40" : "",
                        reservaBloqueiaHorario(booking) ? "" : "opacity-80",
                      ].join(" ")}
                      onClick={() => onSelectBooking(booking.id, day.date)}
                    >
                      <span className="font-semibold">{formatRange(booking)}</span>
                      <span className="flex items-start gap-1 font-bold">
                        <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: getProjectColor(booking.project_id) }} />
                        <span className="break-words">{getTituloReserva(booking)}</span>
                      </span>
                      <span className="break-words font-semibold opacity-80">{personName(booking.profile_id)}</span>
                    </button>
                  ))}
                </div>
              );
            })}
                </div>
              );
            })()}
          </div>
        ))}
      </div>
    </div>
  );
}
