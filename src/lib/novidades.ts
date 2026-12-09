import type { TranslationKey } from "../i18n";
import { version as versaoDoPacote } from "../../package.json";

export type NovidadeItem = { titulo: TranslationKey; texto: TranslationKey };
export type Novidade = { id: string; versao: string; itens: NovidadeItem[] };

export const NOVIDADE_VISTA_KEY = "lab-manager:novidade-vista";

// Mais nova primeiro. O id é data e hora em UTC (AAAA-MM-DDTHH:MM), pois pode haver mais de uma publicação no dia;
// `versao` segue o package.json. A cada publicação com mudança visível, suba a versão e acrescente uma entrada no topo (até 5 itens)
// e as chaves correspondentes em `src/i18n/messages/sistema.ts`.
export const NOVIDADES: Novidade[] = [
  {
    id: "2026-12-09T21:00",
    versao: "0.15.1",
    itens: [{ titulo: "whatsNew.d20261209c.band.title", texto: "whatsNew.d20261209c.band" }],
  },
  {
    id: "2026-12-09T20:00",
    versao: "0.15.0",
    itens: [
      { titulo: "whatsNew.d20261209b.week.title", texto: "whatsNew.d20261209b.week" },
      { titulo: "whatsNew.d20261209b.dedication.title", texto: "whatsNew.d20261209b.dedication" },
      { titulo: "whatsNew.d20261209b.title.title", texto: "whatsNew.d20261209b.title" },
      { titulo: "whatsNew.d20261209b.cancel.title", texto: "whatsNew.d20261209b.cancel" },
      { titulo: "whatsNew.d20261209b.maintenance.title", texto: "whatsNew.d20261209b.maintenance" },
    ],
  },
  {
    id: "2026-12-07T20:00",
    versao: "0.14.0",
    itens: [
      { titulo: "whatsNew.d20261207h.users.title", texto: "whatsNew.d20261207h.users" },
      { titulo: "whatsNew.d20261207h.photos.title", texto: "whatsNew.d20261207h.photos" },
      { titulo: "whatsNew.d20261207h.width.title", texto: "whatsNew.d20261207h.width" },
    ],
  },
  {
    id: "2026-12-07T19:30",
    versao: "0.13.2",
    itens: [{ titulo: "whatsNew.d20261207g.button.title", texto: "whatsNew.d20261207g.button" }],
  },
  {
    id: "2026-12-07T19:00",
    versao: "0.13.1",
    itens: [{ titulo: "whatsNew.d20261207f.photos.title", texto: "whatsNew.d20261207f.photos" }],
  },
  {
    id: "2026-12-07T18:00",
    versao: "0.13.0",
    itens: [
      { titulo: "whatsNew.d20261207e.suggestions.title", texto: "whatsNew.d20261207e.suggestions" },
      { titulo: "whatsNew.d20261207e.users.title", texto: "whatsNew.d20261207e.users" },
    ],
  },
  {
    id: "2026-12-07T16:30",
    versao: "0.12.0",
    itens: [
      { titulo: "whatsNew.d20261207d.dedication.title", texto: "whatsNew.d20261207d.dedication" },
      { titulo: "whatsNew.d20261207d.photos.title", texto: "whatsNew.d20261207d.photos" },
      { titulo: "whatsNew.d20261207d.submissions.title", texto: "whatsNew.d20261207d.submissions" },
    ],
  },
  {
    id: "2026-12-07T16:00",
    versao: "0.11.0",
    itens: [
      { titulo: "whatsNew.d20261207c.approval.title", texto: "whatsNew.d20261207c.approval" },
      { titulo: "whatsNew.d20261207c.edit.title", texto: "whatsNew.d20261207c.edit" },
    ],
  },
  {
    id: "2026-12-07T15:40",
    versao: "0.10.0",
    itens: [
      { titulo: "whatsNew.d20261207b.management.title", texto: "whatsNew.d20261207b.management" },
      { titulo: "whatsNew.d20261207b.resources.title", texto: "whatsNew.d20261207b.resources" },
      { titulo: "whatsNew.d20261207b.releases.title", texto: "whatsNew.d20261207b.releases" },
    ],
  },
  {
    id: "2026-12-07T15:10",
    versao: "0.9.1",
    itens: [
      { titulo: "whatsNew.d20261207a.pencil.title", texto: "whatsNew.d20261207a.pencil" },
    ],
  },
  {
    id: "2026-12-05T20:30",
    versao: "0.9.0",
    itens: [
      { titulo: "whatsNew.d20261205.projects.title", texto: "whatsNew.d20261205.projects" },
      { titulo: "whatsNew.d20261205.suggestions.title", texto: "whatsNew.d20261205.suggestions" },
      { titulo: "whatsNew.d20261205.translate.title", texto: "whatsNew.d20261205.translate" },
      { titulo: "whatsNew.d20261205.equipment.title", texto: "whatsNew.d20261205.equipment" },
      { titulo: "whatsNew.d20261205.paste.title", texto: "whatsNew.d20261205.paste" },
    ],
  },
];

// Entradas ainda não vistas. Sem registro neste navegador, valem as publicadas depois da criação da conta:
// quem já usava o app vê as novidades; quem acabou de entrar não recebe aviso do que já nasceu pronto para ele.
export function novidadesNaoVistas(lista: Novidade[], vistoId: string | null, contaCriadaEm?: string | null): Novidade[] {
  if (vistoId === null) {
    if (!contaCriadaEm) return [];
    const criada = contaCriadaEm.slice(0, 16);
    return lista.filter((item) => item.id > criada);
  }
  const indice = lista.findIndex((item) => item.id === vistoId);
  return indice === -1 ? lista.slice(0, 1) : lista.slice(0, indice);
}

// Ex.: "v0.9.0 · fd36e7e". A versão vem do package.json (o teste garante que é a da última novidade).
export function getVersaoDoApp(versao: string = versaoDoPacote, commit = typeof __APP_COMMIT__ === "string" ? __APP_COMMIT__ : "dev") {
  return `v${versao} · ${commit}`;
}

export function lerNovidadeVista(): string | null {
  try {
    return window.localStorage.getItem(NOVIDADE_VISTA_KEY);
  } catch {
    return null;
  }
}

export function gravarNovidadeVista(id: string) {
  try {
    window.localStorage.setItem(NOVIDADE_VISTA_KEY, id);
  } catch {
    // Sem armazenamento local não há como lembrar; o aviso só não volta nesta visita.
  }
}
