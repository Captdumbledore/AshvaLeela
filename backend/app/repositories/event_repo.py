import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.booking import Booking
from app.models.enums import EventCategory, EventStatus
from app.models.event import Event
from app.models.ticket_tier import TicketTier


def next_event_code_seq(db: Session) -> int:
    """Fetch the next atomic integer from PostgreSQL sequence event_code_seq."""
    return int(db.execute(select(func.nextval("event_code_seq"))).scalar_one())


def get_event_by_id(
    db: Session,
    event_id: uuid.UUID,
    *,
    lock: bool = False,
    load_tiers: bool = False,
) -> Event | None:
    """Fetch an Event by ID with optional row lock and eager tier loading."""
    stmt = select(Event).where(Event.id == event_id)
    if load_tiers:
        stmt = stmt.options(selectinload(Event.tiers))
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return db.execute(stmt).scalar_one_or_none()


def get_event_by_code(db: Session, event_code: str) -> Event | None:
    """Fetch an Event by normalized event_code."""
    return db.execute(
        select(Event).where(func.upper(Event.event_code) == event_code.strip().upper())
    ).scalar_one_or_none()


def list_tiers_for_event(
    db: Session,
    event_id: uuid.UUID,
    *,
    lock: bool = False,
) -> list[TicketTier]:
    """Return all tiers for an event ordered deterministically by ID."""
    stmt = select(TicketTier).where(TicketTier.event_id == event_id).order_by(TicketTier.id)
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return list(db.execute(stmt).scalars().all())


def count_bookings_for_event(db: Session, event_id: uuid.UUID) -> int:
    """Count all bookings (including cancelled) linked to an event."""
    count = db.execute(
        select(func.count(Booking.id)).where(Booking.event_id == event_id)
    ).scalar_one()
    return int(count)


def list_events(
    db: Session,
    *,
    include_drafts: bool = False,
    city: str | None = None,
    category: EventCategory | None = None,
    q: str | None = None,
) -> list[Event]:
    """Query events with optional visibility, city, category, and search filters."""
    stmt = select(Event).options(selectinload(Event.tiers))
    if not include_drafts:
        stmt = stmt.where(Event.status != EventStatus.DRAFT)
    if city:
        stmt = stmt.where(func.lower(Event.city) == city.strip().lower())
    if category is not None:
        stmt = stmt.where(Event.category == category)
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Event.title.ilike(pattern),
                Event.event_code.ilike(pattern),
                Event.venue_name.ilike(pattern),
                Event.city.ilike(pattern),
                Event.description.ilike(pattern),
            )
        )
    stmt = stmt.order_by(Event.is_featured.desc(), Event.event_date.asc())
    return list(db.execute(stmt).scalars().all())
