import uuid
from collections.abc import Generator
from datetime import timedelta

import pytest
from app.api.deps import CurrentAdmin, DbSession
from app.api.router import api_router
from app.core.database import get_db
from app.core.exceptions import register_exception_handlers
from app.core.security import create_access_token, hash_password
from app.models import User, UserRole
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration


def _register_user(
    client: TestClient,
    *,
    full_name: str = "Ananya Sharma",
    email: str = "ananya@ashvaleela.in",
    password: str = "StrongPass123",
    phone: str | None = "+919820144120",
):
    payload: dict[str, str] = {
        "full_name": full_name,
        "email": email,
        "password": password,
    }
    if phone is not None:
        payload["phone"] = phone
    return client.post("/api/auth/register", json=payload)


def test_register_creates_customer_with_hashed_password_and_returns_jwt(
    client: TestClient,
    db_session: Session,
) -> None:
    resp = _register_user(client, email="  Ananya.Sharma@AshvaLeela.in ")
    assert resp.status_code == 201
    data = resp.json()

    assert data["token_type"] == "bearer"
    assert isinstance(data["access_token"], str) and len(data["access_token"]) > 20
    assert data["user"]["email"] == "ananya.sharma@ashvaleela.in"
    assert data["user"]["role"] == "CUSTOMER"
    assert "password_hash" not in data["user"]
    assert "password" not in data["user"]

    db_user = db_session.execute(
        select(User).where(User.email == "ananya.sharma@ashvaleela.in")
    ).scalar_one()
    assert db_user.role == UserRole.CUSTOMER
    assert db_user.password_hash != "StrongPass123"
    assert db_user.password_hash.startswith("$argon2")


def test_register_rejects_duplicate_email_case_insensitive(client: TestClient) -> None:
    first = _register_user(client, email="dup@ashvaleela.in")
    assert first.status_code == 201

    second = _register_user(client, email="DUP@AshvaLeela.in")
    assert second.status_code == 409
    assert second.json()["code"] == "EMAIL_EXISTS"


def test_register_rejects_user_supplied_role_privilege_escalation(
    client: TestClient,
    db_session: Session,
) -> None:
    resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Attacker",
            "email": "attacker@ashvaleela.in",
            "password": "StrongPass123",
            "role": "ADMIN",
        },
    )
    assert resp.status_code == 422

    created = db_session.execute(
        select(User).where(User.email == "attacker@ashvaleela.in")
    ).scalar_one_or_none()
    assert created is None


def test_register_rejects_short_password_and_invalid_email(client: TestClient) -> None:
    short_pw = _register_user(client, email="ok@ashvaleela.in", password="short")
    assert short_pw.status_code == 422

    bad_email = _register_user(client, email="not-an-email", password="StrongPass123")
    assert bad_email.status_code == 422


