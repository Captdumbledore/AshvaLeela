import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { api, setStoredToken } from "../api/client";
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

const EVENT_WITH_UPLOADED_IMAGE = {
  id: "evt-img-1",
  event_code: "AL-2027-0050",
  title: "Royal Sitara Night",
  description: "Classical fusion concert.",
  category: "LIVE_MUSIC",
  status: "ON_SALE",
  venue_name: "NCPA Grand Theatre",
  city: "Mumbai",
  event_date: "2027-12-22T19:30:00+05:30",
  doors_open_time: "18:45:00",
  duration_minutes: 120,
  gate_info: "Gate B",
  image_url: "/uploads/events/original-poster.png",
  is_featured: true,
  currency: "INR",
  min_price_paise: 150000,
  total_capacity: 60,
  total_available_seats: 25,
  tiers: [
    {
      id: "tier-ga-1",
      event_id: "evt-img-1",
      name: "General Standing",
      description: "Main hall",
      price_paise: 150000,
      currency: "INR",
      is_assigned_seating: false,
      total_capacity: 60,
      available_seats: 25,
    },
  ],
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

describe("Event image upload and rendering", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, "createObjectURL", {
        writable: true,
        value: vi.fn(() => "blob:mock-preview"),
      });
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-preview");
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, "revokeObjectURL", {
        writable: true,
        value: vi.fn(),
      });
    }
  });

  it("renders upload control instead of external URL text field on Create Event and uploads image with preview", async () => {
    const user = userEvent.setup();
    setStoredToken("adm-jwt");

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(
        jsonResponse(
          {
            ...EVENT_WITH_UPLOADED_IMAGE,
            image_url: "/uploads/events/uploaded-banner.png",
          },
          201,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 1,
          avg_occupancy_pct: 0,
          total_seats_remaining: 60,
          events: [],
        }),
      );

    const uploadSpy = vi
      .spyOn(api.admin, "uploadEventImage")
      .mockImplementation(async (_file, onProgress) => {
        onProgress?.(45);
        return {
          image_url: "/uploads/events/uploaded-banner.png",
          filename: "uploaded-banner.png",
          content_type: "image/png",
          size_bytes: 128,
        };
      });

    renderRoute("/admin/events/new");
    expect(await screen.findByRole("heading", { name: "Create Event" })).toBeInTheDocument();

    // External image URL text field must no longer exist
    expect(screen.queryByLabelText(/Image URL/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upload Image/i })).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Event Poster Image/i) as HTMLInputElement;
    const validFile = new File(["png-bytes"], "poster.png", { type: "image/png" });
    await user.upload(fileInput, validFile);

    await waitFor(() => expect(uploadSpy).toHaveBeenCalledTimes(1));
    const preview = await screen.findByAltText("Event poster preview");
    expect(preview).toHaveAttribute("src", "/uploads/events/uploaded-banner.png");

    await user.type(screen.getByLabelText("Event Title *"), "Royal Sitara Night");
    await user.type(screen.getByLabelText("Venue Name *"), "NCPA Grand Theatre");
    await user.type(screen.getByLabelText("City *"), "Mumbai");
    fireEvent.change(screen.getByLabelText("Event Date & Time *"), {
      target: { value: "2027-12-22T19:30" },
    });
    await user.type(screen.getByLabelText("Description *"), "Classical fusion concert.");

    await user.click(screen.getByRole("button", { name: "Publish Event" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const createBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(createBody.image_url).toBe("/uploads/events/uploaded-banner.png");
  });

  it("rejects unsupported formats and oversized files client-side before uploading", async () => {
    setStoredToken("adm-jwt");

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse(ADMIN_USER));
    const uploadSpy = vi.spyOn(api.admin, "uploadEventImage");

    renderRoute("/admin/events/new");
    expect(await screen.findByRole("heading", { name: "Create Event" })).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Event Poster Image/i) as HTMLInputElement;

    const badFile = new File(["<svg></svg>"], "vector.svg", { type: "image/svg+xml" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /JPG, JPEG, PNG, or WebP/i,
    );
    expect(uploadSpy).not.toHaveBeenCalled();

    const bigFile = new File(["x"], "huge.png", { type: "image/png" });
    Object.defineProperty(bigFile, "size", { value: 5 * 1024 * 1024 + 1 });
    fireEvent.change(fileInput, { target: { files: [bigFile] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/5 MB/i);
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it("allows replacing an existing event image when editing and submits updated image_url", async () => {
    const user = userEvent.setup();
    setStoredToken("adm-jwt");

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(EVENT_WITH_UPLOADED_IMAGE))
      .mockResolvedValueOnce(
        jsonResponse({
          event_id: "evt-img-1",
          event_code: "AL-2027-0050",
          title: "Royal Sitara Night",
          status: "ON_SALE",
          currency: "INR",
          tiers: EVENT_WITH_UPLOADED_IMAGE.tiers,
          seats: [],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ...EVENT_WITH_UPLOADED_IMAGE,
          image_url: "/uploads/events/replacement.webp",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 0,
          gross_revenue_paise: 0,
          currency: "INR",
          active_events_count: 1,
          avg_occupancy_pct: 0,
          total_seats_remaining: 25,
          events: [],
        }),
      );

    vi.spyOn(api.admin, "uploadEventImage").mockResolvedValueOnce({
      image_url: "/uploads/events/replacement.webp",
      filename: "replacement.webp",
      content_type: "image/webp",
      size_bytes: 256,
    });

    renderRoute("/admin/events/evt-img-1/edit");
    const existingPreview = await screen.findByAltText("Event poster preview");
    expect(existingPreview).toHaveAttribute("src", "/uploads/events/original-poster.png");
    expect(screen.getByRole("button", { name: /Replace Image/i })).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Event Poster Image/i);
    const webpFile = new File(["webp"], "new-cover.webp", { type: "image/webp" });
    await user.upload(fileInput, webpFile);

    await waitFor(() =>
      expect(screen.getByAltText("Event poster preview")).toHaveAttribute(
        "src",
        "/uploads/events/replacement.webp",
      ),
    );

    await user.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(5));
    const putBody = JSON.parse(String(fetchMock.mock.calls[3][1]?.body));
    expect(putBody.image_url).toBe("/uploads/events/replacement.webp");
  });

  it("renders uploaded event image on Discovery cards and Event Details page", async () => {
    setStoredToken("cust-jwt");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/auth/me")) {
        return jsonResponse(CUSTOMER_USER);
      }
      if (url.includes("/api/bookings/me")) {
        return jsonResponse({ items: [], total: 0 });
      }
      return jsonResponse({ items: [EVENT_WITH_UPLOADED_IMAGE], total: 1 });
    });

    renderRoute("/");
    const cardImg = await screen.findByAltText("Royal Sitara Night");
    expect(cardImg).toHaveAttribute("src", "/uploads/events/original-poster.png");

    vi.restoreAllMocks();
    setStoredToken("cust-jwt");
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(CUSTOMER_USER))
      .mockResolvedValueOnce(jsonResponse(EVENT_WITH_UPLOADED_IMAGE))
      .mockResolvedValueOnce(
        jsonResponse({
          event_id: "evt-img-1",
          event_code: "AL-2027-0050",
          title: "Royal Sitara Night",
          status: "ON_SALE",
          currency: "INR",
          tiers: EVENT_WITH_UPLOADED_IMAGE.tiers,
          seats: [],
        }),
      );

    renderRoute("/events/evt-img-1");
    const detailImg = await screen.findByAltText("Royal Sitara Night");
    expect(detailImg).toHaveAttribute("src", "/uploads/events/original-poster.png");
  });

  it("shows upload progress, preserves prior image on upload error, supports removal, and renders thumbnail in Admin Dashboard", async () => {
    const user = userEvent.setup();
    setStoredToken("adm-jwt");

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(jsonResponse(EVENT_WITH_UPLOADED_IMAGE))
      .mockResolvedValueOnce(
        jsonResponse({
          event_id: "evt-img-1",
          event_code: "AL-2027-0050",
          title: "Royal Sitara Night",
          status: "ON_SALE",
          currency: "INR",
          tiers: EVENT_WITH_UPLOADED_IMAGE.tiers,
          seats: [],
        }),
      );

    let rejectUpload!: (err: Error) => void;
    vi.spyOn(api.admin, "uploadEventImage").mockImplementationOnce(
      (_file, onProgress) =>
        new Promise((_resolve, reject) => {
          onProgress?.(60);
          rejectUpload = reject;
        }),
    );

    renderRoute("/admin/events/evt-img-1/edit");
    expect(await screen.findByAltText("Event poster preview")).toHaveAttribute(
      "src",
      "/uploads/events/original-poster.png",
    );

    const fileInput = screen.getByLabelText(/Event Poster Image/i);
    const replacement = new File(["bad"], "bad-bytes.png", { type: "image/png" });
    await user.upload(fileInput, replacement);

    const progressbar = await screen.findByRole("progressbar", { name: "Image upload progress" });
    expect(progressbar).toHaveAttribute("aria-valuenow", "60");

    rejectUpload(new Error("Invalid content"));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Unable to upload image. Please try again."),
    );
    expect(screen.getByAltText("Event poster preview")).toHaveAttribute(
      "src",
      "/uploads/events/original-poster.png",
    );

    await user.click(screen.getByRole("button", { name: "Remove Image" }));
    expect(screen.queryByAltText("Event poster preview")).not.toBeInTheDocument();

    // Admin dashboard thumbnail check
    vi.restoreAllMocks();
    setStoredToken("adm-jwt");
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse(ADMIN_USER))
      .mockResolvedValueOnce(
        jsonResponse({
          tickets_sold_30d: 10,
          gross_revenue_paise: 1500000,
          currency: "INR",
          active_events_count: 1,
          avg_occupancy_pct: 58.3,
          total_seats_remaining: 25,
          events: [EVENT_WITH_UPLOADED_IMAGE],
        }),
      );

    renderRoute("/admin");
    const thumb = await screen.findByAltText("Royal Sitara Night poster");
    expect(thumb).toHaveAttribute("src", "/uploads/events/original-poster.png");
  });
});
