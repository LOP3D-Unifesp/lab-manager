// Geometria do editor de imagem. Com zoom 1 a imagem cobre o quadro; abaixo disso (até `fitZoom`) ela cabe
// inteira, com margens. O deslocamento é guardado como fração do quadro, para a prévia (pequena) e o arquivo final (grande) saírem iguais.
export type CropState = { zoom: number; rotation: 0 | 90 | 180 | 270; flipped: boolean; x: number; y: number };

export const INITIAL_CROP: CropState = { zoom: 1, rotation: 0, flipped: false, x: 0, y: 0 };
export const MAX_ZOOM = 4;

export function rotatedSize(width: number, height: number, rotation: CropState["rotation"]) {
  return rotation % 180 === 0 ? { width, height } : { width: height, height: width };
}

/** Zoom em que a imagem aparece inteira dentro do quadro (1 quando as proporções já batem). */
export function fitZoom(image: { width: number; height: number }, aspect: number, rotation: CropState["rotation"]) {
  const rotated = rotatedSize(image.width, image.height, rotation);
  const ratio = rotated.width / rotated.height / aspect;
  return Math.min(ratio, 1 / ratio);
}

/** Escala da imagem dentro do quadro e os limites do deslocamento, para não sobrar borda vazia. */
export function cropLayout(image: { width: number; height: number }, frame: { width: number; height: number }, state: CropState) {
  const rotated = rotatedSize(image.width, image.height, state.rotation);
  const scale = Math.max(frame.width / rotated.width, frame.height / rotated.height) * state.zoom;
  const maxX = Math.max(0, (rotated.width * scale - frame.width) / 2 / frame.width);
  const maxY = Math.max(0, (rotated.height * scale - frame.height) / 2 / frame.height);
  const clamp = (value: number, max: number) => Math.min(max, Math.max(-max, value));
  return { scale, x: clamp(state.x, maxX), y: clamp(state.y, maxY) };
}

/** Tamanho do arquivo final: os pixels originais que cabem no quadro, limitados a `maxSide`, sem ampliar. */
export function cropOutputSize(image: { width: number; height: number }, aspect: number, state: CropState, maxSide: number) {
  const { scale } = cropLayout(image, { width: aspect, height: 1 }, state);
  const width = aspect / scale;
  const height = 1 / scale;
  const shrink = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * shrink)), height: Math.max(1, Math.round(height * shrink)) };
}

export function drawCrop(canvas: HTMLCanvasElement, image: ImageBitmap, state: CropState, background: string | null) {
  const context = canvas.getContext("2d");
  if (!context) return false;
  const { scale, x, y } = cropLayout(image, canvas, state);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.imageSmoothingQuality = "high";
  context.translate(canvas.width * (0.5 + x), canvas.height * (0.5 + y));
  // Espelhar antes de girar vale como espelhar o que se vê na tela.
  context.scale(state.flipped ? -1 : 1, 1);
  context.rotate((state.rotation * Math.PI) / 180);
  context.scale(scale, scale);
  context.drawImage(image, -image.width / 2, -image.height / 2);
  return true;
}
