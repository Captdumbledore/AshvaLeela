import uuid
from datetime import UTC, datetime
from typing import NoReturn

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import BadRequestError, ConflictError, NotFoundError
from app.models.booking import Booking
from app.models.enums import BookingStatus, EventCategory, EventStatus, SeatStatus, UserRole
from app.models.event import Event
from app.models.seat import Seat
from app.models.ticket_tier import TicketTier
from app.models.user import User
from app.repositories import booking_repo, event_repo, seat_repo
from app.schemas.event import (
    AddSeatsRequest,
    CreateEventRequest,
    CreateTierRequest,
    EventDetailOut,
    EventSeatMapOut,
    EventSummaryOut,
    SeatOut,
    SeatRowInput,
    TicketTierOut,
    UpdateEventRequest,
)


def derive_published_event_status(
    *,
    current_status: EventStatus,
    total_capacity: int,
    total_available: int,
) -> EventStatus:
    """Derive SELLING_FAST / SOLD_OUT / ON_SALE while preserving DRAFT and CANCELLED."""
    if current_status in (EventStatus.DRAFT, EventStatus.CANCELLED):
        return current_status
    if total_available <= 0:
        return EventStatus.SOLD_OUT
    low_stock_threshold = max(1, int(total_capacity * 0.15))
    if total_available <= low_stock_threshold:
        return EventStatus.SELLING_FAST
    return EventStatus.ON_SALE


def sync_event_status_locked(
    db: Session,
    event: Event,
    *,
    locked_tiers: list[TicketTier] | None = None,
) -> list[TicketTier]:
    """Synchronize inventory-derived event status across locked tiers (ORDER BY id)."""
    tiers = (
        locked_tiers
        if locked_tiers is not None
        else event_repo.list_tiers_for_event(db, event.id, lock=True)
    )
    total_cap = sum(t.total_capacity for t in tiers)
    total_avail = sum(t.available_seats for t in tiers)
    event.status = derive_published_event_status(
        current_status=event.status,
        total_capacity=total_cap,
        total_available=total_avail,
    )
    return tiers


def _raise_integrity_conflict(exc: IntegrityError) -> NoReturn:
    """Map known uniqueness constraint violations to structured 409 ConflictError."""
    err_msg = str(exc.orig).lower() if exc.orig is not None else str(exc).lower()
    if "uq_seats_event_seat_code" in err_msg:
        raise ConflictError(
            "Duplicate seat codes defined across ticket tiers.",
            code="DUPLICATE_SEAT_CODE",
        ) from exc
    if (
        "ix_events_event_code" in err_msg
        or "uq_events_event_code" in err_msg
        or "event_code" in err_msg
    ):
        raise ConflictError(
            "Event code already exists.",
            code="EVENT_CODE_EXISTS",
        ) from exc
    raise exc


def _row_label_for_index(index: int) -> str:
    """Convert 0-based index into spreadsheet-style row labels (A..Z, AA..)."""
    label = ""
    current = index
    while True:
        label = chr(ord("A") + (current % 26)) + label
        current = current // 26 - 1
        if current < 0:
            return label


def _resolve_tier_rows(
    tier_req: CreateTierRequest,
    used_rows: set[str],
) -> list[SeatRowInput]:
    if tier_req.rows is not None:
        return tier_req.rows

    generated: list[SeatRowInput] = []
    remaining = tier_req.total_capacity
    idx = 0
    while remaining > 0:
        label = _row_label_for_index(idx)
        idx += 1
        if label in used_rows:
            continue
        count = min(10, remaining)
        generated.append(SeatRowInput(row_label=label, seat_count=count))
        remaining -= count
    return generated


def _generate_event_code(db: Session, event_date: datetime) -> str:
    event_year = event_date.astimezone(UTC).year
    while True:
        seq = event_repo.next_event_code_seq(db)
        candidate = f"AL-{event_year}-{seq:04d}"
        if event_repo.get_event_by_code(db, candidate) is None:
            return candidate


def _ensure_tier_aggregates(tiers: list[TicketTier]) -> tuple[int, int, int]:
    if not tiers:
        return 0, 0, 0
    min_price = min(t.price_paise for t in tiers)
    total_cap = sum(t.total_capacity for t in tiers)
    total_avail = sum(t.available_seats for t in tiers)
    return min_price, total_cap, total_avail


