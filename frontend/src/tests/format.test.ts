import { describe, expect, it } from "vitest";
import { normalizeDoorsOpenTime } from "../utils/events";
import {
  canCancelBooking,
  formatINR,
  isEventBookable,
  paiseToRupeesInput,
  rupeesToPaise,
} from "../utils/format";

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

describe("rupeesToPaise and paiseToRupeesInput", () => {
  it("converts valid INR strings to integer paise cleanly", () => {
    expect(rupeesToPaise("0")).toBe(0);
    expect(rupeesToPaise("1250")).toBe(125000);
    expect(rupeesToPaise("1250.50")).toBe(125050);
    expect(rupeesToPaise("19.99")).toBe(1999);
    expect(rupeesToPaise("-10")).toBeNull();
    expect(rupeesToPaise("12.345")).toBeNull();
    expect(rupeesToPaise("")).toBeNull();
  });

  it("formats paise back to rupee form input strings", () => {
    expect(paiseToRupeesInput(125000)).toBe("1250");
    expect(paiseToRupeesInput(125050)).toBe("1250.50");
  });
});

describe("normalizeDoorsOpenTime", () => {
  it("normalizes HH:MM, preserves HH:MM:SS, handles empty, and rejects invalid times", () => {
    expect(normalizeDoorsOpenTime("")).toEqual({ value: null });
    expect(normalizeDoorsOpenTime("   ")).toEqual({ value: null });
    expect(normalizeDoorsOpenTime("18:45")).toEqual({ value: "18:45:00" });
    expect(normalizeDoorsOpenTime("09:05:30")).toEqual({ value: "09:05:30" });
    expect(normalizeDoorsOpenTime("25:00").error).toBeTruthy();
    expect(normalizeDoorsOpenTime("18:99").error).toBeTruthy();
    expect(normalizeDoorsOpenTime("abc").error).toBeTruthy();
  });
});
