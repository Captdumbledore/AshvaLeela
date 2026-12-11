from datetime import UTC, datetime, timedelta

import pytest
from app.models import (
    Booking,
    BookingItem,
    BookingStatus,
    Event,
    EventCategory,
    EventStatus,
    Seat,
    SeatStatus,
    TicketTier,
    User,
    UserRole,
)
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration


def _make_user(db: Session, email: str = "buyer@ashvaleela.in") -> User:
    user = User(
        full_name="Test Buyer",
        email=email,
        phone="+919820144120",
        password_hash="hashed-secret",
        role=UserRole.CUSTOMER,
    )
    db.add(user)
    db.flush()
    return user


def _make_event(
    db: Session,
    event_code: str = "AL-2027-0001",
    title: str = "Symphony Under Amber Lights",
) -> Event:
    event = Event(
        event_code=event_code,
        title=title,
        description="Philharmonic evening showcase.",
        category=EventCategory.LIVE_MUSIC,
        status=EventStatus.ON_SALE,
        venue_name="NCPA Grand Theatre",
        city="Mumbai",
        event_date=datetime.now(UTC) + timedelta(days=10),
    )
    db.add(event)
    db.flush()
    return event


def _make_tier(
    db: Session,
    event: Event,
    *,
    name: str = "Orchestra Front",
    price_paise: int = 125000,
    is_assigned_seating: bool = True,
    total_capacity: int = 10,
    available_seats: int = 10,
) -> TicketTier:
    tier = TicketTier(
        event_id=event.id,
        name=name,
        price_paise=price_paise,
        is_assigned_seating=is_assigned_seating,
        total_capacity=total_capacity,
        available_seats=available_seats,
    )
    db.add(tier)
    db.flush()
    return tier


def _make_seat(
    db: Session,
    event: Event,
    tier: TicketTier,
    *,
    row_label: str = "A",
    seat_number: int = 1,
) -> Seat:
    seat = Seat(
        event_id=event.id,
        tier_id=tier.id,
        row_label=row_label,
        seat_number=seat_number,
        seat_code=f"{row_label}{seat_number}",
        status=SeatStatus.AVAILABLE,
    )
    db.add(seat)
    db.flush()
    return seat


def _make_booking(
    db: Session,
    user: User,
    event: Event,
    *,
    booking_ref: str = "AL-4092",
    qr_token: str = "QR-AL-4092-XYZ",
    total_amount_paise: int = 125000,
    status: BookingStatus = BookingStatus.CONFIRMED,
    idempotency_key: str | None = None,
    idempotency_payload_hash: str | None = None,
) -> Booking:
    booking = Booking(
        booking_ref=booking_ref,
        user_id=user.id,
        event_id=event.id,
        status=status,
        total_amount_paise=total_amount_paise,
        currency="INR",
        qr_token=qr_token,
        idempotency_key=idempotency_key,
        idempotency_payload_hash=idempotency_payload_hash,
    )
    db.add(booking)
    db.flush()
    return booking


def test_event_code_sequence_exists_and_increments(db_session: Session) -> None:
    first = db_session.execute(text("SELECT nextval('event_code_seq')")).scalar_one()
    second = db_session.execute(text("SELECT nextval('event_code_seq')")).scalar_one()
    assert second == first + 1


def test_event_code_must_be_unique(db_session: Session) -> None:
    _make_event(db_session, event_code="AL-2027-0100")
    with pytest.raises(IntegrityError):
        _make_event(db_session, event_code="AL-2027-0100", title="Duplicate Code Event")


def test_seat_cannot_reference_tier_from_different_event(db_session: Session) -> None:
    event_a = _make_event(db_session, event_code="AL-2027-0002", title="Event A")
    event_b = _make_event(db_session, event_code="AL-2027-0003", title="Event B")
    tier_b = _make_tier(db_session, event_b)

    cross_seat = Seat(
        event_id=event_a.id,
        tier_id=tier_b.id,
        row_label="A",
        seat_number=1,
        seat_code="A1",
        status=SeatStatus.AVAILABLE,
    )
    db_session.add(cross_seat)
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_seat_code_unique_within_same_event(db_session: Session) -> None:
    event = _make_event(db_session, event_code="AL-2027-0004")
    tier = _make_tier(db_session, event)
    _make_seat(db_session, event, tier, row_label="A", seat_number=1)

    with pytest.raises(IntegrityError):
        _make_seat(db_session, event, tier, row_label="A", seat_number=1)


