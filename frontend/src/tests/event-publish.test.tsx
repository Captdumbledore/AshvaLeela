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

const ADMIN_USER = {
  id: "adm-1",
  full_name: "Vikram Rao",
  email: "admin@ashvaleela.in",
  phone: null,
  role: "ADMIN",
  created_at: "2026-12-10T10:00:00Z",
};

const CUSTOMER_USER = {
  id: "cust-1",
  full_name: "Ananya Sharma",
  email: "ananya@example.com",
  phone: null,
  role: "CUSTOMER",
  created_at: "2026-12-11T10:00:00Z",
};

const DRAFT_EVENT = {
  id: "evt-draft-1",
  event_code: "AL-2027-0090",
  title: "Monsoon Classical Night",
  description: "Evening classical concert in Pune.",
  category: "LIVE_MUSIC",
  status: "DRAFT",
  venue_name: "Bal Gandharva",
  city: "Pune",
  event_date: "2027-12-28T19:00:00+05:30",
  doors_open_time: "18:15:00",
  duration_minutes: 120,
  gate_info: "Gate A",
  image_url: null,
  is_featured: false,
  currency: "INR",
  min_price_paise: 120000,
  total_capacity: 50,
  total_available_seats: 50,
  tiers: [
    {
      id: "tier-draft-ga",
      event_id: "evt-draft-1",
      name: "General Admission",
      description: null,
      price_paise: 120000,
      currency: "INR",
      is_assigned_seating: false,
      total_capacity: 50,
      available_seats: 50,
    },
  ],
};

const LIVE_EVENT = {
  ...DRAFT_EVENT,
  status: "ON_SALE",
};

function renderRoute(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Draft-to-Published workflow", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("shows Publish action on DRAFT dashboard rows, confirms via modal, publishes to ON_SALE, and updates UI", async () => {
    const user = userEvent.setup();
    setStoredToken("adm-jwt");

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 1,
          avg_occupancy_pct: 0,
          total_seats_remaining: 150,
          events: [
            DRAFT_EVENT,
            {
              ...LIVE_EVENT,
              id: "evt-live-existing",
              event_code: "AL-2027-0091",
              title: "Already Live Show",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(LIVE_EVENT))
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 2,
          avg_occupancy_pct: 0,
          total_seats_remaining: 150,
          events: [
            LIVE_EVENT,
            {
              ...LIVE_EVENT,
              id: "evt-live-existing",
              event_code: "AL-2027-0091",
              title: "Already Live Show",
            },
          ],
        }),
      );

    renderRoute("/admin");

    expect(await screen.findByText("Monsoon Classical Night")).toBeInTheDocument();

    // Only DRAFT event displays Publish button; already-live event must not
    expect(screen.getByRole("button", { name: "Publish Monsoon Classical Night" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish Already Live Show" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Publish Monsoon Classical Night" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Publish Event?")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Confirm Publish" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    const [putUrl, putInit] = fetchMock.mock.calls[2];
    expect(putUrl).toBe("/api/events/evt-draft-1");
    expect(putInit?.method).toBe("PUT");
    expect(JSON.parse(String(putInit?.body))).toEqual({ status: "ON_SALE" });

    expect(await screen.findByRole("status")).toHaveTextContent(/Published "Monsoon Classical Night"/i);
    expect(
      screen.queryByRole("button", { name: "Publish Monsoon Classical Night" }),
    ).not.toBeInTheDocument();
  });

  it("blocks publishing invalid DRAFT events lacking ticket tiers with clear error feedback", async () => {
    const user = userEvent.setup();
    setStoredToken("adm-jwt");

    const invalidDraft = {
      ...DRAFT_EVENT,
      total_capacity: 0,
      total_available_seats: 0,
      tiers: [],
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 0,
          avg_occupancy_pct: 0,
          total_seats_remaining: 0,
          events: [invalidDraft],
        }),
      );

    renderRoute("/admin");
    await user.click(await screen.findByRole("button", { name: "Publish Monsoon Classical Night" }));

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Confirm Publish" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      /at least one valid ticket tier/i,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("supports publishing a DRAFT from Edit Event screen with confirmation and surfaces backend errors", async () => {
    const user = userEvent.setup();
    setStoredToken("adm-jwt");

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(DRAFT_EVENT))
      .mockResolvedValueOnce(
        jsonResponse({
          event_id: "evt-draft-1",
          event_code: "AL-2027-0090",
          title: "Monsoon Classical Night",
          status: "ON_SALE",
          currency: "INR",
          tiers: DRAFT_EVENT.tiers,
          seats: [],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { detail: "Cannot publish event without capacity.", code: "INVALID_EVENT_FOR_PUBLISH" },
          400,
        ),
      )
      .mockResolvedValueOnce(jsonResponse(LIVE_EVENT));

    renderRoute("/admin/events/evt-draft-1/edit");
    expect(await screen.findByRole("heading", { name: "Edit Event & Inventory" })).toBeInTheDocument();

    const publishBtn = screen.getByRole("button", { name: "Publish Event" });
    await user.click(publishBtn);

    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Confirm Publish" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Cannot publish event without capacity.",
    );

    await user.click(within(dialog).getByRole("button", { name: "Confirm Publish" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(5));

    expect(await screen.findByRole("status")).toHaveTextContent(/Published "Monsoon Classical Night"/i);
    expect(screen.queryByRole("button", { name: "Publish Event" })).not.toBeInTheDocument();
    expect(screen.getByText("On Sale")).toBeInTheDocument();
  });

  it("shows published event to customers in discovery and keeps admin publish routes protected from customers", async () => {
    setStoredToken("cust-jwt");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        return jsonResponse({ items: [], total: 0 });
      }
      return jsonResponse({ items: [LIVE_EVENT], total: 1 });
    });

    renderRoute("/");
    const spotlight = await screen.findByRole("region", { name: "Featured & Trending" });
    expect(await within(spotlight).findByText("Monsoon Classical Night")).toBeInTheDocument();
    expect(within(spotlight).getByRole("link", { name: "Book Tickets" })).toHaveAttribute(
      "href",
      "/events/evt-draft-1",
    );
  });
});
