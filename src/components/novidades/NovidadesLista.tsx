import { Sparkles } from "lucide-react";

import { getLocale, useT } from "../../i18n";
import type { Novidade } from "../../lib/novidades";

// Uma seção por versão, na ordem recebida (da mais nova para a mais antiga).
export function NovidadesLista({ novidades }: { novidades: Novidade[] }) {
  const t = useT();
  // O id é data e hora em UTC; a data aparece no fuso de quem lê.
  const data = (id: string) => new Intl.DateTimeFormat(getLocale(), { dateStyle: "long" }).format(new Date(`${id}Z`));

  return (
    <div className="grid gap-5 sm:gap-6">
      {novidades.map((novidade) => (
        <section key={novidade.id}>
          <h3 className="mb-3 border-b border-border pb-1 text-sm font-bold text-muted">
            {t("whatsNew.version", { version: novidade.versao })} · {data(novidade.id)}
          </h3>
          <ul className="grid gap-3 sm:gap-4">
            {novidade.itens.map((item) => (
              <li key={item.titulo} className="flex gap-3">
                <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-dark sm:inline-flex">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-base font-bold leading-snug text-text sm:text-lg">{t(item.titulo)}</p>
                  <p className="text-sm leading-6 text-muted sm:text-base sm:leading-7">{t(item.texto)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
