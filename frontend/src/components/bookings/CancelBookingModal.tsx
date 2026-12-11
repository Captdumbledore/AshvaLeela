import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../../api/client";
import type { BookingDetailOut } from "../../api/types";
import { Modal } from "../ui/Modal";
import { formatINR } from "../../utils/format";

export interface CancelBookingModalProps {
  booking: BookingDetailOut | null;
  onClose: () => void;
  onCancelled: (updatedBooking: BookingDetailOut) => void;
}

export function CancelBookingModal({
  booking,
  onClose,
  onCancelled,
}: CancelBookingModalProps) {
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setReason("");
    setErrorMessage(null);
    setSubmitting(false);
  }, [booking?.id]);

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!booking || submitting) {
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const updated = await api.bookings.cancel(booking.id, {
        reason: reason.trim() || null,
      });
      onCancelled(updated);
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "Unable to cancel booking right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={booking !== null} onClose={onClose} title="Cancel Booking?">
      {booking && (
        <form onSubmit={handleConfirm} className="space-y-4">
          <p className="font-body text-body-md text-light-on-surface-variant">
            Cancelling <span className="font-mono text-light-on-surface">{booking.booking_ref}</span>{" "}
            for <strong className="text-light-on-surface">{booking.event.title}</strong> will release
            your reserved seats back to event inventory.
          </p>

          <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-3.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Cancellation Amount Recorded
              </span>
              <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                {formatINR(booking.total_amount_paise)}
              </span>
            </div>
            <p className="mt-1 font-body text-body-sm text-light-on-surface-variant">
              Recorded in booking history as your cancellation snapshot.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-light-error bg-light-error-container px-4 py-2.5 font-body text-body-sm text-light-on-error-container"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="cancel-reason-input"
              className="font-label text-label-md text-light-on-surface"
            >
              Reason for cancellation (optional)
            </label>
            <input
              id="cancel-reason-input"
              type="text"
              maxLength={255}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Schedule conflict or travel change"
              className="w-full rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
            >
              Keep Booking
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-light-error px-4 py-2 font-label text-label-md text-light-on-error transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-error"
            >
              {submitting ? "Cancelling..." : "Confirm Cancellation"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
