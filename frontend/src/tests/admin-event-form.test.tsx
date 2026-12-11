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

const EXISTING_EVENT = {
  id: "evt-edit-1",
  event_code: "AL-2027-0010",
  title: "Winter Chamber Orchestra",
  description: "Winter gala concert.",
  category: "LIVE_MUSIC",
  status: "SELLING_FAST",
  venue_name: "NCPA Grand Theatre",
  city: "Mumbai",
  event_date: "2027-12-22T19:30:00+05:30",
  doors_open_time: "18:45:00",
  duration_minutes: 110,
  gate_info: "Gate C",
  image_url: null,
  is_featured: true,
  currency: "INR",
  min_price_paise: 120000,
  total_capacity: 54,
  total_available_seats: 11,
  tiers: [
    {
      id: "tier-vip",
      event_id: "evt-edit-1",
      name: "Orchestra Front",
      description: "Reserved seats",
      price_paise: 250000,
      currency: "INR",
      is_assigned_seating: true,
      total_capacity: 4,
      available_seats: 2,
    },
    {
      id: "tier-ga",
      event_id: "evt-edit-1",
      name: "Balcony Standing",
      description: "General admission",
      price_paise: 120000,
      currency: "INR",
      is_assigned_seating: false,
      total_capacity: 50,
      available_seats: 9,
    },
  ],
};

