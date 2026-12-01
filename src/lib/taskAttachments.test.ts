import { describe, expect, it } from "vitest";

import { buildTaskLink, linkHost, normalizeAttachmentLink } from "./taskAttachments";

describe("links de anexo", () => {
  it("completa com https e aceita http", () => {
    expect(normalizeAttachmentLink("drive.google.com/file/d/1")).toBe("https://drive.google.com/file/d/1");
    expect(normalizeAttachmentLink(" http://exemplo.com/a ")).toBe("http://exemplo.com/a");
  });

  it("recusa o que não é um endereço web", () => {
    expect(normalizeAttachmentLink("")).toBeNull();
    expect(normalizeAttachmentLink("javascript:alert(1)")).toBeNull();
    expect(normalizeAttachmentLink("ftp://exemplo.com")).toBeNull();
    expect(normalizeAttachmentLink("duas palavras.com")).toBeNull();
    expect(normalizeAttachmentLink("semponto")).toBeNull();
  });

  it("mostra só o domínio", () => {
    expect(linkHost("https://www.exemplo.com/a/b")).toBe("exemplo.com");
  });

  it("monta o endereço da tarefa com o caminho base do site", () => {
    expect(buildTaskLink("https://lab.org", "/lab-manager/", "p1", "t1")).toBe("https://lab.org/lab-manager/projetos/p1?tarefa=t1&aba=details");
    expect(buildTaskLink("https://lab.org", "/", "p1", "t1")).toBe("https://lab.org/projetos/p1?tarefa=t1&aba=details");
  });
});
