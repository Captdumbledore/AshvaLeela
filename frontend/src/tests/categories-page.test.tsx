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

const ALL_EVENTS = [
  {
    id: "evt-music",
    event_code: "AL-2027-0101",
    title: "Amber Philharmonic",
    description: "Live orchestral gala.",
    category: "LIVE_MUSIC",
    status: "ON_SALE",
    venue_name: "NCPA",
    city: "Mumbai",
    event_date: "2027-12-18T19:30:00+05:30",
    doors_open_time: null,
    duration_minutes: 120,
    gate_info: null,
    image_url: null,
    is_featured: true,
    currency: "INR",
    min_price_paise: 150000,
    total_capacity: 100,
    total_available_seats: 50,
  },
  {
    id: "evt-sports",
    event_code: "AL-2027-0102",
    title: "Mumbai Tennis Open",
    description: "Championship finals.",
    category: "SPORTS",
    status: "ON_SALE",
    venue_name: "Cricket Club of India",
    city: "Mumbai",
    event_date: "2027-12-20T17:00:00+05:30",
    doors_open_time: null,
    duration_minutes: 180,
    gate_info: null,
    image_url: null,
    is_featured: false,
    currency: "INR",
    min_price_paise: 120000,
    total_capacity: 200,
    total_available_seats: 80,
  },
];

function renderAppAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Separate Categories page and Discover navigation", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("cust-jwt");
    vi.restoreAllMocks();
  });

  it("navigates between distinct Discover and Categories routes and browses events by selected category", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        return jsonResponse({ items: [], total: 0 });
      }
      if (url.includes("category=SPORTS")) {
        return jsonResponse({ items: [ALL_EVENTS[1]], total: 1 });
      }
      return jsonResponse({ items: ALL_EVENTS, total: 2 });
    });

    renderAppAt("/");
    expect(
      await screen.findByRole("heading", { name: /Upcoming Events/i }),
    ).toBeInTheDocument();

    const headerNav = screen.getByRole("navigation", { name: "Primary navigation" });
    const categoriesNav = within(headerNav).getByRole("link", { name: "Categories" });
    expect(categoriesNav).toHaveAttribute("href", "/categories");
    const mobileNav = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(within(mobileNav).getByRole("link", { name: /Categories/ })).toHaveAttribute(
      "href",
      "/categories",
    );
    await user.click(categoriesNav);

    expect(await screen.findByRole("heading", { name: "Browse by Category" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Live Music/i })).toBeInTheDocument();
    const sportsCard = screen.getByRole("button", { name: /Sports/i });
    await user.click(sportsCard);

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes("/api/events?category=SPORTS")),
      ).toBe(true),
    );
    expect(await screen.findByText("Mumbai Tennis Open")).toBeInTheDocument();
    expect(screen.queryByText("Amber Philharmonic")).not.toBeInTheDocument();

    await user.click(within(headerNav).getByRole("link", { name: "Discover" }));
    expect(
      await screen.findByRole("heading", { name: /Upcoming Events/i }),
    ).toBeInTheDocument();
  });

  it("preserves selected city across Discover and Categories navigation and dynamically discovers backend event cities", async () => {
    const user = userEvent.setup();
    const TOKYO_EVENT = {
      ...ALL_EVENTS[0],
      id: "evt-tokyo",
      event_code: "AL-2027-0205",
      title: "Tokyo Taiko Evening",
      city: "Tokyo",
      category: "LIVE_MUSIC",
    };
    const KOCHI_EVENT = {
      ...ALL_EVENTS[1],
      id: "evt-kochi",
      event_code: "AL-2027-0206",
      title: "Kochi Biennale Stage",
      city: "Kochi",
      category: "SPORTS",
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        return jsonResponse({ items: [], total: 0 });
      }
      if (url.includes("city=Kochi")) {
        return jsonResponse({ items: [KOCHI_EVENT], total: 1 });
      }
      return jsonResponse({ items: [TOKYO_EVENT, KOCHI_EVENT], total: 2 });
    });

    renderAppAt("/");
    const citySelect = (await screen.findByLabelText("Select city")) as HTMLSelectElement;

    // Dynamically discovered city from backend catalog appears alongside baseline cities
    await waitFor(() =>
      expect(
        Array.from(citySelect.options).some((option) => option.value === "Tokyo"),
      ).toBe(true),
    );

    await user.selectOptions(citySelect, "Kochi");
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes("city=Kochi"))).toBe(true),
    );

    const headerNav = screen.getByRole("navigation", { name: "Primary navigation" });
    await user.click(within(headerNav).getByRole("link", { name: "Categories" }));

    expect(await screen.findByRole("heading", { name: "Browse by Category" })).toBeInTheDocument();
    expect((screen.getByLabelText("Select city") as HTMLSelectElement).value).toBe("Kochi");
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => String(url).includes("/api/events") && String(url).includes("city=Kochi"),
        ),
      ).toBe(true),
    );

    await user.click(screen.getByRole("button", { name: /Sports/i }));
    expect(await screen.findByText("Kochi Biennale Stage")).toBeInTheDocument();
  });
});
