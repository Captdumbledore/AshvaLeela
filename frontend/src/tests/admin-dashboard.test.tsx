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

const ADMIN_USER = {
  id: "adm-1",
  full_name: "Vikram Rao",
  email: "admin@ashvaleela.in",
  phone: null,
  role: "ADMIN",
  created_at: "2026-12-10T10:00:00Z",
};

const CUSTOMER_USER = {
  ...ADMIN_USER,
  id: "cust-1",
  full_name: "Ananya Sharma",
  role: "CUSTOMER",
};

const DASHBOARD_DATA = {
  tickets_sold_30d: 1842,
  gross_revenue_paise: 14268000,
  currency: "INR",
  active_events_count: 3,
  avg_occupancy_pct: 86.5,
  total_seats_remaining: 235,
  events: [
    {
      id: "evt-ga",
      event_code: "AL-2027-0001",
      title: "Midnight Jazz Quartet",
      description: "Live jazz evening.",
      category: "LIVE_MUSIC",
      status: "ON_SALE",
      venue_name: "Blue Note Pavilion",
      city: "Mumbai",
      event_date: "2027-12-19T20:00:00+05:30",
      doors_open_time: "19:15:00",
      duration_minutes: 90,
      gate_info: "Gate A",
      image_url: null,
      is_featured: false,
      currency: "INR",
      min_price_paise: 99900,
      total_capacity: 120,
      total_available_seats: 18,
      tiers: [
        {
          id: "tier-ga-1",
          event_id: "evt-ga",
          name: "General Standing",
          description: null,
          price_paise: 99900,
          currency: "INR",
          is_assigned_seating: false,
          total_capacity: 120,
          available_seats: 18,
        },
      ],
    },
    {
      id: "evt-assigned",
      event_code: "AL-2027-0002",
      title: "Royal Symphony",
      description: "Assigned hall seats.",
      category: "LIVE_MUSIC",
      status: "SELLING_FAST",
      venue_name: "NCPA",
      city: "Mumbai",
      event_date: "2027-12-21T19:30:00+05:30",
      doors_open_time: null,
      duration_minutes: 120,
      gate_info: null,
      image_url: null,
      is_featured: true,
      currency: "INR",
      min_price_paise: 250000,
      total_capacity: 100,
      total_available_seats: 12,
      tiers: [
        {
          id: "tier-vip-1",
          event_id: "evt-assigned",
          name: "Orchestra",
          description: null,
          price_paise: 250000,
          currency: "INR",
          is_assigned_seating: true,
          total_capacity: 100,
          available_seats: 12,
        },
      ],
    },
    {
      id: "evt-multi-ga",
      event_code: "AL-2027-0003",
      title: "Design Summit",
      description: "Multi-GA pass tiers.",
      category: "CONFERENCES",
      status: "SOLD_OUT",
      venue_name: "Jio World Centre",
      city: "Mumbai",
      event_date: "2027-12-25T10:00:00+05:30",
      doors_open_time: null,
      duration_minutes: 240,
      gate_info: null,
      image_url: null,
      is_featured: false,
      currency: "INR",
      min_price_paise: 150000,
      total_capacity: 200,
      total_available_seats: 0,
      tiers: [
        {
          id: "tier-early",
          event_id: "evt-multi-ga",
          name: "Early Bird GA",
          description: null,
          price_paise: 150000,
          currency: "INR",
          is_assigned_seating: false,
          total_capacity: 100,
          available_seats: 0,
        },
        {
          id: "tier-reg",
          event_id: "evt-multi-ga",
          name: "Standard GA",
          description: null,
          price_paise: 200000,
          currency: "INR",
          is_assigned_seating: false,
          total_capacity: 100,
          available_seats: 0,
        },
      ],
    },
  ],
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

describe("Admin Dashboard and RBAC", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("admin-jwt");
    vi.restoreAllMocks();
  });

  it("blocks CUSTOMER accounts from all admin routes including create and edit", async () => {
    for (const path of ["/admin", "/admin/events/new", "/admin/events/evt-ga/edit"]) {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(CUSTOMER_USER));
      const { unmount } = renderAt(path);
      expect(await screen.findByText(/Administrator access required/i)).toBeInTheDocument();
      unmount();
      vi.restoreAllMocks();
    }
  });

  it("renders dashboard KPIs in INR without fake Stripe/growth metrics, handles +10 Seats GA/assigned rules, and handles 409 delete", async () => {
    const user = userEvent.setup();
    const updatedDash = {
      ...DASHBOARD_DATA,
      total_seats_remaining: 245,
      events: [
        {
          ...DASHBOARD_DATA.events[0],
          total_capacity: 130,
          total_available_seats: 28,
        },
        DASHBOARD_DATA.events[1],
        DASHBOARD_DATA.events[2],
      ],
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(DASHBOARD_DATA))
      // +10 Seats on single GA event
      .mockResolvedValueOnce(
        jsonResponse({
          ...DASHBOARD_DATA.events[0].tiers[0],
          total_capacity: 130,
          available_seats: 28,
        }),
      )
      .mockResolvedValueOnce(jsonResponse(updatedDash))
      // +10 Seats on multi-GA event with chosen tier_id
      .mockResolvedValueOnce(
        jsonResponse({
          ...DASHBOARD_DATA.events[2].tiers[1],
          total_capacity: 110,
          available_seats: 10,
        }),
      )
      .mockResolvedValueOnce(jsonResponse(updatedDash))
      // Delete attempt returns 409 EVENT_HAS_BOOKINGS
      .mockResolvedValueOnce(
        jsonResponse(
          {
            detail: "Cannot delete event with existing booking records. Cancel the event instead.",
            code: "EVENT_HAS_BOOKINGS",
          },
          409,
        ),
      );

    renderAt("/admin");

    expect(await screen.findByText("₹1,42,680")).toBeInTheDocument();
    expect(screen.getByText("1,842")).toBeInTheDocument();
    expect(screen.getByText("86.5%")).toBeInTheDocument();
    expect(screen.queryByText(/Stripe/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/vs last month/i)).not.toBeInTheDocument();

    // Assigned-seating-only event does NOT allow +10 Seats
    expect(
      screen.getByRole("button", { name: /\+10 Seats.*Royal Symphony/i }),
    ).toBeDisabled();

    // Single GA tier +10 Seats succeeds cleanly
    await user.click(screen.getByRole("button", { name: /\+10 Seats.*Midnight Jazz Quartet/i }));
    await waitFor(() => expect(screen.getAllByText(/28 \/ 130/).length).toBeGreaterThanOrEqual(1));

    // Multi-GA tier selects specific tier_id before adding 10 seats
    await user.selectOptions(
      screen.getByLabelText(/Select GA tier for Design Summit/i),
      "tier-reg",
    );
    await user.click(screen.getByRole("button", { name: /\+10 Seats.*Design Summit/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(6));
    const multiAddCall = fetchMock.mock.calls[4];
    expect(JSON.parse(String(multiAddCall[1]?.body))).toEqual({
      tier_id: "tier-reg",
      amount: 10,
    });

    // Delete button opens modal and shows backend 409 conflict safely
    await user.click(screen.getByRole("button", { name: /Delete.*Midnight Jazz Quartet/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm Delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot delete event with existing booking records. Cancel the event instead.",
    );
  });

  it("searches dashboard events cleanly via q query param", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(DASHBOARD_DATA))
      .mockResolvedValueOnce(
        jsonResponse({ ...DASHBOARD_DATA, events: [DASHBOARD_DATA.events[0]] }),
      );

    renderAt("/admin");
    expect(await screen.findByText("Midnight Jazz Quartet")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Filter events"), "Jazz");
    await user.click(screen.getByRole("button", { name: "Submit search" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(String(fetchMock.mock.calls[2][0])).toContain("/api/admin/dashboard?q=Jazz");
  });
});
