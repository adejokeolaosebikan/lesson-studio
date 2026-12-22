"""Background music is off unless BACKGROUND_MUSIC=1."""
import pytest

from render.config import music_enabled


@pytest.mark.parametrize("value", [None, "", "0", "true"])
def test_off_unless_switched_on(monkeypatch, value):
    if value is None:
        monkeypatch.delenv("BACKGROUND_MUSIC", raising=False)
    else:
        monkeypatch.setenv("BACKGROUND_MUSIC", value)
    assert music_enabled() is False


def test_on_for_1(monkeypatch):
    monkeypatch.setenv("BACKGROUND_MUSIC", "1")
    assert music_enabled() is True
