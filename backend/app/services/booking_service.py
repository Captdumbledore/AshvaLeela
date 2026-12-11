import hashlib
import json
import secrets
import uuid
from collections import Counter
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
)
from app.models.booking import Booking
from app.models.booking_item import BookingItem
from app.models.enums import BookingStatus, EventStatus, SeatStatus, UserRole
from app.models.seat import Seat
from app.models.ticket_tier import TicketTier
from app.models.user import User
from app.repositories import booking_repo, event_repo, seat_repo
from app.schemas.booking import (
    BookEventRequest,
    BookingDetailOut,
    BookingEventSummaryOut,
    BookingItemOut,
    CancelBookingRequest,
)
from app.services.event_service import sync_event_status_locked


def compute_booking_payload_hash(event_id: uuid.UUID, payload: BookEventRequest) -> str:
    """Compute a canonical SHA-256 digest of a booking request for idempotency checks."""
    canonical = {
        "event_id": str(event_id),
        "seat_ids": sorted(str(sid) for sid in payload.seat_ids),
        "tier_items": sorted(
            [
                {"tier_id": str(item.tier_id), "quantity": item.quantity}
                for item in payload.tier_items
            ],
            key=lambda x: x["tier_id"],
        ),
    }
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def to_booking_detail(booking: Booking) -> BookingDetailOut:
    """Serialize a Booking with embedded Event summary and line-item snapshots."""
    item_outs = [
        BookingItemOut(
            id=item.id,
            tier_id=item.tier_id,
            tier_name=item.tier.name,
            seat_id=item.seat_id,
            seat_code=item.seat.seat_code if item.seat is not None else None,
            quantity=item.quantity,
            unit_price_paise=item.unit_price_paise,
            currency="INR",
            is_active=item.is_active,
        )
        for item in booking.items
    ]
    return BookingDetailOut(
        id=booking.id,
        booking_ref=booking.booking_ref,
        user_id=booking.user_id,
        event_id=booking.event_id,
        status=booking.status,
        total_amount_paise=booking.total_amount_paise,
        refund_amount_paise=booking.refund_amount_paise,
        currency=booking.currency,
        qr_token=booking.qr_token,
        cancel_reason=booking.cancel_reason,
        cancelled_at=booking.cancelled_at,
        created_at=booking.created_at,
        event=BookingEventSummaryOut.model_validate(booking.event),
        items=item_outs,
    )


def _normalize_idempotency_key(raw_key: str | None) -> str | None:
    if raw_key is None:
        return None
    cleaned = raw_key.strip()
    return cleaned or None


def _validate_event_bookable(event_status: EventStatus, event_date: datetime) -> None:
    if event_status in (EventStatus.DRAFT, EventStatus.CANCELLED):
        raise BadRequestError(
            "Event is not open for booking.",
            code="EVENT_NOT_BOOKABLE",
        )
    if event_date <= datetime.now(UTC):
        raise BadRequestError(
            "Cannot book tickets for an event that has already started.",
            code="EVENT_ALREADY_STARTED",
        )
    if event_status == EventStatus.SOLD_OUT:
        raise ConflictError("Event is sold out.", code="EVENT_SOLD_OUT")


def _validate_and_prepare_seats(
    seats: list[Seat],
    requested_seat_ids: list[uuid.UUID],
    tier_by_id: dict[uuid.UUID, TicketTier],
) -> Counter[uuid.UUID]:
    if len(seats) != len(requested_seat_ids):
        raise BadRequestError(
            "One or more selected seats do not belong to this event.",
            code="INVALID_SEAT_SELECTION",
        )

    seat_counts: Counter[uuid.UUID] = Counter()
    for seat in seats:
        tier = tier_by_id.get(seat.tier_id)
        if tier is None or not tier.is_assigned_seating:
            raise BadRequestError(
                f"Seat {seat.seat_code} does not belong to an assigned-seating tier.",
                code="INVALID_SEAT_SELECTION",
            )
        if seat.status != SeatStatus.AVAILABLE:
            raise ConflictError(
                f"Seat {seat.seat_code} is no longer available.",
                code="SEAT_UNAVAILABLE",
            )
        seat_counts[tier.id] += 1

    for tier_id, count in seat_counts.items():
        if tier_by_id[tier_id].available_seats < count:
            raise ConflictError(
                f"Insufficient capacity in tier '{tier_by_id[tier_id].name}'.",
                code="INSUFFICIENT_CAPACITY",
            )
    return seat_counts


