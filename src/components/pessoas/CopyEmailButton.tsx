import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useT } from "../../i18n";

// Copia o e-mail para a área de transferência e mostra um "ok" por 2 segundos.
export function CopyEmailButton({ email }: { email: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      // Sem permissão da área de transferência: nada a mostrar; o e-mail continua selecionável para o Ctrl+C.
      return;
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  }

  const label = copied ? t("researchers.emailCopied") : t("researchers.copyEmail");
  return (
    <button
      aria-label={label}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-primary-soft hover:text-primary"
      onClick={copy}
      title={label}
      type="button"
    >
      {copied ? <Check className="h-4 w-4 text-success-dark" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
      <span aria-live="polite" className="sr-only">
        {copied ? label : ""}
      </span>
    </button>
  );
}
