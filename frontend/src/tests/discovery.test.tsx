import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setStoredToken } from "../api/client";
import { AppRoutes } from "../App";
import { AuthProvider } from "../auth/AuthContext";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const CUSTOMER_USER = {
  id: "cust-1",
  full_name: "Ananya Sharma",
  email: "ananya@example.com",
  phone: null,
  role: "CUSTOMER",
  created_at: "2026-12-11T10:00:00Z",
};

const CATALOG_EVENTS = [
  {
    id: "evt-1",
    event_code: "AL-2027-0001",
    title: "Symphony Under Amber Lights",
    description: "Orchestral gala in Mumbai.",
    category: "LIVE_MUSIC",
    status: "ON_SALE",
    venue_name: "NCPA Grand Theatre",
    city: "Mumbai",
    event_date: "2027-12-18T19:30:00+05:30",
    doors_open_time: "18:45:00",
    duration_minutes: 120,
    gate_info: "Gate B",
    image_url: null,
    is_featured: true,
    currency: "INR",
    min_price_paise: 150000,
    total_capacity: 100,
    total_available_seats: 42,
  },
  {
    id: "evt-2",
    event_code: "AL-2027-0002",
    title: "Cancelled Classical Night",
    description: "Cancelled showcase.",
    category: "THEATER_ARTS",
    status: "CANCELLED",
    venue_name: "Ranga Shankara",
    city: "Bengaluru",
    event_date: "2027-12-20T18:00:00+05:30",
    doors_open_time: null,
    duration_minutes: 90,
    gate_info: null,
    image_url: null,
    is_featured: true,
    currency: "INR",
    min_price_paise: 80000,
    total_capacity: 50,
    total_available_seats: 50,
  },
  {
    id: "evt-unbooked",
    event_code: "AL-2027-0099",
    title: "Unbooked Jazz Evening",
    description: "Available for discovery but not booked by Ananya.",
    category: "LIVE_MUSIC",
    status: "ON_SALE",
    venue_name: "Blue Frog",
    city: "Mumbai",
    event_date: "2027-12-24T20:00:00+05:30",
    doors_open_time: null,
    duration_minutes: 100,
    gate_info: null,
    image_url: null,
    is_featured: false,
    currency: "INR",
    min_price_paise: 95000,
    total_capacity: 80,
    total_available_seats: 30,
  },
];

