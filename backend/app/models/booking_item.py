import uuid
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    ForeignKeyConstraint,
    Index,
    Integer,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.booking import Booking
    from app.models.seat import Seat
    from app.models.ticket_tier import TicketTier


class BookingItem(Base):
    """Line item linking a Booking to a TicketTier and optionally an assigned Seat."""

    __tablename__ = "booking_items"
    __table_args__ = (
        ForeignKeyConstraint(
            ["booking_id", "event_id"],
            ["bookings.id", "bookings.event_id"],
            ondelete="CASCADE",
            name="fk_booking_items_booking_event",
        ),
        ForeignKeyConstraint(
            ["tier_id", "event_id"],
            ["ticket_tiers.id", "ticket_tiers.event_id"],
            ondelete="RESTRICT",
            name="fk_booking_items_tier_event",
        ),
        ForeignKeyConstraint(
            ["seat_id", "event_id", "tier_id"],
            ["seats.id", "seats.event_id", "seats.tier_id"],
            ondelete="RESTRICT",
            name="fk_booking_items_seat_event_tier",
        ),
        Index(
            "uq_booking_items_active_seat",
            "seat_id",
            unique=True,
            postgresql_where=text("seat_id IS NOT NULL AND is_active IS TRUE"),
        ),
        CheckConstraint("unit_price_paise >= 0", name="unit_price_paise_non_negative"),
        CheckConstraint(
            "(seat_id IS NOT NULL AND quantity = 1) OR (seat_id IS NULL AND quantity >= 1)",
            name="quantity_matches_mode",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    booking_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    event_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    tier_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    seat_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=text("true"),
    )

    booking: Mapped["Booking"] = relationship(
        back_populates="items",
        primaryjoin=(
            "and_(BookingItem.booking_id == Booking.id, BookingItem.event_id == Booking.event_id)"
        ),
        foreign_keys="[BookingItem.booking_id, BookingItem.event_id]",
        overlaps="booking_items,seat,tier",
    )
    tier: Mapped["TicketTier"] = relationship(
        back_populates="booking_items",
        primaryjoin=(
            "and_(BookingItem.tier_id == TicketTier.id, "
            "BookingItem.event_id == TicketTier.event_id)"
        ),
        foreign_keys="[BookingItem.tier_id, BookingItem.event_id]",
        overlaps="booking,items,seat",
    )
    seat: Mapped["Seat | None"] = relationship(
        back_populates="booking_items",
        primaryjoin=(
            "and_(BookingItem.seat_id == Seat.id, "
            "BookingItem.event_id == Seat.event_id, "
            "BookingItem.tier_id == Seat.tier_id)"
        ),
        foreign_keys="[BookingItem.seat_id, BookingItem.event_id, BookingItem.tier_id]",
        overlaps="booking,booking_items,items,tier",
    )
