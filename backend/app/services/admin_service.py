from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.booking import Booking
from app.models.booking_item import BookingItem
from app.models.enums import BookingStatus, EventStatus
from app.repositories import event_repo
from app.schemas.admin import AdminDashboardOut
from app.services.event_service import to_event_detail


def get_admin_dashboard(db: Session, *, q: str | None = None) -> AdminDashboardOut:
    """Compute administrative KPIs and event inventory rows."""
    since_30d = datetime.now(UTC) - timedelta(days=30)

    tickets_sold_30d = int(
        db.execute(
            select(func.coalesce(func.sum(BookingItem.quantity), 0))
            .join(Booking, Booking.id == BookingItem.booking_id)
            .where(
                Booking.status == BookingStatus.CONFIRMED,
                BookingItem.is_active.is_(True),
                Booking.created_at >= since_30d,
            )
        ).scalar_one()
    )

    gross_revenue_paise = int(
        db.execute(
            select(func.coalesce(func.sum(Booking.total_amount_paise), 0)).where(
                Booking.status == BookingStatus.CONFIRMED
            )
        ).scalar_one()
    )

    all_events = event_repo.list_events(db, include_drafts=True)
    active_events = [
        ev
        for ev in all_events
        if ev.status in (EventStatus.ON_SALE, EventStatus.SELLING_FAST, EventStatus.SOLD_OUT)
    ]

    total_cap = sum(t.total_capacity for ev in active_events for t in ev.tiers)
    total_avail = sum(t.available_seats for ev in active_events for t in ev.tiers)
    avg_occupancy_pct = (
        round(((total_cap - total_avail) / total_cap) * 100, 1) if total_cap > 0 else 0.0
    )

    if q and q.strip():
        needle = q.strip().lower()
        filtered_events = [
            ev
            for ev in all_events
            if any(
                needle in field.lower()
                for field in (
                    ev.title,
                    ev.event_code,
                    ev.venue_name,
                    ev.city,
                    ev.description,
                )
            )
        ]
    else:
        filtered_events = all_events

    return AdminDashboardOut(
        tickets_sold_30d=tickets_sold_30d,
        gross_revenue_paise=gross_revenue_paise,
        currency="INR",
        active_events_count=len(active_events),
        avg_occupancy_pct=avg_occupancy_pct,
        total_seats_remaining=total_avail,
        events=[to_event_detail(ev) for ev in filtered_events],
    )
