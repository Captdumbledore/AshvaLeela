import { describe, expect, it } from "vitest";
import { canCancelBooking, formatINR, isEventBookable } from "../utils/format";

describe("formatINR", () => {
  it("formats whole-rupee paise amounts in en-IN grouping without trailing decimals", () => {
    expect(formatINR(0)).toBe("₹0");
    expect(formatINR(68000)).toBe("₹680");
    expect(formatINR(125000)).toBe("₹1,250");
    expect(formatINR(14268000)).toBe("₹1,42,680");
  });

  it("preserves two decimal places when paise are non-zero", () => {
    expect(formatINR(125050)).toBe("₹1,250.50");
    expect(formatINR(105)).toBe("₹1.05");
  });
});

describe("isEventBookable", () => {
  const now = new Date("2026-12-12T10:00:00Z");
  const futureDate = "2026-12-18T19:30:00+05:30";
  const pastDate = "2026-12-10T19:30:00Z";

  it("allows ON_SALE and SELLING_FAST future events", () => {
    expect(isEventBookable("ON_SALE", futureDate, now)).toBe(true);
    expect(isEventBookable("SELLING_FAST", futureDate, now)).toBe(true);
  });

  it("blocks CANCELLED, DRAFT, SOLD_OUT, and past events", () => {
    expect(isEventBookable("CANCELLED", futureDate, now)).toBe(false);
    expect(isEventBookable("DRAFT", futureDate, now)).toBe(false);
    expect(isEventBookable("SOLD_OUT", futureDate, now)).toBe(false);
    expect(isEventBookable("ON_SALE", pastDate, now)).toBe(false);
  });
});

describe("canCancelBooking", () => {
  const now = new Date("2026-12-12T10:00:00Z");

  it("permits cancelling CONFIRMED bookings strictly before timezone-aware event_date", () => {
    expect(canCancelBooking("CONFIRMED", "2026-12-12T16:00:00+05:30", now)).toBe(true);
    expect(canCancelBooking("CONFIRMED", "2026-12-12T15:30:00+05:30", now)).toBe(false);
    expect(canCancelBooking("CONFIRMED", "2026-12-11T10:00:00Z", now)).toBe(false);
  });

  it("rejects cancellation for non-CONFIRMED bookings", () => {
    expect(canCancelBooking("CANCELLED", "2026-12-20T10:00:00Z", now)).toBe(false);
  });
});
