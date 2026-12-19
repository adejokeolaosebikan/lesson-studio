"""Regenerate the short, static audio samples used by the voice picker."""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from .config import SPEED_RATES, VOICE_IDS
from .voice import FFMPEG, record

SAMPLE = "Let's review a shared draft. Choose one sentence and suggest a change that makes it clearer."


def main() -> None:
    root = Path(__file__).resolve().parents[2] / "web/public/voices"
    root.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as tmp:
        wav = Path(tmp) / "voice.wav"
        for voice in sorted(VOICE_IDS):
            if voice.startswith("qwen_"):
                from .qwen import synthesize
                synthesize(SAMPLE, voice, wav)
            else:
                record(SAMPLE, voice, SPEED_RATES["normal"], wav)
            subprocess.run([
                FFMPEG, "-loglevel", "error", "-y", "-i", str(wav),
                "-af", "loudnorm=I=-19:TP=-1.5:LRA=11", "-ar", "24000", "-b:a", "64k", str(root / f"{voice}.mp3"),
            ], check=True)


if __name__ == "__main__":
    main()
