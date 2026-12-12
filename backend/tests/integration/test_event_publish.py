from datetime import UTC, datetime, timedelta

import pytest
from app.core.security import create_access_token, hash_password
from app.models import Event, EventCategory, EventStatus, TicketTier, User, UserRole
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration


def _create_user(db: Session, *, email: str, role: UserRole) -> dict[str, str]:
    user = User(
        full_name="Publish Tester",
        email=email,
        password_hash=hash_password("StrongPass123"),
        role=role,
    )
    db.add(user)
    db.flush()
    token = create_access_token(subject=str(user.id), role=role.value)
    return {"Authorization": f"Bearer {token}"}


def _future_iso(days: int = 10) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).isoformat()


def test_draft_hidden_until_published_then_visible_and_bookable_for_customers(
    client: TestClient,
    db_session: Session,
) -> None:
    admin_headers = _create_user(db_session, email="pub.admin@ashvaleela.in", role=UserRole.ADMIN)
    cust_headers = _create_user(db_session, email="pub.cust@ashvaleela.in", role=UserRole.CUSTOMER)

    create_resp = client.post(
        "/api/events",
        headers=admin_headers,
        json={
            "title": "Unreleased Classical Evening",
            "description": "Draft concert waiting for admin sign-off.",
            "category": "LIVE_MUSIC",
            "status": "DRAFT",
            "venue_name": "NCPA Tata Theatre",
            "city": "Mumbai",
            "event_date": _future_iso(12),
            "tiers": [
                {
                    "name": "General Admission",
                    "price_paise": 120000,
                    "is_assigned_seating": False,
                    "total_capacity": 25,
                }
            ],
        },
    )
    assert create_resp.status_code == 201
    event_data = create_resp.json()
    event_id = event_data["id"]
    tier_id = event_data["tiers"][0]["id"]
    assert event_data["status"] == "DRAFT"

    # Customers cannot discover, view, or book a DRAFT event
    assert client.get("/api/events", headers=cust_headers).json()["total"] == 0
    assert client.get(f"/api/events/{event_id}", headers=cust_headers).status_code == 404
    book_draft = client.post(
        f"/api/events/{event_id}/book",
        headers=cust_headers,
        json={"tier_items": [{"tier_id": tier_id, "quantity": 1}]},
    )
    assert book_draft.status_code in (400, 409)

    # Admin publishes DRAFT -> ON_SALE
    publish_resp = client.put(
        f"/api/events/{event_id}",
        headers=admin_headers,
        json={"status": "ON_SALE"},
    )
    assert publish_resp.status_code == 200
    assert publish_resp.json()["status"] == "ON_SALE"

    # Now visible in customer discovery, detail, and bookable
    list_resp = client.get("/api/events", headers=cust_headers)
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 1
    assert list_resp.json()["items"][0]["id"] == event_id
    assert list_resp.json()["items"][0]["status"] == "ON_SALE"

    detail_resp = client.get(f"/api/events/{event_id}", headers=cust_headers)
    assert detail_resp.status_code == 200
    assert detail_resp.json()["status"] == "ON_SALE"

    book_live = client.post(
        f"/api/events/{event_id}/book",
        headers=cust_headers,
        json={"tier_items": [{"tier_id": tier_id, "quantity": 2}]},
    )
    assert book_live.status_code == 201
    assert book_live.json()["status"] == "CONFIRMED"


def test_publish_requires_admin_authorization(
    client: TestClient,
    db_session: Session,
) -> None:
    admin_headers = _create_user(
        db_session, email="pub.rbac.adm@ashvaleela.in", role=UserRole.ADMIN
    )
    cust_headers = _create_user(
        db_session, email="pub.rbac.cust@ashvaleela.in", role=UserRole.CUSTOMER
    )

    draft_resp = client.post(
        "/api/events",
        headers=admin_headers,
        json={
            "title": "Restricted Draft Event",
            "description": "Only admin may publish.",
            "category": "THEATER_ARTS",
            "status": "DRAFT",
            "venue_name": "Prithvi Theatre",
            "city": "Mumbai",
            "event_date": _future_iso(14),
            "tiers": [
                {
                    "name": "Standard",
                    "price_paise": 80000,
                    "is_assigned_seating": False,
                    "total_capacity": 30,
                }
            ],
        },
    )
    assert draft_resp.status_code == 201
    event_id = draft_resp.json()["id"]

    unauth = client.put(f"/api/events/{event_id}", json={"status": "ON_SALE"})
    assert unauth.status_code == 401

    forbidden = client.put(
        f"/api/events/{event_id}",
        headers=cust_headers,
        json={"status": "ON_SALE"},
    )
    assert forbidden.status_code == 403

    # Still remains DRAFT
    check = client.get(f"/api/events/{event_id}", headers=admin_headers)
    assert check.status_code == 200
    assert check.json()["status"] == "DRAFT"


def test_publish_rejects_draft_without_tiers_or_with_past_event_date(
    client: TestClient,
    db_session: Session,
) -> None:
    admin_headers = _create_user(db_session, email="pub.inv.adm@ashvaleela.in", role=UserRole.ADMIN)

    # 1. Seeded invalid DRAFT with no ticket tiers
    tierless_draft = Event(
        event_code="AL-2027-9901",
        title="Tierless Draft Show",
        description="Missing ticket tiers.",
        category=EventCategory.CONFERENCES,
        status=EventStatus.DRAFT,
        venue_name="Jio World Centre",
        city="Mumbai",
        event_date=datetime.now(UTC) + timedelta(days=10),
    )
    db_session.add(tierless_draft)
    db_session.commit()

    resp_no_tiers = client.put(
        f"/api/events/{tierless_draft.id}",
        headers=admin_headers,
        json={"status": "ON_SALE"},
    )
    assert resp_no_tiers.status_code == 400
    assert resp_no_tiers.json()["code"] == "INVALID_EVENT_FOR_PUBLISH"

    # Remains DRAFT after rejection
    check_no_tiers = client.get(f"/api/events/{tierless_draft.id}", headers=admin_headers)
    assert check_no_tiers.status_code == 200
    assert check_no_tiers.json()["status"] == "DRAFT"

    # 2. Seeded DRAFT whose event_date is now in the past
    past_draft = Event(
        event_code="AL-2026-9902",
        title="Expired Draft Showcase",
        description="Date already elapsed.",
        category=EventCategory.SPORTS,
        status=EventStatus.DRAFT,
        venue_name="Wankhede Stadium",
        city="Mumbai",
        event_date=datetime.now(UTC) - timedelta(days=1),
    )
    db_session.add(past_draft)
    db_session.flush()
    db_session.add(
        TicketTier(
            event_id=past_draft.id,
            name="Stand Pass",
            price_paise=50000,
            is_assigned_seating=False,
            total_capacity=20,
            available_seats=20,
        )
    )
    db_session.commit()

    resp_past = client.put(
        f"/api/events/{past_draft.id}",
        headers=admin_headers,
        json={"status": "ON_SALE"},
    )
    assert resp_past.status_code == 400
    assert resp_past.json()["code"] == "INVALID_EVENT_FOR_PUBLISH"
    check_past = client.get(f"/api/events/{past_draft.id}", headers=admin_headers)
    assert check_past.status_code == 200
    assert check_past.json()["status"] == "DRAFT"
