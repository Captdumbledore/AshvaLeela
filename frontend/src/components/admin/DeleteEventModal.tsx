import { useEffect, useState } from "react";
import { api, ApiError } from "../../api/client";
import type { EventDetailOut } from "../../api/types";
import { Modal } from "../ui/Modal";

export interface DeleteEventModalProps {
  event: EventDetailOut | null;
  onClose: () => void;
  onDeleted: (eventId: string) => void;
}

export function DeleteEventModal({ event, onClose, onDeleted }: DeleteEventModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setErrorMessage(null);
    setSubmitting(false);
  }, [event?.id]);

  async function handleConfirmDelete() {
    if (!event || submitting) {
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      await api.admin.deleteEvent(event.id);
      onDeleted(event.id);
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError ? error.message : "Unable to delete event right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open={event !== null} onClose={onClose} title="Delete Event?">
      {event && (
        <div className="space-y-4">
          <p className="font-body text-body-md text-light-on-surface-variant">
            Deleting <strong className="text-light-on-surface">{event.title}</strong> (
            <span className="font-mono text-light-on-surface">{event.event_code}</span>) permanently
            removes unbooked event, tier, and seat records. Events with historical bookings cannot
            be deleted.
          </p>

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
              onClick={() => void handleConfirmDelete()}
              className="rounded-md bg-light-error px-4 py-2 font-label text-label-md text-light-on-error transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-error"
            >
              {submitting ? "Deleting..." : "Confirm Delete"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
