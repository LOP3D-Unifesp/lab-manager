import type { DragEvent } from "react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { FileUp, X } from "lucide-react";

import { useT } from "../../i18n";
import { formatarMinutos } from "../../lib/domain";
import { groupObjectNames, read3mf, Read3mfError, type PlateInfo, type Project3mf } from "../../lib/gcode3mf";
import { Button } from "../ui/Button";

type Props = {
  project: Project3mf | null;
  plateIndex: number;
  allPlates: boolean;
  /** Avisos já montados pela tela: máquina diferente da fatiada, rolo com pouco material, mesa acima do limite. */
  warnings: string[];
  onLoaded: (project: Project3mf) => void;
  onClear: () => void;
  onPlate: (index: number) => void;
  onAllPlates: (value: boolean) => void;
  preparoMinutos: number;
};

// Ler o .gcode.3mf no próprio navegador: o arquivo não é enviado nem guardado, só os dados da fatia preenchem a reserva.
export function SlicedFilePicker({ allPlates, onAllPlates, onClear, onLoaded, onPlate, plateIndex, preparoMinutos, project, warnings }: Props) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const plate: PlateInfo | undefined = project?.plates.find((item) => item.index === plateIndex);

  const thumbnailUrl = useMemo(() => (plate?.thumbnail ? URL.createObjectURL(new Blob([plate.thumbnail as BlobPart], { type: "image/png" })) : null), [plate]);
  useEffect(() => () => (thumbnailUrl ? URL.revokeObjectURL(thumbnailUrl) : undefined), [thumbnailUrl]);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void load(file);
  }

  // Também dá para arrastar o arquivo do computador para cá.
  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (project || reading) return;
    const file = event.dataTransfer.files?.[0];
    if (file) void load(file);
  }

  async function load(file: File) {
    try {
      setReading(true);
      setError("");
      onLoaded(await read3mf(await file.arrayBuffer(), file.name));
    } catch (caught) {
      const code = caught instanceof Read3mfError ? caught.code : "not_zip";
      setError(t(code === "not_sliced" ? "file.errNotSliced" : code === "too_large" ? "file.errTooLarge" : "file.errNotZip"));
    } finally {
      setReading(false);
    }
  }

  const summary = plate
    ? [
        formatarMinutos(plate.printMinutes),
        plate.weightGrams !== null ? `${plate.weightGrams.toLocaleString(undefined, { maximumFractionDigits: 1 })} g` : null,
        plate.filaments.map((item) => item.type).filter(Boolean).join(" + ") || null,
        plate.supportUsed ? t("file.support") : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <div
      className={["grid gap-2 rounded-lg border bg-surface p-3 transition", dragging ? "border-primary bg-primary-soft" : "border-border"].join(" ")}
      onDragOver={(event) => {
        if (project) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
    >
      <input ref={input} className="sr-only" type="file" accept=".3mf" tabIndex={-1} aria-label={t("file.pick")} onChange={choose} />
      {!project ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" className="min-h-11" disabled={reading} onClick={() => input.current?.click()}>
              <FileUp className="mr-2 h-4 w-4" aria-hidden="true" />
              {reading ? t("file.reading") : t("file.pick")}
            </Button>
            <p className="min-w-0 flex-1 text-sm text-muted">{t("file.hint")}</p>
          </div>
          {error ? <p className="text-sm font-semibold text-danger">{error}</p> : null}
        </>
      ) : (
        <>
          <div className="flex items-start gap-3">
            {thumbnailUrl ? <img src={thumbnailUrl} alt="" className="h-28 w-28 shrink-0 rounded-lg border border-border bg-background object-contain sm:h-36 sm:w-36" /> : null}
            <div className="min-w-0 flex-1">
              <p className="break-words text-base font-bold text-text">{summary}</p>
              {plate && plate.objects.length > 0 ? <p className="break-words text-sm text-muted">{groupObjectNames(plate.objects)}</p> : null}
              {project.printerModel ? <p className="break-words text-sm text-muted">{project.printerModel}</p> : null}
            </div>
            <button type="button" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-background hover:text-text" title={t("file.remove")} aria-label={t("file.remove")} onClick={onClear}>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {project.plates.length > 1 ? (
            <div className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {project.plates.map((item) => (
                  <button
                    key={item.index}
                    type="button"
                    aria-pressed={!allPlates && item.index === plateIndex}
                    className={[
                      "min-h-11 rounded-lg border px-3 text-base font-semibold transition",
                      !allPlates && item.index === plateIndex ? "border-primary bg-primary-soft text-primary-dark" : "border-border bg-surface text-muted hover:border-primary hover:text-primary",
                    ].join(" ")}
                    onClick={() => {
                      onAllPlates(false);
                      onPlate(item.index);
                    }}
                  >
                    {t("file.plate", { n: item.index })}
                  </button>
                ))}
              </div>
              <label className="flex min-h-11 items-center gap-2 text-base font-semibold text-text">
                <input type="checkbox" className="h-4 w-4 accent-primary" checked={allPlates} onChange={(event) => onAllPlates(event.target.checked)} />
                {t("file.allPlates", { count: project.plates.length })}
              </label>
              {allPlates ? <p className="text-sm text-muted">{t("file.queueNote", { prep: preparoMinutos })}</p> : null}
            </div>
          ) : null}

          {warnings.map((warning) => (
            <p key={warning} className="text-sm font-semibold text-warning-dark">
              {warning}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
