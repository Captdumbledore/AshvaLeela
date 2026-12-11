import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ChipVariant = "action" | "filter" | "input" | "with-icon";

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  variant?: ChipVariant;
  selected?: boolean;
  icon?: string;
  onDismiss?: () => void;
  children: ReactNode;
}

export function Chip({
  variant = "action",
  selected = false,
  icon,
  onDismiss,
  className = "",
  children,
  ...rest
}: ChipProps) {
  if (variant === "input") {
    const labelText = typeof children === "string" ? children : "filter";
    return (
      <span
        data-component-id="chip-input"
        className={`inline-flex items-center gap-1.5 rounded-full border border-light-secondary bg-light-secondary-container px-3.5 py-1.5 text-xs font-medium text-light-on-secondary-container ${className}`.trim()}
      >
        <span>{children}</span>
        <button
          type="button"
          aria-label={`Remove ${labelText}`}
          onClick={onDismiss}
          className="inline-flex items-center justify-center rounded-full p-0.5 hover:opacity-75 focus:outline-none focus:ring-2 focus:ring-brand-ink"
        >
          <span className="material-symbols-outlined text-[14px] leading-none" aria-hidden="true">
            close
          </span>
        </button>
      </span>
    );
  }

  const componentId = selected
    ? "chip-filter-selected"
    : variant === "with-icon" || icon
      ? "chip-with-icon"
      : "chip-action";

  const visualClasses = selected
    ? "bg-brand-ink text-on-brand-ink border-brand-ink"
    : "bg-transparent text-brand-ink border-light-secondary hover:bg-light-secondary-container";

  return (
    <button
      type="button"
      aria-pressed={selected ? "true" : undefined}
      data-component-id={componentId}
      className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink ${visualClasses} ${className}`.trim()}
      {...rest}
    >
      {icon && (
        <span className="material-symbols-outlined text-[16px] leading-none" aria-hidden="true">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </button>
  );
}
