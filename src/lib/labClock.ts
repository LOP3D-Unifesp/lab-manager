import { useEffect, useMemo, useState } from "react";

import { useAuth } from "./auth";
import { getDiaSemanaNoFuso, getHorarioNoFuso, getTimezonePadrao } from "./domain";

export type LabClock = {
  /** 0 = domingo, no fuso do laboratório. */
  weekday: number;
  /** "HH:MM" no fuso do laboratório. */
  time: string;
};

// Hora do laboratório, atualizada sozinha: um tablet que fica ligado não pode mostrar o retrato de horas atrás.
export function useLabClock(): LabClock {
  const { labSettings } = useAuth();
  const timezone = labSettings?.timezone ?? getTimezonePadrao();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const weekday = getDiaSemanaNoFuso(now, timezone);
  const time = getHorarioNoFuso(now, timezone);
  return useMemo(() => ({ weekday, time }), [weekday, time]);
}
