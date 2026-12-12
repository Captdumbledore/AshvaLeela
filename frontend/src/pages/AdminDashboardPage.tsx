import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { AdminDashboardOut, EventDetailOut } from "../api/types";
import { DeleteEventModal } from "../components/admin/DeleteEventModal";
import { PublishEventModal } from "../components/admin/PublishEventModal";
import { Card } from "../components/ui/Card";
import { Searchbar } from "../components/ui/Searchbar";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Typography } from "../components/ui/Typography";
import { formatEventDateTime, getEventImageUrl } from "../utils/events";
import { formatINR } from "../utils/format";

export function AdminDashboardPage() {
  const [dashboard, setDashboard] = useState<AdminDashboardOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [selectedGaTierByEvent, setSelectedGaTierByEvent] = useState<Record<string, string>>({});
  const [addingSeatsEventId, setAddingSeatsEventId] = useState<string | null>(null);
  const [eventToDelete, setEventToDelete] = useState<EventDetailOut | null>(null);
  const [eventToPublish, setEventToPublish] = useState<EventDetailOut | null>(null);

  const requestSeqRef = useRef(0);
  const hasDashboardRef = useRef(false);

  const loadDashboard = useCallback(
    async (options: { background?: boolean } = {}) => {
      const reqId = ++requestSeqRef.current;
      const isBackground = Boolean(options.background);
      if (!isBackground) {
        setLoading(true);
        setLoadError(null);
      }

      try {
        const result = await api.admin.getDashboard(appliedQuery.trim() || undefined);
        if (requestSeqRef.current !== reqId) {
          return;
        }
        hasDashboardRef.current = true;
        setDashboard(result);
        setLoadError(null);
      } catch (error) {
        if (requestSeqRef.current !== reqId) {
          return;
        }
        const message =
          error instanceof ApiError ? error.message : "Unable to load admin dashboard.";
        if (isBackground && hasDashboardRef.current) {
          setActionError(message);
        } else {
          setLoadError(message);
        }
      } finally {
        if (requestSeqRef.current === reqId && !isBackground) {
          setLoading(false);
        }
      }
    },
    [appliedQuery]
  );

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleAddTenSeats(event: EventDetailOut) {
    const gaTiers = event.tiers.filter((tier) => !tier.is_assigned_seating);
    if (gaTiers.length === 0 || event.status === "CANCELLED" || addingSeatsEventId) {
      return;
    }

    const chosenTierId = selectedGaTierByEvent[event.id] ?? gaTiers[0].id;
    setAddingSeatsEventId(event.id);
    setActionError(null);
    setActionNotice(null);

    try {
      const updatedTier = await api.admin.addSeats(event.id, {
        tier_id: chosenTierId,
        amount: 10,
      });
      setActionNotice(
        `Added +10 seats to ${updatedTier.name} for ${event.title} (${updatedTier.available_seats}/${updatedTier.total_capacity} available).`
      );
      await loadDashboard({ background: true });
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : "Unable to add seats.");
    } finally {
      setAddingSeatsEventId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <Typography variant="display" as="h1" className="text-display-md-mobile md:text-display-md">
            Events & Seat Inventory
          </Typography>
          <Typography variant="body" className="text-light-on-surface-variant">
            Manage live listings, inspect assigned seat records, and add general-admission capacity.
          </Typography>
        </div>

        <Link
          to="/admin/events/new"
          data-component-id="button-with-icon"
          className="inline-flex items-center justify-center gap-2 self-start rounded-md bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary transition-colors duration-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            add
          </span>
          <span>Create Event</span>
        </Link>
      </div>

      {loading && !dashboard && (
        <div role="status" className="py-16 text-center">
          <Typography variant="body" className="text-light-on-surface-variant">
            Loading admin dashboard...
          </Typography>
        </div>
      )}

      {!loading && loadError && !dashboard && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-lg border border-light-error bg-light-error-container p-6 text-light-on-error-container sm:flex-row sm:items-center"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="rounded-md bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary"
          >
            Retry
          </button>
        </div>
      )}

      {dashboard && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card variant="elevated" className="flex flex-col gap-1 border-light-outline-variant p-5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Tickets Sold (30d)
              </span>
              <span className="font-display text-display-md tabular-nums text-light-on-surface">
                {dashboard.tickets_sold_30d.toLocaleString("en-IN")}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Confirmed active tickets
              </span>
            </Card>

            <Card variant="elevated" className="flex flex-col gap-1 border-light-outline-variant p-5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Gross Revenue
              </span>
              <span className="font-display text-display-md tabular-nums text-light-on-surface">
                {formatINR(dashboard.gross_revenue_paise)}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Confirmed bookings total (INR)
              </span>
            </Card>

            <Card variant="elevated" className="flex flex-col gap-1 border-light-outline-variant p-5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Active Events
              </span>
              <span className="font-display text-display-md tabular-nums text-light-on-surface">
                {dashboard.active_events_count}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Published live & sold-out listings
              </span>
            </Card>

            <Card variant="elevated" className="flex flex-col gap-1 border-light-outline-variant p-5">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Avg. Seat Occupancy
              </span>
              <span className="font-display text-display-md tabular-nums text-light-primary">
                {dashboard.avg_occupancy_pct}%
              </span>
              <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant">
                {dashboard.total_seats_remaining.toLocaleString("en-IN")} seats remaining total
              </span>
            </Card>
          </section>

          {actionError && (
            <div
              role="alert"
              className="rounded-md border border-light-error bg-light-error-container px-4 py-3 font-body text-body-sm text-light-on-error-container"
            >
              {actionError}
            </div>
          )}

          {actionNotice && (
            <div
              role="status"
              className="rounded-md border border-success/40 bg-success/10 px-4 py-3 font-body text-body-sm text-light-on-surface"
            >
              {actionNotice}
            </div>
          )}

          <section className="overflow-hidden rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-sm">
            <div className="flex flex-col justify-between gap-4 border-b border-light-outline-variant p-5 sm:flex-row sm:items-center">
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Scheduled Events & Seat Availability
              </h2>
              <div className="w-full sm:w-80">
                <Searchbar
                  value={searchInput}
                  onChange={(nextVal) => {
                    setSearchInput(nextVal);
                    if (nextVal.trim() === "" && appliedQuery !== "") {
                      setAppliedQuery("");
                    }
                  }}
                  onSubmit={(trimmed) => setAppliedQuery(trimmed)}
                  ariaLabel="Filter events"
                  placeholder="Filter by event, code, or venue..."
                />
              </div>
            </div>

            {dashboard.events.length === 0 ? (
              <div className="space-y-3 p-10 text-center">
                <Typography variant="display" as="h3" className="text-2xl">
                  No events match your filter
                </Typography>
                <Typography variant="body" className="text-light-on-surface-variant">
                  Create a new event or clear your search filter.
                </Typography>
                {(appliedQuery.trim() !== "" || searchInput.trim() !== "") && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput("");
                        setAppliedQuery("");
                      }}
                      className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
                    >
                      Clear Search
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="hidden md:table-header-group">
                    <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
                      <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                        Event & Venue
                      </th>
                      <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                        Date
                      </th>
                      <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                        Status
                      </th>
                      <th className="px-5 py-3.5 font-label text-label-md text-light-on-surface-variant">
                        Seats Remaining
                      </th>
                      <th className="px-5 py-3.5 text-right font-label text-label-md text-light-on-surface-variant">
                        Actions
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-light-outline-variant">
                    {dashboard.events.map((event) => {
                      const gaTiers = event.tiers.filter((tier) => !tier.is_assigned_seating);
                      const hasGa = gaTiers.length > 0;
                      const canAddGaSeats = hasGa && event.status !== "CANCELLED";
                      const selectedGaId = selectedGaTierByEvent[event.id] ?? gaTiers[0]?.id ?? "";

                      return (
                        <tr
                          key={event.id}
                          className="flex flex-col gap-3 p-4 transition-colors duration-state-change hover:bg-light-surface-container-low md:table-row md:p-0"
                        >
                          <td className="md:px-5 md:py-4">
                            <div className="flex items-start gap-3">
                              <img
                                src={getEventImageUrl(event.category, event.image_url)}
                                alt={`${event.title} poster`}
                                className="h-12 w-16 shrink-0 rounded-md border border-light-outline-variant object-cover"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="font-title text-title-md text-light-on-surface">
                                    {event.title}
                                  </p>
                                  <span className="font-mono text-xs text-light-on-surface-variant">
                                    {event.event_code}
                                  </span>
                                </div>
                                <p className="font-body text-body-sm text-light-on-surface-variant">
                                  {event.venue_name}, {event.city}
                                </p>
                              </div>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2 md:hidden">
                              <StatusBadge status={event.status} />
                              <span className="font-mono text-xs tabular-nums text-light-on-surface">
                                {event.total_available_seats} / {event.total_capacity} left
                              </span>
                              <span className="font-mono text-xs text-light-on-surface-variant">
                                · {formatEventDateTime(event.event_date)}
                              </span>
                            </div>
                          </td>

                          <td className="hidden font-mono text-mono-md tabular-nums text-light-on-surface md:table-cell md:px-5 md:py-4">
                            {formatEventDateTime(event.event_date)}
                          </td>

                          <td className="hidden md:table-cell md:px-5 md:py-4">
                            <StatusBadge status={event.status} />
                          </td>

                          <td className="hidden font-mono text-mono-md tabular-nums text-light-on-surface md:table-cell md:px-5 md:py-4">
                            {event.total_available_seats} / {event.total_capacity}
                          </td>

                          <td className="md:px-5 md:py-4 md:text-right">
                            <div className="flex flex-wrap items-center gap-2 md:justify-end">
                              {gaTiers.length > 1 && (
                                <select
                                  aria-label={`Select GA tier for ${event.title}`}
                                  value={selectedGaId}
                                  onChange={(e) =>
                                    setSelectedGaTierByEvent((prev) => ({
                                      ...prev,
                                      [event.id]: e.target.value,
                                    }))
                                  }
                                  className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1.5 font-label text-xs text-light-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
                                >
                                  {gaTiers.map((tier) => (
                                    <option key={tier.id} value={tier.id}>
                                      {tier.name} ({tier.available_seats}/{tier.total_capacity})
                                    </option>
                                  ))}
                                </select>
                              )}

                              <button
                                type="button"
                                aria-label={`+10 Seats for ${event.title}`}
                                title={
                                  !hasGa
                                    ? "Assigned-seating tiers cannot use +10 Seats without seat records"
                                    : event.status === "CANCELLED"
                                      ? "Cannot add seats to a cancelled event"
                                      : "Add 10 general-admission seats"
                                }
                                disabled={!canAddGaSeats || addingSeatsEventId === event.id}
                                onClick={() => void handleAddTenSeats(event)}
                                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-label text-label-md text-light-on-surface transition-colors hover:bg-light-surface-container disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
                              >
                                {addingSeatsEventId === event.id ? "Adding..." : "+10 Seats"}
                              </button>

                              {event.status === "DRAFT" && (
                                <button
                                  type="button"
                                  aria-label={`Publish ${event.title}`}
                                  onClick={() => {
                                    setActionError(null);
                                    setActionNotice(null);
                                    setEventToPublish(event);
                                  }}
                                  className="rounded-md bg-light-primary px-3 py-1.5 font-label text-label-md text-light-on-primary transition-colors hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                                >
                                  Publish
                                </button>
                              )}

                              <Link
                                to={`/admin/events/${event.id}/edit`}
                                aria-label={`Edit ${event.title}`}
                                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-label text-label-md text-light-on-surface transition-colors hover:bg-light-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
                              >
                                Edit
                              </Link>

                              <button
                                type="button"
                                aria-label={`Delete ${event.title}`}
                                onClick={() => {
                                  setActionError(null);
                                  setEventToDelete(event);
                                }}
                                className="rounded-md border border-light-error px-3 py-1.5 font-label text-label-md text-light-error transition-colors hover:bg-light-error-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-error"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <PublishEventModal
        event={eventToPublish}
        onClose={() => setEventToPublish(null)}
        onPublished={(publishedEvent) => {
          setDashboard((prev) =>
            prev
              ? {
                  ...prev,
                  events: prev.events.map((item) =>
                    item.id === publishedEvent.id ? publishedEvent : item
                  ),
                }
              : prev
          );
          setActionNotice(
            `Published "${publishedEvent.title}" (${publishedEvent.event_code}) — status is now ${publishedEvent.status} and live in customer discovery.`
          );
          void loadDashboard({ background: true });
        }}
      />

      <DeleteEventModal
        event={eventToDelete}
        onClose={() => setEventToDelete(null)}
        onDeleted={() => {
          setActionNotice("Event deleted.");
          void loadDashboard({ background: true });
        }}
      />
    </div>
  );
}
