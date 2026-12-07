import { describe, expect, it } from "vitest";

import { INITIAL_CROP, cropLayout, cropOutputSize } from "./imageCrop";

const foto = { width: 4000, height: 3000 };

describe("recorte de imagem", () => {
  it("cobre o quadro e não deixa arrastar para fora da imagem", () => {
    const layout = cropLayout(foto, { width: 800, height: 800 }, { ...INITIAL_CROP, x: 5, y: 5 });
    expect(layout.scale).toBeCloseTo(800 / 3000);
    expect(layout.x).toBeCloseTo((4000 * (800 / 3000) - 800) / 2 / 800);
    expect(layout.y).toBe(0);
  });

  it("considera a rotação", () => {
    const layout = cropLayout(foto, { width: 800, height: 600 }, { ...INITIAL_CROP, rotation: 90 });
    expect(layout.scale).toBeCloseTo(800 / 3000);
  });

  it("limita o arquivo final sem ampliar", () => {
    expect(cropOutputSize(foto, 4 / 3, INITIAL_CROP, 1200)).toEqual({ width: 1200, height: 900 });
    expect(cropOutputSize(foto, 1, INITIAL_CROP, 5000)).toEqual({ width: 3000, height: 3000 });
    expect(cropOutputSize({ width: 200, height: 200 }, 1, { ...INITIAL_CROP, zoom: 2 }, 512)).toEqual({ width: 100, height: 100 });
  });
});
