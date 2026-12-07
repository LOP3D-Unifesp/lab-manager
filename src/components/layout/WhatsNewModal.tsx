import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

import { useT } from "../../i18n";
import { useAuth } from "../../lib/auth";
import { NOVIDADES, gravarNovidadeVista, lerNovidadeVista, novidadesNaoVistas } from "../../lib/novidades";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

// Avisa uma única vez, depois de cada atualização, o que mudou (por navegador).
export function WhatsNewModal() {
  const t = useT();
  const { profile } = useAuth();
  const [pendentes] = useState(() => novidadesNaoVistas(NOVIDADES, lerNovidadeVista(), profile?.created_at));
  const [aberto, setAberto] = useState(pendentes.length > 0);

  // Sem nada a mostrar (conta nova), marca o que já existe como visto para só avisar das próximas.
  useEffect(() => {
    if (pendentes.length === 0 && NOVIDADES[0] && lerNovidadeVista() === null) gravarNovidadeVista(NOVIDADES[0].id);
  }, [pendentes.length]);

  if (!aberto) return null;

  function fechar() {
    gravarNovidadeVista(NOVIDADES[0].id);
    setAberto(false);
  }

  return (
    <Modal title={t("whatsNew.title")} description={t("whatsNew.subtitle")} onClose={fechar} trackInputs={false}>
      {/* Uma seção por versão ainda não vista, da mais nova para a mais antiga. */}
      <div className="grid gap-6">
        {pendentes.map((novidade) => (
          <section key={novidade.id}>
            <h3 className="mb-3 border-b border-border pb-1 text-sm font-bold text-muted">{t("whatsNew.version", { version: novidade.versao })}</h3>
            <ul className="grid gap-4">
              {novidade.itens.map((item) => (
                <li key={item.titulo} className="flex gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-dark">
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-lg font-bold leading-snug text-text">{t(item.titulo)}</p>
                    <p className="text-base leading-7 text-muted">{t(item.texto)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="mt-6 flex justify-end">
        <Button onClick={fechar}>{t("whatsNew.ok")}</Button>
      </div>
    </Modal>
  );
}
