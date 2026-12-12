import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getStoredToken, setStoredToken } from "../api/client";
import { AppRoutes } from "../App";
import { AuthProvider } from "../auth/AuthContext";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderAppAt(initialEntries: string[]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const CUSTOMER_USER = {
  id: "user-cust-1",
  full_name: "Ananya Sharma",
  email: "ananya.sharma@ashvaleela.in",
  phone: "+91 98201 44120",
  role: "CUSTOMER" as const,
  created_at: "2025-03-14T10:30:00Z",
};

const ADMIN_USER = {
  id: "user-admin-1",
  full_name: "Organizer Lead",
  email: "admin@ashvaleela.in",
  phone: null,
  role: "ADMIN" as const,
  created_at: "2025-01-05T08:00:00Z",
};

describe("Profile page and editing workflow", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("redirects unauthenticated visitors from /profile to /login", async () => {
    renderAppAt(["/profile"]);
    expect(await screen.findByRole("tab", { name: "Sign In" })).toBeInTheDocument();
  });

  it("renders Stitch Profile view state using verified backend user fields without hardcoded status", async () => {
    setStoredToken("cust-jwt");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(CUSTOMER_USER));

    renderAppAt(["/profile"]);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ananya Sharma" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Select city")).not.toBeInTheDocument();
    expect(screen.getAllByText("ananya.sharma@ashvaleela.in").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Member").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Read-only")).toBeInTheDocument();
    expect(screen.getByText("Personal Information")).toBeInTheDocument();
    expect(screen.getByText("Account Information")).toBeInTheDocument();
    expect(screen.getByText("Account Session")).toBeInTheDocument();
    expect(screen.getByText("March 14, 2025")).toBeInTheDocument();
    expect(screen.getByText("Mobile Number")).toBeInTheDocument();
    expect(screen.getByText("+91 98201 44120")).toBeInTheDocument();

    // Must not hardcode unsupported Account Status = Active
    expect(screen.queryByText("Account Status")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Active$/i)).not.toBeInTheDocument();

    // Avatar displays user initials
    expect(screen.getAllByText("AS").length).toBeGreaterThanOrEqual(1);
  });

  it("navigates to /profile from header profile link, validates edits, cancels cleanly, and saves updates live", async () => {
    const user = userEvent.setup();
    setStoredToken("cust-jwt");

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(
        jsonResponse({
          items: [],
          total: 0,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          items: [],
          total: 0,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ...CUSTOMER_USER,
          full_name: "Ananya Kulkarni",
          phone: "+91 98201 99887",
        }),
      );

    renderAppAt(["/"]);

    const header = await screen.findByRole("banner");
    const desktopProfileLink = within(header).getByRole("link", { name: /Ananya Sharma/i });
    expect(desktopProfileLink).toHaveAttribute("href", "/profile");
    await user.click(desktopProfileLink);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ananya Sharma" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Select city")).not.toBeInTheDocument();

    // Enter edit mode
    await user.click(screen.getByRole("button", { name: /Edit Profile/i }));
    expect(screen.getByText("Editing Profile")).toBeInTheDocument();
    const nameInput = screen.getByLabelText("Full Name");
    expect(nameInput).toHaveFocus();
    expect(nameInput).toHaveValue("Ananya Sharma");

    const emailInput = screen.getByLabelText(/Email Address/i);
    expect(emailInput).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Account Role")).toHaveAttribute("readonly");

    // Client-side validation rejects < 2 characters without sending PATCH
    await user.clear(nameInput);
    await user.type(nameInput, " A ");
    const callsBeforeSubmit = fetchMock.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(
      await screen.findByText(/Full name is required and must be at least 2 characters/i),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.length).toBe(callsBeforeSubmit);

    // Cancel discards edits and restores view mode
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("button", { name: "Save Changes" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Edit Profile/i })).toBeInTheDocument();

    // Re-enter edit mode and save a valid name and mobile number
    await user.click(screen.getByRole("button", { name: /Edit Profile/i }));
    const editInputAgain = screen.getByLabelText("Full Name");
    const phoneInput = screen.getByLabelText("Mobile Number");
    expect(phoneInput).toHaveValue("+91 98201 44120");
    await user.clear(editInputAgain);
    await user.type(editInputAgain, "  Ananya Kulkarni  ");
    await user.clear(phoneInput);
    await user.type(phoneInput, "  +91 98201 99887  ");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    expect(
      await screen.findByText("Your profile details have been updated."),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Your profile details have been updated.",
    );

    // Verify PATCH payload sent trimmed full_name and phone
    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) => url === "/api/auth/me" && init?.method === "PATCH",
    );
    expect(patchCall).toBeDefined();
    expect(JSON.parse(String(patchCall![1]?.body))).toEqual({
      full_name: "Ananya Kulkarni",
      phone: "+91 98201 99887",
    });

    // Heading, phone view, initials, and AppHeader reflect updated details immediately
    expect(
      screen.getByRole("heading", { level: 1, name: "Ananya Kulkarni" }),
    ).toBeInTheDocument();
    expect(screen.getByText("+91 98201 99887")).toBeInTheDocument();
    expect(within(header).getByText("Ananya Kulkarni")).toBeInTheDocument();
    expect(within(header).getAllByText("AK").length).toBeGreaterThanOrEqual(1);
  });

  it("preserves edit form on server error and allows logging out from Account Session", async () => {
    const user = userEvent.setup();
    setStoredToken("admin-jwt");

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Unable to save profile right now." }, 500),
      );

    renderAppAt(["/profile"]);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Organizer Lead" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Administrator").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Not provided")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Edit Profile/i }));
    const nameInput = screen.getByLabelText("Full Name");
    await user.clear(nameInput);
    await user.type(nameInput, "New Lead Name");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unable to save profile right now.");
    expect(screen.getByRole("button", { name: "Save Changes" })).toBeInTheDocument();

    // Log Out button inside Account Session signs out and redirects to /login
    await user.click(screen.getByRole("button", { name: /Log Out/i }));
    await waitFor(() => expect(getStoredToken()).toBeNull());
    expect(await screen.findByRole("tab", { name: "Sign In" })).toBeInTheDocument();
  });
});
