import { useEffect, useRef } from "react";

// Imagens coladas (Ctrl+V). Print de tela chega como "image.png"; damos um nome com a extensão certa.
export function imagesFromClipboard(data: { items?: ArrayLike<{ kind: string; type: string; getAsFile(): File | null }> } | null | undefined): File[] {
  const files: File[] = [];
  for (const item of Array.from(data?.items ?? [])) {
    if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (!file) continue;
    const extension = item.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
    files.push(file.name && file.name !== "image.png" ? file : new File([file], `colada-${Date.now()}-${files.length}.${extension}`, { type: file.type }));
  }
  return files;
}

// Escuta o Ctrl+V na página enquanto `enabled`. Só intercepta quando há imagem: colar texto segue normal.
export function usePasteImages(onFiles: (files: File[]) => void, enabled = true) {
  const handler = useRef(onFiles);
  handler.current = onFiles;

  useEffect(() => {
    if (!enabled) return undefined;
    function onPaste(event: ClipboardEvent) {
      const files = imagesFromClipboard(event.clipboardData);
      if (files.length === 0) return;
      event.preventDefault();
      handler.current(files);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [enabled]);
}
