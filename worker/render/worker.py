r"""The video maker: waits for jobs from the app, makes each video, and reports what it is doing.

Run it with worker\start-worker.bat (or `python -m render.worker`). It keeps running until you close the window.
With `--once` (used by the cloud job) it makes the waiting videos and then exits.
The app writes a job when someone clicks "Make the video"; this program picks it up, so nothing happens if it isn't running.
"""
from __future__ import annotations

import os
import sys
import threading
import time
import traceback
from collections.abc import Callable
from pathlib import Path
from urllib.parse import urlparse

from .images import inline_images
from .requests import edited_plan
from .pipeline import make_video
from .store import StoreError, SupabaseStore

POLL_SECONDS = 3
STALE_JOB_SECONDS = 120
HEARTBEAT_SECONDS = 30  # how often a running job says "still alive", so a long render is never mistaken for a stopped one
CLAIM_ATTEMPTS = 3  # run-once mode: tries to reach the job queue before giving up
REPORT_EVERY = 2.0  # seconds between progress updates, so the database isn't hammered 30 times a second


# ---------- settings ----------

def parse_env(text: str) -> dict[str, str]:
    """KEY=VALUE lines. Blank lines and # comments are ignored; surrounding spaces and quotes are trimmed."""
    out: dict[str, str] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        out[key.strip()] = value.strip().strip('"').strip("'")
    return out


SECRET_FILE_NAME = "worker.env"


def secret_file(home: Path | None = None) -> Path:
    """Where the powerful service key is kept: a plain folder in the user's profile, NOT in OneDrive (which uploads files)."""
    return (home or Path.home()) / ".lesson-studio" / SECRET_FILE_NAME


def load_settings(root: Path | None = None, home: Path | None = None) -> dict[str, str]:
    """Settings, later sources winning: the app's web/.env.local (only the two non-secret values it shares),
    worker/.env (optional, for non-secrets), the secret file in the user's profile, then real environment variables."""
    root = root or Path(__file__).resolve().parents[1]
    settings: dict[str, str] = {}
    web = root.parent / "web" / ".env.local"
    if web.exists():
        shared = parse_env(web.read_text(encoding="utf-8"))
        if shared.get("NEXT_PUBLIC_SUPABASE_URL"):
            settings["SUPABASE_URL"] = shared["NEXT_PUBLIC_SUPABASE_URL"]
        if shared.get("RENDER_TOKEN"):
            settings["RENDER_TOKEN"] = shared["RENDER_TOKEN"]
    for path in (root / ".env", secret_file(home)):
        if path.exists():
            settings.update({k: v for k, v in parse_env(path.read_text(encoding="utf-8")).items() if v})
    for k in ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "RENDER_TOKEN", "APP_URL", "WORK_DIR"):
        if os.environ.get(k):
            settings[k] = os.environ[k]
    return settings


# ---------- errors ----------

def friendly_error(e: Exception) -> str:
    """A message the user can act on. The full technical detail is printed in the worker window, never shown in the app."""
    text = str(e)
    low = text.lower()
    if isinstance(e, ValueError):
        return text  # our own checks, already written for people ("Slide 2 has no voiceover.")
    if "slide page answered" in low or "connect call failed" in low or "net::err_connection" in low:
        return "The video maker couldn't reach the app to draw the slides. Check the app is running, and that APP_URL in worker/.env matches."
    if "kokoro" in low:
        return "Local Kokoro narration failed. Check the selected voice and the model on the video worker."
    if "fonts didn't load" in low:
        return "The slide fonts didn't load, so the video would look wrong. Try again."
    if "executable doesn't exist" in low or "chrome" in low and "launch" in low:
        return "The video maker couldn't start Chrome. Make sure Google Chrome is installed."
    if isinstance(e, StoreError):
        return "The video maker couldn't reach Supabase to save the result. Check the internet connection."
    return "Something went wrong while making the video. The video maker's window has the details."


# ---------- one job ----------

class Reporter:
    """Passes the renderer's progress to the job and the activity log, at most every couple of seconds."""

    def __init__(self, store, job_id: str, event_id: str | None, clock: Callable[[], float] = time.monotonic):
        self.store, self.job_id, self.event_id, self.clock = store, job_id, event_id, clock
        self.last_time = -1e9
        self.last_message = ""

    def __call__(self, stage: str, fraction: float, message: str) -> None:
        now = self.clock()
        if message == self.last_message or now - self.last_time < REPORT_EVERY and fraction < 1:
            return
        self.last_time, self.last_message = now, message
        try:
            self.store.update_job(self.job_id, progress=round(max(0.0, min(1.0, fraction)), 3), message=message)
            self.store.update_event(self.event_id, "working", message)
        except StoreError as e:  # a missed progress update must never stop the video being made
            print(f"  (couldn't report progress: {e})")