def to_event_summary(event: Event) -> EventSummaryOut:
    """Serialize an Event and its tier aggregates into EventSummaryOut."""
    min_price, total_cap, total_avail = _ensure_tier_aggregates(event.tiers)
    return EventSummaryOut(
        id=event.id,
        event_code=event.event_code,
        title=event.title,
        description=event.description,
        category=event.category,
        status=event.status,
        venue_name=event.venue_name,
        city=event.city,
        event_date=event.event_date,
        doors_open_time=event.doors_open_time,
        duration_minutes=event.duration_minutes,
        gate_info=event.gate_info,
        image_url=event.image_url,
        is_featured=event.is_featured,
        currency="INR",
        min_price_paise=min_price,
        total_capacity=total_cap,
        total_available_seats=total_avail,
    )


def to_event_detail(event: Event) -> EventDetailOut:
    """Serialize an Event and its ordered TicketTiers into EventDetailOut."""
    summary = to_event_summary(event)
    ordered_tiers = sorted(event.tiers, key=lambda t: (t.price_paise, t.name))
    return EventDetailOut(
        **summary.model_dump(),
        tiers=[TicketTierOut.model_validate(t) for t in ordered_tiers],
    )


def create_event(db: Session, payload: CreateEventRequest) -> EventDetailOut:
    """Create an Event, its TicketTiers, and any assigned Seat records atomically."""
    try:
        if payload.event_code is not None:
            if event_repo.get_event_by_code(db, payload.event_code) is not None:
                raise ConflictError(
                    f"Event code '{payload.event_code}' already exists.",
                    code="EVENT_CODE_EXISTS",
                )
            event_code = payload.event_code
        else:
            event_code = _generate_event_code(db, payload.event_date)

        event = Event(
            event_code=event_code,
            title=payload.title,
            description=payload.description,
            category=payload.category,
            status=payload.status,
            venue_name=payload.venue_name,
            city=payload.city,
            event_date=payload.event_date,
            doors_open_time=payload.doors_open_time,
            duration_minutes=payload.duration_minutes,
            gate_info=payload.gate_info,
            image_url=payload.image_url,
            is_featured=payload.is_featured,
        )
        db.add(event)
        db.flush()

        used_rows: set[str] = {
            row.row_label
            for tier_req in payload.tiers
            if tier_req.is_assigned_seating and tier_req.rows
            for row in tier_req.rows
        }
        created_tiers: list[TicketTier] = []
        seats_to_insert: list[Seat] = []

        for tier_req in payload.tiers:
            tier = TicketTier(
                event_id=event.id,
                name=tier_req.name,
                description=tier_req.description,
                price_paise=tier_req.price_paise,
                is_assigned_seating=tier_req.is_assigned_seating,
                total_capacity=tier_req.total_capacity,
                available_seats=tier_req.total_capacity,
            )
            db.add(tier)
            created_tiers.append(tier)

        db.flush()

        for tier, tier_req in zip(created_tiers, payload.tiers, strict=True):
            if not tier_req.is_assigned_seating:
                continue
            rows = _resolve_tier_rows(tier_req, used_rows)
            for row in rows:
                used_rows.add(row.row_label)
                for seat_num in range(1, row.seat_count + 1):
                    seats_to_insert.append(
                        Seat(
                            event_id=event.id,
                            tier_id=tier.id,
                            row_label=row.row_label,
                            seat_number=seat_num,
                            seat_code=f"{row.row_label}{seat_num}",
                            status=SeatStatus.AVAILABLE,
                        )
                    )

        if seats_to_insert:
            db.add_all(seats_to_insert)
            db.flush()

        tiers = sync_event_status_locked(db, event)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        _raise_integrity_conflict(exc)
    except Exception:
        db.rollback()
        raise

    event.tiers = tiers
    return to_event_detail(event)


def _validate_event_ready_for_publish(event: Event, tiers: list[TicketTier]) -> None:
    """Verify required metadata, future date, and valid tiers before publishing."""
    if (
        len(event.title.strip()) < 5
        or not event.description.strip()
        or not event.venue_name.strip()
        or not event.city.strip()
        or not event.event_code.strip()
    ):
        raise BadRequestError(
            "Event is missing required details needed before publishing.",
            code="INVALID_EVENT_FOR_PUBLISH",
        )
    if event.event_date.astimezone(UTC) <= datetime.now(UTC):
        raise BadRequestError(
            "Cannot publish a draft event whose event date is in the past.",
            code="INVALID_EVENT_FOR_PUBLISH",
        )
    if (
        not tiers
        or any(t.total_capacity <= 0 or t.price_paise < 0 for t in tiers)
        or sum(t.total_capacity for t in tiers) <= 0
    ):
        raise BadRequestError(
            "Event must have at least one valid ticket tier with capacity before publishing.",
            code="INVALID_EVENT_FOR_PUBLISH",
        )


