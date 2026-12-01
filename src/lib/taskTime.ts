// Tempo por pessoa nas tarefas. O banco guarda um registro por trecho em que o cronômetro correu, com quem o ligou
// (`project_task_time_entries`); aqui se soma por pessoa e se monta o relatório.

export type TimeEntry = {
  id: string;
  profile_id: string;
  full_name: string;
  avatar_url: string | null;
  phase: "work" | "review";
  started_at: string;
  ended_at: string | null;
  seconds: number | null;
  /** Segundos da mesma sessão antes deste trecho; zero quando a sessão começa nele. */
  carried_seconds: number;
  auto_closed: boolean;
};

export type PersonTime = { profile_id: string; full_name: string; avatar_url: string | null; work: number; review: number; total: number };

function entrySeconds(entry: TimeEntry, now: Date) {
  if (entry.ended_at !== null) return entry.seconds ?? 0;
  return Math.max(0, Math.floor((now.getTime() - new Date(entry.started_at).getTime()) / 1000));
}

// Tempo de cada pessoa na tarefa (trecho aberto conta até `now`) e o tempo guardado sem pessoa: o que foi contado
// antes de existir o registro por pessoa (total fechado da tarefa menos o que os registros explicam).
export function getTimeByPerson(entries: TimeEntry[], task: { work_seconds: number; review_seconds: number }, now: Date) {
  const people = new Map<string, PersonTime>();
  let closedWork = 0;
  let closedReview = 0;
  for (const entry of entries) {
    const seconds = entrySeconds(entry, now);
    const person = people.get(entry.profile_id) ?? {
      profile_id: entry.profile_id,
      full_name: entry.full_name,
      avatar_url: entry.avatar_url,
      work: 0,
      review: 0,
      total: 0,
    };
    if (entry.phase === "review") person.review += seconds;
    else person.work += seconds;
    person.total += seconds;
    people.set(entry.profile_id, person);
    if (entry.ended_at !== null) {
      if (entry.phase === "review") closedReview += seconds;
      else closedWork += seconds;
    }
  }
  const unassigned = {
    work: Math.max(0, task.work_seconds - closedWork),
    review: Math.max(0, task.review_seconds - closedReview),
  };
  return {
    people: [...people.values()].sort((a, b) => b.total - a.total || a.full_name.localeCompare(b.full_name)),
    unassigned: { ...unassigned, total: unassigned.work + unassigned.review },
  };
}

export type TimeSession = {
  /** Id do primeiro trecho. */
  id: string;
  profile_id: string;
  full_name: string;
  started_at: string;
  /** Nulo enquanto o último trecho está correndo. */
  ended_at: string | null;
  /** Soma dos trechos, sem os intervalos entre eles. */
  seconds: number;
  phases: Array<TimeEntry["phase"]>;
  /** Terminou porque o limite pausou o timer e a pessoa não continuou. */
  stoppedAtLimit: boolean;
  entries: Array<TimeEntry & { duration: number }>;
};

export type SessionDay = {
  /** Dia em que as sessões começaram ("2026-11-25"), no fuso de quem olha. */
  day: string;
  seconds: number;
  sessions: TimeSession[];
  /** Sessões com menos de um minuto: contam no total, mas aparecem recolhidas. */
  short: TimeSession[];
};

const SHORT_SESSION_SECONDS = 60;

const localDay = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

// Sessão é o que a pessoa contou sem parar: um trecho que continua outro (aviso de pausa respondido com "Continuar",
// ou troca entre andamento e revisão) vem marcado pelo banco com `carried_seconds`.
export function groupSessions(entries: TimeEntry[], now: Date): TimeSession[] {
  const sessions: TimeSession[] = [];
  const latest = new Map<string, TimeSession>();
  for (const entry of [...entries].sort((a, b) => a.started_at.localeCompare(b.started_at))) {
    const duration = entrySeconds(entry, now);
    let session = entry.carried_seconds > 0 ? latest.get(entry.profile_id) : undefined;
    if (!session) {
      session = {
        id: entry.id,
        profile_id: entry.profile_id,
        full_name: entry.full_name,
        started_at: entry.started_at,
        ended_at: null,
        seconds: 0,
        phases: [],
        stoppedAtLimit: false,
        entries: [],
      };
      sessions.push(session);
      latest.set(entry.profile_id, session);
    }
    session.entries.push({ ...entry, duration });
    session.seconds += duration;
    session.ended_at = entry.ended_at;
    session.stoppedAtLimit = entry.ended_at !== null && entry.auto_closed;
    if (!session.phases.includes(entry.phase)) session.phases.push(entry.phase);
  }
  return sessions;
}

// Dias do mais recente para o mais antigo, com as sessões na mesma ordem.
export function groupSessionsByDay(entries: TimeEntry[], now: Date): SessionDay[] {
  const days = new Map<string, SessionDay>();
  for (const session of groupSessions(entries, now).reverse()) {
    const key = localDay(session.started_at);
    const day = days.get(key) ?? { day: key, seconds: 0, sessions: [], short: [] };
    day.seconds += session.seconds;
    const running = session.ended_at === null;
    (!running && session.seconds < SHORT_SESSION_SECONDS ? day.short : day.sessions).push(session);
    days.set(key, day);
  }
  return [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
}

export type TimeReportRow = {
  profile_id: string;
  full_name: string;
  project_id: string;
  project_name: string;
  phase: string;
  seconds: number;
};

// Soma o relatório por pessoa ou por projeto, do maior para o menor tempo.
export function sumTimeReport(rows: TimeReportRow[], by: "person" | "project") {
  const totals = new Map<string, { id: string; name: string; seconds: number }>();
  for (const row of rows) {
    const id = by === "person" ? row.profile_id : row.project_id;
    const entry = totals.get(id) ?? { id, name: by === "person" ? row.full_name : row.project_name, seconds: 0 };
    entry.seconds += row.seconds;
    totals.set(id, entry);
  }
  return [...totals.values()].sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
}

// Para gráficos com poucas fatias: mantém os maiores (a lista vem ordenada) e junta o resto numa só.
export function groupSmallest<T extends { id: string; name: string; seconds: number }>(rows: T[], limit: number, othersName: string) {
  if (rows.length <= limit) return rows;
  const rest = rows.slice(limit - 1);
  return [...rows.slice(0, limit - 1), { id: "others", name: othersName, seconds: totalReportSeconds(rest) }];
}

export function totalReportSeconds(rows: Array<{ seconds: number }>) {
  return rows.reduce((sum, row) => sum + row.seconds, 0);
}
