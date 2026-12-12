import hashlib
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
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


def _clear_cloudinary_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for key in (
        "CLOUDINARY_CLOUD_NAME",
        "CLOUDINARY_API_KEY",
        "CLOUDINARY_API_SECRET",
        "CLOUDINARY_UPLOAD_FOLDER",
    ):
        monkeypatch.delenv(key, raising=False)
    get_settings.cache_clear()


def test_local_upload_fallback_when_cloudinary_unset(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_cloudinary_env(monkeypatch)
    admin_headers = _create_user(
        db_session, email="upload.local.fallback@ashvaleela.in", role=UserRole.ADMIN
    )

    resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("fallback.png", PNG_BYTES, "image/png")},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["image_url"].startswith("/uploads/events/")
    assert (isolated_upload_dir / "events" / body["filename"]).is_file()


def test_cloudinary_upload_success_returns_https_url_and_saves_on_event(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_cloudinary_env(monkeypatch)
    monkeypatch.setenv("CLOUDINARY_CLOUD_NAME", "demo-cloud")
    monkeypatch.setenv("CLOUDINARY_API_KEY", "demo-key-123")
    monkeypatch.setenv("CLOUDINARY_API_SECRET", "super-secret-value-xyz")
    get_settings.cache_clear()

    captured: dict[str, object] = {}

    class _FakeAsyncClient:
        def __init__(self, *args, **kwargs) -> None:
            _ = (args, kwargs)

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            _ = (exc_type, exc, tb)

        async def post(self, url: str, *, data=None, files=None):
            captured["url"] = url
            captured["data"] = dict(data or {})
            captured["files"] = dict(files or {})
            return httpx.Response(
                200,
                json={
                    "secure_url": "https://res.cloudinary.com/demo-cloud/image/upload/v1/ashvaleela/events/poster.png",
                    "public_id": "ashvaleela/events/poster",
                },
            )

    monkeypatch.setattr(upload_service.httpx, "AsyncClient", _FakeAsyncClient)
    admin_headers = _create_user(
        db_session, email="upload.cloud.ok@ashvaleela.in", role=UserRole.ADMIN
    )

    resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("poster.png", PNG_BYTES, "image/png")},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["image_url"] == (
        "https://res.cloudinary.com/demo-cloud/image/upload/v1/ashvaleela/events/poster.png"
    )
    assert body["image_url"].startswith("https://")
    assert body["content_type"] == "image/png"
    assert body["size_bytes"] == len(PNG_BYTES)
    assert "super-secret-value-xyz" not in resp.text

    # No file written locally when Cloudinary is used
    assert list((isolated_upload_dir / "events").iterdir()) == []

    # Verify signed upload parameters & SHA-1 signature
    assert captured["url"] == "https://api.cloudinary.com/v1_1/demo-cloud/image/upload"
    sent_data = captured["data"]
    assert isinstance(sent_data, dict)
    assert sent_data["api_key"] == "demo-key-123"
    assert sent_data["folder"] == "ashvaleela/events"
    expected_sig_base = (
        f"folder={sent_data['folder']}&public_id={sent_data['public_id']}"
        f"&timestamp={sent_data['timestamp']}super-secret-value-xyz"
    )
    assert sent_data["signature"] == hashlib.sha1(expected_sig_base.encode("utf-8")).hexdigest()

    # Verify returned HTTPS URL is accepted by existing event creation schema
    event_resp = client.post(
        "/api/events",
        headers=admin_headers,
        json={
            "title": "Cloudinary Event Poster Test",
            "description": "Event using Cloudinary HTTPS poster URL.",
            "category": "LIVE_MUSIC",
            "status": "ON_SALE",
            "venue_name": "NCPA",
            "city": "Mumbai",
            "event_date": (datetime.now(UTC) + timedelta(days=10)).isoformat(),
            "image_url": body["image_url"],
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
    assert event_resp.status_code == 201
    assert event_resp.json()["image_url"] == body["image_url"]


def test_cloudinary_upload_failure_scenarios(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _ = isolated_upload_dir
    _clear_cloudinary_env(monkeypatch)
    monkeypatch.setenv("CLOUDINARY_CLOUD_NAME", "demo-cloud")
    monkeypatch.setenv("CLOUDINARY_API_KEY", "demo-key-123")
    monkeypatch.setenv("CLOUDINARY_API_SECRET", "super-secret-value-xyz")
    get_settings.cache_clear()

    admin_headers = _create_user(
        db_session, email="upload.cloud.fail@ashvaleela.in", role=UserRole.ADMIN
    )

    # 1. Non-200 response from Cloudinary
    class _HttpErrorClient:
        def __init__(self, *args, **kwargs) -> None:
            _ = (args, kwargs)

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            _ = (exc_type, exc, tb)

        async def post(self, url: str, *, data=None, files=None):
            _ = (url, data, files)
            return httpx.Response(500, json={"error": {"message": "Upstream error"}})

    monkeypatch.setattr(upload_service.httpx, "AsyncClient", _HttpErrorClient)
    fail_resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("poster.png", PNG_BYTES, "image/png")},
    )
    assert fail_resp.status_code == 502
    assert fail_resp.json()["code"] == "CLOUDINARY_UPLOAD_FAILED"
    assert "super-secret-value-xyz" not in fail_resp.text

    # 2. Transport / network exception
    class _ConnectErrorClient:
        def __init__(self, *args, **kwargs) -> None:
            _ = (args, kwargs)

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            _ = (exc_type, exc, tb)

        async def post(self, url: str, *, data=None, files=None):
            _ = (url, data, files)
            raise httpx.ConnectError("Connection timed out")

    monkeypatch.setattr(upload_service.httpx, "AsyncClient", _ConnectErrorClient)
    net_resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("poster.png", PNG_BYTES, "image/png")},
    )
    assert net_resp.status_code == 502
    assert net_resp.json()["code"] == "CLOUDINARY_UPLOAD_FAILED"

    # 3. Missing or non-HTTPS URL returned
    class _BadUrlClient:
        def __init__(self, *args, **kwargs) -> None:
            _ = (args, kwargs)

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            _ = (exc_type, exc, tb)

        async def post(self, url: str, *, data=None, files=None):
            _ = (url, data, files)
            return httpx.Response(200, json={"url": "http://insecure.example.com/a.png"})

    monkeypatch.setattr(upload_service.httpx, "AsyncClient", _BadUrlClient)
    bad_url_resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("poster.png", PNG_BYTES, "image/png")},
    )
    assert bad_url_resp.status_code == 502
    assert bad_url_resp.json()["code"] == "CLOUDINARY_UPLOAD_FAILED"


