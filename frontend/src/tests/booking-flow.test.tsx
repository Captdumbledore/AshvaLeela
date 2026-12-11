import { render, screen, waitFor } from "@testing-library/react";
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

const EVENT_DETAIL = {
  id: "evt-1",
  event_code: "AL-2027-0001",
  title: "Symphony Under Amber Lights",
  description: "Full Philharmonic evening.",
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
  min_price_paise: 100000,
  total_capacity: 52,
  total_available_seats: 11,
  tiers: [
    {
      id: "tier-vip",
      event_id: "evt-1",
      name: "VIP Box",
      description: "Front assigned seating",
      price_paise: 250000,
      currency: "INR",
      is_assigned_seating: true,
      total_capacity: 2,
      available_seats: 1,
    },
    {
      id: "tier-ga",
      event_id: "evt-1",
      name: "General Standing",
      description: "Main floor admission",
      price_paise: 100000,
      currency: "INR",
      is_assigned_seating: false,
      total_capacity: 50,
      available_seats: 10,
    },
  ],
};

const SEAT_MAP = {
  event_id: "evt-1",
  event_code: "AL-2027-0001",
  title: "Symphony Under Amber Lights",
  status: "ON_SALE",
  currency: "INR",
  tiers: EVENT_DETAIL.tiers,
  seats: [
    {
      id: "seat-a1",
      event_id: "evt-1",
      tier_id: "tier-vip",
      tier_name: "VIP Box",
      price_paise: 250000,
      currency: "INR",
      row_label: "A",
      seat_number: 1,
      seat_code: "A1",
      status: "AVAILABLE",
    },
    {
      id: "seat-a2",
      event_id: "evt-1",
      tier_id: "tier-vip",
      tier_name: "VIP Box",
      price_paise: 250000,
      currency: "INR",
      row_label: "A",
      seat_number: 2,
      seat_code: "A2",
      status: "BOOKED",
    },
  ],
};

