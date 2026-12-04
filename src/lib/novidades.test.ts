import { describe, expect, it } from "vitest";

import { version as versaoDoPacote } from "../../package.json";
import { NOVIDADES, getVersaoDoApp, novidadesNaoVistas, type Novidade } from "./novidades";

const lista: Novidade[] = [
  { id: "c", versao: "0.3.0", itens: [] },
  { id: "b", versao: "0.2.0", itens: [] },
  { id: "a", versao: "0.1.0", itens: [] },
];

describe("novidadesNaoVistas", () => {
  it("sem registro, mostra só o que saiu depois da criação da conta", () => {
    expect(novidadesNaoVistas([{ id: "2026-12-02", versao: "0.1.0", itens: [] }], null, "2026-12-03T10:00:00Z")).toEqual([]);
    expect(novidadesNaoVistas([{ id: "2026-12-05", versao: "0.1.0", itens: [] }], null, "2026-12-01T10:00:00Z")).toHaveLength(1);
    expect(novidadesNaoVistas([{ id: "2026-12-05", versao: "0.1.0", itens: [] }], null, "2026-12-06T10:00:00Z")).toEqual([]);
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

describe("versão do app", () => {
  it("monta o texto com a versão e o commit", () => {
    expect(getVersaoDoApp("0.9.0", "fd36e7e")).toBe("v0.9.0 · fd36e7e");
  });

  it("package.json está na versão da novidade mais recente", () => {
    expect(NOVIDADES[0].versao).toBe(versaoDoPacote);
  });

  it("as versões das novidades só crescem, da mais nova para a mais antiga", () => {
    const partes = (versao: string) => versao.split(".").map(Number);
    for (let i = 0; i < NOVIDADES.length - 1; i += 1) {
      const [a, b] = [partes(NOVIDADES[i].versao), partes(NOVIDADES[i + 1].versao)];
      expect(a[0] * 1e6 + a[1] * 1e3 + a[2]).toBeGreaterThan(b[0] * 1e6 + b[1] * 1e3 + b[2]);
    }
  });
});

describe("conta criada no mesmo dia", () => {
  it("compara também a hora", () => {
    const lista2: Novidade[] = [{ id: "2026-12-05T20:30", versao: "0.1.0", itens: [] }];
    expect(novidadesNaoVistas(lista2, null, "2026-12-05T10:00:00Z")).toHaveLength(1);
    expect(novidadesNaoVistas(lista2, null, "2026-12-05T21:00:00Z")).toEqual([]);
  });
});
