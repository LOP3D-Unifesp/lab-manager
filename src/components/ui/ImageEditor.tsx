import { FlipHorizontal2, RotateCw } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";

import { useT } from "../../i18n";
import type { TranslationKey } from "../../i18n";
import { INITIAL_CROP, MAX_ZOOM, cropLayout, cropOutputSize, drawCrop, fitZoom, rotatedSize, type CropState } from "../../lib/imageCrop";
import { Button } from "./Button";
import { Modal } from "./Modal";

/** Proporção do quadro (largura / altura); `null` usa a da própria imagem. */
export type AspectOption = { label: TranslationKey; value: number | null };

type ImageEditorProps = {
  file: File;
  aspects: AspectOption[];
  /** Abre com a imagem inteira e deixa afastar até caber, sem cortar nada. */
  allowFit?: boolean;
  /** Máscara redonda (foto de perfil). O arquivo continua quadrado. */
  round?: boolean;
  /** PNG preserva a transparência (logos). */
  format: "image/jpeg" | "image/png";
  maxSide: number;
  hint?: string;
  onCancel: () => void;
  onDone: (file: File) => void;
};

const PREVIEW_SIDE = 800;

export function ImageEditor({ allowFit = false, aspects, file, format, hint, maxSide, onCancel, onDone, round = false }: ImageEditorProps) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [state, setState] = useState<CropState>(INITIAL_CROP);
  const [aspectIndex, setAspectIndex] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    createImageBitmap(file, { imageOrientation: "from-image" })
      .then((bitmap) => (active ? setImage(bitmap) : bitmap.close()))
      .catch(() => active && setError(t("photo.errPrepare")));
    return () => {
      active = false;
    };
  }, [file]);

  const natural = image ? rotatedSize(image.width, image.height, state.rotation) : { width: 4, height: 3 };
  const aspect = aspects[aspectIndex].value ?? natural.width / natural.height;
  const minZoom = allowFit && image ? fitZoom(image, aspect, state.rotation) : 1;

  // Ao abrir, girar ou trocar o formato, volta para o enquadramento inicial.
  useEffect(() => {
    if (image) setState((current) => ({ ...current, zoom: minZoom, x: 0, y: 0 }));
  }, [image, aspectIndex, state.rotation]);

  const frame = aspect >= 1
    ? { width: PREVIEW_SIDE, height: Math.round(PREVIEW_SIDE / aspect) }
    : { width: Math.round(PREVIEW_SIDE * aspect), height: PREVIEW_SIDE };

  useEffect(() => {
    if (image && canvasRef.current) drawCrop(canvasRef.current, image, state, format === "image/jpeg" ? "#fff" : null);
  }, [image, state, frame.width, frame.height, format]);

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (!drag.current || !image) return;
    const box = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - drag.current.x) / box.width;
    const dy = (event.clientY - drag.current.y) / box.height;
    drag.current = { x: event.clientX, y: event.clientY };
    // Parte da posição já limitada, para o arrasto responder na hora depois de encostar na borda.
    setState((current) => {
      const { x, y } = cropLayout(image, frame, current);
      return { ...current, x: x + dx, y: y + dy };
    });
  }

  function confirm() {
    if (!image) return;
    const canvas = document.createElement("canvas");
    Object.assign(canvas, cropOutputSize(image, aspect, state, maxSide));
    if (!drawCrop(canvas, image, state, format === "image/jpeg" ? "#fff" : null)) {
      setError(t("photo.errPrepare"));
      return;
    }
    canvas.toBlob(
      (blob) => {
        if (!blob) setError(t("photo.errPrepare"));
        else onDone(new File([blob], format === "image/png" ? "imagem.png" : "imagem.jpg", { type: format }));
      },
      format,
      0.88,
    );
  }

  return (
    <Modal title={t("imageEditor.title")} description={hint} narrow trackInputs={false} onClose={onCancel}>
      <div className="grid gap-4">
        {aspects.length > 1 ? (
          <div className="flex flex-wrap gap-2">
            {aspects.map((option, index) => (
              <Button
                key={option.label}
                className="min-h-9 px-3 py-1.5 text-sm"
                variant={index === aspectIndex ? "primary" : "secondary"}
                onClick={() => setAspectIndex(index)}
              >
                {t(option.label)}
              </Button>
            ))}
          </div>
        ) : null}

        <div className="flex justify-center rounded-lg border border-border bg-background p-2">
          <div className="relative overflow-hidden" style={{ width: `min(100%, calc(45dvh * ${aspect}))` }}>
            <canvas
              ref={canvasRef}
              width={frame.width}
              height={frame.height}
              className="block h-auto w-full cursor-move touch-none select-none"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { x: event.clientX, y: event.clientY };
              }}
              onPointerMove={move}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            />
            {round ? (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full border-2 border-white shadow-[0_0_0_999px_rgba(0,0,0,0.55)]" />
            ) : null}
          </div>
        </div>

        <label className="grid gap-1 text-sm font-semibold text-muted">
          {t("imageEditor.zoom")}
          <input
            type="range"
            min={minZoom}
            max={MAX_ZOOM}
            step="any"
            value={state.zoom}
            className="w-full accent-primary"
            onChange={(event) => setState((current) => ({ ...current, zoom: Number(event.target.value) }))}
          />
        </label>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            className="min-h-10 px-3 py-2 text-sm"
            onClick={() => setState((current) => ({ ...current, rotation: ((current.rotation + 90) % 360) as CropState["rotation"] }))}
          >
            <RotateCw className="mr-2 h-4 w-4" aria-hidden="true" />
            {t("imageEditor.rotate")}
          </Button>
          <Button
            variant="secondary"
            className="min-h-10 px-3 py-2 text-sm"
            onClick={() => setState((current) => ({ ...current, flipped: !current.flipped, x: -current.x }))}
          >
            <FlipHorizontal2 className="mr-2 h-4 w-4" aria-hidden="true" />
            {t("imageEditor.flip")}
          </Button>
        </div>

        {error ? <p className="text-sm font-semibold text-danger">{error}</p> : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button disabled={!image} onClick={confirm}>
            {t("imageEditor.use")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
