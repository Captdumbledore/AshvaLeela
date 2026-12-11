import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EventDetailOut, EventSeatMapOut, SeatOut } from "../api/types";
import { Card } from "../components/ui/Card";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Typography } from "../components/ui/Typography";
import {
  CATEGORY_LABELS,
  formatDoorsOpen,
  formatEventDateTime,
  generateIdempotencyKey,
  getEventImageUrl,
} from "../utils/events";
import { formatINR, isEventBookable } from "../utils/format";

export function EventDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [event, setEvent] = useState<EventDetailOut | null>(null);
  const [seatMap, setSeatMap] = useState<EventSeatMapOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [gaQuantities, setGaQuantities] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);
  const requestSeqRef = useRef(0);

  const loadEventDetails = useCallback(
    async (options: { background?: boolean } = {}) => {
      const isBackground = Boolean(options.background);
      if (!id) {
        if (!isBackground) {
          setLoadError("Missing event ID.");
          setLoading(false);
        }
        return;
      }

      const reqId = ++requestSeqRef.current;
      if (isBackground) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setLoadError(null);
      }

      try {
        const [detailData, seatData] = await Promise.all([
          api.events.getById(id),
          api.events.getSeats(id),
        ]);
        if (requestSeqRef.current !== reqId) {
          return;
        }
        setEvent(detailData);
        setSeatMap(seatData);

        // Reconcile current selections if refreshed after a booking conflict
        const availableSeatSet = new Set(
          seatData.seats.filter((seat) => seat.status === "AVAILABLE").map((seat) => seat.id)
        );
        setSelectedSeatIds((prev) => prev.filter((seatId) => availableSeatSet.has(seatId)));

        const tierCaps = new Map(detailData.tiers.map((tier) => [tier.id, tier.available_seats]));
        setGaQuantities((prev) => {
          const next: Record<string, number> = {};
          for (const [tierId, qty] of Object.entries(prev)) {
            const cap = tierCaps.get(tierId) ?? 0;
            const clamped = Math.min(qty, cap);
            if (clamped > 0) {
              next[tierId] = clamped;
            }
          }
          return next;
        });
      } catch (error) {
        if (requestSeqRef.current !== reqId) {
          return;
        }
        if (!isBackground) {
          setLoadError(error instanceof ApiError ? error.message : "Unable to load event details.");
        }
      } finally {
        if (requestSeqRef.current === reqId) {
          if (isBackground) {
            setRefreshing(false);
          } else {
            setLoading(false);
          }
        }
      }
    },
    [id]
  );

  useEffect(() => {
    idempotencyRef.current = null;
    void loadEventDetails();
  }, [loadEventDetails]);

  const seatsByTier = useMemo(() => {
    const grouped = new Map<string, SeatOut[]>();
    if (!seatMap) {
      return grouped;
    }
    for (const seat of seatMap.seats) {
      const list = grouped.get(seat.tier_id) ?? [];
      list.push(seat);
      grouped.set(seat.tier_id, list);
    }
    return grouped;
  }, [seatMap]);

  const selectedSeats = useMemo(() => {
    if (!seatMap) {
      return [];
    }
    const chosen = new Set(selectedSeatIds);
    return seatMap.seats.filter((seat) => chosen.has(seat.id));
  }, [seatMap, selectedSeatIds]);

  const selectedTierEntries = useMemo(() => {
    if (!event) {
      return [];
    }
    return event.tiers
      .map((tier) => ({ tier, quantity: gaQuantities[tier.id] ?? 0 }))
      .filter((entry) => entry.quantity > 0);
  }, [event, gaQuantities]);

  const totalPaise = useMemo(() => {
    const seatsSum = selectedSeats.reduce((sum, seat) => sum + seat.price_paise, 0);
    const gaSum = selectedTierEntries.reduce(
      (sum, entry) => sum + entry.tier.price_paise * entry.quantity,
      0
    );
    return seatsSum + gaSum;
  }, [selectedSeats, selectedTierEntries]);

  const totalTickets =
    selectedSeats.length + selectedTierEntries.reduce((sum, entry) => sum + entry.quantity, 0);

  function toggleSeat(seat: SeatOut) {
    if (seat.status !== "AVAILABLE") {
      return;
    }
    setBookingError(null);
    setSelectedSeatIds((prev) =>
      prev.includes(seat.id) ? prev.filter((item) => item !== seat.id) : [...prev, seat.id]
    );
  }

  function updateGaQuantity(tierId: string, delta: number, maxAvailable: number) {
    setBookingError(null);
    setGaQuantities((prev) => {
      const current = prev[tierId] ?? 0;
      const nextValue = Math.max(0, Math.min(maxAvailable, current + delta));
      const updated = { ...prev };
      if (nextValue === 0) {
        delete updated[tierId];
      } else {
        updated[tierId] = nextValue;
      }
      return updated;
    });
  }

  async function handleConfirmBooking() {
    if (!event || totalTickets === 0 || submitting) {
      return;
    }

    const sortedSeatIds = [...selectedSeatIds].sort();
    const sortedTierItems = Object.entries(gaQuantities)
      .filter(([, quantity]) => quantity > 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([tier_id, quantity]) => ({ tier_id, quantity }));

    const signature = JSON.stringify({
      event_id: event.id,
      seat_ids: sortedSeatIds,
      tier_items: sortedTierItems,
    });

    let key: string;
    if (idempotencyRef.current && idempotencyRef.current.signature === signature) {
      key = idempotencyRef.current.key;
    } else {
      key = generateIdempotencyKey();
      idempotencyRef.current = { signature, key };
    }

    setSubmitting(true);
    setBookingError(null);
    try {
      const booking = await api.bookings.bookEvent(
        event.id,
        {
          seat_ids: sortedSeatIds,
          tier_items: sortedTierItems,
        },
        key
      );
      navigate(`/bookings/${booking.id}`, {
        replace: true,
        state: { justBooked: true, booking },
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === "IDEMPOTENCY_KEY_CONFLICT") {
          idempotencyRef.current = null;
        }
        setBookingError(error.message);
        if (error.status === 409) {
          await loadEventDetails({ background: true });
        }
      } else {
        setBookingError("Unable to complete booking right now. Please retry.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div role="status" className="mx-auto max-w-5xl py-16 text-center">
        <Typography variant="body" className="text-light-on-surface-variant">
          Loading event and seat availability...
        </Typography>
      </div>
    );
  }

  if (loadError || !event) {
    return (
      <Card variant="elevated" className="mx-auto max-w-lg space-y-4 border-light-outline-variant p-8 text-center">
        <Typography variant="display" as="h1" className="text-3xl">
          Event unavailable
        </Typography>
        <div role="alert" className="font-body text-body-md text-light-error">
          {loadError ?? "Event not found."}
        </div>
        <Link
          to="/"
          className="inline-flex items-center justify-center rounded-md bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary"
        >
          Back to All Events
        </Link>
      </Card>
    );
  }

  const bookable = isEventBookable(event.status, event.event_date);
  const doorsOpen = formatDoorsOpen(event.doors_open_time);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-sm font-label text-label-lg text-light-on-surface transition-colors hover:text-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to All Events</span>
        </Link>
        <span className="font-mono text-mono-md text-light-on-surface-variant">
          {event.event_code}
        </span>
      </div>

      <section className="overflow-hidden rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-sm">
        <div className="relative">
          <img
            src={getEventImageUrl(event.category, event.image_url)}
            alt={event.title}
            className={`h-72 w-full object-cover sm:h-80 ${
              event.status === "CANCELLED" ? "grayscale" : ""
            }`}
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-brand-ink/90 via-brand-ink/55 to-transparent p-6 text-on-brand-ink">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={event.status} />
              <span className="rounded-full bg-brand-ink/80 px-3 py-1 font-label text-label-sm uppercase tracking-wider text-on-brand-ink">
                {CATEGORY_LABELS[event.category]}
              </span>
            </div>
            <h1 className="font-display text-display-md-mobile text-on-brand-ink sm:text-display-md">
              {event.title}
            </h1>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-light-outline-variant bg-light-surface-container-low p-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
              Venue
            </span>
            <span className="font-body text-body-md text-light-on-surface">
              {event.venue_name}, {event.city}
            </span>
          </div>
          <div>
            <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
              Date & Time
            </span>
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
              {formatEventDateTime(event.event_date)}
            </span>
            {event.duration_minutes !== null && (
              <span className="mt-0.5 block font-mono text-xs tabular-nums text-light-on-surface-variant">
                Duration: {event.duration_minutes} mins
              </span>
            )}
          </div>
          <div>
            <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
              Entry & Doors
            </span>
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
              {doorsOpen ? `${doorsOpen}` : "Standard entry"}
              {event.gate_info ? ` · ${event.gate_info}` : ""}
            </span>
          </div>
          <div>
            <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
              Remaining Inventory
            </span>
            <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
              {event.total_available_seats} / {event.total_capacity} seats
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <Card variant="elevated" className="border-light-outline-variant p-6">
            <Typography variant="label" className="mb-2 block">
              About This Event
            </Typography>
            <Typography variant="body" className="text-light-on-surface">
              {event.description}
            </Typography>
          </Card>

          {event.status === "CANCELLED" && (
            <div
              role="status"
              className="rounded-lg border border-light-error bg-light-error-container p-5 font-body text-body-md text-light-on-error-container"
            >
              This event has been cancelled. Ticket booking is closed.
            </div>
          )}

          {event.status !== "CANCELLED" && !bookable && (
            <div
              role="status"
              className="rounded-lg border border-light-outline-variant bg-light-surface-container p-5 font-body text-body-md text-light-on-surface"
            >
              {event.status === "SOLD_OUT"
                ? "All tickets for this event are sold out."
                : event.status === "DRAFT"
                  ? "This event is currently in draft and not yet open for booking."
                  : "This event has already started or passed; booking is closed."}
            </div>
          )}

          <div className="space-y-4">
            <Typography variant="display" as="h2" className="text-3xl">
              Ticket Tiers & Seat Selection
            </Typography>

            {event.tiers.map((tier) => {
              const tierSeats = seatsByTier.get(tier.id) ?? [];
              const rows = Array.from(
                tierSeats.reduce((map, seat) => {
                  const existing = map.get(seat.row_label) ?? [];
                  existing.push(seat);
                  map.set(seat.row_label, existing);
                  return map;
                }, new Map<string, SeatOut[]>())
              );

              return (
                <Card
                  key={tier.id}
                  variant="elevated"
                  className="space-y-4 border-light-outline-variant p-6"
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-title text-title-lg text-light-on-surface">{tier.name}</h3>
                        <span className="rounded-full bg-light-surface-container px-2.5 py-0.5 font-label text-label-sm text-light-on-surface-variant">
                          {tier.is_assigned_seating ? "Assigned Seating" : "General Admission"}
                        </span>
                      </div>
                      {tier.description && (
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {tier.description}
                        </p>
                      )}
                    </div>

                    <div className="text-left sm:text-right">
                      <p className="font-mono text-title-md tabular-nums text-light-on-surface">
                        {formatINR(tier.price_paise)}
                      </p>
                      <p className="font-body text-body-sm tabular-nums text-light-on-surface-variant">
                        {tier.available_seats} left of {tier.total_capacity}
                      </p>
                    </div>
                  </div>

                  {tier.is_assigned_seating ? (
                    <div className="space-y-4 border-t border-light-outline-variant pt-4">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-light-on-surface-variant">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-light-outline-variant bg-light-surface-container-lowest"
                            aria-hidden="true"
                          />
                          Available
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-light-primary bg-light-primary"
                            aria-hidden="true"
                          />
                          Selected
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-3.5 w-3.5 rounded-sm border border-light-outline-variant/50 bg-light-surface-container"
                            aria-hidden="true"
                          />
                          Unavailable
                        </span>
                      </div>

                      {rows.length === 0 ? (
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          No individual seats are configured for this tier yet.
                        </p>
                      ) : (
                        rows.map(([rowLabel, rowSeats]) => (
                          <div key={rowLabel} className="flex flex-wrap items-center gap-2">
                            <span className="w-14 font-mono text-mono-md text-light-on-surface-variant">
                              Row {rowLabel}
                            </span>
                            <div className="flex flex-wrap gap-2">
                              {rowSeats.map((seat) => {
                                const isSelected = selectedSeatIds.includes(seat.id);
                                const isAvailable = bookable && seat.status === "AVAILABLE";
                                return (
                                  <button
                                    key={seat.id}
                                    type="button"
                                    disabled={!isAvailable}
                                    aria-pressed={isSelected}
                                    aria-label={`Seat ${seat.seat_code} (${tier.name}) — ${seat.status}`}
                                    onClick={() => toggleSeat(seat)}
                                    className={`min-w-[3rem] rounded-md border px-3 py-1.5 font-mono text-xs tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                                      isSelected
                                        ? "border-light-primary bg-light-primary text-light-on-primary"
                                        : isAvailable
                                          ? "border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary"
                                          : "cursor-not-allowed border-light-outline-variant/50 bg-light-surface-container text-light-on-surface-variant/60 line-through"
                                    }`}
                                  >
                                    {seat.seat_code}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between border-t border-light-outline-variant pt-4">
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Select ticket quantity
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          aria-label={`Decrease ${tier.name}`}
                          disabled={!bookable || (gaQuantities[tier.id] ?? 0) === 0}
                          onClick={() => updateGaQuantity(tier.id, -1, tier.available_seats)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-mono text-base text-light-on-surface hover:bg-light-surface-container disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                        >
                          -
                        </button>
                        <span
                          aria-live="polite"
                          className="min-w-[2rem] text-center font-mono text-mono-md tabular-nums text-light-on-surface"
                        >
                          {gaQuantities[tier.id] ?? 0}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${tier.name}`}
                          disabled={
                            !bookable || (gaQuantities[tier.id] ?? 0) >= tier.available_seats
                          }
                          onClick={() => updateGaQuantity(tier.id, 1, tier.available_seats)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-mono text-base text-light-on-surface hover:bg-light-surface-container disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>

        <aside className="lg:col-span-4">
          <Card
            variant="action"
            className="sticky top-24 space-y-5 border-light-outline-variant p-6"
          >
            <Typography variant="display" as="h2" className="text-2xl">
              Booking Summary
            </Typography>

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
              <p className="font-body text-body-md text-light-on-surface-variant">
                {bookable
                  ? "Select seats or general-admission quantities to review your pass summary."
                  : "Booking is unavailable for this event."}
              </p>
            ) : (
              <div className="space-y-3 border-t border-light-outline-variant pt-4">
                {selectedSeats.map((seat) => (
                  <div key={seat.id} className="flex items-center justify-between text-sm">
                    <span className="font-body text-light-on-surface">
                      {seat.tier_name} · Seat {seat.seat_code}
                    </span>
                    <span className="font-mono tabular-nums text-light-on-surface">
                      {formatINR(seat.price_paise)}
                    </span>
                  </div>
                ))}

                {selectedTierEntries.map(({ tier, quantity }) => (
                  <div key={tier.id} className="flex items-center justify-between text-sm">
                    <span className="font-body text-light-on-surface">
                      {tier.name} × {quantity}
                    </span>
                    <span className="font-mono tabular-nums text-light-on-surface">
                      {formatINR(tier.price_paise * quantity)}
                    </span>
                  </div>
                ))}

                <div className="flex items-center justify-between border-t border-light-outline-variant pt-3">
                  <span className="font-title text-title-md text-light-on-surface">Total (INR)</span>
                  <span
                    data-testid="booking-total"
                    className="font-mono text-title-lg tabular-nums text-light-on-surface"
                  >
                    {formatINR(totalPaise)}
                  </span>
                </div>
              </div>
            )}

            {bookable && (
              <button
                type="button"
                disabled={totalTickets === 0 || submitting}
                onClick={() => void handleConfirmBooking()}
                data-component-id={
                  totalTickets === 0 || submitting ? "button-primary-disabled" : "button-primary"
                }
                className="inline-flex w-full items-center justify-center rounded-md bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary transition-colors duration-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary disabled:cursor-not-allowed disabled:opacity-40"
              >
                {submitting ? "Confirming Booking..." : "Confirm Booking"}
              </button>
            )}

            <p className="font-body text-body-sm text-light-on-surface-variant">
              Confirmed passes can be cancelled anytime before the event start time.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
