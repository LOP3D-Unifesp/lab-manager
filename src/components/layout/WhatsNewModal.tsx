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
      <ul className="grid gap-3">
        {pendentes.flatMap((novidade) => novidade.itens).map((chave) => (
          <li key={chave} className="flex gap-3 text-base text-text">
            <Sparkles className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{t(chave)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex justify-end">
        <Button onClick={fechar}>{t("whatsNew.ok")}</Button>
      </div>
    </Modal>
  );
}
