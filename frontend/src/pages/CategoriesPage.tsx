import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type { EventCategory, EventSortOption, EventSummaryOut } from "../api/types";
import { Card } from "../components/ui/Card";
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

export interface CategoriesPageProps {
  selectedCity: string;
  onCitiesDiscovered?: (cities: string[]) => void;
}

const CATEGORY_DESCRIPTIONS: Record<EventCategory, string> = {
  LIVE_MUSIC: "Symphony evenings, classical recitals, and acoustic stage performances.",
  THEATER_ARTS: "Stage premieres, contemporary drama, and traditional performing arts.",
  CONFERENCES: "Design summits, cultural dialogues, and creative industry forums.",
  SPORTS: "Championship tournaments, stadium fixtures, and live athletic showcases.",
};

function isValidCategory(value: string | null): value is EventCategory {
  return (
    value === "LIVE_MUSIC" ||
    value === "THEATER_ARTS" ||
    value === "CONFERENCES" ||
    value === "SPORTS"
  );
}

export function CategoriesPage({ selectedCity, onCitiesDiscovered }: CategoriesPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawCategory = searchParams.get("category");
  const selectedCategory: EventCategory | null = isValidCategory(rawCategory) ? rawCategory : null;

  const [sortBy, setSortBy] = useState<EventSortOption>("trending");
  const [catalogEvents, setCatalogEvents] = useState<EventSummaryOut[]>([]);
  const [filteredEvents, setFilteredEvents] = useState<EventSummaryOut[]>([]);
  const [countsLoading, setCountsLoading] = useState(true);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const catalogSeqRef = useRef(0);
  const categorySeqRef = useRef(0);

  const cityParam = selectedCity !== "all" ? selectedCity : undefined;

  const loadCatalogCounts = useCallback(async () => {
    const reqId = ++catalogSeqRef.current;
    setCountsLoading(true);
    setErrorMessage(null);
    try {
      const response = await api.events.list({ city: cityParam });
      if (catalogSeqRef.current !== reqId) {
        return;
      }
      setCatalogEvents(response.items);
      if (onCitiesDiscovered && response.items.length > 0) {
        onCitiesDiscovered(response.items.map((item) => item.city));
      }
    } catch (error) {
      if (catalogSeqRef.current !== reqId) {
        return;
      }
      setErrorMessage(
        error instanceof ApiError ? error.message : "Unable to load event categories."
      );
    } finally {
      if (catalogSeqRef.current === reqId) {
        setCountsLoading(false);
      }
    }
  }, [cityParam, onCitiesDiscovered]);

  const loadCategoryEvents = useCallback(async () => {
    if (!selectedCategory) {
      categorySeqRef.current += 1;
      setFilteredEvents([]);
      setEventsLoading(false);
      return;
    }

    const reqId = ++categorySeqRef.current;
    setEventsLoading(true);
    setErrorMessage(null);
    try {
      const response = await api.events.list({
        city: cityParam,
        category: selectedCategory,
        sort: sortBy,
      });
      if (categorySeqRef.current !== reqId) {
        return;
      }
      setFilteredEvents(response.items);
    } catch (error) {
      if (categorySeqRef.current !== reqId) {
        return;
      }
      setErrorMessage(
        error instanceof ApiError ? error.message : "Unable to load events for this category."
      );
    } finally {
      if (categorySeqRef.current === reqId) {
        setEventsLoading(false);
      }
    }
  }, [cityParam, selectedCategory, sortBy]);

  useEffect(() => {
    void loadCatalogCounts();
  }, [loadCatalogCounts]);

  useEffect(() => {
    void loadCategoryEvents();
  }, [loadCategoryEvents]);

  const categoryCounts = useMemo(() => {
    const counts: Record<EventCategory, number> = {
      LIVE_MUSIC: 0,
      THEATER_ARTS: 0,
      CONFERENCES: 0,
      SPORTS: 0,
    };
    for (const item of catalogEvents) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [catalogEvents]);

  function handleSelectCategory(category: EventCategory) {
    if (selectedCategory === category) {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ category }, { replace: true });
    }
  }

  return (
    <div className="space-y-8">
      <section className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-variant px-3 py-1 font-label text-label-sm uppercase tracking-wider text-light-primary">
              Curated Disciplines
            </span>
            <Typography variant="display" as="h1" className="text-display-md-mobile md:text-display-md">
              Browse by Category
            </Typography>
            <Typography variant="body" className="max-w-prose text-light-on-surface-variant">
              Select a category below to explore matching performances, conferences, and matches
              {cityParam ? ` in ${cityParam}` : " across all venues"}.
            </Typography>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-2 self-start rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2.5 font-label text-label-md text-light-on-surface transition-colors hover:bg-light-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              explore
            </span>
            <span>All Discovery & Search</span>
          </Link>
        </div>
      </section>

      <section aria-label="Category Directory" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CATEGORY_LIST.map((category) => {
          const isSelected = selectedCategory === category.value;
          const count = categoryCounts[category.value] ?? 0;

          return (
            <button
              key={category.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleSelectCategory(category.value)}
              className={`flex flex-col justify-between gap-4 rounded-lg border p-5 text-left transition-all duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary ${
                isSelected
                  ? "border-light-primary bg-light-primary text-light-on-primary shadow-md"
                  : "border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary/60 hover:bg-light-surface-container-low"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-full ${
                      isSelected
                        ? "bg-light-on-primary/15 text-light-on-primary"
                        : "bg-light-surface-container text-light-primary"
                    }`}
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      {category.icon}
                    </span>
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-xs tabular-nums ${
                      isSelected
                        ? "bg-light-on-primary/15 text-light-on-primary"
                        : "bg-light-surface-container text-light-on-surface-variant"
                    }`}
                  >
                    {countsLoading ? "…" : `${count} ${count === 1 ? "event" : "events"}`}
                  </span>
                </div>

                <div>
                  <h2 className="font-headline text-headline-sm">{category.label}</h2>
                  <p
                    className={`mt-1 font-body text-body-sm ${
                      isSelected ? "text-light-on-primary/90" : "text-light-on-surface-variant"
                    }`}
                  >
                    {CATEGORY_DESCRIPTIONS[category.value]}
                  </p>
                </div>
              </div>

              <span className="font-label text-label-sm uppercase tracking-wider">
                {isSelected ? "Selected · Click to clear" : `Explore ${category.label} →`}
              </span>
            </button>
          );
        })}
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-lg border border-light-error bg-light-error-container p-5 text-light-on-error-container sm:flex-row sm:items-center"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => {
              void loadCatalogCounts();
              void loadCategoryEvents();
            }}
            className="rounded-md bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary"
          >
            Retry
          </button>
        </div>
      )}

      {!selectedCategory && !errorMessage && (
        <Card variant="elevated" className="space-y-3 border-light-outline-variant p-8 text-center">
          <Typography variant="display" as="h2" className="text-2xl">
            Choose a category to view matching events
          </Typography>
          <Typography variant="body" className="mx-auto max-w-lg text-light-on-surface-variant">
            Pick Live Music, Theater &amp; Arts, Conferences, or Sports above to filter events
            available in your selected city.
          </Typography>
        </Card>
      )}

      {selectedCategory && (
        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-3">
              <Typography variant="display" as="h2" className="text-3xl">
                {CATEGORY_LABELS[selectedCategory]} Events
              </Typography>
              <button
                type="button"
                onClick={() => setSearchParams({}, { replace: true })}
                className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 font-label text-label-sm text-light-on-surface hover:bg-light-surface-container"
              >
                All Categories
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="category-sort"
                className="font-label text-label-md text-light-on-surface-variant"
              >
                Sort by
              </label>
              <select
                id="category-sort"
                aria-label="Sort category events"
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

          {eventsLoading && (
            <div role="status" className="py-12 text-center">
              <Typography variant="body" className="text-light-on-surface-variant">
                Loading {CATEGORY_LABELS[selectedCategory]} events...
              </Typography>
            </div>
          )}

          {!eventsLoading && !errorMessage && filteredEvents.length === 0 && (
            <Card variant="elevated" className="space-y-4 border-light-outline-variant p-10 text-center">
              <Typography variant="display" as="h3" className="text-2xl">
                No {CATEGORY_LABELS[selectedCategory]} events available
              </Typography>
              <Typography variant="body" className="text-light-on-surface-variant">
                Try another category or switch the city filter in the header.
              </Typography>
            </Card>
          )}

          {!eventsLoading && !errorMessage && filteredEvents.length > 0 && (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {filteredEvents.map((event) => {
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
                      <h3 className="font-display text-2xl leading-tight text-light-on-surface">
                        {event.title}
                      </h3>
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
                        <span className="font-body text-xs text-light-on-surface-variant">
                          {event.total_available_seats} seats left
                        </span>
                      </div>

                      {bookable ? (
                        <Link
                          to={`/events/${event.id}`}
                          data-component-id="button-primary"
                          className="inline-flex items-center justify-center rounded-md bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary transition-colors duration-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                        >
                          Reserve Seats
                        </Link>
                      ) : (
                        <Link
                          to={`/events/${event.id}`}
                          className="inline-flex items-center justify-center rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2 font-label text-label-md text-light-on-surface-variant hover:bg-light-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-ink"
                        >
                          {isCancelled ? "Booking Closed" : "View Details"}
                        </Link>
                      )}
                    </footer>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
