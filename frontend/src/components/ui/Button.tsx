import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "icon" | "with-icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  icon?: string;
  children?: ReactNode;
}

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    `inline-flex items-center justify-center rounded-full bg-brand-ink text-on-brand-ink px-6 py-3 text-sm font-medium transition-all duration-200 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`,
  secondary:
    `inline-flex items-center justify-center rounded-full border border-light-secondary bg-transparent text-brand-ink px-6 py-3 text-sm font-medium transition-all duration-200 hover:bg-light-secondary-container disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`,
  icon: `inline-flex items-center justify-center rounded-full border border-light-secondary p-2.5 text-brand-ink transition-all duration-200 hover:bg-light-secondary-container disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`,
  "with-icon":
    `inline-flex items-center justify-center gap-2 rounded-full bg-brand-ink text-on-brand-ink px-6 py-3 text-sm font-medium transition-all duration-200 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_RING}`,
};

function getComponentId(variant: ButtonVariant, disabled?: boolean): string {
  if (variant === "primary") {
    return disabled ? "button-primary-disabled" : "button-primary";
  }
  if (variant === "secondary") {
    return "button-secondary";
  }
  if (variant === "icon") {
    return "button-icon";
  }
  return "button-with-icon";
}

export function Button({
  variant = "primary",
  icon,
  type = "button",
  disabled,
  className = "",
  children,
  ...rest
}: ButtonProps) {
  const componentId = getComponentId(variant, disabled);

  return (
    <button
      type={type}
      disabled={disabled}
      data-component-id={componentId}
      className={`${VARIANT_CLASSES[variant]} ${className}`.trim()}
      {...rest}
    >
      {icon && (
        <span className="material-symbols-outlined text-[18px] leading-none" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </button>
  );
}
