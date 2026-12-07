import type { ReactNode } from "react";

import { useT } from "../../i18n";
import { Input } from "../ui/Input";

const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Busca por nome ou e-mail, sem diferenciar acentos nem maiúsculas. */
export function combinaComBusca(busca: string, nome: string, email: string) {
  return normalizar(`${nome} ${email}`).includes(normalizar(busca.trim()));
}

// Linha acima de uma lista de pessoas: busca à esquerda, filtros e formato à direita.
export function PessoasBarra({ children, onSearch, search }: { children: ReactNode; onSearch: (value: string) => void; search: string }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <Input
        type="search"
        aria-label={t("users.search")}
        placeholder={t("users.search")}
        className="lg:flex-1"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
      {children}
    </div>
  );
}
