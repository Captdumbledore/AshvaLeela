from datetime import UTC, datetime, timedelta

import pytest
from app.core.security import create_access_token, hash_password
from app.models import (
    Booking,
    BookingItem,
    BookingStatus,
    Event,
    EventCategory,
    EventStatus,
    Seat,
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
        full_name="Test User",
        email=email,
        password_hash=hash_password("StrongPass123"),
        role=role,
    )
    db.add(user)
    db.flush()
    token = create_access_token(subject=str(user.id), role=role.value)
    return user, {"Authorization": f"Bearer {token}"}


def _future_iso(days: int = 15) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).isoformat()


def _sample_assigned_payload(
    *,
    event_code: str | None = None,
    status: str = "ON_SALE",
    title: str = "Symphony Under Amber Lights",
) -> dict:
    payload: dict = {
        "title": title,
        "description": "72-piece philharmonic orchestra evening performance.",
        "category": "LIVE_MUSIC",
        "status": status,
        "venue_name": "NCPA Grand Theatre",
        "city": "Mumbai",
        "event_date": _future_iso(15),
        "doors_open_time": "18:45:00",
        "duration_minutes": 135,
        "gate_info": "Gate B",
        "is_featured": True,
        "tiers": [
            {
                "name": "Orchestra Front",
                "description": "Rows A-B with lounge access",
                "price_paise": 125000,
                "is_assigned_seating": True,
                "total_capacity": 6,
                "rows": [
                    {"row_label": "A", "seat_count": 3},
                    {"row_label": "B", "seat_count": 3},
                ],
            },
            {
                "name": "Grand Balcony",
                "description": "Elevated view",
                "price_paise": 85000,
                "is_assigned_seating": True,
                "total_capacity": 4,
                "rows": [
                    {"row_label": "C", "seat_count": 4},
                ],
            },
        ],
    }
    if event_code is not None:
        payload["event_code"] = event_code
    return payload


def _sample_ga_payload(
    *,
    event_code: str | None = None,
    title: str = "Design & Product Summit 2027",
    capacity: int = 100,
    price_paise: int = 120000,
) -> dict:
    payload: dict = {
        "title": title,
        "description": "Full-day conference pass with keynote auditorium access.",
        "category": "CONFERENCES",
        "status": "ON_SALE",
        "venue_name": "Bangalore International Centre",
        "city": "Bengaluru",
        "event_date": _future_iso(30),
        "tiers": [
            {
                "name": "General Pass",
                "price_paise": price_paise,
                "is_assigned_seating": False,
                "total_capacity": capacity,
            }
        ],
    }
    if event_code is not None:
        payload["event_code"] = event_code
    return payload


def test_admin_permissions_enforced_on_all_admin_endpoints(
    client: TestClient,
    db_session: Session,
) -> None:
    _, cust_headers = _create_user(db_session, email="cust@ashvaleela.in", role=UserRole.CUSTOMER)
    _, admin_headers = _create_user(db_session, email="admin@ashvaleela.in", role=UserRole.ADMIN)

    # Unauthenticated -> 401
    assert client.post("/api/events", json=_sample_ga_payload()).status_code == 401
    assert client.get("/api/admin/dashboard").status_code == 401

    # Customer -> 403
    assert (
        client.post("/api/events", json=_sample_ga_payload(), headers=cust_headers).status_code
        == 403
    )
    assert client.get("/api/admin/dashboard", headers=cust_headers).status_code == 403

    # Admin creates an event -> 201
    created = client.post("/api/events", json=_sample_ga_payload(), headers=admin_headers)
    assert created.status_code == 201
    event_id = created.json()["id"]

    # Customer blocked on PUT, DELETE, add-seats
    assert (
        client.put(
            f"/api/events/{event_id}",
            json={"title": "Hacked Title"},
            headers=cust_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/events/{event_id}/add-seats",
            json={"amount": 10},
            headers=cust_headers,
        ).status_code
        == 403
    )
    assert client.delete(f"/api/events/{event_id}", headers=cust_headers).status_code == 403


