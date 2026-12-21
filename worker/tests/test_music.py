import wave

import numpy as np

from render import music
from render.config import MUSIC_VOLUME


def test_music_is_stereo_the_right_length_and_never_clips():
    audio = music.render(6.0)
    assert audio.shape == (6 * music.SR, 2)
    assert np.abs(audio).max() <= 0.81
    assert audio[:200].std() < audio[2 * music.SR:2 * music.SR + 200].std() + 1e-9  # starts faded in
    assert np.abs(audio[-200:]).max() < 0.02                                       # ends faded out


def test_music_is_the_same_every_time_so_re_renders_match():
    assert np.array_equal(music.render(3.0), music.render(3.0))


def test_a_very_short_video_still_gets_music(tmp_path):
    path = str(tmp_path / "m.wav")
    music.write_wav(1.0, path)
    with wave.open(path) as w:
        assert (w.getnchannels(), w.getframerate(), w.getnframes()) == (2, music.SR, music.SR)


def test_music_sits_far_under_the_voice():
    assert MUSIC_VOLUME == 0.02
