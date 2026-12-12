/**
 * Formats an integer paise amount as an Indian Rupee (INR) display string.
 * Whole rupee amounts omit decimals (e.g., ₹1,250); fractional paise keep two decimals (e.g., ₹1,250.50).
 */
export function formatINR(paise: number): string {
  const rounded = Math.round(paise);
  const sign = rounded < 0 ? "-" : "";
  const abs = Math.abs(rounded);
  const hasFraction = abs % 100 !== 0;
  const rupees = abs / 100;

  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(rupees);

  return `${sign}₹${formatted}`;
}

/**
 * Determines whether an event is eligible for customer booking in the UI.
 * CANCELLED, DRAFT, SOLD_OUT, and past events are never bookable.
 */
export function isEventBookable(
  status: string,
  eventDateIso: string,
  now: Date = new Date()
): boolean {
  if (status !== "ON_SALE" && status !== "SELLING_FAST") {
    return false;
  }
  const eventTimestamp = new Date(eventDateIso).getTime();
  if (Number.isNaN(eventTimestamp)) {
    return false;
  }
  return eventTimestamp > now.getTime();
}

/**
 * UX helper to check whether a booking can still be cancelled before the event starts.
 * Backend validation remains authoritative.
 */
export function canCancelBooking(
  bookingStatus: string,
  eventDateIso: string,
  now: Date = new Date()
): boolean {
  if (bookingStatus !== "CONFIRMED") {
    return false;
  }
  const eventTimestamp = new Date(eventDateIso).getTime();
  if (Number.isNaN(eventTimestamp)) {
    return false;
  }
  return now.getTime() < eventTimestamp;
}

/**
 * Parses an INR rupee form input (e.g. "1250" or "1250.50") into non-negative integer paise.
 * Returns null if invalid or more than two fractional decimal places are provided.
 */
export function rupeesToPaise(input: string): number | null {
  const cleaned = input.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value)) {
    return null;
  }
  return Math.round(value * 100);
}

/**
 * Formats integer paise back into a clean rupee string for numeric form inputs.
 */
export function paiseToRupeesInput(paise: number): string {
  if (paise % 100 === 0) {
    return String(paise / 100);
  }
  return (paise / 100).toFixed(2);
}

/**
 * Derives 1–2 uppercase initials from a user's full name for avatar monograms.
 */
export function getUserInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return "AL";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Maps verified backend account roles to human-readable labels for profile presentation.
 */
export function formatAccountRole(role: string): string {
  return role === "ADMIN" ? "Administrator" : "Member";
}

/**
 * Formats an ISO account creation timestamp as a readable membership date.
 */
export function formatMemberSince(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}
