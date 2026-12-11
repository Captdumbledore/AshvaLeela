import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Header, Response, status

from app.api.deps import CurrentAdmin, CurrentUser, DbSession
from app.models.enums import EventCategory
from app.schemas.booking import BookEventRequest, BookingDetailOut
from app.schemas.event import (
    AddSeatsRequest,
    CreateEventRequest,
    EventDetailOut,
    EventListOut,
    EventSeatMapOut,
    TicketTierOut,
    UpdateEventRequest,
)
from app.services import booking_service, event_service

router = APIRouter(prefix="/events", tags=["events"])


@router.get("/search", response_model=EventListOut)
def search_events(
    current_user: CurrentUser,
    db: DbSession,
    q: str = "",
    city: str | None = None,
    category: EventCategory | None = None,
    sort: Literal["trending", "price_asc", "price_desc", "seats_asc"] = "trending",
) -> EventListOut:
    """Search published events by keyword, city, category, and sort order."""
    _ = current_user
    items = event_service.list_or_search_events(
        db,
        city=city,
        category=category,
        q=q or None,
        sort=sort,
    )
    return EventListOut(items=items, total=len(items))


@router.get("", response_model=EventListOut)
def list_events(
    current_user: CurrentUser,
    db: DbSession,
    city: str | None = None,
    category: EventCategory | None = None,
    sort: Literal["trending", "price_asc", "price_desc", "seats_asc"] = "trending",
) -> EventListOut:
    """List published events for authenticated discovery."""
    _ = current_user
    items = event_service.list_or_search_events(
        db,
        city=city,
        category=category,
        sort=sort,
    )
    return EventListOut(items=items, total=len(items))


@router.get("/{event_id}", response_model=EventDetailOut)
def get_event_detail(
    event_id: uuid.UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> EventDetailOut:
    """Return full details and ticket tiers for a specific event."""
    return event_service.get_event_detail(db, event_id, current_user)


@router.get("/{event_id}/seats", response_model=EventSeatMapOut)
def get_event_seats(
    event_id: uuid.UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> EventSeatMapOut:
    """Return the seat map and tier pricing for an event."""
    return event_service.get_event_seat_map(db, event_id, current_user)


@router.post("", response_model=EventDetailOut, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: CreateEventRequest,
    current_admin: CurrentAdmin,
    db: DbSession,
) -> EventDetailOut:
    """Create a new event with tiers and assigned-seating records (ADMIN only)."""
    _ = current_admin
    return event_service.create_event(db, payload)


@router.put("/{event_id}", response_model=EventDetailOut)
def update_event(
    event_id: uuid.UUID,
    payload: UpdateEventRequest,
    current_admin: CurrentAdmin,
    db: DbSession,
) -> EventDetailOut:
    """Update event metadata or manual status (ADMIN only)."""
    _ = current_admin
    return event_service.update_event(db, event_id, payload)


@router.delete("/{event_id}")
def delete_event(
    event_id: uuid.UUID,
    current_admin: CurrentAdmin,
    db: DbSession,
) -> dict[str, str]:
    """Delete an event if it has no bookings; otherwise return 409 Conflict (ADMIN only)."""
    _ = current_admin
    event_service.delete_event(db, event_id)
    return {"detail": "Event deleted", "id": str(event_id)}


@router.post("/{event_id}/add-seats", response_model=TicketTierOut)
def add_seats(
    event_id: uuid.UUID,
    payload: AddSeatsRequest,
    current_admin: CurrentAdmin,
    db: DbSession,
) -> TicketTierOut:
    """Increment general-admission tier seat inventory (ADMIN only)."""
    _ = current_admin
    return event_service.add_seats(db, event_id, payload)


@router.post(
    "/{event_id}/book",
    response_model=BookingDetailOut,
    status_code=status.HTTP_201_CREATED,
)
def book_event(
    event_id: uuid.UUID,
    payload: BookEventRequest,
    current_user: CurrentUser,
    db: DbSession,
    response: Response,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key", max_length=128)] = None,
) -> BookingDetailOut:
    """Book assigned seats and/or GA passes for an event atomically."""
    booking, is_replay = booking_service.book_event(
        db,
        event_id=event_id,
        user=current_user,
        payload=payload,
        idempotency_key=idempotency_key,
    )
    if is_replay:
        response.status_code = status.HTTP_200_OK
    return booking
