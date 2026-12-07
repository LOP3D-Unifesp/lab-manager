import type { LucideIcon } from "lucide-react";

export type StatusVariant =
  | "neutral"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "primary"
  | "accent";

type StatusBadgeProps = {
  label: string;
  variant?: StatusVariant;
  icon?: LucideIcon;
};

// O que está normal fica neutro, com um ponto de cor; o fundo colorido é para o que pede atenção. `primary` e `accent`
// distinguem marcações de uma pessoa, que não são situações, e vêm sempre com ícone.
const variantClasses: Record<StatusVariant, string> = {
  neutral: "border-border bg-background text-muted",
  success: "border-border bg-surface text-text",
  warning: "border-transparent bg-warning-soft text-warning-dark",
  danger: "border-transparent bg-danger-soft text-danger-dark",
  info: "border-border bg-surface text-text",
  primary: "border-transparent bg-primary-soft text-primary-dark",
  accent: "border-transparent bg-accent-soft text-accent-dark",
};

const dotClasses: Partial<Record<StatusVariant, string>> = {
  success: "bg-success",
  info: "bg-primary",
};

export function StatusBadge({
  icon: Icon,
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
      {Icon ? <Icon aria-hidden="true" className="mr-1.5 h-4 w-4 shrink-0" /> : null}
      {label}
    </span>
  );
}
