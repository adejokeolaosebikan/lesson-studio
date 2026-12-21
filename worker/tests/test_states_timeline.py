import pytest

from render.config import FADE, LEAD, OUTRO, PAUSE, PRE
from render.states import Entry, build_states, key_words
from render.timeline import build_timeline, norm, phrases, reveal_times, srt


def words(text: str, start: float = 0.0, per: float = 0.4):
    """Word timings for a sentence: each word `per` seconds long, back to back."""
    out, t = [], start
    for w in text.split():
        out.append({"t": t, "d": per * 0.9, "w": w})
        t += per
    return out


# ---------- key words ----------

def test_key_words_skip_short_and_common_words_and_cap_at_six():
    k = key_words({"title": "Why feedback fails", "body": "Your message gets lost when it is vague and late", "items": ["Speak clearly", "Stay brief"]})
    assert "feedback" in k and "fails" in k
    assert "your" not in k and "when" not in k and "and" not in k  # common or too short
    assert len(k) <= 6


def test_key_words_cope_with_missing_fields():
    assert key_words({}) == []
    assert key_words({"title": None, "body": None, "items": None}) == []


# ---------- states ----------

CARDS = [{"title": "Vague", "body": "Too vague to act on"}, {"title": "Late", "body": "Feedback arrives too late"}, {"title": "Long", "body": "Ten points means none stick"}]


def test_cover_and_bullets_are_one_picture_each_and_an_outro_follows():
    sections = [{"design": "cover", "heading": "T"}, {"design": "bullets", "heading": "Recap", "points": ["a"]}]
    states, entries, outro = build_states(sections, "My lesson")
    assert [len(e.states) for e in entries] == [1, 1]
    assert all(s.reveal is None for s in states[:2])
    assert outro == 2 and states[outro].content["heading"] == "Thanks for watching"
    assert states[outro].content["subtitle"] == "My lesson"
    assert states[outro].page == 3


def test_a_card_slide_gets_one_picture_per_card_plus_an_empty_start():
    states, entries, _ = build_states([{"design": "cover", "heading": "T"}, {"design": "cards", "heading": "H", "cards": CARDS}], "T")
    e = entries[1]
    assert [states[i].reveal for i in e.states] == [0, 1, 2, 3]
    assert e.reveals[0] == {"start": True}
    assert e.reveals[1]["card"] == 0 and "vague" in e.reveals[1]["words"]
    assert all(states[i].show_note is False for i in e.states)  # cards design has no tip


def test_a_checklist_with_a_tip_gets_a_final_tip_picture_and_hides_the_tip_until_then():
    sec = {"design": "checklists", "heading": "H", "cards": CARDS[:2], "note": "Say it face to face"}
    states, entries, _ = build_states([{"design": "cover", "heading": "T"}, sec], "T")
    e = entries[1]
    assert [states[i].reveal for i in e.states] == [0, 1, 2, 2]
    assert [states[i].show_note for i in e.states] == [False, False, False, True]
    assert e.reveals[-1].get("note") is True


def test_a_checklist_without_a_tip_has_no_tip_picture():
    sec = {"design": "checklists", "heading": "H", "cards": CARDS[:2], "note": "  "}
    states, entries, _ = build_states([{"design": "cover", "heading": "T"}, sec], "T")
    assert len(entries[1].states) == 3


def test_a_card_design_on_the_first_slide_or_with_no_cards_is_a_single_picture():
    states, entries, _ = build_states([{"design": "cards", "heading": "H", "cards": CARDS}, {"design": "cards", "heading": "H", "cards": []}], "T")
    assert [len(e.states) for e in entries] == [1, 1]


def test_request_omits_reveal_when_everything_shows():
    states, _, _ = build_states([{"design": "bullets", "heading": "H", "points": []}], "T")
    assert "reveal" not in states[0].request()
    states2, _, _ = build_states([{"design": "cover", "heading": "T"}, {"design": "cards", "heading": "H", "cards": CARDS}], "T")
    assert states2[1].request()["reveal"] == 0  # zero cards is a real value, not "missing"


# ---------- reveal times ----------

def test_a_card_appears_just_before_the_voice_says_its_word():
    w = words("so feedback often feels vague and then it arrives late")
    reveals = [{"start": True}, {"card": 0, "words": ["vague"]}, {"card": 1, "words": ["late"]}]
    t = reveal_times(reveals, w, voice_start=10.0, voice_len=4.0)
    assert t[0] == 0.0
    vague_at = next(x["t"] for x in w if x["w"] == "vague")
    assert t[1] == pytest.approx(10.0 + vague_at - 0.15)
    assert t[2] > t[1]


