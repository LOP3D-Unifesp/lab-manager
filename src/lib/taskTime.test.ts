import { describe, expect, it } from "vitest";

import { groupSessions, groupSessionsByDay, groupSmallest, getTimeByPerson, sumTimeReport, totalReportSeconds, type TimeEntry, type TimeReportRow } from "./taskTime";

const NOW = new Date("2026-11-25T12:00:00Z");

function entry(overrides: Partial<TimeEntry>): TimeEntry {
  return {
    id: "e",
    profile_id: "ana",
    full_name: "Ana",
    avatar_url: null,
    phase: "work",
    started_at: "2026-11-25T10:00:00Z",
    ended_at: "2026-11-25T10:10:00Z",
    seconds: 600,
    carried_seconds: 0,
    auto_closed: false,
    ...overrides,
  };
}

describe("tempo por pessoa", () => {
  it("soma por pessoa e fase, contando o trecho aberto até agora", () => {
    const result = getTimeByPerson(
      [
        entry({ id: "1" }),
        entry({ id: "2", phase: "review", seconds: 120 }),
        entry({ id: "3", profile_id: "bia", full_name: "Bia", ended_at: null, seconds: null, started_at: "2026-11-25T11:59:00Z" }),
      ],
      { work_seconds: 600, review_seconds: 120 },
      NOW,
    );
    expect(result.people.map((p) => [p.full_name, p.work, p.review, p.total])).toEqual([
      ["Ana", 600, 120, 720],
      ["Bia", 60, 0, 60],
    ]);
    expect(result.unassigned.total).toBe(0);
  });

  it("o que não tem registro por pessoa aparece à parte", () => {
    const result = getTimeByPerson([entry({})], { work_seconds: 1000, review_seconds: 300 }, NOW);
    expect(result.unassigned).toEqual({ work: 400, review: 300, total: 700 });
  });

  it("soma o relatório por pessoa e por projeto", () => {
    const rows: TimeReportRow[] = [
      { profile_id: "a", full_name: "Ana", project_id: "p1", project_name: "Alfa", phase: "work", seconds: 100 },
      { profile_id: "a", full_name: "Ana", project_id: "p2", project_name: "Beta", phase: "review", seconds: 50 },
      { profile_id: "b", full_name: "Bia", project_id: "p1", project_name: "Alfa", phase: "work", seconds: 200 },
    ];
    expect(sumTimeReport(rows, "person").map((r) => [r.name, r.seconds])).toEqual([["Bia", 200], ["Ana", 150]]);
    expect(sumTimeReport(rows, "project").map((r) => [r.name, r.seconds])).toEqual([["Alfa", 300], ["Beta", 50]]);
    expect(totalReportSeconds(rows)).toBe(350);
  });
});

describe("fatias do gráfico de tempo", () => {
  const rows = [50, 40, 30, 20, 10].map((seconds, index) => ({ id: `p${index}`, name: `Projeto ${index}`, seconds }));

  it("mantém todos quando cabem", () => {
    expect(groupSmallest(rows, 5, "Outros")).toEqual(rows);
  });

  it("junta os menores numa fatia, sem perder tempo", () => {
    const slices = groupSmallest(rows, 3, "Outros");
    expect(slices.map((row) => [row.name, row.seconds])).toEqual([["Projeto 0", 50], ["Projeto 1", 40], ["Outros", 60]]);
  });
});

describe("sessões de tempo", () => {
  const trecho = (id: string, inicio: string, fim: string | null, seconds: number | null, extra: Partial<TimeEntry> = {}) =>
    entry({ id, started_at: `2026-11-25T${inicio}Z`, ended_at: fim ? `2026-11-25T${fim}Z` : null, seconds, ...extra });

  it("junta o que continuou, sem contar o intervalo entre os trechos", () => {
    const [sessao, ...resto] = groupSessions(
      [
        trecho("2", "11:05:00", "11:15:00", 600, { carried_seconds: 3600, phase: "review" }),
        trecho("1", "10:00:00", "11:00:00", 3600, { auto_closed: true }),
      ],
      NOW,
    );
    expect(resto).toEqual([]);
    expect(sessao).toMatchObject({ id: "1", seconds: 4200, phases: ["work", "review"], stoppedAtLimit: false, ended_at: "2026-11-25T11:15:00Z" });
    expect(sessao.entries.map((item) => item.id)).toEqual(["1", "2"]);
  });

  it("separa o que recomeçou e nao mistura pessoas", () => {
    const sessoes = groupSessions(
      [
        trecho("a1", "10:00:00", "11:00:00", 3600, { auto_closed: true }),
        trecho("b1", "10:30:00", "10:40:00", 600, { profile_id: "bia", full_name: "Bia" }),
        trecho("a2", "11:30:00", null, null),
        trecho("a3", "11:00:30", "11:20:00", 1170, { carried_seconds: 3600, auto_closed: true }),
      ],
      NOW,
    );
    expect(sessoes.map((s) => [s.id, s.seconds, s.stoppedAtLimit])).toEqual([
      ["a1", 4770, true],
      ["b1", 600, false],
      ["a2", 1800, false],
    ]);
  });

  it("agrupa por dia, do mais recente, com as de menos de um minuto a parte", () => {
    const dias = groupSessionsByDay(
      [
        entry({ id: "ontem", started_at: "2026-11-24T15:00:00Z", ended_at: "2026-11-24T15:10:00Z" }),
        trecho("curta", "10:00:00", "10:00:05", 5),
        trecho("longa", "10:10:00", "10:20:00", 600),
        trecho("agora", "11:59:50", null, null),
      ],
      NOW,
    );
    expect(dias.map((d) => [d.day, d.seconds])).toEqual([
      ["2026-11-25", 615],
      ["2026-11-24", 600],
    ]);
    expect(dias[0].sessions.map((s) => s.id)).toEqual(["agora", "longa"]);
    expect(dias[0].short.map((s) => s.id)).toEqual(["curta"]);
  });
});
