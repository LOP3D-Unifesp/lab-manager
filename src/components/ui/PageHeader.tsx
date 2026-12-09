import { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  description: string;
  action?: ReactNode;
};

export function PageHeader({ action, description, title }: PageHeaderProps) {
  return (
    // Os botões ficam ao lado do texto enquanto couberem; quando faltar espaço descem para a linha de baixo, sem espremer a descrição.
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
      <div className="min-w-0 flex-1 basis-[30rem]">
        <h2 className="text-[30px] font-bold leading-tight text-text md:text-[32px]">
          {title}
        </h2>
        <span aria-hidden="true" className="mt-2 block h-1 w-10 rounded-full bg-accent" />
        <p className="mt-2 max-w-3xl text-lg leading-7 text-muted">
          {description}
        </p>
      </div>
      {action ? <div className="w-full md:w-auto">{action}</div> : null}
    </div>
  );
}
