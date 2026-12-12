import type {
  AddSeatsRequest,
  AdminDashboardOut,
  BookEventRequest,
  BookingDetailOut,
  BookingFilterOption,
  BookingListOut,
  CancelBookingRequest,
  CreateEventRequest,
  EventCategory,
  EventDetailOut,
  EventImageUploadOut,
  EventListOut,
  EventSeatMapOut,
  EventSortOption,
  LoginRequest,
  RegisterRequest,
  TicketTierOut,
  TokenResponse,
  UpdateEventRequest,
  UpdateProfileRequest,
  UserOut,
} from "./types";

export const TOKEN_STORAGE_KEY = "ashvaleela_access_token";

type UnauthorizedHandler = () => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly validationErrors: Array<{ field: string; message: string }>;

  constructor(
    message: string,
    status: number,
    code = "HTTP_ERROR",
    validationErrors: Array<{ field: string; message: string }> = []
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.validationErrors = validationErrors;
  }
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage unavailability cleanly
  }
}

export function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage unavailability cleanly
  }
}

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (!configured) {
    return "";
  }
  return configured.replace(/\/+$/, "");
}

function buildQuery(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, value);
    }
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}

interface RawValidationItem {
  loc?: Array<string | number>;
  msg?: string;
}

interface RawErrorBody {
  detail?: string | RawValidationItem[];
  code?: string;
}

function buildApiErrorFromBody(
  status: number,
  statusText: string,
  data: RawErrorBody | null
): ApiError {
  const fallbackMessage = statusText || `Request failed (${status})`;
  if (data) {
    if (Array.isArray(data.detail)) {
      const validationErrors = data.detail.map((item) => {
        const loc = item.loc ?? [];
        const field = String(loc[loc.length - 1] ?? "request");
        return {
          field,
          message: item.msg ?? "Invalid value",
        };
      });
      const combined = validationErrors.map((err) => err.message).join(" ");
      return new ApiError(
        combined || "Validation error.",
        status,
        "VALIDATION_ERROR",
        validationErrors
      );
    }
    if (typeof data.detail === "string" && data.detail.length > 0) {
      return new ApiError(data.detail, status, data.code ?? "HTTP_ERROR");
    }
  }
  return new ApiError(fallbackMessage, status, "HTTP_ERROR");
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as RawErrorBody;
    return buildApiErrorFromBody(response.status, response.statusText, data);
  } catch {
    return buildApiErrorFromBody(response.status, response.statusText, null);
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
  headers?: Record<string, string>;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, headers: extraHeaders } = options;
  const headers = new Headers(extraHeaders);

  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Unable to reach server. Please check your connection.", 0, "NETWORK_ERROR");
  }

  if (!response.ok) {
    const apiError = await parseErrorResponse(response);
    if (apiError.status === 401 && auth) {
      unauthorizedHandler?.();
    }
    throw apiError;
  }

  return (await response.json()) as T;
}

export interface EventListQuery {
  city?: string;
  category?: EventCategory;
  sort?: EventSortOption;
  q?: string;
}

