from pydantic import BaseModel

from app.schemas.event import EventDetailOut


class AdminDashboardOut(BaseModel):
    """Administrative KPI summary and event inventory response."""

    tickets_sold_30d: int
    gross_revenue_paise: int
    currency: str = "INR"
    active_events_count: int
    avg_occupancy_pct: float
    total_seats_remaining: int
    events: list[EventDetailOut]


class EventImageUploadOut(BaseModel):
    """Response returned after validating and storing an admin event image upload."""

    image_url: str
    filename: str
    content_type: str
    size_bytes: int
