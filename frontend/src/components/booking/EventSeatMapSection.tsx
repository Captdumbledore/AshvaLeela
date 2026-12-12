import type { SeatOut, TicketTierOut } from "../../api/types";
import { formatINR } from "../../utils/format";

export interface EventSeatMapSectionProps {
  tiers: TicketTierOut[];
  seatsByTier: Map<string, SeatOut[]>;
  selectedSeatIds: string[];
  bookable: boolean;
  onToggleSeat: (seat: SeatOut) => void;
}

const TIER_DOT_CLASSES = [
  "bg-gold",
  "bg-light-primary",
  "bg-light-secondary",
  "bg-brand-ink",
];

function formatRowRange(rowLabels: string[]): string {
  if (rowLabels.length === 0) {
    return "No rows";
  }
  if (rowLabels.length === 1) {
    return `Row ${rowLabels[0]}`;
  }
  return `Rows ${rowLabels[0]} – ${rowLabels[rowLabels.length - 1]}`;
}

function getSeatButtonClasses(
  visualState: "available" | "selected" | "booked" | "unavailable"
): string {
  const base =
    "h-10 w-10 md:h-9 md:w-9 rounded-sm font-mono text-label-sm flex items-center justify-center transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary";
  if (visualState === "selected") {
    return `${base} cursor-pointer border border-brand-ink bg-gold font-semibold text-on-gold shadow-sm`;
  }
  if (visualState === "booked") {
    return `${base} cursor-not-allowed border border-light-outline-variant bg-light-surface-dim text-light-on-surface-variant opacity-50`;
  }
  if (visualState === "unavailable") {
    return `${base} cursor-not-allowed border border-dashed border-light-outline-variant bg-light-surface-container text-light-outline opacity-60`;
  }
  return `${base} cursor-pointer border border-light-outline bg-light-surface-container-lowest text-light-on-surface hover:border-brand-ink hover:bg-light-surface-container`;
}

export function EventSeatMapSection({
  tiers,
  seatsByTier,
  selectedSeatIds,
  bookable,
  onToggleSeat,
}: EventSeatMapSectionProps) {
  const assignedTiers = tiers.filter((tier) => tier.is_assigned_seating);
  if (assignedTiers.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Assigned Seat Selection"
      className="flex flex-col gap-6 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-4 shadow-sm sm:p-6 md:gap-8 md:p-8"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-light-outline-variant pb-5 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1">
          <h2 className="font-headline text-headline-md text-light-on-surface">Choose Your Seats</h2>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Select available seats across the seating sections below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4" aria-label="Seat status legend">
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-4 w-4 rounded-sm border border-light-outline bg-light-surface-container-lowest sm:h-5 sm:w-5"
              aria-hidden="true"
            />
            <span className="font-label text-label-md text-light-on-surface">Available</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-4 w-4 rounded-sm border border-brand-ink bg-gold sm:h-5 sm:w-5"
              aria-hidden="true"
            />
            <span className="font-label text-label-md text-light-on-surface">Selected</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-4 w-4 rounded-sm border border-light-outline-variant bg-light-surface-dim opacity-50 sm:h-5 sm:w-5"
              aria-hidden="true"
            />
            <span className="font-label text-label-md text-light-on-surface-variant">Booked</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className="inline-block h-4 w-4 rounded-sm border border-dashed border-light-outline-variant bg-light-surface-container opacity-60 sm:h-5 sm:w-5"
              aria-hidden="true"
            />
            <span className="font-label text-label-md text-light-on-surface-variant">
              Unavailable
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2">
        <div className="w-full max-w-xl rounded-t-xl border-b-4 border-gold bg-brand-ink px-6 py-2.5 text-center text-on-brand-ink shadow-sm md:py-3">
          <span className="font-mono text-mono-md uppercase tracking-widest text-gold">
            Stage · Front of House
          </span>
        </div>
        <span className="font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant">
          Sightline Toward Stage
        </span>
      </div>

      <div className="flex flex-col gap-6">
        {assignedTiers.map((tier, tierIdx) => {
          const tierSeats = [...(seatsByTier.get(tier.id) ?? [])].sort((a, b) => {
            const rowCmp = a.row_label.localeCompare(b.row_label, undefined, { numeric: true });
            if (rowCmp !== 0) {
              return rowCmp;
            }
            return a.seat_number - b.seat_number;
          });

          const groupedRows = Array.from(
            tierSeats.reduce((map, seat) => {
              const list = map.get(seat.row_label) ?? [];
              list.push(seat);
              map.set(seat.row_label, list);
              return map;
            }, new Map<string, SeatOut[]>())
          );

          const rowLabels = groupedRows.map(([label]) => label);
          const dotClass = TIER_DOT_CLASSES[tierIdx % TIER_DOT_CLASSES.length];

          return (
            <section
              key={tier.id}
              aria-label={`${tier.name} seating section`}
              className="flex flex-col gap-4 rounded-md border border-light-outline-variant bg-light-surface-container-low p-4 md:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} aria-hidden="true" />
                    <h3 className="font-headline text-title-lg text-light-on-surface">{tier.name}</h3>
                    {rowLabels.length > 0 && (
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        {formatRowRange(rowLabels)}
                      </span>
                    )}
                  </div>
                  {tier.description && (
                    <p className="pl-5 font-body text-body-sm text-light-on-surface-variant">
                      {tier.description}
                    </p>
                  )}
                </div>

                <div className="text-left sm:text-right">
                  <span className="block font-mono text-title-md tabular-nums text-light-on-surface">
                    {formatINR(tier.price_paise)}
                  </span>
                  <span className="block font-body text-body-sm tabular-nums text-light-on-surface-variant">
                    {tier.available_seats} left of {tier.total_capacity}
                  </span>
                </div>
              </div>

              {groupedRows.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  No individual seats are configured for this tier yet.
                </p>
              ) : (
                <div className="flex flex-col gap-2.5 overflow-x-auto pb-1">
                  {groupedRows.map(([rowLabel, rowSeats]) => {
                    const midpoint = rowSeats.length >= 4 ? Math.floor(rowSeats.length / 2) : -1;

                    return (
                      <div
                        key={rowLabel}
                        className="flex min-w-max items-center justify-start gap-2.5 sm:justify-center md:gap-3"
                      >
                        <span
                          aria-label={`Row ${rowLabel}`}
                          className="w-6 shrink-0 text-center font-mono text-mono-md text-light-on-surface-variant"
                        >
                          {rowLabel}
                        </span>

                        <div className="flex items-center gap-1.5 md:gap-2">
                          {rowSeats.map((seat, idx) => {
                            const isSelected = selectedSeatIds.includes(seat.id);
                            const isSelectable = bookable && seat.status === "AVAILABLE";
                            const visualState: "available" | "selected" | "booked" | "unavailable" =
                              isSelected
                                ? "selected"
                                : seat.status === "BOOKED"
                                  ? "booked"
                                  : isSelectable
                                    ? "available"
                                    : "unavailable";

                            return (
                              <span key={seat.id} className="contents">
                                {idx === midpoint && (
                                  <span className="w-3 shrink-0 md:w-5" aria-hidden="true" />
                                )}
                                <button
                                  type="button"
                                  disabled={!isSelectable}
                                  aria-pressed={isSelectable ? isSelected : undefined}
                                  aria-label={`Seat ${seat.seat_code} (${tier.name}) — ${seat.status}`}
                                  onClick={() => onToggleSeat(seat)}
                                  className={getSeatButtonClasses(visualState)}
                                >
                                  {seat.seat_code}
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
