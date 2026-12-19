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
