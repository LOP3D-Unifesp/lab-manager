import { useT } from "../../i18n";
import { AJUSTE_MAXIMO_IMPRESSAO_MINUTOS, formatarMinutos, type TempoOcupado } from "../../lib/domain";

export type OccupiedField = "preparo" | "folga" | "resfriamento";

type Props = {
  /** O que vai ocupar a máquina; nulo enquanto o tempo de impressão não estiver informado. */
  tempo: TempoOcupado | null;
  /** Total já arredondado para 15 minutos, como o banco espera. */
  total: number | null;
  /** Há algo digitado no tempo de impressão, mas não é um tempo possível. */
  printInvalid: boolean;
  /** Texto de cada campo (o sugerido ou o que a pessoa digitou). */
  values: Record<OccupiedField, string>;
  adjusted: boolean;
  onChange: (field: OccupiedField, value: string) => void;
  onReset: () => void;
};

// Como um recibo: cada parte do tempo numa linha, as que se pode ajustar já com o campo, e o total em cima.
export function OccupiedTimeFields({ adjusted, onChange, onReset, printInvalid, tempo, total, values }: Props) {
  const t = useT();
  const editable: Array<{ field: OccupiedField; label: string; hint: string }> = [
    { field: "preparo", label: t("occupied.setup"), hint: t("occupied.setupHint") },
    { field: "folga", label: t("occupied.buffer"), hint: t("occupied.bufferHint") },
    { field: "resfriamento", label: t("occupied.cooldown"), hint: t("occupied.cooldownHint") },
  ];
  const sum = tempo ? tempo.print + tempo.setup + tempo.buffer + tempo.cooldown : 0;

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-column p-3" aria-label={t("occupied.title")}>
      {tempo ? (
        <>
          <div>
            {total === null ? (
              <p role="alert" className="text-sm font-semibold text-danger">{t("occupied.invalidTotal")}</p>
            ) : (
              <>
                <p className="text-base font-bold text-text">{t("occupied.total", { time: formatarMinutos(total) })}</p>
                {sum !== total ? <p className="text-sm text-muted">{t("occupied.roundedFrom", { sum: formatarMinutos(sum) })}</p> : null}
              </>
            )}
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3">
            <div className="text-base font-semibold text-text">
              {t("occupied.print")}
              <p className="text-sm font-normal text-muted">{t("occupied.printHint")}</p>
            </div>
            <p className="text-right text-base font-semibold text-text">{formatarMinutos(tempo.print)}</p>

            {editable.map(({ field, hint, label }) => (
              <div key={field} className="contents">
                <label htmlFor={`ocupado-${field}`} className="text-base font-semibold text-text">
                  {label}
                  <span className="block text-sm font-normal text-muted">{hint}</span>
                </label>
                <span className="flex items-center gap-1.5">
                  <input
                    id={`ocupado-${field}`}
                    className="min-h-11 w-20 rounded-lg border border-border bg-background px-2 text-right text-base font-normal text-text outline-none transition focus:border-primary"
                    inputMode="numeric"
                    min={0}
                    max={AJUSTE_MAXIMO_IMPRESSAO_MINUTOS}
                    step={5}
                    type="number"
                    value={values[field]}
                    onChange={(event) => onChange(field, event.target.value)}
                  />
                  <span className="text-sm text-muted">min</span>
                </span>
              </div>
            ))}
          </div>

          {adjusted ? (
            <button type="button" className="min-h-11 w-fit text-base font-semibold text-primary" onClick={onReset}>
              {t("occupied.reset")}
            </button>
          ) : null}
        </>
      ) : (
        <p className={["text-sm", printInvalid ? "font-semibold text-danger" : "text-muted"].join(" ")}>{t(printInvalid ? "occupied.invalid" : "occupied.needTime")}</p>
      )}

      <p className="text-sm text-muted">{t("occupied.bringFile")}</p>
    </section>
  );
}