def test_booking_item_valid_assigned_and_general_admission(db_session: Session) -> None:
    user = _make_user(db_session)
    event = _make_event(db_session, event_code="AL-2027-0005")
    assigned_tier = _make_tier(db_session, event, name="Orchestra", is_assigned_seating=True)
    ga_tier = _make_tier(db_session, event, name="Lawn GA", is_assigned_seating=False)
    seat = _make_seat(db_session, event, assigned_tier, row_label="A", seat_number=1)
    booking = _make_booking(db_session, user, event)

    item_assigned = BookingItem(
        booking_id=booking.id,
        event_id=event.id,
        tier_id=assigned_tier.id,
        seat_id=seat.id,
        quantity=1,
        unit_price_paise=assigned_tier.price_paise,
        is_active=True,
    )
    item_ga = BookingItem(
        booking_id=booking.id,
        event_id=event.id,
        tier_id=ga_tier.id,
        seat_id=None,
        quantity=2,
        unit_price_paise=ga_tier.price_paise,
        is_active=True,
    )
    db_session.add_all([item_assigned, item_ga])
    db_session.flush()


def test_booking_item_rejects_seat_from_different_event(db_session: Session) -> None:
    user = _make_user(db_session)
    event_a = _make_event(db_session, event_code="AL-2027-0006", title="Event Alpha")
    event_b = _make_event(db_session, event_code="AL-2027-0007", title="Event Beta")
    tier_a = _make_tier(db_session, event_a, name="Tier A")
    tier_b = _make_tier(db_session, event_b, name="Tier B")
    seat_b = _make_seat(db_session, event_b, tier_b, row_label="B", seat_number=2)
    booking_a = _make_booking(db_session, user, event_a, booking_ref="AL-5001", qr_token="QR-5001")

    invalid_item = BookingItem(
        booking_id=booking_a.id,
        event_id=event_a.id,
        tier_id=tier_a.id,
        seat_id=seat_b.id,
        quantity=1,
        unit_price_paise=tier_a.price_paise,
        is_active=True,
    )
    db_session.add(invalid_item)
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_booking_item_rejects_seat_from_different_tier_same_event(db_session: Session) -> None:
    user = _make_user(db_session)
    event = _make_event(db_session, event_code="AL-2027-0008")
    tier_orchestra = _make_tier(db_session, event, name="Orchestra", price_paise=125000)
    tier_balcony = _make_tier(db_session, event, name="Balcony", price_paise=85000)
    balcony_seat = _make_seat(db_session, event, tier_balcony, row_label="C", seat_number=1)
    booking = _make_booking(db_session, user, event, booking_ref="AL-5002", qr_token="QR-5002")

    mismatched_item = BookingItem(
        booking_id=booking.id,
        event_id=event.id,
        tier_id=tier_orchestra.id,
        seat_id=balcony_seat.id,
        quantity=1,
        unit_price_paise=tier_orchestra.price_paise,
        is_active=True,
    )
    db_session.add(mismatched_item)
    with pytest.raises(IntegrityError):
        db_session.flush()


def test_booking_item_rejects_mismatched_booking_event_or_tier_event(db_session: Session) -> None:
    user = _make_user(db_session)
    event_a = _make_event(db_session, event_code="AL-2027-0009", title="Event One")
    event_b = _make_event(db_session, event_code="AL-2027-0010", title="Event Two")
    tier_b = _make_tier(db_session, event_b, is_assigned_seating=False)
    booking_a = _make_booking(db_session, user, event_a, booking_ref="AL-5003", qr_token="QR-5003")

    with db_session.begin_nested():
        wrong_event_item = BookingItem(
            booking_id=booking_a.id,
            event_id=event_b.id,
            tier_id=tier_b.id,
            seat_id=None,
            quantity=1,
            unit_price_paise=tier_b.price_paise,
            is_active=True,
        )
        db_session.add(wrong_event_item)
        with pytest.raises(IntegrityError):
            db_session.flush()

    with db_session.begin_nested():
        wrong_tier_item = BookingItem(
            booking_id=booking_a.id,
            event_id=event_a.id,
            tier_id=tier_b.id,
            seat_id=None,
            quantity=1,
            unit_price_paise=tier_b.price_paise,
            is_active=True,
        )
        db_session.add(wrong_tier_item)
        with pytest.raises(IntegrityError):
            db_session.flush()


