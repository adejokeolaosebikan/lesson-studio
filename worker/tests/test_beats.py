from render import beats as bv
from render.states import build_states
from render.timeline import build_timeline

CARDS = [{"title": "Without", "body": "drift"}, {"title": "With", "body": "match"}]
NARR = "Here is the problem. Without it, messages drift. With it, they match."
BEATS = [{"say": "Here is the problem."}, {"say": "Without it, messages drift.", "show": 1}, {"say": "With it, they match.", "show": 2}]


def slide(**kw):
    return {"design": "compare", "heading": "H", "narration": NARR, "cards": CARDS, "beats": BEATS, **kw}


def test_usable_accepts_good_beats_and_numbers_cards_from_zero():
    out = bv.usable(slide(), 1)
    assert [b["show"] for b in out] == [None, 0, 1]


def test_usable_rejects_anything_that_does_not_add_up():
    assert bv.usable(slide(narration=NARR + " More."), 1) is None          # words differ
    assert bv.usable(slide(), 0) is None                                    # the cover never builds up
    assert bv.usable(slide(design="bullets"), 1) is None                    # not a scene design
    assert bv.usable(slide(beats=BEATS[:2]), 1) is None                     # a card is never introduced
    assert bv.usable(slide(beats=[BEATS[0], {**BEATS[1], "show": 2}, {**BEATS[2], "show": 1}]), 1) is None  # out of order
    assert bv.usable(slide(beats=[{"say": "", "show": 1}]), 1) is None
    assert bv.usable({k: v for k, v in slide().items() if k != "beats"}, 1) is None


def test_card_starts_are_the_beat_starts_on_one_clock():
    b = bv.usable(slide(), 1)
    starts = bv.starts_of([1.0, 2.0, 1.5])
    assert starts == [0.0, 1.0 + bv.GAP, 3.0 + 2 * bv.GAP]
    assert bv.card_times(b, starts) == {0: starts[1], 1: starts[2]}
    merged = bv.merge_words([[{"t": 0.1, "d": 0.2, "w": "a"}], [{"t": 0.1, "d": 0.2, "w": "b"}]], [0.0, 5.0])
    assert [w["t"] for w in merged] == [0.1, 5.1]


def test_cards_appear_at_their_sentence_not_at_a_matching_word():
    secs = [{"design": "cover", "heading": "T", "points": ["x"], "narration": "Hi."}, slide()]
    _, entries, _ = build_states(secs, "T")
    starts = bv.starts_of([1.0, 2.0, 1.5])
    cards = bv.card_times(bv.usable(secs[1], 1), starts)
    # the voice says the key words much later than the sentences start: beats must not care
    words = [{"t": 4.0 + i * 0.1, "d": 0.1, "w": w} for i, w in enumerate(["without", "with"])]
    tl = build_timeline(entries, [1.0, 5.2], [[{"t": 0, "d": 1, "w": "Hi"}], words], [None, cards])
    s = tl.slides[1]
    firsts = [t for t, r in zip(s.state_times, entries[1].reveals) if "card" in r]
    assert abs(firsts[0] - (s.voice_start + cards[0] + bv.LAG)) < 1e-6
    assert abs(firsts[1] - (s.voice_start + cards[1] + bv.LAG)) < 1e-6


def test_without_beats_timing_is_unchanged():
    secs = [{"design": "cover", "heading": "T", "points": ["x"], "narration": "Hi."}, slide()]
    _, entries, _ = build_states(secs, "T")
    words = [{"t": 1.0, "d": 0.2, "w": "without"}, {"t": 3.0, "d": 0.2, "w": "with"}]
    a = build_timeline(entries, [1.0, 5.0], [[{"t": 0, "d": 1, "w": "Hi"}], words])
    b = build_timeline(entries, [1.0, 5.0], [[{"t": 0, "d": 1, "w": "Hi"}], words], [None, None])
    assert a.slides[1].state_times == b.slides[1].state_times


def test_narrate_records_each_beat_and_joins_them(monkeypatch):
    from render import pipeline
    calls = []

    def fake_speak(texts, voices, rate, paths, on_slide):
        calls.append((texts, paths))
        for i in range(len(paths)):
            on_slide(i, len(paths))
        return voices[0], [[{"t": 0.0, "d": 0.3, "w": t.split()[0]}] for t in texts]

    joined = []
    monkeypatch.setattr(pipeline, "speak_all", fake_speak)
    monkeypatch.setattr(pipeline, "duration", lambda p: 1.0)
    monkeypatch.setattr(bv, "join", lambda clips, out: joined.append((clips, out)))
    secs = [{"design": "cover", "heading": "T", "points": ["x"], "narration": "Hi."}, slide()]
    done = []
    beat_out = {}
    speakers, timings = pipeline.narrate(secs, "kokoro:af_heart", "+0%", ["v1.mp3", "v2.mp3"], {},
                                         lambda i, n: done.append(i), beat_out=beat_out)
    assert calls[0][0] == ["Hi.", "Here is the problem.", "Without it, messages drift.", "With it, they match."]
    assert calls[0][1] == ["v1.mp3", "v2_b1.mp3", "v2_b2.mp3", "v2_b3.mp3"]
    assert joined == [(["v2_b1.mp3", "v2_b2.mp3", "v2_b3.mp3"], "v2.mp3")]
    step = 1.0 + bv.GAP
    assert beat_out == {1: {0: step, 1: 2 * step}}
    assert [w["t"] for w in timings[1]] == [0.0, step, 2 * step]
    assert done == [0, 1]
    assert speakers == ["kokoro:af_heart"] * 2


def test_narrate_without_beat_out_keeps_one_recording_per_slide(monkeypatch):
    from render import pipeline
    calls = []
    monkeypatch.setattr(pipeline, "speak_all", lambda texts, v, r, paths, on_slide: (calls.append(texts) or (v[0], [[{"w": "x"}] for _ in texts])))
    pipeline.narrate([{"narration": "a"}, slide()], "kokoro:af_heart", "+0%", ["a.mp3", "b.mp3"], {}, lambda *a: None)
    assert calls == [["a", NARR]]


def test_join_makes_one_file_as_long_as_the_clips_plus_breaths(tmp_path):
    import subprocess

    from render.voice import FFMPEG, duration
    clips = []
    for n, secs in enumerate([1.0, 2.0, 0.5]):
        p = str(tmp_path / f"c{n}.mp3")
        subprocess.run([FFMPEG, "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"sine=frequency=440:duration={secs}", p], check=True)
        clips.append(p)
    out = str(tmp_path / "out.mp3")
    bv.join(clips, out)
    expected = sum(duration(c) for c in clips) + 2 * bv.GAP
    assert abs(duration(out) - expected) < 0.15
    # and the offsets used for card times match the real file
    assert abs(bv.starts_of([duration(c) for c in clips])[2] + duration(clips[2]) - duration(out)) < 0.15
    bv.join(clips[:1], str(tmp_path / "one.mp3"))
    assert abs(duration(str(tmp_path / "one.mp3")) - duration(clips[0])) < 0.15
