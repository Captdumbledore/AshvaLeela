import type { TicketTierOut } from "../../api/types";
import { formatINR } from "../../utils/format";

export interface GeneralAdmissionTierListProps {
  tiers: TicketTierOut[];
  quantities: Record<string, number>;
  bookable: boolean;
  onUpdateQuantity: (tierId: string, delta: number, maxAllowed: number) => void;
}

const BACKEND_MAX_TIER_QUANTITY = 100;

export function GeneralAdmissionTierList({
  tiers,
  quantities,
  bookable,
  onUpdateQuantity,
}: GeneralAdmissionTierListProps) {
  const gaTiers = tiers.filter((tier) => !tier.is_assigned_seating);
  if (gaTiers.length === 0) {
    return null;
  }

  return (
    <section aria-label="General Admission Tier Selection" className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="font-headline text-headline-md text-light-on-surface">
          Select Ticket Tiers
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Choose pass quantities for your group based on live tier availability.
        </p>
      </div>

      <div className="flex flex-col gap-4">
        {gaTiers.map((tier) => {
          const qty = quantities[tier.id] ?? 0;
          const isSelected = qty > 0;
          const maxAllowed = Math.min(BACKEND_MAX_TIER_QUANTITY, tier.available_seats);
          const decDisabled = !bookable || qty <= 0;
          const incDisabled = !bookable || qty >= maxAllowed;

          return (
            <article
              key={tier.id}
              className={`flex flex-col justify-between gap-4 rounded-lg bg-light-surface-container-lowest p-4 shadow-sm transition-colors duration-state-change sm:flex-row sm:items-center sm:gap-6 sm:p-6 ${
                isSelected
                  ? "border-2 border-gold"
                  : "border border-light-outline-variant"
              }`}
            >
              <div className="flex max-w-prose flex-col gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="font-headline text-title-lg text-light-on-surface">{tier.name}</h3>
                  <span className="rounded-full border border-light-outline-variant bg-light-surface-container-low px-2.5 py-0.5 font-mono text-label-sm tabular-nums text-light-on-surface-variant">
                    {tier.available_seats} remaining
                  </span>
                </div>
                {tier.description && (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {tier.description}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center justify-between gap-6 border-t border-light-outline-variant pt-3 sm:justify-end sm:border-t-0 sm:pt-0">
                <div className="flex flex-col sm:items-end">
                  <span className="font-mono text-headline-md tabular-nums text-light-on-surface">
                    {formatINR(tier.price_paise)}
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    per ticket
                  </span>
                </div>

                <div className="inline-flex items-center gap-2 rounded-md border border-light-outline-variant bg-light-surface-container-low p-1">
                  <button
                    type="button"
                    aria-label={`Decrease ${tier.name} quantity`}
                    disabled={decDisabled}
                    onClick={() => onUpdateQuantity(tier.id, -1, maxAllowed)}
                    className={`flex h-9 w-9 items-center justify-center rounded-sm transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                      decDisabled
                        ? "cursor-not-allowed bg-light-surface-container text-light-outline opacity-50"
                        : "cursor-pointer border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:bg-light-surface-container"
                    }`}
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      remove
                    </span>
                  </button>

                  <span
                    aria-live="polite"
                    className="w-8 text-center font-mono text-title-md tabular-nums text-light-on-surface"
                  >
                    {qty}
                  </span>

                  <button
                    type="button"
                    aria-label={`Increase ${tier.name} quantity`}
                    disabled={incDisabled}
                    onClick={() => onUpdateQuantity(tier.id, 1, maxAllowed)}
                    className={`flex h-9 w-9 items-center justify-center rounded-sm transition-opacity duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                      incDisabled
                        ? "cursor-not-allowed bg-light-surface-container text-light-outline opacity-50"
                        : "cursor-pointer bg-gold text-on-gold hover:opacity-90"
                    }`}
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      add
                    </span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
