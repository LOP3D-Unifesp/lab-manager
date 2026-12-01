// Leitor mínimo de .zip no navegador: lista as entradas pelo diretório central e abre só as que forem pedidas.
// Cobre os métodos 0 (sem compressão) e 8 (deflate), que é o que os .3mf usam. Não lê .zip64.

export type ZipEntry = { name: string; method: number; compressedSize: number; size: number; offset: number };

export class ZipReadError extends Error {
  constructor(public code: "not_zip" | "unsupported" | "too_large") {
    super(code);
  }
}

const decoder = new TextDecoder();

export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // O registro final fica no fim do arquivo, depois de um comentário opcional de até 64 KB.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new ZipReadError("not_zip");

  const count = view.getUint16(end + 10, true);
  let position = view.getUint32(end + 16, true);
  if (count === 0xffff || position === 0xffffffff) throw new ZipReadError("unsupported");

  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i += 1) {
    if (position + 46 > bytes.length || view.getUint32(position, true) !== 0x02014b50) throw new ZipReadError("not_zip");
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    entries.push({
      name: decoder.decode(bytes.subarray(position + 46, position + 46 + nameLength)),
      method: view.getUint16(position + 10, true),
      compressedSize: view.getUint32(position + 20, true),
      size: view.getUint32(position + 24, true),
      offset: view.getUint32(position + 42, true),
    });
    position += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Abre uma entrada. `maxSize` protege contra arquivos que se expandem demais. */
export async function readZipEntry(bytes: Uint8Array, entry: ZipEntry, maxSize = 8 * 1024 * 1024): Promise<Uint8Array> {
  if (entry.size > maxSize) throw new ZipReadError("too_large");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (entry.offset + 30 > bytes.length || view.getUint32(entry.offset, true) !== 0x04034b50) throw new ZipReadError("not_zip");
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  const data = bytes.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return data;
  if (entry.method !== 8) throw new ZipReadError("unsupported");

  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const out = new Uint8Array(await new Response(stream).arrayBuffer());
  if (out.length > maxSize) throw new ZipReadError("too_large");
  return out;
}
