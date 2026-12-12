import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.booking import Booking
from app.models.booking_item import BookingItem
from app.models.enums import BookingStatus, EventStatus
from app.models.event import Event


def _booking_load_options():
    return (
        selectinload(Booking.event),
        selectinload(Booking.items).selectinload(BookingItem.tier),
        selectinload(Booking.items).selectinload(BookingItem.seat),
    )


def get_booking_event_id(db: Session, booking_id: uuid.UUID) -> uuid.UUID | None:
    """Non-locking lookup to discover the event_id for a booking before acquiring locks."""
    return db.execute(select(Booking.event_id).where(Booking.id == booking_id)).scalar_one_or_none()


def get_booking_by_id(
    db: Session,
    booking_id: uuid.UUID,
    *,
    lock: bool = False,
    load_relations: bool = False,
) -> Booking | None:
    """Fetch a Booking by ID with optional FOR UPDATE lock and eager relations."""
    stmt = select(Booking).where(Booking.id == booking_id)
    if load_relations:
        stmt = stmt.options(*_booking_load_options())
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return db.execute(stmt).scalar_one_or_none()


def get_by_idempotency_key(
    db: Session,
    *,
    user_id: uuid.UUID,
    event_id: uuid.UUID,
    idempotency_key: str,
) -> Booking | None:
    """Lookup an existing booking for a (user, event, idempotency_key) tuple."""
    stmt = (
        select(Booking)
        .options(*_booking_load_options())
        .where(
            Booking.user_id == user_id,
            Booking.event_id == event_id,
            Booking.idempotency_key == idempotency_key,
        )
    )
    return db.execute(stmt).scalar_one_or_none()


def list_confirmed_bookings_for_event(
    db: Session,
    event_id: uuid.UUID,
    *,
    lock: bool = False,
) -> list[Booking]:
    """Return CONFIRMED bookings for an event, optionally locked in ID order."""
    stmt = (
        select(Booking)
        .options(selectinload(Booking.items))
        .where(Booking.event_id == event_id, Booking.status == BookingStatus.CONFIRMED)
        .order_by(Booking.id)
    )
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return list(db.execute(stmt).scalars().all())


def list_user_bookings(
    db: Session,
    *,
    user_id: uuid.UUID,
    filter_mode: str = "all",
) -> list[Booking]:
    """Return bookings owned by a user, optionally filtered by upcoming or cancelled."""
    stmt = select(Booking).options(*_booking_load_options()).where(Booking.user_id == user_id)
    if filter_mode == "cancelled":
        stmt = stmt.where(Booking.status == BookingStatus.CANCELLED)
    elif filter_mode == "upcoming":
        stmt = stmt.join(Event, Event.id == Booking.event_id).where(
            Booking.status == BookingStatus.CONFIRMED,
            Event.status != EventStatus.CANCELLED,
            Event.event_date >= datetime.now(UTC),
        )
    stmt = stmt.order_by(Booking.created_at.desc())
    return list(db.execute(stmt).scalars().all())
