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

function renderAppAt(initialEntries: string[]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Protected routes and AuthPage", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("redirects unauthenticated users from protected routes to /login without deferred OAuth/passkeys", async () => {
    renderAppAt(["/bookings"]);

    expect(await screen.findByRole("tab", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Create Account" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Google/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Passkey/i })).not.toBeInTheDocument();
  });

  it("shows session verification loading state and session-expired banner after 401", async () => {
    setStoredToken("expired-jwt");
    let resolveFetch!: (value: Response) => void;
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    renderAppAt(["/"]);
    expect(screen.getByRole("status")).toHaveTextContent(/Verifying session/i);

    resolveFetch(jsonResponse({ detail: "Token has expired.", code: "TOKEN_EXPIRED" }, 401));

    expect(
      await screen.findByText(/Your session has expired\. Please sign in again\./i),
    ).toBeInTheDocument();
  });

  it("blocks CUSTOMER role from /admin with 403 Forbidden and allows ADMIN role", async () => {
    setStoredToken("customer-jwt");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        id: "cust-1",
        full_name: "Ananya Sharma",
        email: "ananya@example.com",
        phone: null,
        role: "CUSTOMER",
        created_at: "2026-12-11T10:00:00Z",
      }),
    );

    const { unmount } = renderAppAt(["/admin"]);
    expect(await screen.findByText(/403/i)).toBeInTheDocument();
    expect(screen.getByText(/Administrator access required/i)).toBeInTheDocument();
    unmount();

    localStorage.clear();
    setStoredToken("admin-jwt");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        id: "admin-1",
        full_name: "Vikram Rao",
        email: "admin@example.com",
        phone: null,
        role: "ADMIN",
        created_at: "2026-12-11T10:00:00Z",
      }),
    );

    renderAppAt(["/admin"]);
    expect(
      await screen.findByRole("heading", { name: /Events & Seat Inventory/i }),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Sign Out" }));
    expect(await screen.findByRole("tab", { name: "Sign In" })).toBeInTheDocument();
  });

  it("handles login error 401, registration 409 conflict, and omits any role selector on signup", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Invalid email or password.", code: "INVALID_CREDENTIALS" }, 401),
      )
      .mockResolvedValueOnce(
        jsonResponse({ detail: "An account with this email already exists.", code: "EMAIL_EXISTS" }, 409),
      );

    renderAppAt(["/login"]);

    await user.type(screen.getByLabelText("Email address"), "ananya@example.com");
    await user.type(screen.getByLabelText("Password"), "wrongpass");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");

    await user.click(screen.getByRole("tab", { name: "Create Account" }));
    expect(screen.queryByLabelText(/Role/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Full name"), "Rohan Kulkarni");
    await user.type(screen.getByLabelText("Email address"), "ananya@example.com");
    await user.type(screen.getByLabelText("Create password"), "Password123!");
    await user.click(screen.getByRole("button", { name: "Create Account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An account with this email already exists.",
    );
  });

  it("opens directly on Create Account tab when navigated with ?mode=register and signs in cleanly", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse(
        {
          access_token: "fresh-jwt",
          token_type: "bearer",
          user: {
            id: "u3",
            full_name: "Meera Nair",
            email: "meera@example.com",
            phone: null,
            role: "CUSTOMER",
            created_at: "2026-12-11T10:00:00Z",
          },
        },
        201,
      ),
    );

    renderAppAt(["/login?mode=register"]);
    expect(screen.getByRole("tab", { name: "Create Account" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await user.type(screen.getByLabelText("Full name"), "Meera Nair");
    await user.type(screen.getByLabelText("Email address"), "meera@example.com");
    await user.type(screen.getByLabelText("Create password"), "Password123!");
    await user.click(screen.getByRole("button", { name: "Create Account" }));

    await waitFor(() => expect(screen.getByText(/Welcome, Meera Nair/i)).toBeInTheDocument());
  });
});
