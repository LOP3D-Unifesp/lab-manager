import { describe, expect, it } from "vitest";

import { currentDedication, dedicationsOnDay, formatDay } from "./dedications";

const item = (id: string, starts_on: string, ends_on: string) => ({ id, equipment_id: "h2s", project_id: "p", project_name: "Embrapii", starts_on, ends_on, created_by: "u" });
const lista = [item("depois", "2027-02-01", "2027-02-10"), item("agora", "2026-12-01", "2026-12-20"), item("antes", "2026-11-01", "2026-11-05")];

describe("equipamento reservado para um projeto", () => {
  it("mostra o período em andamento ou o próximo", () => {
    expect(currentDedication(lista, "h2s", "2026-12-07")?.id).toBe("agora");
    expect(currentDedication(lista, "h2s", "2027-01-01")?.id).toBe("depois");
    expect(currentDedication(lista, "outra", "2026-12-07")).toBeNull();
  });

  it("inclui o primeiro e o último dia", () => {
    expect(dedicationsOnDay(lista, "2026-12-20").map((d) => d.id)).toEqual(["agora"]);
    expect(dedicationsOnDay(lista, "2026-12-21")).toEqual([]);
  });

  it("não muda o dia por causa do fuso", () => {
    expect(formatDay("2026-12-07")).toBe("07/12/2026");
  });
});
