import threading
import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from app.core.database import get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models import Event, EventCategory, EventStatus, TicketTier, User, UserRole
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, sessionmaker

pytestmark = pytest.mark.concurrency


def _session_override(factory: sessionmaker[Session]):
    def _override() -> Generator[Session, None, None]:
        db = factory()
        try:
            yield db
        except Exception:
            db.rollback()
            raise
        finally:
            if db.in_transaction():
                db.rollback()
            db.close()

    return _override


def _create_committed_admin(factory: sessionmaker[Session]) -> tuple[uuid.UUID, dict[str, str]]:
    email = f"conc-admin-{uuid.uuid4().hex[:8]}@ashvaleela.in"
    with factory() as db:
        admin = User(
            full_name="Concurrency Admin",
            email=email,
            password_hash=hash_password("AdminPass#2026"),
            role=UserRole.ADMIN,
        )
        db.add(admin)
        db.commit()
        token = create_access_token(subject=str(admin.id), role=UserRole.ADMIN.value)
        return admin.id, {"Authorization": f"Bearer {token}"}


def test_concurrent_add_seats_has_no_lost_updates(
    committed_session_factory: sessionmaker[Session],
) -> None:
    admin_id, headers = _create_committed_admin(committed_session_factory)
    event_id: uuid.UUID | None = None

    with committed_session_factory() as db:
        event = Event(
            event_code=f"AL-CONC-{uuid.uuid4().hex[:6].upper()}",
            title="Concurrent GA Inventory Event",
            description="Tests FOR UPDATE locking on add_seats.",
            category=EventCategory.CONFERENCES,
            status=EventStatus.ON_SALE,
            venue_name="BIC",
            city="Bengaluru",
            event_date=datetime.now(UTC) + timedelta(days=15),
        )
        db.add(event)
        db.flush()
        tier = TicketTier(
            event_id=event.id,
            name="GA Pass",
            price_paise=50000,
            is_assigned_seating=False,
            total_capacity=10,
            available_seats=10,
        )
        db.add(tier)
        db.commit()
        event_id = event.id
        tier_id = tier.id

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    barrier = threading.Barrier(2)

    def _call_add() -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                f"/api/events/{event_id}/add-seats",
                json={"tier_id": str(tier_id), "amount": 10},
                headers=headers,
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_call_add)
            f2 = pool.submit(_call_add)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        assert [status for status, _ in results] == [200, 200], results

        with committed_session_factory() as verify_db:
            updated_tier = verify_db.execute(
                select(TicketTier).where(TicketTier.id == tier_id)
            ).scalar_one()
            assert updated_tier.total_capacity == 30
            assert updated_tier.available_seats == 30
    finally:
        app.dependency_overrides.clear()
        with committed_session_factory() as cleanup_db:
            if event_id is not None:
                cleanup_db.execute(delete(Event).where(Event.id == event_id))
            cleanup_db.execute(delete(User).where(User.id == admin_id))
            cleanup_db.commit()


def test_concurrent_create_event_auto_generates_unique_codes(
    committed_session_factory: sessionmaker[Session],
) -> None:
    admin_id, headers = _create_committed_admin(committed_session_factory)
    created_ids: list[str] = []

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    barrier = threading.Barrier(2)

    def _create_auto(idx: int) -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                "/api/events",
                json={
                    "title": f"Concurrent Auto Event {idx}",
                    "description": "Auto-generated event_code concurrency test.",
                    "category": "LIVE_MUSIC",
                    "status": "ON_SALE",
                    "venue_name": "NCPA",
                    "city": "Mumbai",
                    "event_date": (datetime.now(UTC) + timedelta(days=20)).isoformat(),
                    "tiers": [
                        {
                            "name": "GA",
                            "price_paise": 50000,
                            "is_assigned_seating": False,
                            "total_capacity": 50,
                        }
                    ],
                },
                headers=headers,
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_create_auto, 1)
            f2 = pool.submit(_create_auto, 2)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        assert [status for status, _ in results] == [201, 201], results
        codes = [body["event_code"] for _, body in results]
        created_ids = [body["id"] for _, body in results]
        assert codes[0] != codes[1]
        assert all(code.startswith("AL-") for code in codes)
    finally:
        app.dependency_overrides.clear()
        with committed_session_factory() as cleanup_db:
            if created_ids:
                cleanup_db.execute(
                    delete(Event).where(Event.id.in_([uuid.UUID(eid) for eid in created_ids]))
                )
            cleanup_db.execute(delete(User).where(User.id == admin_id))
            cleanup_db.commit()


def test_concurrent_create_event_same_explicit_code_allows_only_one(
    committed_session_factory: sessionmaker[Session],
) -> None:
    admin_id, headers = _create_committed_admin(committed_session_factory)
    shared_code = f"AL-RACE-{uuid.uuid4().hex[:6].upper()}"
    created_ids: list[str] = []

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    barrier = threading.Barrier(2)

    def _create_explicit(idx: int) -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                "/api/events",
                json={
                    "event_code": shared_code,
                    "title": f"Concurrent Explicit Event {idx}",
                    "description": "Explicit duplicate event_code race test.",
                    "category": "SPORTS",
                    "status": "ON_SALE",
                    "venue_name": "West Side Stadium",
                    "city": "Mumbai",
                    "event_date": (datetime.now(UTC) + timedelta(days=25)).isoformat(),
                    "tiers": [
                        {
                            "name": "Standard",
                            "price_paise": 75000,
                            "is_assigned_seating": False,
                            "total_capacity": 40,
                        }
                    ],
                },
                headers=headers,
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_create_explicit, 1)
            f2 = pool.submit(_create_explicit, 2)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        statuses = sorted(status for status, _ in results)
        assert statuses == [201, 409], results

        created_body = next(body for status, body in results if status == 201)
        conflict_body = next(body for status, body in results if status == 409)
        created_ids = [created_body["id"]]
        assert created_body["event_code"] == shared_code
        assert conflict_body["code"] == "EVENT_CODE_EXISTS"
    finally:
        app.dependency_overrides.clear()
        with committed_session_factory() as cleanup_db:
            if created_ids:
                cleanup_db.execute(
                    delete(Event).where(Event.id.in_([uuid.UUID(eid) for eid in created_ids]))
                )
            cleanup_db.execute(delete(User).where(User.id == admin_id))
            cleanup_db.commit()
