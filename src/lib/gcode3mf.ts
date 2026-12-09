// Lê um .gcode.3mf (Bambu Studio / Orca) no navegador. Só os dados da fatia são usados: o arquivo, o gcode e o caminho
// do computador nunca saem daqui; a miniatura serve para mostrar na tela e não é guardada.
import { listZipEntries, readZipEntry, ZipReadError } from "./zipRead";

export type FilamentInfo = { type: string; color: string | null; usedGrams: number | null };

export type PlateInfo = {
  index: number;
  /** Tempo de impressão do fatiador, em minutos (já inclui o aquecimento da máquina). */
  printMinutes: number;
  weightGrams: number | null;
  filaments: FilamentInfo[];
  supportUsed: boolean;
  objects: string[];
  thumbnail: Uint8Array | null;
};

export type Project3mf = {
  plates: PlateInfo[];
  printerModel: string | null;
  nozzleDiameter: number | null;
  layerHeight: number | null;
  bedType: string | null;
  /** Nome do projeto no fatiador (metadado "Title") ou, na falta dele, o nome do arquivo sem a extensão. */
  title: string | null;
};

export type Read3mfErrorCode = "not_zip" | "not_sliced" | "too_large" | "unsupported";

export class Read3mfError extends Error {
  constructor(public code: Read3mfErrorCode) {
    super(code);
  }
}

// Só o que cabe numa reserva e ajuda a entender falhas depois; sem nome de arquivo, caminho nem miniatura.
export type BookingFileInfo = {
  plate: number;
  weight_g: number | null;
  filament: string | null;
  color: string | null;
  printer_model: string | null;
  nozzle_mm: number | null;
  layer_mm: number | null;
  bed_type: string | null;
  support: boolean;
};

const MAX_FILE_BYTES = 200 * 1024 * 1024;

