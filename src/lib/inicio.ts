import { reservaBloqueiaHorario, type EquipmentBooking } from "./domain";
import { isPurchaseOpen, type PurchaseRequest } from "./purchases";

export type DayPart = "morning" | "afternoon" | "evening";

// Saudação da Inicial: bom dia até 11h59, boa tarde até 17h59 e boa noite depois.
export function getDayPart(hour: number): DayPart {
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

// Primeiro nome para a saudação ("Ana Souza" vira "Ana").
export function getFirstName(fullName: string | null | undefined) {
  return (fullName ?? "").trim().split(/\s+/)[0] ?? "";
}

// Reservas da pessoa que ainda não terminaram (inclui a que está em andamento), da mais próxima para a mais distante.
export function getMyUpcomingBookings(bookings: EquipmentBooking[], profileId: string, now: Date, limit = 5) {
  return bookings
    .filter((booking) => booking.profile_id === profileId && reservaBloqueiaHorario(booking) && new Date(booking.ends_at) > now)
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
    .slice(0, limit);
}

export function isBookingHappeningNow(booking: Pick<EquipmentBooking, "starts_at" | "ends_at">, now: Date) {
  return new Date(booking.starts_at) <= now && now < new Date(booking.ends_at);
}

// Pedidos de compra da pessoa ainda em andamento (pedido, aprovado ou comprado), os mais novos primeiro.
export function getMyOpenPurchases(purchases: PurchaseRequest[], profileId: string, limit = 5) {
  return purchases
    .filter((purchase) => purchase.requested_by === profileId && isPurchaseOpen(purchase.status))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, limit);
}

export type DecisionKey = "bookings" | "purchases" | "requests" | "feedback" | "joinRequests" | "projectSuggestions" | "skillSuggestions";

export type DecisionItem = { key: DecisionKey; count: number; urgent: number; to: string };

type DecisionInput = {
  isCoordinator: boolean;
  isManager?: boolean;
  canMaintain: boolean;
  pendingBookings: number;
  purchases: number;
  urgentPurchases: number;
  maintenanceRequests: number;
  urgentRequests: number;
  feedback: number;
  joinRequests: number;
  projectSuggestions: number;
  skillSuggestions: number;
};

// O que espera uma decisão da pessoa. Coordenador vê tudo; quem só cuida da manutenção vê os chamados;
// os pedidos de entrada valem para quem é membro de projeto (a contagem já vem filtrada pelo banco).
export function getDecisionItems(input: DecisionInput): DecisionItem[] {
  const items: DecisionItem[] = [];
  if (input.isCoordinator) {
    items.push({ key: "bookings", count: input.pendingBookings, urgent: 0, to: "/reservas" });
    items.push({ key: "purchases", count: input.purchases, urgent: input.urgentPurchases, to: "/compras" });
  }
  if (input.canMaintain) {
    items.push({ key: "requests", count: input.maintenanceRequests, urgent: input.urgentRequests, to: "/equipamentos?vista=chamados" });
  }
  items.push({ key: "joinRequests", count: input.joinRequests, urgent: 0, to: "/projetos?vista=lista" });
  if (input.isCoordinator || input.isManager) {
    items.push({ key: "feedback", count: input.feedback, urgent: 0, to: "/feedback" });
    items.push({ key: "projectSuggestions", count: input.projectSuggestions, urgent: 0, to: "/projetos?vista=lista" });
    items.push({ key: "skillSuggestions", count: input.skillSuggestions, urgent: 0, to: "/habilidades" });
  }
  return items.filter((item) => item.count > 0);
}

export type EquipmentCounts = { total: number; active: number; maintenance: number; stopped: number; other: number };

// Quantos equipamentos há e em que situação estão ("other" reúne indisponíveis e desativados).
export function countEquipmentByStatus(equipment: Array<{ status: string }>): EquipmentCounts {
  const counts: EquipmentCounts = { total: equipment.length, active: 0, maintenance: 0, stopped: 0, other: 0 };
  for (const item of equipment) {
    if (item.status === "active") counts.active += 1;
    else if (item.status === "maintenance") counts.maintenance += 1;
    else if (item.status === "stopped") counts.stopped += 1;
    else counts.other += 1;
  }
  return counts;
}
