import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import type {
  BookingDetailOut,
  BookingEventSummaryOut,
  EventCategory,
  EventSortOption,
  EventSummaryOut,
} from "../api/types";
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
  onCitiesDiscovered?: (cities: string[]) => void;
}

interface UpcomingBookedEvent {
  event: BookingEventSummaryOut;
  category: EventCategory;
  imageUrl: string | null;
  bookingCount: number;
  ticketCount: number;
  tierNames: string[];
  totalBookedPaise: number;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function formatCategoryCountLabel(category: EventCategory, count: number): string {
  const unitMap: Record<EventCategory, [string, string]> = {
    LIVE_MUSIC: ["show", "shows"],
    THEATER_ARTS: ["production", "productions"],
    CONFERENCES: ["summit", "summits"],
    SPORTS: ["match", "matches"],
  };
  const [singular, plural] = unitMap[category];
  return `${count} ${count === 1 ? singular : plural}`;
}

function buildUpcomingBookedEvents(
  bookings: BookingDetailOut[],
  catalogEvents: EventSummaryOut[],
  currentUserId: string | undefined,
  selectedCity: string,
  nowMs: number
): { items: UpcomingBookedEvent[]; totalUnfilteredCount: number } {
  const catalogById = new Map<string, EventSummaryOut>();
  for (const ev of catalogEvents) {
    catalogById.set(ev.id, ev);
  }

  const grouped = new Map<string, UpcomingBookedEvent>();

  for (const booking of bookings) {
    // Strictly enforce authenticated user ownership and confirmed active future status.
    if (currentUserId && booking.user_id !== currentUserId) {
      continue;
    }
    if (booking.status !== "CONFIRMED" || booking.event.status === "CANCELLED") {
      continue;
    }
    const activeItems = booking.items.filter((item) => item.is_active);
    if (booking.items.length > 0 && activeItems.length === 0) {
      continue;
    }
    const eventTime = new Date(booking.event.event_date).getTime();
    if (!Number.isFinite(eventTime) || eventTime <= nowMs) {
      continue;
    }

    const matchedCatalog = catalogById.get(booking.event.id);
    const resolvedCategory = booking.event.category ?? matchedCatalog?.category ?? "LIVE_MUSIC";
    const resolvedImage = booking.event.image_url ?? matchedCatalog?.image_url ?? null;
    const itemTicketCount =
      activeItems.length > 0
        ? activeItems.reduce((sum, item) => sum + item.quantity, 0)
        : 1;
    const itemTiers = activeItems.map((item) => item.tier_name).filter(Boolean);

    const existing = grouped.get(booking.event.id);
    if (existing) {
      existing.bookingCount += 1;
      existing.ticketCount += itemTicketCount;
      existing.totalBookedPaise += booking.total_amount_paise;
      for (const tierName of itemTiers) {
        if (!existing.tierNames.includes(tierName)) {
          existing.tierNames.push(tierName);
        }
      }
    } else {
      grouped.set(booking.event.id, {
        event: booking.event,
        category: resolvedCategory,
        imageUrl: resolvedImage,
        bookingCount: 1,
        ticketCount: itemTicketCount,
        tierNames: Array.from(new Set(itemTiers)),
        totalBookedPaise: booking.total_amount_paise,
      });
    }
  }

  const allUpcoming = Array.from(grouped.values()).sort(
    (a, b) => new Date(a.event.event_date).getTime() - new Date(b.event.event_date).getTime()
  );

  const normalizedCity = selectedCity.trim().toLowerCase();
  const cityFiltered =
    normalizedCity !== "all"
      ? allUpcoming.filter((item) => item.event.city.trim().toLowerCase() === normalizedCity)
      : allUpcoming;

  return { items: cityFiltered, totalUnfilteredCount: allUpcoming.length };
}

export function DiscoveryPage({ selectedCity, onCitiesDiscovered }: DiscoveryPageProps) {
  const { user } = useAuth();
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<EventCategory | null>(null);
  const [sortBy, setSortBy] = useState<EventSortOption>("trending");

  const [catalogEvents, setCatalogEvents] = useState<EventSummaryOut[]>([]);
  const [catalogSnapshot, setCatalogSnapshot] = useState<EventSummaryOut[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [rawUpcomingBookings, setRawUpcomingBookings] = useState<BookingDetailOut[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(true);
  const [bookingsError, setBookingsError] = useState<string | null>(null);

  const [slideIndex, setSlideIndex] = useState(0);
  const [hasSwitchedSlide, setHasSwitchedSlide] = useState(false);
  const [carouselPaused, setCarouselPaused] = useState(false);

  const catalogSeqRef = useRef(0);
  const bookingsSeqRef = useRef(0);

  const isCatalogUnfiltered =
    appliedQuery.trim() === "" && selectedCategory === null && sortBy === "trending";

  const loadCatalog = useCallback(async () => {
    const reqId = ++catalogSeqRef.current;
    setCatalogLoading(true);
    setCatalogError(null);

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

      if (catalogSeqRef.current !== reqId) {
        return;
      }
      setCatalogEvents(response.items);
      if (isCatalogUnfiltered) {
        setCatalogSnapshot(response.items);
      }
      if (onCitiesDiscovered && response.items.length > 0) {
        onCitiesDiscovered(response.items.map((item) => item.city));
      }
    } catch (error) {
      if (catalogSeqRef.current !== reqId) {
        return;
      }
      setCatalogError(
        error instanceof ApiError ? error.message : "Unable to load events right now."
      );
    } finally {
      if (catalogSeqRef.current === reqId) {
        setCatalogLoading(false);
      }
    }
  }, [appliedQuery, isCatalogUnfiltered, onCitiesDiscovered, selectedCategory, selectedCity, sortBy]);

  const loadUpcomingBookings = useCallback(async () => {
    if (!user?.id) {
      setRawUpcomingBookings([]);
      setBookingsLoading(false);
      return;
    }

    const reqId = ++bookingsSeqRef.current;
    setBookingsLoading(true);
    setBookingsError(null);

    try {
      const response = await api.bookings.getMyBookings("upcoming");
      if (bookingsSeqRef.current !== reqId) {
        return;
      }
      const ownBookings = response.items.filter((booking) => booking.user_id === user.id);
      setRawUpcomingBookings(ownBookings);
      if (onCitiesDiscovered && ownBookings.length > 0) {
        onCitiesDiscovered(ownBookings.map((booking) => booking.event.city));
      }
    } catch (error) {
      if (bookingsSeqRef.current !== reqId) {
        return;
      }
      setBookingsError(
        error instanceof ApiError ? error.message : "Unable to load your upcoming bookings."
      );
    } finally {
      if (bookingsSeqRef.current === reqId) {
        setBookingsLoading(false);
      }
    }
  }, [onCitiesDiscovered, user?.id]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    setRawUpcomingBookings([]);
    void loadUpcomingBookings();
  }, [loadUpcomingBookings]);

  const showcaseSource = catalogSnapshot.length > 0 ? catalogSnapshot : catalogEvents;

  const heroSlides = useMemo(() => {
    const bookableFeatured = showcaseSource.filter(
      (item) => item.is_featured && isEventBookable(item.status, item.event_date)
    );
    if (bookableFeatured.length > 0) {
      return bookableFeatured.slice(0, 5);
    }
    const anyFeatured = showcaseSource.filter((item) => item.is_featured);
    if (anyFeatured.length > 0) {
      return anyFeatured.slice(0, 5);
    }
    const bookableFallback = showcaseSource.filter((item) =>
      isEventBookable(item.status, item.event_date)
    );
    return (bookableFallback.length > 0 ? bookableFallback : showcaseSource).slice(0, 5);
  }, [showcaseSource]);

  useEffect(() => {
    if (slideIndex >= heroSlides.length) {
      setSlideIndex(0);
    }
  }, [heroSlides.length, slideIndex]);

  useEffect(() => {
    if (heroSlides.length <= 1 || carouselPaused || prefersReducedMotion()) {
      return;
    }
    const timer = window.setInterval(() => {
      setHasSwitchedSlide(true);
      setSlideIndex((prev) => (prev + 1) % heroSlides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [carouselPaused, heroSlides.length]);

  const spotlightEvents = useMemo(() => {
    const poolSource = isCatalogUnfiltered ? showcaseSource : catalogEvents;
    if (!isCatalogUnfiltered) {
      return poolSource;
    }
    const featured = poolSource.filter((item) => item.is_featured);
    const pool = featured.length >= 2 ? featured : poolSource;
    return pool.slice(0, 3);
  }, [catalogEvents, isCatalogUnfiltered, showcaseSource]);

  const categoryCounts = useMemo(() => {
    const counts: Record<EventCategory, number> = {
      LIVE_MUSIC: 0,
      THEATER_ARTS: 0,
      CONFERENCES: 0,
      SPORTS: 0,
    };
    for (const item of showcaseSource) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [showcaseSource]);

  const { items: upcomingBookedEvents, totalUnfilteredCount: totalUserUpcomingCount } = useMemo(
    () =>
      buildUpcomingBookedEvents(
        rawUpcomingBookings,
        showcaseSource,
        user?.id,
        selectedCity,
        Date.now()
      ),
    [rawUpcomingBookings, selectedCity, showcaseSource, user?.id]
  );

  const activeSlide = heroSlides[slideIndex] ?? null;
  const hasCatalogFilters =
    appliedQuery.trim() !== "" || selectedCategory !== null || sortBy !== "trending";

  function handleSearchSubmit(trimmedQuery: string) {
    setAppliedQuery(trimmedQuery);
  }

  function handleClearCatalogFilters() {
    setSearchInput("");
    setAppliedQuery("");
    setSelectedCategory(null);
    setSortBy("trending");
  }

  return (
    <div className="flex flex-col">
      {/* 1. Cinematic Hero & Featured Event Carousel */}
      <section
        aria-label="Featured Events Carousel"
        onMouseEnter={() => setCarouselPaused(true)}
        onMouseLeave={() => setCarouselPaused(false)}
        onFocus={() => setCarouselPaused(true)}
        onBlur={() => setCarouselPaused(false)}
        className="relative overflow-hidden bg-brand-ink text-on-brand-ink"
      >
        {catalogLoading && !activeSlide ? (
          <div
            role="status"
            className="mx-auto flex min-h-[380px] max-w-7xl items-end px-4 py-10 sm:min-h-[540px] sm:px-6 sm:py-14"
          >
            <div className="space-y-4">
              <div className="h-6 w-36 animate-pulse rounded-full bg-dark-surface-container-highest" />
              <div className="h-12 w-72 max-w-full animate-pulse rounded-md bg-dark-surface-container-highest sm:w-[480px]" />
              <span className="sr-only">Loading featured events...</span>
            </div>
          </div>
        ) : activeSlide ? (
          <div className="relative flex min-h-[380px] items-end sm:min-h-[540px]">
            <img
              key={activeSlide.id}
              src={getEventImageUrl(activeSlide.category, activeSlide.image_url)}
              alt={`${activeSlide.title} featured backdrop`}
              loading="eager"
              decoding="async"
              className={`absolute inset-0 h-full w-full object-cover opacity-80 ${
                hasSwitchedSlide ? "animate-hero-slide" : "animate-hero-reveal"
              }`}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-brand-ink via-brand-ink/75 to-brand-ink/25" />

            <div className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-1 items-end gap-6 px-4 py-8 sm:gap-8 sm:px-6 sm:py-14 lg:grid-cols-12">
              <div className="flex flex-col gap-3.5 sm:gap-5 lg:col-span-8">
                <div
                  key={`meta-${activeSlide.id}`}
                  className={`flex flex-wrap items-center gap-2 sm:gap-3 ${
                    hasSwitchedSlide ? "animate-hero-slide-content" : "animate-hero-text"
                  }`}
                >
                  <span className="rounded-full bg-gold px-3 py-1 font-label text-label-md text-on-gold">
                    {CATEGORY_LABELS[activeSlide.category]}
                  </span>
                  <span className="rounded-lg bg-brand-ink/90 px-3 py-1 font-mono text-xs uppercase tabular-nums text-on-brand-ink sm:rounded-full sm:text-mono-md">
                    {formatEventDateTime(activeSlide.event_date)} · {activeSlide.venue_name},{" "}
                    {activeSlide.city}
                  </span>
                </div>

                <h1
                  key={`title-${activeSlide.id}`}
                  className={`text-balance font-display text-display-lg-mobile text-on-brand-ink sm:text-display-lg ${
                    hasSwitchedSlide ? "animate-hero-slide-content" : "animate-hero-text"
                  }`}
                >
                  {activeSlide.title}
                </h1>

                <p
                  key={`desc-${activeSlide.id}`}
                  className={`max-w-prose text-pretty font-body text-body-md text-dark-secondary sm:text-body-lg ${
                    hasSwitchedSlide ? "animate-hero-slide-content" : "animate-hero-text"
                  }`}
                >
                  {activeSlide.description}
                </p>

                <div
                  key={`cta-${activeSlide.id}`}
                  className={`flex flex-wrap items-center gap-3 pt-2 sm:gap-4 ${
                    hasSwitchedSlide ? "animate-hero-slide-content" : "animate-hero-cta"
                  }`}
                >
                  {isEventBookable(activeSlide.status, activeSlide.event_date) ? (
                    <Link
                      to={`/events/${activeSlide.id}`}
                      data-component-id="button-primary"
                      className="inline-flex items-center gap-2 rounded-md bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary transition-colors duration-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold sm:px-6 sm:py-3.5"
                    >
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        confirmation_number
                      </span>
                      <span>Book Tickets</span>
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-2 rounded-md bg-dark-surface-container-highest px-5 py-3 font-label text-label-lg text-dark-secondary sm:px-6 sm:py-3.5">
                      {activeSlide.status === "CANCELLED" ? "Booking Closed" : "Sold Out"}
                    </span>
                  )}

                  <Link
                    to={`/events/${activeSlide.id}`}
                    className="inline-flex items-center gap-2 rounded-md border border-gold bg-brand-ink/90 px-5 py-3 font-label text-label-lg text-on-brand-ink transition-colors duration-state-change hover:bg-dark-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold sm:px-6 sm:py-3.5"
                  >
                    <span>Explore Event</span>
                  </Link>

                  <div className="flex flex-col pl-1 sm:pl-2">
                    <span className="font-label text-label-md text-dark-secondary">
                      Starting from
                    </span>
                    <span className="font-mono text-title-lg tabular-nums text-gold">
                      {formatINR(activeSlide.min_price_paise)}
                    </span>
                  </div>
                </div>
              </div>

              {heroSlides.length > 1 && (
                <div className="flex items-center justify-between gap-4 lg:col-span-4 lg:justify-end">
                  <div className="flex items-center gap-2" role="tablist" aria-label="Featured slides">
                    {heroSlides.map((slide, index) => {
                      const active = index === slideIndex;
                      return (
                        <button
                          key={slide.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          aria-label={`Slide ${index + 1}`}
                          onClick={() => {
                            setHasSwitchedSlide(true);
                            setSlideIndex(index);
                          }}
                          className={`h-1.5 rounded-full transition-all duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${
                            active
                              ? "w-8 bg-gold"
                              : "w-3 bg-dark-secondary/50 hover:bg-on-brand-ink"
                          }`}
                        />
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Previous featured event"
                      onClick={() => {
                        setHasSwitchedSlide(true);
                        setSlideIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length);
                      }}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-dark-surface-container-highest bg-brand-ink/90 text-on-brand-ink transition-colors duration-state-change hover:border-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        chevron_left
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="Next featured event"
                      onClick={() => {
                        setHasSwitchedSlide(true);
                        setSlideIndex((prev) => (prev + 1) % heroSlides.length);
                      }}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-dark-surface-container-highest bg-brand-ink/90 text-on-brand-ink transition-colors duration-state-change hover:border-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        chevron_right
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex min-h-[360px] max-w-7xl items-center px-4 py-14 sm:px-6">
            <div className="max-w-2xl space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-gold px-3 py-1 font-label text-label-md text-on-gold">
                AshvaLeela Box Office
              </span>
              <h1 className="font-display text-display-lg-mobile text-on-brand-ink sm:text-display-lg">
                Live Moments, Reserved for You
              </h1>
              <p className="font-body text-body-lg text-dark-secondary">
                No upcoming events published yet. Check back soon or explore another city above.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 2. Featured & Trending Events + Live Catalog Search */}
      <section
        id="featured-trending"
        aria-label="Featured & Trending"
        className="border-b border-light-outline-variant bg-light-surface-container-low py-8 md:py-14"
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 sm:gap-8 sm:px-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-md uppercase tracking-widest text-light-primary">
                {user ? `Welcome, ${user.full_name}` : "Curated Spotlight"}
              </span>
              <Typography
                variant="display"
                as="h2"
                className="text-display-md-mobile md:text-display-md"
              >
                Featured &amp; Trending
              </Typography>
            </div>

            <div className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center md:w-auto">
              <div className="w-full sm:w-72">
                <Searchbar
                  value={searchInput}
                  onChange={(nextValue) => {
                    setSearchInput(nextValue);
                    if (nextValue.trim() === "" && appliedQuery !== "") {
                      setAppliedQuery("");
                    }
                  }}
                  onSubmit={handleSearchSubmit}
                  placeholder="Search artist or venue..."
                />
              </div>

              <div className="flex w-full items-center gap-2 sm:w-auto">
                <label
                  htmlFor="discovery-sort"
                  className="shrink-0 font-label text-label-md text-light-on-surface-variant"
                >
                  Sort by
                </label>
                <select
                  id="discovery-sort"
                  aria-label="Sort events"
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value as EventSortOption)}
                  className="min-w-0 flex-1 rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary sm:flex-initial"
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5" role="group" aria-label="Filter trending events">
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

          {catalogError && (
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-4 rounded-lg border border-light-error bg-light-error-container p-6 text-light-on-error-container sm:flex-row sm:items-center"
            >
              <div>
                <p className="font-title text-title-md">Unable to load featured catalog</p>
                <p className="font-body text-body-md">{catalogError}</p>
              </div>
              <button
                type="button"
                onClick={() => void loadCatalog()}
                className="rounded-md bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary transition-colors hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
              >
                Retry
              </button>
            </div>
          )}

          {!catalogError && spotlightEvents.length === 0 && !catalogLoading && (
            <Card variant="elevated" className="space-y-3 border-light-outline-variant p-8 text-center">
              <Typography variant="display" as="h3" className="text-2xl">
                {hasCatalogFilters || selectedCity !== "all"
                  ? "No matching featured events found"
                  : "No live catalog events published yet"}
              </Typography>
              <Typography variant="body" className="text-light-on-surface-variant">
                {hasCatalogFilters || selectedCity !== "all"
                  ? "Try clearing your search or category filter, or switch the city selector."
                  : "Published events will appear here automatically once organizers open ticket sales."}
              </Typography>
              {hasCatalogFilters && (
                <div>
                  <button
                    type="button"
                    onClick={handleClearCatalogFilters}
                    className="rounded-md bg-light-primary px-5 py-2.5 font-label text-label-md text-light-on-primary transition-colors hover:bg-light-primary-container"
                  >
                    Clear Search &amp; Filters
                  </button>
                </div>
              )}
            </Card>
          )}

          {!catalogError && spotlightEvents.length > 0 && isCatalogUnfiltered && (() => {
            const lead = spotlightEvents[0];
            const secondary = spotlightEvents.slice(1, 3);
            const leadBookable = isEventBookable(lead.status, lead.event_date);

            return (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-stretch md:gap-6">
                <article
                  className={`group flex w-full flex-col justify-between overflow-hidden rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-sm transition-shadow duration-card-lift hover:shadow-md md:w-auto ${
                    secondary.length > 0 ? "md:col-span-7" : "md:col-span-12"
                  }`}
                >
                  <div className="relative overflow-hidden">
                    <img
                      src={getEventImageUrl(lead.category, lead.image_url)}
                      alt={lead.title}
                      className={`aspect-[16/9] w-full object-cover transition-transform duration-card-lift ease-card-lift group-hover:scale-105 md:aspect-auto md:h-80 ${
                        lead.status === "CANCELLED" ? "grayscale" : ""
                      }`}
                    />
                    <div className="absolute left-3 top-3 flex items-center gap-2 md:left-4 md:top-4">
                      <span className="rounded-full bg-brand-ink px-3 py-1 font-label text-label-md text-gold">
                        {CATEGORY_LABELS[lead.category]}
                      </span>
                      <StatusBadge status={lead.status} />
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-3.5 p-4 md:gap-4 md:p-6">
                    <div className="flex flex-col gap-1.5 md:gap-1">
                      <p className="font-mono text-xs tabular-nums text-light-primary sm:text-mono-md">
                        {formatEventDateTime(lead.event_date)}
                      </p>
                      <h3 className="font-display text-2xl leading-tight text-light-on-surface md:text-display-md">
                        {lead.title}
                      </h3>
                      <p className="line-clamp-3 font-body text-body-sm leading-relaxed text-light-on-surface-variant md:line-clamp-none md:text-body-md">
                        {lead.venue_name}, {lead.city} · {lead.description}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-light-outline-variant pt-3.5 md:pt-4">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 md:gap-4">
                        <span className="font-mono text-title-md tabular-nums text-light-on-surface">
                          From {formatINR(lead.min_price_paise)}
                        </span>
                        <span
                          className={`font-body text-body-sm tabular-nums ${
                            lead.status === "SELLING_FAST"
                              ? "text-warning"
                              : lead.status === "SOLD_OUT"
                                ? "text-light-error"
                                : "text-light-on-surface-variant"
                          }`}
                        >
                          {lead.total_available_seats} seats left
                        </span>
                      </div>

                      <Link
                        to={`/events/${lead.id}`}
                        className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md px-4 py-2 font-label text-label-md transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary md:px-5 md:py-2.5 ${
                          leadBookable
                            ? "bg-light-primary text-light-on-primary hover:bg-light-primary-container"
                            : "border border-light-outline-variant bg-light-surface-container text-light-on-surface-variant"
                        }`}
                      >
                        {leadBookable ? "Book Tickets" : "View Details"}
                      </Link>
                    </div>
                  </div>
                </article>

                {secondary.length > 0 && (
                  <div className="contents md:col-span-5 md:flex md:flex-col md:justify-between md:gap-6">
                    {secondary.map((item) => {
                      const itemBookable = isEventBookable(item.status, item.event_date);
                      return (
                        <article
                          key={`${item.id}-sec`}
                          className="group flex w-full flex-col overflow-hidden rounded-lg border border-light-outline-variant bg-light-surface-container-lowest shadow-sm transition-shadow duration-card-lift hover:shadow-md sm:flex-row md:w-auto md:flex-1"
                        >
                          <div className="aspect-[16/9] w-full shrink-0 overflow-hidden sm:aspect-auto sm:w-44">
                            <img
                              src={getEventImageUrl(item.category, item.image_url)}
                              alt={item.title}
                              className={`h-full w-full object-cover transition-transform duration-card-lift ease-card-lift group-hover:scale-105 ${
                                item.status === "CANCELLED" ? "grayscale" : ""
                              }`}
                            />
                          </div>

                          <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-label text-label-md text-light-primary">
                                  {CATEGORY_LABELS[item.category]}
                                </span>
                                <StatusBadge status={item.status} />
                              </div>
                              <h3 className="font-headline text-title-md text-light-on-surface sm:text-title-lg">
                                {item.title}
                              </h3>
                              <p className="font-body text-body-sm text-light-on-surface-variant">
                                {item.venue_name}, {item.city}
                              </p>
                              <p className="font-mono text-xs tabular-nums text-light-on-surface-variant sm:text-mono-md">
                                {formatEventDateTime(item.event_date)}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-light-outline-variant pt-3 md:pt-2">
                              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="font-mono text-mono-md font-medium tabular-nums text-light-on-surface">
                                  {formatINR(item.min_price_paise)}
                                </span>
                                <span className="font-body text-body-sm tabular-nums text-light-on-surface-variant">
                                  · {item.total_available_seats} left
                                </span>
                              </div>
                              <Link
                                to={`/events/${item.id}`}
                                className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md px-3.5 py-2 font-label text-label-md transition-colors duration-state-change focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary ${
                                  itemBookable
                                    ? "bg-light-primary text-light-on-primary hover:bg-light-primary-container"
                                    : "border border-light-outline-variant bg-light-surface-container text-light-on-surface-variant"
                                }`}
                              >
                                {itemBookable ? "Book Tickets" : "View Details"}
                              </Link>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {!catalogError && spotlightEvents.length > 0 && !isCatalogUnfiltered && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
              {spotlightEvents.map((item) => {
                const bookable = isEventBookable(item.status, item.event_date);
                return (
                  <Card
                    key={item.id}
                    variant="interactive"
                    className="flex h-full flex-col justify-between overflow-hidden border-light-outline-variant bg-light-surface-container-lowest"
                  >
                    <div>
                      <div className="relative overflow-hidden">
                        <img
                          src={getEventImageUrl(item.category, item.image_url)}
                          alt={item.title}
                          className={`aspect-[16/9] w-full object-cover md:aspect-auto md:h-44 ${
                            item.status === "CANCELLED" ? "grayscale opacity-80" : ""
                          }`}
                        />
                        <div className="absolute left-3 top-3">
                          <StatusBadge status={item.status} />
                        </div>
                      </div>
                      <div className="space-y-1.5 p-4">
                        <span className="font-mono text-xs tabular-nums text-light-primary sm:text-mono-md">
                          {formatEventDateTime(item.event_date)}
                        </span>
                        <h3 className="font-headline text-title-md text-light-on-surface">
                          {item.title}
                        </h3>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {item.venue_name}, {item.city}
                        </p>
                      </div>
                    </div>
                    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-light-outline-variant bg-light-surface-container-low px-4 py-3">
                      <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                        From {formatINR(item.min_price_paise)}
                      </span>
                      <Link
                        to={`/events/${item.id}`}
                        className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md px-3.5 py-1.5 font-label text-label-md ${
                          bookable
                            ? "bg-light-primary text-light-on-primary hover:bg-light-primary-container"
                            : "border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant"
                        }`}
                      >
                        {bookable ? "Reserve Seats" : "View Details"}
                      </Link>
                    </footer>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 3. Compact Category Shortcuts (Links to dedicated /categories route without duplicating descriptions) */}
      <section
        aria-label="Explore by Category"
        className="border-y border-dark-surface-container-highest bg-brand-ink py-5 text-on-brand-ink md:py-6"
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="font-label text-label-sm uppercase tracking-widest text-gold">
                Quick Jump
              </span>
              <h2 className="font-headline text-title-md text-on-brand-ink sm:text-title-lg">
                Browse Categories
              </h2>
            </div>
            <Link
              to="/categories"
              className="inline-flex items-center gap-1 font-label text-label-md text-gold transition-colors hover:text-on-brand-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
            >
              <span>All Categories</span>
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                arrow_forward
              </span>
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-4">
            {CATEGORY_LIST.map((cat) => {
              const count = categoryCounts[cat.value] ?? 0;
              return (
                <Link
                  key={cat.value}
                  to={`/categories?category=${cat.value}`}
                  className="group flex items-center gap-2.5 rounded-lg border border-dark-surface-container-highest bg-dark-surface-container/80 p-2 pr-3 transition-colors duration-state-change hover:border-gold hover:bg-dark-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold sm:gap-3 sm:p-2.5 sm:pr-4"
                >
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md border border-dark-surface-container-highest sm:h-12 sm:w-12">
                    <img
                      src={getEventImageUrl(cat.value, null)}
                      alt=""
                      aria-hidden="true"
                      className="h-full w-full object-cover transition-transform duration-card-lift ease-card-lift group-hover:scale-105"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-headline text-label-md text-on-brand-ink sm:text-title-md">
                      {cat.label}
                    </h3>
                    <p className="font-mono text-xs tabular-nums text-gold">
                      {formatCategoryCountLabel(cat.value, count)}
                    </p>
                  </div>
                  <span
                    className="material-symbols-outlined hidden shrink-0 text-title-md text-dark-secondary transition-transform duration-state-change group-hover:translate-x-0.5 group-hover:text-gold sm:inline"
                    aria-hidden="true"
                  >
                    chevron_right
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Upcoming Events (Strictly authenticated user's confirmed, active future booked events) */}
      <section
        id="upcoming-events"
        aria-label="Upcoming Events"
        className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-8 sm:gap-8 sm:px-6 sm:py-14"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md uppercase tracking-widest text-light-primary">
              Your Confirmed Schedule
            </span>
            <Typography
              variant="display"
              as="h2"
              className="text-display-md-mobile md:text-display-md"
            >
              Upcoming Events
            </Typography>
            <p className="font-body text-body-md tabular-nums text-light-on-surface-variant">
              {bookingsLoading
                ? "Checking your upcoming bookings..."
                : upcomingBookedEvents.length > 0
                  ? `Showing ${upcomingBookedEvents.length} upcoming booked ${
                      upcomingBookedEvents.length === 1 ? "event" : "events"
                    }${selectedCity !== "all" ? ` in ${selectedCity}` : ""}`
                  : `No upcoming booked events${selectedCity !== "all" ? ` in ${selectedCity}` : ""} yet`}
            </p>
          </div>

          <Link
            to="/bookings"
            className="inline-flex items-center gap-1.5 self-start rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2.5 font-label text-label-md text-light-on-surface transition-colors hover:bg-light-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary sm:self-auto"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              receipt_long
            </span>
            <span>Full Booking History</span>
          </Link>
        </div>

        {bookingsLoading && (
          <div role="status" className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[1, 2].map((item) => (
              <Card key={item} className="h-72 animate-pulse bg-light-surface-container-low p-5">
                <span className="sr-only">Loading your upcoming bookings...</span>
              </Card>
            ))}
          </div>
        )}

        {!bookingsLoading && bookingsError && (
          <div
            role="alert"
            className="flex flex-col items-start justify-between gap-4 rounded-lg border border-light-error bg-light-error-container p-6 text-light-on-error-container sm:flex-row sm:items-center"
          >
            <div>
              <p className="font-title text-title-md">Unable to load your upcoming bookings</p>
              <p className="font-body text-body-md">{bookingsError}</p>
            </div>
            <button
              type="button"
              onClick={() => void loadUpcomingBookings()}
              className="rounded-md bg-light-primary px-4 py-2 font-label text-label-md text-light-on-primary transition-colors hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
            >
              Retry
            </button>
          </div>
        )}

        {!bookingsLoading && !bookingsError && upcomingBookedEvents.length === 0 && (
          <Card variant="elevated" className="space-y-4 border-light-outline-variant p-6 text-center sm:p-10">
            <span
              className="material-symbols-outlined text-display-md text-light-primary"
              aria-hidden="true"
            >
              confirmation_number
            </span>
            <Typography variant="display" as="h3" className="text-3xl">
              {selectedCity !== "all" && totalUserUpcomingCount > 0
                ? `No upcoming bookings in ${selectedCity}`
                : "No upcoming bookings yet"}
            </Typography>
            <Typography variant="body" className="mx-auto max-w-lg text-light-on-surface-variant">
              {selectedCity !== "all" && totalUserUpcomingCount > 0
                ? `You have confirmed upcoming bookings in other cities. Switch the city selector to All Cities or discover new events in ${selectedCity}.`
                : "Reserve seats for concerts, theater productions, summits, or sports showcases and your confirmed upcoming schedule will appear right here."}
            </Typography>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <a
                href="#featured-trending"
                className="inline-flex items-center justify-center rounded-md bg-light-primary px-5 py-2.5 font-label text-label-md text-light-on-primary transition-colors hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
              >
                Explore Featured Events
              </a>
              <Link
                to="/categories"
                className="inline-flex items-center justify-center rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-5 py-2.5 font-label text-label-md text-light-on-surface transition-colors hover:bg-light-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-light-primary"
              >
                Browse by Category
              </Link>
            </div>
          </Card>
        )}

        {!bookingsLoading && !bookingsError && upcomingBookedEvents.length > 0 && (
          <div className="grid grid-cols-1 items-stretch gap-6 md:grid-cols-2 lg:grid-cols-4">
            {upcomingBookedEvents.map((booked) => {
              const { event } = booked;
              return (
                <Card
                  key={event.id}
                  variant="interactive"
                  className="group flex h-full flex-col justify-between overflow-hidden border-light-outline-variant bg-light-surface-container-lowest shadow-sm"
                >
                  <Link
                    to={`/events/${event.id}`}
                    className="flex flex-1 flex-col focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-light-primary"
                  >
                    <div className="relative overflow-hidden">
                      <img
                        src={getEventImageUrl(booked.category, booked.imageUrl)}
                        alt={event.title}
                        className="aspect-[16/9] w-full object-cover transition-transform duration-card-lift ease-card-lift group-hover:scale-105 md:aspect-auto md:h-44"
                      />
                      <div className="absolute left-3 top-3 flex items-center gap-2">
                        <StatusBadge status="CONFIRMED" />
                      </div>
                      <span className="absolute right-3 top-3 rounded-full bg-brand-ink/85 px-2.5 py-1 font-mono text-xs text-on-brand-ink">
                        {event.event_code}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col gap-1.5 p-4">
                      <span className="font-mono text-mono-md tabular-nums text-light-primary">
                        {formatEventDateTime(event.event_date)}
                      </span>
                      <h3 className="font-headline text-title-md leading-snug text-light-on-surface group-hover:text-light-primary">
                        {event.title}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {event.venue_name}, {event.city}
                      </p>
                      <p className="pt-1 font-label text-label-sm text-light-on-surface">
                        {booked.ticketCount} {booked.ticketCount === 1 ? "ticket" : "tickets"} booked
                        {booked.bookingCount > 1 ? ` · ${booked.bookingCount} bookings` : ""}
                      </p>
                      {booked.tierNames.length > 0 && (
                        <p className="font-body text-xs text-light-on-surface-variant">
                          Tiers: {booked.tierNames.join(", ")}
                        </p>
                      )}
                    </div>
                  </Link>

                  <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-light-outline-variant bg-light-surface-container-low px-4 py-3">
                    <div className="flex flex-col">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Confirmed Total
                      </span>
                      <span className="font-mono text-mono-md tabular-nums text-light-on-surface">
                        {formatINR(booked.totalBookedPaise)}
                      </span>
                    </div>

                    <Link
                      to={`/events/${event.id}`}
                      className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-light-primary px-3.5 py-1.5 font-label text-label-md text-light-on-primary transition-colors duration-state-change hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                    >
                      View Event Details
                    </Link>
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
