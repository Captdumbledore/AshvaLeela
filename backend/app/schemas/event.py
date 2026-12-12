import uuid
from datetime import UTC, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import EventCategory, EventStatus, SeatStatus


def _normalize_safe_image_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    lowered = cleaned.lower()
    if "\\" in cleaned or ".." in cleaned.split("/"):
        raise ValueError("Invalid image path.")
    if not (
        cleaned.startswith("/") or lowered.startswith("https://") or lowered.startswith("http://")
    ):
        raise ValueError("image_url must be a safe application path or HTTP(S) URL.")
    return cleaned


class SeatRowInput(BaseModel):
    """Seat-row definition used when provisioning assigned-seating tiers."""

    row_label: str = Field(min_length=1, max_length=16)
    seat_count: int = Field(ge=1, le=200)

    @field_validator("row_label")
    @classmethod
    def _normalize_row(cls, value: str) -> str:
        cleaned = value.strip().upper()
        if not cleaned:
            raise ValueError("Row label cannot be blank.")
        return cleaned


class CreateTierRequest(BaseModel):
    """Ticket tier definition inside an event creation request."""

    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    price_paise: int = Field(ge=0)
    is_assigned_seating: bool = False
    total_capacity: int = Field(ge=1, le=100000)
    rows: list[SeatRowInput] | None = None

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Tier name cannot be blank.")
        return cleaned

    @model_validator(mode="after")
    def _validate_seating_rows(self) -> "CreateTierRequest":
        if not self.is_assigned_seating:
            if self.rows:
                raise ValueError("General admission tiers cannot define seat rows.")
            return self

        if self.rows is not None:
            if not self.rows:
                raise ValueError("Assigned-seating rows cannot be empty when provided.")
            row_labels = [row.row_label for row in self.rows]
            if len(set(row_labels)) != len(row_labels):
                raise ValueError("Duplicate row_label within the same ticket tier.")
            if sum(row.seat_count for row in self.rows) != self.total_capacity:
                raise ValueError("Sum of row seat_count values must equal total_capacity.")
        return self


class CreateEventRequest(BaseModel):
    """Admin payload for creating a new event with one or more ticket tiers."""

    event_code: str | None = Field(default=None, max_length=64)
    title: str = Field(min_length=5, max_length=200)
    description: str = Field(min_length=1)
    category: EventCategory
    status: Literal[EventStatus.DRAFT, EventStatus.ON_SALE] = EventStatus.ON_SALE
    venue_name: str = Field(min_length=1, max_length=200)
    city: str = Field(min_length=1, max_length=100)
    event_date: datetime
    doors_open_time: time | None = None
    duration_minutes: int | None = Field(default=None, gt=0)
    gate_info: str | None = Field(default=None, max_length=120)
    image_url: str | None = Field(default=None, max_length=500)
    is_featured: bool = False
    tiers: list[CreateTierRequest] = Field(min_length=1)

    @field_validator("event_code")
    @classmethod
    def _normalize_event_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        return cleaned or None

    @field_validator("title", "description", "venue_name", "city")
    @classmethod
    def _strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("image_url")
    @classmethod
    def _validate_image_url(cls, value: str | None) -> str | None:
        return _normalize_safe_image_url(value)

    @field_validator("event_date")
    @classmethod
    def _validate_future_event_date(cls, value: datetime) -> datetime:
        aware = value.replace(tzinfo=UTC) if value.tzinfo is None else value
        if aware <= datetime.now(UTC):
            raise ValueError("Event date must be in the future.")
        return aware


class UpdateEventRequest(BaseModel):
    """Admin payload for updating event metadata or manual lifecycle status."""

    event_code: str | None = Field(default=None, max_length=64)
    title: str | None = Field(default=None, min_length=5, max_length=200)
    description: str | None = Field(default=None, min_length=1)
    category: EventCategory | None = None
    status: Literal[EventStatus.DRAFT, EventStatus.ON_SALE, EventStatus.CANCELLED] | None = None
    venue_name: str | None = Field(default=None, min_length=1, max_length=200)
    city: str | None = Field(default=None, min_length=1, max_length=100)
    event_date: datetime | None = None
    doors_open_time: time | None = None
    duration_minutes: int | None = Field(default=None, gt=0)
    gate_info: str | None = Field(default=None, max_length=120)
    image_url: str | None = Field(default=None, max_length=500)
    is_featured: bool | None = None

    @field_validator("event_code")
    @classmethod
    def _normalize_event_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip().upper()
        if not cleaned:
            raise ValueError("event_code cannot be blank.")
        return cleaned

    @field_validator("title", "description", "venue_name", "city")
    @classmethod
    def _strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("image_url")
    @classmethod
    def _validate_image_url(cls, value: str | None) -> str | None:
        return _normalize_safe_image_url(value)

    @field_validator("event_date")
    @classmethod
    def _validate_future_event_date(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        aware = value.replace(tzinfo=UTC) if value.tzinfo is None else value
        if aware <= datetime.now(UTC):
            raise ValueError("Event date must be in the future.")
        return aware

    @model_validator(mode="after")
    def _reject_explicit_nulls_for_required_columns(self) -> "UpdateEventRequest":
        non_nullable = (
            "event_code",
            "title",
            "description",
            "category",
            "status",
            "venue_name",
            "city",
            "event_date",
            "is_featured",
        )
        for field_name in non_nullable:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"Field '{field_name}' cannot be null.")
        return self


class AddSeatsRequest(BaseModel):
    """Admin payload to add capacity to a general-admission ticket tier."""

    tier_id: uuid.UUID | None = None
    amount: int = Field(default=10, ge=1, le=10000)


class TicketTierOut(BaseModel):
    """Serialized ticket tier including INR integer paise pricing."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    name: str
    description: str | None
    price_paise: int
    currency: str = "INR"
    is_assigned_seating: bool
    total_capacity: int
    available_seats: int


class SeatOut(BaseModel):
    """Serialized seat item for the interactive seat-map endpoint."""

    id: uuid.UUID
    event_id: uuid.UUID
    tier_id: uuid.UUID
    tier_name: str
    price_paise: int
    currency: str = "INR"
    row_label: str
    seat_number: int
    seat_code: str
    status: SeatStatus


class EventSummaryOut(BaseModel):
    """Event listing summary derived consistently across all tiers."""

    id: uuid.UUID
    event_code: str
    title: str
    description: str
    category: EventCategory
    status: EventStatus
    venue_name: str
    city: str
    event_date: datetime
    doors_open_time: time | None
    duration_minutes: int | None
    gate_info: str | None
    image_url: str | None
    is_featured: bool
    currency: str = "INR"
    min_price_paise: int
    total_capacity: int
    total_available_seats: int


class EventDetailOut(EventSummaryOut):
    """Event detail view including full ticket tier breakdown."""

    tiers: list[TicketTierOut]


class EventListOut(BaseModel):
    """Event listing and search response envelope."""

    items: list[EventSummaryOut]
    total: int


class EventSeatMapOut(BaseModel):
    """Event seat-map response combining tiers and individual seats."""

    event_id: uuid.UUID
    event_code: str
    title: str
    status: EventStatus
    currency: str = "INR"
    tiers: list[TicketTierOut]
    seats: list[SeatOut]
