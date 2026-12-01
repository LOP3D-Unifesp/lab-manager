import type { Equipment } from "./domain";

// Filtros da tela de Reservas. Vivem na URL (?tipo=&equipamento=&projeto=) para poder compartilhar e voltar.
export type BookingFilters = { typeId: string; equipmentId: string; projectId: string };

export const emptyBookingFilters: BookingFilters = { typeId: "", equipmentId: "", projectId: "" };

const PARAMS = { typeId: "tipo", equipmentId: "equipamento", projectId: "projeto" } as const;

export function readBookingFilters(params: URLSearchParams): BookingFilters {
  return {
    typeId: params.get(PARAMS.typeId) ?? "",
    equipmentId: params.get(PARAMS.equipmentId) ?? "",
    projectId: params.get(PARAMS.projectId) ?? "",
  };
}

// Devolve uma cópia dos parâmetros só com os filtros trocados; o resto (como ?reserva=) fica como estava.
export function writeBookingFilters(params: URLSearchParams, filters: BookingFilters) {
  const next = new URLSearchParams(params);
  for (const key of Object.keys(PARAMS) as Array<keyof BookingFilters>) {
    if (filters[key]) next.set(PARAMS[key], filters[key]);
    else next.delete(PARAMS[key]);
  }
  return next;
}

export function hasBookingFilters(filters: BookingFilters) {
  return Boolean(filters.typeId || filters.equipmentId || filters.projectId);
}

// Um link antigo pode apontar para um equipamento ou projeto que não existe mais: o filtro é ignorado em vez de esconder tudo.
export function sanitizeBookingFilters(filters: BookingFilters, equipment: Pick<Equipment, "id" | "type_id">[], projectIds: string[]): BookingFilters {
  const typeId = equipment.some((item) => item.type_id === filters.typeId) ? filters.typeId : "";
  const chosen = equipment.find((item) => item.id === filters.equipmentId);
  // Equipamento de outro tipo que o escolhido não combina: vale o equipamento.
  const equipmentId = chosen ? chosen.id : "";
  return {
    typeId: chosen && typeId && chosen.type_id !== typeId ? "" : typeId,
    equipmentId,
    projectId: projectIds.includes(filters.projectId) ? filters.projectId : "",
  };
}

// Tipo e equipamento escondem linhas; o projeto não entra aqui (ele destaca, não esconde).
export function filterEquipment<T extends Pick<Equipment, "id" | "type_id">>(equipment: T[], filters: BookingFilters) {
  return equipment.filter((item) => (!filters.typeId || item.type_id === filters.typeId) && (!filters.equipmentId || item.id === filters.equipmentId));
}

export function bookingMatchesFilters(booking: { equipment_id: string; project_id: string | null }, visibleEquipmentIds: Set<string>, filters: BookingFilters) {
  return visibleEquipmentIds.has(booking.equipment_id) && (!filters.projectId || booking.project_id === filters.projectId);
}
