from types import SimpleNamespace

from render.motion import anchor, schedule
from render.states import State


def animate(labels, line, *, guide=False, speech=5, estimated=False):
    section = dict(cards=[{"title": t} for t in labels], targetLabel=labels[0], travel=.6, offset=.1)
    states = [State(section, i, False, 2, kind="guide" if guide else "map",
                    poses=[f"{i}-start", f"{i}-middle", f"{i}-end"])
              for i in range(1 if guide else len(labels)+1)]
    words = [{"w": w, "t": i*.5} for i, w in enumerate(line.split())]
    return schedule(section, SimpleNamespace(start=3, voice_start=3.35), states, words, speech, estimated)


def test_unique_ordered_anchors_and_seek():
    a = animate(["Salt", "Hot water"], "Stir salt into hot water.")
    assert not a.reason and a.starts[0] < a.starts[1]
    assert a.pose(10) == "2-end"
    assert a.pose(a.starts[0] + .3) == "1-middle"
    assert a.pose(3) == "1-start"
    assert a.pose(10) == "2-end"
    assert anchor("salt", [{"w": "salted", "t": 0}]) is None
    assert anchor("CAFE", [{"w": "café", "t": 0}]) is None


def test_ambiguous_or_reordered_cues_never_fire_at_a_random_match():
    for words in ["Tea coffee tea", "Coffee then tea", "Neither"]:
        a = animate(["Tea", "Coffee"], words)
        assert a.reason and a.starts[1] - a.starts[0] > 2
        assert a.starts[-1] + a.durations[-1] < 8.35
    assert animate(["Tea", "Coffee"], "Tea coffee", speech=.4).pose(4) is None


def test_named_control_needs_a_unique_real_timestamp():
    for line, estimated in [("Save", True), ("Save or save", False), ("Saved", False)]:
        a = animate(["Save"], line, guide=True, estimated=estimated)
        assert a.kind == "classic" and a.reason and not a.paths
    assert animate(["Save"], "Click Save.", guide=True).kind == "guide"


def test_recall_holds_the_answer_until_the_spoken_response():
    section = {"cards": [{"title": "Question"}, {"title": "Answer"}]}
    states = [State(section, i, False, 2, kind="recall", poses=[str(i)]) for i in range(3)]
    slide = SimpleNamespace(start=1, voice_start=1.5)
    words = [{"w": "Which?", "t": .1}, {"w": "Blue.", "t": 3.7}]
    a = schedule(section, slide, states, words, 6, False)
    assert a.starts[1] == 5.2
    assert a.pose(5.19) == "1"
    for line, estimated in [(words, True), (words[:1], False), (words * 2, False)]:
        fallback = schedule(section, slide, states, line, 6, estimated)
        assert fallback.reason and fallback.starts[1] < 5.2


def test_sentence_beats_only_when_order_and_measured_speech_agree():
    section = {"cards": [{"title": "Input"}, {"title": "Output"}]}
    states = [State(section, i, False, 2, kind="terminal", poses=[str(i)]) for i in range(3)]
    slide = SimpleNamespace(start=0, voice_start=.3)
    words = [{"w": "Run.", "t": .1}, {"w": "Read.", "t": 1.4}]
    timed = schedule(section, slide, states, words, 6, False)
    assert timed.reason == "Timed sentence boundaries"
    assert abs(timed.starts[1] - (1.7 - .6 * .42)) < 1e-6
    assert "Even" in schedule(section, slide, states, words, 6, True).reason
    words[0]["w"] = "Output."
    assert "Even" in schedule(section, slide, states, words, 6, False).reason


