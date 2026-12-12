import { render, screen, within } from "@testing-library/react";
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

const CINEMATIC_EVENTS = [
  {
    id: "evt-1",
    event_code: "AL-2027-0001",
    title: "Symphony Under Amber Lights",
    description: "72-piece philharmonic resonance in Mumbai.",
    category: "LIVE_MUSIC",
    status: "ON_SALE",
    venue_name: "NCPA Grand Theatre",
    city: "Mumbai",
    event_date: "2027-12-18T19:30:00+05:30",
    doors_open_time: "18:45:00",
    duration_minutes: 135,
    gate_info: "Gate B",
    image_url: "/uploads/events/symphony.png",
    is_featured: true,
    currency: "INR",
    min_price_paise: 150000,
    total_capacity: 120,
    total_available_seats: 14,
  },
  {
    id: "evt-2",
    event_code: "AL-2027-0002",
    title: "Aarohan Contemporary Dance",
    description: "Two-act choreography with live percussion.",
    category: "THEATER_ARTS",
    status: "SELLING_FAST",
    venue_name: "Kamani Auditorium",
    city: "New Delhi",
    event_date: "2027-12-20T18:30:00+05:30",
    doors_open_time: "17:45:00",
    duration_minutes: 110,
    gate_info: "Gate A",
    image_url: null,
    is_featured: true,
    currency: "INR",
    min_price_paise: 99900,
    total_capacity: 100,
    total_available_seats: 9,
  },
  {
    id: "evt-3",
    event_code: "AL-2027-0003",
    title: "Mumbai Clay Court Finals",
    description: "Championship singles finals under floodlights.",
    category: "SPORTS",
    status: "ON_SALE",
    venue_name: "Cricket Club of India",
    city: "Mumbai",
    event_date: "2028-01-16T17:00:00+05:30",
    doors_open_time: null,
    duration_minutes: 180,
    gate_info: null,
    image_url: null,
    is_featured: false,
    currency: "INR",
    min_price_paise: 220000,
    total_capacity: 200,
    total_available_seats: 48,
  },
];

