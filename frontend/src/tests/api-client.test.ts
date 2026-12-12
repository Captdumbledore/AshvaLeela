import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import { clearStoredToken, getStoredToken, setStoredToken, setUnauthorizedHandler } from "../api/client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("API client", () => {
  beforeEach(() => {
    localStorage.clear();
    setUnauthorizedHandler(null);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    setUnauthorizedHandler(null);
  });

  it("attaches Bearer token when stored and omits it when unauthenticated", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          id: "u1",
          full_name: "Ananya Sharma",
          email: "ananya@example.com",
          phone: null,
          role: "CUSTOMER",
          created_at: "2026-12-11T10:00:00Z",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: "jwt-123",
          token_type: "bearer",
          user: {
            id: "u1",
            full_name: "Ananya Sharma",
            email: "ananya@example.com",
            phone: null,
            role: "CUSTOMER",
            created_at: "2026-12-11T10:00:00Z",
          },
        }),
      );

    setStoredToken("my-token");
    await api.auth.getMe();

    const [meUrl, meInit] = fetchMock.mock.calls[0];
    expect(meUrl).toBe("/api/auth/me");
    expect((meInit?.headers as Headers).get("Authorization")).toBe("Bearer my-token");

    clearStoredToken();
    expect(getStoredToken()).toBeNull();

    await api.auth.login({ email: "ananya@example.com", password: "Password123!" });
    const [loginUrl, loginInit] = fetchMock.mock.calls[1];
    expect(loginUrl).toBe("/api/auth/login");
    expect((loginInit?.headers as Headers).get("Authorization")).toBeNull();
  });

  it("posts registration payload without a role field", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse(
        {
          access_token: "new-jwt",
          token_type: "bearer",
          user: {
            id: "u2",
            full_name: "Rohan Kulkarni",
            email: "rohan@example.com",
            phone: "+91 98201 44120",
            role: "CUSTOMER",
            created_at: "2026-12-11T10:00:00Z",
          },
        },
        201,
      ),
    );

    await api.auth.register({
      full_name: "Rohan Kulkarni",
      email: "rohan@example.com",
      password: "Password123!",
      phone: "+91 98201 44120",
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/auth/register");
    expect(init?.method).toBe("POST");
    const sent = JSON.parse(String(init?.body));
    expect(sent).not.toHaveProperty("role");
    expect(sent).toEqual({
      full_name: "Rohan Kulkarni",
      email: "rohan@example.com",
      password: "Password123!",
      phone: "+91 98201 44120",
    });
  });

  it("parses AppError detail/code and invokes unauthorized handler on 401", async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    setStoredToken("expired-jwt");

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({ detail: "Token has expired.", code: "TOKEN_EXPIRED" }, 401),
    );

    await expect(api.auth.getMe()).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      code: "TOKEN_EXPIRED",
      message: "Token has expired.",
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("does not trigger unauthorized handler on 403 Forbidden or 401 login attempt", async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    setStoredToken("customer-jwt");

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Administrator access required", code: "FORBIDDEN" }, 403),
      )
      .mockResolvedValueOnce(
        jsonResponse({ detail: "Invalid email or password.", code: "INVALID_CREDENTIALS" }, 401),
      );

    await expect(api.admin.getDashboard()).rejects.toBeInstanceOf(ApiError);
    await expect(
      api.auth.login({ email: "user@example.com", password: "wrong" }),
    ).rejects.toMatchObject({ status: 401, code: "INVALID_CREDENTIALS" });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("parses FastAPI 422 validation error arrays cleanly", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse(
        {
          detail: [
            {
              type: "string_too_short",
              loc: ["body", "password"],
              msg: "String should have at least 8 characters",
            },
          ],
        },
        422,
      ),
    );

    try {
      await api.auth.register({
        full_name: "Test User",
        email: "test@example.com",
        password: "short",
      });
      expect.unreachable("Expected ApiError");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const apiErr = error as ApiError;
      expect(apiErr.status).toBe(422);
      expect(apiErr.code).toBe("VALIDATION_ERROR");
      expect(apiErr.message).toContain("at least 8 characters");
      expect(apiErr.validationErrors).toEqual([
        { field: "password", message: "String should have at least 8 characters" },
      ]);
    }
  });

  it("uploads event image via FormData with Bearer token, progress callbacks, and 401/413 error handling", async () => {
    const OriginalXhr = globalThis.XMLHttpRequest;
    const progressEvents: number[] = [];
    let capturedHeaders: Record<string, string> = {};
    let capturedMethod = "";
    let capturedUrl = "";
    let capturedBody: FormData | undefined;
    let mockStatus = 201;
    let mockResponseText = JSON.stringify({
      image_url: "/uploads/events/test-abc.png",
      filename: "test-abc.png",
      content_type: "image/png",
      size_bytes: 500,
    });

    class MockXHR {
      upload: { onprogress?: (ev: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      status = 200;
      statusText = "";
      responseText = "";

      open(method: string, url: string) {
        capturedMethod = method;
        capturedUrl = url;
      }

      setRequestHeader(name: string, value: string) {
        capturedHeaders[name] = value;
      }

      send(body: FormData) {
        capturedBody = body;
        this.upload.onprogress?.({ lengthComputable: true, loaded: 250, total: 500 });
        this.status = mockStatus;
        this.responseText = mockResponseText;
        this.onload?.();
      }
    }

    globalThis.XMLHttpRequest = MockXHR as unknown as typeof XMLHttpRequest;
    try {
      setStoredToken("adm-jwt");
      const file = new File(["png"], "poster.png", { type: "image/png" });
      const res = await api.admin.uploadEventImage(file, (pct) => progressEvents.push(pct));

      expect(capturedMethod).toBe("POST");
      expect(capturedUrl).toBe("/api/admin/uploads/event-image");
      expect(capturedHeaders.Authorization).toBe("Bearer adm-jwt");
      expect((capturedBody as FormData | undefined)?.get("file")).toBe(file);
      expect(progressEvents).toEqual([0, 50, 100]);
      expect(res.image_url).toBe("/uploads/events/test-abc.png");

      const onUnauthorized = vi.fn();
      setUnauthorizedHandler(onUnauthorized);
      mockStatus = 401;
      mockResponseText = JSON.stringify({ detail: "Token expired", code: "TOKEN_EXPIRED" });

      await expect(api.admin.uploadEventImage(file)).rejects.toMatchObject({
        status: 401,
        code: "TOKEN_EXPIRED",
      });
      expect(onUnauthorized).toHaveBeenCalledTimes(1);

      mockStatus = 413;
      mockResponseText = JSON.stringify({
        detail: "Image exceeds the maximum allowed size of 5 MB.",
        code: "FILE_TOO_LARGE",
      });
      await expect(api.admin.uploadEventImage(file)).rejects.toMatchObject({
        status: 413,
        code: "FILE_TOO_LARGE",
      });
    } finally {
      globalThis.XMLHttpRequest = OriginalXhr;
    }
  });

  it("sends PATCH /api/auth/me with Bearer token, full_name, and optional phone", async () => {
    setStoredToken("member-jwt");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        id: "u1",
        full_name: "Ananya Kulkarni",
        email: "ananya@example.com",
        phone: "+91 98201 44120",
        role: "CUSTOMER",
        created_at: "2025-03-14T10:00:00Z",
      }),
    );

    const updated = await api.auth.updateMe({
      full_name: "Ananya Kulkarni",
      phone: "+91 98201 44120",
    });
    expect(updated.full_name).toBe("Ananya Kulkarni");
    expect(updated.phone).toBe("+91 98201 44120");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/auth/me");
    expect(init?.method).toBe("PATCH");
    expect((init?.headers as Headers).get("Authorization")).toBe("Bearer member-jwt");
    expect(JSON.parse(String(init?.body))).toEqual({
      full_name: "Ananya Kulkarni",
      phone: "+91 98201 44120",
    });
  });
});