def test_partial_terminal_cue_uses_speech_and_leaves_space_for_result():
    section = {"cards": [{"title": name} for name in ["Input array", "Call map", "Result"]]}
    states = [State(section, i, False, 2, kind="terminal", poses=[str(i)]) for i in range(4)]
    words = [{"w": "Call", "t": 1.5}, {"w": "map.", "t": 1.9}]
    slide = SimpleNamespace(start=0, voice_start=.4)
    timed = schedule(section, slide, states, words, 9, False)
    assert timed.reason == "Spaced between measured labels"
    assert abs(timed.starts[1] - (1.9 - .6 * .42)) < 1e-6
    assert timed.starts[1] < timed.starts[2] < 9
    assert "Even" in schedule(section, slide, states, words * 2, 9, False).reason


def test_comparison_establishes_context_without_preempting_a_question():
    section = {"cards": [{"title": "Latitude"}, {"title": "Longitude"}]}
    slide = SimpleNamespace(start=0, voice_start=.3)
    words = [{"w": "Coordinates.", "t": 0}, {"w": "Latitude", "t": 5}, {"w": "Longitude", "t": 7}]
    for kind in ("compare", "bars"):
        states = [State(section, i, False, 2, kind=kind, poses=[str(i)]) for i in range(3)]
        context = schedule(section, slide, states, words, 10, False)
        assert 0 <= context.starts[0] < .3
        question = schedule(section, slide, states, [{"w": "Which?", "t": 0}, *words[1:]], 10, False)
        assert question.starts[0] > 5
        assert question.starts[1] == context.starts[1]


def test_distinctive_terms_can_anchor_a_paraphrase_but_repetition_cannot():
    section = {"cards": [{"title": "Input", "body": "Enter a command"},
                         {"title": "Output", "body": "A folder path"}]}
    slide = SimpleNamespace(start=0, voice_start=.3)
    states = [State(section, i, False, 2, kind="terminal", poses=[str(i)]) for i in range(3)]
    words = [{"w": "Type.", "t": 0}, {"w": "Wait.", "t": 1.0}, {"w": "Folder", "t": 4.5},
             {"w": "path.", "t": 5.0}]
    a = schedule(section, slide, states, words, 6, False)
    assert a.reason.startswith("Distinctive")
    assert abs(a.starts[1] - (4.8 - .6 * .42)) < 1e-6
    assert "Even" in schedule(section, slide, states, words, 6, True).reason
    repeated = words + [{"w": "Folder", "t": 5.4}, {"w": "path.", "t": 5.7}]
    assert "Even" in schedule(section, slide, states, repeated, 6, False).reason


def test_short_answer_does_not_move_reveal_into_question():
    slide = SimpleNamespace(start=0, voice_start=.4)
    section = {"cards": [{"title": "Question"}, {"title": "Answer"}]}
    states = [State(section, i, False, 2, kind="recall", poses=[str(i)]) for i in range(3)]
    words = [{"w": "True?", "t": .1}, {"w": "No.", "t": 2.8}]
    a = schedule(section, slide, states, words, 3, False)
    assert abs(a.starts[1] - 3.2) < .001
    assert abs(a.starts[1] + a.durations[1] - 3.4) < .001


def test_repeated_phrases_need_a_unique_passage_or_distinct_opening_statements():
    from render.motion import passage_cues

    def marks(line):
        return [{"w": w, "t": i*.4} for i, w in enumerate(line.split())]

    cards = [{"body": "From here"}, {"body": "to there"}]
    run = marks("From here, to there. Back to there.")
    assert passage_cues("spotlight", cards, run, 6) == [0, .8]
    assert passage_cues("spotlight", cards, run * 2, 6) is None
    sides = [{"title": "North"}, {"title": "South"}]
    spoken = marks("The north side. The south side. North then south.")
    assert passage_cues("compare", sides, spoken, 6) == [0, 3 * .4]
    for line in ["North or south? North. South.", "South. North.", "North and south. South."]:
        assert passage_cues("compare", sides, marks(line), 6) is None