const SEAT_MAP = {
  event_id: "evt-edit-1",
  event_code: "AL-2027-0010",
  title: "Winter Chamber Orchestra",
  status: "SELLING_FAST",
  currency: "INR",
  tiers: EXISTING_EVENT.tiers,
  seats: [
    {
      id: "s1",
      event_id: "evt-edit-1",
      tier_id: "tier-vip",
      tier_name: "Orchestra Front",
      price_paise: 250000,
      currency: "INR",
      row_label: "A",
      seat_number: 1,
      seat_code: "A1",
      status: "BOOKED",
    },
    {
      id: "s2",
      event_id: "evt-edit-1",
      tier_id: "tier-vip",
      tier_name: "Orchestra Front",
      price_paise: 250000,
      currency: "INR",
      row_label: "A",
      seat_number: 2,
      seat_code: "A2",
      status: "AVAILABLE",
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

describe("Admin Create and Edit Event flows", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("admin-jwt");
    vi.restoreAllMocks();
  });

  it("creates an event with GA and assigned tiers converting INR to integer paise and handling 409 EVENT_CODE_EXISTS", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Event code 'AL-DUP' already exists.", code: "EVENT_CODE_EXISTS" }, 409),
      )
      .mockResolvedValueOnce(jsonResponse(EXISTING_EVENT, 201))
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 1,
          avg_occupancy_pct: 0,
          total_seats_remaining: 54,
          events: [EXISTING_EVENT],
        }),
      );

    renderAt("/admin/events/new");

    expect(await screen.findByRole("heading", { name: /Create Event/i })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Event Title/i), "Aarohan Cultural Gala");
    await user.type(screen.getByLabelText(/Event Code/i), "AL-DUP");
    await user.type(screen.getByLabelText(/Venue Name/i), "Kamani Auditorium");
    await user.type(screen.getByLabelText(/^City/i), "New Delhi");
    await user.type(screen.getByLabelText(/^Description \*/i), "Evening showcase.");
    await user.type(screen.getByLabelText(/Event Date/i), "2027-12-28T19:00");

    // Configure Tier 1 as General Admission in INR (₹1,250 -> 125000 paise)
    await user.clear(screen.getByLabelText(/Tier 1 Name/i));
    await user.type(screen.getByLabelText(/Tier 1 Name/i), "Floor Pass");
    await user.clear(screen.getByLabelText(/Tier 1 Price \(INR\)/i));
    await user.type(screen.getByLabelText(/Tier 1 Price \(INR\)/i), "1250");
    await user.clear(screen.getByLabelText(/Tier 1 Capacity/i));
    await user.type(screen.getByLabelText(/Tier 1 Capacity/i), "80");

    // Add Tier 2 as Assigned Seating with custom row configuration
    await user.click(screen.getByRole("button", { name: /Add Ticket Tier/i }));
    await user.type(screen.getByLabelText(/Tier 2 Name/i), "VIP Box");
    await user.clear(screen.getByLabelText(/Tier 2 Price \(INR\)/i));
    await user.type(screen.getByLabelText(/Tier 2 Price \(INR\)/i), "2500.50");
    await user.click(screen.getByLabelText(/Tier 2 Assigned Seating/i));
    await user.clear(screen.getByLabelText(/Tier 2 Capacity/i));
    await user.type(screen.getByLabelText(/Tier 2 Capacity/i), "10");
    await user.type(screen.getByLabelText(/Tier 2 Custom Rows/i), "A:4, B:6");

    // 1st submit -> 409 EVENT_CODE_EXISTS
    await user.click(screen.getByRole("button", { name: "Publish Event" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("AL-DUP");

    // Clear event_code (let backend auto-generate) and save as Draft
    await user.clear(screen.getByLabelText(/Event Code/i));
    await user.click(screen.getByRole("button", { name: "Save as Draft" }));

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Events & Seat Inventory/i })).toBeInTheDocument(),
    );

    const createPayload = JSON.parse(String(fetchMock.mock.calls[2][1]?.body));
    expect(createPayload.status).toBe("DRAFT");
    expect(createPayload.event_code).toBeNull();
    expect(createPayload.tiers).toEqual([
      {
        name: "Floor Pass",
        description: null,
        price_paise: 125000,
        is_assigned_seating: false,
        total_capacity: 80,
        rows: null,
      },
      {
        name: "VIP Box",
        description: null,
        price_paise: 250050,
        is_assigned_seating: true,
        total_capacity: 10,
        rows: [
          { row_label: "A", seat_count: 4 },
          { row_label: "B", seat_count: 6 },
        ],
      },
    ]);
  });

  it("edits event metadata with manual status constraints, renders assigned seat records, and adds +10 GA seats", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(EXISTING_EVENT))
      .mockResolvedValueOnce(jsonResponse(SEAT_MAP))
      // +10 Seats on GA tier
      .mockResolvedValueOnce(
        jsonResponse({
          ...EXISTING_EVENT.tiers[1],
          total_capacity: 60,
          available_seats: 19,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ...EXISTING_EVENT,
          status: "ON_SALE",
          total_capacity: 64,
          total_available_seats: 21,
          tiers: [
            EXISTING_EVENT.tiers[0],
            { ...EXISTING_EVENT.tiers[1], total_capacity: 60, available_seats: 19 },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(SEAT_MAP))
      // PUT /api/events/:id
      .mockResolvedValueOnce(jsonResponse({ ...EXISTING_EVENT, status: "CANCELLED" }))
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 0,
          avg_occupancy_pct: 0,
          total_seats_remaining: 0,
          events: [{ ...EXISTING_EVENT, status: "CANCELLED" }],
        }),
      );

    renderAt("/admin/events/evt-edit-1/edit");

    expect(await screen.findByDisplayValue("Winter Chamber Orchestra")).toBeInTheDocument();

    // Assigned seat records are displayed cleanly alongside GA inventory
    expect(screen.getByText(/Seat A1 · BOOKED/i)).toBeInTheDocument();
    expect(screen.getByText(/Seat A2 · AVAILABLE/i)).toBeInTheDocument();

    // Derived status Selling Fast is displayed, while manual status dropdown excludes SELLING_FAST / SOLD_OUT
    expect(screen.getByText("Selling Fast")).toBeInTheDocument();
    const statusSelect = screen.getByLabelText(/Manual Status/i) as HTMLSelectElement;
    const optionValues = Array.from(statusSelect.options).map((o) => o.value);
    expect(optionValues).toEqual(["DRAFT", "ON_SALE", "CANCELLED"]);

    // Add +10 Seats specifically to the GA tier
    await user.click(screen.getByRole("button", { name: /\+10 Seats.*Balcony Standing/i }));
    await waitFor(() => expect(screen.getByText(/19 \/ 60/)).toBeInTheDocument());

    // Update status to CANCELLED and save
    await user.selectOptions(statusSelect, "CANCELLED");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Events & Seat Inventory/i })).toBeInTheDocument(),
    );

    const putCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith("/api/events/evt-edit-1") && init?.method === "PUT",
    );
    expect(putCall).toBeTruthy();
    const putPayload = JSON.parse(String(putCall![1]?.body));
    expect(putPayload.status).toBe("CANCELLED");
    expect(putPayload).not.toHaveProperty("tiers");
  });
});