def test_cloudinary_partial_missing_credentials_fails_closed(
    client: TestClient,
    db_session: Session,
    isolated_upload_dir: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_cloudinary_env(monkeypatch)
    monkeypatch.setenv("CLOUDINARY_CLOUD_NAME", "demo-cloud")
    get_settings.cache_clear()

    admin_headers = _create_user(
        db_session, email="upload.partial.creds@ashvaleela.in", role=UserRole.ADMIN
    )

    resp = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("poster.png", PNG_BYTES, "image/png")},
    )
    assert resp.status_code == 500
    assert resp.json()["code"] == "CLOUDINARY_CONFIG_ERROR"
    assert list((isolated_upload_dir / "events").iterdir()) == []


def test_cloudinary_validation_rejects_bad_type_and_oversized_before_external_call(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _clear_cloudinary_env(monkeypatch)
    monkeypatch.setenv("CLOUDINARY_CLOUD_NAME", "demo-cloud")
    monkeypatch.setenv("CLOUDINARY_API_KEY", "demo-key-123")
    monkeypatch.setenv("CLOUDINARY_API_SECRET", "super-secret-value-xyz")
    get_settings.cache_clear()

    called = False

    class _ExplodingClient:
        def __init__(self, *args, **kwargs) -> None:
            _ = (args, kwargs)

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb) -> None:
            _ = (exc_type, exc, tb)

        async def post(self, url: str, *, data=None, files=None):
            nonlocal called
            called = True
            raise AssertionError("Cloudinary should not be called for invalid uploads")

    monkeypatch.setattr(upload_service.httpx, "AsyncClient", _ExplodingClient)
    admin_headers = _create_user(
        db_session, email="upload.cloud.validate@ashvaleela.in", role=UserRole.ADMIN
    )

    bad_type = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("bad.svg", b"<svg></svg>", "image/svg+xml")},
    )
    assert bad_type.status_code == 400
    assert bad_type.json()["code"] == "UNSUPPORTED_IMAGE_TYPE"

    too_large = PNG_BYTES + b"\x00" * (upload_service.MAX_EVENT_IMAGE_BYTES + 1 - len(PNG_BYTES))
    oversize = client.post(
        "/api/admin/uploads/event-image",
        headers=admin_headers,
        files={"file": ("huge.png", too_large, "image/png")},
    )
    assert oversize.status_code == 413
    assert oversize.json()["code"] == "FILE_TOO_LARGE"
    assert called is False
