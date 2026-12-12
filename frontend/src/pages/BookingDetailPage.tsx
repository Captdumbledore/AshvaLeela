import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { BookingDetailOut } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { CancelBookingModal } from "../components/bookings/CancelBookingModal";
import { QrPassCode } from "../components/bookings/QrPassCode";
import { Card } from "../components/ui/Card";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Typography } from "../components/ui/Typography";
import { formatDoorsOpen, formatEventDateTime } from "../utils/events";
import { canCancelBooking, formatINR } from "../utils/format";

interface BookingRouteState {
  justBooked?: boolean;
  booking?: BookingDetailOut;
}

export function BookingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const location = useLocation();
  const routeState = (location.state as BookingRouteState | null) ?? null;
  const ownedInitialBooking =
    routeState?.booking && (!user || routeState.booking.user_id === user.id)
      ? routeState.booking
      : null;

  const [booking, setBooking] = useState<BookingDetailOut | null>(ownedInitialBooking);
  const [loading, setLoading] = useState<boolean>(!ownedInitialBooking);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const requestSeqRef = useRef(0);

  const loadBooking = useCallback(async () => {
    if (!id) {
      setErrorMessage("Missing booking ID.");
      setLoading(false);
      return;
    }
    const reqId = ++requestSeqRef.current;
    if (!ownedInitialBooking) {
      setLoading(true);
    }
    setErrorMessage(null);
    try {
      const fresh = await api.bookings.getById(id);
      if (requestSeqRef.current !== reqId) {
        return;
      }
      if (user && fresh.user_id !== user.id) {
        setBooking(null);
        setErrorMessage("You do not have access to this booking.");
        return;
      }
      setBooking(fresh);
    } catch (error) {
      if (requestSeqRef.current !== reqId) {
        return;
      }
      setErrorMessage(
        error instanceof ApiError ? error.message : "Unable to load booking pass details."
      );
    } finally {
      if (requestSeqRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [id, ownedInitialBooking, user]);

  useEffect(() => {
    void loadBooking();
  }, [loadBooking]);

  if (loading && !booking) {
    return (
      <div role="status" className="mx-auto max-w-4xl py-16 text-center">
        <Typography variant="body" className="text-light-on-surface-variant">
          Loading booking pass...
        </Typography>
      </div>
    );
  }

  if (errorMessage && !booking) {
    return (
      <Card variant="elevated" className="mx-auto max-w-lg space-y-4 border-light-outline-variant p-8 text-center">
        <Typography variant="display" as="h1" className="text-3xl">
          Booking unavailable
        </Typography>
        <div role="alert" className="font-body text-body-md text-light-error">
          {errorMessage}
        </div>
        <Link
          to="/bookings"
          className="inline-flex items-center justify-center rounded-md bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary"
        >
          Back to My Bookings
        </Link>
      </Card>
    );
  }

  if (!booking) {
    return null;
  }

  const doorsOpen = formatDoorsOpen(booking.event.doors_open_time);
  const cancelEligible =
    booking.event.status !== "CANCELLED" &&
    canCancelBooking(booking.status, booking.event.event_date);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <Link
        to="/bookings"
        className="inline-flex items-center gap-2 self-start rounded-sm font-label text-label-lg text-light-on-surface hover:text-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
      >
        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
          arrow_back
        </span>
        <span>Back to My Bookings</span>
      </Link>

      {routeState?.justBooked && booking.status === "CONFIRMED" && (
        <div
          role="status"
          className="rounded-lg border border-success/40 bg-success/10 px-5 py-4 font-body text-body-md text-light-on-surface"
        >
          Booking confirmed! Your digital pass (<span className="font-mono">{booking.booking_ref}</span>)
          is ready below.
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-lg border border-light-error bg-light-error-container px-5 py-3.5 text-sm text-light-on-error-container sm:flex-row sm:items-center"
        >
          <span>Could not refresh latest pass details: {errorMessage}</span>
          <button
            type="button"
            onClick={() => void loadBooking()}
            className="rounded-md bg-light-primary px-3 py-1.5 font-label text-label-md text-light-on-primary"
          >
            Retry
          </button>
        </div>
      )}

      <article className="grid grid-cols-1 overflow-hidden rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-md md:grid-cols-12">
        <div className="flex flex-col justify-between gap-6 border-b border-dashed border-light-outline-variant p-8 md:col-span-7 md:border-b-0 md:border-r">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={booking.status} />
                {booking.event.status === "CANCELLED" && (
                  <span className="rounded-full bg-light-error-container px-2.5 py-0.5 font-label text-label-sm text-light-on-error-container">
                    Event Cancelled
                  </span>
                )}
              </div>
              <span className="font-mono text-mono-md tabular-nums text-light-on-surface-variant">
                REF #{booking.booking_ref}
              </span>
            </div>
            <h1 className="font-display text-display-md text-light-on-surface">
              {booking.event.title}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {booking.event.venue_name} · {booking.event.city}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-light-outline-variant pt-4">
            <div>
              <span className="block font-label text-label-md text-light-on-surface-variant">
                Date & Curtain
              </span>
              <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                {formatEventDateTime(booking.event.event_date)}
              </span>
            </div>
            <div>
              <span className="block font-label text-label-md text-light-on-surface-variant">
                Doors Open
              </span>
              <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                {doorsOpen ?? "Standard entry"}
                {booking.event.gate_info ? ` · ${booking.event.gate_info}` : ""}
              </span>
            </div>
          </div>

          <div className="space-y-2 border-t border-light-outline-variant pt-4">
            <Typography variant="label" className="block">
              Line Items & Price Snapshot
            </Typography>
            {booking.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between text-sm">
                <span className="font-body text-light-on-surface">
                  {item.tier_name}
                  {item.seat_code ? ` · Seat ${item.seat_code}` : ` × ${item.quantity}`}
                </span>
                <span className="font-mono tabular-nums text-light-on-surface">
                  {formatINR(item.unit_price_paise * item.quantity)}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between border-t border-light-outline-variant pt-3">
              <span className="font-title text-title-md text-light-on-surface">Total Amount</span>
              <span className="font-mono text-title-lg tabular-nums text-light-on-surface">
                {formatINR(booking.total_amount_paise)}
              </span>
            </div>
            {booking.status === "CANCELLED" && booking.refund_amount_paise !== null && (
              <div className="space-y-1 rounded-md bg-light-surface-container-low p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-label text-light-on-surface-variant">
                    Refund Recorded
                  </span>
                  <span className="font-mono text-light-on-surface">
                    {formatINR(booking.refund_amount_paise)}
                  </span>
                </div>
                {booking.cancelled_at && (
                  <p
                    data-testid="cancelled-at"
                    className="font-body text-body-sm text-light-on-surface-variant"
                  >
                    Cancelled at {formatEventDateTime(booking.cancelled_at)}
                  </p>
                )}
                {booking.cancel_reason && (
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Reason: {booking.cancel_reason}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-6 bg-light-surface-container-low p-8 text-center md:col-span-5">
          <div className="space-y-3">
            <span className="block font-label text-label-md uppercase tracking-wider text-light-on-surface-variant">
              Digital Entry Pass
            </span>
            <QrPassCode token={booking.qr_token} gateInfo={booking.event.gate_info} />
          </div>

          <div className="flex w-full flex-col gap-2">
            <Link
              to={`/events/${booking.event_id}`}
              className="inline-flex w-full items-center justify-center rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2.5 font-label text-label-md text-light-on-surface hover:bg-light-surface-container"
            >
              View Event Page
            </Link>
            {cancelEligible && (
              <button
                type="button"
                onClick={() => setCancelOpen(true)}
                className="w-full rounded-md border border-light-error px-4 py-2.5 font-label text-label-md text-light-error transition-colors hover:bg-light-error-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-error"
              >
                Cancel Booking
              </button>
            )}
          </div>
        </div>
      </article>

      <CancelBookingModal
        booking={cancelOpen ? booking : null}
        onClose={() => setCancelOpen(false)}
        onCancelled={(updated) => setBooking(updated)}
      />
    </div>
  );
}
