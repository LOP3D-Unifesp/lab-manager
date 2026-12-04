import { describe, expect, it } from "vitest";

import { imagesFromClipboard } from "./clipboardImages";

function item(kind: string, type: string, file: File | null) {
  return { kind, type, getAsFile: () => file };
}

describe("imagesFromClipboard", () => {
  it("devolve só as imagens e ignora texto", () => {
    const png = new File(["x"], "image.png", { type: "image/png" });
    const result = imagesFromClipboard({ items: [item("string", "text/plain", null), item("file", "image/png", png)] });
    expect(result).toHaveLength(1);
    expect(result[0].type).toBe("image/png");
    expect(result[0].name).toMatch(/^colada-\d+-0\.png$/);
  });

  it("mantém o nome de arquivos copiados com nome próprio", () => {
    const jpg = new File(["x"], "foto.jpg", { type: "image/jpeg" });
    expect(imagesFromClipboard({ items: [item("file", "image/jpeg", jpg)] })[0].name).toBe("foto.jpg");
  });

  it("ignora arquivos que não são imagem e clipboard vazio", () => {
    const pdf = new File(["x"], "a.pdf", { type: "application/pdf" });
    expect(imagesFromClipboard({ items: [item("file", "application/pdf", pdf)] })).toEqual([]);
    expect(imagesFromClipboard(null)).toEqual([]);
  });
});
