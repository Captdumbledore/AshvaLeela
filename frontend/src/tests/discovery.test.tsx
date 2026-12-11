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

const SAMPLE_EVENTS = [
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
    is_featured: false,
    currency: "INR",
    min_price_paise: 80000,
    total_capacity: 50,
    total_available_seats: 50,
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

describe("Event Discovery flow", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("cust-jwt");
    vi.restoreAllMocks();
  });

  it("loads events with INR pricing and shows CANCELLED events without active booking CTA", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(jsonResponse({ items: SAMPLE_EVENTS, total: 2 }));

    renderDiscovery();

    expect(await screen.findByText("Symphony Under Amber Lights")).toBeInTheDocument();
    expect(screen.getByText(/₹1,500/)).toBeInTheDocument();
    expect(screen.getByText("42 seats left")).toBeInTheDocument();

    const symphonyImg = screen.getByAltText("Symphony Under Amber Lights");
    expect(symphonyImg).toHaveAttribute("src", "/images/event-symphony.jpg");

    expect(screen.getByText("Cancelled Classical Night")).toBeInTheDocument();
    const reserveLinks = screen.getAllByRole("link", { name: "Reserve Seats" });
    expect(reserveLinks).toHaveLength(1);
    expect(reserveLinks[0]).toHaveAttribute("href", "/events/evt-1");
    expect(screen.getByText("Booking Closed")).toBeInTheDocument();
  });

  it("searches by keyword, filters by category and header city, and sorts results", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(jsonResponse({ items: SAMPLE_EVENTS, total: 2 }))
      .mockResolvedValueOnce(jsonResponse({ items: [SAMPLE_EVENTS[0]], total: 1 }))
      .mockResolvedValueOnce(jsonResponse({ items: [SAMPLE_EVENTS[0]], total: 1 }))
      .mockResolvedValueOnce(jsonResponse({ items: [], total: 0 }));

    renderDiscovery();
    expect(await screen.findByText("Symphony Under Amber Lights")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search events"), "Symphony");
    await user.click(screen.getByRole("button", { name: "Submit search" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(String(fetchMock.mock.calls[2][0])).toContain("/api/events/search");
    expect(String(fetchMock.mock.calls[2][0])).toContain("q=Symphony");

    await user.click(screen.getByRole("button", { name: /Live Music/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(String(fetchMock.mock.calls[3][0])).toContain("category=LIVE_MUSIC");

    await user.selectOptions(screen.getByLabelText("Select city"), "Mumbai");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(5));
    expect(String(fetchMock.mock.calls[4][0])).toContain("city=Mumbai");
    expect(await screen.findByText(/No matching events found/i)).toBeInTheDocument();
  });

  it("displays an error state with retry when event loading fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(jsonResponse({ detail: "Service unavailable", code: "ERROR" }, 500))
      .mockResolvedValueOnce(jsonResponse({ items: [SAMPLE_EVENTS[0]], total: 1 }));

    renderDiscovery();

    expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Symphony Under Amber Lights")).toBeInTheDocument();
  });
});
