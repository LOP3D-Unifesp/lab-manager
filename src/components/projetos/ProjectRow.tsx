import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { useT } from "../../i18n";
import { getProjectKindLabel, getProjectStatusLabel, getProjectStatusVariant, type ProjectKind, type ProjectMember, type ProjectStatus } from "../../lib/projects";
import { Avatar } from "../ui/Avatar";
import { StatusBadge } from "../ui/StatusBadge";

type ProjectRowProps = {
  to: string;
  name: string;
  description: string | null;
  kind: ProjectKind | null;
  status: ProjectStatus;
  period: string | null;
  members: ProjectMember[];
  /** Etiquetas extras (fomento ou participação), mostradas depois da situação. */
  extra?: ReactNode;
};

// Visualização em lista: uma linha por projeto, com o nome inteiro.
export function ProjectRow({ description, extra, kind, members, name, period, status, to }: ProjectRowProps) {
  const t = useT();
  return (
    <Link to={to} className="block min-w-0 rounded-lg border border-border bg-surface p-3 outline-none transition hover:border-primary focus-visible:ring-2 focus-visible:ring-primary sm:p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-6">
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-lg font-bold leading-snug text-text">{name}</h3>
          {description ? <p className="mt-0.5 line-clamp-1 text-sm text-muted">{description}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 lg:w-72 lg:shrink-0">
          {kind ? <StatusBadge label={getProjectKindLabel(kind)} variant="neutral" /> : null}
          <StatusBadge label={getProjectStatusLabel(status)} variant={getProjectStatusVariant(status)} />
          {extra}
        </div>
        <p className="text-sm text-muted lg:w-40 lg:shrink-0">{period ?? ""}</p>
        <div className="flex items-center gap-2 lg:w-40 lg:shrink-0">
          <div className="flex -space-x-2">
            {members.slice(0, 4).map((member) => (
              <Avatar key={member.profile_id} avatarUrl={member.avatar_url} name={member.full_name} className="h-8 w-8 ring-2 ring-surface" />
            ))}
          </div>
          <span className="text-sm text-muted">{t("projects.peopleCount", { count: members.length })}</span>
        </div>
      </div>
    </Link>
  );
}
