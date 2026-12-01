import { useMemo, useState } from "react";

import { formatDateTime, localizedName, useT } from "../../i18n";
import {
  describeFailure,
  getDataNoFuso,
  groupBookingsByEquipmentAndDay,
  type EquipmentBooking,
  type EquipmentType,
} from "../../lib/domain";
import { Card } from "../ui/Card";
import { StatusBadge } from "../ui/StatusBadge";
import { getBookingBadge } from "./bookingStatusVariants";

const selectClassName =
  "min-h-11 min-w-0 rounded-lg border border-border bg-background px-4 text-base font-normal text-text outline-none transition focus:border-primary";

// Histórico separado por equipamento e, dentro de cada um, por dia (no fuso do laboratório).
export function BookingsByEquipment({ bookings, timezone }: { bookings: EquipmentBooking[]; timezone: string }) {
  const t = useT();
  const [typeId, setTypeId] = useState("all");
  const [equipmentId, setEquipmentId] = useState("all");
  const groups = useMemo(() => groupBookingsByEquipmentAndDay(bookings, timezone), [bookings, timezone]);

  const types = new Map<string, EquipmentType>();
  for (const group of groups) {
    if (group.equipment?.type) types.set(group.equipment.type.id, group.equipment.type);
  }
  // Um filtro que deixou de existir (mudaram o status ou a busca) volta a valer como "todos".
  const activeType = types.has(typeId) ? typeId : "all";
  const ofType = groups.filter((group) => activeType === "all" || group.equipment?.type_id === activeType);
  const activeEquipment = ofType.some((group) => group.equipmentId === equipmentId) ? equipmentId : "all";
  const visible = ofType.filter((group) => activeEquipment === "all" || group.equipmentId === activeEquipment);

  const formatTime = (value: string) => formatDateTime(value, { hour: "2-digit", minute: "2-digit", timeZone: timezone });
  const formatEnd = (booking: EquipmentBooking) =>
    getDataNoFuso(new Date(booking.starts_at), timezone) === getDataNoFuso(new Date(booking.ends_at), timezone)
      ? formatTime(booking.ends_at)
      : formatDateTime(booking.ends_at, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: timezone });

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="grid gap-2 text-base font-semibold text-text sm:w-64">
          {t("bookingsHistory.type")}
          <select className={selectClassName} value={activeType} onChange={(event) => setTypeId(event.target.value)}>
            <option value="all">{t("bookingsHistory.allTypes")}</option>
            {[...types.values()].map((type) => (
              <option key={type.id} value={type.id}>
                {localizedName(type)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-2 text-base font-semibold text-text sm:w-64">
          {t("bookingsList.colEquipment")}
          <select className={selectClassName} value={activeEquipment} onChange={(event) => setEquipmentId(event.target.value)}>
            <option value="all">{t("bookingsHistory.allEquipment")}</option>
            {ofType.map((group) => (
              <option key={group.equipmentId} value={group.equipmentId}>
                {group.equipment?.name ?? t("bookings.removedEquipment")}
              </option>
            ))}
          </select>
        </label>
      </div>

      {visible.map((group) => (
        <Card key={group.equipmentId} className="p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-bold text-text">{group.equipment?.name ?? t("bookings.removedEquipment")}</h2>
            <p className="text-sm font-semibold text-muted">
              {group.equipment?.type ? `${localizedName(group.equipment.type)} · ` : ""}
              {t("bookingsList.count", { count: group.days.reduce((total, day) => total + day.bookings.length, 0) })}
            </p>
          </div>

          {group.days.map((day) => (
            <section key={day.date} className="mt-4">
              <h3 className="border-b border-border pb-1 text-sm font-bold uppercase tracking-wide text-muted">
                {formatDateTime(`${day.date}T12:00:00Z`, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" })}
              </h3>
              <ul>
                {day.bookings.map((booking) => (
                  <li
                    key={booking.id}
                    className="grid gap-1 border-b border-border py-2.5 last:border-b-0 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:items-center sm:gap-3"
                  >
                    <span className="text-base font-bold tabular-nums text-text">
                      {formatTime(booking.starts_at)} – {formatEnd(booking)}
                    </span>
                    <span className="min-w-0 break-words text-base text-muted">
                      <strong className="text-text">{booking.project_name}</strong>
                      {" · "}
                      {booking.profile?.full_name ?? t("bookings.removedUser")}
                      {booking.material ? ` · ${booking.material.name}` : ""}
                      {describeFailure(booking) ? <span className="block text-sm text-danger-dark">{describeFailure(booking)}</span> : null}
                    </span>
                    <span>
                      <StatusBadge {...getBookingBadge(booking)} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </Card>
      ))}
    </div>
  );
}
