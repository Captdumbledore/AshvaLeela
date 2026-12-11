import pytest
from app.models.enums import EventStatus
from app.services.event_service import derive_published_event_status

pytestmark = pytest.mark.unit


def test_derive_published_event_status_across_tiers() -> None:
    assert (
        derive_published_event_status(
            current_status=EventStatus.ON_SALE,
            total_capacity=100,
            total_available=0,
        )
        == EventStatus.SOLD_OUT
    )

    assert (
        derive_published_event_status(
            current_status=EventStatus.ON_SALE,
            total_capacity=100,
            total_available=15,
        )
        == EventStatus.SELLING_FAST
    )

    assert (
        derive_published_event_status(
            current_status=EventStatus.SOLD_OUT,
            total_capacity=100,
            total_available=16,
        )
        == EventStatus.ON_SALE
    )


def test_derive_event_status_preserves_draft_and_cancelled() -> None:
    assert (
        derive_published_event_status(
            current_status=EventStatus.DRAFT,
            total_capacity=100,
            total_available=0,
        )
        == EventStatus.DRAFT
    )

    assert (
        derive_published_event_status(
            current_status=EventStatus.CANCELLED,
            total_capacity=100,
            total_available=50,
        )
        == EventStatus.CANCELLED
    )
