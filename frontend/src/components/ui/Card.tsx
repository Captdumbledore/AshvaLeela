import type { HTMLAttributes, ReactNode } from "react";

export type CardVariant = "elevated" | "action" | "interactive";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  children: ReactNode;
}

const CARD_CLASSES: Record<CardVariant, string> = {
  elevated: "rounded-2xl border border-light-secondary/40 bg-white shadow-sm",
  action: "rounded-2xl border border-light-secondary bg-white shadow-md",
  interactive:
    "rounded-2xl border border-light-secondary/40 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md",
};

export function Card({
  variant = "elevated",
  className = "",
  children,
  ...rest
}: CardProps) {
  return (
    <div
      data-component-id={`card-${variant}`}
      className={`${CARD_CLASSES[variant]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}
