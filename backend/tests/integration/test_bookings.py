from datetime import UTC, datetime, timedelta

import pytest
from app.core.security import create_access_token, hash_password
from app.models import (
    Booking,
    BookingItem,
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


def _create_user(db: Session, *, email: str, role: UserRole) -> tuple[User, dict[str, str]]:
    user = User(
        full_name="Booking Test User",
        email=email,
        password_hash=hash_password("StrongPass123"),
        role=role,
    )
    db.add(user)
    db.commit()
    token = create_access_token(subject=str(user.id), role=role.value)
    return user, {"Authorization": f"Bearer {token}"}


def _seed_mixed_event(
    db: Session,
    *,
    status: EventStatus = EventStatus.ON_SALE,
    days_offset: int = 10,
    ga_capacity: int = 5,
    assigned_seats_count: int = 4,
) -> dict:
    event = Event(
        event_code=f"AL-BK-{int(datetime.now(UTC).timestamp() * 1000) % 1000000}",
        title="AshvaLeela Gala Showcase",
        description="Mixed seating gala event.",
        category=EventCategory.LIVE_MUSIC,
        status=status,
        venue_name="NCPA Grand Theatre",
        city="Mumbai",
        event_date=datetime.now(UTC) + timedelta(days=days_offset),
        gate_info="Gate B",
    )
    db.add(event)
    db.flush()

    assigned_tier = TicketTier(
        event_id=event.id,
        name="Orchestra",
        price_paise=125000,
        is_assigned_seating=True,
        total_capacity=assigned_seats_count,
        available_seats=assigned_seats_count,
    )
    ga_tier = TicketTier(
        event_id=event.id,
        name="Lawn GA",
        price_paise=50000,
        is_assigned_seating=False,
        total_capacity=ga_capacity,
        available_seats=ga_capacity,
    )
    db.add_all([assigned_tier, ga_tier])
    db.flush()

    seats = [
        Seat(
            event_id=event.id,
            tier_id=assigned_tier.id,
            row_label="A",
            seat_number=i,
            seat_code=f"A{i}",
            status=SeatStatus.AVAILABLE,
        )
        for i in range(1, assigned_seats_count + 1)
    ]
    db.add_all(seats)
    db.commit()
    return {
        "event": event,
        "assigned_tier": assigned_tier,
        "ga_tier": ga_tier,
        "seats": seats,
    }


def test_booking_and_history_require_authentication(
    client: TestClient,
    db_session: Session,
) -> None:
    seeded = _seed_mixed_event(db_session)
    event_id = seeded["event"].id

    assert (
        client.post(
            f"/api/events/{event_id}/book",
            json={"tier_items": [{"tier_id": str(seeded["ga_tier"].id), "quantity": 1}]},
        ).status_code
        == 401
    )
    assert client.get("/api/bookings/me").status_code == 401


def test_book_assigned_and_ga_tiers_records_paise_snapshot_and_syncs_status(
    client: TestClient,
    db_session: Session,
) -> None:
    _, cust_headers = _create_user(db_session, email="buyer1@ashvaleela.in", role=UserRole.CUSTOMER)
    seeded = _seed_mixed_event(db_session, ga_capacity=2, assigned_seats_count=2)
    event = seeded["event"]
    s1, s2 = seeded["seats"]
    ga_tier = seeded["ga_tier"]

    # Book 2 assigned seats + 2 GA passes in one booking -> sells out entire event
    resp = client.post(
        f"/api/events/{event.id}/book",
        json={
            "seat_ids": [str(s1.id), str(s2.id)],
            "tier_items": [{"tier_id": str(ga_tier.id), "quantity": 2}],
        },
        headers=cust_headers,
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["status"] == "CONFIRMED"
    assert body["currency"] == "INR"
    # 2 * 125000 + 2 * 50000 = 350000 paise
    assert body["total_amount_paise"] == 350000
    assert body["booking_ref"].startswith("AL-")
    assert body["qr_token"].startswith(body["booking_ref"])
    assert len(body["items"]) == 3

    # Price snapshot stays intact even if tier price changes later
    ga_tier.price_paise = 999999
    db_session.commit()
    detail = client.get(f"/api/bookings/{body['id']}", headers=cust_headers).json()
    assert detail["total_amount_paise"] == 350000
    ga_item = next(item for item in detail["items"] if item["seat_id"] is None)
    assert ga_item["unit_price_paise"] == 50000
    assert ga_item["quantity"] == 2
    assigned_items = [item for item in detail["items"] if item["seat_id"] is not None]
    assert all(item["unit_price_paise"] == 125000 for item in assigned_items)

    # Cancelling after tier price increase uses original snapshot, not current tier price
    cancelled = client.post(f"/api/bookings/{body['id']}/cancel", headers=cust_headers)
    assert cancelled.status_code == 200
    assert cancelled.json()["refund_amount_paise"] == 350000

    db_session.refresh(event)
    assert event.status == EventStatus.ON_SALE
    assert seeded["assigned_tier"].available_seats == 2
    assert ga_tier.available_seats == 2


def test_reject_bookings_for_draft_cancelled_sold_out_past_and_invalid_inputs(
    client: TestClient,
    db_session: Session,
) -> None:
    _, cust_headers = _create_user(db_session, email="buyer2@ashvaleela.in", role=UserRole.CUSTOMER)

    for bad_status in (EventStatus.DRAFT, EventStatus.CANCELLED, EventStatus.SOLD_OUT):
        seeded = _seed_mixed_event(db_session, status=bad_status)
        if bad_status == EventStatus.SOLD_OUT:
            seeded["ga_tier"].available_seats = 0
            seeded["assigned_tier"].available_seats = 0
            db_session.commit()
        resp = client.post(
            f"/api/events/{seeded['event'].id}/book",
            json={"tier_items": [{"tier_id": str(seeded["ga_tier"].id), "quantity": 1}]},
            headers=cust_headers,
        )
        assert resp.status_code in (400, 409)

    # Past event
    past_seeded = _seed_mixed_event(db_session, days_offset=-1)
    past_resp = client.post(
        f"/api/events/{past_seeded['event'].id}/book",
        json={"tier_items": [{"tier_id": str(past_seeded["ga_tier"].id), "quantity": 1}]},
        headers=cust_headers,
    )
    assert past_resp.status_code == 400
    assert past_resp.json()["code"] == "EVENT_ALREADY_STARTED"

    # Empty payload & invalid quantity & overbooking GA
    valid = _seed_mixed_event(db_session, ga_capacity=3)
    ev_id = valid["event"].id
    assert (
        client.post(f"/api/events/{ev_id}/book", json={}, headers=cust_headers).status_code == 422
    )
    assert (
        client.post(
            f"/api/events/{ev_id}/book",
            json={"tier_items": [{"tier_id": str(valid["ga_tier"].id), "quantity": 0}]},
            headers=cust_headers,
        ).status_code
        == 422
    )
    overbook = client.post(
        f"/api/events/{ev_id}/book",
        json={"tier_items": [{"tier_id": str(valid["ga_tier"].id), "quantity": 4}]},
        headers=cust_headers,
    )
    assert overbook.status_code == 409
    assert overbook.json()["code"] == "INSUFFICIENT_CAPACITY"
    db_session.refresh(valid["ga_tier"])
    assert valid["ga_tier"].available_seats == 3

    # Using tier_items on an assigned-seating tier must fail
    wrong_mode = client.post(
        f"/api/events/{ev_id}/book",
        json={"tier_items": [{"tier_id": str(valid["assigned_tier"].id), "quantity": 1}]},
        headers=cust_headers,
    )
    assert wrong_mode.status_code == 400

    # Seat belonging to another event must fail without modifying inventory
    other = _seed_mixed_event(db_session)
    cross_seat = client.post(
        f"/api/events/{ev_id}/book",
        json={"seat_ids": [str(other["seats"][0].id)]},
        headers=cust_headers,
    )
    assert cross_seat.status_code == 400


def test_idempotency_key_replays_booking_and_conflicts_on_different_payload(
    client: TestClient,
    db_session: Session,
) -> None:
    _, cust_headers = _create_user(
        db_session, email="idem_bk@ashvaleela.in", role=UserRole.CUSTOMER
    )
    seeded = _seed_mixed_event(db_session, ga_capacity=1)
    ev_id = seeded["event"].id
    ga_id = seeded["ga_tier"].id

    headers = {**cust_headers, "Idempotency-Key": "checkout-key-001"}
    payload = {"tier_items": [{"tier_id": str(ga_id), "quantity": 1}]}

    first = client.post(f"/api/events/{ev_id}/book", json=payload, headers=headers)
    assert first.status_code == 201
    booking_id = first.json()["id"]

    # Identical retry even after event is now SOLD_OUT returns the original booking
    replay = client.post(f"/api/events/{ev_id}/book", json=payload, headers=headers)
    assert replay.status_code in (200, 201)
    assert replay.json()["id"] == booking_id
    assert replay.json()["booking_ref"] == first.json()["booking_ref"]

    # Same key with different payload -> 409 Conflict
    diff_payload = {"seat_ids": [str(seeded["seats"][0].id)]}
    conflict = client.post(f"/api/events/{ev_id}/book", json=diff_payload, headers=headers)
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "IDEMPOTENCY_KEY_CONFLICT"


def test_booking_history_detail_ownership_and_cancellation_lifecycle(
    client: TestClient,
    db_session: Session,
) -> None:
    owner, owner_headers = _create_user(
        db_session, email="owner@ashvaleela.in", role=UserRole.CUSTOMER
    )
    other, other_headers = _create_user(
        db_session, email="other@ashvaleela.in", role=UserRole.CUSTOMER
    )
    _, admin_headers = _create_user(db_session, email="adm_bk@ashvaleela.in", role=UserRole.ADMIN)

    seeded = _seed_mixed_event(db_session, ga_capacity=1, assigned_seats_count=1)
    event = seeded["event"]
    seat = seeded["seats"][0]
    ga_tier = seeded["ga_tier"]

    booked = client.post(
        f"/api/events/{event.id}/book",
        json={
            "seat_ids": [str(seat.id)],
            "tier_items": [{"tier_id": str(ga_tier.id), "quantity": 1}],
        },
        headers=owner_headers,
    ).json()
    booking_id = booked["id"]

    # Other customer cannot view or cancel -> 403
    assert client.get(f"/api/bookings/{booking_id}", headers=other_headers).status_code == 403
    assert (
        client.post(f"/api/bookings/{booking_id}/cancel", headers=other_headers).status_code == 403
    )

    # History filters
    assert len(client.get("/api/bookings/me", headers=owner_headers).json()["items"]) == 1
    assert (
        len(client.get("/api/bookings/me?filter=upcoming", headers=owner_headers).json()["items"])
        == 1
    )
    assert (
        len(client.get("/api/bookings/me?filter=cancelled", headers=owner_headers).json()["items"])
        == 0
    )
    assert len(client.get("/api/bookings/me", headers=other_headers).json()["items"]) == 0

    # Owner cancels before event starts -> restores seat, GA capacity, and SOLD_OUT -> ON_SALE
    cancel_resp = client.post(
        f"/api/bookings/{booking_id}/cancel",
        json={"reason": "Schedule conflict"},
        headers=owner_headers,
    )
    assert cancel_resp.status_code == 200
    cancelled_body = cancel_resp.json()
    assert cancelled_body["status"] == "CANCELLED"
    assert cancelled_body["refund_amount_paise"] == 175000
    assert cancelled_body["cancel_reason"] == "Schedule conflict"

    db_session.refresh(event)
    db_session.refresh(seat)
    db_session.refresh(ga_tier)
    db_session.refresh(seeded["assigned_tier"])
    assert seat.status == SeatStatus.AVAILABLE
    assert ga_tier.available_seats == 1
    assert seeded["assigned_tier"].available_seats == 1
    assert event.status == EventStatus.ON_SALE

    # Duplicate cancel -> 409 ALREADY_CANCELLED
    dup_cancel = client.post(f"/api/bookings/{booking_id}/cancel", headers=owner_headers)
    assert dup_cancel.status_code == 409
    assert dup_cancel.json()["code"] == "ALREADY_CANCELLED"

    # Cancelled booking visible in cancelled filter; items preserved with is_active=False
    assert (
        len(client.get("/api/bookings/me?filter=cancelled", headers=owner_headers).json()["items"])
        == 1
    )
    assert (
        len(client.get("/api/bookings/me?filter=upcoming", headers=owner_headers).json()["items"])
        == 0
    )
    items = (
        db_session.execute(select(BookingItem).where(BookingItem.booking_id == booking_id))
        .scalars()
        .all()
    )
    assert len(items) == 2
    assert all(not item.is_active for item in items)

    # New booking succeeds; ADMIN cannot cancel customer's booking via customer route
    rebooked = client.post(
        f"/api/events/{event.id}/book",
        json={"seat_ids": [str(seat.id)]},
        headers=other_headers,
    )
    assert rebooked.status_code == 201
    rebooked_id = rebooked.json()["id"]
    admin_cancel = client.post(
        f"/api/bookings/{rebooked_id}/cancel",
        headers=admin_headers,
    )
    assert admin_cancel.status_code == 403
    owner_cancel = client.post(
        f"/api/bookings/{rebooked_id}/cancel",
        headers=other_headers,
    )
    assert owner_cancel.status_code == 200


def test_cancel_rejected_after_event_start_and_rollback_on_db_error(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    buyer, buyer_headers = _create_user(
        db_session, email="past_c@ashvaleela.in", role=UserRole.CUSTOMER
    )
    seeded = _seed_mixed_event(db_session, ga_capacity=5)
    event = seeded["event"]
    ga_tier = seeded["ga_tier"]

    booked = client.post(
        f"/api/events/{event.id}/book",
        json={"tier_items": [{"tier_id": str(ga_tier.id), "quantity": 2}]},
        headers=buyer_headers,
    ).json()
    assert ga_tier.available_seats == 3

    # Move event_date into the past -> cancel must fail with 400
    event.event_date = datetime.now(UTC) - timedelta(minutes=5)
    db_session.commit()
    late_cancel = client.post(f"/api/bookings/{booked['id']}/cancel", headers=buyer_headers)
    assert late_cancel.status_code == 400
    assert late_cancel.json()["code"] == "EVENT_ALREADY_STARTED"

    # Simulate DB error during booking -> transaction rolls back completely, inventory untouched
    future_seeded = _seed_mixed_event(db_session, ga_capacity=5)
    from app.services import booking_service

    def _boom(*_args, **_kwargs):
        raise RuntimeError("Simulated DB failure")

    monkeypatch.setattr(booking_service, "sync_event_status_locked", _boom)
    with pytest.raises(RuntimeError, match="Simulated DB failure"):
        client.post(
            f"/api/events/{future_seeded['event'].id}/book",
            json={"tier_items": [{"tier_id": str(future_seeded["ga_tier"].id), "quantity": 2}]},
            headers=buyer_headers,
        )

    db_session.expire_all()
    refetched_tier = db_session.execute(
        select(TicketTier).where(TicketTier.id == future_seeded["ga_tier"].id)
    ).scalar_one()
    assert refetched_tier.available_seats == 5
    created_bookings = (
        db_session.execute(select(Booking).where(Booking.event_id == future_seeded["event"].id))
        .scalars()
        .all()
    )
    assert created_bookings == []


def test_booking_detail_and_cancel_auth_and_not_found(
    client: TestClient,
    db_session: Session,
) -> None:
    owner, owner_headers = _create_user(
        db_session, email="auth_own@ashvaleela.in", role=UserRole.CUSTOMER
    )
    _, admin_headers = _create_user(db_session, email="auth_adm@ashvaleela.in", role=UserRole.ADMIN)
    seeded = _seed_mixed_event(db_session, ga_capacity=3)

    booked = client.post(
        f"/api/events/{seeded['event'].id}/book",
        json={"tier_items": [{"tier_id": str(seeded["ga_tier"].id), "quantity": 1}]},
        headers=owner_headers,
    ).json()
    booking_id = booked["id"]

    # Unauthenticated -> 401
    assert client.get(f"/api/bookings/{booking_id}").status_code == 401
    assert client.post(f"/api/bookings/{booking_id}/cancel").status_code == 401

    # Admin cannot view another customer's booking via customer-facing endpoint -> 403
    admin_view = client.get(f"/api/bookings/{booking_id}", headers=admin_headers)
    assert admin_view.status_code == 403
    owner_view = client.get(f"/api/bookings/{booking_id}", headers=owner_headers)
    assert owner_view.status_code == 200
    assert owner_view.json()["user_id"] == str(owner.id)

    # Nonexistent booking -> 404
    missing_id = "00000000-0000-0000-0000-000000000099"
    assert client.get(f"/api/bookings/{missing_id}", headers=owner_headers).status_code == 404
    assert (
        client.post(f"/api/bookings/{missing_id}/cancel", headers=owner_headers).status_code == 404
    )


def test_cancel_rollback_on_mid_transaction_error_preserves_all_state(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, buyer_headers = _create_user(
        db_session, email="cancel_rb@ashvaleela.in", role=UserRole.CUSTOMER
    )
    seeded = _seed_mixed_event(db_session, ga_capacity=4, assigned_seats_count=2)
    event = seeded["event"]
    seat = seeded["seats"][0]
    ga_tier = seeded["ga_tier"]

    booked = client.post(
        f"/api/events/{event.id}/book",
        json={
            "seat_ids": [str(seat.id)],
            "tier_items": [{"tier_id": str(ga_tier.id), "quantity": 2}],
        },
        headers=buyer_headers,
    ).json()
    booking_id = booked["id"]

    from app.services import booking_service

    def _boom_after_restore(*_args, **_kwargs):
        raise RuntimeError("Simulated DB error during cancellation")

    monkeypatch.setattr(booking_service, "sync_event_status_locked", _boom_after_restore)
    with pytest.raises(RuntimeError, match="Simulated DB error during cancellation"):
        client.post(f"/api/bookings/{booking_id}/cancel", headers=buyer_headers)

    db_session.expire_all()
    booking = db_session.execute(select(Booking).where(Booking.id == booking_id)).scalar_one()
    refetched_seat = db_session.execute(select(Seat).where(Seat.id == seat.id)).scalar_one()
    refetched_ga = db_session.execute(
        select(TicketTier).where(TicketTier.id == ga_tier.id)
    ).scalar_one()
    refetched_assigned = db_session.execute(
        select(TicketTier).where(TicketTier.id == seeded["assigned_tier"].id)
    ).scalar_one()
    items = (
        db_session.execute(select(BookingItem).where(BookingItem.booking_id == booking_id))
        .scalars()
        .all()
    )

    assert booking.status.value == "CONFIRMED"
    assert booking.cancelled_at is None
    assert booking.refund_amount_paise is None
    assert refetched_seat.status == SeatStatus.BOOKED
    assert refetched_ga.available_seats == 2
    assert refetched_assigned.available_seats == 1
    assert all(item.is_active for item in items)


def test_multi_ga_tier_booking_and_selling_fast_transitions(
    client: TestClient,
    db_session: Session,
) -> None:
    _, buyer_headers = _create_user(
        db_session, email="multi_ga@ashvaleela.in", role=UserRole.CUSTOMER
    )
    event = Event(
        event_code="AL-MGA-2027",
        title="Multi GA Festival",
        description="Two GA tiers testing SELLING_FAST boundary.",
        category=EventCategory.LIVE_MUSIC,
        status=EventStatus.ON_SALE,
        venue_name="Jayamahal Lawn",
        city="Bengaluru",
        event_date=datetime.now(UTC) + timedelta(days=14),
    )
    db_session.add(event)
    db_session.flush()

    vip_ga = TicketTier(
        event_id=event.id,
        name="VIP Lawn",
        price_paise=150000,
        is_assigned_seating=False,
        total_capacity=10,
        available_seats=10,
    )
    std_ga = TicketTier(
        event_id=event.id,
        name="Standard Lawn",
        price_paise=50000,
        is_assigned_seating=False,
        total_capacity=10,
        available_seats=10,
    )
    db_session.add_all([vip_ga, std_ga])
    db_session.commit()

    # Book 9 VIP + 8 Standard = 17 of 20 -> 3 left (<= 15% of 20) -> SELLING_FAST
    resp = client.post(
        f"/api/events/{event.id}/book",
        json={
            "tier_items": [
                {"tier_id": str(vip_ga.id), "quantity": 9},
                {"tier_id": str(std_ga.id), "quantity": 8},
            ]
        },
        headers=buyer_headers,
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["total_amount_paise"] == 9 * 150000 + 8 * 50000
    by_tier = {item["tier_id"]: item for item in data["items"]}
    assert by_tier[str(vip_ga.id)]["quantity"] == 9
    assert by_tier[str(vip_ga.id)]["unit_price_paise"] == 150000
    assert by_tier[str(std_ga.id)]["quantity"] == 8
    assert by_tier[str(std_ga.id)]["unit_price_paise"] == 50000

    db_session.expire_all()
    db_event = db_session.execute(select(Event).where(Event.id == event.id)).scalar_one()
    db_vip = db_session.execute(select(TicketTier).where(TicketTier.id == vip_ga.id)).scalar_one()
    db_std = db_session.execute(select(TicketTier).where(TicketTier.id == std_ga.id)).scalar_one()
    assert db_vip.available_seats == 1
    assert db_std.available_seats == 2
    assert db_event.status == EventStatus.SELLING_FAST

    # Cancel -> restores both tiers and transitions SELLING_FAST -> ON_SALE
    cancel_resp = client.post(f"/api/bookings/{data['id']}/cancel", headers=buyer_headers)
    assert cancel_resp.status_code == 200
    db_session.expire_all()
    db_event = db_session.execute(select(Event).where(Event.id == event.id)).scalar_one()
    db_vip = db_session.execute(select(TicketTier).where(TicketTier.id == vip_ga.id)).scalar_one()
    db_std = db_session.execute(select(TicketTier).where(TicketTier.id == std_ga.id)).scalar_one()
    assert db_vip.available_seats == 10
    assert db_std.available_seats == 10
    assert db_event.status == EventStatus.ON_SALE
