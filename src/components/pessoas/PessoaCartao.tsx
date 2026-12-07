import type { ReactNode } from "react";

import { Avatar } from "../ui/Avatar";
import { Card } from "../ui/Card";
import { CopyEmailButton } from "./CopyEmailButton";
import { PessoaNome, type PessoaAcao } from "./PessoaNome";

type Props = { acao?: PessoaAcao; avatarUrl?: string | null; children?: ReactNode; email: string; marks?: ReactNode; name: string; subtitle: string };

// As marcações ficam ao lado da foto, para o pé ter o mesmo desenho em todos os cartões.
// O cartão inteiro responde pela ação, esticada sobre o nome; o e-mail fica acima dela (z-10) para poder ser copiado.
export function PessoaCartao({ acao, avatarUrl, children, email, marks, name, subtitle }: Props) {
  return (
    <Card className={`group relative flex h-full min-w-0 flex-col gap-3 p-4 sm:p-5 ${acao ? "transition hover:border-primary hover:shadow-md" : ""}`}>
      <div className="flex min-w-0 items-center gap-4">
        <Avatar avatarUrl={avatarUrl} name={name} className="h-20 w-20 text-2xl" />
        <div className="min-w-0">
          <h3 className="break-words text-lg font-bold leading-snug text-text">
            <PessoaNome acao={acao} className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-offset-2">{name}</PessoaNome>
          </h3>
          <p className="mt-0.5 break-words text-sm text-muted">{subtitle}</p>
          {marks ? <div className="mt-1.5 empty:hidden">{marks}</div> : null}
        </div>
      </div>
      <div className="mt-auto grid gap-2 border-t border-border pt-3">
        {children}
        <div className="relative z-10 flex min-w-0 items-center gap-1">
          <span className="min-w-0 select-text truncate text-sm font-semibold text-muted" title={email}>{email}</span>
          <CopyEmailButton email={email} />
        </div>
      </div>
    </Card>
  );
}
