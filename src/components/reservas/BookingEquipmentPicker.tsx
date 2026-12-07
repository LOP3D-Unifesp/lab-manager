import type { Equipment } from "../../lib/domain";
import type { StatusVariant } from "../ui/StatusBadge";

export type EquipmentOption = {
  equipment: Equipment;
  selectable: boolean;
  /** Situação no horário pedido; vazia enquanto não há o que informar. */
  state: { label: string; variant: StatusVariant } | null;
  /** Destaque curto sob o nome, como "combina com o arquivo". */
  hint?: string;
};

const stateClassName: Record<StatusVariant, string> = {
  neutral: "text-muted",
  success: "text-success-dark",
  warning: "text-warning-dark",
  danger: "text-danger-dark",
  info: "text-primary-dark",
  primary: "text-primary-dark",
  accent: "text-accent-dark",
};

type Props = {
  options: EquipmentOption[];
  selectedId: string;
  onSelect: (equipment: Equipment) => void;
};

// Uma linha por equipamento, com uma única informação: dá ou não para reservar, e por quê. A ordem não muda, para a
// escolha não saltar de lugar enquanto os outros campos são preenchidos.
export function BookingEquipmentPicker({ onSelect, options, selectedId }: Props) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map(({ equipment, hint, selectable, state }) => {
        const selected = selectedId === equipment.id;
        return (
          <label
            key={equipment.id}
            className={[
              "flex min-h-14 min-w-0 items-center gap-3 rounded-lg border px-3 py-2 transition",
              selected ? (selectable ? "border-primary bg-primary-soft" : "border-danger bg-danger-soft") : "border-border",
              selectable ? "cursor-pointer hover:border-primary" : selected ? "" : "cursor-not-allowed bg-background",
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
              {hint ? <span className="block truncate text-sm font-semibold text-success-dark">{hint}</span> : null}
            </span>
            {state ? <span className={["max-w-[9rem] text-right text-sm font-semibold leading-tight", stateClassName[state.variant]].join(" ")}>{state.label}</span> : null}
          </label>
        );
      })}
    </div>
  );
}
