import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.seat import Seat


def list_seats_for_event(
    db: Session,
    event_id: uuid.UUID,
    *,
    lock_ids: list[uuid.UUID] | None = None,
) -> list[Seat]:
    """Fetch seats for an event, or lock a subset in deterministic ID order."""
    if lock_ids is not None:
        if not lock_ids:
            return []
        stmt = (
            select(Seat)
            .where(Seat.event_id == event_id, Seat.id.in_(lock_ids))
            .order_by(Seat.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return list(db.execute(stmt).scalars().all())

    stmt = (
        select(Seat)
        .where(Seat.event_id == event_id)
        .order_by(Seat.row_label.asc(), Seat.seat_number.asc())
    )
    return list(db.execute(stmt).scalars().all())
