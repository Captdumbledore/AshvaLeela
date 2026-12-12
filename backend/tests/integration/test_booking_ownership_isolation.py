from datetime import UTC, datetime, timedelta

import pytest
from app.core.security import create_access_token, hash_password
from app.models import (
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
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration


def _create_user(
    db: Session, *, full_name: str, email: str, role: UserRole
) -> tuple[User, dict[str, str]]:
    user = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password("StrongPass123"),
        role=role,
    )
    db.add(user)
    db.flush()
    token = create_access_token(subject=str(user.id), role=role.value)
    return user, {"Authorization": f"Bearer {token}"}


def _seed_event_for_isolation(db: Session) -> dict:
    event = Event(
        event_code="AL-2027-7701",
        title="Ownership Isolation Gala",
        description="Event for verifying strict booking isolation.",
        category=EventCategory.LIVE_MUSIC,
        status=EventStatus.ON_SALE,
        venue_name="NCPA Grand Theatre",
        city="Mumbai",
        event_date=datetime.now(UTC) + timedelta(days=12),
    )
    db.add(event)
    db.flush()

    ga_tier = TicketTier(
        event_id=event.id,
        name="General Admission",
        price_paise=100000,
        is_assigned_seating=False,
        total_capacity=10,
        available_seats=10,
    )
    assigned_tier = TicketTier(
        event_id=event.id,
        name="VIP Front Row",
        price_paise=250000,
        is_assigned_seating=True,
        total_capacity=2,
        available_seats=2,
    )
    db.add_all([ga_tier, assigned_tier])
    db.flush()

    seat_a = Seat(
        event_id=event.id,
        tier_id=assigned_tier.id,
        row_label="A",
        seat_number=1,
        seat_code="A1",
        status=SeatStatus.AVAILABLE,
    )
    seat_b = Seat(
        event_id=event.id,
        tier_id=assigned_tier.id,
        row_label="A",
        seat_number=2,
        seat_code="A2",
        status=SeatStatus.AVAILABLE,
    )
    db.add_all([seat_a, seat_b])
    db.commit()

    return {
        "event": event,
        "ga_tier": ga_tier,
        "assigned_tier": assigned_tier,
        "seats": [seat_a, seat_b],
    }