def test_create_event_auto_generates_unique_event_code_and_rejects_duplicate(
    client: TestClient,
    db_session: Session,
) -> None:
    _, admin_headers = _create_user(db_session, email="adm1@ashvaleela.in", role=UserRole.ADMIN)

    r1 = client.post("/api/events", json=_sample_ga_payload(), headers=admin_headers)
    r2 = client.post(
        "/api/events",
        json=_sample_ga_payload(title="Second Curated Summit"),
        headers=admin_headers,
    )
    assert r1.status_code == 201
    assert r2.status_code == 201

    code1 = r1.json()["event_code"]
    code2 = r2.json()["event_code"]
    assert code1.startswith("AL-")
    assert code2.startswith("AL-")
    assert code1 != code2

    explicit = client.post(
        "/api/events",
        json=_sample_ga_payload(event_code="  al-custom-01 "),
        headers=admin_headers,
    )
    assert explicit.status_code == 201
    assert explicit.json()["event_code"] == "AL-CUSTOM-01"

    duplicate = client.post(
        "/api/events",
        json=_sample_ga_payload(event_code="AL-CUSTOM-01", title="Duplicate Event Code"),
        headers=admin_headers,
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "EVENT_CODE_EXISTS"


def test_create_event_generates_assigned_seats_and_ga_tiers_with_paise(
    client: TestClient,
    db_session: Session,
) -> None:
    _, admin_headers = _create_user(db_session, email="adm2@ashvaleela.in", role=UserRole.ADMIN)
    _, cust_headers = _create_user(db_session, email="cust2@ashvaleela.in", role=UserRole.CUSTOMER)

    resp = client.post("/api/events", json=_sample_assigned_payload(), headers=admin_headers)
    assert resp.status_code == 201
    body = resp.json()
    assert body["currency"] == "INR"
    assert body["total_capacity"] == 10
    assert body["total_available_seats"] == 10
    assert body["min_price_paise"] == 85000
    assert len(body["tiers"]) == 2

    seats_resp = client.get(f"/api/events/{body['id']}/seats", headers=cust_headers)
    assert seats_resp.status_code == 200
    seats = seats_resp.json()["seats"]
    assert len(seats) == 10
    assert {s["seat_code"] for s in seats} == {
        "A1",
        "A2",
        "A3",
        "B1",
        "B2",
        "B3",
        "C1",
        "C2",
        "C3",
        "C4",
    }

    # GA event produces zero Seat rows
    ga_resp = client.post("/api/events", json=_sample_ga_payload(), headers=admin_headers)
    assert ga_resp.status_code == 201
    ga_id = ga_resp.json()["id"]
    ga_seats = db_session.execute(select(Seat).where(Seat.event_id == ga_id)).scalars().all()
    assert ga_seats == []


def test_reject_manual_inventory_derived_statuses_and_invalid_inputs(
    client: TestClient,
    db_session: Session,
) -> None:
    _, admin_headers = _create_user(db_session, email="adm3@ashvaleela.in", role=UserRole.ADMIN)

    for forbidden_status in ("SELLING_FAST", "SOLD_OUT", "CANCELLED"):
        bad = client.post(
            "/api/events",
            json=_sample_assigned_payload(status=forbidden_status),
            headers=admin_headers,
        )
        assert bad.status_code == 422

    # Past date, negative price, zero capacity, mismatched row total
    past_payload = _sample_ga_payload()
    past_payload["event_date"] = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    assert client.post("/api/events", json=past_payload, headers=admin_headers).status_code == 422

    neg_price = _sample_ga_payload(price_paise=-100)
    assert client.post("/api/events", json=neg_price, headers=admin_headers).status_code == 422

    zero_cap = _sample_ga_payload(capacity=0)
    assert client.post("/api/events", json=zero_cap, headers=admin_headers).status_code == 422

    bad_rows = _sample_assigned_payload()
    bad_rows["tiers"][0]["total_capacity"] = 99
    assert client.post("/api/events", json=bad_rows, headers=admin_headers).status_code == 422

    # Valid event created, then test PUT rejecting SELLING_FAST / SOLD_OUT
    ok = client.post("/api/events", json=_sample_ga_payload(), headers=admin_headers)
    assert ok.status_code == 201
    event_id = ok.json()["id"]

    for derived in ("SELLING_FAST", "SOLD_OUT"):
        upd = client.put(
            f"/api/events/{event_id}",
            json={"status": derived},
            headers=admin_headers,
        )
        assert upd.status_code == 422


def test_create_event_rolls_back_atomically_on_duplicate_seat_code_failure(
    client: TestClient,
    db_session: Session,
) -> None:
    _, admin_headers = _create_user(db_session, email="adm_rb@ashvaleela.in", role=UserRole.ADMIN)
    payload = _sample_assigned_payload(title="Rollback Verification Event")
    # Tier 2 duplicates row A already defined in Tier 1
    payload["tiers"][1]["rows"] = [{"row_label": "A", "seat_count": 4}]

    resp = client.post("/api/events", json=payload, headers=admin_headers)
    assert resp.status_code in (409, 422)

    persisted = db_session.execute(
        select(Event).where(Event.title == "Rollback Verification Event")
    ).scalar_one_or_none()
    assert persisted is None


def test_add_seats_works_for_ga_only_and_syncs_status_across_tiers(
    client: TestClient,
    db_session: Session,
) -> None:
    _, admin_headers = _create_user(db_session, email="adm4@ashvaleela.in", role=UserRole.ADMIN)

    # Assigned seating event -> add-seats must fail with 400
    assigned_resp = client.post(
        "/api/events", json=_sample_assigned_payload(), headers=admin_headers
    )
    assert assigned_resp.status_code == 201
    assigned_event = assigned_resp.json()

    reject_assigned = client.post(
        f"/api/events/{assigned_event['id']}/add-seats",
        json={"tier_id": assigned_event["tiers"][0]["id"], "amount": 10},
        headers=admin_headers,
    )
    assert reject_assigned.status_code == 400
    assert reject_assigned.json()["code"] == "ASSIGNED_TIER_REQUIRES_SEAT_RECORDS"

    # Mixed event: Tier 1 assigned (0 available), Tier 2 GA (10 cap, 0 available) -> SOLD_OUT
    event = Event(
        event_code="AL-2027-MIX1",
        title="Mixed Tier Showcase",
        description="Mixed seating event",
        category=EventCategory.THEATER_ARTS,
        status=EventStatus.SOLD_OUT,
        venue_name="Kamani Auditorium",
        city="New Delhi",
        event_date=datetime.now(UTC) + timedelta(days=20),
    )
    db_session.add(event)
    db_session.flush()

    assigned_tier = TicketTier(
        event_id=event.id,
        name="VIP Box",
        price_paise=200000,
        is_assigned_seating=True,
        total_capacity=2,
        available_seats=0,
    )
    ga_tier = TicketTier(
        event_id=event.id,
        name="Gallery GA",
        price_paise=50000,
        is_assigned_seating=False,
        total_capacity=10,
        available_seats=0,
    )
    db_session.add_all([assigned_tier, ga_tier])
    db_session.flush()

    # Adding +10 seats to GA tier updates inventory & transitions SOLD_OUT -> ON_SALE
    add_resp = client.post(
        f"/api/events/{event.id}/add-seats",
        json={"tier_id": str(ga_tier.id), "amount": 10},
        headers=admin_headers,
    )
    assert add_resp.status_code == 200
    updated_tier = add_resp.json()
    assert updated_tier["total_capacity"] == 20
    assert updated_tier["available_seats"] == 10

    detail = client.get(f"/api/events/{event.id}", headers=admin_headers).json()
    assert detail["total_capacity"] == 22
    assert detail["total_available_seats"] == 10
    assert detail["status"] == "ON_SALE"


def test_update_event_preserves_draft_and_cancelled_during_sync(
    client: TestClient,
    db_session: Session,
) -> None:
    _, admin_headers = _create_user(db_session, email="adm5@ashvaleela.in", role=UserRole.ADMIN)

    draft_resp = client.post(
        "/api/events",
        json=_sample_assigned_payload(status="DRAFT", title="Draft Symphony Night"),
        headers=admin_headers,
    )
    assert draft_resp.status_code == 201
    event_id = draft_resp.json()["id"]
    assert draft_resp.json()["status"] == "DRAFT"

    # Updating title while still DRAFT preserves DRAFT
    upd_draft = client.put(
        f"/api/events/{event_id}",
        json={"title": "Updated Draft Symphony"},
        headers=admin_headers,
    )
    assert upd_draft.status_code == 200
    assert upd_draft.json()["status"] == "DRAFT"

    # Publishing transitions DRAFT -> ON_SALE
    publish = client.put(
        f"/api/events/{event_id}",
        json={"status": "ON_SALE"},
        headers=admin_headers,
    )
    assert publish.status_code == 200
    assert publish.json()["status"] == "ON_SALE"

    # Cancelling transitions to CANCELLED and stays CANCELLED even after GA add-seats check
    cancel = client.put(
        f"/api/events/{event_id}",
        json={"status": "CANCELLED"},
        headers=admin_headers,
    )
    assert cancel.status_code == 200
    assert cancel.json()["status"] == "CANCELLED"


def test_delete_event_succeeds_without_bookings_and_returns_409_when_booked(
    client: TestClient,
    db_session: Session,
) -> None:
    buyer, _ = _create_user(db_session, email="buyer_del@ashvaleela.in", role=UserRole.CUSTOMER)
    _, admin_headers = _create_user(db_session, email="adm6@ashvaleela.in", role=UserRole.ADMIN)

    # Event with zero bookings -> deleted cleanly
    unbooked = client.post("/api/events", json=_sample_ga_payload(), headers=admin_headers).json()
    del_ok = client.delete(f"/api/events/{unbooked['id']}", headers=admin_headers)
    assert del_ok.status_code == 200
    assert client.get(f"/api/events/{unbooked['id']}", headers=admin_headers).status_code == 404

    # Event with historical (even cancelled) booking -> 409 Conflict
    booked = client.post(
        "/api/events",
        json=_sample_ga_payload(title="Booked Historical Event"),
        headers=admin_headers,
    ).json()
    tier_id = booked["tiers"][0]["id"]
    booking = Booking(
        booking_ref="AL-9991",
        user_id=buyer.id,
        event_id=booked["id"],
        status=BookingStatus.CANCELLED,
        total_amount_paise=120000,
        currency="INR",
        qr_token="QR-DEL-9991",
    )
    db_session.add(booking)
    db_session.flush()
    db_session.add(
        BookingItem(
            booking_id=booking.id,
            event_id=booked["id"],
            tier_id=tier_id,
            seat_id=None,
            quantity=1,
            unit_price_paise=120000,
            is_active=False,
        )
    )
    db_session.flush()

    del_conflict = client.delete(f"/api/events/{booked['id']}", headers=admin_headers)
    assert del_conflict.status_code == 409
    assert del_conflict.json()["code"] == "EVENT_HAS_BOOKINGS"


def test_admin_dashboard_metrics_and_search(
    client: TestClient,
    db_session: Session,
) -> None:
    buyer, _ = _create_user(db_session, email="buyer_dash@ashvaleela.in", role=UserRole.CUSTOMER)
    _, admin_headers = _create_user(db_session, email="adm7@ashvaleela.in", role=UserRole.ADMIN)

    ev = client.post(
        "/api/events",
        json=_sample_ga_payload(title="Dashboard Analytics Live", capacity=50, price_paise=100000),
        headers=admin_headers,
    ).json()
    tier_id = ev["tiers"][0]["id"]

    # Simulate 2 confirmed tickets sold (200,000 paise) in DB for dashboard metric verification
    tier = db_session.execute(select(TicketTier).where(TicketTier.id == tier_id)).scalar_one()
    tier.available_seats = 48
    booking = Booking(
        booking_ref="AL-7771",
        user_id=buyer.id,
        event_id=ev["id"],
        status=BookingStatus.CONFIRMED,
        total_amount_paise=200000,
        currency="INR",
        qr_token="QR-DASH-7771",
    )
    db_session.add(booking)
    db_session.flush()
    db_session.add(
        BookingItem(
            booking_id=booking.id,
            event_id=ev["id"],
            tier_id=tier_id,
            seat_id=None,
            quantity=2,
            unit_price_paise=100000,
            is_active=True,
        )
    )
    db_session.flush()

    dash = client.get("/api/admin/dashboard?q=Dashboard", headers=admin_headers)
    assert dash.status_code == 200
    data = dash.json()
    assert data["tickets_sold_30d"] == 2
    assert data["gross_revenue_paise"] == 200000
    assert data["active_events_count"] == 1
    assert data["total_seats_remaining"] == 48
    assert data["avg_occupancy_pct"] == 4.0
    assert len(data["events"]) == 1
