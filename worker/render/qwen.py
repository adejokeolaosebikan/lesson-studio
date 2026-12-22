"""Optional offline alignment of uploaded recordings only."""
from __future__ import annotations

import json
import os
import subprocess
import tempfile
from pathlib import Path

from . import own_voice

ROOT = Path(os.getenv("STUDIO_MODELS") or Path.home() / ".lesson-studio/models")
def align(items: list[tuple[str, str]]) -> list[list[dict]]:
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
    from huggingface_hub import snapshot_download
    snapshot_download("Qwen/Qwen3-ForcedAligner-0.6B", revision="c7cbfc2048c462b0d63a45797104fc9db3ad62b7",
                      local_dir=ROOT / "qwen-align")