def test_cards_are_never_closer_than_half_a_second():
    w = words("vague late long")  # three key words 0.4 s apart
    reveals = [{"start": True}, {"card": 0, "words": ["vague"]}, {"card": 1, "words": ["late"]}, {"card": 2, "words": ["long"]}]
    t = reveal_times(reveals, w, 0.0, 1.2)
    assert t[2] - t[1] >= 0.5 - 1e-9 and t[3] - t[2] >= 0.5 - 1e-9


def test_if_the_voice_never_says_a_key_word_the_card_still_appears():
    t = reveal_times([{"start": True}, {"card": 0, "words": ["zebra"]}], words("nothing matches here at all"), 5.0, 2.0)
    assert t[1] >= 5.0 and t[1] <= 5.0 + 2.0


def test_norm_ignores_case_and_punctuation():
    assert norm("Vague,") == norm("vague") == "vague"


# ---------- captions ----------

def test_phrases_break_at_punctuation_and_at_seven_words():
    w = words("One two three, four five six seven eight nine ten.")
    p = phrases(w)
    assert [" ".join(x["w"] for x in ch) for ch in p][0] == "One two three,"
    assert all(len(ch) <= 7 for ch in p)
    assert sum(len(ch) for ch in p) == len(w)


def test_phrases_break_at_a_long_pause():
    w = words("hello there") + words("again", start=3.0)
    assert [len(c) for c in phrases(w)] == [2, 1]


# ---------- the whole timeline ----------

def two_slide_timeline():
    entries = [Entry(0, [0], [{"start": True}]), Entry(1, [1, 2], [{"start": True}, {"card": 0, "words": ["vague"]}])]
    timings = [words("hello and welcome to this lesson"), words("feedback is often vague and late")]
    return build_timeline(entries, [3.0, 4.0], timings)


def test_slides_follow_each_other_with_the_fixed_lead_in_and_pause():
    tl = two_slide_timeline()
    a, b = tl.slides
    assert a.start == 0 and a.voice_start == pytest.approx(PRE) and a.end == pytest.approx(PRE + 3.0 + PAUSE)
    assert b.start == pytest.approx(a.end) and b.voice_start == pytest.approx(a.end + LEAD)
    assert b.end == pytest.approx(b.voice_start + 4.0 + PAUSE)
    assert a.camera_end == pytest.approx(a.end + FADE)
    assert tl.outro_start == pytest.approx(b.end) and tl.total == pytest.approx(b.end + OUTRO)


def test_the_camera_drifts_in_alternating_directions():
    tl = two_slide_timeline()
    assert [s.camera_dir for s in tl.slides] == [-1, 1]


def test_a_slides_first_picture_starts_with_the_slide_and_later_ones_follow_the_voice():
    tl = two_slide_timeline()
    b = tl.slides[1]
    assert b.state_times[0] == b.start
    assert b.voice_start <= b.state_times[1] <= b.end


def test_total_length_matches_the_apps_formula():
    # The app predicts: PRE + LEAD*(n-1) + PAUSE*n + OUTRO + total voice time (web/lib/timing.ts overhead()).
    tl = two_slide_timeline()
    expected = PRE + LEAD * 1 + PAUSE * 2 + OUTRO + (3.0 + 4.0)
    assert tl.total == pytest.approx(expected)


def test_captions_never_overlap_and_follow_the_voice():
    tl = two_slide_timeline()
    for a, b in zip(tl.captions, tl.captions[1:]):
        assert a.end <= b.start + 1e-9
    assert tl.captions[0].start == pytest.approx(PRE + tl.captions[0].words[0]["t"])


def test_srt_numbers_the_captions_and_formats_times():
    out = srt(two_slide_timeline().captions)
    assert out.startswith("1\n00:00:01,")
    assert " --> " in out and "\n\n" in out


def test_a_theme_travels_with_every_picture_request():
    from render.states import State

    plain = State(content={"design": "cards"}, reveal=1, show_note=True, page=2)
    assert "theme" not in plain.request()
    themed = State(content={"design": "cards"}, reveal=1, show_note=True, page=2, theme={"name": "Acme"})
    assert themed.request()["theme"] == {"name": "Acme"}


def test_short_slide_finishes_reveals_and_transition_before_next_voice():
    entry = Entry(0, [0, 1, 2, 3], [{"start": True}] + [{"words": ["late"]}] * 3)
    timings = [{"t": 0.15, "d": 0.1, "w": "late"}]
    tl = build_timeline([entry, entry], [0.25, 0.25], [timings, timings])
    a, b = tl.slides
    assert a.camera_end <= b.voice_start
    assert a.state_times == sorted(set(a.state_times))
    assert a.state_times[-1] <= a.voice_start + 0.25
    assert tl.captions[0].end <= b.start


# ---------- scenes (animated slides) ----------