def _cancel_confirmed_event_bookings_locked(
    db: Session,
    *,
    event: Event,
    bookings: list[Booking],
    tiers: list[TicketTier],
) -> None:
    """Atomically cancel active bookings and restore inventory when an event is cancelled."""
    if not bookings:
        return

    seat_ids = sorted(
        {
            item.seat_id
            for booking in bookings
            for item in booking.items
            if item.is_active and item.seat_id is not None
        }
    )
    seats = seat_repo.list_seats_for_event(db, event.id, lock_ids=seat_ids)
    tier_by_id = {tier.id: tier for tier in tiers}
    seat_by_id = {seat.id: seat for seat in seats}
    cancelled_at = datetime.now(UTC)

    for booking in bookings:
        if booking.status != BookingStatus.CONFIRMED:
            continue
        booking.status = BookingStatus.CANCELLED
        booking.refund_amount_paise = booking.total_amount_paise
        booking.cancel_reason = "Event cancelled by organizer"
        booking.cancelled_at = cancelled_at

        for item in booking.items:
            if not item.is_active:
                continue
            item.is_active = False
            tier = tier_by_id.get(item.tier_id)
            if tier is not None:
                tier.available_seats = min(
                    tier.total_capacity, tier.available_seats + item.quantity
                )
            if item.seat_id is not None:
                seat = seat_by_id.get(item.seat_id)
                if seat is not None:
                    seat.status = SeatStatus.AVAILABLE


def update_event(
    db: Session,
    event_id: uuid.UUID,
    payload: UpdateEventRequest,
) -> EventDetailOut:
    """Update Event metadata or manual status (DRAFT/ON_SALE/CANCELLED) atomically."""
    try:
        event = event_repo.get_event_by_id(db, event_id, lock=True)
        if event is None:
            raise NotFoundError("Event not found.", code="EVENT_NOT_FOUND")

        previous_status = event.status
        is_cancelling_event = (
            previous_status != EventStatus.CANCELLED and payload.status == EventStatus.CANCELLED
        )

        # Preserve global lock order: Event -> Booking -> TicketTier -> Seat.
        confirmed_bookings: list[Booking] = []
        if is_cancelling_event:
            confirmed_bookings = booking_repo.list_confirmed_bookings_for_event(
                db, event.id, lock=True
            )

        tiers = event_repo.list_tiers_for_event(db, event.id, lock=True)

        if payload.event_code is not None and payload.event_code != event.event_code:
            existing = event_repo.get_event_by_code(db, payload.event_code)
            if existing is not None and existing.id != event.id:
                raise ConflictError(
                    f"Event code '{payload.event_code}' already exists.",
                    code="EVENT_CODE_EXISTS",
                )
            event.event_code = payload.event_code

        update_data = payload.model_dump(exclude_unset=True, exclude={"event_code"})
        for field_name, value in update_data.items():
            setattr(event, field_name, value)

        if previous_status != EventStatus.ON_SALE and payload.status == EventStatus.ON_SALE:
            _validate_event_ready_for_publish(event, tiers)

        if is_cancelling_event and confirmed_bookings:
            _cancel_confirmed_event_bookings_locked(
                db,
                event=event,
                bookings=confirmed_bookings,
                tiers=tiers,
            )

        tiers = sync_event_status_locked(db, event, locked_tiers=tiers)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        _raise_integrity_conflict(exc)
    except Exception:
        db.rollback()
        raise

    event.tiers = tiers
    return to_event_detail(event)


def delete_event(db: Session, event_id: uuid.UUID) -> None:
    """Delete an unbooked event, or reject with 409 if any historical bookings exist."""
    try:
        event = event_repo.get_event_by_id(db, event_id, lock=True)
        if event is None:
            raise NotFoundError("Event not found.", code="EVENT_NOT_FOUND")

        if event_repo.count_bookings_for_event(db, event.id) > 0:
            raise ConflictError(
                "Cannot delete event with existing booking records. Cancel the event instead.",
                code="EVENT_HAS_BOOKINGS",
            )

        db.delete(event)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(
            "Cannot delete event with existing booking records.",
            code="EVENT_HAS_BOOKINGS",
        ) from exc
    except Exception:
        db.rollback()
        raise