function renderEventPage(eventId = "evt-1") {
  return render(
    <MemoryRouter initialEntries={[`/events/${eventId}`]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Event details, seat selection, and booking flow", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("cust-jwt");
    vi.restoreAllMocks();
  });

  it("blocks booking UI for CANCELLED events and omits payment/timer fields", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(jsonResponse({ ...EVENT_DETAIL, status: "CANCELLED" }))
      .mockResolvedValueOnce(jsonResponse({ ...SEAT_MAP, status: "CANCELLED" }));

    renderEventPage();

    expect(
      await screen.findByText(/This event has been cancelled\. Ticket booking is closed\./i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm Booking/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/card number/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/hold timer/i)).not.toBeInTheDocument();
  });

  it("reuses Idempotency-Key for retries of the same payload, rotates on selection change, and navigates on success", async () => {
    const user = userEvent.setup();
    const bookingResponse = {
      id: "bkg-1",
      booking_ref: "AL-BKG-0001",
      user_id: "cust-1",
      event_id: "evt-1",
      status: "CONFIRMED",
      total_amount_paise: 450000,
      refund_amount_paise: null,
      currency: "INR",
      qr_token: "QR-AL-BKG-0001",
      cancel_reason: null,
      cancelled_at: null,
      created_at: "2026-12-12T00:10:00Z",
      event: {
        id: "evt-1",
        event_code: "AL-2027-0001",
        title: "Symphony Under Amber Lights",
        venue_name: "NCPA Grand Theatre",
        city: "Mumbai",
        event_date: "2027-12-18T19:30:00+05:30",
        doors_open_time: "18:45:00",
        gate_info: "Gate B",
        status: "ON_SALE",
      },
      items: [
        {
          id: "item-1",
          tier_id: "tier-vip",
          tier_name: "VIP Box",
          seat_id: "seat-a1",
          seat_code: "A1",
          quantity: 1,
          unit_price_paise: 250000,
          currency: "INR",
          is_active: true,
        },
        {
          id: "item-2",
          tier_id: "tier-ga",
          tier_name: "General Standing",
          seat_id: null,
          seat_code: null,
          quantity: 2,
          unit_price_paise: 100000,
          currency: "INR",
          is_active: true,
        },
      ],
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(jsonResponse(EVENT_DETAIL))
      .mockResolvedValueOnce(jsonResponse(SEAT_MAP))
      // 1st submit fails transiently (500)
      .mockResolvedValueOnce(jsonResponse({ detail: "Temporary error", code: "SERVER_ERROR" }, 500))
      // 2nd submit (same selection -> same Idempotency-Key) hits 409 and reloads inventory
      .mockResolvedValueOnce(jsonResponse({ detail: "Seat A1 unavailable", code: "SEAT_UNAVAILABLE" }, 409))
      .mockResolvedValueOnce(jsonResponse(EVENT_DETAIL))
      .mockResolvedValueOnce(jsonResponse(SEAT_MAP))
      // 3rd submit after changing GA qty -> new Idempotency-Key -> 201 Created
      .mockResolvedValueOnce(jsonResponse(bookingResponse, 201))
      .mockResolvedValueOnce(jsonResponse(bookingResponse));

    renderEventPage();

    expect(await screen.findByText("Symphony Under Amber Lights")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Seat A2/i })).toBeDisabled();

    // Select Seat A1 (₹2,500) + 1 GA ticket (₹1,000) => ₹3,500
    await user.click(screen.getByRole("button", { name: /Seat A1/i }));
    await user.click(screen.getByRole("button", { name: /Increase General Standing/i }));
    expect(screen.getByTestId("booking-total")).toHaveTextContent("₹3,500");

    // 1st attempt -> 500 error
    await user.click(screen.getByRole("button", { name: /Confirm Booking/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Temporary error");

    // 2nd attempt (exact same payload -> must reuse same Idempotency-Key)
    await user.click(screen.getByRole("button", { name: /Confirm Booking/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Seat A1 unavailable");

    // Change GA quantity to 2 (₹2,500 + ₹2,000 = ₹4,500 -> new Idempotency-Key)
    await user.click(screen.getByRole("button", { name: /Increase General Standing/i }));
    expect(screen.getByTestId("booking-total")).toHaveTextContent("₹4,500");

    await user.click(screen.getByRole("button", { name: /Confirm Booking/i }));

    await waitFor(() => expect(screen.getByText(/REF #AL-BKG-0001/)).toBeInTheDocument());
    expect(screen.getByText(/QR-AL-BKG-0001/)).toBeInTheDocument();

    const bookCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/book"));
    expect(bookCalls).toHaveLength(3);
    const key1 = (bookCalls[0][1]?.headers as Headers).get("Idempotency-Key");
    const key2 = (bookCalls[1][1]?.headers as Headers).get("Idempotency-Key");
    const key3 = (bookCalls[2][1]?.headers as Headers).get("Idempotency-Key");
    expect(key1).toBeTruthy();
    expect(key2).toBe(key1);
    expect(key3).toBeTruthy();
    expect(key3).not.toBe(key1);
  });

  it("preserves page and visible alert during 409 refresh, clears key on IDEMPOTENCY_KEY_CONFLICT, and renders duration & legend", async () => {
    const user = userEvent.setup();

    let resolveRefresh!: (value: Response) => void;
    const emptyAssignedTierEvent = {
      ...EVENT_DETAIL,
      tiers: [
        ...EVENT_DETAIL.tiers,
        {
          id: "tier-empty",
          event_id: "evt-1",
          name: "Balcony Pending",
          description: "Assigned tier awaiting seat map",
          price_paise: 180000,
          currency: "INR",
          is_assigned_seating: true,
          total_capacity: 10,
          available_seats: 10,
        },
      ],
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(jsonResponse(emptyAssignedTierEvent))
      .mockResolvedValueOnce(jsonResponse(SEAT_MAP))
      // 1st booking fails with IDEMPOTENCY_KEY_CONFLICT -> triggers background refresh
      .mockResolvedValueOnce(
        jsonResponse(
          { detail: "Idempotency key reused with different payload.", code: "IDEMPOTENCY_KEY_CONFLICT" },
          409,
        ),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveRefresh = resolve;
          }),
      )
      .mockResolvedValueOnce(jsonResponse(SEAT_MAP))
      // 2nd booking retries same payload and must use a NEW Idempotency-Key
      .mockResolvedValueOnce(jsonResponse({ detail: "Retry failed", code: "ERROR" }, 500));

    renderEventPage();

    expect(await screen.findByText("Symphony Under Amber Lights")).toBeInTheDocument();
    expect(screen.getByText(/120 mins/i)).toBeInTheDocument();
    expect(screen.getAllByText("Available").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Selected").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText(/No individual seats are configured for this tier yet\./i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Seat A1/i }));
    await user.click(screen.getByRole("button", { name: /Confirm Booking/i }));

    // While 409 background refresh is still pending, page title and error alert stay visible (no full-page loader)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Idempotency key reused with different payload.",
    );
    expect(screen.getByText("Symphony Under Amber Lights")).toBeInTheDocument();
    expect(screen.queryByText(/Loading event and seat availability/i)).not.toBeInTheDocument();

    resolveRefresh(jsonResponse(emptyAssignedTierEvent));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(6));

    // Retry with same seat selection must generate a fresh key after IDEMPOTENCY_KEY_CONFLICT
    await user.click(screen.getByRole("button", { name: /Confirm Booking/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(7));

    const bookCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/book"));
    expect(bookCalls).toHaveLength(2);
    const conflictKey = (bookCalls[0][1]?.headers as Headers).get("Idempotency-Key");
    const recoveryKey = (bookCalls[1][1]?.headers as Headers).get("Idempotency-Key");
    expect(conflictKey).toBeTruthy();
    expect(recoveryKey).toBeTruthy();
    expect(recoveryKey).not.toBe(conflictKey);
  });

  it("ignores stale EventDetailsPage responses when route event id changes", async () => {
    const user = userEvent.setup();
    const { Link } = await import("react-router-dom");

    let resolveEvt1Detail!: (value: Response) => void;
    let resolveEvt1Seats!: (value: Response) => void;

    const evt2Detail = {
      ...EVENT_DETAIL,
      id: "evt-2",
      event_code: "AL-2027-0002",
      title: "Fresh Target Event",
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      // evt-1 slow requests
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveEvt1Detail = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveEvt1Seats = resolve;
          }),
      )
      // evt-2 fast requests
      .mockResolvedValueOnce(jsonResponse(evt2Detail))
      .mockResolvedValueOnce(jsonResponse({ ...SEAT_MAP, event_id: "evt-2", seats: [] }));

    render(
      <MemoryRouter initialEntries={["/events/evt-1"]}>
        <AuthProvider>
          <Link to="/events/evt-2">Switch Event</Link>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Loading event and seat availability/i)).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Switch Event" }));
    expect(await screen.findByText("Fresh Target Event")).toBeInTheDocument();

    resolveEvt1Detail(jsonResponse(EVENT_DETAIL));
    resolveEvt1Seats(jsonResponse(SEAT_MAP));
    await waitFor(() =>
      expect(screen.queryByText("Symphony Under Amber Lights")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Fresh Target Event")).toBeInTheDocument();
  });
});
