import type { ReactNode } from "react";

import { Avatar } from "../ui/Avatar";
import { PessoaNome, type PessoaAcao } from "./PessoaNome";

type Props<T> = {
  /** Título da primeira coluna, a da foto e do nome. */
  heading: string;
  columns: Array<{ heading: string; cell: (row: T) => ReactNode }>;
  person: (row: T) => { id: string; name: string; avatarUrl?: string | null; acao?: PessoaAcao };
  rows: T[];
};

export function PessoasTabela<T>({ columns, heading, person, rows }: Props<T>) {
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse">
          <thead className="bg-background text-left">
            <tr className="border-b border-border">
              {[heading, ...columns.map((column) => column.heading)].map((title) => (
                <th key={title} className="px-5 py-3 text-sm font-semibold text-muted">{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const { acao, avatarUrl, id, name } = person(row);
              return (
                <tr key={id} className="border-b border-border last:border-b-0 hover:bg-background/70">
                  <td className="whitespace-nowrap px-5 py-3 text-base font-semibold text-text">
                    <div className="flex items-center gap-3">
                      <Avatar avatarUrl={avatarUrl} name={name} className="h-12 w-12" />
                      <PessoaNome acao={acao} className="font-semibold text-primary hover:text-primary-dark">{name}</PessoaNome>
                    </div>
                  </td>
                  {columns.map((column) => (
                    <td key={column.heading} className="whitespace-nowrap px-5 py-3 text-base text-muted">{column.cell(row)}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
