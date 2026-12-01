import { useT } from "../../i18n";
import { hasBookingFilters, emptyBookingFilters, type BookingFilters } from "../../lib/bookingFilters";
import { Button } from "../ui/Button";

export type FilterOption = { id: string; label: string; typeId?: string };

type Props = {
  types: FilterOption[];
  equipment: FilterOption[];
  projects: FilterOption[];
  value: BookingFilters;
  onChange: (next: BookingFilters) => void;
};

const selectClassName =
  "min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base font-normal text-text outline-none transition focus:border-primary sm:w-52";

// Tipo e equipamento escondem as linhas; o projeto destaca as reservas dele na linha do tempo e filtra as listas.
export function BookingFiltersBar({ equipment, onChange, projects, types, value }: Props) {
  const t = useT();
  const equipmentOptions = equipment.filter((option) => !value.typeId || option.typeId === value.typeId);
  if (types.length < 2 && equipment.length < 2 && projects.length === 0) return null;

  return (
    <div role="group" aria-label={t("bookingFilter.label")} className="mb-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
      {types.length > 1 ? (
        <label className="grid gap-1 text-base font-semibold text-muted">
          {t("bookingFilter.type")}
          <select
            className={selectClassName}
            value={value.typeId}
            onChange={(event) => {
              const typeId = event.target.value;
              // O equipamento escolhido só continua se for do tipo novo.
              const keeps = equipment.some((option) => option.id === value.equipmentId && (!typeId || option.typeId === typeId));
              onChange({ ...value, typeId, equipmentId: keeps ? value.equipmentId : "" });
            }}
          >
            <option value="">{t("bookingFilter.allTypes")}</option>
            {types.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {equipment.length > 1 ? (
        <label className="grid gap-1 text-base font-semibold text-muted">
          {t("bookings.equipment")}
          <select className={selectClassName} value={value.equipmentId} onChange={(event) => onChange({ ...value, equipmentId: event.target.value })}>
            <option value="">{t("bookingFilter.allEquipment")}</option>
            {equipmentOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {projects.length > 0 ? (
        <label className="grid gap-1 text-base font-semibold text-muted">
          {t("bookings.project")}
          <select className={selectClassName} value={value.projectId} onChange={(event) => onChange({ ...value, projectId: event.target.value })}>
            <option value="">{t("bookingFilter.allProjects")}</option>
            {projects.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {hasBookingFilters(value) ? (
        <Button variant="ghost" onClick={() => onChange(emptyBookingFilters)}>
          {t("bookingFilter.clear")}
        </Button>
      ) : null}
    </div>
  );
}
