import pytest

from render.config import DEFAULT_VOICE, VOICES, local_voice, stored_voice


def test_legacy_plans_migrate_to_heart():
    assert stored_voice("retired") == DEFAULT_VOICE == "kokoro:af_heart"


def test_local_voices_are_explicit():
    for name in VOICES:
        assert local_voice("kokoro:" + name) == "kokoro:" + name
    for invalid in ["kokoro:unknown", "retired", ""]:
        with pytest.raises(ValueError):
            local_voice(invalid)