def _scene(design="command", n_cards=2):
    cards = [{"title": f"Step {k}", "body": f"/plugin install thing{k}"} for k in range(n_cards)]
    secs = [
        {"design": "cover", "heading": "T", "narration": "x"},
        {"design": design, "heading": "H", "cards": cards, "narration": "first run the plugin install then thing1 too"},
    ]
    return build_states(secs, "T")


def test_scene_slide_gets_motion_pictures_for_every_card():
    from render.states import SCENE_DESIGNS

    states, entries, _ = _scene("command", 2)
    steps, _gap = SCENE_DESIGNS["command"]
    e = entries[1]
    assert len(e.states) == 1 + 2 * steps  # empty, then `steps` pictures per card
    reveals = [states[i].reveal for i in e.states]
    assert reveals[0] == 0 and reveals[-1] == 2 and reveals == sorted(reveals)
    assert 0 < reveals[1] < 1 and reveals[steps] == 1  # card 0 arrives gradually, then is whole


def test_scene_pictures_are_hard_cuts_and_animate_after_the_voice_trigger():
    states, entries, _ = _scene("flow", 3)
    e = entries[1]
    assert e.reveals[0] == {"start": True}
    assert all(r.get("cut") for r in e.reveals[1:])
    assert "words" in e.reveals[1] and "after" in e.reveals[2]


def test_scene_timeline_times_never_go_backwards_and_cuts_are_flagged():
    states, entries, _ = _scene("command", 3)
    words = [{"t": 0.2 * i, "d": 0.15, "w": w} for i, w in enumerate("first run the plugin install then thing1 thing2 too".split())]
    tl = build_timeline(entries, [1.0, 2.0], [[], words])
    times = tl.slides[1].state_times
    assert times == sorted(times)
    cuts = tl.slides[1].cuts
    assert len(cuts) == len(times) and cuts[0] is False and all(cuts[1:])


def test_other_designs_are_unchanged():
    states, entries, _ = _scene("cards", 2)
    assert len(entries[1].states) == 3  # empty, card 1, card 2: the old fade-in behaviour
    assert not any(r.get("cut") for r in entries[1].reveals)


def test_a_card_the_voice_mentions_late_does_not_hold_back_the_next_one():
    words = [{"t": 2.0, "d": 0.2, "w": "checks"}, {"t": 3.0, "d": 0.2, "w": "style"}]
    reveals = [{"start": True},
               {"card": 0, "words": ["style"]},      # only said after the next card's word
               {"card": 1, "words": ["checks"]}]
    t = reveal_times(reveals, words, 0.0, 4.0)
    assert t[2] == pytest.approx(1.85, abs=0.01)    # "checks" at 2.0 minus the 0.15 lead
    assert t[1] < t[2]                              # the overtaken card shows just before it, not at 'style'


def test_animation_steps_are_not_pulled_around_by_the_late_reveal_guard():
    cards = [{"title": f"c{k}", "body": f"word{k}"} for k in range(4)]
    secs = [{"design": "cover", "heading": "T", "narration": "x"},
            {"design": "flow", "heading": "H", "cards": cards, "narration": "word0 word1 word2 word3"}]
    states, entries, _ = build_states(secs, "T")
    e = entries[1]
    words = [{"t": 0.5 * (k + 1), "d": 0.3, "w": f"word{k}"} for k in range(4)]
    tl = build_timeline([entries[0], e], [1.0, 3.0], [[], words])
    s = tl.slides[1]
    step_gaps = [b - a for a, b, r in zip(s.state_times[1:], s.state_times[2:], e.reveals[2:]) if "after" in r]
    assert step_gaps and all(g == pytest.approx(step_gaps[0], abs=1e-6) for g in step_gaps)  # evenly spaced, not squeezed


# ---------- the camera and spotlight on scene slides ----------

def _crop(x, y, z):
    half = 1 / (2 * z)
    return x - half, 1 - (x + half), y - half, 1 - (y + half)   # how much is cropped off left, right, top, bottom


def test_without_the_camera_explained_cards_stay_faded_instead_of_flashing_back():
    from render.config import FOCUS_DIM
    from render.video import dim_at
    starts = [2.0, 6.0]
    for t in (8.0, 12.0, 20.0):
        assert dim_at(t, 0, starts, 30.0) == pytest.approx(FOCUS_DIM)


def test_scene_camera_is_off_by_default_so_the_picture_stays_still():
    from render.video import camera_at
    for t in (0.0, 3.0, 9.0):
        assert camera_at(t, 0.0, 12.0, 1, [(2.0, (0.8, 0.3))]) == (0.5, 0.5, 1.0)