def book_event(
    db: Session,
    *,
    event_id: uuid.UUID,
    user: User,
    payload: BookEventRequest,
    idempotency_key: str | None = None,
) -> tuple[BookingDetailOut, bool]:
    """Book assigned seats and/or GA tiers atomically under PostgreSQL row locks.

    Global lock order: Event -> TicketTier (ORDER BY id) -> Seat (ORDER BY id).
    Returns ``(BookingDetailOut, is_idempotent_replay)``.
    """
    clean_key = _normalize_idempotency_key(idempotency_key)
    payload_hash = compute_booking_payload_hash(event_id, payload) if clean_key else None

    try:
        # 1. Lock Event first
        event = event_repo.get_event_by_id(db, event_id, lock=True)
        if event is None:
            raise NotFoundError("Event not found.", code="EVENT_NOT_FOUND")

        # 2. Check idempotency after locking Event so replays succeed even if event just sold out
        if clean_key is not None:
            existing = booking_repo.get_by_idempotency_key(
                db,
                user_id=user.id,
                event_id=event.id,
                idempotency_key=clean_key,
            )
            if existing is not None:
                if existing.idempotency_payload_hash != payload_hash:
                    raise ConflictError(
                        "Idempotency-Key was already used with a different booking payload.",
                        code="IDEMPOTENCY_KEY_CONFLICT",
                    )
                return to_booking_detail(existing), True

        # 3. Validate Event availability and timing
        _validate_event_bookable(event.status, event.event_date)

        # 4. Lock TicketTiers ordered by ID
        tiers = event_repo.list_tiers_for_event(db, event.id, lock=True)
        tier_by_id = {tier.id: tier for tier in tiers}

        # 5. Lock Seats ordered by ID (if assigned seating requested)
        seats = seat_repo.list_seats_for_event(
            db,
            event.id,
            lock_ids=sorted(payload.seat_ids),
        )
        assigned_counts = _validate_and_prepare_seats(seats, payload.seat_ids, tier_by_id)

        # 6. Validate GA tier items
        for tier_item in payload.tier_items:
            tier = tier_by_id.get(tier_item.tier_id)
            if tier is None:
                raise BadRequestError(
                    "Ticket tier does not belong to this event.",
                    code="INVALID_TIER_SELECTION",
                )
            if tier.is_assigned_seating:
                raise BadRequestError(
                    f"Tier '{tier.name}' requires selecting specific seats.",
                    code="ASSIGNED_SEATING_REQUIRES_SEATS",
                )
            if tier.available_seats < tier_item.quantity:
                raise ConflictError(
                    f"Insufficient seats remaining in tier '{tier.name}'.",
                    code="INSUFFICIENT_CAPACITY",
                )

        # 7. Apply inventory updates & build Booking + BookingItems
        total_amount_paise = 0
        booking_items: list[BookingItem] = []

        for seat in seats:
            tier = tier_by_id[seat.tier_id]
            seat.status = SeatStatus.BOOKED
            total_amount_paise += tier.price_paise
            booking_items.append(
                BookingItem(
                    event_id=event.id,
                    tier_id=tier.id,
                    seat_id=seat.id,
                    quantity=1,
                    unit_price_paise=tier.price_paise,
                    is_active=True,
                )
            )

        for tier_id, count in assigned_counts.items():
            tier_by_id[tier_id].available_seats -= count

        for tier_item in payload.tier_items:
            tier = tier_by_id[tier_item.tier_id]
            tier.available_seats -= tier_item.quantity
            total_amount_paise += tier.price_paise * tier_item.quantity
            booking_items.append(
                BookingItem(
                    event_id=event.id,
                    tier_id=tier.id,
                    seat_id=None,
                    quantity=tier_item.quantity,
                    unit_price_paise=tier.price_paise,
                    is_active=True,
                )
            )

        booking_ref = f"AL-{uuid.uuid4().hex[:8].upper()}"
        qr_token = f"{booking_ref}-{secrets.token_hex(6).upper()}"

        booking = Booking(
            booking_ref=booking_ref,
            user_id=user.id,
            event_id=event.id,
            status=BookingStatus.CONFIRMED,
            total_amount_paise=total_amount_paise,
            currency="INR",
            qr_token=qr_token,
            idempotency_key=clean_key,
            idempotency_payload_hash=payload_hash,
        )
        db.add(booking)
        db.flush()

        for item in booking_items:
            item.booking_id = booking.id
        db.add_all(booking_items)
        db.flush()

        sync_event_status_locked(db, event, locked_tiers=tiers)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        err_msg = str(exc.orig).lower() if exc.orig is not None else str(exc).lower()
        if "uq_booking_items_active_seat" in err_msg:
            raise ConflictError(
                "One or more selected seats are already booked.",
                code="SEAT_UNAVAILABLE",
            ) from exc
        if "uq_bookings_user_event_idempotency_key" in err_msg:
            raise ConflictError(
                "Idempotency key conflict.",
                code="IDEMPOTENCY_KEY_CONFLICT",
            ) from exc
        raise
    except Exception:
        db.rollback()
        raise

    loaded = booking_repo.get_booking_by_id(db, booking.id, load_relations=True)
    assert loaded is not None
    return to_booking_detail(loaded), False