const UPCOMING_BOOKINGS_RAW = [
  {
    id: "bkg-1",
    booking_ref: "AL-BKG-101",
    user_id: "cust-1",
    event_id: "evt-1",
    status: "CONFIRMED",
    total_amount_paise: 250000,
    refund_amount_paise: null,
    currency: "INR",
    qr_token: "QR-101",
    cancel_reason: null,
    cancelled_at: null,
    created_at: "2026-12-12T10:00:00Z",
    event: {
      id: "evt-1",
      event_code: "AL-2027-0001",
      title: "Symphony Under Amber Lights",
      category: "LIVE_MUSIC",
      venue_name: "NCPA Grand Theatre",
      city: "Mumbai",
      event_date: "2027-12-18T19:30:00+05:30",
      doors_open_time: "18:45:00",
      gate_info: "Gate B",
      image_url: null,
      status: "ON_SALE",
    },
    items: [
      {
        id: "bi-1",
        tier_id: "tier-vip",
        tier_name: "VIP Box",
        seat_id: "seat-a1",
        seat_code: "A1",
        quantity: 1,
        unit_price_paise: 250000,
        currency: "INR",
        is_active: true,
      },
    ],
  },
  // Duplicate booking / additional tier for the SAME event evt-1 -> must deduplicate to 1 card
  {
    id: "bkg-2",
    booking_ref: "AL-BKG-102",
    user_id: "cust-1",
    event_id: "evt-1",
    status: "CONFIRMED",
    total_amount_paise: 300000,
    refund_amount_paise: null,
    currency: "INR",
    qr_token: "QR-102",
    cancel_reason: null,
    cancelled_at: null,
    created_at: "2026-12-12T11:00:00Z",
    event: {
      id: "evt-1",
      event_code: "AL-2027-0001",
      title: "Symphony Under Amber Lights",
      category: "LIVE_MUSIC",
      venue_name: "NCPA Grand Theatre",
      city: "Mumbai",
      event_date: "2027-12-18T19:30:00+05:30",
      doors_open_time: "18:45:00",
      gate_info: "Gate B",
      image_url: null,
      status: "ON_SALE",
    },
    items: [
      {
        id: "bi-2",
        tier_id: "tier-ga",
        tier_name: "Balcony GA",
        seat_id: null,
        seat_code: null,
        quantity: 2,
        unit_price_paise: 150000,
        currency: "INR",
        is_active: true,
      },
    ],
  },
  // Cancelled booking -> must NOT appear in Discover Upcoming Events
  {
    id: "bkg-cancelled",
    booking_ref: "AL-BKG-103",
    user_id: "cust-1",
    event_id: "evt-cancel-booked",
    status: "CANCELLED",
    total_amount_paise: 100000,
    refund_amount_paise: 100000,
    currency: "INR",
    qr_token: "QR-103",
    cancel_reason: "Schedule change",
    cancelled_at: "2026-12-12T12:00:00Z",
    created_at: "2026-12-11T12:00:00Z",
    event: {
      id: "evt-cancel-booked",
      event_code: "AL-2027-0005",
      title: "Cancelled Booking Opera",
      category: "THEATER_ARTS",
      venue_name: "Jamshed Bhabha",
      city: "Mumbai",
      event_date: "2027-12-28T19:00:00+05:30",
      doors_open_time: null,
      gate_info: null,
      image_url: null,
      status: "ON_SALE",
    },
    items: [
      {
        id: "bi-3",
        tier_id: "tier-op",
        tier_name: "Stalls",
        seat_id: null,
        seat_code: null,
        quantity: 1,
        unit_price_paise: 100000,
        currency: "INR",
        is_active: false,
      },
    ],
  },
  // Past event booking -> must NOT appear in Discover Upcoming Events
  {
    id: "bkg-past",
    booking_ref: "AL-BKG-104",
    user_id: "cust-1",
    event_id: "evt-past",
    status: "CONFIRMED",
    total_amount_paise: 120000,
    refund_amount_paise: null,
    currency: "INR",
    qr_token: "QR-104",
    cancel_reason: null,
    cancelled_at: null,
    created_at: "2020-01-01T10:00:00Z",
    event: {
      id: "evt-past",
      event_code: "AL-2020-0001",
      title: "Past Monsoon Concert",
      category: "LIVE_MUSIC",
      venue_name: "Shanmukhananda Hall",
      city: "Mumbai",
      event_date: "2020-01-10T19:00:00+05:30",
      doors_open_time: null,
      gate_info: null,
      image_url: null,
      status: "ON_SALE",
    },
    items: [
      {
        id: "bi-4",
        tier_id: "tier-past",
        tier_name: "General",
        seat_id: null,
        seat_code: null,
        quantity: 1,
        unit_price_paise: 120000,
        currency: "INR",
        is_active: true,
      },
    ],
  },
  // Another user's booking -> defense-in-depth must exclude even if returned
  {
    id: "bkg-other-user",
    booking_ref: "AL-BKG-999",
    user_id: "cust-other",
    event_id: "evt-other",
    status: "CONFIRMED",
    total_amount_paise: 50000,
    refund_amount_paise: null,
    currency: "INR",
    qr_token: "QR-999",
    cancel_reason: null,
    cancelled_at: null,
    created_at: "2026-12-12T12:00:00Z",
    event: {
      id: "evt-other",
      event_code: "AL-2027-0999",
      title: "Private Summit Belonging To Another User",
      category: "CONFERENCES",
      venue_name: "JW Marriott",
      city: "Mumbai",
      event_date: "2027-12-29T10:00:00+05:30",
      doors_open_time: null,
      gate_info: null,
      image_url: null,
      status: "ON_SALE",
    },
    items: [
      {
        id: "bi-5",
        tier_id: "tier-other",
        tier_name: "Standard",
        seat_id: null,
        seat_code: null,
        quantity: 1,
        unit_price_paise: 50000,
        currency: "INR",
        is_active: true,
      },
    ],
  },
  // Event cancelled by organizer -> must NOT appear in Upcoming Events even if status is CONFIRMED
  {
    id: "bkg-ev-cancelled",
    booking_ref: "AL-BKG-777",
    user_id: "cust-1",
    event_id: "evt-ev-cancelled",
    status: "CONFIRMED",
    total_amount_paise: 100000,
    refund_amount_paise: null,
    currency: "INR",
    qr_token: "QR-777",
    cancel_reason: null,
    cancelled_at: null,
    created_at: "2026-12-12T12:00:00Z",
    event: {
      id: "evt-ev-cancelled",
      event_code: "AL-2027-0777",
      title: "Admin Cancelled Gala",
      category: "THEATER_ARTS",
      venue_name: "NCPA",
      city: "Mumbai",
      event_date: "2027-12-30T19:00:00+05:30",
      doors_open_time: null,
      gate_info: null,
      image_url: null,
      status: "CANCELLED",
    },
    items: [
      {
        id: "bi-77",
        tier_id: "tier-77",
        tier_name: "Stalls",
        seat_id: null,
        seat_code: null,
        quantity: 1,
        unit_price_paise: 100000,
        currency: "INR",
        is_active: true,
      },
    ],
  },
];

