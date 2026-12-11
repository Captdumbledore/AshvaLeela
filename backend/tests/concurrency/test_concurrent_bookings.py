import threading
import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from app.core.database import get_db
from app.core.security import create_access_token, hash_password
from app.main import app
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
from app.repositories import booking_repo, event_repo, seat_repo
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


def _make_committed_users(
    factory: sessionmaker[Session],
    count: int,
) -> list[tuple[User, dict[str, str]]]:
    users_out: list[tuple[User, dict[str, str]]] = []
    with factory() as db:
        for idx in range(count):
            user = User(
                full_name=f"Concurrent Buyer {idx}",
                email=f"conc-buyer-{idx}-{uuid.uuid4().hex[:8]}@ashvaleela.in",
                password_hash=hash_password("BuyerPass#2026"),
                role=UserRole.CUSTOMER,
            )
            db.add(user)
            db.flush()
            token = create_access_token(subject=str(user.id), role=UserRole.CUSTOMER.value)
            users_out.append((user, {"Authorization": f"Bearer {token}"}))
        db.commit()
    return users_out


def _make_committed_event(
    factory: sessionmaker[Session],
    *,
    ga_capacity: int = 1,
    assigned_count: int = 4,
) -> dict:
    with factory() as db:
        event = Event(
            event_code=f"AL-CBK-{uuid.uuid4().hex[:6].upper()}",
            title="Concurrency Booking Gala",
            description="PostgreSQL locking concurrency test event.",
            category=EventCategory.LIVE_MUSIC,
            status=EventStatus.ON_SALE,
            venue_name="NCPA Grand Theatre",
            city="Mumbai",
            event_date=datetime.now(UTC) + timedelta(days=10),
        )
        db.add(event)
        db.flush()

        tiers_to_add: list[TicketTier] = []
        assigned_tier: TicketTier | None = None
        ga_tier: TicketTier | None = None

        if assigned_count > 0:
            assigned_tier = TicketTier(
                event_id=event.id,
                name="Orchestra",
                price_paise=125000,
                is_assigned_seating=True,
                total_capacity=assigned_count,
                available_seats=assigned_count,
            )
            tiers_to_add.append(assigned_tier)
        if ga_capacity > 0:
            ga_tier = TicketTier(
                event_id=event.id,
                name="GA",
                price_paise=50000,
                is_assigned_seating=False,
                total_capacity=ga_capacity,
                available_seats=ga_capacity,
            )
            tiers_to_add.append(ga_tier)

        db.add_all(tiers_to_add)
        db.flush()

        seats: list[Seat] = []
        if assigned_tier is not None:
            seats = [
                Seat(
                    event_id=event.id,
                    tier_id=assigned_tier.id,
                    row_label="A",
                    seat_number=i,
                    seat_code=f"A{i}",
                    status=SeatStatus.AVAILABLE,
                )
                for i in range(1, assigned_count + 1)
            ]
            db.add_all(seats)

        db.commit()
        return {
            "event_id": event.id,
            "assigned_tier_id": assigned_tier.id if assigned_tier else None,
            "ga_tier_id": ga_tier.id if ga_tier else None,
            "seat_ids": [s.id for s in seats],
        }


def _cleanup_committed(
    factory: sessionmaker[Session],
    *,
    event_ids: list[uuid.UUID],
    user_ids: list[uuid.UUID],
) -> None:
    with factory() as db:
        if event_ids:
            db.execute(delete(Booking).where(Booking.event_id.in_(event_ids)))
            db.execute(delete(Event).where(Event.id.in_(event_ids)))
        if user_ids:
            db.execute(delete(User).where(User.id.in_(user_ids)))
        db.commit()


