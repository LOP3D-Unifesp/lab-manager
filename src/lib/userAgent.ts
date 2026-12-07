// "Chrome 158 · Windows" no lugar do texto cru do navegador. Sem reconhecer, devolve o original.
export function describeUserAgent(userAgent: string) {
  // A ordem importa: Edge e Opera também se anunciam como Chrome, e quase todos como Safari.
  const browsers: Array<[string, RegExp]> = [
    ["Edge", /Edg(?:e|A|iOS)?\/(\d+)/],
    ["Opera", /OPR\/(\d+)/],
    ["Samsung Internet", /SamsungBrowser\/(\d+)/],
    ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/],
    ["Chrome", /(?:Chrome|CriOS)\/(\d+)/],
    ["Safari", /Version\/(\d+).*Safari/],
  ];
  const systems: Array<[string, RegExp]> = [
    ["Android", /Android/],
    ["iPhone", /iPhone/],
    ["iPad", /iPad/],
    ["Windows", /Windows/],
    ["macOS", /Mac OS X/],
    ["Linux", /Linux/],
  ];
  const browser = browsers.map(([name, pattern]) => [name, pattern.exec(userAgent)?.[1]] as const).find(([, version]) => version);
  const system = systems.find(([, pattern]) => pattern.test(userAgent))?.[0];
  const parts = [browser ? `${browser[0]} ${browser[1]}` : null, system].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : userAgent;
}
