from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from app.core.config import get_settings
from app.core.security import create_access_token, hash_password
from app.models import User, UserRole
from app.services import upload_service
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration

PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + b"\x00" * 16
JPEG_BYTES = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
WEBP_BYTES = b"RIFF\x24\x00\x00\x00WEBP" + b"\x00" * 16


def _create_user(db: Session, *, email: str, role: UserRole) -> dict[str, str]:
    user = User(
        full_name="Upload Tester",
        email=email,
        password_hash=hash_password("StrongPass123"),
        role=role,
    )
    db.add(user)
    db.flush()
    token = create_access_token(subject=str(user.id), role=role.value)
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def isolated_upload_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    upload_root = tmp_path / "uploads"
    events_dir = upload_root / "events"
    events_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("UPLOAD_DIR", str(upload_root))
    get_settings.cache_clear()
    try:
        yield upload_root
    finally:
        get_settings.cache_clear()


def test_admin_upload_supported_image_formats_and_static_serving(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
) -> None:
    admin_headers = _create_user(
        db_session, email="upload.admin@ashvaleela.in", role=UserRole.ADMIN
    )

    cases = [
        ("poster.png", PNG_BYTES, "image/png", ".png"),
        ("banner.jpg", JPEG_BYTES, "image/jpeg", ".jpg"),
        ("cover.jpeg", JPEG_BYTES, "image/jpeg", ".jpeg"),
        ("hero.webp", WEBP_BYTES, "image/webp", ".webp"),
    ]

    for original_name, raw_bytes, mime_type, expected_ext in cases:
        resp = client.post(
            "/api/admin/uploads/event-image",
            headers=admin_headers,
            files={"file": (original_name, raw_bytes, mime_type)},
        )
        assert resp.status_code == 201
        body = resp.json()
        assert body["image_url"].startswith("/uploads/events/")
        assert body["image_url"].endswith(expected_ext)
        assert body["filename"] != original_name
        assert body["size_bytes"] == len(raw_bytes)

        stored_file = isolated_upload_dir / "events" / body["filename"]
        assert stored_file.is_file()
        assert stored_file.read_bytes() == raw_bytes

        # Note: TestClient static mount checks app's active uploads dir if wired dynamically
        static_resp = client.get(body["image_url"])
        assert static_resp.status_code == 200
        assert static_resp.content == raw_bytes


def test_upload_requires_admin_authentication(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
) -> None:
    _ = isolated_upload_dir
    unauth = client.post(
        "/api/admin/uploads/event-image",
        files={"file": ("poster.png", PNG_BYTES, "image/png")},
    )
    assert unauth.status_code == 401

    cust_headers = _create_user(
        db_session, email="upload.cust@ashvaleela.in", role=UserRole.CUSTOMER
    )
    forbidden = client.post(
        "/api/admin/uploads/event-image",
        headers=cust_headers,
        files={"file": ("poster.png", PNG_BYTES, "image/png")},
    )
    assert forbidden.status_code == 403


def test_upload_rejects_unsupported_formats_and_content_mismatch(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
) -> None:
    admin_headers = _create_user(db_session, email="upload.bad@ashvaleela.in", role=UserRole.ADMIN)

    # Disallowed extension & MIME
    svg_resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("evil.svg", b"<svg onload='alert(1)'/>", "image/svg+xml")},
    )
    assert svg_resp.status_code == 400

    # Fake PNG containing HTML/script bytes
    disguised_resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("fake.png", b"<html><script>alert(1)</script></html>", "image/png")},
    )
    assert disguised_resp.status_code == 400

    # Valid PNG bytes claiming JPEG MIME & extension
    mismatch_resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("mismatch.jpg", PNG_BYTES, "image/jpeg")},
    )
    assert mismatch_resp.status_code == 400

    # Empty file
    empty_resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("empty.png", b"", "image/png")},
    )
    assert empty_resp.status_code == 400

    assert list((isolated_upload_dir / "events").iterdir()) == []


def test_upload_rejects_oversized_file(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
) -> None:
    admin_headers = _create_user(db_session, email="upload.size@ashvaleela.in", role=UserRole.ADMIN)
    too_large = PNG_BYTES + b"\x00" * (upload_service.MAX_EVENT_IMAGE_BYTES + 1 - len(PNG_BYTES))

    resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("huge.png", too_large, "image/png")},
    )
    assert resp.status_code == 413
    assert resp.json()["code"] == "FILE_TOO_LARGE"
    assert list((isolated_upload_dir / "events").iterdir()) == []


def test_upload_and_static_prevent_path_traversal(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
) -> None:
    admin_headers = _create_user(db_session, email="upload.path@ashvaleela.in", role=UserRole.ADMIN)

    resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("../../etc/passwd.png", PNG_BYTES, "image/png")},
    )
    assert resp.status_code == 201
    filename = resp.json()["filename"]
    assert "/" not in filename and "\\" not in filename and ".." not in filename
    assert (isolated_upload_dir / "events" / filename).is_file()

    traversal = client.get("/uploads/events/../../app/main.py")
    assert traversal.status_code == 404


def test_event_crud_persists_uploaded_image_and_rejects_unsafe_image_urls(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
) -> None:
    _ = isolated_upload_dir
    admin_headers = _create_user(db_session, email="upload.crud@ashvaleela.in", role=UserRole.ADMIN)

    up1 = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("poster1.png", PNG_BYTES, "image/png")},
    )
    assert up1.status_code == 201
    url1 = up1.json()["image_url"]

    create_resp = client.post(
        "/api/events",
        headers=admin_headers,
        json={
            "title": "Uploaded Poster Symphony",
            "description": "Event with local uploaded poster.",
            "category": "LIVE_MUSIC",
            "status": "ON_SALE",
            "venue_name": "NCPA",
            "city": "Mumbai",
            "event_date": (datetime.now(UTC) + timedelta(days=10)).isoformat(),
            "image_url": url1,
            "tiers": [
                {
                    "name": "Standard",
                    "price_paise": 100000,
                    "is_assigned_seating": False,
                    "total_capacity": 40,
                }
            ],
        },
    )
    assert create_resp.status_code == 201
    event_id = create_resp.json()["id"]
    assert create_resp.json()["image_url"] == url1

    # Replace image on update
    up2 = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("poster2.webp", WEBP_BYTES, "image/webp")},
    )
    assert up2.status_code == 201
    url2 = up2.json()["image_url"]

    update_resp = client.put(
        f"/api/events/{event_id}",
        headers=admin_headers,
        json={"image_url": url2},
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["image_url"] == url2

    # Reject dangerous URI schemes in event image_url
    unsafe_resp = client.put(
        f"/api/events/{event_id}",
        headers=admin_headers,
        json={"image_url": "javascript:alert(1)"},
    )
    assert unsafe_resp.status_code == 422