function decodeXml(value: string) {
  return value.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function attributes(tag: string) {
  const result: Record<string, string> = {};
  for (const match of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) result[match[1]] = decodeXml(match[2]);
  return result;
}

function toNumber(value: string | undefined) {
  if (value === undefined) return null;
  const parsed = Number(value.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseSliceInfo(xml: string): Array<Omit<PlateInfo, "thumbnail">> {
  const plates: Array<Omit<PlateInfo, "thumbnail">> = [];
  for (const block of xml.matchAll(/<plate>([\s\S]*?)<\/plate>/g)) {
    const body = block[1];
    const meta: Record<string, string> = {};
    for (const tag of body.matchAll(/<metadata\b[^>]*>/g)) {
      const { key, value } = attributes(tag[0]);
      if (key) meta[key] = value ?? "";
    }
    const seconds = toNumber(meta.prediction);
    if (seconds === null || seconds <= 0) continue;
    const filaments = [...body.matchAll(/<filament\b[^>]*>/g)].map((tag) => {
      const item = attributes(tag[0]);
      return { type: item.type ?? "", color: item.color ?? null, usedGrams: toNumber(item.used_g) };
    });
    plates.push({
      index: toNumber(meta.index) ?? plates.length + 1,
      printMinutes: Math.ceil(seconds / 60),
      weightGrams: toNumber(meta.weight),
      filaments,
      supportUsed: meta.support_used === "true",
      objects: [...body.matchAll(/<object\b[^>]*>/g)].map((tag) => attributes(tag[0]).name).filter(Boolean),
    });
  }
  return plates.sort((a, b) => a.index - b.index);
}

// Das configurações só interessam estes campos; o resto (inclusive caminhos locais) é ignorado.
export function parseProjectSettings(json: string) {
  let settings: Record<string, unknown>;
  try {
    settings = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return { printerModel: null, nozzleDiameter: null, layerHeight: null, bedType: null };
  }
  const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  return {
    printerModel: text(settings.printer_model),
    nozzleDiameter: toNumber(String(first(settings.nozzle_diameter) ?? "")),
    layerHeight: toNumber(String(settings.layer_height ?? "")),
    bedType: text(settings.curr_bed_type),
  };
}

export async function read3mf(buffer: ArrayBuffer, fileName?: string): Promise<Project3mf> {
  if (buffer.byteLength > MAX_FILE_BYTES) throw new Read3mfError("too_large");
  const bytes = new Uint8Array(buffer);
  try {
    const entries = listZipEntries(bytes);
    const find = (name: string) => entries.find((entry) => entry.name === name);
    const sliceInfo = find("Metadata/slice_info.config");
    // Projeto salvo sem fatiar não tem tempo nem peso.
    if (!sliceInfo) throw new Read3mfError("not_sliced");
    const plates = parseSliceInfo(new TextDecoder().decode(await readZipEntry(bytes, sliceInfo)));
    if (plates.length === 0) throw new Read3mfError("not_sliced");

    const settingsEntry = find("Metadata/project_settings.config");
    const settings = parseProjectSettings(settingsEntry ? new TextDecoder().decode(await readZipEntry(bytes, settingsEntry)) : "");

    const withThumbnails = await Promise.all(
      plates.map(async (plate) => {
        const entry = find(`Metadata/plate_${plate.index}.png`);
        return { ...plate, thumbnail: entry ? await readZipEntry(bytes, entry, 2 * 1024 * 1024).catch(() => null) : null };
      }),
    );
    const modelEntry = find("3D/3dmodel.model");
    const modelTitle = modelEntry ? readModelTitle(new TextDecoder().decode(await readZipEntry(bytes, modelEntry, 256 * 1024).catch(() => new Uint8Array()))) : null;
    return { plates: withThumbnails, ...settings, title: modelTitle ?? titleFromFileName(fileName) };
  } catch (error) {
    if (error instanceof Read3mfError) throw error;
    if (error instanceof ZipReadError) throw new Read3mfError(error.code);
    throw new Read3mfError("not_zip");
  }
}

export function toBookingFileInfo(project: Project3mf, plate: PlateInfo): BookingFileInfo {
  const main = plate.filaments[0];
  return {
    plate: plate.index,
    weight_g: plate.weightGrams,
    filament: main?.type || null,
    color: main?.color ?? null,
    printer_model: project.printerModel,
    nozzle_mm: project.nozzleDiameter,
    layer_mm: project.layerHeight,
    bed_type: project.bedType,
    support: plate.supportUsed,
  };
}

// Material cadastrado que combina com o tipo do fatiador ("PLA" casa com "PLA Premium"); nulo se não houver um só.
export function matchMaterialByType<T extends { id: string; name: string }>(materials: T[], type: string | undefined) {
  const wanted = (type ?? "").trim().toLowerCase();
  if (!wanted) return null;
  // Nome idêntico ao do arquivo ("PLA") vale mais que os que só o contêm ("PLA Premium", "PLA Matte").
  const exact = materials.filter((material) => material.name.trim().toLowerCase() === wanted);
  if (exact.length === 1) return exact[0];
  const found = materials.filter((material) => material.name.toLowerCase().includes(wanted));
  return found.length === 1 ? found[0] : null;
}

// Equipamento cujo modelo ou nome combina com o modelo do arquivo ("Bambu Lab X1 Carbon" casa com "X1 Carbon").
export function matchesPrinterModel(equipment: { name: string; model: string | null }, printerModel: string | null) {
  if (!printerModel) return false;
  const normalize = (value: string) => value.toLowerCase().replace(/bambu\s*lab/g, "").replace(/[^a-z0-9]/g, "");
  const wanted = normalize(printerModel);
  return [equipment.model, equipment.name].some((value) => {
    const candidate = value ? normalize(value) : "";
    return candidate.length >= 3 && (wanted.includes(candidate) || candidate.includes(wanted));
  });
}

function readModelTitle(xml: string) {
  const match = xml.match(/<metadata[^>]*name="Title"[^>]*>([^<]*)<\/metadata>/);
  const value = match ? decodeXml(match[1]).trim() : "";
  return value || null;
}

function titleFromFileName(fileName: string | undefined) {
  const value = (fileName ?? "").replace(/\.gcode\.3mf$/i, "").replace(/\.3mf$/i, "").trim();
  return value || null;
}

/** Nomes dos objetos sem repetir: peças iguais viram "nome ×20". */
export function groupObjectNames(objects: string[]) {
  const counts = new Map<string, number>();
  for (const name of objects) counts.set(name, (counts.get(name) ?? 0) + 1);
  return Array.from(counts, ([name, count]) => (count > 1 ? `${name} ×${count}` : name)).join(", ");
}

/** Título sugerido para a impressão: o nome do projeto no fatiador (com a mesa, se houver várias) ou os nomes dos objetos; no máximo 120 caracteres. */
export function suggestPrintTitle(project: Pick<Project3mf, "title" | "plates">, plate: Pick<PlateInfo, "index" | "objects">) {
  let title: string;
  if (project.title) {
    title = project.plates.length > 1 ? `${project.title} (${plate.index}/${project.plates.length})` : project.title;
  } else {
    const names = plate.objects.map((name) => name.replace(/\.(stl|3mf|obj|step|stp)$/i, "").trim()).filter(Boolean);
    title = groupObjectNames(names);
  }
  return title ? title.slice(0, 120) : null;
}
