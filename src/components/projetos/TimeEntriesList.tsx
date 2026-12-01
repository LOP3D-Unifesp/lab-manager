import { ChevronRight } from "lucide-react";

import { getLocale, useT } from "../../i18n";
import { groupSessionsByDay, type TimeEntry, type TimeSession } from "../../lib/taskTime";
import { formatDuration } from "../../lib/taskTimer";

type TimeEntriesListProps = {
  entries: TimeEntry[];
  now: Date;
};

const rowClassName = "flex flex-wrap items-center gap-x-3 gap-y-1 text-sm";

// Sessões de tempo da tarefa, por dia, só para consulta: ninguém altera o que foi registrado (o relógio é do sistema).
export function TimeEntriesList({ entries, now }: TimeEntriesListProps) {
  const t = useT();
  if (entries.length === 0) return null;

  const days = groupSessionsByDay(entries, now);
  const total = days.reduce((sum, day) => sum + day.sessions.length + day.short.length, 0);
  const format = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(getLocale(), options).format(new Date(iso));
  const time = (iso: string) => format(iso, { hour: "2-digit", minute: "2-digit" });
  // Quando termina em outro dia, o fim leva a data.
  const range = (startedAt: string, endedAt: string | null) => {
    if (endedAt === null) return `${time(startedAt)} → ${t("tasks.entryRunning")}`;
    const sameDay = new Date(startedAt).toDateString() === new Date(endedAt).toDateString();
    return `${time(startedAt)} → ${sameDay ? time(endedAt) : format(endedAt, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`;
  };
  const dayLabel = (day: string) =>
    new Date(`${day}T00:00:00`).toDateString() === now.toDateString()
      ? t("tasks.sessionToday")
      : format(`${day}T00:00:00`, { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
  const phaseLabel = (phases: TimeSession["phases"]) =>
    phases.length > 1 ? t("tasks.sessionBothPhases") : phases[0] === "review" ? t("tasks.timeReview") : t("tasks.timeWork");

  function summary(session: TimeSession, expandable: boolean) {
    return (
      <span className={rowClassName}>
        {expandable ? <ChevronRight className="h-4 w-4 shrink-0 text-muted transition group-open:rotate-90" aria-hidden="true" /> : <span aria-hidden="true" className="w-4 shrink-0" />}
        <span className="font-semibold text-text">{session.full_name}</span>
        <span className="tabular-nums text-muted">{range(session.started_at, session.ended_at)}</span>
        <span className="text-muted">{phaseLabel(session.phases)}</span>
        <span className="ml-auto font-bold tabular-nums text-text">{formatDuration(session.seconds)}</span>
        {session.stoppedAtLimit ? (
          <span className="rounded-full border border-warning bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-dark">{t("tasks.sessionLimit")}</span>
        ) : null}
      </span>
    );
  }

  function row(session: TimeSession) {
    const expandable = session.entries.length > 1;
    return (
      <li key={session.id} className="rounded-md border border-border bg-background">
        {expandable ? (
          <details className="group">
            <summary className="block cursor-pointer list-none p-2 [&::-webkit-details-marker]:hidden">{summary(session, true)}</summary>
            <ul className="grid gap-1 border-t border-border px-2 py-2 pl-9">
              {session.entries.map((entry) => (
                <li key={entry.id} className={rowClassName}>
                  <span className="tabular-nums text-muted">{range(entry.started_at, entry.ended_at)}</span>
                  <span className="text-muted">{phaseLabel([entry.phase])}</span>
                  <span className="ml-auto tabular-nums text-text">{formatDuration(entry.duration)}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <div className="p-2">{summary(session, false)}</div>
        )}
      </li>
    );
  }

  return (
    <details className="rounded-lg border border-border bg-surface">
      <summary className="cursor-pointer px-3 py-2 text-base font-semibold text-text">{t("tasks.entriesTitle", { count: total })}</summary>
      <div className="grid gap-4 px-3 pb-3">
        {days.map((day) => (
          <section key={day.day} className="grid gap-2">
            <h4 className="flex items-baseline justify-between gap-3 border-b border-border pb-1 text-sm font-bold text-muted">
              <span className="first-letter:uppercase">{dayLabel(day.day)}</span>
              <span className="tabular-nums">{formatDuration(day.seconds)}</span>
            </h4>
            <ul className="grid gap-2">{day.sessions.map(row)}</ul>
            {day.short.length > 0 ? (
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-2 py-1 text-sm font-semibold text-muted [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="h-4 w-4 shrink-0 transition group-open:rotate-90" aria-hidden="true" />
                  <span>{t("tasks.sessionShort", { count: day.short.length })}</span>
                  <span className="ml-auto tabular-nums">{formatDuration(day.short.reduce((sum, session) => sum + session.seconds, 0))}</span>
                </summary>
                <ul className="mt-2 grid gap-2">{day.short.map(row)}</ul>
              </details>
            ) : null}
          </section>
        ))}
      </div>
    </details>
  );
}
