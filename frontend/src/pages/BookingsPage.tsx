import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { BookingDetailOut, BookingFilterOption } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { CancelBookingModal } from "../components/bookings/CancelBookingModal";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Typography } from "../components/ui/Typography";
import { formatEventDateTime } from "../utils/events";
import { canCancelBooking, formatINR } from "../utils/format";

const FILTER_TABS: Array<{ value: BookingFilterOption; label: string }> = [
  { value: "all", label: "All" },
  { value: "upcoming", label: "Upcoming" },
  { value: "cancelled", label: "Cancelled" },
];

function summarizeBookingItems(booking: BookingDetailOut): string {
  const seatCodes = booking.items.filter((item) => item.seat_code).map((item) => item.seat_code);
  const gaSummary = booking.items
    .filter((item) => !item.seat_code)
    .map((item) => `${item.tier_name} × ${item.quantity}`);

  const parts: string[] = [];
  if (seatCodes.length > 0) {
    parts.push(`Seats: ${seatCodes.join(", ")}`);
  }
  if (gaSummary.length > 0) {
    parts.push(gaSummary.join(", "));
  }
  return parts.join(" · ");
}

export function BookingsPage() {
  const { user } = useAuth();
  const [filterMode, setFilterMode] = useState<BookingFilterOption>("all");
  const [bookings, setBookings] = useState<BookingDetailOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [bookingToCancel, setBookingToCancel] = useState<BookingDetailOut | null>(null);
  const requestSeqRef = useRef(0);

  const loadBookings = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setErrorMessage(null);
    setBookings([]);
    try {
      const response = await api.bookings.getMyBookings(filterMode);
      if (requestSeqRef.current !== reqId) {
        return;
      }
      setBookings(
        user ? response.items.filter((item) => item.user_id === user.id) : response.items
      );
    } catch (error) {
      if (requestSeqRef.current !== reqId) {
        return;
      }
      setErrorMessage(
        error instanceof ApiError ? error.message : "Unable to load your bookings."
      );
    } finally {
      if (requestSeqRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [filterMode, user]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  function handleBookingCancelled(updated: BookingDetailOut) {
    setBookings((prev) =>
      filterMode === "upcoming"
        ? prev.filter((item) => item.id !== updated.id)
        : prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <Typography variant="display" as="h1" className="text-display-md-mobile md:text-display-md">
            My Bookings & Passes
          </Typography>
          <Typography variant="body" className="text-light-on-surface-variant">
            View QR passes or cancel eligible confirmed bookings anytime before the event starts.
          </Typography>
        </div>

        <div className="flex items-center gap-2" role="group" aria-label="Booking status">
          {FILTER_TABS.map((tab) => (
            <Chip
              key={tab.value}
              variant="filter"
              selected={filterMode === tab.value}
              onClick={() => setFilterMode(tab.value)}
            >
              {tab.label}
            </Chip>
          ))}
        </div>
      </div>

      {loading && (
        <div role="status" className="py-12 text-center">
          <Typography variant="body" className="text-light-on-surface-variant">
            Loading your bookings...
          </Typography>
        </div>
      )}

      {!loading && errorMessage && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-lg border border-light-error bg-light-error-container p-5 text-light-on-error-container sm:flex-row sm:items-center"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => void loadBookings()}
            className="rounded-md bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !errorMessage && bookings.length === 0 && (
        <Card variant="elevated" className="space-y-4 border-light-outline-variant p-10 text-center">
          <Typography variant="display" as="h2" className="text-3xl">
            No bookings found
          </Typography>
          <Typography variant="body" className="text-light-on-surface-variant">
            {filterMode === "all"
              ? "Explore upcoming concerts, theatre, and live sports on AshvaLeela."
              : `No bookings match the '${filterMode}' filter.`}
          </Typography>
          <div>
            <Link
              to="/"
              className="inline-flex items-center justify-center rounded-md bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary hover:bg-light-primary-container"
            >
              Browse Events
            </Link>
          </div>
        </Card>
      )}

      {!loading && !errorMessage && bookings.length > 0 && (
        <div className="flex flex-col gap-4">
          {bookings.map((booking) => {
            const cancelEligible =
              booking.event.status !== "CANCELLED" &&
              canCancelBooking(booking.status, booking.event.event_date);

            return (
              <Card
                key={booking.id}
                variant="elevated"
                className="flex flex-col items-start justify-between gap-5 border-light-outline-variant p-5 md:flex-row md:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={booking.status} />
                    {booking.event.status === "CANCELLED" && (
                      <span className="rounded-full bg-light-error-container px-2.5 py-0.5 font-label text-label-sm text-light-on-error-container">
                        Event Cancelled
                      </span>
                    )}
                    <span className="font-mono text-mono-md tabular-nums text-light-on-surface-variant">
                      {booking.booking_ref}
                    </span>
                    <span className="font-mono text-xs text-light-on-surface-variant">
                      · {booking.event.event_code}
                    </span>
                  </div>
                  <h2 className="font-display text-2xl text-light-on-surface">
                    {booking.event.title}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {booking.event.venue_name} · {booking.event.city} ·{" "}
                    {formatEventDateTime(booking.event.event_date)}
                  </p>
                  <p className="font-mono text-xs text-light-on-surface">
                    {summarizeBookingItems(booking)}
                  </p>
                </div>

                <div className="flex w-full flex-col items-start gap-3 border-t border-light-outline-variant pt-4 md:w-auto md:items-end md:border-t-0 md:pt-0">
                  <div className="text-left md:text-right">
                    <p className="font-mono text-title-md tabular-nums text-light-on-surface">
                      {formatINR(booking.total_amount_paise)}
                    </p>
                    {booking.status === "CANCELLED" && booking.refund_amount_paise !== null && (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Refund recorded: {formatINR(booking.refund_amount_paise)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/bookings/${booking.id}`}
                      className="inline-flex items-center justify-center rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-md text-light-on-surface transition-colors hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
                    >
                      View Pass
                    </Link>
                    {cancelEligible && (
                      <button
                        type="button"
                        onClick={() => setBookingToCancel(booking)}
                        className="rounded-md border border-light-error px-4 py-2 font-label text-label-md text-light-error transition-colors hover:bg-light-error-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-error"
                      >
                        Cancel Booking
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <CancelBookingModal
        booking={bookingToCancel}
        onClose={() => setBookingToCancel(null)}
        onCancelled={handleBookingCancelled}
      />
    </div>
  );
}
