import type { ElementType, ReactNode } from "react";

export type TypographyVariant = "display" | "body" | "label" | "mono";

export interface TypographyProps {
  variant?: TypographyVariant;
  as?: ElementType;
  className?: string;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<TypographyVariant, string> = {
  display: "font-display font-normal tracking-tight text-brand-ink",
  body: "font-body text-base leading-relaxed text-brand-ink",
  label: "font-label text-xs font-medium uppercase tracking-widest text-light-on-secondary-container",
  mono: "font-mono text-sm tracking-tight text-brand-ink",
};

const DEFAULT_ELEMENT: Record<TypographyVariant, ElementType> = {
  display: "h2",
  body: "p",
  label: "span",
  mono: "span",
};

export function Typography({
  variant = "body",
  as,
  className = "",
  children,
}: TypographyProps) {
  const Component = as ?? DEFAULT_ELEMENT[variant];
  return (
    <Component className={`${VARIANT_CLASSES[variant]} ${className}`.trim()}>
      {children}
    </Component>
  );
}
