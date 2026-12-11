import { render, screen } from "@testing-library/react";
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

    expect(screen.getByAltText("AshvaLeela")).toHaveAttribute("src", "/images/ashvaleela-crest.jpg");
    expect(screen.getByRole("link", { name: "Discover" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My Bookings" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Select city"), "Mumbai");
    expect(onCityChange).toHaveBeenCalledWith("Mumbai");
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
});