class Heartbeat:
    """Touches the job every few seconds while a video is being made, from a background thread.

    Drawing frames can go quiet for minutes. Without this, a second video maker starting up would see a job that has not
    changed for STALE_JOB_SECONDS, assume the first one died, and mark it failed while it is still working."""

    def __init__(self, store, job_id: str, every: float = HEARTBEAT_SECONDS):
        self.store, self.job_id, self.every = store, job_id, every
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name="job-heartbeat", daemon=True)

    def _run(self) -> None:
        while not self._stop.wait(self.every):
            try:
                self.store.update_job(self.job_id)  # no fields: it only refreshes the job's updated_at
            except StoreError:
                pass  # a missed beat is fine; the next one may get through, and it must never stop the video

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread.is_alive():
            self._thread.join(timeout=5)

    def alive(self) -> bool:
        return self._thread.is_alive()


def process_job(
    store, job: dict, *, app_url: str, token: str, work_root: str,
    render: Callable[..., dict] = make_video, log: Callable[[str], None] = print, heartbeat_every: float = HEARTBEAT_SECONDS,
) -> bool:
    """Makes one video. Returns True if it finished. Never raises: a failure is recorded on the job and the log."""
    beat = Heartbeat(store, job["id"], heartbeat_every)
    beat.start()
    try:
        return _process_job(store, job, app_url=app_url, token=token, work_root=work_root, render=render, log=log)
    finally:
        beat.stop()


def _process_job(store, job: dict, *, app_url: str, token: str, work_root: str, render: Callable[..., dict], log: Callable[[str], None]) -> bool:
    job_id, lesson_id, owner_id = job["id"], job["lesson_id"], job["owner_id"]
    event_id: str | None = None

    def fail(message: str) -> bool:
        for call in (lambda: store.update_job(job_id, state="error", message=message), lambda: store.update_event(event_id, "error", message)):
            try:
                call()
            except StoreError as e:
                log(f"  (couldn't record the failure: {e})")
        return False

    try:
        lesson = store.get_lesson(lesson_id)
        if not lesson:
            return fail("That lesson no longer exists.")
        plan = lesson.get("plan") or {}
        if lesson.get("stage") not in ("video", "review", "published") or not plan.get("sections"):
            return fail("This lesson isn't ready for a video (it needs approved slides).")

        log(f"Making a video for \"{lesson.get('title', lesson_id)}\" ({len(plan['sections'])} slides)")
        event_id = store.start_event(lesson_id, "video", "Making the video")
        reporter = Reporter(store, job_id, event_id)
        work_dir = os.path.join(work_root, lesson_id)  # per lesson, so recorded voices are reused if the lesson is re-made

        # The slide template the lesson uses, if any. If it can't be read, the video still gets made in the built-in look.
        theme = None
        template_id = (lesson.get("settings") or {}).get("templateId")
        if template_id:
            try:
                theme = (store.get_template(template_id) or {}).get("theme")
            except StoreError as e:
                log(f"  (couldn't read the slide template, using the built-in look: {e})")

        video_plan = {"title": plan.get("title") or lesson.get("title") or "", "sections": plan["sections"], "settings": lesson.get("settings") or {}}
        if theme:
            video_plan["theme"] = theme
        revision = lesson.get("plan_rev")
        if job.get("edit_request") is not None:
            video_plan = edited_plan(job, token)
            revision = video_plan["revision"]
        else:
            # Discard obsolete voice references. Only actual recordings can override Kokoro.
            video_plan["sections"] = [{k: v for k, v in s.items() if k != "reference"} for s in plan["sections"]]
        source = {**video_plan, "objective": video_plan.get("objective", plan.get("objective", "")), "revision": revision}
        folder = f"{lesson.get('owner_id') or owner_id}/{lesson_id}/"
        video_plan = inline_images(video_plan, lambda path: store.download_slide_image(path), folder=folder)
        result = render(
            video_plan, work_dir, app_url, token, on_progress=reporter,
            fetch_voice=lambda path: store.download_slide_voice(path) if path.startswith(folder) else None,
        )

        store.update_job(job_id, progress=0.98, message="Saving the video")
        storage_path = f"{owner_id}/{lesson_id}/{job_id}.mp4"
        store.upload_video(storage_path, result["mp4"])
        # `plan_rev` is only there once migration 0007 has been run; without it the video is saved as before, just unlabelled.
        video_id = store.insert_video(lesson_id, owner_id, storage_path, result["seconds"], result["voice"], bool(result["captions"]), revision)
        if lesson.get("stage") == "video":  # a lesson that is already further along (review, published) stays where it is
            store.set_stage(lesson_id, "review")  # only after the video is safely stored
        try:
            store.insert_usage(owner_id, video_id)
        except StoreError as e:  # the daily limit counts jobs, so a missed usage row costs nothing
            log(f"  (couldn't record usage: {e})")

        summary = f"Video ready: {result['seconds']} s, {result['bytes'] / 1e6:.1f} MB, voice {result['voice']}, made in {result['took']} s"
        store.update_job(job_id, state="done", progress=1, message=summary, result={
            "video_id": video_id, "seconds": result["seconds"], "source": source,
            **{k: result[k] for k in ("chapters", "speed", "music", "target") if k in result},
        })
        store.update_event(event_id, "done", summary)
        log(f"  {summary}")
        for leftover in ("lesson.mp4", "captions.srt"):  # the video is in storage now; keep only the small voice recordings
            try:
                os.remove(os.path.join(work_dir, leftover))
            except OSError:
                pass
        return True
    except Exception as e:  # noqa: BLE001 - one bad job must not stop the worker
        log("  FAILED:\n" + "".join("    " + ln for ln in traceback.format_exception(e)))
        return fail(friendly_error(e))


