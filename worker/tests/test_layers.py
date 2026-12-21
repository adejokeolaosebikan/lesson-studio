import numpy as np
from PIL import Image

from render import layers as ly
from render.beats import LAG, card_times, starts_of, usable
from render.states import build_states
from render.timeline import build_timeline

W, H = 400, 200  # a small stand-in for the 3840x2160 photographs


def fake_shot(k: int, colour: str) -> np.ndarray:
    """A page with k cards: card j is a solid red box with a half-see-through dark halo, on a white or black page."""
    page = np.full((H, W, 3), 255 if colour == "white" else 0, dtype=np.float32)
    for j in range(k):
        x = 40 + j * 160
        halo = page[60:140, x - 10:x + 110]
        page[60:140, x - 10:x + 110] = halo * 0.5            # the shadow: dark, half see-through
        page[70:130, x:x + 100] = (200, 30, 30)              # the card itself: solid
    return page.astype(np.uint8)


def test_each_card_becomes_its_own_transparent_layer(tmp_path):
    out = ly.cut_layers(fake_shot, 2, "compare", str(tmp_path / "layer2_"))
    assert len(out) == 2 and all(out)
    a = np.asarray(Image.open(out[0].path))
    # solid card pixel: opaque and the right colour; halo pixel: about half see-through; outside the halo: nothing
    cx, cy = 40 + 50 - out[0].x, 100 - out[0].y
    assert a[cy, cx, 3] == 255 and tuple(a[cy, cx, :3]) == (200, 30, 30)
    hx, hy = 40 - 5 - out[0].x, 65 - out[0].y
    assert 100 < a[hy, hx, 3] < 160
    # the second layer holds only the second card, not the first
    b = np.asarray(Image.open(out[1].path))
    assert out[1].x > out[0].x + 100 and b.shape[1] < 160
    assert out[0].anim == "side-left" and out[1].anim == "side-right"


def test_a_card_that_adds_nothing_gives_no_layer(tmp_path):
    out = ly.cut_layers(lambda k, c: fake_shot(min(k, 1), c), 2, "flow", str(tmp_path / "x_"))
    assert out[0] is not None and out[1] is None


def _slide(tmp_path, times):
    layers = ly.cut_layers(fake_shot, 2, "flow", str(tmp_path / "layer2_"))
    base = tmp_path / "base.png"
    Image.fromarray(fake_shot(0, "white")).save(base)
    return ly.LayerSlide(str(base), layers, times, 0.0, 10.0)


def test_slide_shows_the_page_empty_then_each_card_as_it_arrives(tmp_path):
    s = _slide(tmp_path, [1.0, 4.0])
    size = (W, H)
    assert s.frame(0.9, size).getpixel((90, 100)) == (255, 255, 255)           # nothing yet
    assert s.frame(1.0 + ly.ENTER + 0.05, size).getpixel((90, 100)) == (200, 30, 30)  # card 1 fully in
    assert s.frame(3.9, size).getpixel((90, 100)) == (200, 30, 30)
    # card 2 arriving dims card 1 (the spotlight); fully dimmed it is mostly background
    later = s.frame(4.0 + ly.ENTER + ly.SPOTLIGHT + 0.05, size)
    assert later.getpixel((90, 100))[1] > 100
    assert later.getpixel((250, 100)) == (200, 30, 30)
    assert s.frame(30.0, (200, 100)).size == (200, 100)                        # other sizes work too


def test_card_appears_within_a_frame_of_its_start_time(tmp_path):
    """The automated sync check: scan the frames at 30 a second and find the first one that differs from the empty page."""
    s = _slide(tmp_path, [1.0, 4.0])
    empty = s.frame(0.0, (W, H))
    first = next(n for n in range(300) if s.frame(n / 30, (W, H)).tobytes() != empty.tobytes())
    assert abs(first / 30 - 1.0) <= 2 / 30


def test_layered_slide_cards_start_at_their_sentence_plus_the_lag():
    secs = [{"design": "cover", "heading": "T", "points": ["x"], "narration": "Hi."},
            {"design": "compare", "heading": "H", "narration": "One. Two. Three.",
             "cards": [{"title": "a"}, {"title": "b"}],
             "beats": [{"say": "One."}, {"say": "Two.", "show": 1}, {"say": "Three.", "show": 2}]}]
    _, entries, _ = build_states(secs, "T", {1})
    assert entries[1].layered == 2 and len(entries[1].states) == 1
    starts = starts_of([1.0, 2.0, 1.5])
    cards = card_times(usable(secs[1], 1), starts)
    tl = build_timeline(entries, [1.0, 5.0], [[{"t": 0, "d": 1, "w": "Hi"}], [{"t": 0, "d": 1, "w": "x"}]], [None, cards])
    s = tl.slides[1]
    assert [round(t - s.voice_start, 3) for t in s.layer_times] == [round(cards[0] + LAG, 3), round(cards[1] + LAG, 3)]


def test_without_layered_set_the_old_pictures_are_built():
    secs = [{"design": "cover", "heading": "T", "points": ["x"], "narration": "Hi."},
            {"design": "compare", "heading": "H", "narration": "n", "cards": [{"title": "a"}, {"title": "b"}]}]
    states, entries, _ = build_states(secs, "T")
    assert entries[1].layered == 0 and len(entries[1].states) > 2
