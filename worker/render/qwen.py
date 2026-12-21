"""Local CustomVoice, optional personal voice and isolated forced alignment."""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
from functools import lru_cache
from pathlib import Path

from . import own_voice

ROOT = Path(os.getenv("STUDIO_MODELS") or Path.home() / ".lesson-studio/models")
MODELS = {
    "qwen-tts": ("Qwen3-TTS-12Hz-0.6B-CustomVoice", "85e237c12c027371202489a0ec509ded67b5e4b5"),
    "qwen-align": ("Qwen3-ForcedAligner-0.6B", "c7cbfc2048c462b0d63a45797104fc9db3ad62b7"),
    "qwen-base": ("Qwen3-TTS-12Hz-0.6B-Base", "5d83992436eae1d760afd27aff78a71d676296fc"),
}


@lru_cache(maxsize=1)
def engine(kind: str):
    path = ROOT / kind
    if not (path / "model.safetensors").is_file():
        raise ValueError(f"Install {kind} on the worker first, or choose a Kokoro voice.")
    import torch
    from qwen_tts import Qwen3TTSModel

    torch.set_num_threads(min(6, os.cpu_count() or 1))
    return Qwen3TTSModel.from_pretrained(
        str(path), device_map="cpu", dtype=torch.float32, attn_implementation="sdpa", local_files_only=True,
    )


def chunks(text: str):
    # Keep short sentences together, limiting context and runaway generations.
    part = ""
    for sentence in re.split(r"(?<=[.!?])\s+", text.strip()):
        if part and len(part + sentence) >= 300:
            yield part
            part = ""
        while len(sentence) > 300:
            at = sentence.rfind(" ", 0, 301)
            if at <= 0:
                raise ValueError("Split long strings into spoken words before generating the voice.")
            yield sentence[:at]
            sentence = sentence[at:].strip()
        part = (part + " " + sentence).strip()
    if part:
        yield part


def synthesize(text: str, speaker: str, target: Path, reference: str | None = None):
    import numpy as np
    import soundfile as sf
    import torch

    model = engine("qwen-base" if reference else "qwen-tts")
    torch.manual_seed(42)
    parts = []
    for paragraph in chunks(text):
        args = dict(text=paragraph, language="English", max_new_tokens=1200)
        if reference:
            waves, rate = model.generate_voice_clone(**args, ref_audio=reference, x_vector_only_mode=True)
        else:
            waves, rate = model.generate_custom_voice(**args, speaker=speaker.removeprefix("qwen_"))
        if rate != 24000 or not len(waves[0]) or len(waves[0]) >= rate * 95 or not np.isfinite(waves[0]).all():
            raise ValueError("Qwen could not finish this passage. Split the narration and try again.")
        parts.append(waves[0])
    if not parts or sum(map(len, parts)) > 180 * 24000:
        raise ValueError("Use up to three minutes of speech per scene.")
    sf.write(target, np.concatenate(parts), 24000, subtype="PCM_16")


def align(items: list[tuple[str, str]]) -> list[list[dict]]:
    # qwen-asr and qwen-tts pin incompatible Transformers versions.
    python = os.getenv("QWEN_ALIGN_PYTHON")
    if not python:
        return [own_voice.timings_for(path, text) for path, text in items]
    with tempfile.TemporaryDirectory() as folder:
        output = Path(folder) / "times.json"
        # Exclude the script directory so render/requests.py cannot shadow the HTTP package.
        proc = subprocess.run(
            [python, "-P", str(Path(__file__).with_name("align.py")), str(ROOT / "qwen-align"), str(output)],
            input=json.dumps(items), text=True, capture_output=True, timeout=240,
            env={**os.environ, "HF_HUB_OFFLINE": "1"},
        )
        if proc.returncode:
            raise ValueError("Qwen alignment failed. Check the aligner environment and model installation.")
        return json.loads(output.read_text())


if __name__ == "__main__":
    import sys
    from huggingface_hub import snapshot_download

    for name, (repo, revision) in MODELS.items():
        if name != "qwen-base" or "--personal" in sys.argv:
            snapshot_download("Qwen/" + repo, revision=revision, local_dir=ROOT / name)
