import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EventCategory, EventSortOption, EventSummaryOut } from "../api/types";
import { useAuth } from "../auth/AuthContext";
import { Card } from "../components/ui/Card";
import { Chip } from "../components/ui/Chip";
import { Searchbar } from "../components/ui/Searchbar";
import { StatusBadge } from "../components/ui/StatusBadge";
import { Typography } from "../components/ui/Typography";
import {
  CATEGORY_LABELS,
  CATEGORY_LIST,
  formatEventDateTime,
  getEventImageUrl,
  SORT_OPTIONS,
} from "../utils/events";
import { formatINR, isEventBookable } from "../utils/format";

export interface DiscoveryPageProps {
  selectedCity: string;
}

export function DiscoveryPage({ selectedCity }: DiscoveryPageProps) {
  const { user } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<EventCategory | null>(null);
  const [sortBy, setSortBy] = useState<EventSortOption>("trending");

  const [events, setEvents] = useState<EventSummaryOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const loadEvents = useCallback(async () => {
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setErrorMessage(null);

    const cityParam = selectedCity !== "all" ? selectedCity : undefined;
    const trimmedQuery = appliedQuery.trim();

    try {
      const response = trimmedQuery
        ? await api.events.search({
            q: trimmedQuery,
            city: cityParam,
            category: selectedCategory ?? undefined,
            sort: sortBy,
          })
        : await api.events.list({
            city: cityParam,
            category: selectedCategory ?? undefined,
            sort: sortBy,
          });

      if (requestSeqRef.current !== reqId) {
        return;
      }
      setEvents(response.items);
    } catch (error) {
      if (requestSeqRef.current !== reqId) {
        return;
      }
      setErrorMessage(
        error instanceof ApiError ? error.message : "Unable to load events right now."
      );
    } finally {
      if (requestSeqRef.current === reqId) {
        setLoading(false);
      }
    }
  }, [appliedQuery, selectedCategory, selectedCity, sortBy]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  function handleSearchSubmit(trimmedQuery: string) {
    setAppliedQuery(trimmedQuery);
  }

  function handleClearFilters() {
    setSearchInput("");
    setAppliedQuery("");
    setSelectedCategory(null);
    setSortBy("trending");
  }

  return (
    <div className="space-y-8">
      <section className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-6 sm:p-8">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-7">
            <div className="inline-flex items-center gap-2 self-start rounded-full bg-light-surface-variant px-3.5 py-1.5 text-light-on-surface-variant">
              <span className="material-symbols-outlined text-body-md text-light-primary" aria-hidden="true">
                verified
              </span>
              <span className="font-label text-label-md">
                {user ? `Welcome, ${user.full_name} · ` : ""}Verified Box Office & Instant Seat
                Selection
              </span>
            </div>

            <Typography variant="display" as="h1" className="text-display-lg-mobile sm:text-display-lg">
              Front-row seats to the moments worth gathering for.
            </Typography>

            <Typography variant="body" className="max-w-prose text-light-on-surface-variant">
              Browse live concerts, theater premieres, design conferences, and championship matches
              with real-time seat maps and transparent INR pricing.
            </Typography>

            <div className="max-w-xl">
              <Searchbar
                value={searchInput}
                onChange={(nextValue) => {
                  setSearchInput(nextValue);
                  if (nextValue.trim() === "" && appliedQuery !== "") {
                    setAppliedQuery("");
                  }
                }}
                onSubmit={handleSearchSubmit}
                placeholder="Search artist, venue, or event title..."
              />
            </div>
          </div>

          <div className="hidden overflow-hidden rounded-lg border border-light-outline-variant lg:col-span-5 lg:block">
            <img
              src="/images/event-symphony.jpg"
              alt="AshvaLeela featured live performance"
              className="h-64 w-full object-cover"
            />
          </div>
        </div>
      </section>

      <section id="categories" className="space-y-4">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Categories">
            <Chip
              variant="filter"
              selected={selectedCategory === null}
              onClick={() => setSelectedCategory(null)}
            >
              All Events
            </Chip>
            {CATEGORY_LIST.map((category) => (
              <Chip
                key={category.value}
                variant="with-icon"
                icon={category.icon}
                selected={selectedCategory === category.value}
                onClick={() =>
                  setSelectedCategory((prev) => (prev === category.value ? null : category.value))
                }
              >
                {category.label}
              </Chip>
            ))}
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto">
            <label
              htmlFor="discovery-sort"
              className="font-label text-label-md text-light-on-surface-variant"
            >
              Sort by
            </label>
            <select
              id="discovery-sort"
              aria-label="Sort events"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as EventSortOption)}
              className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-label text-label-md text-light-on-surface focus:border-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && (
          <div role="status" className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <Card key={item} className="h-80 animate-pulse bg-light-surface-container-low p-5">
                <span className="sr-only">Loading events...</span>
              </Card>
            ))}
          </div>
        )}

        {!loading && errorMessage && (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-4 rounded-lg border border-light-error bg-light-error-container p-6 text-light-on-error-container sm:flex-row sm:items-center"
          >
            <div>
              <p className="font-title text-title-md">Unable to load events</p>
              <p className="font-body text-body-md">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadEvents()}
              className="rounded-md bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary transition-colors hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !errorMessage && events.length === 0 && (
          <Card variant="elevated" className="space-y-4 border-light-outline-variant p-10 text-center">
            <Typography variant="display" as="h2" className="text-3xl">
              No matching events found
            </Typography>
            <Typography variant="body" className="text-light-on-surface-variant">
              Try adjusting your search keyword, category, or city filter.
            </Typography>
            <div>
              <button
                type="button"
                onClick={handleClearFilters}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
              >
                Clear Filters
              </button>
            </div>
          </Card>
        )}

        {!loading && !errorMessage && events.length > 0 && (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((event) => {
              const bookable = isEventBookable(event.status, event.event_date);
              const isCancelled = event.status === "CANCELLED";

              return (
                <Card
                  key={event.id}
                  variant="interactive"
                  className="flex flex-col overflow-hidden border-light-outline-variant bg-light-surface-container-lowest"
                >
                  <div className="relative">
                    <img
                      src={getEventImageUrl(event.category, event.image_url)}
                      alt={event.title}
                      className={`h-48 w-full object-cover ${isCancelled ? "grayscale" : ""}`}
                    />
                    <div className="absolute left-3 top-3 flex items-center gap-2">
                      <StatusBadge status={event.status} />
                    </div>
                    <span className="absolute right-3 top-3 rounded-full bg-brand-ink/85 px-2.5 py-1 font-mono text-xs text-on-brand-ink">
                      {event.event_code}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col gap-2 p-5">
                    <span className="font-label text-label-sm uppercase tracking-wider text-light-primary">
                      {CATEGORY_LABELS[event.category]}
                    </span>
                    <h2 className="font-display text-2xl leading-tight text-light-on-surface">
                      {event.title}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {event.venue_name} · {event.city}
                    </p>
                    <p className="font-mono text-mono-md tabular-nums text-light-on-surface-variant">
                      {formatEventDateTime(event.event_date)}
                    </p>
                  </div>

                  <footer className="flex items-center justify-between gap-3 border-t border-light-outline-variant bg-light-surface-container-low px-5 py-4">
                    <div className="flex flex-col">
                      <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                        From {formatINR(event.min_price_paise)}
                      </span>
                      <span
                        className={`font-body text-body-sm tabular-nums ${
                          isCancelled
                            ? "text-light-error"
                            : event.total_available_seats === 0
                              ? "text-light-on-surface-variant"
                              : "text-success"
                        }`}
                      >
                        {isCancelled
                          ? "Event Cancelled"
                          : event.total_available_seats === 0
                            ? "Sold Out"
                            : `${event.total_available_seats} seats left`}
                      </span>
                    </div>

                    {bookable ? (
                      <Link
                        to={`/events/${event.id}`}
                        className="inline-flex items-center justify-center rounded-md bg-light-primary px-4 py-2.5 font-label text-label-md text-light-on-primary transition-colors duration-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                      >
                        Reserve Seats
                      </Link>
                    ) : isCancelled ? (
                      <Link
                        to={`/events/${event.id}`}
                        aria-label={`Booking Closed — ${event.title}`}
                        className="inline-flex items-center justify-center rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2.5 font-label text-label-md text-light-on-surface-variant transition-colors hover:bg-light-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
                      >
                        Booking Closed
                      </Link>
                    ) : (
                      <Link
                        to={`/events/${event.id}`}
                        className="inline-flex items-center justify-center rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2.5 font-label text-label-md text-light-on-surface transition-colors hover:bg-light-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
                      >
                        View Details
                      </Link>
                    )}
                  </footer>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
