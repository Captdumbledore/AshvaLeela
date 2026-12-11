export type StatusBadgeStatus =
  | "ON_SALE"
  | "SELLING_FAST"
  | "SOLD_OUT"
  | "DRAFT"
  | "CANCELLED"
  | "CONFIRMED"
  | "PENDING_HOLD"
  | "FAILED"
  | string;

interface StatusMeta {
  label: string;
  classes: string;
}

const STATUS_MAP: Record<string, StatusMeta> = {
  ON_SALE: {
    label: "On Sale",
    classes: "bg-success text-on-success",
  },
  SELLING_FAST: {
    label: "Selling Fast",
    classes: "bg-warning text-on-warning",
  },
  SOLD_OUT: {
    label: "Sold Out",
    classes: "bg-light-secondary-container text-light-on-secondary-container",
  },
  DRAFT: {
    label: "Draft",
    classes: "bg-light-secondary-container text-light-on-secondary-container",
  },
  CANCELLED: {
    label: "Cancelled",
    classes: "bg-light-error text-light-on-error",
  },
  CONFIRMED: {
    label: "Confirmed",
    classes: "bg-success text-on-success",
  },
  PENDING_HOLD: {
    label: "Pending",
    classes: "bg-warning text-on-warning",
  },
  FAILED: {
    label: "Failed",
    classes: "bg-light-error text-light-on-error",
  },
};

export interface StatusBadgeProps {
  status: StatusBadgeStatus;
  className?: string;
}

export function StatusBadge({ status, className = "" }: StatusBadgeProps) {
  const meta = STATUS_MAP[status] ?? {
    label: status,
    classes: "bg-light-secondary-container text-light-on-secondary-container",
  };

  return (
    <span
      data-component-id="status-badge"
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium tracking-wide ${meta.classes} ${className}`.trim()}
    >
      {meta.label}
    </span>
  );
}
