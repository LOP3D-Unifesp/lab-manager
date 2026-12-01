import { describe, expect, it } from "vitest";

import type { AvailabilitySlot } from "./domain";
import { comparePresenca, getPresenca, getPresencaLabel, type Presenca } from "./pesquisadores";

function slot(
  profile_id: string,
  weekday: number,
  work_mode: AvailabilitySlot["work_mode"],
  starts_at = "08:00:00",
  ends_at = "12:00:00",
): AvailabilitySlot {
  return {
    id: `${profile_id}-${weekday}-${work_mode}-${starts_at}`,
    profile_id,
    weekday,
    starts_at,
    ends_at,
    schedule_period_id: "p1",
    periodo: "p1",
    work_mode,
  };
}

const terca = (time: string) => ({ weekday: 2, time });

describe("getPresenca", () => {
  const slots = [slot("ana", 2, "remote"), slot("ana", 2, "onsite"), slot("bia", 2, "aula"), slot("caio", 3, "onsite")];

  it("durante o turno, prioriza presencial, depois remoto e aula", () => {
    expect(getPresenca("ana", slots, terca("09:00")).status).toBe("Presente");
    expect(getPresenca("bia", slots, terca("09:00")).status).toBe("Em aula");
    expect(getPresenca("ana", [slot("ana", 2, "remote")], terca("09:00")).status).toBe("Remoto");
  });

  it("vale do início do turno até antes do fim", () => {
    expect(getPresenca("ana", slots, terca("08:00")).status).toBe("Presente");
    expect(getPresenca("ana", slots, terca("11:59")).status).toBe("Presente");
    expect(getPresenca("ana", slots, terca("12:00"))).toEqual({ status: "Ausente", proximo: null });
    expect(getPresenca("ana", slots, terca("22:00"))).toEqual({ status: "Ausente", proximo: null });
  });

  it("fora do turno, informa o próximo do dia", () => {
    const dia = [slot("ana", 2, "onsite", "19:00:00", "21:00:00"), slot("ana", 2, "remote", "13:30:00", "15:30:00")];
    expect(getPresencaLabel(getPresenca("ana", dia, terca("12:30")))).toBe("Remoto às 13h30");
    expect(getPresencaLabel(getPresenca("ana", dia, terca("16:00")))).toBe("Chega às 19h");
    expect(getPresencaLabel(getPresenca("ana", dia, terca("21:00")))).toBe("Ausente");
  });

  it("fica ausente sem horário no dia ou para outra pessoa", () => {
    expect(getPresenca("caio", slots, terca("09:00")).status).toBe("Ausente");
    expect(getPresenca("dani", slots, terca("09:00")).status).toBe("Ausente");
  });

  it("ordena quem está agora, quem ainda vem e quem não vem", () => {
    const ausente: Presenca = { status: "Ausente", proximo: null };
    const depois: Presenca = { status: "Ausente", proximo: { starts_at: "19:00:00", work_mode: "onsite" } };
    const remoto: Presenca = { status: "Remoto", proximo: null };
    const presente: Presenca = { status: "Presente", proximo: null };
    expect([ausente, depois, remoto, presente].sort(comparePresenca)).toEqual([presente, remoto, depois, ausente]);
  });
});