def _resolve_target_ga_tier(
    tiers: list[TicketTier],
    tier_id: uuid.UUID | None,
) -> TicketTier:
    if not tiers:
        raise BadRequestError("Event has no ticket tiers.", code="NO_TICKET_TIERS")

    if tier_id is not None:
        target = next((t for t in tiers if t.id == tier_id), None)
        if target is None:
            raise NotFoundError("Ticket tier not found for this event.", code="TIER_NOT_FOUND")
    elif len(tiers) == 1:
        target = tiers[0]
    else:
        ga_tiers = [t for t in tiers if not t.is_assigned_seating]
        if len(ga_tiers) == 1:
            target = ga_tiers[0]
        elif not ga_tiers:
            raise BadRequestError(
                "Cannot add seats to an assigned-seating tier without generating seat records.",
                code="ASSIGNED_TIER_REQUIRES_SEAT_RECORDS",
            )
        else:
            raise BadRequestError(
                "tier_id is required when an event has multiple general-admission tiers.",
                code="TIER_ID_REQUIRED",
            )

    if target.is_assigned_seating:
        raise BadRequestError(
            "Cannot add seats to an assigned-seating tier without generating seat records.",
            code="ASSIGNED_TIER_REQUIRES_SEAT_RECORDS",
        )
    return target


def add_seats(
    db: Session,
    event_id: uuid.UUID,
    payload: AddSeatsRequest,
) -> TicketTierOut:
    """Atomically increment capacity on a general-admission tier and resync event status."""
    try:
        event = event_repo.get_event_by_id(db, event_id, lock=True)
        if event is None:
            raise NotFoundError("Event not found.", code="EVENT_NOT_FOUND")
        if event.status == EventStatus.CANCELLED:
            raise BadRequestError(
                "Cannot add seats to a cancelled event.",
                code="EVENT_CANCELLED",
            )

        tiers = event_repo.list_tiers_for_event(db, event.id, lock=True)
        target_tier = _resolve_target_ga_tier(tiers, payload.tier_id)

        target_tier.total_capacity += payload.amount
        target_tier.available_seats += payload.amount

        sync_event_status_locked(db, event, locked_tiers=tiers)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return TicketTierOut.model_validate(target_tier)


def list_or_search_events(
    db: Session,
    *,
    city: str | None = None,
    category: EventCategory | None = None,
    q: str | None = None,
    sort: str = "trending",
) -> list[EventSummaryOut]:
    """List or search published events with consistent cross-tier sorting."""
    events = event_repo.list_events(
        db,
        include_drafts=False,
        city=city,
        category=category,
        q=q,
    )
    summaries = [to_event_summary(ev) for ev in events]

    if sort == "price_asc":
        summaries.sort(key=lambda item: (item.min_price_paise, item.event_date))
    elif sort == "price_desc":
        summaries.sort(key=lambda item: (-item.min_price_paise, item.event_date))
    elif sort == "seats_asc":
        summaries.sort(key=lambda item: (item.total_available_seats, item.event_date))
    return summaries


def _get_visible_event(db: Session, event_id: uuid.UUID, current_user: User) -> Event:
    event = event_repo.get_event_by_id(db, event_id, lock=False, load_tiers=True)
    if event is None:
        raise NotFoundError("Event not found.", code="EVENT_NOT_FOUND")
    if event.status == EventStatus.DRAFT and current_user.role != UserRole.ADMIN:
        raise NotFoundError("Event not found.", code="EVENT_NOT_FOUND")
    return event


def get_event_detail(
    db: Session,
    event_id: uuid.UUID,
    current_user: User,
) -> EventDetailOut:
    """Fetch event detail and tiers, hiding DRAFT events from non-admin users."""
    event = _get_visible_event(db, event_id, current_user)
    return to_event_detail(event)


def get_event_seat_map(
    db: Session,
    event_id: uuid.UUID,
    current_user: User,
) -> EventSeatMapOut:
    """Fetch tiers and individual seats for an event's interactive seat map."""
    event = _get_visible_event(db, event_id, current_user)
    seats = seat_repo.list_seats_for_event(db, event.id)
    tier_by_id = {tier.id: tier for tier in event.tiers}

    ordered_tiers = sorted(event.tiers, key=lambda t: (t.price_paise, t.name))
    seat_outs = [
        SeatOut(
            id=seat.id,
            event_id=seat.event_id,
            tier_id=seat.tier_id,
            tier_name=tier_by_id[seat.tier_id].name,
            price_paise=tier_by_id[seat.tier_id].price_paise,
            currency="INR",
            row_label=seat.row_label,
            seat_number=seat.seat_number,
            seat_code=seat.seat_code,
            status=seat.status,
        )
        for seat in seats
    ]
    return EventSeatMapOut(
        event_id=event.id,
        event_code=event.event_code,
        title=event.title,
        status=event.status,
        currency="INR",
        tiers=[TicketTierOut.model_validate(t) for t in ordered_tiers],
        seats=seat_outs,
    )
