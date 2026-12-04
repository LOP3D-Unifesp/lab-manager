import { describe, expect, it } from "vitest";

import { novidadesNaoVistas, type Novidade } from "./novidades";

const lista: Novidade[] = [
  { id: "c", itens: [] },
  { id: "b", itens: [] },
  { id: "a", itens: [] },
];

describe("novidadesNaoVistas", () => {
  it("sem registro, mostra só o que saiu depois da criação da conta", () => {
    expect(novidadesNaoVistas([{ id: "2026-12-02", itens: [] }], null, "2026-12-03T10:00:00Z")).toEqual([]);
    expect(novidadesNaoVistas([{ id: "2026-12-05", itens: [] }], null, "2026-12-01T10:00:00Z")).toHaveLength(1);
    expect(novidadesNaoVistas([{ id: "2026-12-05", itens: [] }], null, "2026-12-06T10:00:00Z")).toEqual([]);
    expect(novidadesNaoVistas(lista, null)).toEqual([]);
  });

  it("não mostra nada quando a última já foi vista", () => {
    expect(novidadesNaoVistas(lista, "c")).toEqual([]);
  });

  it("agrupa as entradas mais novas que a vista", () => {
    expect(novidadesNaoVistas(lista, "a").map((item) => item.id)).toEqual(["c", "b"]);
  });

  it("com um registro desconhecido, mostra só a mais recente", () => {
    expect(novidadesNaoVistas(lista, "antigo").map((item) => item.id)).toEqual(["c"]);
  });
});
