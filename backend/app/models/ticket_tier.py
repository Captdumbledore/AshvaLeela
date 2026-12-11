import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.booking_item import BookingItem
    from app.models.event import Event
    from app.models.seat import Seat


class TicketTier(Base):
    """Pricing and capacity tier (assigned seating or general admission) for an event."""

    __tablename__ = "ticket_tiers"
    __table_args__ = (
        UniqueConstraint("id", "event_id", name="uq_ticket_tiers_id_event"),
        CheckConstraint("price_paise >= 0", name="price_paise_non_negative"),
        CheckConstraint("total_capacity >= 0", name="total_capacity_non_negative"),
        CheckConstraint(
            "available_seats >= 0 AND available_seats <= total_capacity",
            name="available_seats_bounds",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    event_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    price_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    is_assigned_seating: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    total_capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    available_seats: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    event: Mapped["Event"] = relationship(back_populates="tiers")
    seats: Mapped[list["Seat"]] = relationship(
        back_populates="tier",
        primaryjoin="and_(TicketTier.id == Seat.tier_id, TicketTier.event_id == Seat.event_id)",
        foreign_keys="[Seat.tier_id, Seat.event_id]",
        cascade="all, delete-orphan",
        passive_deletes=True,
        overlaps="seats,event",
    )
    booking_items: Mapped[list["BookingItem"]] = relationship(
        back_populates="tier",
        primaryjoin=(
            "and_(TicketTier.id == BookingItem.tier_id, "
            "TicketTier.event_id == BookingItem.event_id)"
        ),
        foreign_keys="[BookingItem.tier_id, BookingItem.event_id]",
        passive_deletes="all",
        overlaps="booking_items,seat",
    )