def test_active_seat_partial_unique_constraint(db_session: Session) -> None:
    user_1 = _make_user(db_session, email="u1@ashvaleela.in")
    user_2 = _make_user(db_session, email="u2@ashvaleela.in")
    event = _make_event(db_session, event_code="AL-2027-0011")
    tier = _make_tier(db_session, event)
    seat = _make_seat(db_session, event, tier, row_label="A", seat_number=3)

    b1 = _make_booking(db_session, user_1, event, booking_ref="AL-6001", qr_token="QR-6001")
    b2 = _make_booking(db_session, user_2, event, booking_ref="AL-6002", qr_token="QR-6002")

    item_1 = BookingItem(
        booking_id=b1.id,
        event_id=event.id,
        tier_id=tier.id,
        seat_id=seat.id,
        quantity=1,
        unit_price_paise=tier.price_paise,
        is_active=True,
    )
    db_session.add(item_1)
    db_session.flush()

    with db_session.begin_nested():
        duplicate_active = BookingItem(
            booking_id=b2.id,
            event_id=event.id,
            tier_id=tier.id,
            seat_id=seat.id,
            quantity=1,
            unit_price_paise=tier.price_paise,
            is_active=True,
        )
        db_session.add(duplicate_active)
        with pytest.raises(IntegrityError):
            db_session.flush()

    # Deactivating the first booking item allows a new active booking on the same seat
    item_1.is_active = False
    db_session.flush()

    rebooked = BookingItem(
        booking_id=b2.id,
        event_id=event.id,
        tier_id=tier.id,
        seat_id=seat.id,
        quantity=1,
        unit_price_paise=tier.price_paise,
        is_active=True,
    )
    db_session.add(rebooked)
    db_session.flush()


def test_historical_booking_protection_on_delete_restrict(db_session: Session) -> None:
    user = _make_user(db_session, email="history@ashvaleela.in")
    unbooked_event = _make_event(db_session, event_code="AL-2027-0012", title="Unbooked Event")
    _make_tier(db_session, unbooked_event)
    db_session.delete(unbooked_event)
    db_session.flush()

    booked_event = _make_event(db_session, event_code="AL-2027-0013", title="Booked Event")
    tier = _make_tier(db_session, booked_event)
    seat = _make_seat(db_session, booked_event, tier, row_label="A", seat_number=4)
    booking = _make_booking(
        db_session,
        user,
        booked_event,
        booking_ref="AL-7001",
        qr_token="QR-7001",
        status=BookingStatus.CANCELLED,
    )
    item = BookingItem(
        booking_id=booking.id,
        event_id=booked_event.id,
        tier_id=tier.id,
        seat_id=seat.id,
        quantity=1,
        unit_price_paise=tier.price_paise,
        is_active=False,
    )
    db_session.add(item)
    db_session.flush()

    for target in (booked_event, user, tier, seat):
        with db_session.begin_nested():
            db_session.delete(target)
            with pytest.raises(IntegrityError):
                db_session.flush()


