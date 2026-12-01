import { useT } from "../../i18n";
import {
  formatCurrencyBRL,
  getProjectStatusLabel,
  summarizeProjects,
  type Project,
  type ProjectFundingFilter,
  type ProjectStatus,
} from "../../lib/projects";

type ProjectStatsProps = {
  label: string;
  projects: Project[];
  /** Tocar num número filtra a lista por aquele recorte. */
  onSelect: (filter: { status?: ProjectStatus; funding?: ProjectFundingFilter }) => void;
};

const tileClassName = "grid min-w-28 shrink-0 content-start gap-0.5 rounded-lg border border-border bg-surface px-4 py-2 text-left";
const buttonClassName = `${tileClassName} transition hover:border-primary`;

function Value({ label, value, detail }: { label: string; value: number; detail?: string }) {
  return (
    <>
      <span className="font-display text-2xl font-bold leading-tight text-text">{value}</span>
      <span className="text-sm text-muted">{label}</span>
      {detail ? <span className="text-sm font-semibold text-text">{detail}</span> : null}
    </>
  );
}

// Resumo dos projetos que a pessoa enxerga: quantos são, em que situação estão, fomento e gente envolvida.
export function ProjectStats({ label, onSelect, projects }: ProjectStatsProps) {
  const t = useT();
  const summary = summarizeProjects(projects);

  return (
    <section aria-label={label} className="mb-5 flex items-stretch gap-3 overflow-x-auto pb-1 sm:flex-wrap">
      <button type="button" className={buttonClassName} onClick={() => onSelect({})}>
        <Value label={t("projects.statsTotal", { count: summary.total })} value={summary.total} />
      </button>
      {summary.byStatus.map(({ status, count }) => (
        <button key={status} type="button" className={buttonClassName} onClick={() => onSelect({ status })}>
          <Value label={getProjectStatusLabel(status)} value={count} />
        </button>
      ))}
      {summary.funded > 0 ? (
        <button type="button" className={buttonClassName} onClick={() => onSelect({ funding: "funded" })}>
          <Value
            label={t("projects.statsFunded")}
            value={summary.funded}
            detail={summary.fundingTotal > 0 ? formatCurrencyBRL(summary.fundingTotal) : undefined}
          />
        </button>
      ) : null}
      <div className={tileClassName}>
        <Value label={t("projects.statsPeople", { count: summary.people })} value={summary.people} />
      </div>
    </section>
  );
}
