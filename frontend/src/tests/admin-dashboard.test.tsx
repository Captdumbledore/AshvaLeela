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

  it("disables +10 Seats on CANCELLED events, deletes unbooked events (200), and supports Clear Search", async () => {
    const user = userEvent.setup();
    const cancelledWithGa = {
      ...DASHBOARD_DATA.events[0],
      id: "evt-cancelled-ga",
      event_code: "AL-2027-0009",
      title: "Cancelled GA Night",
      status: "CANCELLED",
    };

    const dashWithCancelled = {
      ...DASHBOARD_DATA,
      events: [DASHBOARD_DATA.events[0], cancelledWithGa],
    };
    const dashAfterDelete = {
      ...DASHBOARD_DATA,
      events: [cancelledWithGa],
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(dashWithCancelled))
      // Delete Midnight Jazz Quartet succeeds (200) -> refreshes dashboard
      .mockResolvedValueOnce(jsonResponse({ detail: "Event deleted", id: "evt-ga" }, 200))
      .mockResolvedValueOnce(jsonResponse(dashAfterDelete))
      // Search "Unmatched" returns empty list -> shows Clear Search button
      .mockResolvedValueOnce(jsonResponse({ ...DASHBOARD_DATA, events: [] }))
      // Clicking Clear Search reloads full dashboard
      .mockResolvedValueOnce(jsonResponse(dashAfterDelete));

    renderAt("/admin");

    expect(await screen.findByText("Cancelled GA Night")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /\+10 Seats.*Cancelled GA Night/i })).toBeDisabled();

    // Delete succeeds (200 OK) and updates list
    await user.click(screen.getByRole("button", { name: /Delete.*Midnight Jazz Quartet/i }));
    await user.click(screen.getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() =>
      expect(screen.queryByText("Midnight Jazz Quartet")).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Event deleted.");

    // Search -> empty state -> Clear Search recovers list
    await user.type(screen.getByLabelText("Filter events"), "Unmatched");
    await user.click(screen.getByRole("button", { name: "Submit search" }));

    expect(await screen.findByText(/No events match your filter/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear Search" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(6));
    expect(await screen.findByText("Cancelled GA Night")).toBeInTheDocument();
    expect(screen.getByLabelText("Filter events")).toHaveValue("");
  });

  it("handles +10 Seats 400 and 404 errors, recovers from dashboard 500 via Retry, and ignores stale search responses", async () => {
    const user = userEvent.setup();
    let resolveSlowSearch!: (value: Response) => void;

    const staleDash = {
      ...DASHBOARD_DATA,
      events: [
        {
          ...DASHBOARD_DATA.events[0],
          id: "evt-stale",
          title: "Stale Slow Search Result",
        },
      ],
    };
    const freshDash = {
      ...DASHBOARD_DATA,
      events: [
        {
          ...DASHBOARD_DATA.events[0],
          id: "evt-fresh",
          title: "Fresh Fast Search Result",
        },
      ],
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      // Initial dashboard 500 failure -> Retry succeeds
      .mockResolvedValueOnce(jsonResponse({ detail: "Database unavailable", code: "DB_DOWN" }, 500))
      .mockResolvedValueOnce(jsonResponse(DASHBOARD_DATA))
      // +10 Seats returns 400, then 404
      .mockResolvedValueOnce(
        jsonResponse(
          { detail: "Cannot add seats to assigned-seating tier.", code: "ASSIGNED_TIER_REQUIRES_SEAT_RECORDS" },
          400,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Ticket tier not found for this event.", code: "TIER_NOT_FOUND" }, 404),
      )
      // Slow search ("Slow") resolves AFTER fast search ("Fast")
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveSlowSearch = resolve;
          }),
      )
      .mockResolvedValueOnce(jsonResponse(freshDash));

    renderAt("/admin");

    expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Midnight Jazz Quartet")).toBeInTheDocument();

    // 400 error on +10 Seats
    await user.click(screen.getByRole("button", { name: /\+10 Seats.*Midnight Jazz Quartet/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot add seats to assigned-seating tier.",
    );

    // 404 error on +10 Seats
    await user.click(screen.getByRole("button", { name: /\+10 Seats.*Midnight Jazz Quartet/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ticket tier not found for this event.",
    );

    // Trigger Slow search then immediately overwrite with Fast search
    const searchInput = screen.getByLabelText("Filter events");
    await user.type(searchInput, "Slow");
    await user.click(screen.getByRole("button", { name: "Submit search" }));

    await user.clear(searchInput);
    await user.type(searchInput, "Fast");
    await user.click(screen.getByRole("button", { name: "Submit search" }));

    expect(await screen.findByText("Fresh Fast Search Result")).toBeInTheDocument();
    resolveSlowSearch(jsonResponse(staleDash));
    await waitFor(() =>
      expect(screen.queryByText("Stale Slow Search Result")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Fresh Fast Search Result")).toBeInTheDocument();
  });
});
