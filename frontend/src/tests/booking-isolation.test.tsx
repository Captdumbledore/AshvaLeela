import { act, render, screen, waitFor } from "@testing-library/react";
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

const ADMIN_USER = {
  id: "adm-1",
  full_name: "Vikram Rao",
  email: "admin@ashvaleela.in",
  phone: null,
  role: "ADMIN",
  created_at: "2026-12-10T10:00:00Z",
};

const CUSTOMER_BOOKING = {
  id: "bkg-cust-1",
  booking_ref: "AL-CUST0001",
  user_id: "cust-1",
  event_id: "evt-1",
  status: "CONFIRMED",
  total_amount_paise: 150000,
  refund_amount_paise: null,
  currency: "INR",
  qr_token: "AL-CUST0001-QR",
  cancel_reason: null,
  cancelled_at: null,
  created_at: "2026-12-12T08:00:00Z",
  event: {
    id: "evt-1",
    event_code: "AL-2027-0001",
    title: "Customer Private Concert",
    venue_name: "NCPA",
    city: "Mumbai",
    event_date: "2027-12-22T19:30:00+05:30",
    doors_open_time: "18:30:00",
    gate_info: "Gate A",
    status: "ON_SALE",
  },
  items: [
    {
      id: "item-1",
      tier_id: "tier-1",
      tier_name: "GA",
      seat_id: null,
      seat_code: null,
      quantity: 1,
      unit_price_paise: 150000,
      currency: "INR",
      is_active: true,
    },
  ],
};

function renderAtBookings() {
  return render(
    <MemoryRouter initialEntries={["/bookings"]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Booking ownership isolation in UI", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("syncs active user when another browser tab changes JWT token and never retains another user's bookings", async () => {
    setStoredToken("cust-jwt");
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(jsonResponse({ items: [CUSTOMER_BOOKING], total: 1 }))
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse({ items: [], total: 0 }));

    renderAtBookings();

    expect(await screen.findByText("Customer Private Concert")).toBeInTheDocument();
    expect(screen.getByText("Ananya Sharma")).toBeInTheDocument();

    // Simulate another tab logging in as Admin (overwriting localStorage token)
    setStoredToken("adm-jwt");
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "ashvaleela_access_token",
          oldValue: "cust-jwt",
          newValue: "adm-jwt",
        }),
      );
    });

    await waitFor(() => expect(screen.getByText("Vikram Rao")).toBeInTheDocument());
    await waitFor(() =>
      expect(screen.queryByText("Customer Private Concert")).not.toBeInTheDocument(),
    );
    expect(await screen.findByText(/No bookings found/i)).toBeInTheDocument();
  });

  it("filters out mismatched booking ownership defensively on /bookings/:id", async () => {
    setStoredToken("adm-jwt");
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(
        jsonResponse({ detail: "You do not have access to this booking.", code: "FORBIDDEN" }, 403),
      );

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/bookings/bkg-cust-1",
            state: { justBooked: false, booking: CUSTOMER_BOOKING },
          },
        ]}
      >
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You do not have access to this booking.",
    );
    expect(screen.queryByText("Customer Private Concert")).not.toBeInTheDocument();
  });
});