def test_concurrent_last_ga_seat_allows_only_one(
    committed_session_factory: sessionmaker[Session],
) -> None:
    (u1, h1), (u2, h2) = _make_committed_users(committed_session_factory, 2)
    data = _make_committed_event(committed_session_factory, ga_capacity=1, assigned_count=0)
    event_id, ga_tier_id = data["event_id"], data["ga_tier_id"]

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    barrier = threading.Barrier(2)

    def _book(headers: dict[str, str]) -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                f"/api/events/{event_id}/book",
                json={"tier_items": [{"tier_id": str(ga_tier_id), "quantity": 1}]},
                headers=headers,
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_book, h1)
            f2 = pool.submit(_book, h2)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        assert sorted(s for s, _ in results) == [201, 409], results

        with committed_session_factory() as verify_db:
            tier = verify_db.execute(
                select(TicketTier).where(TicketTier.id == ga_tier_id)
            ).scalar_one()
            ev = verify_db.execute(select(Event).where(Event.id == event_id)).scalar_one()
            bookings = (
                verify_db.execute(select(Booking).where(Booking.event_id == event_id))
                .scalars()
                .all()
            )
            assert tier.available_seats == 0
            assert ev.status == EventStatus.SOLD_OUT
            assert len(bookings) == 1
    finally:
        app.dependency_overrides.clear()
        _cleanup_committed(
            committed_session_factory,
            event_ids=[event_id],
            user_ids=[u1.id, u2.id],
        )


def test_concurrent_same_assigned_seat_allows_only_one(
    committed_session_factory: sessionmaker[Session],
) -> None:
    (u1, h1), (u2, h2) = _make_committed_users(committed_session_factory, 2)
    data = _make_committed_event(committed_session_factory, ga_capacity=0, assigned_count=2)
    event_id, tier_id = data["event_id"], data["assigned_tier_id"]
    target_seat_id = data["seat_ids"][0]

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    barrier = threading.Barrier(2)

    def _book(headers: dict[str, str]) -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                f"/api/events/{event_id}/book",
                json={"seat_ids": [str(target_seat_id)]},
                headers=headers,
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_book, h1)
            f2 = pool.submit(_book, h2)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        assert sorted(s for s, _ in results) == [201, 409], results
        with committed_session_factory() as verify_db:
            seat = verify_db.execute(select(Seat).where(Seat.id == target_seat_id)).scalar_one()
            tier = verify_db.execute(
                select(TicketTier).where(TicketTier.id == tier_id)
            ).scalar_one()
            active_items = (
                verify_db.execute(
                    select(BookingItem).where(
                        BookingItem.seat_id == target_seat_id,
                        BookingItem.is_active.is_(True),
                    )
                )
                .scalars()
                .all()
            )
            assert seat.status == SeatStatus.BOOKED
            assert tier.available_seats == 1
            assert len(active_items) == 1
    finally:
        app.dependency_overrides.clear()
        _cleanup_committed(
            committed_session_factory,
            event_ids=[event_id],
            user_ids=[u1.id, u2.id],
        )


def test_concurrent_different_assigned_seats_both_succeed(
    committed_session_factory: sessionmaker[Session],
) -> None:
    (u1, h1), (u2, h2) = _make_committed_users(committed_session_factory, 2)
    data = _make_committed_event(committed_session_factory, ga_capacity=0, assigned_count=2)
    event_id, tier_id = data["event_id"], data["assigned_tier_id"]
    s1_id, s2_id = data["seat_ids"]

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    barrier = threading.Barrier(2)

    def _book(seat_id: uuid.UUID, headers: dict[str, str]) -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                f"/api/events/{event_id}/book",
                json={"seat_ids": [str(seat_id)]},
                headers=headers,
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_book, s1_id, h1)
            f2 = pool.submit(_book, s2_id, h2)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        assert [s for s, _ in results] == [201, 201], results
        with committed_session_factory() as verify_db:
            tier = verify_db.execute(
                select(TicketTier).where(TicketTier.id == tier_id)
            ).scalar_one()
            ev = verify_db.execute(select(Event).where(Event.id == event_id)).scalar_one()
            assert tier.available_seats == 0
            assert ev.status == EventStatus.SOLD_OUT
    finally:
        app.dependency_overrides.clear()
        _cleanup_committed(
            committed_session_factory,
            event_ids=[event_id],
            user_ids=[u1.id, u2.id],
        )


