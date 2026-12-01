import { describe, expect, it } from "vitest";

import { getOpcoesDeAtraso, getOpcoesDeExtensao, getReservasEsperandoMaquina, getResultadosPorInformar, type EquipmentBooking } from "./domain";
import { describeNotification } from "./notifications";

function reserva(id: string, overrides: Partial<EquipmentBooking>): EquipmentBooking {
  return {
    id,
    equipment_id: "maquina",
    profile_id: "ana",
    starts_at: "2030-01-01T10:00:00Z",
    ends_at: "2030-01-01T12:00:00Z",
    status: "approved",
    release_kind: null,
    result_confirmed_at: null,
    ...overrides,
  } as EquipmentBooking;
}

describe("fila da máquina", () => {
  const agora = new Date("2030-01-01T10:30:00Z");

  it("espera quando a hora chegou e a anterior não foi liberada", () => {
    const anterior = reserva("a", { status: "in_progress", starts_at: "2030-01-01T07:00:00Z", ends_at: "2030-01-01T09:00:00Z" });
    const proxima = reserva("b", { profile_id: "bia" });
    const resultado = getReservasEsperandoMaquina([anterior, proxima], agora);
    expect(resultado.map((item) => [item.booking.id, item.blocker.id])).toEqual([["b", "a"]]);
  });

  it("não espera se a máquina está livre, se ainda não é a hora ou se é outra máquina", () => {
    const proxima = reserva("b", {});
    expect(getReservasEsperandoMaquina([proxima], agora)).toEqual([]);
    const emOutra = reserva("c", { status: "in_progress", equipment_id: "outra" });
    expect(getReservasEsperandoMaquina([proxima, emOutra], agora)).toEqual([]);
    const anterior = reserva("a", { status: "in_progress", ends_at: "2030-01-01T09:00:00Z" });
    expect(getReservasEsperandoMaquina([anterior, proxima], new Date("2030-01-01T09:30:00Z"))).toEqual([]);
  });

  it("lista só os resultados por informar de quem reservou", () => {
    const liberada = reserva("a", { status: "completed", release_kind: "picked_up" });
    const confirmada = reserva("b", { status: "failed", release_kind: "unreported", result_confirmed_at: "2030-01-01T13:00:00Z" });
    const normal = reserva("c", { status: "completed" });
    const deOutra = reserva("d", { status: "completed", release_kind: "unreported", profile_id: "bia" });
    expect(getResultadosPorInformar([liberada, confirmada, normal, deOutra], "ana").map((item) => item.id)).toEqual(["a"]);
    expect(getResultadosPorInformar([liberada], undefined)).toEqual([]);
  });

  it("oferece previsões de atraso em horários de 5 em 5 minutos", () => {
    const opcoes = getOpcoesDeAtraso(new Date("2030-01-01T10:02:00Z"));
    expect(opcoes.map((opcao) => opcao.minutes)).toEqual([30, 60, 120, 240, 480, 1440]);
    expect(opcoes.every((opcao) => new Date(opcao.expectedFreeAt).getMinutes() % 5 === 0)).toBe(true);
  });

  it("oferece extensão para uma impressão que já passou de 24 horas", () => {
    const booking = reserva("a", { status: "in_progress", estimated_duration_minutes: 1500 });
    expect(getOpcoesDeExtensao(booking, [], [], agora).opcoes.map((opcao) => opcao.extraMinutes)).toEqual([30, 60, 120, 240]);
  });
});

describe("avisos da fila", () => {
  it("descreve cada aviso com a outra pessoa, quando há", () => {
    const params = { project: "TCC", equipment: "Bambu" };
    expect(describeNotification({ type: "booking_machine_busy", params: { ...params, previous: "Ana" } })).toEqual({
      title: "A máquina ainda não foi liberada",
      detail: "TCC · Bambu",
      reason: "Com Ana",
    });
    expect(describeNotification({ type: "booking_finish_due", params: { ...params, next: "Bia" } }).reason).toBe("Bia está esperando");
    expect(describeNotification({ type: "booking_released", params: { ...params, kind: "picked_up", by: "Bia" } })).toEqual({
      title: "Retiraram a sua peça da máquina",
      detail: "TCC · Bambu",
      reason: "Por Bia",
    });
    expect(describeNotification({ type: "booking_released", params }).title).toBe("Liberaram a máquina da sua reserva");
    expect(describeNotification({ type: "booking_machine_free", params }).title).toBe("A máquina ficou livre");
    expect(describeNotification({ type: "booking_delay", params }).title).toBe("A máquina vai atrasar");
    expect(describeNotification({ type: "booking_expired", params }).title).toBe("Reserva cancelada: não foi aprovada a tempo");
    expect(describeNotification({ type: "booking_pending_due", params }).title).toBe("Reserva pendente perto do horário");
  });
});