function renderDiscover() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Cinematic Discover experience", () => {
  beforeEach(() => {
    localStorage.clear();
    setStoredToken("cust-jwt");
    vi.restoreAllMocks();
  });

  it("renders cinematic hero carousel from live backend featured events with INR pricing and interactive slides", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        return jsonResponse({ items: [], total: 0 });
      }
      return jsonResponse({ items: CINEMATIC_EVENTS, total: 3 });
    });

    renderDiscover();

    const hero = await screen.findByRole("region", { name: "Featured Events Carousel" });
    const initialHeading = await within(hero).findByRole("heading", {
      name: "Symphony Under Amber Lights",
    });
    expect(initialHeading).toBeInTheDocument();
    expect(initialHeading.className).toContain("animate-hero-text");
    const initialBackdrop = within(hero).getByAltText("Symphony Under Amber Lights featured backdrop");
    expect(initialBackdrop.className).toContain("animate-hero-reveal");
    expect(initialBackdrop).toHaveAttribute("loading", "eager");
    const bookTicketsLink = within(hero).getByRole("link", { name: /Book Tickets/i });
    expect(bookTicketsLink.parentElement?.className).toContain("animate-hero-cta");
    expect(within(hero).getByText("₹1,500")).toBeInTheDocument();
    expect(bookTicketsLink).toHaveAttribute("href", "/events/evt-1");

    const nextBtn = within(hero).getByRole("button", { name: "Next featured event" });
    await user.click(nextBtn);

    const nextHeading = await within(hero).findByRole("heading", {
      name: "Aarohan Contemporary Dance",
    });
    expect(nextHeading).toBeInTheDocument();
    expect(nextHeading.className).toContain("animate-hero-slide-content");
    expect(
      within(hero).getByAltText("Aarohan Contemporary Dance featured backdrop").className,
    ).toContain("animate-hero-slide");
    expect(within(hero).getByText("₹999")).toBeInTheDocument();
    expect(within(hero).getByRole("link", { name: /Book Tickets/i })).toHaveAttribute(
      "href",
      "/events/evt-2",
    );

    const slide1Tab = within(hero).getByRole("tab", { name: "Slide 1" });
    await user.click(slide1Tab);
    expect(
      await within(hero).findByRole("heading", { name: "Symphony Under Amber Lights" }),
    ).toBeInTheDocument();
  });

  it("renders Featured & Trending spotlight, Explore by Category shortcuts linking to /categories, and user monogram in header", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        return jsonResponse({ items: [], total: 0 });
      }
      if (url.includes("category=LIVE_MUSIC")) {
        return jsonResponse({ items: [CINEMATIC_EVENTS[0]], total: 1 });
      }
      return jsonResponse({ items: CINEMATIC_EVENTS, total: 3 });
    });

    renderDiscover();

    expect(await screen.findByRole("heading", { name: "Featured & Trending" })).toBeInTheDocument();
    expect(screen.getByText("AS")).toBeInTheDocument();
    const headerBanner = screen.getByRole("banner");
    expect(within(headerBanner).getByAltText("AshvaLeela").className).toContain("animate-horse-reveal");

    const categorySection = screen.getByRole("region", { name: "Explore by Category" });
    expect(within(categorySection).getByRole("link", { name: /Theater & Arts/i })).toHaveAttribute(
      "href",
      "/categories?category=THEATER_ARTS",
    );
    expect(within(categorySection).getByRole("link", { name: /Conferences/i })).toHaveAttribute(
      "href",
      "/categories?category=CONFERENCES",
    );
    expect(within(categorySection).getByRole("link", { name: /Sports/i })).toHaveAttribute(
      "href",
      "/categories?category=SPORTS",
    );
    expect(within(categorySection).queryByText(/Symphony evenings/i)).not.toBeInTheDocument();

    const liveMusicShortcut = within(categorySection).getByRole("link", { name: /Live Music/i });
    expect(liveMusicShortcut).toHaveAttribute("href", "/categories?category=LIVE_MUSIC");
    expect(await within(liveMusicShortcut).findByText("1 show")).toBeInTheDocument();

    await user.click(liveMusicShortcut);
    expect(await screen.findByRole("heading", { name: "Browse by Category" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Live Music/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText(/Symphony evenings/i)).toBeInTheDocument();
    expect(await screen.findByText("Symphony Under Amber Lights")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All Categories" }));
    expect(
      await screen.findByRole("heading", { name: "Choose a category to view matching events" }),
    ).toBeInTheDocument();
  });

  it("renders zero hardcoded events when backend returns an empty catalog", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        return jsonResponse({ items: [], total: 0 });
      }
      return jsonResponse({ items: [], total: 0 });
    });

    renderDiscover();

    expect(
      await screen.findByRole("heading", { name: /No live catalog events published yet/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: /No upcoming bookings yet/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Symphony Under Amber Lights")).not.toBeInTheDocument();
    expect(screen.queryByText("Sundown Indie Soundstage")).not.toBeInTheDocument();
  });

  it("renders full-width stacked spotlight cards on mobile without horizontal peeking while preserving desktop 12-column grid", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        return jsonResponse({ items: [], total: 0 });
      }
      return jsonResponse({ items: CINEMATIC_EVENTS, total: 3 });
    });

    renderDiscover();

    const featuredSection = await screen.findByRole("region", { name: "Featured & Trending" });
    const leadHeading = await within(featuredSection).findByRole("heading", {
      name: "Symphony Under Amber Lights",
    });
    const leadCard = leadHeading.closest("article");
    expect(leadCard).not.toBeNull();
    expect(leadCard!.className).toContain("w-full");
    expect(leadCard!.className).not.toContain("w-72");
    expect(leadCard!.className).not.toContain("shrink-0");
    expect(leadCard!.className).toContain("md:col-span-7");

    const spotlightGrid = leadCard!.parentElement;
    expect(spotlightGrid).not.toBeNull();
    expect(spotlightGrid!.className).toContain("grid");
    expect(spotlightGrid!.className).toContain("grid-cols-1");
    expect(spotlightGrid!.className).toContain("md:grid-cols-12");
    expect(spotlightGrid!.className).not.toContain("overflow-x-auto");

    const secondaryHeading = within(featuredSection).getByRole("heading", {
      name: "Aarohan Contemporary Dance",
    });
    const secondaryCard = secondaryHeading.closest("article");
    expect(secondaryCard).not.toBeNull();
    expect(secondaryCard!.className).toContain("w-full");
    expect(secondaryCard!.className).not.toContain("w-72");
    expect(secondaryCard!.className).toContain("sm:flex-row");

    const leadImage = within(leadCard!).getByAltText("Symphony Under Amber Lights");
    expect(leadImage.className).toContain("aspect-[16/9]");
    expect(leadImage.className).toContain("md:h-80");

    const leadCta = within(leadCard!).getByRole("link", { name: "Book Tickets" });
    expect(leadCta.className).toContain("shrink-0");
    expect(leadCta.className).toContain("whitespace-nowrap");
    expect(leadCta.parentElement?.className).toContain("flex-wrap");

    const chipGroup = within(featuredSection).getByRole("group", { name: "Filter trending events" });
    expect(chipGroup.className).toContain("flex-wrap");

    const mobileNav = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(mobileNav.className).toContain("fixed");
    expect(screen.getByRole("contentinfo").className).toContain("pb-16");
  });
});
