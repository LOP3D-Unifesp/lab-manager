// Anexos, reservas e compras ligados a uma tarefa.

export type TaskAttachment = {
  id: string;
  task_id: string;
  kind: "image" | "link" | "pdf";
  title: string | null;
  url: string | null;
  storage_path: string | null;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
};

export type TaskBookingSummary = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  equipment_name: string;
  person_name: string;
};

export type TaskPurchaseSummary = {
  id: string;
  item: string;
  quantity: number;
  estimated_amount: number;
  status: string;
  created_at: string;
  person_name: string;
};

// Endereço digitado ou colado pela pessoa: sem "http" ganha "https://"; só http e https valem. Nulo se não der.
export function normalizeAttachmentLink(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed) || trimmed.length > 2000) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
    return url.toString();
  } catch {
    return null;
  }
}

// Texto curto para mostrar no lugar do endereço inteiro ("drive.google.com").
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// Endereço da própria tarefa, para copiar e colar em mensagens. `basePath` é o caminho base do site (BASE_URL).
export function buildTaskLink(origin: string, basePath: string, projectId: string, taskId: string): string {
  const base = basePath.replace(/\/$/, "");
  return `${origin}${base}/projetos/${projectId}?tarefa=${taskId}&aba=details`;
}