def test_login_succeeds_and_never_exposes_password_hash(client: TestClient) -> None:
    _register_user(client, email="rohan@ashvaleela.in", password="MySecretPassword1")

    resp = client.post(
        "/api/auth/login",
        json={"email": "ROHAN@ashvaleela.in", "password": "MySecretPassword1"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == "rohan@ashvaleela.in"
    assert body["user"]["role"] == "CUSTOMER"
    assert "password_hash" not in body["user"]


def test_login_rejects_wrong_password_or_unknown_email(client: TestClient) -> None:
    _register_user(client, email="user@ashvaleela.in", password="CorrectPassword1")

    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": "user@ashvaleela.in", "password": "WrongPassword1"},
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.json()["code"] == "INVALID_CREDENTIALS"

    unknown_user = client.post(
        "/api/auth/login",
        json={"email": "nobody@ashvaleela.in", "password": "CorrectPassword1"},
    )
    assert unknown_user.status_code == 401
    assert unknown_user.json()["code"] == "INVALID_CREDENTIALS"


def test_me_requires_valid_non_expired_token(
    client: TestClient,
    db_session: Session,
) -> None:
    # Unauthenticated
    no_auth = client.get("/api/auth/me")
    assert no_auth.status_code == 401

    # Invalid token
    bad_auth = client.get("/api/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"})
    assert bad_auth.status_code == 401

    reg = _register_user(client, email="me@ashvaleela.in").json()
    token = reg["access_token"]
    user_id = reg["user"]["id"]

    # Valid token
    ok_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert ok_resp.status_code == 200
    me_data = ok_resp.json()
    assert me_data["id"] == user_id
    assert me_data["email"] == "me@ashvaleela.in"
    assert me_data["role"] == "CUSTOMER"
    assert "password_hash" not in me_data

    # Expired token
    expired = create_access_token(
        subject=user_id,
        role="CUSTOMER",
        expires_delta=timedelta(minutes=-5),
    )
    exp_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert exp_resp.status_code == 401

    # Non-existent user ID in valid JWT
    ghost_token = create_access_token(subject=str(uuid.uuid4()), role="CUSTOMER")
    ghost_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {ghost_token}"})
    assert ghost_resp.status_code == 401


def test_require_admin_enforces_db_role_and_session_lifecycle(db_session: Session) -> None:
    customer = User(
        full_name="Regular Customer",
        email="cust@ashvaleela.in",
        password_hash=hash_password("CustomerPass123"),
        role=UserRole.CUSTOMER,
    )
    admin = User(
        full_name="Site Admin",
        email="admin@ashvaleela.in",
        password_hash=hash_password("AdminPass123"),
        role=UserRole.ADMIN,
    )
    db_session.add_all([customer, admin])
    db_session.flush()

    probe_app = FastAPI()
    register_exception_handlers(probe_app)
    probe_app.include_router(api_router, prefix="/api")

    @probe_app.get("/api/_probe/admin-write")
    def _admin_probe(
        current_admin: CurrentAdmin,
        db: DbSession,
    ) -> dict[str, str]:
        # Verify committing after get_current_user does NOT fail with nested tx error
        db.commit()
        return {"admin_email": current_admin.email}

    def _override_db() -> Generator[Session, None, None]:
        yield db_session

    probe_app.dependency_overrides[get_db] = _override_db

    with TestClient(probe_app) as test_client:
        # 1. Unauthenticated -> 401
        assert test_client.get("/api/_probe/admin-write").status_code == 401

        # 2. Customer -> 403
        cust_token = create_access_token(subject=str(customer.id), role="CUSTOMER")
        cust_resp = test_client.get(
            "/api/_probe/admin-write",
            headers={"Authorization": f"Bearer {cust_token}"},
        )
        assert cust_resp.status_code == 403
        assert cust_resp.json()["code"] == "FORBIDDEN"

        # 3. Spoofed ADMIN claim in JWT for a CUSTOMER user -> still 403!
        spoofed_token = create_access_token(subject=str(customer.id), role="ADMIN")
        spoof_resp = test_client.get(
            "/api/_probe/admin-write",
            headers={"Authorization": f"Bearer {spoofed_token}"},
        )
        assert spoof_resp.status_code == 403

        # 4. Real ADMIN user -> 200 and db.commit() succeeds cleanly
        admin_token = create_access_token(subject=str(admin.id), role="ADMIN")
        admin_resp = test_client.get(
            "/api/_probe/admin-write",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert admin_resp.status_code == 200
        assert admin_resp.json() == {"admin_email": "admin@ashvaleela.in"}


def test_patch_me_updates_full_name_for_customer_and_admin_preserving_email_and_role(
    client: TestClient,
    db_session: Session,
) -> None:
    reg = _register_user(
        client,
        full_name="Ananya Sharma",
        email="ananya.edit@ashvaleela.in",
        phone="+919820144120",
    ).json()
    cust_token = reg["access_token"]
    cust_id = uuid.UUID(reg["user"]["id"])

    # Update name only (omitting phone preserves existing phone)
    resp = client.patch(
        "/api/auth/me",
        json={"full_name": "  Ananya   Kulkarni  "},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["full_name"] == "Ananya   Kulkarni"
    assert body["phone"] == "+919820144120"
    assert body["email"] == "ananya.edit@ashvaleela.in"
    assert body["role"] == "CUSTOMER"
    assert "password_hash" not in body

    # Update mobile number and strip whitespace
    phone_resp = client.patch(
        "/api/auth/me",
        json={"full_name": "Ananya Kulkarni", "phone": "  +91 98201 99887  "},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert phone_resp.status_code == 200
    assert phone_resp.json()["phone"] == "+91 98201 99887"

    # Clearing phone via blank string normalizes to None
    clear_resp = client.patch(
        "/api/auth/me",
        json={"full_name": "Ananya Kulkarni", "phone": "   "},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert clear_resp.status_code == 200
    assert clear_resp.json()["phone"] is None

    # Restore phone cleanly
    set_again = client.patch(
        "/api/auth/me",
        json={"full_name": "Ananya Kulkarni", "phone": "+91 98201 44120"},
        headers={"Authorization": f"Bearer {cust_token}"},
    )
    assert set_again.status_code == 200

    me_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {cust_token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["full_name"] == "Ananya Kulkarni"
    assert me_resp.json()["phone"] == "+91 98201 44120"

    db_session.expire_all()
    db_customer = db_session.get(User, cust_id)
    assert db_customer is not None
    assert db_customer.full_name == "Ananya Kulkarni"
    assert db_customer.phone == "+91 98201 44120"
    assert db_customer.email == "ananya.edit@ashvaleela.in"
    assert db_customer.role == UserRole.CUSTOMER

    admin = User(
        full_name="Organizer Lead",
        email="organizer.edit@ashvaleela.in",
        password_hash=hash_password("AdminPass123"),
        role=UserRole.ADMIN,
    )
    db_session.add(admin)
    db_session.commit()

    admin_token = create_access_token(subject=str(admin.id), role="ADMIN")
    admin_resp = client.patch(
        "/api/auth/me",
        json={"full_name": "Chief Curator"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert admin_resp.status_code == 200
    assert admin_resp.json()["full_name"] == "Chief Curator"
    assert admin_resp.json()["role"] == "ADMIN"

    db_session.expire_all()
    db_admin = db_session.get(User, admin.id)
    assert db_admin is not None
    assert db_admin.full_name == "Chief Curator"
    assert db_admin.role == UserRole.ADMIN


def test_patch_me_rejects_invalid_name_forbidden_fields_and_unauthenticated_requests(
    client: TestClient,
    db_session: Session,
) -> None:
    assert client.patch("/api/auth/me", json={"full_name": "No Auth"}).status_code == 401

    reg = _register_user(client, full_name="Original User", email="immutable@ashvaleela.in").json()
    token = reg["access_token"]
    user_id = uuid.UUID(reg["user"]["id"])

    expired = create_access_token(
        subject=str(user_id),
        role="CUSTOMER",
        expires_delta=timedelta(minutes=-5),
    )
    assert (
        client.patch(
            "/api/auth/me",
            json={"full_name": "Expired User"},
            headers={"Authorization": f"Bearer {expired}"},
        ).status_code
        == 401
    )

    for bad_name in ["", "   ", "A", " X "]:
        bad_resp = client.patch(
            "/api/auth/me",
            json={"full_name": bad_name},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert bad_resp.status_code == 422

    too_long_resp = client.patch(
        "/api/auth/me",
        json={"full_name": "A" * 121},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert too_long_resp.status_code == 422

    too_long_phone_resp = client.patch(
        "/api/auth/me",
        json={"full_name": "Original User", "phone": "9" * 33},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert too_long_phone_resp.status_code == 422

    for forbidden_payload in [
        {"full_name": "Escalated User", "role": "ADMIN"},
        {"full_name": "Changed Email", "email": "hacked@ashvaleela.in"},
        {"full_name": "Changed Id", "id": str(uuid.uuid4())},
        {"full_name": "Changed Hash", "password_hash": "fakehash"},
        {"full_name": "Changed Created", "created_at": "2020-01-01T00:00:00Z"},
    ]:
        forbidden_resp = client.patch(
            "/api/auth/me",
            json=forbidden_payload,
            headers={"Authorization": f"Bearer {token}"},
        )
        assert forbidden_resp.status_code == 422

    db_session.expire_all()
    db_user = db_session.get(User, user_id)
    assert db_user is not None
    assert db_user.full_name == "Original User"
    assert db_user.email == "immutable@ashvaleela.in"
    assert db_user.role == UserRole.CUSTOMER
