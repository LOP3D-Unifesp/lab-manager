import { ExternalLink, FileText, ImagePlus, Link2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { useT } from "../../i18n";
import { usePasteImages } from "../../lib/clipboardImages";
import { isAcceptedPhoto, resizePhoto } from "../../lib/imageResize";
import { validateContractFile } from "../../lib/domain";
import { addTaskImage, addTaskLink, addTaskPdf, deleteTaskAttachment, getTaskAttachmentUrl, getTaskAttachmentUrls, listTaskAttachments } from "../../lib/supabaseRepository";
import { linkHost, normalizeAttachmentLink, type TaskAttachment } from "../../lib/taskAttachments";
import { Button } from "../ui/Button";
import { PhotoGallery } from "../ui/PhotoGallery";
import { ContractViewer } from "../profile/ContractViewer";
import { inputClassName } from "../ui/formStyles";

type Props = {
  taskId: string;
  projectId: string;
  /** Quem pode apagar qualquer anexo (coordenação ou quem criou a tarefa); os demais apagam só os próprios. */
  canDeleteAny: boolean;
  profileId: string;
  onCountChange: (count: number) => void;
};

// Aba "Anexos" da tarefa: imagens (guardadas em bucket privado) e links (Drive, documentos...).
export function TaskAttachments({ canDeleteAny, onCountChange, profileId, projectId, taskId }: Props) {
  const t = useT();
  const gallery = useRef<HTMLInputElement>(null);
  const pdfInput = useRef<HTMLInputElement>(null);
  const [viewing, setViewing] = useState<TaskAttachment | null>(null);
  const [items, setItems] = useState<TaskAttachment[] | null>(null);
  const [link, setLink] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const list = await listTaskAttachments(taskId);
    setItems(list);
    onCountChange(list.length);
  }, [taskId, onCountChange]);

  useEffect(() => {
    load().catch(() => setError(t("attachments.errLoad")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  async function run(action: () => Promise<void>) {
    try {
      setBusy(true);
      setError("");
      await action();
      await load();
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : t("attachments.errSave"));
    } finally {
      setBusy(false);
    }
  }

  function addLink(event: FormEvent) {
    event.preventDefault();
    const url = normalizeAttachmentLink(link);
    if (!url) {
      setError(t("attachments.errLink"));
      return;
    }
    void run(async () => {
      await addTaskLink(taskId, projectId, url, linkTitle);
      setLink("");
      setLinkTitle("");
    });
  }

  function addImages(files: FileList | File[] | null) {
    const images = Array.from(files ?? []).filter(isAcceptedPhoto);
    if (images.length === 0) {
      setError(t("report.imagesOnly"));
      return;
    }
    void run(async () => {
      for (const image of images) await addTaskImage(taskId, projectId, await resizePhoto(image), null);
    });
  }

  usePasteImages(addImages);

  function addPdfs(files: FileList | null) {
    const list = Array.from(files ?? []);
    const problem = list.map((file) => validateContractFile(file)).find(Boolean);
    if (problem) {
      setError(t(problem === "type" ? "attachments.errPdfType" : "attachments.errPdfSize"));
      return;
    }
    void run(async () => {
      for (const file of list) await addTaskPdf(taskId, projectId, file);
    });
  }

  const pdfs = (items ?? []).filter((item) => item.kind === "pdf");
  const images = (items ?? []).filter((item) => item.kind === "image");
  const links = (items ?? []).filter((item) => item.kind === "link");
  const canDelete = (item: TaskAttachment) => canDeleteAny || item.created_by === profileId;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {error ? (
        <p role="alert" className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">
          {error}
        </p>
      ) : null}

      <section className="grid gap-2">
        <h3 className="text-base font-semibold text-text">{t("attachments.images")}</h3>
        {images.length > 0 ? (
          <PhotoGallery
            paths={images.flatMap((item) => (item.storage_path ? [item.storage_path] : []))}
            loadUrls={getTaskAttachmentUrls}
            zipName={`anexos-tarefa-${taskId.slice(0, 8)}`}
            altFor={(n) => t("attachments.imageN", { n })}
            busy={busy}
            canRemove={(path) => {
              const item = images.find((entry) => entry.storage_path === path);
              return Boolean(item && canDelete(item));
            }}
            onRemove={(path) => {
              const item = images.find((entry) => entry.storage_path === path);
              if (item) void run(() => deleteTaskAttachment(item));
            }}
          />
        ) : items ? (
          <p className="text-base text-muted">{t("attachments.noImages")}</p>
        ) : null}
        <div>
          <Button variant="secondary" className="min-h-11" disabled={busy} onClick={() => gallery.current?.click()}>
            <ImagePlus className="mr-2 h-4 w-4" aria-hidden="true" />
            {busy ? t("common.saving") : t("attachments.addImage")}
          </Button>
          <input
            ref={gallery}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(event) => {
              addImages(event.target.files);
              event.target.value = "";
            }}
          />
        </div>
      </section>

      <section className="grid gap-2">
        <h3 className="text-base font-semibold text-text">{t("attachments.pdfs")}</h3>
        {pdfs.length > 0 ? (
          <ul className="grid gap-2">
            {pdfs.map((item) => (
              <li key={item.id} className="flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2">
                <FileText className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setViewing(item)}>
                  <span className="block truncate text-base font-semibold text-primary underline">{item.title || t("attachments.pdfUntitled")}</span>
                  <span className="block truncate text-sm text-muted">{item.created_by_name ?? ""}</span>
                </button>
                {canDelete(item) ? (
                  <button
                    type="button"
                    aria-label={t("attachments.remove")}
                    title={t("attachments.remove")}
                    disabled={busy}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-background hover:text-danger"
                    onClick={() => void run(() => deleteTaskAttachment(item))}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : items ? (
          <p className="text-base text-muted">{t("attachments.noPdfs")}</p>
        ) : null}
        <div>
          <Button variant="secondary" className="min-h-11" disabled={busy} onClick={() => pdfInput.current?.click()}>
            <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
            {busy ? t("common.saving") : t("attachments.addPdf")}
          </Button>
          <input
            ref={pdfInput}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(event) => {
              addPdfs(event.target.files);
              event.target.value = "";
            }}
          />
        </div>
      </section>

      <section className="grid gap-2">
        <h3 className="text-base font-semibold text-text">{t("attachments.links")}</h3>
        {links.length > 0 ? (
          <ul className="grid gap-2">
            {links.map((item) => (
              <li key={item.id} className="flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2">
                <Link2 className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <a href={item.url ?? "#"} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate text-base font-semibold text-primary underline">
                    <span className="truncate">{item.title || linkHost(item.url ?? "")}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </a>
                  <p className="truncate text-sm text-muted">
                    {linkHost(item.url ?? "")}
                    {item.created_by_name ? ` · ${item.created_by_name}` : ""}
                  </p>
                </div>
                {canDelete(item) ? (
                  <button
                    type="button"
                    aria-label={t("attachments.remove")}
                    title={t("attachments.remove")}
                    disabled={busy}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-background hover:text-danger"
                    onClick={() => void run(() => deleteTaskAttachment(item))}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : items ? (
          <p className="text-base text-muted">{t("attachments.noLinks")}</p>
        ) : null}
        <form className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]" onSubmit={addLink}>
          <input className={inputClassName} value={link} placeholder={t("attachments.linkPlaceholder")} aria-label={t("attachments.linkLabel")} onChange={(event) => setLink(event.target.value)} />
          <input className={inputClassName} value={linkTitle} maxLength={120} placeholder={t("attachments.titlePlaceholder")} aria-label={t("attachments.titleLabel")} onChange={(event) => setLinkTitle(event.target.value)} />
          <Button type="submit" variant="secondary" className="min-h-11" disabled={busy || !link.trim()}>
            {t("attachments.addLink")}
          </Button>
        </form>
      </section>
      {viewing?.storage_path ? (
        <ContractViewer path={viewing.storage_path} title={viewing.title || t("attachments.pdfUntitled")} loadUrl={getTaskAttachmentUrl} onClose={() => setViewing(null)} />
      ) : null}
    </div>
  );
}
