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

    // Seat records are grouped cleanly by row label
    expect(screen.getByText("Row A")).toBeInTheDocument();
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
    // event_date was unchanged so it must be omitted from PUT
    expect(putPayload).not.toHaveProperty("event_date");
  });

  it("publishes ON_SALE event (201) with automatic assigned rows (null), normalizes doors_open_time, and validates row rules", async () => {
    const user = userEvent.setup();
    const { fireEvent } = await import("@testing-library/react");

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(EXISTING_EVENT, 201))
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 1,
          avg_occupancy_pct: 0,
          total_seats_remaining: 20,
          events: [EXISTING_EVENT],
        }),
      );

    renderAt("/admin/events/new");

    await user.type(await screen.findByLabelText(/Event Title/i), "Published Auto-Row Gala");
    await user.type(screen.getByLabelText(/Venue Name/i), "Kamani Hall");
    await user.type(screen.getByLabelText(/^City/i), "New Delhi");
    await user.type(screen.getByLabelText(/^Description \*/i), "Auto rows test.");
    await user.type(screen.getByLabelText(/Event Date/i), "2027-12-28T19:00");
    fireEvent.change(screen.getByLabelText(/Doors Open Time/i), { target: { value: "18:30:45" } });

    await user.click(screen.getByLabelText(/Tier 1 Assigned Seating/i));
    await user.clear(screen.getByLabelText(/Tier 1 Capacity/i));
    await user.type(screen.getByLabelText(/Tier 1 Capacity/i), "20");

    // Over-long row label (> 16 chars) triggers validation and focuses alert
    await user.type(screen.getByLabelText(/Tier 1 Custom Rows/i), "VERYLONGROWLABEL17:20");
    await user.click(screen.getByRole("button", { name: "Publish Event" }));

    const alertEl = await screen.findByRole("alert");
    expect(alertEl).toHaveTextContent(/exceeds 16 characters/i);
    expect(document.activeElement).toBe(alertEl);

    // Mismatched row capacity triggers clear validation
    await user.clear(screen.getByLabelText(/Tier 1 Custom Rows/i));
    await user.type(screen.getByLabelText(/Tier 1 Custom Rows/i), "A:10");
    await user.click(screen.getByRole("button", { name: "Publish Event" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/must equal tier capacity/i);

    // Leave custom rows blank -> sends rows: null and status: ON_SALE
    await user.clear(screen.getByLabelText(/Tier 1 Custom Rows/i));
    await user.click(screen.getByRole("button", { name: "Publish Event" }));

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Events & Seat Inventory/i })).toBeInTheDocument(),
    );

    const postCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith("/api/events") && init?.method === "POST",
    );
    expect(postCall).toBeTruthy();
    const postPayload = JSON.parse(String(postCall![1]?.body));
    expect(postPayload.status).toBe("ON_SALE");
    expect(postPayload.doors_open_time).toBe("18:30:45");
    expect(postPayload.tiers[0].is_assigned_seating).toBe(true);
    expect(postPayload.tiers[0].rows).toBeNull();
  });

  it("allows updating past event metadata when date is unchanged, rejects changed past date, handles PUT 409, and groups seats by row", async () => {
    const user = userEvent.setup();
    const pastEvent = {
      ...EXISTING_EVENT,
      id: "evt-past-1",
      event_date: "2020-05-10T18:00:00Z",
      doors_open_time: "17:15:00",
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(pastEvent))
      .mockResolvedValueOnce(jsonResponse({ ...SEAT_MAP, event_id: "evt-past-1" }))
      // PUT returns 409 EVENT_CODE_EXISTS first, then 422 validation error, then succeeds
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Event code already exists.", code: "EVENT_CODE_EXISTS" }, 409),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { detail: [{ loc: ["body", "title"], msg: "Title validation failed." }] },
          422,
        ),
      )
      // 3rd PUT succeeds without event_date
      .mockResolvedValueOnce(jsonResponse({ ...pastEvent, title: "Updated Past Event Title" }))
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 0,
          avg_occupancy_pct: 0,
          total_seats_remaining: 0,
          events: [],
        }),
      );

    renderAt("/admin/events/evt-past-1/edit");

    expect(await screen.findByDisplayValue("Winter Chamber Orchestra")).toBeInTheDocument();
    expect(screen.getByText("Row A")).toBeInTheDocument();
    expect(screen.getByText(/Seat A1 · BOOKED/i)).toBeInTheDocument();

    // Changing date to a past timestamp fails client validation
    await user.clear(screen.getByLabelText(/Event Date/i));
    await user.type(screen.getByLabelText(/Event Date/i), "2021-01-01T12:00");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/valid future date/i);

    // Restore original unchanged date -> succeeds in validating metadata edit even though event is in the past
    const pad = (n: number) => String(n).padStart(2, "0");
    const d = new Date(pastEvent.event_date);
    const localOrig = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    await user.clear(screen.getByLabelText(/Event Date/i));
    await user.type(screen.getByLabelText(/Event Date/i), localOrig);

    await user.clear(screen.getByLabelText(/Event Title/i));
    await user.type(screen.getByLabelText(/Event Title/i), "Updated Past Event Title");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Event code already exists.");

    await user.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Title validation failed.");

    await user.click(screen.getByRole("button", { name: "Save Changes" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Events & Seat Inventory/i })).toBeInTheDocument(),
    );

    const putCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith("/api/events/evt-past-1") && init?.method === "PUT",
    );
    const putBody = JSON.parse(String(putCall![1]?.body));
    expect(putBody.title).toBe("Updated Past Event Title");
    expect(putBody).not.toHaveProperty("event_date");
    expect(putBody.doors_open_time).toBe("17:15:00");
  });

  it("handles edit 404, edit-page delete 409 and 200, and resets state on edit-to-create route transition", async () => {
    const user = userEvent.setup();
    const { Link } = await import("react-router-dom");

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse({ detail: "Event not found.", code: "EVENT_NOT_FOUND" }, 404))
      .mockResolvedValueOnce(jsonResponse({ detail: "Event not found.", code: "EVENT_NOT_FOUND" }, 404));

    const { unmount } = renderAt("/admin/events/missing-id/edit");
    expect(await screen.findByRole("alert")).toHaveTextContent("Event not found.");
    unmount();

    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(EXISTING_EVENT))
      .mockResolvedValueOnce(jsonResponse(SEAT_MAP))
      // Delete returns 409 first, then 200
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Cannot delete event with existing bookings.", code: "EVENT_HAS_BOOKINGS" }, 409),
      )
      .mockResolvedValueOnce(jsonResponse({ detail: "Event deleted", id: "evt-edit-1" }, 200))
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 0,
          avg_occupancy_pct: 0,
          total_seats_remaining: 0,
          events: [],
        }),
      );

    renderAt("/admin/events/evt-edit-1/edit");
    expect(await screen.findByDisplayValue("Winter Chamber Orchestra")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete Event" }));
    await user.click(screen.getByRole("button", { name: "Confirm Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Cannot delete event");

    await user.click(screen.getByRole("button", { name: "Confirm Delete" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Events & Seat Inventory/i })).toBeInTheDocument(),
    );

    // Edit -> Create transition resets loaded event & form fields
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(EXISTING_EVENT))
      .mockResolvedValueOnce(jsonResponse(SEAT_MAP));

    render(
      <MemoryRouter initialEntries={["/admin/events/evt-edit-1/edit"]}>
        <AuthProvider>
          <Link to="/admin/events/new">Switch To Create</Link>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByDisplayValue("Winter Chamber Orchestra")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Switch To Create" }));

    expect(await screen.findByRole("heading", { name: "Create Event" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Event Title/i)).toHaveValue("");
    expect(screen.getByLabelText(/Event Code/i)).toHaveValue("");
  });

  it("handles edit-page add-seats 400/404 errors and ignores stale responses across edit-to-edit and in-flight edit-to-create", async () => {
    const user = userEvent.setup();
    const { Link } = await import("react-router-dom");

    // 1. Edit-page per-tier +10 Seats 400 and 404 errors
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(EXISTING_EVENT))
      .mockResolvedValueOnce(jsonResponse(SEAT_MAP))
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Cannot add seats to cancelled event.", code: "EVENT_CANCELLED" }, 400),
      )
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Ticket tier not found for this event.", code: "TIER_NOT_FOUND" }, 404),
      );

    const { unmount } = renderAt("/admin/events/evt-edit-1/edit");
    expect(await screen.findByDisplayValue("Winter Chamber Orchestra")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /\+10 Seats.*Balcony Standing/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot add seats to cancelled event.",
    );

    await user.click(screen.getByRole("button", { name: /\+10 Seats.*Balcony Standing/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Ticket tier not found for this event.",
    );
    unmount();

    // 2. Stale response from evt-1 ignored after navigating to evt-2
    vi.restoreAllMocks();
    let resolveEvt1Detail!: (value: Response) => void;
    let resolveEvt1Seats!: (value: Response) => void;
    const evt2 = {
      ...EXISTING_EVENT,
      id: "evt-edit-2",
      event_code: "AL-2027-0022",
      title: "Second Target Event",
    };

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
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
      .mockResolvedValueOnce(jsonResponse(evt2))
      .mockResolvedValueOnce(jsonResponse({ ...SEAT_MAP, event_id: "evt-edit-2", seats: [] }));

    const { unmount: unmountEditToEdit } = render(
      <MemoryRouter initialEntries={["/admin/events/evt-edit-1/edit"]}>
        <AuthProvider>
          <Link to="/admin/events/evt-edit-2/edit">Go Event 2</Link>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Loading event configuration/i)).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Go Event 2" }));
    expect(await screen.findByDisplayValue("Second Target Event")).toBeInTheDocument();

    resolveEvt1Detail(jsonResponse(EXISTING_EVENT));
    resolveEvt1Seats(jsonResponse(SEAT_MAP));
    await waitFor(() =>
      expect(screen.queryByDisplayValue("Winter Chamber Orchestra")).not.toBeInTheDocument(),
    );
    expect(screen.getByDisplayValue("Second Target Event")).toBeInTheDocument();
    unmountEditToEdit();

    // 3. In-flight stale response from evt-1 ignored after navigating directly to /admin/events/new
    vi.restoreAllMocks();
    let resolvePendingDetail!: (value: Response) => void;
    let resolvePendingSeats!: (value: Response) => void;

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolvePendingDetail = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolvePendingSeats = resolve;
          }),
      );

    render(
      <MemoryRouter initialEntries={["/admin/events/evt-edit-1/edit"]}>
        <AuthProvider>
          <Link to="/admin/events/new">Go Create</Link>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Loading event configuration/i)).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Go Create" }));
    expect(await screen.findByRole("heading", { name: "Create Event" })).toBeInTheDocument();

    resolvePendingDetail(jsonResponse(EXISTING_EVENT));
    resolvePendingSeats(jsonResponse(SEAT_MAP));
    await waitFor(() =>
      expect(screen.queryByDisplayValue("Winter Chamber Orchestra")).not.toBeInTheDocument(),
    );
    expect(screen.getByLabelText(/Event Title/i)).toHaveValue("");
  });
});
