import type { EventCategory, EventSortOption } from "../api/types";

export const CATEGORY_LABELS: Record<EventCategory, string> = {
  LIVE_MUSIC: "Live Music",
  THEATER_ARTS: "Theater & Arts",
  CONFERENCES: "Conferences",
  SPORTS: "Sports",
};

export const CATEGORY_ICONS: Record<EventCategory, string> = {
  LIVE_MUSIC: "music_note",
  THEATER_ARTS: "theater_comedy",
  CONFERENCES: "mic",
  SPORTS: "sports_tennis",
};

export const CATEGORY_LIST: Array<{ value: EventCategory; label: string; icon: string }> = [
  { value: "LIVE_MUSIC", label: CATEGORY_LABELS.LIVE_MUSIC, icon: CATEGORY_ICONS.LIVE_MUSIC },
  { value: "THEATER_ARTS", label: CATEGORY_LABELS.THEATER_ARTS, icon: CATEGORY_ICONS.THEATER_ARTS },
  { value: "CONFERENCES", label: CATEGORY_LABELS.CONFERENCES, icon: CATEGORY_ICONS.CONFERENCES },
  { value: "SPORTS", label: CATEGORY_LABELS.SPORTS, icon: CATEGORY_ICONS.SPORTS },
];

export const SORT_OPTIONS: Array<{ value: EventSortOption; label: string }> = [
  { value: "trending", label: "Trending" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "seats_asc", label: "Fewest Seats Left" },
];

export const DEFAULT_CITIES: readonly string[] = [
  "Mumbai",
  "Bengaluru",
  "New Delhi",
  "Kochi",
  "Thiruvananthapuram",
  "Kozhikode",
  "Thrissur",
  "Kollam",
  "Palakkad",
  "Chennai",
  "Hyderabad",
  "Pune",
  "Ahmedabad",
  "Jaipur",
  "Goa",
  "Kolkata",
  "Lucknow",
  "Chandigarh",
  "Indore",
  "Coimbatore",
  "Mysuru",
  "Visakhapatnam",
  "Bhubaneswar",
  "Dubai",
  "New York",
];

export interface CityOption {
  value: string;
  label: string;
}

const CANONICAL_CITY_BY_KEY = new Map<string, string>(
  DEFAULT_CITIES.map((city) => [city.toLowerCase(), city])
);

export function mergeUniqueCityNames(
  existing: readonly string[],
  incoming: Iterable<string>
): string[] {
  const byKey = new Map<string, string>();
  for (const raw of existing) {
    const cleaned = raw.trim();
    const key = cleaned.toLowerCase();
    if (!cleaned || key === "all" || key === "all cities") {
      continue;
    }
    byKey.set(key, CANONICAL_CITY_BY_KEY.get(key) ?? cleaned);
  }

  let added = false;
  for (const raw of incoming) {
    const cleaned = raw.trim();
    const key = cleaned.toLowerCase();
    if (!cleaned || key === "all" || key === "all cities") {
      continue;
    }
    if (!byKey.has(key)) {
      byKey.set(key, CANONICAL_CITY_BY_KEY.get(key) ?? cleaned);
      added = true;
    }
  }

  if (!added) {
    return existing as string[];
  }
  return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
}

export function buildCityOptions(dynamicCities: Iterable<string> = []): CityOption[] {
  const merged = mergeUniqueCityNames(DEFAULT_CITIES, dynamicCities);
  const sorted = [...merged].sort((a, b) => a.localeCompare(b));
  return [
    { value: "all", label: "All Cities" },
    ...sorted.map((city) => ({ value: city, label: city })),
  ];
}

const DEFAULT_EVENT_IMAGES: Record<EventCategory, string> = {
  LIVE_MUSIC: "/images/event-symphony.jpg",
  THEATER_ARTS: "/images/event-dance.jpg",
  CONFERENCES: "/images/event-summit.jpg",
  SPORTS: "/images/event-tennis.jpg",
};

export function resolveEventImageSrc(imageUrl?: string | null): string | null {
  const cleaned = imageUrl?.trim();
  if (!cleaned) {
    return null;
  }
  const configuredBase = import.meta.env.VITE_API_BASE_URL;
  if (cleaned.startsWith("/uploads/") && configuredBase) {
    return `${configuredBase.replace(/\/+$/, "")}${cleaned}`;
  }
  return cleaned;
}

export function getEventImageUrl(
  category: EventCategory,
  imageUrl?: string | null
): string {
  const resolved = resolveEventImageSrc(imageUrl);
  if (resolved) {
    return resolved;
  }
  return DEFAULT_EVENT_IMAGES[category] ?? "/images/event-symphony.jpg";
}

export function formatEventDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatDoorsOpen(timeString: string | null): string | null {
  if (!timeString) {
    return null;
  }
  const [hoursStr, minsStr] = timeString.split(":");
  const hours = Number(hoursStr);
  const mins = Number(minsStr);
  if (Number.isNaN(hours) || Number.isNaN(mins)) {
    return timeString;
  }
  const period = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 || 12;
  return `${displayHour}:${String(mins).padStart(2, "0")} ${period}`;
}

export function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `al-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function toDateTimeLocalInput(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = (val: number) => String(val).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function toIsoDateTime(localValue: string): string | null {
  const cleaned = localValue.trim();
  if (!cleaned) {
    return null;
  }
  const date = new Date(cleaned);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

export function normalizeDoorsOpenTime(raw: string): {
  value: string | null;
  error?: string;
} {
  const cleaned = raw.trim();
  if (!cleaned) {
    return { value: null };
  }
  if (/^([01]\d|2[0-3]):([0-5]\d)$/.test(cleaned)) {
    return { value: `${cleaned}:00` };
  }
  if (/^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/.test(cleaned)) {
    return { value: cleaned };
  }
  return {
    value: null,
    error: "Doors open time must be in HH:MM or HH:MM:SS (24-hour) format.",
  };
}
