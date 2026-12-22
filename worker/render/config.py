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
# Fola (Google): the premium voice, chosen as the default. It needs a Google key and falls back to Heart. Matches DEFAULTS in web/lib/timing.ts.
DEFAULT_VOICE = "gemini:Fola"
# If a voice fails anywhere in the video, the whole video is redone with the next one (a video never mixes voices).
VOICE_FALLBACKS = ["en-US-EmmaMultilingualNeural", "en-US-JennyNeural", "en-US-GuyNeural"]


def voice_chain(voice: str) -> list[str]:
    """The chosen voice, then its backups, without repeats. A Kokoro or Google voice falls back first to a voice of the same gender (Fola to Heart)."""
    from . import gemini_voice, kokoro_voice  # imported here so config stays light

    same_gender: list[str] = []
    if kokoro_voice.is_kokoro(voice) and kokoro_voice.voice_name(voice) in kokoro_voice.VOICES:
        same_gender = [kokoro_voice.VOICES[kokoro_voice.voice_name(voice)]]
    elif gemini_voice.is_gemini(voice) and gemini_voice.voice_name(voice) in gemini_voice.VOICES:
        same_gender = [gemini_voice.VOICES[gemini_voice.voice_name(voice)]]
    chain = [voice]
    for v in same_gender + VOICE_FALLBACKS:
        if v not in chain:
            chain.append(v)
    return chain


MUSIC_VOLUME = 0.02


def music_enabled() -> bool:
    """Background music is switched off for now but kept in the code. BACKGROUND_MUSIC=1 brings it back (the website needs
    NEXT_PUBLIC_BACKGROUND_MUSIC=1 too, so that people can turn it off per lesson)."""
    return os.getenv("BACKGROUND_MUSIC") == "1"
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