# ---------- the loop ----------

def run_forever(store, *, app_url: str, token: str, work_root: str, poll: float = POLL_SECONDS,
                sleep: Callable[[float], None] = time.sleep, stop: Callable[[], bool] = lambda: False,
                log: Callable[[str], None] = print, render: Callable[..., dict] = make_video) -> None:
    try:
        stale = store.fail_stale_jobs(STALE_JOB_SECONDS)
        if stale:
            log(f"Marked {stale} interrupted job(s) from an earlier run as failed.")
    except StoreError as e:
        log(f"Couldn't check for interrupted jobs: {e}")

    delay = poll
    while not stop():
        try:
            job = store.claim_next_job()
            delay = poll
        except StoreError as e:
            delay = min(delay * 2, 60)
            log(f"Can't reach Supabase ({e}). Trying again in {delay:.0f} s.")
            sleep(delay)
            continue
        if job:
            process_job(store, job, app_url=app_url, token=token, work_root=work_root, render=render, log=log)
        else:
            sleep(poll)


def run_once(store, *, app_url: str, token: str, work_root: str, sleep: Callable[[float], None] = time.sleep,
             log: Callable[[str], None] = print, render: Callable[..., dict] = make_video) -> int:
    """For the cloud job: make every video that is waiting, then stop. Returns 0 when the queue was cleared, 1 if Supabase
    could not be reached. Nothing here waits for new work, because the cloud bills for every second the job runs."""
    try:
        stale = store.fail_stale_jobs(STALE_JOB_SECONDS)
        if stale:
            log(f"Marked {stale} interrupted job(s) from an earlier run as failed.")
    except StoreError as e:
        log(f"Couldn't check for interrupted jobs: {e}")

    made, failures = 0, 0
    while True:
        try:
            job = store.claim_next_job()
            failures = 0
        except StoreError as e:
            failures += 1
            if failures >= CLAIM_ATTEMPTS:
                log(f"Can't reach Supabase ({e}). Giving up; the waiting videos will be picked up by the next run.")
                return 1
            log(f"Can't reach Supabase ({e}). Trying again shortly.")
            sleep(5 * failures)
            continue
        if not job:
            break
        process_job(store, job, app_url=app_url, token=token, work_root=work_root, render=render, log=log)
        made += 1
    log(f"Processed {made} video(s). Nothing else is waiting.")
    return 0


def main(argv: list[str] | None = None) -> int:
    once = "--once" in (sys.argv[1:] if argv is None else argv)
    s = load_settings()
    missing = [k for k in ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "RENDER_TOKEN") if not s.get(k)]
    if missing:
        print("The video maker isn't set up yet. Missing: " + ", ".join(missing))
        print(f"Put the missing values in {secret_file()} (a template is there), then start it again.")
        return 2
    app_url = s.get("APP_URL", "http://localhost:3000")
    work_root = s.get("WORK_DIR") or str(Path.home() / ".lesson-studio" / "work")
    os.makedirs(work_root, exist_ok=True)

    print("Lesson Studio video maker")
    print(f"  Supabase : {urlparse(s['SUPABASE_URL']).hostname}")
    print(f"  App      : {app_url}")
    print(f"  Work dir : {work_root}")
    store = SupabaseStore(s["SUPABASE_URL"], s["SUPABASE_SERVICE_ROLE_KEY"])
    if once:
        print("Making the videos that are waiting, then stopping.\n")
        return run_once(store, app_url=app_url, token=s["RENDER_TOKEN"], work_root=work_root)
    print("Waiting for videos to make. Leave this window open. Press Ctrl+C to stop.\n")
    try:
        run_forever(store, app_url=app_url, token=s["RENDER_TOKEN"], work_root=work_root)
    except KeyboardInterrupt:
        print("\nStopped.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