def test_concurrent_same_idempotency_key_creates_single_booking(
    committed_session_factory: sessionmaker[Session],
) -> None:
    [(u1, h1)] = _make_committed_users(committed_session_factory, 1)
    data = _make_committed_event(committed_session_factory, ga_capacity=2, assigned_count=0)
    event_id, ga_tier_id = data["event_id"], data["ga_tier_id"]

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    barrier = threading.Barrier(2)
    idem_headers = {**h1, "Idempotency-Key": "same-key-concurrent"}

    def _book() -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                f"/api/events/{event_id}/book",
                json={"tier_items": [{"tier_id": str(ga_tier_id), "quantity": 1}]},
                headers=idem_headers,
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_book)
            f2 = pool.submit(_book)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        statuses = sorted(s for s, _ in results)
        assert statuses in ([200, 201], [201, 201]), results
        assert results[0][1]["id"] == results[1][1]["id"]

        with committed_session_factory() as verify_db:
            tier = verify_db.execute(
                select(TicketTier).where(TicketTier.id == ga_tier_id)
            ).scalar_one()
            bookings = (
                verify_db.execute(select(Booking).where(Booking.event_id == event_id))
                .scalars()
                .all()
            )
            assert tier.available_seats == 1
            assert len(bookings) == 1
    finally:
        app.dependency_overrides.clear()
        _cleanup_committed(
            committed_session_factory,
            event_ids=[event_id],
            user_ids=[u1.id],
        )


def test_concurrent_same_idempotency_key_different_payload_conflicts(
    committed_session_factory: sessionmaker[Session],
) -> None:
    [(u1, h1)] = _make_committed_users(committed_session_factory, 1)
    data = _make_committed_event(committed_session_factory, ga_capacity=5, assigned_count=2)
    event_id, ga_tier_id = data["event_id"], data["ga_tier_id"]
    seat_id = data["seat_ids"][0]

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    barrier = threading.Barrier(2)
    idem_headers = {**h1, "Idempotency-Key": "reused-key-diff-payload"}

    def _book(payload: dict) -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                f"/api/events/{event_id}/book",
                json=payload,
                headers=idem_headers,
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_book, {"tier_items": [{"tier_id": str(ga_tier_id), "quantity": 1}]})
            f2 = pool.submit(_book, {"seat_ids": [str(seat_id)]})
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        statuses = sorted(s for s, _ in results)
        assert statuses == [201, 409], results
        conflict_body = next(body for s, body in results if s == 409)
        assert conflict_body["code"] == "IDEMPOTENCY_KEY_CONFLICT"

        with committed_session_factory() as verify_db:
            bookings = (
                verify_db.execute(select(Booking).where(Booking.event_id == event_id))
                .scalars()
                .all()
            )
            assert len(bookings) == 1
    finally:
        app.dependency_overrides.clear()
        _cleanup_committed(
            committed_session_factory,
            event_ids=[event_id],
            user_ids=[u1.id],
        )


def test_concurrent_multi_seat_reversed_order_no_deadlock(
    committed_session_factory: sessionmaker[Session],
) -> None:
    (u1, h1), (u2, h2) = _make_committed_users(committed_session_factory, 2)
    data = _make_committed_event(committed_session_factory, ga_capacity=0, assigned_count=3)
    event_id, tier_id = data["event_id"], data["assigned_tier_id"]
    s1_id, s2_id, _ = data["seat_ids"]

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    barrier = threading.Barrier(2)

    def _book(seat_ids: list[uuid.UUID], headers: dict[str, str]) -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                f"/api/events/{event_id}/book",
                json={"seat_ids": [str(sid) for sid in seat_ids]},
                headers=headers,
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_book, [s1_id, s2_id], h1)
            f2 = pool.submit(_book, [s2_id, s1_id], h2)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        assert sorted(s for s, _ in results) == [201, 409], results
        with committed_session_factory() as verify_db:
            tier = verify_db.execute(
                select(TicketTier).where(TicketTier.id == tier_id)
            ).scalar_one()
            assert tier.available_seats == 1
    finally:
        app.dependency_overrides.clear()
        _cleanup_committed(
            committed_session_factory,
            event_ids=[event_id],
            user_ids=[u1.id, u2.id],
        )