def list_my_bookings(
    db: Session,
    *,
    user: User,
    filter_mode: str = "all",
) -> list[BookingDetailOut]:
    """Return authenticated user's booking history."""
    bookings = booking_repo.list_user_bookings(db, user_id=user.id, filter_mode=filter_mode)
    return [to_booking_detail(b) for b in bookings]


def get_booking_detail(
    db: Session,
    *,
    booking_id: uuid.UUID,
    user: User,
) -> BookingDetailOut:
    """Return booking details to the owner or an administrator."""
    booking = booking_repo.get_booking_by_id(db, booking_id, load_relations=True)
    if booking is None:
        raise NotFoundError("Booking not found.", code="BOOKING_NOT_FOUND")
    if booking.user_id != user.id and user.role != UserRole.ADMIN:
        raise ForbiddenError("You do not have access to this booking.", code="FORBIDDEN")
    return to_booking_detail(booking)


def cancel_booking(
    db: Session,
    *,
    booking_id: uuid.UUID,
    user: User,
    payload: CancelBookingRequest | None = None,
) -> BookingDetailOut:
    """Cancel a CONFIRMED booking before event start and restore inventory atomically.

    Lock sequence:
    1. Non-locking initial read to discover event_id.
    2. Lock Event -> Booking -> TicketTier (ORDER BY id) -> Seat (ORDER BY id).
    3. Revalidate ownership, status, and event start time after locking.
    4. Restore seats/tier inventory, record refund_amount_paise, and commit.
    """
    try:
        # 1. Non-locking initial read to resolve event_id
        event_id = booking_repo.get_booking_event_id(db, booking_id)
        if event_id is None:
            raise NotFoundError("Booking not found.", code="BOOKING_NOT_FOUND")

        # 2. Lock Event
        event = event_repo.get_event_by_id(db, event_id, lock=True)
        if event is None:
            raise NotFoundError("Event not found.", code="EVENT_NOT_FOUND")

        # 3. Lock Booking
        booking = booking_repo.get_booking_by_id(db, booking_id, lock=True, load_relations=True)
        if booking is None:
            raise NotFoundError("Booking not found.", code="BOOKING_NOT_FOUND")

        # 4. Lock TicketTiers ordered by ID
        tiers = event_repo.list_tiers_for_event(db, event.id, lock=True)
        tier_by_id = {tier.id: tier for tier in tiers}

        # 5. Lock Seats ordered by ID
        seat_ids = sorted(
            item.seat_id for item in booking.items if item.is_active and item.seat_id is not None
        )
        seats = seat_repo.list_seats_for_event(db, event.id, lock_ids=seat_ids)

        # 6. Revalidate ownership, status, and event start time after acquiring all locks
        if booking.user_id != user.id and user.role != UserRole.ADMIN:
            raise ForbiddenError(
                "You do not have permission to cancel this booking.", code="FORBIDDEN"
            )
        if booking.status == BookingStatus.CANCELLED:
            raise ConflictError("Booking is already cancelled.", code="ALREADY_CANCELLED")
        if booking.status != BookingStatus.CONFIRMED:
            raise BadRequestError(
                "Only confirmed bookings can be cancelled.",
                code="BOOKING_NOT_CANCELLABLE",
            )
        if datetime.now(UTC) >= event.event_date:
            raise BadRequestError(
                "Cannot cancel booking after the event has started.",
                code="EVENT_ALREADY_STARTED",
            )

        # 7. Restore seats, tier availability, and record cancellation refund amount
        for seat in seats:
            seat.status = SeatStatus.AVAILABLE

        for item in booking.items:
            if item.is_active:
                tier_by_id[item.tier_id].available_seats += item.quantity
                item.is_active = False

        reason = (
            payload.reason.strip()
            if payload is not None and payload.reason is not None and payload.reason.strip()
            else None
        )
        booking.status = BookingStatus.CANCELLED
        booking.cancelled_at = datetime.now(UTC)
        booking.refund_amount_paise = booking.total_amount_paise
        booking.cancel_reason = reason

        sync_event_status_locked(db, event, locked_tiers=tiers)
        db.commit()
    except Exception:
        db.rollback()
        raise

    loaded = booking_repo.get_booking_by_id(db, booking_id, load_relations=True)
    assert loaded is not None
    return to_booking_detail(loaded)
