export type StatusVariant =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info";

type StatusBadgeProps = {
  label: string;
  variant?: StatusVariant;
};

// O que está normal fica neutro, com um ponto de cor; o fundo colorido é só para o que pede atenção.
const variantClasses: Record<StatusVariant, string> = {
  neutral: "border-border bg-background text-muted",
  success: "border-border bg-surface text-text",
  warning: "border-transparent bg-warning-soft text-warning-dark",
  danger: "border-transparent bg-danger-soft text-danger-dark",
  info: "border-border bg-surface text-text",
};

const dotClasses: Partial<Record<StatusVariant, string>> = {
  success: "bg-success",
  info: "bg-primary",
};

export function StatusBadge({
  label,
  variant = "neutral",
}: StatusBadgeProps) {
  return (
    <span
      className={[
        "inline-flex min-h-8 shrink-0 items-center whitespace-nowrap rounded-full border px-3 py-1 text-base font-semibold leading-none",
        variantClasses[variant],
      ].join(" ")}
    >
      {dotClasses[variant] ? <span aria-hidden="true" className={`mr-2 h-2 w-2 shrink-0 rounded-full ${dotClasses[variant]}`} /> : null}
      {label}
    </span>
  );
}
