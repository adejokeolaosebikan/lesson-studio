"""Regenerate the short, static audio samples used by the voice picker."""
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from .onnx_voice import record
from .voice import FFMPEG

VOICE_IDS = {
    "qwen_ryan", "qwen_aiden", "qwen_vivian", "qwen_serena", "qwen_uncle_fu", "qwen_dylan", "qwen_eric", "qwen_ono_anna", "qwen_sohee",
    "af_heart", "am_michael", "af_bella", "am_fenrir", "af_sarah", "am_puck", "bf_emma", "bm_george"}

SAMPLE = "Let's review a shared draft. Choose one sentence and suggest a change that makes it clearer."
ROOT = Path(__file__).resolve().parents[2] / "web/public/voices"


def measure(path: Path) -> tuple[float, float]:
    result = subprocess.run([
        FFMPEG, "-nostats", "-i", str(path), "-af", "loudnorm=print_format=json", "-f", "null", "-",
    ], capture_output=True, text=True, check=True, timeout=30)
    stats, _ = json.JSONDecoder().raw_decode(result.stderr[result.stderr.rindex("{"):])
    return float(stats["input_i"]), float(stats["input_tp"])


def master(wav: Path, voice: str):
    # One constant trim across the sample preserves differences in delivery.
    loudness, _ = measure(wav)
    subprocess.run([
        FFMPEG, "-loglevel", "error", "-y", "-i", str(wav),
        "-af", f"volume={-20 - loudness}dB,alimiter=limit=0.78:level=0:latency=1",
        "-ar", "24000", "-b:a", "64k", str(ROOT / f"{voice}.mp3"),
    ], check=True, timeout=30)


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as tmp:
        wav = Path(tmp) / "voice.wav"
        for voice in sorted(VOICE_IDS):
            if voice.startswith("qwen_"):
                from .qwen import synthesize
                synthesize(SAMPLE, voice, wav)
            else:
                record(SAMPLE, voice, .9, wav)
            master(wav, voice)


if __name__ == "__main__":
    main()