def test_booking_ownership_isolation_across_customers_and_admin(
    client: TestClient,
    db_session: Session,
) -> None:
    admin_user, admin_headers = _create_user(
        db_session,
        full_name="Platform Admin",
        email="iso.admin@ashvaleela.in",
        role=UserRole.ADMIN,
    )
    cust_a, cust_a_headers = _create_user(
        db_session,
        full_name="Customer Alpha",
        email="iso.alpha@ashvaleela.in",
        role=UserRole.CUSTOMER,
    )
    cust_b, cust_b_headers = _create_user(
        db_session,
        full_name="Customer Beta",
        email="iso.beta@ashvaleela.in",
        role=UserRole.CUSTOMER,
    )

    seeded = _seed_event_for_isolation(db_session)
    event = seeded["event"]
    ga_tier = seeded["ga_tier"]
    assigned_tier = seeded["assigned_tier"]
    seat_a, seat_b = seeded["seats"]

    # Independent bookings by Customer A, Customer B, and Admin's personal account
    book_a_resp = client.post(
        f"/api/events/{event.id}/book",
        headers=cust_a_headers,
        json={
            "seat_ids": [str(seat_a.id)],
            "tier_items": [{"tier_id": str(ga_tier.id), "quantity": 2}],
        },
    )
    assert book_a_resp.status_code == 201
    booking_a = book_a_resp.json()
    assert booking_a["user_id"] == str(cust_a.id)

    book_b_resp = client.post(
        f"/api/events/{event.id}/book",
        headers=cust_b_headers,
        json={
            "seat_ids": [str(seat_b.id)],
            "tier_items": [{"tier_id": str(ga_tier.id), "quantity": 1}],
        },
    )
    assert book_b_resp.status_code == 201
    booking_b = book_b_resp.json()
    assert booking_b["user_id"] == str(cust_b.id)

    book_adm_resp = client.post(
        f"/api/events/{event.id}/book",
        headers=admin_headers,
        json={"tier_items": [{"tier_id": str(ga_tier.id), "quantity": 1}]},
    )
    assert book_adm_resp.status_code == 201
    booking_adm = book_adm_resp.json()
    assert booking_adm["user_id"] == str(admin_user.id)

    # 1-3. /api/bookings/me returns ONLY the caller's bookings (ignores spoofed params)
    me_a = client.get(f"/api/bookings/me?user_id={cust_b.id}", headers=cust_a_headers).json()
    assert [b["id"] for b in me_a["items"]] == [booking_a["id"]]

    me_b = client.get(f"/api/bookings/me?user_id={cust_a.id}", headers=cust_b_headers).json()
    assert [b["id"] for b in me_b["items"]] == [booking_b["id"]]

    me_adm = client.get(f"/api/bookings/me?user_id={cust_a.id}", headers=admin_headers).json()
    assert [b["id"] for b in me_adm["items"]] == [booking_adm["id"]]

    # 4. Customer A cannot view or cancel Customer B's booking
    assert client.get(f"/api/bookings/{booking_b['id']}", headers=cust_a_headers).status_code == 403
    assert (
        client.post(f"/api/bookings/{booking_b['id']}/cancel", headers=cust_a_headers).status_code
        == 403
    )

    # 5. Admin cannot retrieve or cancel Customer A's personal booking via customer endpoints
    assert client.get(f"/api/bookings/{booking_a['id']}", headers=admin_headers).status_code == 403
    assert (
        client.post(f"/api/bookings/{booking_a['id']}/cancel", headers=admin_headers).status_code
        == 403
    )

    # 6. Rejected unauthorized cancellation attempts left booking & inventory untouched
    db_session.expire_all()
    refetched_a = db_session.get(type(seat_a).event.property.mapper.class_, event.id)
    assert refetched_a is not None
    assert (
        client.get(f"/api/bookings/{booking_a['id']}", headers=cust_a_headers).json()["status"]
        == "CONFIRMED"
    )
    assert (
        client.get(f"/api/bookings/{booking_b['id']}", headers=cust_b_headers).json()["status"]
        == "CONFIRMED"
    )
    db_session.refresh(ga_tier)
    db_session.refresh(assigned_tier)
    db_session.refresh(seat_a)
    db_session.refresh(seat_b)
    assert ga_tier.available_seats == 6
    assert assigned_tier.available_seats == 0
    assert seat_a.status == SeatStatus.BOOKED
    assert seat_b.status == SeatStatus.BOOKED
    active_items_a = (
        db_session.execute(
            select(BookingItem).where(
                BookingItem.booking_id == booking_a["id"], BookingItem.is_active.is_(True)
            )
        )
        .scalars()
        .all()
    )
    assert len(active_items_a) == 2

    # 7. Legitimate owner cancellations still work and isolate properly
    cancel_a = client.post(f"/api/bookings/{booking_a['id']}/cancel", headers=cust_a_headers)
    assert cancel_a.status_code == 200
    assert cancel_a.json()["status"] == BookingStatus.CANCELLED.value

    cancel_adm = client.post(f"/api/bookings/{booking_adm['id']}/cancel", headers=admin_headers)
    assert cancel_adm.status_code == 200
    assert cancel_adm.json()["status"] == BookingStatus.CANCELLED.value

    # Customer B's booking remains unaffected
    check_b = client.get(f"/api/bookings/{booking_b['id']}", headers=cust_b_headers)
    assert check_b.status_code == 200
    assert check_b.json()["status"] == "CONFIRMED"

    db_session.expire_all()
    db_session.refresh(ga_tier)
    db_session.refresh(assigned_tier)
    db_session.refresh(seat_a)
    db_session.refresh(seat_b)
    assert ga_tier.available_seats == 9
    assert assigned_tier.available_seats == 1
    assert seat_a.status == SeatStatus.AVAILABLE
    assert seat_b.status == SeatStatus.BOOKED


