import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getStoredToken, setStoredToken } from "../api/client";
import { AuthProvider, useAuth } from "../auth/AuthContext";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeJwtWithRole(role: string): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = btoa(JSON.stringify({ sub: "user-1", role }));
  return `${header}.${payload}.fakesig`;
}

function AuthHarness() {
  const { user, isLoading, sessionExpired, login, register, logout, updateProfile } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="expired">{String(sessionExpired)}</span>
      <span data-testid="user-name">{user?.full_name ?? "none"}</span>
      <span data-testid="user-email">{user?.email ?? "none"}</span>
      <span data-testid="user-role">{user?.role ?? "none"}</span>
      <button
        type="button"
        onClick={() => void login({ email: "ananya@example.com", password: "Password123!" })}
      >
        Do Login
      </button>
      <button
        type="button"
        onClick={() =>
          void register({
            full_name: "Rohan",
            email: "rohan@example.com",
            password: "Password123!",
          })
        }
      >
        Do Register
      </button>
      <button
        type="button"
        onClick={() => void updateProfile({ full_name: "Ananya Kulkarni" })}
      >
        Do Update Profile
      </button>
      <button type="button" onClick={logout}>
        Do Logout
      </button>
    </div>
  );
}

describe("AuthContext", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("hydrates session via /api/auth/me and trusts backend role instead of JWT claim", async () => {
    setStoredToken(makeJwtWithRole("ADMIN"));

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        id: "user-1",
        full_name: "Ananya Sharma",
        email: "ananya@example.com",
        phone: null,
        role: "CUSTOMER",
        created_at: "2026-12-11T10:00:00Z",
      }),
    );

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(screen.getByTestId("user-email")).toHaveTextContent("ananya@example.com");
    expect(screen.getByTestId("user-role")).toHaveTextContent("CUSTOMER");
    expect(screen.getByTestId("expired")).toHaveTextContent("false");
  });

  it("clears expired token and marks sessionExpired when /api/auth/me returns 401", async () => {
    setStoredToken("expired-jwt");

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "Token has expired.", code: "TOKEN_EXPIRED" }, 401),
    );

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("loading")).toHaveTextContent("false"));
    expect(screen.getByTestId("user-email")).toHaveTextContent("none");
    expect(screen.getByTestId("expired")).toHaveTextContent("true");
    expect(getStoredToken()).toBeNull();
  });

  it("logs in, registers, persists token, and clears session on logout", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: "login-token",
          token_type: "bearer",
          user: {
            id: "u1",
            full_name: "Ananya Sharma",
            email: "ananya@example.com",
            phone: null,
            role: "ADMIN",
            created_at: "2026-12-11T10:00:00Z",
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            access_token: "reg-token",
            token_type: "bearer",
            user: {
              id: "u2",
              full_name: "Rohan",
              email: "rohan@example.com",
              phone: null,
              role: "CUSTOMER",
              created_at: "2026-12-11T10:00:00Z",
            },
          },
          201,
        ),
      );

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Do Login" }));
    await waitFor(() => expect(screen.getByTestId("user-role")).toHaveTextContent("ADMIN"));
    expect(getStoredToken()).toBe("login-token");

    await user.click(screen.getByRole("button", { name: "Do Register" }));
    await waitFor(() => expect(screen.getByTestId("user-email")).toHaveTextContent("rohan@example.com"));
    expect(getStoredToken()).toBe("reg-token");

    await user.click(screen.getByRole("button", { name: "Do Logout" }));
    expect(screen.getByTestId("user-email")).toHaveTextContent("none");
    expect(getStoredToken()).toBeNull();
  });

  it("updates authenticated user state via updateProfile", async () => {
    const user = userEvent.setup();
    setStoredToken("valid-jwt");
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          id: "u1",
          full_name: "Ananya Sharma",
          email: "ananya@example.com",
          phone: null,
          role: "CUSTOMER",
          created_at: "2025-03-14T10:00:00Z",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: "u1",
          full_name: "Ananya Kulkarni",
          email: "ananya@example.com",
          phone: null,
          role: "CUSTOMER",
          created_at: "2025-03-14T10:00:00Z",
        }),
      );

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("user-name")).toHaveTextContent("Ananya Sharma"));
    await user.click(screen.getByRole("button", { name: "Do Update Profile" }));
    await waitFor(() => expect(screen.getByTestId("user-name")).toHaveTextContent("Ananya Kulkarni"));
  });
});
