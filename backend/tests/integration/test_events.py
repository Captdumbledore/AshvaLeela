from datetime import UTC, datetime, timedelta

import pytest
from app.core.security import create_access_token, hash_password
from app.models import (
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
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration


def _auth_headers(db: Session, *, email: str, role: UserRole) -> dict[str, str]:
    user = User(
        full_name="Discovery User",
        email=email,
        password_hash=hash_password("StrongPass123"),
        role=role,
    )
    db.add(user)
    db.flush()
    token = create_access_token(subject=str(user.id), role=role.value)
    return {"Authorization": f"Bearer {token}"}


def _seed_catalog(db: Session) -> dict[str, Event]:
    now = datetime.now(UTC)
    symphony = Event(
        event_code="AL-2026-0001",
        title="Symphony Under Amber Lights",
        description="Philharmonic orchestra in Mumbai.",
        category=EventCategory.LIVE_MUSIC,
        status=EventStatus.SELLING_FAST,
        venue_name="NCPA Grand Theatre",
        city="Mumbai",
        event_date=now + timedelta(days=5),
        is_featured=True,
    )
    summit = Event(
        event_code="AL-2027-0002",
        title="Design & Product Summit",
        description="Keynote conference in Bengaluru.",
        category=EventCategory.CONFERENCES,
        status=EventStatus.ON_SALE,
        venue_name="Bangalore International Centre",
        city="Bengaluru",
        event_date=now + timedelta(days=12),
        is_featured=False,
    )
    draft_show = Event(
        event_code="AL-2027-0003",
        title="Hidden Draft Concert",
        description="Should not appear in public customer discovery.",
        category=EventCategory.LIVE_MUSIC,
        status=EventStatus.DRAFT,
        venue_name="Secret Venue",
        city="Mumbai",
        event_date=now + timedelta(days=20),
        is_featured=False,
    )
    db.add_all([symphony, summit, draft_show])
    db.flush()

    t_sym_1 = TicketTier(
        event_id=symphony.id,
        name="Orchestra",
        price_paise=125000,
        is_assigned_seating=True,
        total_capacity=2,
        available_seats=1,
    )
    t_sym_2 = TicketTier(
        event_id=symphony.id,
        name="Balcony",
        price_paise=68000,
        is_assigned_seating=True,
        total_capacity=2,
        available_seats=2,
    )
    t_sum = TicketTier(
        event_id=summit.id,
        name="General Pass",
        price_paise=120000,
        is_assigned_seating=False,
        total_capacity=100,
        available_seats=64,
    )
    t_draft = TicketTier(
        event_id=draft_show.id,
        name="Early Bird",
        price_paise=30000,
        is_assigned_seating=False,
        total_capacity=50,
        available_seats=50,
    )
    db.add_all([t_sym_1, t_sym_2, t_sum, t_draft])
    db.flush()

    db.add_all(
        [
            Seat(
                event_id=symphony.id,
                tier_id=t_sym_1.id,
                row_label="A",
                seat_number=1,
                seat_code="A1",
                status=SeatStatus.BOOKED,
            ),
            Seat(
                event_id=symphony.id,
                tier_id=t_sym_1.id,
                row_label="A",
                seat_number=2,
                seat_code="A2",
                status=SeatStatus.AVAILABLE,
            ),
            Seat(
                event_id=symphony.id,
                tier_id=t_sym_2.id,
                row_label="C",
                seat_number=1,
                seat_code="C1",
                status=SeatStatus.AVAILABLE,
            ),
            Seat(
                event_id=symphony.id,
                tier_id=t_sym_2.id,
                row_label="C",
                seat_number=2,
                seat_code="C2",
                status=SeatStatus.AVAILABLE,
            ),
        ]
    )
    db.flush()
    return {"symphony": symphony, "summit": summit, "draft": draft_show}


def test_events_discovery_search_detail_and_seats_require_authentication(
    client: TestClient,
    db_session: Session,
) -> None:
    catalog = _seed_catalog(db_session)
    symphony_id = catalog["symphony"].id

    assert client.get("/api/events").status_code == 401
    assert client.get("/api/events/search?q=Symphony").status_code == 401
    assert client.get(f"/api/events/{symphony_id}").status_code == 401
    assert client.get(f"/api/events/{symphony_id}/seats").status_code == 401


def test_events_list_filter_sort_and_search_routing_order(
    client: TestClient,
    db_session: Session,
) -> None:
    catalog = _seed_catalog(db_session)
    cust_headers = _auth_headers(db_session, email="viewer@ashvaleela.in", role=UserRole.CUSTOMER)
    admin_headers = _auth_headers(db_session, email="adm_view@ashvaleela.in", role=UserRole.ADMIN)

    # List excludes DRAFT
    list_resp = client.get("/api/events", headers=cust_headers)
    assert list_resp.status_code == 200
    items = list_resp.json()["items"]
    assert len(items) == 2
    assert [i["title"] for i in items] == [
        "Symphony Under Amber Lights",
        "Design & Product Summit",
    ]
    assert items[0]["min_price_paise"] == 68000
    assert items[0]["total_available_seats"] == 3
    assert items[0]["currency"] == "INR"

    # Sort price_desc puts Summit (120000 min) ahead of Symphony (68000 min)
    desc_resp = client.get("/api/events?sort=price_desc", headers=cust_headers)
    assert desc_resp.status_code == 200
    assert [i["title"] for i in desc_resp.json()["items"]] == [
        "Design & Product Summit",
        "Symphony Under Amber Lights",
    ]

    # Sort price_asc and seats_asc
    asc_resp = client.get("/api/events?sort=price_asc", headers=cust_headers)
    assert asc_resp.status_code == 200
    assert asc_resp.json()["items"][0]["id"] == str(catalog["symphony"].id)

    seats_asc_resp = client.get("/api/events?sort=seats_asc", headers=cust_headers)
    assert seats_asc_resp.status_code == 200
    assert seats_asc_resp.json()["items"][0]["id"] == str(catalog["symphony"].id)

    # Filter by city & category
    city_resp = client.get("/api/events?city=bengaluru", headers=cust_headers)
    assert city_resp.status_code == 200
    assert len(city_resp.json()["items"]) == 1
    assert city_resp.json()["items"][0]["id"] == str(catalog["summit"].id)

    cat_resp = client.get("/api/events?category=CONFERENCES", headers=cust_headers)
    assert cat_resp.status_code == 200
    assert [i["id"] for i in cat_resp.json()["items"]] == [str(catalog["summit"].id)]

    # /api/events/search must match the search route, not /{id} UUID parser
    search_resp = client.get("/api/events/search?q=ncpa", headers=cust_headers)
    assert search_resp.status_code == 200
    assert len(search_resp.json()["items"]) == 1
    assert search_resp.json()["items"][0]["event_code"] == "AL-2026-0001"

    # Customer cannot view DRAFT event detail; Admin can
    draft_id = catalog["draft"].id
    assert client.get(f"/api/events/{draft_id}", headers=cust_headers).status_code == 404
    assert client.get(f"/api/events/{draft_id}", headers=admin_headers).status_code == 200

    # Seat map returns seats sorted cleanly with tier prices
    seats_resp = client.get(f"/api/events/{catalog['symphony'].id}/seats", headers=cust_headers)
    assert seats_resp.status_code == 200
    seat_data = seats_resp.json()
    assert len(seat_data["seats"]) == 4
    booked = next(s for s in seat_data["seats"] if s["seat_code"] == "A1")
    assert booked["status"] == "BOOKED"
    assert booked["price_paise"] == 125000
