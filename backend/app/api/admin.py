from fastapi import APIRouter

from app.api.deps import CurrentAdmin, DbSession
from app.schemas.admin import AdminDashboardOut
from app.services import admin_service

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
