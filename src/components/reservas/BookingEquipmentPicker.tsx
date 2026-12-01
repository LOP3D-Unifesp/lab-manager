import type { Equipment } from "../../lib/domain";
import type { StatusVariant } from "../ui/StatusBadge";

export type EquipmentOption = {
  equipment: Equipment;
  selectable: boolean;
  /** Situação no horário pedido; vazia enquanto não há o que informar. */
  state: { label: string; variant: StatusVariant } | null;
};

const stateClassName: Record<StatusVariant, string> = {
  neutral: "text-muted",
  success: "text-success-dark",
  warning: "text-warning-dark",
  danger: "text-danger-dark",
  info: "text-primary-dark",
};

type Props = {
  options: EquipmentOption[];
  selectedId: string;
  /** Equipamento já pedido (pela linha do tempo, por exemplo), marcado de leve até dar para selecionar. */
  preferredId: string;
  onSelect: (equipment: Equipment) => void;
};

// Uma linha por equipamento, com uma única informação: dá ou não para reservar, e por quê. Os disponíveis vêm primeiro.
export function BookingEquipmentPicker({ onSelect, options, preferredId, selectedId }: Props) {
  const sorted = [...options].sort((a, b) => Number(b.selectable) - Number(a.selectable));

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {sorted.map(({ equipment, selectable, state }) => {
        const selected = selectedId === equipment.id;
        return (
          <label
            key={equipment.id}
            className={[
              "flex min-h-14 min-w-0 items-center gap-3 rounded-lg border px-3 py-2 transition",
              selected ? "border-primary bg-primary-soft" : !selectedId && preferredId === equipment.id ? "border-primary" : "border-border",
              selectable ? "cursor-pointer hover:border-primary" : "cursor-not-allowed bg-background",
            ].join(" ")}
          >
            <input
              type="radio"
              name="equipment_id"
              className="h-5 w-5 shrink-0 accent-primary"
              checked={selected}
              disabled={!selectable}
              onChange={() => onSelect(equipment)}
            />
            <span className="min-w-0 flex-1">
              <span className={["block truncate text-base font-bold", selectable ? "text-text" : "text-muted"].join(" ")}>{equipment.name}</span>
              {equipment.model ? <span className="block truncate text-sm text-muted">{equipment.model}</span> : null}
            </span>
            {state ? <span className={["max-w-[9rem] text-right text-sm font-semibold leading-tight", stateClassName[state.variant]].join(" ")}>{state.label}</span> : null}
          </label>
        );
      })}
    </div>
  );
}
