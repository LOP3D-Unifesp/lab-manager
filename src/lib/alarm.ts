// Sino do alarme, gerado na hora (Web Audio), sem arquivo de som.

let context: AudioContext | null = null;

// Os navegadores só liberam som depois de um toque ou tecla na página: chame isto num desses eventos.
export function prepareAlarm() {
  if (typeof window === "undefined" || !window.AudioContext) return;
  context ??= new window.AudioContext();
  if (context.state === "suspended") void context.resume().catch(() => undefined);
}

// Uma batida de sino: dois tons que somem aos poucos.
function strike(audio: AudioContext, at: number) {
  for (const [frequency, volume] of [
    [880, 0.35],
    [1318.5, 0.18],
  ]) {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.type = "sine";
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    tone.connect(gain).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 1);
  }
}

function ring() {
  prepareAlarm();
  // Ainda bloqueado: a próxima repetição toca assim que a pessoa tocar na página.
  if (!context || context.state !== "running") return;
  strike(context, context.currentTime);
  strike(context, context.currentTime + 0.35);
  navigator.vibrate?.([300, 150, 300]);
}

// Toca já e repete até `onStop` ou o fim da duração. Devolve a função que silencia.
export function startAlarm(onStop?: () => void, durationMs = 60_000, intervalMs = 2_000) {
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(repeat);
    window.clearTimeout(limit);
    onStop?.();
  };
  const repeat = window.setInterval(ring, intervalMs);
  const limit = window.setTimeout(stop, durationMs);
  ring();
  return stop;
}
