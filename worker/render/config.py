"""Numbers that shape the video. Ported from the old pipeline (scripts/render_v2.py).

PRE, LEAD, PAUSE and OUTRO must match web/lib/timing.ts: the app's length meter uses the same values to predict how long
the video will be. tests/test_parity.py fails if the two drift apart.
"""
import os

W, H, FPS = 1920, 1080, 30

PRE = 1.2      # seconds on the first slide before the voice starts
LEAD = 0.35    # seconds into each later slide before its voice starts
PAUSE = 0.4    # seconds after each slide's voice
OUTRO = 3.2    # closing card

FADE = 0.30     # slide-to-slide crossfade
REVEAL = 0.35  # a card fading in
ZOOM = 0.035   # slow camera push-in over a slide

INK = (17, 17, 17)
CAPTION_HILITE = (255, 96, 96)

# Speaking pace -> how edge-tts is asked to speak. Matches SPEEDS in web/lib/timing.ts.
SPEED_RATES = {"slower": "-10%", "normal": "+0%", "faster": "+10%"}
DEFAULT_VOICE = "google:en-US-Neural2-F"
HEART = "kokoro:af_heart"
# If a voice fails anywhere in the video, the whole video is redone with the next one (a video never mixes voices).
VOICE_FALLBACKS = ["en-US-EmmaMultilingualNeural", "en-US-JennyNeural", "en-US-GuyNeural"]


def voice_chain(voice: str) -> list[str]:
    """Keep new lessons within the two advertised providers. Preserve older lessons' backups."""
    if voice == DEFAULT_VOICE:
        return [voice, HEART]
    if voice == HEART:
        return [voice]
    chain = [voice]
    for v in VOICE_FALLBACKS:
        if v not in chain:
            chain.append(v)
    return chain


CRF = 21  # video quality: lower is sharper and bigger. 21 keeps small text crisp at a modest file size.

# Slides are photographed at twice the video size, then cropped and scaled down, so the slow camera push stays sharp.
SHOT_SCALE = 2


def caption_font_path() -> str:
    """The font for captions. CAPTION_FONT overrides; otherwise a bold font that ships with the system."""
    candidates = [
        os.environ.get("CAPTION_FONT", ""),
        r"C:\Windows\Fonts\seguisb.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]
    for c in candidates:
        if c and os.path.exists(c):
            return c
    raise RuntimeError("No caption font found. Set CAPTION_FONT to the path of a .ttf font file.")
# Scene slides: the camera glides to the card being explained (see video.camera_at).
FOCUS_ZOOM = 0.06   # how far it pushes in on a card
FOCUS_MOVE = 0.9    # seconds a glide from one card to the next takes
FOCUS_HOLD = 2.5    # seconds after the last card before the camera pulls back to the whole slide
FOCUS_EDGE = 0.05   # the camera never crops more than this much off any edge: the slides keep their text about 6% from the edge
FOCUS_DIM = 0.6     # how far a card that has been explained fades towards the background while the next one is explained
FOCUS_CAMERA = False  # off: the owner found the whole picture moving distracting; the spotlight alone shows which card is being explained
