import { describe, expect, it } from "vitest";

import { describeUserAgent } from "./userAgent";

describe("navegador de quem enviou", () => {
  it("resume navegador e sistema", () => {
    expect(describeUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36")).toBe("Chrome 158 · Windows");
    expect(describeUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari 18 · iPhone");
    expect(describeUserAgent("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 EdgA/130.0.0.0")).toBe("Edge 130 · Android");
  });

  it("mantém o original quando não reconhece", () => {
    expect(describeUserAgent("robô")).toBe("robô");
  });
});
