import threading
import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor

import pytest
from app.core.database import get_db
from app.main import app
from app.models import User
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, sessionmaker

pytestmark = pytest.mark.concurrency


def test_concurrent_registration_with_case_variations_allows_only_one(
    committed_session_factory: sessionmaker[Session],
) -> None:
    suffix = uuid.uuid4().hex[:8]
    email_variant_1 = f"Race.User.{suffix}@AshvaLeela.IN"
    email_variant_2 = f"race.user.{suffix}@ashvaleela.in"
    normalized = email_variant_2

    def _override_db() -> Generator[Session, None, None]:
        db = committed_session_factory()
        try:
            yield db
        except Exception:
            db.rollback()
            raise
        finally:
            if db.in_transaction():
                db.rollback()
            db.close()

    app.dependency_overrides[get_db] = _override_db
    barrier = threading.Barrier(2)

    def _submit(email_input: str) -> tuple[int, dict]:
        with TestClient(app) as client:
            barrier.wait(timeout=10)
            resp = client.post(
                "/api/auth/register",
                json={
                    "full_name": "Concurrent User",
                    "email": email_input,
                    "password": "StrongPassword#2026",
                },
            )
            return resp.status_code, resp.json()

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_submit, email_variant_1)
            f2 = pool.submit(_submit, email_variant_2)
            results = [f1.result(timeout=15), f2.result(timeout=15)]

        statuses = sorted(status for status, _ in results)
        assert statuses == [201, 409], f"Unexpected concurrent statuses: {results}"

        created_body = next(body for status, body in results if status == 201)
        conflict_body = next(body for status, body in results if status == 409)

        assert created_body["user"]["email"] == normalized
        assert conflict_body["code"] == "EMAIL_EXISTS"

        with committed_session_factory() as verify_db:
            rows = (
                verify_db.execute(select(User).where(func.lower(User.email) == normalized))
                .scalars()
                .all()
            )
            assert len(rows) == 1
            assert rows[0].email == normalized
    finally:
        app.dependency_overrides.clear()
        with committed_session_factory() as cleanup_db:
            cleanup_db.execute(delete(User).where(func.lower(User.email) == normalized))
            cleanup_db.commit()
