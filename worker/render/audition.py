"""Single-use child of the authenticated preview endpoint."""
import base64
import json
import sys
from pathlib import Path

from .tracks import render

if __name__ == "__main__":
    request = json.load(sys.stdin)
    clip = request.get("clip")
    render([request["scene"]], request["speaker"], request["speed"], [str(Path(sys.argv[1]) / "preview.wav")],
           lambda _: base64.b64decode(clip) if clip else None, lambda *_: None, audition=True)
