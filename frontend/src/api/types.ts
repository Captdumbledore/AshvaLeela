export type UserRole = "CUSTOMER" | "ADMIN";

export type EventCategory = "LIVE_MUSIC" | "THEATER_ARTS" | "CONFERENCES" | "SPORTS";

export type EventStatus = "DRAFT" | "ON_SALE" | "SELLING_FAST" | "SOLD_OUT" | "CANCELLED";

export type SeatStatus = "AVAILABLE" | "HELD" | "BOOKED";

export type BookingStatus = "CONFIRMED" | "CANCELLED" | "PENDING_HOLD" | "FAILED";

export type EventSortOption = "trending" | "price_asc" | "price_desc" | "seats_asc";

export type BookingFilterOption = "all" | "upcoming" | "cancelled";

export interface RegisterRequest {
  full_name: string;
  email: string;
  password: string;
  phone?: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface UpdateProfileRequest {
  full_name: string;
  phone?: string | null;
}

export interface UserOut {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserOut;
}

export interface SeatRowInput {
  row_label: string;
  seat_count: number;
}

export interface CreateTierRequest {
  name: string;
  description?: string | null;
  price_paise: number;
  is_assigned_seating: boolean;
  total_capacity: number;
  rows?: SeatRowInput[] | null;
}

export interface CreateEventRequest {
  event_code?: string | null;
  title: string;
  description: string;
  category: EventCategory;
  status?: "DRAFT" | "ON_SALE";
  venue_name: string;
  city: string;
  event_date: string;
  doors_open_time?: string | null;
  duration_minutes?: number | null;
  gate_info?: string | null;
  image_url?: string | null;
  is_featured?: boolean;
  tiers: CreateTierRequest[];
}

export interface UpdateEventRequest {
  event_code?: string;
  title?: string;
  description?: string;
  category?: EventCategory;
  status?: "DRAFT" | "ON_SALE" | "CANCELLED";
  venue_name?: string;
  city?: string;
  event_date?: string;
  doors_open_time?: string | null;
  duration_minutes?: number | null;
  gate_info?: string | null;
  image_url?: string | null;
  is_featured?: boolean;
}

export interface AddSeatsRequest {
  tier_id?: string | null;
  amount?: number;
}

export interface TicketTierOut {
  id: string;
  event_id: string;
  name: string;
  description: string | null;
  price_paise: number;
  currency: string;
  is_assigned_seating: boolean;
  total_capacity: number;
  available_seats: number;
}

export interface SeatOut {
  id: string;
  event_id: string;
  tier_id: string;
  tier_name: string;
  price_paise: number;
  currency: string;
  row_label: string;
  seat_number: number;
  seat_code: string;
  status: SeatStatus;
}

export interface EventSummaryOut {
  id: string;
  event_code: string;
  title: string;
  description: string;
  category: EventCategory;
  status: EventStatus;
  venue_name: string;
  city: string;
  event_date: string;
  doors_open_time: string | null;
  duration_minutes: number | null;
  gate_info: string | null;
  image_url: string | null;
  is_featured: boolean;
  currency: string;
  min_price_paise: number;
  total_capacity: number;
  total_available_seats: number;
}

export interface EventDetailOut extends EventSummaryOut {
  tiers: TicketTierOut[];
}

export interface EventListOut {
  items: EventSummaryOut[];
  total: number;
}

export interface EventSeatMapOut {
  event_id: string;
  event_code: string;
  title: string;
  status: EventStatus;
  currency: string;
  tiers: TicketTierOut[];
  seats: SeatOut[];
}

export interface TierBookingItemInput {
  tier_id: string;
  quantity: number;
}

export interface BookEventRequest {
  seat_ids?: string[];
  tier_items?: TierBookingItemInput[];
}

export interface CancelBookingRequest {
  reason?: string | null;
}

export interface BookingItemOut {
  id: string;
  tier_id: string;
  tier_name: string;
  seat_id: string | null;
  seat_code: string | null;
  quantity: number;
  unit_price_paise: number;
  currency: string;
  is_active: boolean;
}

export interface BookingEventSummaryOut {
  id: string;
  event_code: string;
  title: string;
  category?: EventCategory;
  venue_name: string;
  city: string;
  event_date: string;
  doors_open_time: string | null;
  gate_info: string | null;
  image_url?: string | null;
  status: EventStatus;
}

export interface BookingDetailOut {
  id: string;
  booking_ref: string;
  user_id: string;
  event_id: string;
  status: BookingStatus;
  total_amount_paise: number;
  refund_amount_paise: number | null;
  currency: string;
  qr_token: string;
  cancel_reason: string | null;
  cancelled_at: string | null;
  created_at: string;
  event: BookingEventSummaryOut;
  items: BookingItemOut[];
}

export interface BookingListOut {
  items: BookingDetailOut[];
  total: number;
}

export interface AdminDashboardOut {
  tickets_sold_30d: number;
  gross_revenue_paise: number;
  currency: string;
  active_events_count: number;
  avg_occupancy_pct: number;
  total_seats_remaining: number;
  events: EventDetailOut[];
}

export interface EventImageUploadOut {
  image_url: string;
  filename: string;
  content_type: string;
  size_bytes: number;
}

export interface ValidationErrorItem {
  field: string;
  message: string;
}
