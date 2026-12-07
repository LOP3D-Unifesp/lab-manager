import { ClipboardList, Wrench } from "lucide-react";

import { useT } from "../../i18n";
import type { PublicProfile } from "../../lib/domain";
import { StatusBadge } from "../ui/StatusBadge";

export type Marcas = Pick<PublicProfile, "role" | "is_manager" | "is_maintainer">;

/** Quem tem alguma marcação para mostrar. A coordenação já faz a gestão, por isso não ganha o selo. */
const temSelos = ({ is_maintainer, is_manager, role }: Marcas) => is_maintainer || (is_manager && role === "researcher");

export function PessoaSelos({ pessoa }: { pessoa: Marcas }) {
  const t = useT();
  if (!temSelos(pessoa)) return null;
  return (
    <span className="flex flex-wrap gap-2">
      {pessoa.is_manager && pessoa.role === "researcher" ? <StatusBadge icon={ClipboardList} label={t("users.management")} variant="primary" /> : null}
      {pessoa.is_maintainer ? <StatusBadge icon={Wrench} label={t("users.maintenance")} variant="accent" /> : null}
    </span>
  );
}
