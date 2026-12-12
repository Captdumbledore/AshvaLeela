from typing import Annotated

from fastapi import APIRouter, File, UploadFile, status

from app.api.deps import CurrentAdmin, DbSession
from app.schemas.admin import AdminDashboardOut, EventImageUploadOut
from app.services import admin_service, upload_service

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/dashboard", response_model=AdminDashboardOut)
def get_dashboard(
    current_admin: CurrentAdmin,
    db: DbSession,
    q: str | None = None,
) -> AdminDashboardOut:
    """Return administrative KPI metrics and event inventory (ADMIN only)."""
    _ = current_admin
    return admin_service.get_admin_dashboard(db, q=q)


@router.post(
    "/uploads/event-image",
    response_model=EventImageUploadOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_event_image(
    current_admin: CurrentAdmin,
    file: Annotated[UploadFile, File(...)],
) -> EventImageUploadOut:
    """Upload and store an event poster or banner image locally (ADMIN only)."""
    _ = current_admin
    return await upload_service.save_event_image(file)