def test_walkthrough_uses_measured_anchors_and_independent_lengths():
    scene = {"tour": {"steps": [{"action":"type"}, {"action":"click"}, {"action":"show"}]},
             "treatment": "walkthrough", "travel": 1.2}
    state = State(scene, None, True, 2, kind="walkthrough", anchors=["", "go", "result"],
                  steps=[["empty", "typed"], ["aim", "click"], ["in", "out"]])
    a = schedule(scene, SimpleNamespace(start=0, voice_start=.35), [state],
                 [{"w":"Go!", "t":5}, {"w":"Result.", "t":5.6}], 8, False)
    assert a.durations[0] == 4.5
    assert .59 < a.durations[1] < .61 and a.durations[2] == 1.2
    assert all(t+d <= u for t,d,u in zip(a.starts, a.durations, a.starts[1:]+[8.35]))
    assert a.pose(8) == "out" and a.pose(.35) == "empty" and a.pose(8) == "out"


def test_walkthrough_refuses_ambiguous_or_invalid_timing():
    import pytest
    state = State({}, None, True, 3, kind="walkthrough", anchors=["", "Save"], steps=[["1"], ["2"]])
    slide = SimpleNamespace(start=1, voice_start=1.35)
    for words,estimated in [([],False), ([{"w":"Save","t":1}],True),
                            ([{"w":"Save","t":.1}],False), ([{"w":"Save","t":2}]*2,False)]:
        assert schedule({},slide,[state],words,4,estimated).kind == "classic"
        with pytest.raises(ValueError, match="Slide 3"):
            schedule({"treatment":"walkthrough"},slide,[state],words,4,estimated)


def test_walkthrough_keeps_one_state_for_a_reframed_card_scene():
    from render.states import build_states
    states, entries, outro = build_states([{"design":"cover"},
        {"design":"cards", "cards":[{},{}], "treatment":"walkthrough"}], "Lesson")
    assert entries[1].states == [1]
    assert states[outro].content["walkthroughEnd"]


def test_walkthrough_trace_tracks_speech_and_respects_the_closing_card():
    from PIL import Image
    from render.config import W, H, PAUSE
    from render.video import render_frame, CAPTION_BAND

    stage = (13, 21, 32)
    white = Image.new("RGB", (W, H), "white")
    shot = SimpleNamespace(start=0, animation=SimpleNamespace(kind="walkthrough"),
                           frame=lambda t, size: Image.new("RGB", size, stage))
    outro = SimpleNamespace(start=6, animation=None, frame=shot.frame)
    slide = SimpleNamespace(voice_start=1, end=5 + PAUSE, waveform=[4] * 8)
    timeline = SimpleNamespace(total=10, slides=[slide], captions=[], walkthrough_end=True)

    for height, painter in [(H, None), (H - CAPTION_BAND, object())]:
        def draw(t):
            return render_frame(t, [shot, outro], timeline, painter, white)
        mid = (W // 2, round(height * .951))
        assert draw(4).getpixel(mid) == (105, 243, 206)  # played
        assert draw(2).getpixel(mid) == (58, 86, 99)  # seek backward
        assert draw(3).getpixel(mid) == (255, 255, 255)  # playhead
        assert draw(7).getpixel(mid) == stage
        assert draw(7).getpixel((1, H - 1)) == stage
    timeline.walkthrough_end = False
    assert draw(7).getpixel((1, H - 1)) == (255, 255, 255)


def test_walkthrough_fills_blank_cues_without_overlapping_explicit_ones():
    section = {"travel": 1.2, "treatment": "walkthrough"}
    state = State(section, None, True, 2, kind="walkthrough", anchors=["", "Press", "", "Done"],
                  steps=[["brief"], ["press"], ["working"], ["done"]])
    words = [{"w": "Press", "t": 2.}, {"w": "Done", "t": 3.}]
    for offset in [-.6, 0, .6]:
        animation = schedule({**section, "offset": offset}, SimpleNamespace(start=2, voice_start=2.35),
                             [state], words, 5, False)
        assert animation.starts[0] >= 2
        assert all(t+d <= u+.0001 for t, d, u in zip(animation.starts, animation.durations,
                                                       animation.starts[1:]+[7.35]))
        assert animation.pose(animation.starts[2]+.25) == "working"
