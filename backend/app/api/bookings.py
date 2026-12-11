import uuid
from typing import Literal

from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession
from app.schemas.booking import BookingDetailOut, BookingListOut, CancelBookingRequest
from app.services import booking_service

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.get("/me", response_model=BookingListOut)
def get_my_bookings(
    current_user: CurrentUser,
    db: DbSession,
    filter: Literal["all", "upcoming", "cancelled"] = "all",
) -> BookingListOut:
    """Return the authenticated user's booking history."""
    items = booking_service.list_my_bookings(db, user=current_user, filter_mode=filter)
    return BookingListOut(items=items, total=len(items))


@router.get("/{booking_id}", response_model=BookingDetailOut)
def get_booking_detail(
    booking_id: uuid.UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> BookingDetailOut:
    """Return details and QR token for a specific booking (owner or admin)."""
    return booking_service.get_booking_detail(db, booking_id=booking_id, user=current_user)


@router.post("/{booking_id}/cancel", response_model=BookingDetailOut)
def cancel_booking(
    booking_id: uuid.UUID,
    current_user: CurrentUser,
    db: DbSession,
    payload: CancelBookingRequest | None = None,
) -> BookingDetailOut:
    """Cancel a confirmed booking before event start and restore inventory atomically."""
    return booking_service.cancel_booking(
        db,
        booking_id=booking_id,
        user=current_user,
        payload=payload,
    )
