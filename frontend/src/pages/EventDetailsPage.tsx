import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EventDetailOut, EventSeatMapOut, SeatOut } from "../api/types";
import { BookingSummaryPanel } from "../components/booking/BookingSummaryPanel";
import { EventSeatMapSection } from "../components/booking/EventSeatMapSection";
import { GeneralAdmissionTierList } from "../components/booking/GeneralAdmissionTierList";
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
import { isEventBookable } from "../utils/format";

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
            const cap = Math.min(100, tierCaps.get(tierId) ?? 0);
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
    setSelectedSeatIds([]);
    setGaQuantities({});
    setBookingError(null);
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

  function updateGaQuantity(tierId: string, delta: number, maxAllowed: number) {
    setBookingError(null);
    setGaQuantities((prev) => {
      const current = prev[tierId] ?? 0;
      const nextValue = Math.max(0, Math.min(maxAllowed, current + delta));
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
  const hasAssignedTiers = event.tiers.some((tier) => tier.is_assigned_seating);
  const hasGaTiers = event.tiers.some((tier) => !tier.is_assigned_seating);
  const selectionMode: "assigned" | "ga" | "mixed" =
    hasAssignedTiers && hasGaTiers ? "mixed" : hasAssignedTiers ? "assigned" : "ga";
  const selectionModeLabel =
    selectionMode === "mixed"
      ? "Assigned & General Admission"
      : selectionMode === "assigned"
        ? "Assigned Seating"
        : "General Admission";

  return (
    <div className="flex flex-col gap-6 pb-24 md:gap-8 md:pb-20 lg:pb-0">
      {/* Stitch Breadcrumb & Event Summary Banner */}
      <section className="flex flex-col gap-4 md:gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant md:gap-2 md:text-label-md"
          >
            <Link
              to="/"
              className="transition-colors duration-state-change hover:text-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
            >
              Discover
            </Link>
            <span className="material-symbols-outlined text-body-sm text-light-outline md:text-body-md" aria-hidden="true">
              chevron_right
            </span>
            <Link
              to={`/categories?category=${event.category}`}
              className="transition-colors duration-state-change hover:text-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
            >
              {CATEGORY_LABELS[event.category]}
            </Link>
            <span className="material-symbols-outlined text-body-sm text-light-outline md:text-body-md" aria-hidden="true">
              chevron_right
            </span>
            <span className="text-light-on-surface">Select Tickets</span>
          </nav>

          <span className="font-mono text-mono-md text-light-on-surface-variant">
            {event.event_code}
          </span>
        </div>

        <div className="overflow-hidden rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-sm">
          <div className="flex flex-col justify-between gap-5 p-4 sm:p-5 md:flex-row md:items-center md:gap-6">
            <div className="flex items-start gap-3.5 sm:items-center sm:gap-5">
              <img
                src={getEventImageUrl(event.category, event.image_url)}
                alt={event.title}
                className={`h-20 w-20 shrink-0 rounded-md border border-light-outline-variant object-cover sm:w-28 ${
                  event.status === "CANCELLED" ? "grayscale" : ""
                }`}
              />
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={event.status} />
                  <span className="rounded-full bg-brand-ink px-2.5 py-0.5 font-label text-label-sm text-gold">
                    {CATEGORY_LABELS[event.category]}
                  </span>
                  <span className="font-mono text-mono-md tabular-nums text-light-primary">
                    {formatEventDateTime(event.event_date)}
                  </span>
                </div>
                <h1 className="text-balance font-display text-display-md-mobile text-light-on-surface md:text-display-md">
                  {event.title}
                </h1>
                <p className="flex items-center gap-1.5 font-body text-body-sm text-light-on-surface-variant md:text-body-md">
                  <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                    location_on
                  </span>
                  <span>
                    {event.venue_name}, {event.city}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3 self-start md:self-center">
              <span className="rounded-md border border-light-outline-variant bg-light-surface-container-low px-3 py-1.5 font-label text-label-md text-light-on-surface">
                {selectionModeLabel}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-light-outline-variant bg-light-surface-container-low px-5 py-4 sm:grid-cols-3">
            <div>
              <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                Duration
              </span>
              <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                {event.duration_minutes !== null ? `${event.duration_minutes} mins` : "Standard runtime"}
              </span>
            </div>
            <div>
              <span className="block font-label text-label-sm uppercase text-light-on-surface-variant">
                Entry & Doors
              </span>
              <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                {doorsOpen ? doorsOpen : "Standard entry"}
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
        </div>
      </section>

      {/* Main Two-Column Stitch Selection & Booking Summary Layout */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="flex flex-col gap-6 lg:col-span-8">
          <Card variant="elevated" className="border-light-outline-variant p-5 sm:p-6">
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

          {event.tiers.length === 0 ? (
            <Card variant="elevated" className="border-light-outline-variant p-8 text-center">
              <Typography variant="body" className="text-light-on-surface-variant">
                No ticket tiers have been configured for this event yet.
              </Typography>
            </Card>
          ) : (
            <>
              <EventSeatMapSection
                tiers={event.tiers}
                seatsByTier={seatsByTier}
                selectedSeatIds={selectedSeatIds}
                bookable={bookable}
                onToggleSeat={toggleSeat}
              />

              <GeneralAdmissionTierList
                tiers={event.tiers}
                quantities={gaQuantities}
                bookable={bookable}
                onUpdateQuantity={updateGaQuantity}
              />
            </>
          )}
        </div>

        <BookingSummaryPanel
          mode={selectionMode}
          bookable={bookable}
          selectedSeats={selectedSeats}
          selectedTierEntries={selectedTierEntries}
          totalTickets={totalTickets}
          totalPaise={totalPaise}
          refreshing={refreshing}
          submitting={submitting}
          bookingError={bookingError}
          onConfirmBooking={() => void handleConfirmBooking()}
        />
      </div>
    </div>
  );
}
