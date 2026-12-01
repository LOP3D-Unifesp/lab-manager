import { describe, expect, it } from "vitest";

import { parseInline, parseRichText, serializeRichText, type DomLike } from "./richText";

const text = (value: string): DomLike => ({ nodeName: "#text", nodeType: 3, textContent: value, childNodes: [] });
const el = (name: string, ...children: DomLike[]): DomLike => ({
  nodeName: name,
  nodeType: 1,
  textContent: null,
  childNodes: children,
  getAttribute: (attr) => (attr === "href" ? "https://x.com" : null),
});

describe("texto formatado", () => {
  it("reconhece negrito, itálico, código e links", () => {
    expect(parseInline("a **b** *c* `d` [e](https://x.com)")).toEqual([
      { type: "text", text: "a " },
      { type: "bold", children: [{ type: "text", text: "b" }] },
      { type: "text", text: " " },
      { type: "italic", children: [{ type: "text", text: "c" }] },
      { type: "text", text: " " },
      { type: "code", text: "d" },
      { type: "text", text: " " },
      { type: "link", text: "e", href: "https://x.com" },
    ]);
  });

  it("não cria link para endereços que não são http(s)", () => {
    expect(parseInline("[x](javascript:alert(1))")).toEqual([{ type: "text", text: "[x](javascript:alert(1))" }]);
  });

  it("deixa HTML como texto comum", () => {
    expect(parseInline("<b>oi</b>")).toEqual([{ type: "text", text: "<b>oi</b>" }]);
  });

  it("preserva a quantidade de linhas em branco antes e depois de listas", () => {
    const blocks = parseRichText("Intro\nsegunda linha\n\n\n- um\n- dois\n\n1. a\n2. b\nFim");
    expect(blocks.map((block) => block.type)).toEqual(["paragraph", "list", "paragraph", "list", "paragraph"]);
    expect(blocks[0]).toEqual({ type: "paragraph", lines: [parseInline("Intro"), parseInline("segunda linha"), [], []] });
    expect(blocks[1].type === "list" && !blocks[1].ordered && blocks[1].items).toHaveLength(2);
    expect(blocks[2]).toEqual({ type: "paragraph", lines: [[]] });
    expect(blocks[3].type === "list" && blocks[3].ordered && blocks[3].items).toHaveLength(2);
    expect(blocks[4]).toEqual({ type: "paragraph", lines: [parseInline("Fim")] });
  });

  it("mantém as quebras de linha de um texto colado numa única linha do editor", () => {
    const root = el("DIV", el("STRONG", text("Grupo 1")), text("\r\nPaula\r\nEduardo\r\n\r\n"), el("STRONG", text("Grupo 2")), text("\r\nLetícia"));
    expect(serializeRichText(root)).toBe("**Grupo 1**\nPaula\nEduardo\n\n**Grupo 2**\nLetícia");
  });

  it("reabre com a formatação aplicada a cada linha de um trecho", () => {
    const root = el("DIV", el("STRONG", text("Grupo 1\n\nGrupo 2"), el("BR"), text("Grupo 3")));
    const heading = (label: string) => [{ type: "bold", children: [{ type: "text", text: label }] }];
    expect(parseRichText(serializeRichText(root))).toEqual([
      { type: "paragraph", lines: [heading("Grupo 1"), [], heading("Grupo 2"), heading("Grupo 3")] },
    ]);
  });

  it("volta o conteúdo do editor para texto com marcas", () => {
    const root = el(
      "DIV",
      text("Oi "),
      el("B", text("negrito")),
      el("DIV", text("linha "), el("I", text("itálica"))),
      el("DIV", el("BR")),
      el("UL", el("LI", text("um")), el("LI", el("A", text("site")))),
      el("OL", el("LI", text("a")), el("LI", text("b"))),
    );
    expect(serializeRichText(root)).toBe("Oi **negrito**\nlinha *itálica*\n\n- um\n- [site](https://x.com)\n1. a\n2. b");
  });
});
