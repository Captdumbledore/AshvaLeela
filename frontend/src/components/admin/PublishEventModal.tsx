import { useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { EventDetailOut, UpdateEventRequest } from "../../api/types";
import { formatEventDateTime } from "../../utils/events";
import { Modal } from "../ui/Modal";

export interface PublishEventModalProps {
  event: EventDetailOut | null;
  pendingPayload?: UpdateEventRequest;
  onClose: () => void;
  onPublished: (publishedEvent: EventDetailOut) => void;
}

function validateReadyForPublish(
  event: EventDetailOut,
  pendingPayload?: UpdateEventRequest
): string | null {
  const title = (pendingPayload?.title ?? event.title).trim();
  const venue = (pendingPayload?.venue_name ?? event.venue_name).trim();
  const city = (pendingPayload?.city ?? event.city).trim();
  const description = (pendingPayload?.description ?? event.description).trim();
  const eventCode = (pendingPayload?.event_code ?? event.event_code).trim();
  const effectiveDate = pendingPayload?.event_date ?? event.event_date;

  if (title.length < 5 || !venue || !city || !description || !eventCode) {
    return "Please complete all required event details before publishing.";
  }

  const parsedDate = new Date(effectiveDate).getTime();
  if (Number.isNaN(parsedDate) || parsedDate <= Date.now()) {
    return "Cannot publish a draft event whose event date is in the past.";
  }

  const hasValidTiers =
    Array.isArray(event.tiers) &&
    event.tiers.length > 0 &&
    event.total_capacity > 0 &&
    event.tiers.every((tier) => tier.total_capacity > 0 && tier.price_paise >= 0);

  if (!hasValidTiers) {
    return "Event must have at least one valid ticket tier with available capacity before publishing.";
  }

  return null;
}

export function PublishEventModal({
  event,
  pendingPayload,
  onClose,
  onPublished,
}: PublishEventModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setErrorMessage(null);
    setSubmitting(false);
  }, [event?.id]);

  async function handleConfirmPublish() {
    if (!event || submitting) {
      return;
    }

    const validationError = validateReadyForPublish(event, pendingPayload);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const updated = await api.admin.updateEvent(event.id, {
        ...pendingPayload,
        status: "ON_SALE",
      });
      onPublished(updated);
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "Unable to publish event right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={event !== null} onClose={onClose} title="Publish Event?">
      {event && (
        <div className="space-y-4">
          <p className="font-body text-body-md text-light-on-surface-variant">
            Publishing <strong className="text-light-on-surface">{event.title}</strong> (
            <span className="font-mono text-light-on-surface">{event.event_code}</span>) changes its
            status from Draft to <strong className="text-light-on-surface">On Sale</strong> and
            makes it visible and bookable for all customers.
          </p>

          <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-3 font-body text-body-sm text-light-on-surface-variant">
            <p>
              <strong className="text-light-on-surface">Schedule:</strong>{" "}
              {formatEventDateTime(pendingPayload?.event_date ?? event.event_date)}
            </p>
            <p>
              <strong className="text-light-on-surface">Inventory:</strong> {event.tiers.length}{" "}
              tier(s) · {event.total_capacity.toLocaleString("en-IN")} total seats
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-light-error bg-light-error-container px-4 py-3 font-body text-body-sm text-light-on-error-container"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirmPublish()}
              className="rounded-md bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
            >
              {submitting ? "Publishing..." : "Confirm Publish"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
