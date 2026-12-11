from enum import StrEnum


class UserRole(StrEnum):
    """Role assigned to a platform account."""

    CUSTOMER = "CUSTOMER"
    ADMIN = "ADMIN"


class EventCategory(StrEnum):
    """Curated event categories matching the AshvaLeela discovery catalog."""

    LIVE_MUSIC = "LIVE_MUSIC"
    THEATER_ARTS = "THEATER_ARTS"
    CONFERENCES = "CONFERENCES"
    SPORTS = "SPORTS"


class EventStatus(StrEnum):
    """Event lifecycle and inventory-derived availability status."""

    DRAFT = "DRAFT"
    ON_SALE = "ON_SALE"
    SELLING_FAST = "SELLING_FAST"
    SOLD_OUT = "SOLD_OUT"
    CANCELLED = "CANCELLED"


class SeatStatus(StrEnum):
    """Seat reservation state (HELD is reserved for a future hold phase)."""

    AVAILABLE = "AVAILABLE"
    HELD = "HELD"
    BOOKED = "BOOKED"


class BookingStatus(StrEnum):
    """Booking lifecycle state (PENDING_HOLD/FAILED reserved for future hold/payment phase)."""

    CONFIRMED = "CONFIRMED"
    CANCELLED = "CANCELLED"
    PENDING_HOLD = "PENDING_HOLD"
    FAILED = "FAILED"
