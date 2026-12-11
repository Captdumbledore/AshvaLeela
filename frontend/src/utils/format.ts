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