def test_concurrent_booking_and_cancellation_consistent_state(
    committed_session_factory: sessionmaker[Session],
) -> None:
    (u1, h1), (u2, h2) = _make_committed_users(committed_session_factory, 2)
    data = _make_committed_event(committed_session_factory, ga_capacity=3, assigned_count=0)
    event_id, ga_tier_id = data["event_id"], data["ga_tier_id"]

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    try:
        # User 1 books 2 GA seats first (1 left)
        with TestClient(app) as client:
            b1 = client.post(
                f"/api/events/{event_id}/book",
                json={"tier_items": [{"tier_id": str(ga_tier_id), "quantity": 2}]},
                headers=h1,
            )
            assert b1.status_code == 201
            b1_id = b1.json()["id"]

        barrier = threading.Barrier(2)

        def _cancel() -> tuple[int, dict]:
            with TestClient(app) as client:
                barrier.wait(timeout=10)
                r = client.post(f"/api/bookings/{b1_id}/cancel", headers=h1)
                return r.status_code, r.json()

        def _book_one() -> tuple[int, dict]:
            with TestClient(app) as client:
                barrier.wait(timeout=10)
                r = client.post(
                    f"/api/events/{event_id}/book",
                    json={"tier_items": [{"tier_id": str(ga_tier_id), "quantity": 1}]},
                    headers=h2,
                )
                return r.status_code, r.json()

        with ThreadPoolExecutor(max_workers=2) as pool:
            f_cancel = pool.submit(_cancel)
            f_book = pool.submit(_book_one)
            c_res = f_cancel.result(timeout=15)
            b_res = f_book.result(timeout=15)

        assert c_res[0] == 200
        assert b_res[0] == 201

        with committed_session_factory() as verify_db:
            tier = verify_db.execute(
                select(TicketTier).where(TicketTier.id == ga_tier_id)
            ).scalar_one()
            ev = verify_db.execute(select(Event).where(Event.id == event_id)).scalar_one()
            assert tier.available_seats == 2
            assert ev.status == EventStatus.ON_SALE
    finally:
        app.dependency_overrides.clear()
        _cleanup_committed(
            committed_session_factory,
            event_ids=[event_id],
            user_ids=[u1.id, u2.id],
        )


def test_concurrent_duplicate_cancellation_restores_inventory_once(
    committed_session_factory: sessionmaker[Session],
) -> None:
    [(u1, h1)] = _make_committed_users(committed_session_factory, 1)
    data = _make_committed_event(committed_session_factory, ga_capacity=2, assigned_count=2)
    event_id = data["event_id"]
    assigned_tier_id, ga_tier_id = data["assigned_tier_id"], data["ga_tier_id"]
    seat_id = data["seat_ids"][0]

    app.dependency_overrides[get_db] = _session_override(committed_session_factory)
    try:
        with TestClient(app) as client:
            booked = client.post(
                f"/api/events/{event_id}/book",
                json={
                    "seat_ids": [str(seat_id)],
                    "tier_items": [{"tier_id": str(ga_tier_id), "quantity": 2}],
                },
                headers=h1,
            )
            assert booked.status_code == 201
            booking_id = booked.json()["id"]

        barrier = threading.Barrier(2)

        def _cancel() -> tuple[int, dict]:
            with TestClient(app) as client:
                barrier.wait(timeout=10)
                r = client.post(f"/api/bookings/{booking_id}/cancel", headers=h1)
                return r.status_code, r.json()

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_cancel)
            f2 = pool.submit(_cancel)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        assert sorted(s for s, _ in results) == [200, 409], results
        conflict_body = next(body for s, body in results if s == 409)
        assert conflict_body["code"] == "ALREADY_CANCELLED"

        with committed_session_factory() as verify_db:
            a_tier = verify_db.execute(
                select(TicketTier).where(TicketTier.id == assigned_tier_id)
            ).scalar_one()
            g_tier = verify_db.execute(
                select(TicketTier).where(TicketTier.id == ga_tier_id)
            ).scalar_one()
            seat = verify_db.execute(select(Seat).where(Seat.id == seat_id)).scalar_one()
            booking = verify_db.execute(
                select(Booking).where(Booking.id == uuid.UUID(booking_id))
            ).scalar_one()

            assert a_tier.available_seats == 2
            assert g_tier.available_seats == 2
            assert seat.status == SeatStatus.AVAILABLE
            assert booking.status == BookingStatus.CANCELLED
            assert booking.refund_amount_paise == 225000
    finally:
        app.dependency_overrides.clear()
        _cleanup_committed(
            committed_session_factory,
            event_ids=[event_id],
            user_ids=[u1.id],
        )


