import uuid

import pytest
from app.schemas.booking import BookEventRequest, TierBookingItemInput
from app.services.booking_service import compute_booking_payload_hash

pytestmark = pytest.mark.unit


def test_booking_payload_hash_is_deterministic_across_seat_order() -> None:
    event_id = uuid.uuid4()
    s1 = uuid.uuid4()
    s2 = uuid.uuid4()
    t1 = uuid.uuid4()

    req_a = BookEventRequest(
        seat_ids=[s1, s2],
        tier_items=[TierBookingItemInput(tier_id=t1, quantity=2)],
    )
    req_b = BookEventRequest(
        seat_ids=[s2, s1],
        tier_items=[TierBookingItemInput(tier_id=t1, quantity=2)],
    )
    req_diff = BookEventRequest(
        seat_ids=[s1, s2],
        tier_items=[TierBookingItemInput(tier_id=t1, quantity=3)],
    )

    assert compute_booking_payload_hash(event_id, req_a) == compute_booking_payload_hash(
        event_id, req_b
    )
    assert compute_booking_payload_hash(event_id, req_a) != compute_booking_payload_hash(
        event_id, req_diff
    )
