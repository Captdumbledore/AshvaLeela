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

const UPCOMING_BOOKING = {
  id: "bkg-up",
  booking_ref: "AL-BKG-1001",
  user_id: "cust-1",
  event_id: "evt-1",
  status: "CONFIRMED",
  total_amount_paise: 250000,
  refund_amount_paise: null,
  currency: "INR",
  qr_token: "QR-AL-1001",
  cancel_reason: null,
  cancelled_at: null,
  created_at: "2026-12-12T00:00:00Z",
  event: {
    id: "evt-1",
    event_code: "AL-2027-0001",
    title: "Future Symphony",
    venue_name: "NCPA",
    city: "Mumbai",
    event_date: "2027-12-25T19:30:00+05:30",
    doors_open_time: "18:45:00",
    gate_info: "Gate B",
    status: "ON_SALE",
  },
  items: [
    {
      id: "bi-1",
      tier_id: "tier-1",
      tier_name: "VIP",
      seat_id: "seat-1",
      seat_code: "A1",
      quantity: 1,
      unit_price_paise: 250000,
      currency: "INR",
      is_active: true,
    },
  ],
};

const PAST_CONFIRMED_BOOKING = {
  ...UPCOMING_BOOKING,
  id: "bkg-past",
  booking_ref: "AL-BKG-0999",
  event: {
    ...UPCOMING_BOOKING.event,
    id: "evt-past",
    title: "Past Concert",
    event_date: "2020-01-10T19:30:00Z",
  },
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Booking History and Cancellation flow", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("cust-jwt");
    vi.restoreAllMocks();
  });

  it("shows cancellation action only for future CONFIRMED bookings and completes modal cancellation", async () => {
    const user = userEvent.setup();
    const cancelledBooking = {
      ...UPCOMING_BOOKING,
      status: "CANCELLED",
      refund_amount_paise: 250000,
      cancel_reason: "Travel change",
      cancelled_at: "2026-12-12T01:00:00Z",
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(
        jsonResponse({ items: [UPCOMING_BOOKING, PAST_CONFIRMED_BOOKING], total: 2 }),
      )
      .mockResolvedValueOnce(jsonResponse(cancelledBooking))
      .mockResolvedValueOnce(jsonResponse({ items: [cancelledBooking], total: 1 }));

    renderAt("/bookings");

    expect(await screen.findByText("Future Symphony")).toBeInTheDocument();
    expect(screen.getByText("Past Concert")).toBeInTheDocument();
    // Only 1 Cancel Booking button (for the future confirmed booking, not the past one)
    const cancelButtons = screen.getAllByRole("button", { name: "Cancel Booking" });
    expect(cancelButtons).toHaveLength(1);

    await user.click(cancelButtons[0]);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Reason/i), "Travel change");
    await user.click(screen.getByRole("button", { name: "Confirm Cancellation" }));

    await waitFor(() => expect(screen.getByText(/Refund recorded: ₹2,500/)).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Cancelled" }));
    await waitFor(() =>
      expect(String(fetchMock.mock.calls[3][0])).toContain("/api/bookings/me?filter=cancelled"),
    );
  });

  it("renders BookingDetailPage QR pass and handles cancel action from pass view", async () => {
    const user = userEvent.setup();
    const cancelledPass = {
      ...UPCOMING_BOOKING,
      status: "CANCELLED",
      refund_amount_paise: 250000,
      cancel_reason: null,
      cancelled_at: "2026-12-12T01:00:00Z",
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(jsonResponse(UPCOMING_BOOKING))
      .mockResolvedValueOnce(jsonResponse(cancelledPass));

    renderAt("/bookings/bkg-up");

    expect(await screen.findByText(/REF #AL-BKG-1001/)).toBeInTheDocument();
    expect(screen.getByText(/QR-AL-1001/)).toBeInTheDocument();
    expect(screen.getAllByText(/₹2,500/).length).toBeGreaterThanOrEqual(2);

    await user.click(screen.getByRole("button", { name: "Cancel Booking" }));
    await user.click(screen.getByRole("button", { name: "Confirm Cancellation" }));

    expect(await screen.findByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText("Refund Recorded")).toBeInTheDocument();
  });
});