export const api = {
  auth: {
    register(payload: RegisterRequest): Promise<TokenResponse> {
      // Public registration intentionally permits only customer profile fields (never role).
      const safePayload: RegisterRequest = {
        full_name: payload.full_name,
        email: payload.email,
        password: payload.password,
        ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
      };
      return request<TokenResponse>("/api/auth/register", {
        method: "POST",
        body: safePayload,
        auth: false,
      });
    },
    login(payload: LoginRequest): Promise<TokenResponse> {
      return request<TokenResponse>("/api/auth/login", {
        method: "POST",
        body: payload,
        auth: false,
      });
    },
    getMe(): Promise<UserOut> {
      return request<UserOut>("/api/auth/me", { method: "GET", auth: true });
    },
    updateMe(payload: UpdateProfileRequest): Promise<UserOut> {
      const safePayload: UpdateProfileRequest = {
        full_name: payload.full_name,
        ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
      };
      return request<UserOut>("/api/auth/me", {
        method: "PATCH",
        body: safePayload,
        auth: true,
      });
    },
  },
  events: {
    list(params: Omit<EventListQuery, "q"> = {}): Promise<EventListOut> {
      const qs = buildQuery({
        city: params.city,
        category: params.category,
        sort: params.sort,
      });
      return request<EventListOut>(`/api/events${qs}`);
    },
    search(params: EventListQuery = {}): Promise<EventListOut> {
      const qs = buildQuery({
        q: params.q,
        city: params.city,
        category: params.category,
        sort: params.sort,
      });
      return request<EventListOut>(`/api/events/search${qs}`);
    },
    getById(eventId: string): Promise<EventDetailOut> {
      return request<EventDetailOut>(`/api/events/${eventId}`);
    },
    getSeats(eventId: string): Promise<EventSeatMapOut> {
      return request<EventSeatMapOut>(`/api/events/${eventId}/seats`);
    },
  },
  bookings: {
    bookEvent(
      eventId: string,
      payload: BookEventRequest,
      idempotencyKey?: string
    ): Promise<BookingDetailOut> {
      return request<BookingDetailOut>(`/api/events/${eventId}/book`, {
        method: "POST",
        body: payload,
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
      });
    },
    getMyBookings(filter: BookingFilterOption = "all"): Promise<BookingListOut> {
      const qs = buildQuery({ filter });
      return request<BookingListOut>(`/api/bookings/me${qs}`);
    },
    getById(bookingId: string): Promise<BookingDetailOut> {
      return request<BookingDetailOut>(`/api/bookings/${bookingId}`);
    },
    cancel(bookingId: string, payload?: CancelBookingRequest): Promise<BookingDetailOut> {
      return request<BookingDetailOut>(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
        body: payload ?? {},
      });
    },
  },
  admin: {
    getDashboard(q?: string): Promise<AdminDashboardOut> {
      const qs = buildQuery({ q });
      return request<AdminDashboardOut>(`/api/admin/dashboard${qs}`);
    },
    createEvent(payload: CreateEventRequest): Promise<EventDetailOut> {
      return request<EventDetailOut>("/api/events", {
        method: "POST",
        body: payload,
      });
    },
    updateEvent(eventId: string, payload: UpdateEventRequest): Promise<EventDetailOut> {
      return request<EventDetailOut>(`/api/events/${eventId}`, {
        method: "PUT",
        body: payload,
      });
    },
    deleteEvent(eventId: string): Promise<{ detail: string; id: string }> {
      return request<{ detail: string; id: string }>(`/api/events/${eventId}`, {
        method: "DELETE",
      });
    },
    addSeats(eventId: string, payload: AddSeatsRequest): Promise<TicketTierOut> {
      return request<TicketTierOut>(`/api/events/${eventId}/add-seats`, {
        method: "POST",
        body: payload,
      });
    },
    uploadEventImage(
      file: File,
      onProgress?: (percent: number) => void
    ): Promise<EventImageUploadOut> {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${getApiBaseUrl()}/api/admin/uploads/event-image`);

        const token = getStoredToken();
        if (token) {
          xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        }

        if (xhr.upload) {
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) {
              const pct = Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100)));
              onProgress?.(pct);
            }
          };
        }

        xhr.onload = () => {
          let parsed: unknown = null;
          try {
            parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
          } catch {
            parsed = null;
          }

          if (xhr.status >= 200 && xhr.status < 300 && parsed && typeof parsed === "object") {
            onProgress?.(100);
            resolve(parsed as EventImageUploadOut);
            return;
          }

          const apiError = buildApiErrorFromBody(
            xhr.status,
            xhr.statusText,
            (parsed as RawErrorBody | null) ?? null
          );
          if (apiError.status === 401) {
            unauthorizedHandler?.();
          }
          reject(apiError);
        };

        xhr.onerror = () => {
          reject(
            new ApiError(
              "Unable to reach server. Please check your connection.",
              0,
              "NETWORK_ERROR"
            )
          );
        };

        const formData = new FormData();
        formData.append("file", file);
        onProgress?.(0);
        xhr.send(formData);
      });
    },
  },
};
