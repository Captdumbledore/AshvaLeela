import uuid
from datetime import datetime, time

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import BookingStatus, EventCategory, EventStatus


class TierBookingItemInput(BaseModel):
    """General-admission ticket tier selection inside a booking request."""

    tier_id: uuid.UUID
    quantity: int = Field(ge=1, le=100)


class BookEventRequest(BaseModel):
    """Booking request supporting assigned seats, general-admission tiers, or both."""

    seat_ids: list[uuid.UUID] = Field(default_factory=list)
    tier_items: list[TierBookingItemInput] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_non_empty_and_unique(self) -> "BookEventRequest":
        if not self.seat_ids and not self.tier_items:
            raise ValueError("At least one seat_id or tier_item must be selected.")
        if len(set(self.seat_ids)) != len(self.seat_ids):
            raise ValueError("Duplicate seat_ids in booking request.")
        tier_ids = [item.tier_id for item in self.tier_items]
        if len(set(tier_ids)) != len(tier_ids):
            raise ValueError("Duplicate tier_id in tier_items.")
        return self


class CancelBookingRequest(BaseModel):
    """Optional cancellation payload recording user reason."""

    reason: str | None = Field(default=None, max_length=255)


class BookingItemOut(BaseModel):
    """Line item serialized with price snapshot and seat/tier display labels."""

    id: uuid.UUID
    tier_id: uuid.UUID
    tier_name: str
    seat_id: uuid.UUID | None
    seat_code: str | None
    quantity: int
    unit_price_paise: int
    currency: str = "INR"
    is_active: bool


class BookingEventSummaryOut(BaseModel):
    """Event metadata embedded in booking history and QR pass views."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_code: str
    title: str
    category: EventCategory
    venue_name: str
    city: str
    event_date: datetime
    doors_open_time: time | None
    gate_info: str | None
    image_url: str | None = None
    status: EventStatus


class BookingDetailOut(BaseModel):
    """Full booking record including INR paise totals, QR token, and line items."""

    id: uuid.UUID
    booking_ref: str
    user_id: uuid.UUID
    event_id: uuid.UUID
    status: BookingStatus
    total_amount_paise: int
    refund_amount_paise: int | None
    currency: str = "INR"
    qr_token: str
    cancel_reason: str | None
    cancelled_at: datetime | None
    created_at: datetime
    event: BookingEventSummaryOut
    items: list[BookingItemOut]


class BookingListOut(BaseModel):
    """Booking history response envelope."""

    items: list[BookingDetailOut]
    total: int