def test_upcoming_filter_excludes_cancelled_and_past_while_all_retains_history(
    client: TestClient,
    db_session: Session,
) -> None:
    from app.models import Booking

    cust_a, cust_a_headers = _create_user(
        db_session,
        full_name="Customer Upcoming",
        email="upcoming.a@ashvaleela.in",
        role=UserRole.CUSTOMER,
    )
    cust_b, cust_b_headers = _create_user(
        db_session,
        full_name="Customer Other",
        email="upcoming.b@ashvaleela.in",
        role=UserRole.CUSTOMER,
    )

    future_event = Event(
        event_code="AL-2027-8801",
        title="Confirmed Upcoming Concert",
        description="Upcoming event with category and uploaded poster.",
        category=EventCategory.THEATER_ARTS,
        status=EventStatus.ON_SALE,
        venue_name="Prithvi Theatre",
        city="Mumbai",
        event_date=datetime.now(UTC) + timedelta(days=10),
        image_url="/uploads/events/future-poster.png",
    )
    cancelled_booking_event = Event(
        event_code="AL-2027-8802",
        title="Cancelled Booking Showcase",
        description="Upcoming event whose booking is cancelled.",
        category=EventCategory.CONFERENCES,
        status=EventStatus.ON_SALE,
        venue_name="NCPA",
        city="Mumbai",
        event_date=datetime.now(UTC) + timedelta(days=15),
    )
    past_event = Event(
        event_code="AL-2026-8803",
        title="Past Historic Recital",
        description="Already occurred in the past.",
        category=EventCategory.LIVE_MUSIC,
        status=EventStatus.ON_SALE,
        venue_name="Kamani",
        city="New Delhi",
        event_date=datetime.now(UTC) - timedelta(days=2),
    )
    db_session.add_all([future_event, cancelled_booking_event, past_event])
    db_session.flush()

    tier_future = TicketTier(
        event_id=future_event.id,
        name="Stalls",
        price_paise=120000,
        is_assigned_seating=False,
        total_capacity=20,
        available_seats=20,
    )
    tier_cancel = TicketTier(
        event_id=cancelled_booking_event.id,
        name="Pass",
        price_paise=80000,
        is_assigned_seating=False,
        total_capacity=20,
        available_seats=20,
    )
    tier_past = TicketTier(
        event_id=past_event.id,
        name="Balcony",
        price_paise=90000,
        is_assigned_seating=False,
        total_capacity=20,
        available_seats=19,
    )
    db_session.add_all([tier_future, tier_cancel, tier_past])
    db_session.flush()

    # Past confirmed booking inserted directly in DB to simulate historical attendance
    past_booking = Booking(
        booking_ref="AL-PAST-0001",
        user_id=cust_a.id,
        event_id=past_event.id,
        status=BookingStatus.CONFIRMED,
        total_amount_paise=90000,
        qr_token="qr-past-token-0001",
    )
    db_session.add(past_booking)
    db_session.flush()
    db_session.add(
        BookingItem(
            booking_id=past_booking.id,
            event_id=past_event.id,
            tier_id=tier_past.id,
            quantity=1,
            unit_price_paise=90000,
            is_active=True,
        )
    )
    db_session.commit()

    # Customer A books future_event & cancelled_booking_event (then cancels the latter)
    resp_future = client.post(
        f"/api/events/{future_event.id}/book",
        headers=cust_a_headers,
        json={"tier_items": [{"tier_id": str(tier_future.id), "quantity": 1}]},
    )
    assert resp_future.status_code == 201

    resp_to_cancel = client.post(
        f"/api/events/{cancelled_booking_event.id}/book",
        headers=cust_a_headers,
        json={"tier_items": [{"tier_id": str(tier_cancel.id), "quantity": 1}]},
    )
    assert resp_to_cancel.status_code == 201
    cancel_booking_id = resp_to_cancel.json()["id"]
    assert (
        client.post(f"/api/bookings/{cancel_booking_id}/cancel", headers=cust_a_headers).status_code
        == 200
    )

    # Customer B books cancelled_booking_event; Customer A must never see it
    assert (
        client.post(
            f"/api/events/{cancelled_booking_event.id}/book",
            headers=cust_b_headers,
            json={"tier_items": [{"tier_id": str(tier_cancel.id), "quantity": 1}]},
        ).status_code
        == 201
    )

    upcoming_a = client.get(
        f"/api/bookings/me?filter=upcoming&user_id={cust_b.id}", headers=cust_a_headers
    )
    assert upcoming_a.status_code == 200
    upcoming_items = upcoming_a.json()["items"]
    assert [item["event"]["id"] for item in upcoming_items] == [str(future_event.id)]
    assert upcoming_items[0]["event"]["category"] == EventCategory.THEATER_ARTS.value
    assert upcoming_items[0]["event"]["image_url"] == "/uploads/events/future-poster.png"

    all_a = client.get("/api/bookings/me?filter=all", headers=cust_a_headers)
    assert all_a.status_code == 200
    assert {item["event"]["id"] for item in all_a.json()["items"]} == {
        str(future_event.id),
        str(cancelled_booking_event.id),
        str(past_event.id),
    }