def test_for_update_locks_refresh_previously_loaded_orm_state(
    committed_session_factory: sessionmaker[Session],
) -> None:
    [(u1, _)] = _make_committed_users(committed_session_factory, 1)
    data = _make_committed_event(committed_session_factory, ga_capacity=10, assigned_count=2)
    event_id = data["event_id"]
    ga_tier_id = data["ga_tier_id"]
    seat_id = data["seat_ids"][0]

    with committed_session_factory() as setup_db:
        booking = Booking(
            booking_ref=f"AL-POP-{uuid.uuid4().hex[:6].upper()}",
            user_id=u1.id,
            event_id=event_id,
            status=BookingStatus.CONFIRMED,
            total_amount_paise=50000,
            currency="INR",
            qr_token=f"QR-POP-{uuid.uuid4().hex[:8]}",
        )
        setup_db.add(booking)
        setup_db.commit()
        booking_id = booking.id

    try:
        with committed_session_factory() as s1:
            # Pre-load Event, TicketTier, Seat, and Booking into s1's identity map
            pre_event = event_repo.get_event_by_id(s1, event_id, lock=False)
            pre_tiers = event_repo.list_tiers_for_event(s1, event_id, lock=False)
            pre_seats = seat_repo.list_seats_for_event(s1, event_id)
            pre_booking = booking_repo.get_booking_by_id(
                s1, booking_id, lock=False, load_relations=True
            )
            assert pre_event is not None and pre_event.status == EventStatus.ON_SALE
            pre_ga = next(t for t in pre_tiers if t.id == ga_tier_id)
            pre_seat = next(s for s in pre_seats if s.id == seat_id)
            assert pre_ga.available_seats == 10
            assert pre_seat.status == SeatStatus.AVAILABLE
            assert pre_booking is not None and pre_booking.status == BookingStatus.CONFIRMED

            # Independent session commits updates to PostgreSQL while s1 holds stale identity map
            with committed_session_factory() as s2:
                ev2 = event_repo.get_event_by_id(s2, event_id, lock=True)
                t2 = next(
                    t
                    for t in event_repo.list_tiers_for_event(s2, event_id, lock=True)
                    if t.id == ga_tier_id
                )
                seat2 = seat_repo.list_seats_for_event(s2, event_id, lock_ids=[seat_id])[0]
                bk2 = booking_repo.get_booking_by_id(s2, booking_id, lock=True)
                assert ev2 is not None and bk2 is not None
                ev2.status = EventStatus.SELLING_FAST
                t2.available_seats = 3
                seat2.status = SeatStatus.BOOKED
                bk2.status = BookingStatus.CANCELLED
                s2.commit()

            # Locking queries in s1 must refresh identity-map attributes via populate_existing=True
            locked_event = event_repo.get_event_by_id(s1, event_id, lock=True)
            locked_tiers = event_repo.list_tiers_for_event(s1, event_id, lock=True)
            locked_seats = seat_repo.list_seats_for_event(s1, event_id, lock_ids=[seat_id])
            locked_booking = booking_repo.get_booking_by_id(
                s1, booking_id, lock=True, load_relations=True
            )

            assert locked_event is not None and locked_event.status == EventStatus.SELLING_FAST
            refreshed_ga = next(t for t in locked_tiers if t.id == ga_tier_id)
            assert refreshed_ga.available_seats == 3
            assert locked_seats[0].status == SeatStatus.BOOKED
            assert locked_booking is not None and locked_booking.status == BookingStatus.CANCELLED
            s1.rollback()
    finally:
        _cleanup_committed(
            committed_session_factory,
            event_ids=[event_id],
            user_ids=[u1.id],
        )
