"""The worker's connection to Supabase: the database (jobs, lessons, videos) and the file storage (the finished MP4).

It uses the secret `service_role` key, which bypasses the row-level rules, because the worker acts as the server, not as
any one user. That key must stay on this machine (worker/.env) and never go into the web app or the browser.
Plain HTTP requests only; every method raises StoreError with a readable message when Supabase refuses.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import httpx


class StoreError(RuntimeError):
    """Supabase refused or couldn't be reached."""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class SupabaseStore:
    def __init__(self, url: str, service_key: str, timeout: float = 30.0, transport: httpx.BaseTransport | None = None):
        headers = {"apikey": service_key}
        # The older service_role key is a JWT and is also sent as the login token. The newer "sb_secret_..." keys are not JWTs
        # and must go in the apikey header only (Supabase turns them into the right role itself).
        if not service_key.startswith("sb_"):
            headers["Authorization"] = f"Bearer {service_key}"
        base = url.rstrip("/")
        self._rest = httpx.Client(base_url=f"{base}/rest/v1", headers=headers, timeout=timeout, transport=transport)
        self._storage = httpx.Client(base_url=f"{base}/storage/v1", headers=headers, timeout=120.0, transport=transport)

    # ---------- plumbing ----------

    def _call(self, method: str, path: str, *, params: dict | None = None, json: object | None = None, returning: bool = False) -> list[dict]:
        headers = {"Prefer": "return=representation"} if returning else {}
        try:
            r = self._rest.request(method, path, params=params, json=json, headers=headers)
        except httpx.HTTPError as e:
            raise StoreError(f"Couldn't reach Supabase: {e}") from e
        if r.status_code >= 400:
            raise StoreError(f"Supabase said {r.status_code} for {method} {path}: {r.text[:300]}")
        if returning and r.content:
            return r.json()
        return []

    # ---------- jobs ----------

    def claim_next_job(self) -> dict | None:
        """Take the oldest queued video job, or None. The update only succeeds if the job is still queued, so two workers
        can never both take it."""
        rows = self._call("GET", "/jobs", params={"kind": "eq.video", "state": "eq.queued", "order": "created_at.asc", "limit": "1"}, returning=True)
        if not rows:
            return None
        job = rows[0]
        claimed = self._call(
            "PATCH", "/jobs", params={"id": f"eq.{job['id']}", "state": "eq.queued"},
            json={"state": "working", "attempts": (job.get("attempts") or 0) + 1, "progress": 0, "message": "Starting", "updated_at": _now()},
            returning=True,
        )
        return claimed[0] if claimed else None

    def update_job(self, job_id: str, **fields: object) -> None:
        self._call("PATCH", "/jobs", params={"id": f"eq.{job_id}"}, json={**fields, "updated_at": _now()})

    def fail_stale_jobs(self, older_than_sec: int) -> int:
        """Jobs left 'working' by a worker that stopped (window closed, PC restarted) are marked failed so nobody waits on them."""
        cutoff = (datetime.now(timezone.utc) - timedelta(seconds=older_than_sec)).isoformat()
        rows = self._call(
            "PATCH", "/jobs", params={"kind": "eq.video", "state": "eq.working", "updated_at": f"lt.{cutoff}"},
            json={"state": "error", "message": "The video maker stopped before this finished.", "updated_at": _now()}, returning=True,
        )
        return len(rows)

    # ---------- lessons, videos, usage ----------

    def get_lesson(self, lesson_id: str) -> dict | None:
        rows = self._call("GET", "/lessons", params={"id": f"eq.{lesson_id}", "limit": "1"}, returning=True)
        return rows[0] if rows else None

    def get_template(self, template_id: str) -> dict | None:
        rows = self._call("GET", "/templates", params={"id": f"eq.{template_id}", "limit": "1"}, returning=True)
        return rows[0] if rows else None

    def set_stage(self, lesson_id: str, stage: str) -> None:
        self._call("PATCH", "/lessons", params={"id": f"eq.{lesson_id}"}, json={"stage": stage})

    def insert_video(
        self, lesson_id: str, owner_id: str, storage_path: str, seconds: float, voice: str, captions: bool, plan_rev: int | None = None,
    ) -> str:
        row = {"lesson_id": lesson_id, "owner_id": owner_id, "storage_path": storage_path, "seconds": seconds, "voice": voice, "captions": captions}
        if plan_rev is not None:  # which version of the slides this video was made from (see migration 0007)
            row["plan_rev"] = plan_rev
        rows = self._call("POST", "/videos", returning=True, json=row)
        return rows[0]["id"]

    def insert_usage(self, user_id: str, video_id: str) -> None:
        self._call("POST", "/usage_events", json={"user_id": user_id, "kind": "video", "video_id": video_id, "counted": True})

    # ---------- activity log (what the lesson page shows) ----------

    def start_event(self, lesson_id: str, step: str, label: str) -> str | None:
        rows = self._call("POST", "/lesson_events", json={"lesson_id": lesson_id, "step": step, "label": label, "state": "working"}, returning=True)
        return rows[0]["id"] if rows else None

    def update_event(self, event_id: str | None, state: str, message: str) -> None:
        if not event_id:
            return
        fields: dict = {"state": state, "message": message}
        if state != "working":
            fields["finished_at"] = _now()
        self._call("PATCH", "/lesson_events", params={"id": f"eq.{event_id}"}, json=fields)

    # ---------- files ----------

    def download_slide_image(self, path: str) -> bytes | None:
        """A picture from the private `slide-images` bucket (<user id>/<lesson id>/<file>), or None if it isn't there."""
        try:
            r = self._storage.get(f"/object/slide-images/{path}")
        except httpx.HTTPError as e:
            raise StoreError(f"Couldn't download a slide picture: {e}") from e
        return r.content if r.status_code == 200 else None

    def download_slide_voice(self, path: str) -> bytes | None:
        """A person's own recording from the private `slide-voice` bucket (<user id>/<lesson id>/<file>), or None if it isn't there."""
        try:
            r = self._storage.get(f"/object/slide-voice/{path}")
        except httpx.HTTPError as e:
            raise StoreError(f"Couldn't download a recording: {e}") from e
        return r.content if r.status_code == 200 else None

    def upload_video(self, storage_path: str, file_path: str) -> None:
        """Saves the MP4 in the private `videos` bucket at storage_path (<user id>/<lesson id>/<job id>.mp4)."""
        with open(file_path, "rb") as f:
            data = f.read()
        try:
            r = self._storage.post(f"/object/videos/{storage_path}", content=data, headers={"Content-Type": "video/mp4", "x-upsert": "true"})
        except httpx.HTTPError as e:
            raise StoreError(f"Couldn't upload the video: {e}") from e
        if r.status_code >= 400:
            raise StoreError(f"Supabase storage said {r.status_code}: {r.text[:300]}")
