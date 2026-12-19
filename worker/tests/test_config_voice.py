from render.config import DEFAULT_VOICE, VOICE_IDS


def test_default_voice_is_local_qwen_ryan():
    assert DEFAULT_VOICE == "qwen_ryan"
    assert DEFAULT_VOICE in VOICE_IDS
