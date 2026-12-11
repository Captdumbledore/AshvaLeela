import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.enums import SeatStatus

if TYPE_CHECKING:
    from app.models.booking_item import BookingItem
    from app.models.event import Event
    from app.models.ticket_tier import TicketTier


class Seat(Base):
    """Individual seat assigned to a TicketTier within an Event."""

    __tablename__ = "seats"
    __table_args__ = (
        ForeignKeyConstraint(
            ["tier_id", "event_id"],
            ["ticket_tiers.id", "ticket_tiers.event_id"],
            ondelete="CASCADE",
            name="fk_seats_tier_event",
        ),
        UniqueConstraint("event_id", "seat_code", name="uq_seats_event_seat_code"),
        UniqueConstraint("id", "event_id", "tier_id", name="uq_seats_id_event_tier"),
        Index("ix_seats_event_status", "event_id", "status"),
        CheckConstraint("seat_number > 0", name="seat_number_positive"),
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
    )
    tier_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    row_label: Mapped[str] = mapped_column(String(16), nullable=False)
    seat_number: Mapped[int] = mapped_column(Integer, nullable=False)
    seat_code: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[SeatStatus] = mapped_column(
        Enum(SeatStatus, native_enum=False, length=32),
        nullable=False,
        default=SeatStatus.AVAILABLE,
    )
    held_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    hold_expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    event: Mapped["Event"] = relationship(
        back_populates="seats",
        overlaps="seats,tier",
    )
    tier: Mapped["TicketTier"] = relationship(
        back_populates="seats",
        primaryjoin="and_(Seat.tier_id == TicketTier.id, Seat.event_id == TicketTier.event_id)",
        foreign_keys="[Seat.tier_id, Seat.event_id]",
        overlaps="event,seats",
    )
    booking_items: Mapped[list["BookingItem"]] = relationship(
        back_populates="seat",
        primaryjoin=(
            "and_(Seat.id == BookingItem.seat_id, "
            "Seat.event_id == BookingItem.event_id, "
            "Seat.tier_id == BookingItem.tier_id)"
        ),
        foreign_keys="[BookingItem.seat_id, BookingItem.event_id, BookingItem.tier_id]",
        passive_deletes="all",
        overlaps="booking_items,tier",
    )
