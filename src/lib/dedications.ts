import { getLocale } from "../i18n";

export type EquipmentDedication = {
  id: string;
  equipment_id: string;
  project_id: string;
  project_name: string;
  /** Dias inteiros, AAAA-MM-DD, no fuso do laboratório. */
  starts_on: string;
  ends_on: string;
  /** Quem reservou a impressora para o projeto. */
  created_by: string;
};

/** A que está valendo ou a próxima de um equipamento, a partir de `hoje` (AAAA-MM-DD). */
export function currentDedication(list: EquipmentDedication[], equipmentId: string, hoje: string) {
  return list
    .filter((item) => item.equipment_id === equipmentId && item.ends_on >= hoje)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0] ?? null;
}

export function dedicationsOnDay(list: EquipmentDedication[], day: string) {
  return list.filter((item) => item.starts_on <= day && item.ends_on >= day);
}

export function formatDay(day: string) {
  return new Intl.DateTimeFormat(getLocale(), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}
