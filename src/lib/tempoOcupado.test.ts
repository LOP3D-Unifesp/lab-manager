import { describe, expect, it } from "vitest";

import {
  calcularDuracaoEmprestimo,
  calcularTempoOcupado,
  formatarMinutos,
  getTempoOcupadoDaReserva,
  parseTempoDeImpressao,
  sugerirFolga,
} from "./domain";

describe("tempo de máquina ocupada", () => {
  it("soma preparo, impressão, folga e resfriamento e arredonda para 15 minutos", () => {
    // 30 de preparo + 45 do arquivo + 5 de folga = 80 minutos: 1h30.
    expect(calcularTempoOcupado({ print: 45, setup: 30, buffer: 5, cooldown: 0 })).toBe(90);
    expect(calcularTempoOcupado({ print: 30, setup: 0, buffer: 0, cooldown: 0 })).toBe(30);
    expect(calcularTempoOcupado({ print: 30, setup: 0, buffer: 0, cooldown: 1 })).toBe(45);
    expect(calcularTempoOcupado({ print: 10, setup: 0, buffer: 0, cooldown: 0 })).toBe(15);
    expect(calcularTempoOcupado({ print: 190, setup: 30, buffer: 20, cooldown: 60 })).toBe(300);
  });

  it("recusa o que o banco recusaria", () => {
    expect(calcularTempoOcupado({ print: 0, setup: 30, buffer: 0, cooldown: 0 })).toBeNull();
    expect(calcularTempoOcupado({ print: 1500, setup: 30, buffer: 150, cooldown: 0 })).toBe(1680);
    expect(calcularTempoOcupado({ print: 60, setup: -5, buffer: 0, cooldown: 0 })).toBeNull();
    expect(calcularTempoOcupado({ print: 60.5, setup: 0, buffer: 0, cooldown: 0 })).toBeNull();
    expect(calcularTempoOcupado({ print: 43200, setup: 0, buffer: 0, cooldown: 0 })).toBe(43200);
    expect(calcularTempoOcupado({ print: 43200, setup: 1, buffer: 0, cooldown: 0 })).toBeNull();
    expect(calcularTempoOcupado({ print: 1440, setup: 1441, buffer: 0, cooldown: 0 })).toBeNull();
    expect(calcularTempoOcupado({ print: 1440, setup: 30, buffer: 150, cooldown: 60 })).toBe(1680);
  });

  it("sugere folga de 10% da impressão em múltiplos de 5 minutos", () => {
    expect(sugerirFolga(45)).toBe(5);
    expect(sugerirFolga(190)).toBe(20);
    expect(sugerirFolga(600)).toBe(60);
    expect(sugerirFolga(43200)).toBe(1440);
    expect(sugerirFolga(0)).toBe(0);
  });

  it("lê horas e minutos digitados", () => {
    expect(parseTempoDeImpressao("3", "10")).toBe(190);
    expect(parseTempoDeImpressao("", "45")).toBe(45);
    expect(parseTempoDeImpressao("2", "")).toBe(120);
    expect(parseTempoDeImpressao("", "")).toBeNull();
    expect(parseTempoDeImpressao("0", "60")).toBeNull();
    expect(parseTempoDeImpressao("25", "0")).toBe(1500);
    expect(parseTempoDeImpressao("720", "1")).toBeNull();
    expect(parseTempoDeImpressao("1,5", "0")).toBeNull();
    expect(parseTempoDeImpressao("-1", "10")).toBeNull();
  });

  it("formata minutos", () => {
    expect(formatarMinutos(45)).toBe("45 min");
    expect(formatarMinutos(120)).toBe("2h");
    expect(formatarMinutos(90)).toBe("1h30");
    expect(formatarMinutos(65)).toBe("1h05");
  });

  it("lê o detalhamento gravado e devolve nulo nas reservas antigas", () => {
    expect(getTempoOcupadoDaReserva({ print_minutes: null, setup_minutes: null, buffer_minutes: null, cooldown_minutes: null })).toBeNull();
    expect(getTempoOcupadoDaReserva({ print_minutes: 45, setup_minutes: 30, buffer_minutes: 5, cooldown_minutes: null })).toEqual({ print: 45, setup: 30, buffer: 5, cooldown: 0 });
  });
});

describe("empréstimo de vários dias", () => {
  const inicio = new Date("2026-12-10T09:00:00Z");

  it("conta da retirada à devolução, para cima em intervalos de 15 minutos", () => {
    expect(calcularDuracaoEmprestimo(inicio, new Date("2026-12-13T09:00:00Z"))).toBe(4320);
    expect(calcularDuracaoEmprestimo(inicio, new Date("2026-12-10T09:10:00Z"))).toBe(15);
    expect(calcularDuracaoEmprestimo(new Date("2026-12-10T09:05:00Z"), new Date("2026-12-11T09:00:00Z"))).toBe(1440);
  });

  it("recusa devolução antes da retirada e prazo acima de 30 dias", () => {
    expect(calcularDuracaoEmprestimo(inicio, inicio)).toBeNull();
    expect(calcularDuracaoEmprestimo(inicio, new Date("2026-12-09T09:00:00Z"))).toBeNull();
    expect(calcularDuracaoEmprestimo(inicio, new Date("2027-01-09T09:00:00Z"))).toBe(43200);
    expect(calcularDuracaoEmprestimo(inicio, new Date("2027-01-09T09:31:00Z"))).toBeNull();
  });
});
