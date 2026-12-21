"""Optional preview service. Run separately from the Cloud Run job, one request at a time."""
import os
import tempfile
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from . import own_voice
from .pipeline import record_tracks
from .requests import verified
from .store import SupabaseStore


def preview(data, directory, fetch):
    sections = [data["scene"]]
    paths = [str(Path(directory) / "preview.mp3")]
    own = own_voice.prepare(sections, fetch, paths)
    _, _, _, recordings, _ = record_tracks(sections, data["speaker"], data["speed"], paths, own, fetch, lambda *_: None)
    return Path(recordings[0]).read_bytes()


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        import json
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if self.path != "/" or not 0 < length <= 250000:
                self.send_error(400)
                return
            data = verified(json.loads(self.rfile.read(length)), "audition", os.environ["RENDER_TOKEN"])
            if abs(time.time() - data["issued"]) > 90:
                self.send_error(403)
                return
            store = SupabaseStore(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
            with tempfile.TemporaryDirectory() as folder:
                audio = preview(data, folder, lambda key: store.download_slide_voice(key) if key.startswith(data["folder"]) else None)
        except Exception:
            self.send_error(400)
            return
        self.send_response(200)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Content-Length", str(len(audio)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(audio)


if __name__ == "__main__":
    HTTPServer(("", int(os.getenv("PORT", "8080"))), Handler).serve_forever()
