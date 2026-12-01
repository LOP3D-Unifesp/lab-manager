import { getProjectColor } from "../../lib/projects";

type ProjectNameProps = {
  /** Sem projeto vinculado (registros antigos), o ponto fica cinza. */
  projectId: string | null;
  name: string;
  className?: string;
};

// Nome do projeto com o ponto da cor dele: o cabeçalho dos cartões de tarefa e de reserva.
export function ProjectName({ className = "", name, projectId }: ProjectNameProps) {
  return (
    <p className={`flex min-w-0 items-center gap-2 text-sm font-semibold text-text ${className}`}>
      <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: getProjectColor(projectId) }} />
      <span className="truncate" title={name}>
        {name}
      </span>
    </p>
  );
}
