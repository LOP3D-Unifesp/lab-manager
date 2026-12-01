import { describe, expect, it } from "vitest";

import {
  bookingMatchesFilters,
  emptyBookingFilters,
  filterEquipment,
  hasBookingFilters,
  readBookingFilters,
  sanitizeBookingFilters,
  writeBookingFilters,
} from "./bookingFilters";

const equipment = [
  { id: "e1", type_id: "impressora" },
  { id: "e2", type_id: "impressora" },
  { id: "e3", type_id: "scanner" },
];

describe("filtros de reservas na URL", () => {
  it("lê e escreve os três filtros sem perder outros parâmetros", () => {
    const params = new URLSearchParams("reserva=abc");
    const escrito = writeBookingFilters(params, { typeId: "scanner", equipmentId: "", projectId: "p1" });

    expect(escrito.get("reserva")).toBe("abc");
    expect(escrito.get("tipo")).toBe("scanner");
    expect(escrito.has("equipamento")).toBe(false);
    expect(readBookingFilters(escrito)).toEqual({ typeId: "scanner", equipmentId: "", projectId: "p1" });
  });

  it("limpar os filtros tira só os parâmetros deles", () => {
    const comFiltros = new URLSearchParams("reserva=abc&tipo=scanner&equipamento=e3&projeto=p1");
    expect(writeBookingFilters(comFiltros, emptyBookingFilters).toString()).toBe("reserva=abc");
  });

  it("sabe se há algum filtro", () => {
    expect(hasBookingFilters(emptyBookingFilters)).toBe(false);
    expect(hasBookingFilters({ ...emptyBookingFilters, projectId: "p1" })).toBe(true);
  });
});

describe("filtros de equipamento e reserva", () => {
  it("tipo e equipamento escondem as linhas que não combinam", () => {
    expect(filterEquipment(equipment, emptyBookingFilters)).toHaveLength(3);
    expect(filterEquipment(equipment, { ...emptyBookingFilters, typeId: "impressora" }).map((item) => item.id)).toEqual(["e1", "e2"]);
    expect(filterEquipment(equipment, { ...emptyBookingFilters, typeId: "impressora", equipmentId: "e2" }).map((item) => item.id)).toEqual(["e2"]);
  });

  it("a reserva precisa estar num equipamento visível e, com projeto escolhido, ser dele", () => {
    const visiveis = new Set(["e1"]);
    const filtros = { ...emptyBookingFilters, projectId: "p1" };

    expect(bookingMatchesFilters({ equipment_id: "e1", project_id: "p1" }, visiveis, filtros)).toBe(true);
    expect(bookingMatchesFilters({ equipment_id: "e1", project_id: "p2" }, visiveis, filtros)).toBe(false);
    expect(bookingMatchesFilters({ equipment_id: "e2", project_id: "p1" }, visiveis, filtros)).toBe(false);
    expect(bookingMatchesFilters({ equipment_id: "e1", project_id: null }, visiveis, emptyBookingFilters)).toBe(true);
  });

  it("ignora filtros que apontam para algo que não existe", () => {
    expect(sanitizeBookingFilters({ typeId: "x", equipmentId: "y", projectId: "z" }, equipment, ["p1"])).toEqual(emptyBookingFilters);
    expect(sanitizeBookingFilters({ typeId: "scanner", equipmentId: "e3", projectId: "p1" }, equipment, ["p1"])).toEqual({
      typeId: "scanner",
      equipmentId: "e3",
      projectId: "p1",
    });
  });

  it("tipo e equipamento que não combinam: vale o equipamento", () => {
    expect(sanitizeBookingFilters({ typeId: "scanner", equipmentId: "e1", projectId: "" }, equipment, [])).toEqual({ typeId: "", equipmentId: "e1", projectId: "" });
  });
});
