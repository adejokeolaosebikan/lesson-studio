"""The default narration voice and the backups after it."""
from render.config import DEFAULT_VOICE, VOICE_FALLBACKS, voice_chain

STEADY = "en-US-EmmaMultilingualNeural"


def test_google_defaults_to_local_backup():
    assert DEFAULT_VOICE == "google:en-US-Neural2-F"
    assert voice_chain(DEFAULT_VOICE) == [DEFAULT_VOICE, "kokoro:af_heart"]


def test_the_best_free_microsoft_voice_is_the_first_backup():
    assert VOICE_FALLBACKS[0] == STEADY


def test_backups_have_no_duplicates():
    assert len(set(VOICE_FALLBACKS)) == len(VOICE_FALLBACKS)


def test_a_chosen_voice_comes_first_then_the_backups_without_repeats():
    chain = voice_chain("en-US-EricNeural")
    assert chain[0] == "en-US-EricNeural" and chain[1:] == VOICE_FALLBACKS
    assert voice_chain(STEADY) == VOICE_FALLBACKS