def test_camera_without_cards_is_the_old_slow_push_in():
    from render.config import ZOOM
    from render.video import camera_at
    cx, cy, z = camera_at(10.0, 0.0, 10.0, 1, [])
    assert z == pytest.approx(1 + ZOOM) and cy == 0.5 and cx > 0.5
    assert camera_at(0.0, 0.0, 10.0, -1, []) == (0.5, 0.5, 1.0)


def test_camera_glides_to_each_card_holds_then_pulls_back(monkeypatch):
    import render.video as _v
    monkeypatch.setattr(_v, "FOCUS_CAMERA", True)
    from render.config import FOCUS_HOLD, FOCUS_MOVE, FOCUS_ZOOM
    from render.video import camera_at
    focus = [(2.0, (0.75, 0.3)), (6.0, (0.75, 0.7))]
    end = 14.0
    assert camera_at(0.5, 0.0, end, 1, focus) == (0.5, 0.5, 1.0)              # starts on the whole slide
    x1, y1, z = camera_at(3.5, 0.0, end, 1, focus)                             # settled on card 1 (right side)
    assert z == pytest.approx(1 + FOCUS_ZOOM) and x1 > 0.5 and y1 == 0.5       # leans sideways only
    x2, y2, _ = camera_at(6.0 + FOCUS_MOVE + 0.1, 0.0, end, 1, focus)          # settled on card 2
    assert x2 == pytest.approx(x1) and y2 == 0.5
    focus2 = [(2.0, (0.75, 0.5)), (6.0, (0.25, 0.5))]                          # a card on the other side: the camera really moves
    left = camera_at(6.0 + FOCUS_MOVE + 0.1, 0.0, end, 1, focus2)[0]
    mid = camera_at(5.9 + FOCUS_MOVE / 2, 0.0, end, 1, focus2)[0]
    assert left < mid < x1
    x, y, z = camera_at(6.0 + FOCUS_HOLD + FOCUS_MOVE + 0.1, 0.0, end, 1, focus)  # pulled back to the whole slide
    assert (x, y) == pytest.approx((0.5, 0.5)) and z < 1 + FOCUS_ZOOM


def test_camera_never_crops_more_than_the_edge_rule_allows(monkeypatch):
    import render.video as _v
    monkeypatch.setattr(_v, "FOCUS_CAMERA", True)
    from render.config import FOCUS_EDGE
    from render.video import camera_at
    for t in (0.5, 1.5, 3.0, 8.0):
        for target in ((0.99, 0.01), (0.01, 0.99), (0.5, 0.5)):
            x, y, z = camera_at(t, 0.0, 12.0, 1, [(1.0, target)])
            assert all(-1e-9 <= edge <= FOCUS_EDGE + 1e-9 for edge in _crop(x, y, z))


def test_a_card_fades_after_it_is_explained_and_everything_returns_at_the_pull_back(monkeypatch):
    import render.video as _v
    monkeypatch.setattr(_v, "FOCUS_CAMERA", True)
    from render.config import FOCUS_DIM, FOCUS_HOLD
    from render.video import dim_at
    starts = [2.0, 6.0, 9.0]
    end = 30.0
    assert dim_at(1.0, 0, starts, end) == 0                                    # not there yet
    assert dim_at(4.0, 0, starts, end) == 0                                    # being explained: full strength
    assert dim_at(7.0, 0, starts, end) == pytest.approx(FOCUS_DIM)             # card 2 is being explained: card 1 faded
    assert dim_at(7.0, 1, starts, end) == 0
    assert dim_at(10.0, 2, starts, end) == 0                                   # the last card is never faded
    assert dim_at(9.0 + FOCUS_HOLD + 1.0, 0, starts, end) == pytest.approx(0)  # camera pulled back: all at full strength


def test_scene_timeline_lists_when_the_camera_should_visit_each_card():
    states, entries, _ = _scene("flow", 3)
    words = [{"t": 0.3 * i, "d": 0.2, "w": w} for i, w in enumerate("one slash command two reviews changes three drafts message".split())]
    tl = build_timeline(entries, [1.0, 4.0], [[], words])
    cards = tl.slides[1].focus_cards
    assert [k for k, _ in cards] == [0, 1, 2] and [t for _, t in cards] == sorted(t for _, t in cards)
    assert tl.slides[0].focus_cards == []


def test_picture_crop_box_is_never_outside_the_picture():
    from render.video import Picture

    class Img:
        width, height = 3840, 2160
        got = None

        def resize(self, size, box):
            Img.got = box
            return None

    pic = Picture(["x"], [0.0], 0.0, 12.0, 1, None, [(1.0, (0.95, 0.001, 0.04, 0.04))])
    for t in (0.5, 1.0, 2.0, 5.0, 11.0):
        pic._camera(Img(), t, (1920, 1080))
        x0, y0, x1, y1 = Img.got
        assert x0 >= 0 and y0 >= 0 and x1 <= Img.width and y1 <= Img.height
