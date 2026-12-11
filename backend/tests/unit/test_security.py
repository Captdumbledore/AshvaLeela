from datetime import timedelta

import pytest
from app.core.exceptions import UnauthorizedError
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)

pytestmark = pytest.mark.unit


def test_password_hashing_and_verification() -> None:
    raw = "StrongPass#2026"
    hashed_1 = hash_password(raw)
    hashed_2 = hash_password(raw)

    assert hashed_1 != raw
    assert hashed_1 != hashed_2
    assert hashed_1.startswith("$argon2")
    assert verify_password(raw, hashed_1) is True
    assert verify_password("WrongPass#2026", hashed_1) is False


def test_jwt_create_and_decode_valid_token() -> None:
    token = create_access_token(subject="user-uuid-123", role="CUSTOMER")
    payload = decode_access_token(token)

    assert payload["sub"] == "user-uuid-123"
    assert payload["role"] == "CUSTOMER"
    assert "exp" in payload
    assert "iat" in payload


def test_jwt_rejects_expired_token() -> None:
    expired_token = create_access_token(
        subject="user-uuid-123",
        role="CUSTOMER",
        expires_delta=timedelta(seconds=-10),
    )
    with pytest.raises(UnauthorizedError):
        decode_access_token(expired_token)


def test_jwt_rejects_tampered_or_malformed_token() -> None:
    token = create_access_token(subject="user-uuid-123", role="CUSTOMER")
    tampered = token[:-4] + "abcd"

    with pytest.raises(UnauthorizedError):
        decode_access_token(tampered)

    with pytest.raises(UnauthorizedError):
        decode_access_token("not-a-jwt")
