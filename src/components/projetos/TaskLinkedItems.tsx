import { CalendarPlus, ShoppingCart } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../../lib/auth";
import { useT } from "../../i18n";
import { getBookingStatusLabel, getTimezonePadrao, type BookingStatus } from "../../lib/domain";
import { formatMaintenanceDateTime } from "../../lib/maintenance";
import { formatCurrencyBRL } from "../../lib/projects";
import { getPurchaseStatusLabel, getPurchaseStatusVariant, type PurchaseStatus } from "../../lib/purchases";
import { listTaskBookings, listTaskPurchases } from "../../lib/supabaseRepository";
import type { TaskBookingSummary, TaskPurchaseSummary } from "../../lib/taskAttachments";
import { StatusBadge } from "../ui/StatusBadge";

type Props = {
  taskId: string;
  projectId: string;
  /** Reservas e compras só se criam em projeto aberto. */
  canCreate: boolean;
  onCountChange: (count: number) => void;
};

// Endereço de volta: depois de salvar, quem veio da tarefa retorna a ela, na mesma aba.
function returnPath(projectId: string, taskId: string, tab: "bookings" | "purchases") {
  return `/projetos/${projectId}?tarefa=${taskId}&aba=${tab}`;
}

// Aba "Reservas" da tarefa: o que já foi reservado para ela e o botão que abre a reserva já ligada à tarefa.
export function TaskBookings({ canCreate, onCountChange, projectId, taskId }: Props) {
  const t = useT();
  const { labSettings } = useAuth();
  const timezone = labSettings?.timezone || getTimezonePadrao();
  const [items, setItems] = useState<TaskBookingSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    listTaskBookings(taskId)
      .then((list) => {
        setItems(list);
        onCountChange(list.length);
      })
      .catch(() => setFailed(true));
  }, [taskId, onCountChange]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {failed ? <p role="alert" className="text-base font-semibold text-danger">{t("linked.errLoad")}</p> : null}
      {items && items.length === 0 ? <p className="text-base text-muted">{t("linked.noBookings")}</p> : null}
      {items && items.length > 0 ? (
        <ul className="grid gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-3 py-2">
              <div className="min-w-[10rem] flex-1">
                <Link className="text-base font-semibold text-primary underline" to={`/reservas?reserva=${item.id}`}>
                  {item.equipment_name}
                </Link>
                <p className="text-sm text-muted">
                  {formatMaintenanceDateTime(item.starts_at, timezone)} → {formatMaintenanceDateTime(item.ends_at, timezone)}
                  {item.person_name ? ` · ${item.person_name}` : ""}
                </p>
              </div>
              <StatusBadge label={getBookingStatusLabel(item.status as BookingStatus)} variant={item.status === "failed" || item.status === "cancelled" || item.status === "rejected" ? "danger" : item.status === "pending" ? "warning" : "info"} />
            </li>
          ))}
        </ul>
      ) : null}
      {canCreate ? (
        <div>
          <Link
            className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-base font-semibold text-text transition hover:border-primary hover:text-primary"
            to={`/reservas?novaParaTarefa=${taskId}&projeto=${projectId}&volta=${encodeURIComponent(returnPath(projectId, taskId, "bookings"))}`}
          >
            <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
            {t("linked.newBooking")}
          </Link>
          <p className="mt-2 text-sm text-muted">{t("linked.newBookingHint")}</p>
        </div>
      ) : (
        <p className="text-sm text-muted">{t("linked.closedProject")}</p>
      )}
    </div>
  );
}

// Aba "Compras" da tarefa: os pedidos ligados a ela e o botão que abre o pedido já ligado à tarefa.
export function TaskPurchases({ canCreate, onCountChange, projectId, taskId }: Props) {
  const t = useT();
  const { labSettings } = useAuth();
  const timezone = labSettings?.timezone || getTimezonePadrao();
  const [items, setItems] = useState<TaskPurchaseSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    listTaskPurchases(taskId)
      .then((list) => {
        setItems(list);
        onCountChange(list.length);
      })
      .catch(() => setFailed(true));
  }, [taskId, onCountChange]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {failed ? <p role="alert" className="text-base font-semibold text-danger">{t("linked.errLoad")}</p> : null}
      {items && items.length === 0 ? <p className="text-base text-muted">{t("linked.noPurchases")}</p> : null}
      {items && items.length > 0 ? (
        <ul className="grid gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-3 py-2">
              <div className="min-w-[10rem] flex-1">
                <Link className="text-base font-semibold text-primary underline" to={"/compras"}>
                  {item.item}
                </Link>
                <p className="text-sm text-muted">
                  {t("linked.purchaseLine", { quantity: item.quantity, total: formatCurrencyBRL(item.estimated_amount) })} · {formatMaintenanceDateTime(item.created_at, timezone)}
                  {item.person_name ? ` · ${item.person_name}` : ""}
                </p>
              </div>
              <StatusBadge label={getPurchaseStatusLabel(item.status as PurchaseStatus)} variant={getPurchaseStatusVariant(item.status as PurchaseStatus)} />
            </li>
          ))}
        </ul>
      ) : null}
      {canCreate ? (
        <div>
          <Link
            className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-base font-semibold text-text transition hover:border-primary hover:text-primary"
            to={`/compras?novaParaTarefa=${taskId}&projeto=${projectId}&volta=${encodeURIComponent(returnPath(projectId, taskId, "purchases"))}`}
          >
            <ShoppingCart className="mr-2 h-4 w-4" aria-hidden="true" />
            {t("linked.newPurchase")}
          </Link>
          <p className="mt-2 text-sm text-muted">{t("linked.newPurchaseHint")}</p>
        </div>
      ) : (
        <p className="text-sm text-muted">{t("linked.closedProject")}</p>
      )}
    </div>
  );
}
