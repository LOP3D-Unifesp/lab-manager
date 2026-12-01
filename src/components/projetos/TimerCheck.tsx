import { useCallback, useEffect, useRef, useState } from "react";
import { BellOff, Coffee, Play, TimerReset } from "lucide-react";

import { formatDateTime, useT } from "../../i18n";
import { prepareAlarm, startAlarm } from "../../lib/alarm";
import { useAuth } from "../../lib/auth";
import { answerTimerCheck, closeMyExpiredTimers, getTimerSettings, listMyTimerEntries } from "../../lib/supabaseRepository";
import { supabase } from "../../lib/supabaseClient";
import { getNextCheckDelay, getPendingTimerChecks, isRecentPause, type MyTimerEntry } from "../../lib/timerCheck";
import { formatDuration } from "../../lib/taskTimer";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

// Conferência de rotina; com timer ligado há também uma consulta marcada para a hora exata do limite.
const CHECK_MS = 30_000;

function formatPausedAt(value: string) {
  const sameDay = new Date(value).toDateString() === new Date().toDateString();
  return formatDateTime(value, sameDay ? { hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// Vale em qualquer tela: quando o timer pausa sozinho, sugere uma pausa (com o sino) ou, para quem volta mais tarde,
// pergunta sem alarde se quer voltar a contar.
export function TimerCheck() {
  const t = useT();
  const { profile } = useAuth();
  const profileId = profile?.id;
  const [checks, setChecks] = useState<MyTimerEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ringing, setRinging] = useState(false);
  const stopAlarm = useRef<() => void>();
  const alerted = useRef(new Set<string>());
  const refreshRef = useRef<() => Promise<void>>(async () => undefined);
  const nextCheck = useRef<number>();

  refreshRef.current = useCallback(async () => {
    if (!profileId) return;
    let entries = await listMyTimerEntries(profileId);
    if (entries.some((entry) => entry.ended_at === null) && (await closeMyExpiredTimers()) > 0) {
      entries = await listMyTimerEntries(profileId);
    }
    setChecks(getPendingTimerChecks(entries));

    window.clearTimeout(nextCheck.current);
    if (!entries.some((entry) => entry.ended_at === null)) return;
    const delay = getNextCheckDelay(entries, await getTimerSettings(), new Date());
    window.clearTimeout(nextCheck.current);
    if (delay !== null) nextCheck.current = window.setTimeout(() => void refreshRef.current().catch(() => undefined), delay);
  }, [profileId]);

  useEffect(() => {
    if (!profileId) return undefined;
    // Falha ao consultar (sem rede, por exemplo): tenta de novo na próxima volta.
    const refresh = () => void refreshRef.current().catch(() => undefined);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    const timer = window.setInterval(refresh, CHECK_MS);
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("pointerdown", prepareAlarm);
    document.addEventListener("keydown", prepareAlarm);
    const channel = supabase
      ?.channel(`timer_check_${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_task_time_entries", filter: `profile_id=eq.${profileId}` }, refresh)
      .subscribe();
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(nextCheck.current);
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("pointerdown", prepareAlarm);
      document.removeEventListener("keydown", prepareAlarm);
      if (channel && supabase) void supabase.removeChannel(channel);
      setChecks([]);
    };
  }, [profileId]);

  // O alarme toca quando surge uma pausa nova e para quando não resta pergunta.
  useEffect(() => {
    if (checks.length === 0) {
      stopAlarm.current?.();
      return;
    }
    // O sino é para a hora em que o tempo acaba; quem volta horas depois não leva um susto.
    const fresh = checks.filter((check) => !alerted.current.has(check.id) && isRecentPause(check, new Date()));
    if (fresh.length === 0) return;
    for (const check of fresh) alerted.current.add(check.id);
    stopAlarm.current?.();
    setRinging(true);
    stopAlarm.current = startAlarm(() => setRinging(false));
  }, [checks]);

  useEffect(() => () => stopAlarm.current?.(), []);

  async function answer(items: MyTimerEntry[], resume: boolean) {
    stopAlarm.current?.();
    setBusy(true);
    setError("");
    try {
      for (const item of items) await answerTimerCheck(item.id, resume);
      setChecks((current) => current.filter((check) => !items.some((item) => item.id === check.id)));
      // Outras pausas antigas da mesma tarefa, se houver, aparecem na próxima consulta.
      await refreshRef.current().catch(() => undefined);
    } catch {
      setError(t("timerCheck.error"));
    } finally {
      setBusy(false);
    }
  }

  if (checks.length === 0) return null;

  // A lista vem com a pausa mais recente primeiro; a janela é refeita a cada consulta, então o convite à pausa vira
  // boas-vindas sozinho se ninguém responder.
  const recent = isRecentPause(checks[0], new Date());
  const single = checks.length === 1 ? checks[0] : null;
  const title = recent ? t("timerCheck.breakTitle") : t("timerCheck.returnTitle");
  const Icon = recent ? Coffee : TimerReset;
  // O tempo mostrado é o da sessão inteira, somando as vezes em que a pessoa escolheu continuar.
  const session = (check: MyTimerEntry) => formatDuration(check.carried_seconds + (check.seconds ?? 0));
  const recorded = (check: MyTimerEntry) => t("timerCheck.recorded", { time: session(check), when: formatPausedAt(check.ended_at as string) });

  // Deixar pausado é o caminho de quem vai fazer a pausa (ou de quem não quer voltar agora).
  const keepPaused = (
    <Button fullWidth variant={recent ? "success" : "secondary"} disabled={busy} onClick={() => void answer(checks, false)}>
      {recent ? <Coffee className="mr-2 h-5 w-5" aria-hidden="true" /> : null}
      {recent ? t("timerCheck.takeBreak") : t("timerCheck.notNow")}
    </Button>
  );

  return (
    <Modal
      narrow
      hideTitle
      title={title}
      trackInputs={false}
      onClose={() => void answer(checks, false)}
      headerActions={
        ringing ? (
          <button
            type="button"
            aria-label={t("timerCheck.silence")}
            title={t("timerCheck.silence")}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted transition hover:bg-background hover:text-text"
            onClick={() => stopAlarm.current?.()}
          >
            <BellOff className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null
      }
    >
      <div className="grid justify-items-center gap-3 text-center">
        <span className={["flex h-16 w-16 items-center justify-center rounded-full", recent ? "bg-warning-soft text-warning-dark" : "bg-primary-soft text-primary"].join(" ")}>
          <Icon className="h-8 w-8" aria-hidden="true" />
        </span>
        <h3 className="text-2xl font-bold leading-tight text-text">{title}</h3>

        {single ? (
          <div className="grid gap-1">
            <p className="break-words text-base text-text">
              {recent ? t("timerCheck.completed", { time: session(single) }) : t("timerCheck.paused")}{" "}
              <strong>{single.task_title}</strong>.
            </p>
            <p className="break-words text-sm text-muted">
              {recent ? t("timerCheck.saved") : recorded(single)} · {single.project_name}
            </p>
          </div>
        ) : (
          <p className="text-base text-text">{recent ? t("timerCheck.severalRecent") : t("timerCheck.severalEarlier")}</p>
        )}

        {error ? <Alert variant="error">{error}</Alert> : null}

        {single ? null : (
          <ul className="grid w-full gap-2 text-left">
            {checks.map((check) => (
              <li key={check.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-words text-base font-bold text-text">{check.task_title}</p>
                  <p className="break-words text-sm text-muted">{recorded(check)}</p>
                </div>
                {check.can_resume ? (
                  <Button
                    className="shrink-0"
                    variant="secondary"
                    disabled={busy}
                    aria-label={t("timerCheck.continueTask", { task: check.task_title })}
                    onClick={() => void answer([check], true)}
                  >
                    <Play className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t("timerCheck.continue")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-2 grid w-full gap-2">
          {recent ? keepPaused : null}
          {single?.can_resume ? (
            <Button fullWidth variant={recent ? "secondary" : "success"} disabled={busy} onClick={() => void answer([single], true)}>
              <Play className="mr-2 h-5 w-5" aria-hidden="true" />
              {recent ? t("timerCheck.continue") : t("timerCheck.resume")}
            </Button>
          ) : null}
          {recent ? null : keepPaused}
        </div>
      </div>
    </Modal>
  );
}
