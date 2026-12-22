"""The entrance must already be in progress at the first spoken word."""
import pytest

from render.config import LEAD
from render.timeline import layer_times


def test_card_arrival_leads_each_phrase_without_crossing_the_slide_boundary():
    assert layer_times(2, {0: 0, 1: 1.5}, 5, 3) == pytest.approx([4.82, 6.32])
    assert layer_times(1, {0: 0}, 5, .02)[0] >= 5 - LEAD
