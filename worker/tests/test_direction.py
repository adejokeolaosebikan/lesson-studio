import numpy as np
import pytest

from render.direction import direct, inspect_take, sentences, spoken_form
from render.motion import row_anchor


def test_preserve_caption_tokens_through_phrasing_and_pronunciation():
    text = "Dr. Lee opens request.user. Read CSV? Use 1.5."
    groups = list(sentences(text.split()))
    assert [" ".join(g) for g in groups] == ["Dr. Lee opens request.user.", "Read CSV?", "Use 1.5."]
    assert spoken_form("request.user.") == "request dot user."
    assert spoken_form("CSV?") == "C S V?"
    assert spoken_form("e.g.") == "e.g."
    assert spoken_form("&s1,") == "ampersand s1,"
    assert spoken_form("R&D") == "R&D"
    assert spoken_form("3.75") == "3.75"


def sample(group, speed, cost):
    rate = 24000
    marks = [{"t": .01, "d": .1, "w": group[0]}]
    take = inspect_take(.05*np.sin(2*np.pi*200*np.arange(rate//4)/rate), rate, marks, speed, .9)
    take.cost = cost
    return take


def test_selective_retake_rebases_on_actual_audio_and_holds_question():
    calls = []

    def speak(group, speed):
        calls.append((group, speed))
        return sample(group, speed, 1 if group[0] == "Answer." and speed == .9 else 0)

    samples, rate, marks, info = direct([["Ready?"], ["Answer."]], speak, .9)
    assert len(calls) == 3
    assert not info[0]["replaced"] and info[1]["replaced"]
    assert marks[1]["t"] == pytest.approx(len(samples)/rate - .25 + .01)
    assert info[1]["added_pause_ms"] == pytest.approx(720, abs=2)
    assert [m["w"] for m in marks] == ["Ready?", "Answer."]


def test_worse_alternate_never_replaces_original():
    def speak(group, speed):
        return sample(group, speed, .3 if speed == .9 else .4)
    *_, info = direct([["Word."]], speak, .9)
    assert info[0]["attempts"] == 2 and not info[0]["replaced"]


@pytest.mark.parametrize("data", [np.zeros(2400), np.array([np.nan]), np.empty(0)])
def test_reject_invalid_narration(data):
    with pytest.raises(ValueError):
        inspect_take(data, 24000, [], .9, .9)


def test_spoken_row_anchor_distinguishes_row_number_from_cell_value():
    line = "Row one gives 2. Row two's value is 2.5."
    marks = [{"w": w, "t": i*.4} for i, w in enumerate(line.split())]
    assert row_anchor("2", marks) == 2
    assert row_anchor("1", marks) == .4
    assert row_anchor("5", marks) is None
    assert row_anchor("2", marks + marks) is None


def test_early_terminal_detail_needs_two_distinct_terms_from_same_sentence():
    from render.motion import terminal_cues

    cards = [{"body": "table = read_file(path)"}, {"body": "table['Age'].mean()"}]

    def cue(line):
        return terminal_cues(cards, [{"w": w, "t": i*.5} for i, w in enumerate(line.split())], 12)

    assert cue("Use the Age column and call mean.") == [0., 1.]
    assert cue("Read the file and then compute mean age.") is None
    assert cue("Choose Age. Then call mean.") is None


def test_composite_keys_only_use_explicit_distinct_row_references():
    from render.motion import table_anchors

    def cues(labels, text):
        return table_anchors(labels, [{"w": w, "t": i*.5} for i, w in enumerate(text.split())])

    keys = ["1 / A", "2 / A"]
    assert cues(keys, "Rownames 1 gives ten. Rownames 2 gives seven.") == [.5, 2.5]
    assert cues(keys, "Row one has 2. Row two has 1.") == [.5, 2.5]
    assert cues(keys, "First 1 then 2.") == [None, None]
    assert cues(["1 / A", "1 / B"], "Row one is something.") == [None, None]
    assert cues(keys, "Row 1 then row 2 then row 2.") == [.5, None]


def test_ip_speech_preserves_version_and_address_separators():
    assert spoken_form("IPv4Address,") == "I P version four address,"
    assert spoken_form("IPv6") == "I P version six"
    assert spoken_form("'2001:DB8::1'") == "two zero zero one colon D B eight double colon one"
    assert spoken_form("192.0.2.1.") == "one nine two dot zero dot two dot one."
    assert spoken_form("3.14159") == "3.14159"
    assert spoken_form("12:35") == "12:35"
    assert spoken_form("v1.2.3.4") == "v1.2.3.4"
