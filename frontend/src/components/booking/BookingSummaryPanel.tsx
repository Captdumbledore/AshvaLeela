import type { SeatOut, TicketTierOut } from "../../api/types";
import { formatINR } from "../../utils/format";

export interface SelectedGaEntry {
  tier: TicketTierOut;
  quantity: number;
}

export interface BookingSummaryPanelProps {
  mode: "assigned" | "ga" | "mixed";
  bookable: boolean;
  selectedSeats: SeatOut[];
  selectedTierEntries: SelectedGaEntry[];
  totalTickets: number;
  totalPaise: number;
  refreshing: boolean;
  submitting: boolean;
  bookingError: string | null;
  onConfirmBooking: () => void;
}

export function BookingSummaryPanel({
  mode,
  bookable,
  selectedSeats,
  selectedTierEntries,
  totalTickets,
  totalPaise,
  refreshing,
  submitting,
  bookingError,
  onConfirmBooking,
}: BookingSummaryPanelProps) {
  const unitNoun =
    mode === "assigned"
      ? totalTickets === 1
        ? "seat"
        : "seats"
      : totalTickets === 1
        ? "ticket"
        : "tickets";

  const ctaDisabled = totalTickets === 0 || submitting;

  return (
    <aside className="flex flex-col gap-5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-5 shadow-sm sm:p-6 lg:sticky lg:top-24 lg:col-span-4">
      <div className="flex items-center justify-between border-b border-light-outline-variant pb-4">
        <h2 className="font-headline text-headline-md text-light-on-surface">Booking Summary</h2>
        <span className="rounded-full bg-gold px-2.5 py-1 font-mono text-mono-md tabular-nums text-on-gold">
          {totalTickets} {unitNoun}
        </span>
      </div>

      {refreshing && (
        <p role="status" className="font-body text-body-sm text-light-on-surface-variant">
          Updating seat availability...
        </p>
      )}

      {bookingError && (
        <div
          role="alert"
          className="rounded-md border border-light-error bg-light-error-container px-4 py-3 font-body text-body-sm text-light-on-error-container"
        >
          {bookingError}
        </div>
      )}

      {totalTickets === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-light-outline-variant bg-light-surface-container-low p-5 text-center">
          <span
            className="material-symbols-outlined text-headline-md text-light-outline"
            aria-hidden="true"
          >
            {mode === "assigned" ? "event_seat" : "confirmation_number"}
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {bookable
              ? mode === "assigned"
                ? "No seats selected yet. Tap any available seat on the map to begin."
                : "Select at least one ticket tier to continue."
              : "Booking is unavailable for this event."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {selectedSeats.map((seat) => (
            <div
              key={seat.id}
              className="flex items-center justify-between gap-3 rounded-md border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5"
            >
              <div className="flex items-center gap-3">
                <span className="rounded-sm bg-gold px-2 py-0.5 font-mono text-mono-md font-semibold text-on-gold">
                  {seat.seat_code}
                </span>
                <div className="flex flex-col">
                  <span className="font-label text-label-md text-light-on-surface">
                    {seat.tier_name}
                  </span>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Reserved Seat
                  </span>
                </div>
              </div>
              <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                {formatINR(seat.price_paise)}
              </span>
            </div>
          ))}

          {selectedTierEntries.map(({ tier, quantity }) => (
            <div
              key={tier.id}
              className="flex items-center justify-between gap-3 rounded-md border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5"
            >
              <div className="flex flex-col">
                <span className="font-label text-label-md text-light-on-surface">{tier.name}</span>
                <span className="font-mono text-body-sm tabular-nums text-light-on-surface-variant">
                  {quantity} × {formatINR(tier.price_paise)}
                </span>
              </div>
              <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                {formatINR(tier.price_paise * quantity)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Desktop subtotal breakdown + Responsive bottom sticky CTA bar on mobile/tablet */}
      <div className="hidden flex-col gap-3 border-t border-light-outline-variant pt-4 lg:flex">
        <div className="flex items-center justify-between">
          <span className="font-body text-body-md text-light-on-surface-variant">Subtotal</span>
          <span className="font-mono text-body-lg tabular-nums text-light-on-surface">
            {formatINR(totalPaise)}
          </span>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-14 z-30 flex items-center justify-between gap-4 border-t border-light-outline-variant bg-light-surface-container-lowest px-4 py-3 shadow-lg md:bottom-0 lg:static lg:flex-col lg:items-stretch lg:gap-4 lg:border-t lg:bg-transparent lg:px-0 lg:py-0 lg:pt-3 lg:shadow-none">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between">
          <span className="font-label text-label-sm text-light-on-surface-variant lg:font-headline lg:text-title-lg lg:text-light-on-surface">
            Total Amount
          </span>
          <span
            data-testid="booking-total"
            className="font-mono text-headline-md tabular-nums text-light-primary"
          >
            {formatINR(totalPaise)}
          </span>
        </div>

        {bookable && (
          <button
            type="button"
            disabled={ctaDisabled}
            onClick={onConfirmBooking}
            data-component-id={ctaDisabled ? "button-primary-disabled" : "button-primary"}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary transition-colors duration-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-50 lg:w-full"
          >
            <span>{submitting ? "Confirming Booking..." : "Confirm Booking"}</span>
            {!submitting && (
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                arrow_forward
              </span>
            )}
          </button>
        )}
      </div>

      <p className="font-body text-body-sm text-light-on-surface-variant">
        Confirmed passes can be cancelled anytime before the event start time.
      </p>
    </aside>
  );
}
