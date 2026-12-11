import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.enums import BookingStatus

if TYPE_CHECKING:
    from app.models.booking_item import BookingItem
    from app.models.event import Event
    from app.models.user import User


class Booking(Base):
    """Customer reservation record.

    Note: ``refund_amount_paise`` records the cancellation amount on the booking;
    actual payment gateway refund disbursement is deferred.
    """

    __tablename__ = "bookings"
    __table_args__ = (
        UniqueConstraint("id", "event_id", name="uq_bookings_id_event"),
        Index(
            "uq_bookings_user_event_idempotency_key",
            "user_id",
            "event_id",
            "idempotency_key",
            unique=True,
            postgresql_where=text("idempotency_key IS NOT NULL"),
        ),
        CheckConstraint("total_amount_paise >= 0", name="total_amount_paise_non_negative"),
        CheckConstraint(
            "refund_amount_paise IS NULL OR refund_amount_paise >= 0",
            name="refund_amount_paise_non_negative",
        ),
        CheckConstraint("currency = 'INR'", name="currency_inr"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    booking_ref: Mapped[str] = mapped_column(String(32), nullable=False, unique=True, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    event_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("events.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    status: Mapped[BookingStatus] = mapped_column(
        Enum(BookingStatus, native_enum=False, length=32),
        nullable=False,
        default=BookingStatus.CONFIRMED,
    )
    total_amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(
        String(3),
        nullable=False,
        default="INR",
        server_default=text("'INR'"),
    )
    qr_token: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    idempotency_payload_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    cancel_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    refund_amount_paise: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    user: Mapped["User"] = relationship(back_populates="bookings")
    event: Mapped["Event"] = relationship(back_populates="bookings")
    items: Mapped[list["BookingItem"]] = relationship(
        back_populates="booking",
        primaryjoin=(
            "and_(Booking.id == BookingItem.booking_id, Booking.event_id == BookingItem.event_id)"
        ),
        foreign_keys="[BookingItem.booking_id, BookingItem.event_id]",
        cascade="all, delete-orphan",
        passive_deletes=True,
        overlaps="booking_items,seat,tier",
    )
