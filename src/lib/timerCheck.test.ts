import { describe, expect, it } from "vitest";

import { getNextCheckDelay, getPendingTimerChecks, isRecentPause, type MyTimerEntry } from "./timerCheck";

function entry(id: string, overrides: Partial<MyTimerEntry> = {}): MyTimerEntry {
  return {
    id,
    task_id: `task-${id}`,
    project_id: "project",
    started_at: "2030-01-01T10:00:00Z",
    ended_at: "2030-01-01T11:00:00Z",
    seconds: 3600,
    carried_seconds: 0,
    auto_closed: true,
    ack_at: null,
    task_title: "Tarefa",
    project_name: "Projeto",
    can_resume: true,
    ...overrides,
  };
}

describe("getPendingTimerChecks", () => {
  it("pergunta so sobre pausas automaticas ainda sem resposta", () => {
    const pending = getPendingTimerChecks([
      entry("a"),
      entry("manual", { auto_closed: false }),
      entry("respondida", { ack_at: "2030-01-01T11:05:00Z" }),
      entry("correndo", { ended_at: null, seconds: null, auto_closed: false }),
    ]);
    expect(pending.map((item) => item.id)).toEqual(["a"]);
  });

  it("nao pergunta sobre tarefa cujo timer ja voltou a correr", () => {
    const pausa = entry("a", { task_id: "t1" });
    const atual = entry("b", { task_id: "t1", ended_at: null, seconds: null, auto_closed: false });
    expect(getPendingTimerChecks([pausa, atual])).toEqual([]);
  });

  it("faz uma pergunta por tarefa, a mais recente primeiro", () => {
    const pending = getPendingTimerChecks([
      entry("antiga", { task_id: "t1", ended_at: "2030-01-01T08:00:00Z" }),
      entry("outra", { task_id: "t2", ended_at: "2030-01-01T09:00:00Z" }),
      entry("nova", { task_id: "t1", ended_at: "2030-01-01T11:00:00Z" }),
    ]);
    expect(pending.map((item) => item.id)).toEqual(["nova", "outra"]);
  });
});

describe("isRecentPause", () => {
  it("vale por dez minutos a partir da pausa", () => {
    const pausa = entry("a", { ended_at: "2030-01-01T11:00:00Z" });
    expect(isRecentPause(pausa, new Date("2030-01-01T11:00:20Z"))).toBe(true);
    expect(isRecentPause(pausa, new Date("2030-01-01T11:10:00Z"))).toBe(true);
    expect(isRecentPause(pausa, new Date("2030-01-01T11:10:01Z"))).toBe(false);
    expect(isRecentPause(pausa, new Date("2030-01-01T18:00:00Z"))).toBe(false);
  });
});

describe("getNextCheckDelay", () => {
  const limit = { timer_checkin_minutes: 1, timer_checkin_since: "2030-01-01T00:00:00Z" };
  const ligado = (started_at: string) => entry(started_at, { started_at, ended_at: null, seconds: null, auto_closed: false });

  it("agenda para o instante em que o primeiro timer vence", () => {
    const entradas = [ligado("2030-01-01T10:00:30Z"), ligado("2030-01-01T10:00:00Z")];
    expect(getNextCheckDelay(entradas, limit, new Date("2030-01-01T10:00:40Z"))).toBe(20_500);
  });

  it("conta a partir de quando o limite foi definido, se for mais recente", () => {
    const novo = { timer_checkin_minutes: 1, timer_checkin_since: "2030-01-01T10:05:00Z" };
    expect(getNextCheckDelay([ligado("2030-01-01T10:00:00Z")], novo, new Date("2030-01-01T10:05:10Z"))).toBe(50_500);
  });

  it("insiste de tempos em tempos no que ja venceu e ignora timers parados", () => {
    expect(getNextCheckDelay([ligado("2030-01-01T10:00:00Z")], limit, new Date("2030-01-01T10:02:00Z"))).toBe(5_000);
    expect(getNextCheckDelay([entry("parado")], limit, new Date("2030-01-01T10:02:00Z"))).toBeNull();
  });
});