def test_integer_paise_and_inventory_check_constraints(db_session: Session) -> None:
    user = _make_user(db_session, email="paise@ashvaleela.in")
    event = _make_event(db_session, event_code="AL-2027-0014")

    with db_session.begin_nested():
        db_session.add(
            TicketTier(
                event_id=event.id,
                name="Negative Price",
                price_paise=-1,
                is_assigned_seating=False,
                total_capacity=10,
                available_seats=10,
            )
        )
        with pytest.raises(IntegrityError):
            db_session.flush()

    with db_session.begin_nested():
        db_session.add(
            TicketTier(
                event_id=event.id,
                name="Negative Available",
                price_paise=1000,
                is_assigned_seating=False,
                total_capacity=10,
                available_seats=-1,
            )
        )
        with pytest.raises(IntegrityError):
            db_session.flush()

    with db_session.begin_nested():
        db_session.add(
            TicketTier(
                event_id=event.id,
                name="Overflow Available",
                price_paise=1000,
                is_assigned_seating=False,
                total_capacity=10,
                available_seats=11,
            )
        )
        with pytest.raises(IntegrityError):
            db_session.flush()

    with db_session.begin_nested():
        db_session.add(
            Booking(
                booking_ref="AL-8001",
                user_id=user.id,
                event_id=event.id,
                status=BookingStatus.CONFIRMED,
                total_amount_paise=-500,
                currency="INR",
                qr_token="QR-8001",
            )
        )
        with pytest.raises(IntegrityError):
            db_session.flush()

    with db_session.begin_nested():
        db_session.add(
            Booking(
                booking_ref="AL-8002",
                user_id=user.id,
                event_id=event.id,
                status=BookingStatus.CANCELLED,
                total_amount_paise=5000,
                refund_amount_paise=-100,
                currency="INR",
                qr_token="QR-8002",
            )
        )
        with pytest.raises(IntegrityError):
            db_session.flush()

    tier = _make_tier(db_session, event, is_assigned_seating=False)
    booking = _make_booking(db_session, user, event, booking_ref="AL-8003", qr_token="QR-8003")
    with db_session.begin_nested():
        db_session.add(
            BookingItem(
                booking_id=booking.id,
                event_id=event.id,
                tier_id=tier.id,
                seat_id=None,
                quantity=0,
                unit_price_paise=1000,
                is_active=True,
            )
        )
        with pytest.raises(IntegrityError):
            db_session.flush()


def test_idempotency_key_partial_unique_constraint(db_session: Session) -> None:
    user_1 = _make_user(db_session, email="idem1@ashvaleela.in")
    user_2 = _make_user(db_session, email="idem2@ashvaleela.in")
    event_a = _make_event(db_session, event_code="AL-2027-0015", title="Idem Event A")
    event_b = _make_event(db_session, event_code="AL-2027-0016", title="Idem Event B")

    # Multiple bookings with NULL idempotency_key are allowed for the same (user, event)
    _make_booking(
        db_session,
        user_1,
        event_a,
        booking_ref="AL-9001",
        qr_token="QR-9001",
        idempotency_key=None,
    )
    _make_booking(
        db_session,
        user_1,
        event_a,
        booking_ref="AL-9002",
        qr_token="QR-9002",
        idempotency_key=None,
    )

    # Non-null idempotency key is unique per (user_id, event_id)
    _make_booking(
        db_session,
        user_1,
        event_a,
        booking_ref="AL-9003",
        qr_token="QR-9003",
        idempotency_key="req-abc-123",
        idempotency_payload_hash="hash-1",
    )

    # Same key allowed for different user or different event
    _make_booking(
        db_session,
        user_2,
        event_a,
        booking_ref="AL-9004",
        qr_token="QR-9004",
        idempotency_key="req-abc-123",
        idempotency_payload_hash="hash-1",
    )
    _make_booking(
        db_session,
        user_1,
        event_b,
        booking_ref="AL-9005",
        qr_token="QR-9005",
        idempotency_key="req-abc-123",
        idempotency_payload_hash="hash-1",
    )

    # Duplicate (user_id, event_id, idempotency_key) must fail
    with pytest.raises(IntegrityError):
        _make_booking(
            db_session,
            user_1,
            event_a,
            booking_ref="AL-9006",
            qr_token="QR-9006",
            idempotency_key="req-abc-123",
            idempotency_payload_hash="hash-2",
        )


def test_users_lower_email_functional_unique_index(db_session: Session) -> None:
    _make_user(db_session, email="CaseTest@AshvaLeela.in")
    with pytest.raises(IntegrityError):
        _make_user(db_session, email="casetest@ashvaleela.in")
