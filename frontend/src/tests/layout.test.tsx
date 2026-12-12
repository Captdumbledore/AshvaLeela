import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AppFooter } from "../components/layout/AppFooter";
import { AppHeader } from "../components/layout/AppHeader";
import { MobileBottomNav } from "../components/layout/MobileBottomNav";

describe("Layout components", () => {
  it("renders guest AppHeader without Admin link and calls city change", async () => {
    const user = userEvent.setup();
    const onCityChange = vi.fn();

    render(
      <MemoryRouter>
        <AppHeader
          user={null}
          selectedCity="all"
          onCityChange={onCityChange}
          onSignOut={vi.fn()}
        />
      </MemoryRouter>,
    );

    const crest = screen.getByAltText("AshvaLeela");
    expect(crest).toHaveAttribute("src", "/images/ashvaleela-crest.jpg");
    expect(crest.className).toContain("h-10");
    expect(crest.className).toContain("md:h-12");

    const brandLink = crest.closest("a");
    expect(brandLink).not.toBeNull();
    expect(brandLink!.className).toContain("focus-visible:outline");
    expect(brandLink!.className).not.toContain("focus:outline-none");

    const headerBar = screen.getByRole("banner").firstElementChild;
    expect(headerBar?.className).toContain("h-16");
    expect(headerBar?.className).toContain("md:h-20");

    const discoverLink = screen.getByRole("link", { name: "Discover" });
    expect(discoverLink).toBeInTheDocument();
    expect(discoverLink.className).toContain("border-b-2");
    expect(screen.getByRole("link", { name: "Categories" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My Bookings" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();

    const signInLink = screen.getByRole("link", { name: "Sign In" });
    expect(signInLink).toBeInTheDocument();
    expect(signInLink.parentElement?.className).toContain("hidden");
    expect(signInLink.parentElement?.className).toContain("md:flex");

    const mobileAccountLink = screen.getByRole("link", { name: "Account and Sign In" });
    expect(mobileAccountLink).toBeInTheDocument();
    expect(mobileAccountLink.className).toContain("md:hidden");

    const citySelect = screen.getByLabelText("Select city");
    expect(citySelect.parentElement?.className).toContain("bg-dark-surface-container");
    expect(citySelect.parentElement?.textContent).toContain("location_on");

    await user.selectOptions(citySelect, "Mumbai");
    expect(onCityChange).toHaveBeenCalledWith("Mumbai");
  });

  it("includes Indian destinations, Dubai & New York, deduplicates dynamic cities, and prevents mobile overflow", () => {
    render(
      <MemoryRouter>
        <AppHeader
          user={null}
          selectedCity="all"
          onCityChange={vi.fn()}
          onSignOut={vi.fn()}
          cities={["kochi", " Mumbai ", "Dubai", "Singapore", "singapore"]}
        />
      </MemoryRouter>,
    );

    const citySelect = screen.getByLabelText("Select city") as HTMLSelectElement;
    expect(citySelect.className).toContain("truncate");
    expect(citySelect.className).toContain("max-w-");

    const optionLabels = Array.from(citySelect.options).map((opt) => opt.textContent?.trim());
    expect(optionLabels[0]).toBe("All Cities");
    expect(citySelect.value).toBe("all");

    const expectedCities = [
      "Kochi",
      "Thiruvananthapuram",
      "Kozhikode",
      "Thrissur",
      "Kollam",
      "Palakkad",
      "Chennai",
      "Hyderabad",
      "Pune",
      "Ahmedabad",
      "Jaipur",
      "Goa",
      "Kolkata",
      "Lucknow",
      "Chandigarh",
      "Indore",
      "Coimbatore",
      "Mysuru",
      "Visakhapatnam",
      "Bhubaneswar",
      "Dubai",
      "New York",
      "Singapore",
    ];
    for (const city of expectedCities) {
      expect(optionLabels).toContain(city);
    }

    // No duplicate city names regardless of casing/whitespace
    const normalized = optionLabels.map((label) => label?.toLowerCase());
    expect(new Set(normalized).size).toBe(normalized.length);
  });

  it("matches Stitch light MobileBottomNav, dashboard Admin icon, and AppFooter clearance", () => {
    render(
      <MemoryRouter initialEntries={["/bookings"]}>
        <MobileBottomNav isAdmin={true} />
        <AppFooter isAdmin={true} />
      </MemoryRouter>,
    );

    const mobileNav = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(mobileNav.className).toContain("bg-light-surface-container-lowest");
    expect(mobileNav.className).toContain("border-light-outline-variant");

    const ticketsLink = within(mobileNav).getByRole("link", { name: /Tickets/ });
    expect(ticketsLink.className).toContain("text-light-primary");
    const discoverTab = within(mobileNav).getByRole("link", { name: /Discover/ });
    expect(discoverTab.className).toContain("text-light-on-surface-variant");

    const adminTab = within(mobileNav).getByRole("link", { name: /Admin/ });
    expect(adminTab.textContent).toContain("dashboard");

    const footer = screen.getByRole("contentinfo");
    expect(footer.className).toContain("pb-16");
    expect(footer.className).toContain("md:pb-0");
    expect(screen.getByAltText("AshvaLeela").className).toContain("h-10");
    expect(screen.getByText("Every event has a story. Be part of it.")).toBeInTheDocument();
    expect(
      screen.queryByText(/Commercial event ticketing/i),
    ).not.toBeInTheDocument();
    const footerNav = within(footer).getByRole("navigation", { name: "Footer navigation" });
    expect(within(footerNav).getByRole("link", { name: "Discover" })).toBeInTheDocument();
    expect(within(footerNav).getByRole("link", { name: "Categories" })).toBeInTheDocument();
    expect(within(footerNav).getByRole("link", { name: "My Bookings" })).toBeInTheDocument();
    expect(screen.getByText("© 2026 AshvaLeela").className).toContain("font-mono");
  });

  it("shows Admin navigation link only for ADMIN users", () => {
    render(
      <MemoryRouter>
        <AppHeader
          user={{ full_name: "Site Admin", role: "ADMIN" }}
          selectedCity="all"
          onCityChange={vi.fn()}
          onSignOut={vi.fn()}
        />
        <MobileBottomNav isAdmin={true} />
        <AppFooter isAdmin={true} />
      </MemoryRouter>,
    );

    expect(screen.getByText("Site Admin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign Out" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Admin/ }).length).toBeGreaterThanOrEqual(2);

    const profileLinks = screen.getAllByRole("link", { name: /Profile/i });
    expect(profileLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of profileLinks) {
      expect(link).toHaveAttribute("href", "/profile");
    }
  });

  it("hides Admin tab in MobileBottomNav and AppFooter for customers", () => {
    render(
      <MemoryRouter>
        <MobileBottomNav isAdmin={false} />
        <AppFooter isAdmin={false} />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: /Tickets/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Admin/ })).not.toBeInTheDocument();
  });

  it("shows location selector on Discover and Categories and hides it on My Bookings, Admin, and Profile", () => {
    const adminUser = { full_name: "Site Admin", role: "ADMIN" };

    const visibleRoutes = ["/", "/categories", "/categories?category=LIVE_MUSIC"];
    for (const route of visibleRoutes) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[route]}>
          <AppHeader
            user={adminUser}
            selectedCity="Mumbai"
            onCityChange={vi.fn()}
            onSignOut={vi.fn()}
          />
        </MemoryRouter>,
      );

      const citySelect = screen.getByLabelText("Select city") as HTMLSelectElement;
      expect(citySelect).toBeInTheDocument();
      expect(citySelect.value).toBe("Mumbai");
      expect(screen.getByLabelText("Profile for Site Admin").className).toContain("lg:border-l");
      unmount();
    }

    const hiddenRoutes = [
      "/bookings",
      "/bookings/booking-123",
      "/admin",
      "/admin/events/new",
      "/admin/events/evt-1/edit",
      "/profile",
    ];
    for (const route of hiddenRoutes) {
      const { unmount } = render(
        <MemoryRouter initialEntries={[route]}>
          <AppHeader
            user={adminUser}
            selectedCity="Mumbai"
            onCityChange={vi.fn()}
            onSignOut={vi.fn()}
          />
          <MobileBottomNav isAdmin={true} />
        </MemoryRouter>,
      );

      expect(screen.queryByLabelText("Select city")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Profile for Site Admin").className).not.toContain("lg:border-l");
      expect(screen.getByRole("button", { name: "Sign Out" })).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "Mobile navigation" })).toBeInTheDocument();
      unmount();
    }
  });
});
