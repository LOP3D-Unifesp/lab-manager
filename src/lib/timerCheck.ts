// Timer pausado sozinho: o banco encerra o que passou do limite; aqui se decide sobre quais pausas perguntar.

export type MyTimerEntry = {
  id: string;
  task_id: string;
  project_id: string;
  started_at: string;
  /** Nulo enquanto o timer está correndo. */
  ended_at: string | null;
  seconds: number | null;
  /** Segundos da mesma sessão antes deste trecho. */
  carried_seconds: number;
  auto_closed: boolean;
  /** Quando a pessoa respondeu à pausa automática. */
  ack_at: string | null;
  task_title: string;
  project_name: string;
  /** Tarefa concluída ou arquivada não volta a contar. */
  can_resume: boolean;
};

// Até quando a pausa conta como "acabou de acontecer": depois disso a janela dá as boas-vindas em vez de sugerir pausa.
const RECENT_PAUSE_MS = 10 * 60 * 1000;

export function isRecentPause(entry: Pick<MyTimerEntry, "ended_at">, now: Date) {
  return entry.ended_at !== null && now.getTime() - new Date(entry.ended_at).getTime() <= RECENT_PAUSE_MS;
}

export type TimerLimit = { timer_checkin_minutes: number; timer_checkin_since: string };

// Depois de vencido sem o banco encerrar (relógio do aparelho adiantado, por exemplo), tenta de novo neste intervalo.
const RETRY_MS = 5_000;

// Daqui a quanto tempo o primeiro timer ligado chega ao limite, para perguntar na hora; nulo sem timer ligado. A conta
// é a mesma do banco: o limite vale a partir do início do trecho ou de quando foi definido, o que for mais recente.
export function getNextCheckDelay(entries: Array<Pick<MyTimerEntry, "started_at" | "ended_at">>, limit: TimerLimit, now: Date) {
  const deadlines = entries
    .filter((entry) => entry.ended_at === null)
    .map((entry) => Math.max(Date.parse(entry.started_at), Date.parse(limit.timer_checkin_since)) + limit.timer_checkin_minutes * 60_000);
  if (deadlines.length === 0) return null;
  const remaining = Math.min(...deadlines) - now.getTime();
  // Meio segundo de folga para o banco já considerar vencido.
  return remaining > 0 ? remaining + 500 : RETRY_MS;
}

// Pausas à espera de resposta, a mais recente primeiro. Se o timer da mesma tarefa já voltou a correr, não há o que
// perguntar; várias pausas da mesma tarefa viram uma pergunta só (as demais são respondidas junto).
export function getPendingTimerChecks(entries: MyTimerEntry[]) {
  const running = new Set(entries.filter((entry) => entry.ended_at === null).map((entry) => entry.task_id));
  const seen = new Set<string>();
  return entries
    .filter((entry) => entry.ended_at !== null && entry.auto_closed && entry.ack_at === null && !running.has(entry.task_id))
    .sort((a, b) => (b.ended_at as string).localeCompare(a.ended_at as string))
    .filter((entry) => {
      if (seen.has(entry.task_id)) return false;
      seen.add(entry.task_id);
      return true;
    });
}
