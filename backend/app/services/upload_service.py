import hashlib
import time
import uuid
from pathlib import Path

import httpx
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


def _resolve_cloudinary_config() -> tuple[str, str, str, str] | None:
    """Return Cloudinary settings when fully configured, None locally, or fail if partial."""
    settings = get_settings()
    cloud_name = (settings.CLOUDINARY_CLOUD_NAME or "").strip()
    api_key = (settings.CLOUDINARY_API_KEY or "").strip()
    api_secret = (settings.CLOUDINARY_API_SECRET or "").strip()
    configured = [cloud_name, api_key, api_secret]

    if not any(configured):
        return None
    if not all(configured):
        raise AppError(
            "Incomplete Cloudinary configuration. Set CLOUDINARY_CLOUD_NAME, "
            "CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.",
            code="CLOUDINARY_CONFIG_ERROR",
            status_code=500,
        )

    folder = (settings.CLOUDINARY_UPLOAD_FOLDER or "ashvaleela/events").strip()
    return cloud_name, api_key, api_secret, folder or "ashvaleela/events"


def _build_cloudinary_signature(params: dict[str, str], api_secret: str) -> str:
    """Compute Cloudinary SHA-1 upload signature from sorted request parameters."""
    joined = "&".join(f"{key}={value}" for key, value in sorted(params.items()))
    return hashlib.sha1(f"{joined}{api_secret}".encode()).hexdigest()


async def _upload_to_cloudinary(
    *,
    content: bytes,
    safe_filename: str,
    public_id: str,
    content_type: str,
    cloud_name: str,
    api_key: str,
    api_secret: str,
    folder: str,
) -> str:
    """Upload validated image bytes to Cloudinary via signed server-side POST."""
    signed_params = {
        "folder": folder,
        "public_id": public_id,
        "timestamp": str(int(time.time())),
    }
    signature = _build_cloudinary_signature(signed_params, api_secret)
    endpoint = f"https://api.cloudinary.com/v1_1/{cloud_name}/image/upload"

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.post(
                endpoint,
                data={
                    **signed_params,
                    "api_key": api_key,
                    "signature": signature,
                },
                files={"file": (safe_filename, content, content_type)},
            )
    except httpx.HTTPError as exc:
        raise AppError(
            "Failed to upload event image to cloud storage.",
            code="CLOUDINARY_UPLOAD_FAILED",
            status_code=502,
        ) from exc

    if response.status_code < 200 or response.status_code >= 300:
        raise AppError(
            "Cloud image storage rejected the upload.",
            code="CLOUDINARY_UPLOAD_FAILED",
            status_code=502,
        )

    try:
        payload = response.json()
    except ValueError as exc:
        raise AppError(
            "Cloud image storage returned an invalid response.",
            code="CLOUDINARY_UPLOAD_FAILED",
            status_code=502,
        ) from exc

    secure_url = payload.get("secure_url") if isinstance(payload, dict) else None
    if not isinstance(secure_url, str) or not secure_url.startswith("https://"):
        raise AppError(
            "Cloud image storage did not return a valid HTTPS URL.",
            code="CLOUDINARY_UPLOAD_FAILED",
            status_code=502,
        )

    return secure_url


def _save_event_image_locally(*, content: bytes, safe_filename: str) -> str:
    """Persist validated image bytes inside `uploads/events/` and return its relative path."""
    events_dir = get_event_uploads_dir()
    target_path = (events_dir / safe_filename).resolve()
    if target_path.parent != events_dir:
        raise BadRequestError("Invalid storage target path.", code="INVALID_IMAGE_PATH")

    target_path.write_bytes(content)
    return f"/uploads/events/{safe_filename}"


async def save_event_image(upload: UploadFile) -> EventImageUploadOut:
    """Validate and persist an event image to Cloudinary (when configured) or local disk."""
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

    file_stem = uuid.uuid4().hex
    safe_filename = f"{file_stem}{ext}"
    canonical_mime = _CANONICAL_MIME[detected_format]

    cloudinary_cfg = _resolve_cloudinary_config()
    if cloudinary_cfg is not None:
        cloud_name, api_key, api_secret, folder = cloudinary_cfg
        image_url = await _upload_to_cloudinary(
            content=content,
            safe_filename=safe_filename,
            public_id=file_stem,
            content_type=canonical_mime,
            cloud_name=cloud_name,
            api_key=api_key,
            api_secret=api_secret,
            folder=folder,
        )
    else:
        image_url = _save_event_image_locally(content=content, safe_filename=safe_filename)

    return EventImageUploadOut(
        image_url=image_url,
        filename=safe_filename,
        content_type=canonical_mime,
        size_bytes=total_bytes,
    )
