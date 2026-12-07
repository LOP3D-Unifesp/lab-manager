import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** O que acontece ao escolher a pessoa: abrir uma página, executar algo, ou nada. */
export type PessoaAcao = { label: string; to: string } | { label: string; onClick: () => void } | undefined;

export function PessoaNome({ acao, children, className = "" }: { acao: PessoaAcao; children: ReactNode; className?: string }) {
  if (!acao) return <>{children}</>;
  if ("to" in acao) {
    return <Link aria-label={acao.label} className={className} to={acao.to}>{children}</Link>;
  }
  return <button type="button" aria-label={acao.label} className={`text-left ${className}`} onClick={acao.onClick}>{children}</button>;
}
