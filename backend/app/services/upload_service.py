import uuid
from pathlib import Path

from fastapi import UploadFile

from app.core.config import get_settings
from app.core.exceptions import AppError, BadRequestError
from app.schemas.admin import EventImageUploadOut

MAX_EVENT_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB
_READ_CHUNK_BYTES = 64 * 1024
_BACKEND_ROOT = Path(__file__).resolve().parent.parent.parent

_EXTENSION_TO_FORMAT: dict[str, str] = {
    ".jpg": "jpeg",
    ".jpeg": "jpeg",
    ".png": "png",
    ".webp": "webp",
}

_MIME_TO_FORMAT: dict[str, str] = {
    "image/jpeg": "jpeg",
    "image/jpg": "jpeg",
    "image/png": "png",
    "image/webp": "webp",
}

_CANONICAL_MIME: dict[str, str] = {
    "jpeg": "image/jpeg",
    "png": "image/png",
    "webp": "image/webp",
}


def get_uploads_root() -> Path:
    """Resolve and return the local root directory for uploaded assets."""
    configured = Path(get_settings().UPLOAD_DIR)
    if not configured.is_absolute():
        return (_BACKEND_ROOT / configured).resolve()
    return configured.resolve()


def get_event_uploads_dir() -> Path:
    """Ensure the `uploads/events/` directory exists and return its path."""
    events_dir = (get_uploads_root() / "events").resolve()
    events_dir.mkdir(parents=True, exist_ok=True)
    return events_dir


def _detect_image_format(data: bytes) -> str | None:
    if len(data) >= 24 and data.startswith(b"\x89PNG\r\n\x1a\n") and data[12:16] == b"IHDR":
        return "png"
    if len(data) >= 4 and data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


async def save_event_image(upload: UploadFile) -> EventImageUploadOut:
    """Validate and persist an uploaded event image inside `uploads/events/`."""
    raw_name = Path(upload.filename or "").name
    ext = Path(raw_name).suffix.lower()
    expected_from_ext = _EXTENSION_TO_FORMAT.get(ext)
    if not raw_name or expected_from_ext is None:
        raise BadRequestError(
            "Unsupported image extension. Allowed formats: JPG, JPEG, PNG, WebP.",
            code="UNSUPPORTED_IMAGE_TYPE",
        )

    raw_mime = (upload.content_type or "").split(";")[0].strip().lower()
    expected_from_mime = _MIME_TO_FORMAT.get(raw_mime)
    if expected_from_mime is None or expected_from_mime != expected_from_ext:
        raise BadRequestError(
            "Unsupported or mismatched image MIME type. "
            "Allowed: image/jpeg, image/png, image/webp.",
            code="UNSUPPORTED_IMAGE_TYPE",
        )

    chunks: list[bytes] = []
    total_bytes = 0
    while True:
        chunk = await upload.read(_READ_CHUNK_BYTES)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > MAX_EVENT_IMAGE_BYTES:
            raise AppError(
                "Image exceeds the maximum allowed size of 5 MB.",
                code="FILE_TOO_LARGE",
                status_code=413,
            )
        chunks.append(chunk)

    if total_bytes == 0:
        raise BadRequestError("Uploaded image file is empty.", code="INVALID_IMAGE_CONTENT")

    content = b"".join(chunks)
    detected_format = _detect_image_format(content)
    if detected_format is None or detected_format != expected_from_ext:
        raise BadRequestError(
            "Uploaded file content does not match a valid JPG, JPEG, PNG, or WebP image.",
            code="INVALID_IMAGE_CONTENT",
        )

    events_dir = get_event_uploads_dir()
    safe_filename = f"{uuid.uuid4().hex}{ext}"
    target_path = (events_dir / safe_filename).resolve()
    if target_path.parent != events_dir:
        raise BadRequestError("Invalid storage target path.", code="INVALID_IMAGE_PATH")

    target_path.write_bytes(content)

    return EventImageUploadOut(
        image_url=f"/uploads/events/{safe_filename}",
        filename=safe_filename,
        content_type=_CANONICAL_MIME[detected_format],
        size_bytes=total_bytes,
    )