function renderDiscovery() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Event Discovery & Booked Upcoming Events flow", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("cust-jwt");
    vi.restoreAllMocks();
  });

  it("shows only deduplicated confirmed future bookings in Upcoming Events and excludes cancelled, past, other-user, and unbooked events", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        return jsonResponse({ items: UPCOMING_BOOKINGS_RAW, total: UPCOMING_BOOKINGS_RAW.length });
      }
      return jsonResponse({ items: CATALOG_EVENTS, total: CATALOG_EVENTS.length });
    });

    renderDiscovery();

    const upcoming = await screen.findByRole("region", { name: "Upcoming Events" });
    expect(await within(upcoming).findByText("Symphony Under Amber Lights")).toBeInTheDocument();
    // Deduplicated to a single card even with 2 bookings/tiers
    expect(within(upcoming).getAllByText("Symphony Under Amber Lights")).toHaveLength(1);
    expect(within(upcoming).getByText(/3 tickets booked/i)).toBeInTheDocument();
    expect(within(upcoming).getByText(/2 bookings/i)).toBeInTheDocument();
    expect(within(upcoming).getByText(/VIP Box, Balcony GA/i)).toBeInTheDocument();
    expect(within(upcoming).getByText(/₹5,500/)).toBeInTheDocument();

    const detailLink = within(upcoming).getByRole("link", { name: /View Event Details/i });
    expect(detailLink).toHaveAttribute("href", "/events/evt-1");

    // Excluded from Upcoming Events: unbooked, cancelled, past, and another user's bookings
    expect(within(upcoming).queryByText("Unbooked Jazz Evening")).not.toBeInTheDocument();
    expect(within(upcoming).queryByText("Cancelled Booking Opera")).not.toBeInTheDocument();
    expect(within(upcoming).queryByText("Past Monsoon Concert")).not.toBeInTheDocument();
    expect(
      within(upcoming).queryByText("Private Summit Belonging To Another User"),
    ).not.toBeInTheDocument();
    expect(within(upcoming).queryByText("Admin Cancelled Gala")).not.toBeInTheDocument();

    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes("/api/bookings/me?filter=upcoming")),
    ).toBe(true);

    // Featured & Trending continues showing catalog events for discovery without active booking CTA on CANCELLED
    const spotlight = screen.getByRole("region", { name: "Featured & Trending" });
    expect(within(spotlight).getByText("Cancelled Classical Night")).toBeInTheDocument();
    expect(within(spotlight).getByRole("link", { name: "View Details" })).toHaveAttribute(
      "href",
      "/events/evt-2",
    );
  });

  it("shows encouraging empty state in Upcoming Events when user has no active upcoming bookings", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        // Only cancelled + past bookings exist -> none upcoming
        return jsonResponse({
          items: [UPCOMING_BOOKINGS_RAW[2], UPCOMING_BOOKINGS_RAW[3]],
          total: 2,
        });
      }
      return jsonResponse({ items: CATALOG_EVENTS, total: CATALOG_EVENTS.length });
    });

    renderDiscovery();

    const upcoming = await screen.findByRole("region", { name: "Upcoming Events" });
    expect(
      await within(upcoming).findByRole("heading", { name: /No upcoming bookings yet/i }),
    ).toBeInTheDocument();
    expect(within(upcoming).getByRole("link", { name: /Browse by Category/i })).toHaveAttribute(
      "href",
      "/categories",
    );
    expect(within(upcoming).queryByText("Symphony Under Amber Lights")).not.toBeInTheDocument();
  });

  it("supports catalog keyword search and city filter while keeping independent error retry for upcoming bookings", async () => {
    const user = userEvent.setup();
    let bookingsFailOnce = true;

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        if (bookingsFailOnce) {
          bookingsFailOnce = false;
          return jsonResponse({ detail: "Unable to fetch bookings", code: "ERROR" }, 500);
        }
        return jsonResponse({ items: [UPCOMING_BOOKINGS_RAW[0]], total: 1 });
      }
      if (url.includes("/api/events/search")) {
        return jsonResponse({ items: [CATALOG_EVENTS[0]], total: 1 });
      }
      return jsonResponse({ items: CATALOG_EVENTS, total: CATALOG_EVENTS.length });
    });

    renderDiscovery();

    const upcoming = await screen.findByRole("region", { name: "Upcoming Events" });
    expect(await within(upcoming).findByRole("alert")).toHaveTextContent("Unable to fetch bookings");

    await user.click(within(upcoming).getByRole("button", { name: "Retry" }));
    expect(await within(upcoming).findByText("Symphony Under Amber Lights")).toBeInTheDocument();

    // Keyword search queries /api/events/search for catalog discovery
    await user.type(screen.getByLabelText("Search events"), "Symphony");
    await user.click(screen.getByRole("button", { name: "Submit search" }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => String(url).includes("/api/events/search") && String(url).includes("q=Symphony"),
        ),
      ).toBe(true),
    );

    // Header city filter triggers catalog reload and updates booked events by city
    await user.selectOptions(screen.getByLabelText("Select city"), "Bengaluru");
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes("city=Bengaluru")),
      ).toBe(true),
    );
    expect(
      await within(upcoming).findByRole("heading", { name: /No upcoming bookings in Bengaluru/i }),
    ).toBeInTheDocument();
  });
});
