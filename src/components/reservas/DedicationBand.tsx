import { CalendarRange } from "lucide-react";

import { useT } from "../../i18n";
import { formatDay, type EquipmentDedication } from "../../lib/dedications";
import { getProjectColor } from "../../lib/projects";

// Reserva para projeto: verde, para não confundir com as reservas (azul), a manutenção (cinza) nem os avisos (amarelo e vermelho).
export const dedicationClassName = "border-success bg-success-soft text-success-dark";

type Props = {
  dedication: EquipmentDedication;
  equipmentName: string;
  selected: boolean;
  onClick: () => void;
  /** Posição da faixa dentro da linha (absoluta). */
  style?: React.CSSProperties;
  /** Na linha do tempo do dia o texto acompanha a rolagem, ao lado do nome do equipamento. */
  stickyLabel?: boolean;
};

/** Faixa de uma impressora reservada para um projeto, igual no dia e na semana. */
export function DedicationBand({ dedication, equipmentName, onClick, selected, stickyLabel = false, style }: Props) {
  const t = useT();
  return (
    <button
      type="button"
      aria-label={`${equipmentName}: ${t("dedication.timeline", { project: dedication.project_name, to: formatDay(dedication.ends_on) })}`}
      title={t("dedication.badge", { project: dedication.project_name, from: formatDay(dedication.starts_on), to: formatDay(dedication.ends_on) })}
      className={`absolute inset-y-1 z-[5] flex flex-col justify-center rounded-md border px-1.5 text-left ${dedicationClassName} ${selected ? "ring-2 ring-primary" : ""} ${style ? "" : "left-0 right-0"}`}
      style={style}
      onClick={onClick}
    >
      <span className={stickyLabel ? "sticky left-[8.5rem] grid w-fit max-w-full sm:left-[11.5rem]" : "grid w-fit max-w-full"}>
        <span className="flex min-w-0 items-start gap-1 text-sm font-bold leading-tight">
          <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: getProjectColor(dedication.project_id) }} />
          <CalendarRange className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="break-words">{dedication.project_name}</span>
        </span>
        <span className="text-sm font-semibold opacity-80">{t("dedication.until", { to: formatDay(dedication.ends_on) })}</span>
      </span>
    </button>
  );
}
