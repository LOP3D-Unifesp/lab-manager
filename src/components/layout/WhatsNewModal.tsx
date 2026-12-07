import { useEffect, useState } from "react";

import { useT } from "../../i18n";
import { useAuth } from "../../lib/auth";
import { NOVIDADES, gravarNovidadeVista, lerNovidadeVista, novidadesNaoVistas } from "../../lib/novidades";
import { NovidadesLista } from "../novidades/NovidadesLista";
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
      {/* Só a lista rola, para o botão ficar sempre à vista no celular (dvh desconta as barras do navegador). */}
      <div className="max-h-[55dvh] overflow-y-auto overscroll-contain">
        <NovidadesLista novidades={pendentes} />
      </div>
      <div className="mt-4 flex border-t border-border pt-4 sm:justify-end">
        <Button className="w-full sm:w-auto" onClick={fechar}>{t("whatsNew.ok")}</Button>
      </div>
    </Modal>
  );
}
