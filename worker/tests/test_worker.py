import os
import threading
import time

import pytest

from render import worker
from render.store import StoreError
from render.worker import Heartbeat, Reporter, friendly_error, load_settings, parse_env, process_job, run_forever, run_once


class FakeStore:
    """Records what the worker does to the database, in order, and lets a test make any step fail."""

    def __init__(self, lesson=None, fail_on=None, jobs=None):
        self.calls: list[tuple] = []
        self.lesson = lesson
        self.fail_on = fail_on or set()
        self.jobs = list(jobs or [])
        self.stale = 0

    def _do(self, name, *args):
        self.calls.append((name, *args))
        if name in self.fail_on:
            raise StoreError(f"{name} failed")

    def get_lesson(self, lesson_id):
        self._do("get_lesson", lesson_id)
        return self.lesson

    def get_template(self, template_id):
        self._do("get_template", template_id)
        return getattr(self, "template", None)

    def start_event(self, lesson_id, step, label):
        self._do("start_event", step, label)
        return "E1"

    def update_event(self, event_id, state, message):
        self._do("update_event", state, message)

    def update_job(self, job_id, **fields):
        self._do("update_job", fields.get("state"), fields.get("message"), fields.get("progress"))

    def upload_video(self, path, file_path):
        self._do("upload_video", path)

    def insert_video(self, lesson_id, owner_id, path, seconds, voice, captions, plan_rev=None):
        self._do("insert_video", path, seconds, voice, captions)
        self.plan_revs = getattr(self, "plan_revs", []) + [plan_rev]
        return "V1"

    def set_stage(self, lesson_id, stage):
        self._do("set_stage", stage)

    def insert_usage(self, user_id, video_id):
        self._do("insert_usage", video_id)

    def fail_stale_jobs(self, older_than_sec):
        self._do("fail_stale_jobs", older_than_sec)
        return self.stale

    def claim_next_job(self):
        self._do("claim_next_job")
        return self.jobs.pop(0) if self.jobs else None

    def names(self):
        return [c[0] for c in self.calls]


JOB = {"id": "J1", "lesson_id": "L1", "owner_id": "U1"}
LESSON = {"id": "L1", "title": "My lesson", "stage": "video", "plan": {"title": "T", "sections": [{"narration": "a"}, {"narration": "b"}]}, "settings": {"voice": "v"}}


def fake_render(plan, out_dir, app_url, token, on_progress=None, **_):
    os.makedirs(out_dir, exist_ok=True)
    open(os.path.join(out_dir, "lesson.mp4"), "wb").write(b"x")
    if on_progress:
        on_progress("video", 0.5, "Drawing the video")
    return {"mp4": os.path.join(out_dir, "lesson.mp4"), "seconds": 95.6, "bytes": 10_400_000, "voice": "en-US-JennyNeural", "captions": True, "took": 120}


def run(store, render=fake_render, tmp="."):
    logs: list[str] = []
    ok = process_job(store, JOB, app_url="http://app", token="t", work_root=str(tmp), render=render, log=logs.append)
    return ok, logs


# ---------- settings ----------

def test_parse_env_handles_comments_blanks_quotes_and_spaces():
    out = parse_env('# comment\n\nA=1\n B = two \nC="quoted"\nD=\'single\'\nnot a line\nE=a=b\n')
    assert out == {"A": "1", "B": "two", "C": "quoted", "D": "single", "E": "a=b"}


def test_settings_come_from_the_apps_env_then_the_secret_file_and_the_environment_wins(tmp_path, monkeypatch):
    for k in ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "RENDER_TOKEN", "APP_URL", "WORK_DIR"):
        monkeypatch.delenv(k, raising=False)
    root = tmp_path / "Lesson Studio" / "worker"
    (tmp_path / "Lesson Studio" / "web").mkdir(parents=True)
    root.mkdir(parents=True)
    (tmp_path / "Lesson Studio" / "web" / ".env.local").write_text("NEXT_PUBLIC_SUPABASE_URL=https://x.supabase.co\nRENDER_TOKEN=tok\nSUPABASE_SERVICE_ROLE_KEY=must-not-be-read-from-here\n")
    home = tmp_path / "home"
    (home / ".lesson-studio").mkdir(parents=True)
    (home / ".lesson-studio" / "worker.env").write_text("SUPABASE_SERVICE_ROLE_KEY=the-secret\n")

    s = load_settings(root, home)
    assert s["SUPABASE_URL"] == "https://x.supabase.co" and s["RENDER_TOKEN"] == "tok"
    assert s["SUPABASE_SERVICE_ROLE_KEY"] == "the-secret"  # only the secret file supplies the key
    monkeypatch.setenv("APP_URL", "http://other")
    assert load_settings(root, home)["APP_URL"] == "http://other"


def test_an_empty_value_in_a_file_does_not_wipe_a_good_one(tmp_path, monkeypatch):
    for k in ("SUPABASE_URL", "RENDER_TOKEN"):
        monkeypatch.delenv(k, raising=False)
    root = tmp_path / "L" / "worker"
    (tmp_path / "L" / "web").mkdir(parents=True)
    root.mkdir(parents=True)
    (tmp_path / "L" / "web" / ".env.local").write_text("RENDER_TOKEN=tok\n")
    (root / ".env").write_text("RENDER_TOKEN=\n")
    assert load_settings(root, tmp_path / "nohome")["RENDER_TOKEN"] == "tok"


# ---------- friendly errors ----------

@pytest.mark.parametrize("error,expected", [
    (ValueError("Slide 2 has no voiceover."), "Slide 2 has no voiceover."),
    (RuntimeError("The app's slide page answered 404. Is the app running"), "couldn't reach the app"),
    (RuntimeError("No voice worked for the whole video: x"), "voice service didn't respond"),
    (RuntimeError("The slide fonts didn't load (montserrat)."), "fonts didn't load"),
    (StoreError("Couldn't reach Supabase: x"), "couldn't reach Supabase"),
    (RuntimeError("something odd and technical: /usr/lib/x.so"), "Something went wrong"),
])
def test_friendly_errors_name_the_problem_and_never_leak_technical_detail(error, expected):
    msg = friendly_error(error)
    assert expected.lower() in msg.lower()
    if not isinstance(error, ValueError):
        assert "/usr/lib" not in msg and "Traceback" not in msg


# ---------- progress reporting ----------

def test_progress_is_reported_at_most_every_couple_of_seconds_and_never_for_a_repeated_message():
    store = FakeStore()
    now = [0.0]
    r = Reporter(store, "J1", "E1", clock=lambda: now[0])
    r("video", 0.1, "Drawing 1")
    now[0] = 0.5
    r("video", 0.2, "Drawing 2")        # too soon
    now[0] = 2.5
    r("video", 0.3, "Drawing 3")        # ok
    r("video", 0.3, "Drawing 3")        # same message
    assert [c for c in store.calls if c[0] == "update_job"] == [("update_job", None, "Drawing 1", 0.1), ("update_job", None, "Drawing 3", 0.3)]


def test_a_failed_progress_update_never_stops_the_video():
    r = Reporter(FakeStore(fail_on={"update_job"}), "J1", "E1")
    r("video", 0.5, "Drawing")  # must not raise


# ---------- one job ----------

def test_a_successful_job_stores_the_video_before_moving_the_lesson_on_and_ends_done(tmp_path):
    store = FakeStore(LESSON)
    ok, _ = run(store, tmp=tmp_path)
    assert ok is True
    names = store.names()
    assert names.index("upload_video") < names.index("insert_video") < names.index("set_stage")  # stage moves only once the video is safe
    assert ("set_stage", "review") in store.calls
    assert ("upload_video", "U1/L1/J1.mp4") in store.calls
    assert ("insert_video", "U1/L1/J1.mp4", 95.6, "en-US-JennyNeural", True) in store.calls
    final = [c for c in store.calls if c[0] == "update_job"][-1]
    assert final[1] == "done" and final[3] == 1 and "95.6 s" in final[2]
    assert [c for c in store.calls if c[0] == "update_event"][-1][1] == "done"
    assert not os.path.exists(tmp_path / "L1" / "lesson.mp4")  # the big file is removed once it is in storage


def test_the_renderer_gets_the_lessons_plan_and_settings_and_a_folder_for_that_lesson(tmp_path):
    seen = {}

    def spy(plan, out_dir, app_url, token, on_progress=None, **_):
        seen.update(plan=plan, out_dir=out_dir, app_url=app_url, token=token)
        return fake_render(plan, out_dir, app_url, token)

    run(FakeStore(LESSON), render=spy, tmp=tmp_path)
    assert seen["plan"] == {"title": "T", "sections": LESSON["plan"]["sections"], "settings": {"voice": "v"}}
    assert seen["out_dir"] == os.path.join(str(tmp_path), "L1") and seen["app_url"] == "http://app" and seen["token"] == "t"


def test_the_renderer_is_given_a_way_to_fetch_a_persons_own_slide_recordings(tmp_path):
    seen = {}

    def spy(plan, out_dir, app_url, token, on_progress=None, fetch_voice=None, **_):
        seen["fetch"] = fetch_voice
        return fake_render(plan, out_dir, app_url, token)

    store = FakeStore(LESSON)
    store.download_slide_voice = lambda path: b"audio:" + path.encode()
    run(store, render=spy, tmp=tmp_path)
    path = f"{JOB['owner_id']}/{JOB['lesson_id']}/f.webm"
    assert seen["fetch"](path) == b"audio:" + path.encode()
    assert seen["fetch"]("other/lesson/f.webm") is None


def test_a_failed_render_marks_the_job_failed_with_a_readable_message_and_does_not_move_the_lesson(tmp_path):
    def broken(*a, **k):
        raise RuntimeError("No voice worked for the whole video: boom")

    store = FakeStore(LESSON)
    ok, logs = run(store, render=broken, tmp=tmp_path)
    assert ok is False
    assert "set_stage" not in store.names() and "insert_video" not in store.names()
    last_job = [c for c in store.calls if c[0] == "update_job"][-1]
    assert last_job[1] == "error" and "voice service" in last_job[2]
    assert [c for c in store.calls if c[0] == "update_event"][-1][1] == "error"
    assert any("boom" in line for line in logs)  # the technical detail goes to the worker window


def test_a_failed_upload_leaves_the_lesson_where_it_was(tmp_path):
    store = FakeStore(LESSON, fail_on={"upload_video"})
    ok, _ = run(store, tmp=tmp_path)
    assert ok is False
    assert "insert_video" not in store.names() and "set_stage" not in store.names()


def test_a_missing_usage_record_does_not_undo_a_good_video(tmp_path):
    store = FakeStore(LESSON, fail_on={"insert_usage"})
    ok, _ = run(store, tmp=tmp_path)
    assert ok is True and ("set_stage", "review") in store.calls


def test_a_lesson_that_moved_on_or_vanished_is_not_rendered(tmp_path):
    rendered = []
    spy = lambda *a, **k: rendered.append(1)  # noqa: E731
    for lesson, text in ((None, "no longer exists"), ({**LESSON, "stage": "slides"}, "isn't ready for a video"), ({**LESSON, "plan": None}, "isn't ready for a video")):
        store = FakeStore(lesson)
        ok, _ = run(store, render=spy, tmp=tmp_path)
        assert ok is False and not rendered
        assert text in [c for c in store.calls if c[0] == "update_job"][-1][2]


def test_even_a_broken_database_during_failure_reporting_does_not_crash_the_worker(tmp_path):
    def broken(*a, **k):
        raise ValueError("Slide 1 has no voiceover.")

    ok, _ = run(FakeStore(LESSON, fail_on={"update_job", "update_event"}), render=broken, tmp=tmp_path)
    assert ok is False  # and no exception escaped


# ---------- the loop ----------

def test_the_loop_cleans_up_interrupted_jobs_first_then_processes_queued_ones_and_waits_when_idle(tmp_path):
    store = FakeStore(LESSON, jobs=[JOB])
    store.stale = 2
    sleeps, logs, rounds = [], [], [0]

    def stop():
        rounds[0] += 1
        return rounds[0] > 2

    run_forever(store, app_url="http://app", token="t", work_root=str(tmp_path), poll=3, sleep=sleeps.append, stop=stop, log=logs.append, render=fake_render)
    assert store.names()[0] == "fail_stale_jobs"
    assert any("Marked 2 interrupted" in line for line in logs)
    assert ("set_stage", "review") in store.calls  # the first round made the video
    assert sleeps == [3]                           # the second round found nothing and waited


def test_the_loop_backs_off_when_supabase_is_unreachable_and_recovers(tmp_path):
    class Flaky(FakeStore):
        def __init__(self):
            super().__init__()
            self.n = 0

        def claim_next_job(self):
            self.n += 1
            if self.n <= 2:
                raise StoreError("offline")
            return None

    sleeps, logs, rounds = [], [], [0]

    def stop():
        rounds[0] += 1
        return rounds[0] > 3

    run_forever(Flaky(), app_url="a", token="t", work_root=str(tmp_path), poll=3, sleep=sleeps.append, stop=stop, log=logs.append)
    assert sleeps == [6, 12, 3]  # waits longer after each failure, then returns to normal polling
    assert sum("Can't reach Supabase" in line for line in logs) == 2


def test_main_refuses_to_start_without_the_secret_key_and_says_where_to_put_it(monkeypatch, capsys, tmp_path):
    monkeypatch.setattr(worker, "load_settings", lambda *a, **k: {"SUPABASE_URL": "https://x", "RENDER_TOKEN": "t"})
    assert worker.main() == 2
    out = capsys.readouterr().out
    assert "SUPABASE_SERVICE_ROLE_KEY" in out and "worker.env" in out


def test_the_lessons_template_reaches_the_video_maker(tmp_path):
    """A lesson with settings.templateId is drawn in that template, not the built-in look."""
    seen = {}

    def spy(plan, out_dir, app_url, token, on_progress=None, **kw):
        seen["plan"] = plan
        return fake_render(plan, out_dir, app_url, token, on_progress=on_progress, **kw)

    store = FakeStore(lesson={**LESSON, "settings": {"voice": "v", "templateId": "T1"}})
    store.template = {"id": "T1", "theme": {"name": "Acme", "colors": {"primary": "#1A73E8"}}}
    assert process_job(store, JOB, app_url="http://x", token="t", work_root=str(tmp_path), render=spy, log=lambda m: None)
    assert seen["plan"]["theme"]["name"] == "Acme"
    assert "get_template" in store.names()


def test_a_lesson_without_a_template_gets_no_theme(tmp_path):
    seen = {}

    def spy(plan, out_dir, app_url, token, on_progress=None, **kw):
        seen["plan"] = plan
        return fake_render(plan, out_dir, app_url, token, on_progress=on_progress, **kw)

    store = FakeStore(lesson=LESSON)
    assert process_job(store, JOB, app_url="http://x", token="t", work_root=str(tmp_path), render=spy, log=lambda m: None)
    assert "theme" not in seen["plan"]
    assert "get_template" not in store.names()


def test_an_unreadable_template_does_not_stop_the_video(tmp_path):
    """If the template can't be read (say the table is missing), the video is still made, in the built-in look."""
    seen = {}

    def spy(plan, out_dir, app_url, token, on_progress=None, **kw):
        seen["plan"] = plan
        return fake_render(plan, out_dir, app_url, token, on_progress=on_progress, **kw)

    logs = []
    store = FakeStore(lesson={**LESSON, "settings": {"templateId": "T1"}}, fail_on={"get_template"})
    assert process_job(store, JOB, app_url="http://x", token="t", work_root=str(tmp_path), render=spy, log=logs.append)
    assert "theme" not in seen["plan"]
    assert any("built-in look" in m for m in logs)


def test_the_video_remembers_which_version_of_the_slides_it_came_from(tmp_path):
    store = FakeStore(lesson={**LESSON, "plan_rev": 7})
    assert process_job(store, JOB, app_url="http://x", token="t", work_root=str(tmp_path), render=fake_render, log=lambda m: None)
    assert store.plan_revs == [7]


def test_without_the_plan_counter_the_video_is_still_saved(tmp_path):
    """Before migration 0007 the lesson row has no plan_rev: the video is saved exactly as before."""
    store = FakeStore(lesson=LESSON)
    assert process_job(store, JOB, app_url="http://x", token="t", work_root=str(tmp_path), render=fake_render, log=lambda m: None)
    assert store.plan_revs == [None]


def test_making_another_video_from_review_keeps_the_lesson_where_it_is(tmp_path):
    """A lesson already on Review or Published can make another video; its stage is not pulled back to Review."""
    for stage in ("review", "published"):
        store = FakeStore({**LESSON, "stage": stage})
        ok, _ = run(store, tmp=tmp_path)
        assert ok is True
        assert "insert_video" in store.names() and "set_stage" not in store.names()


def test_font_names_match_however_the_browser_spells_them():
    from render.shots import _families

    names = _families(["__Open_Sans_a1b2c3", "openSans", "montserrat", '"Montserrat"'])
    assert any("opensans" in n for n in names)
    assert all("montserrat" in n for n in names if n.startswith("montserrat"))
    assert "opensans" in _families(["openSans"]).pop()  # the development spelling
    assert not any("opensans" in n for n in _families(["jakarta", "Inter"]))


# ---------- run once (the cloud job): do what is waiting, then stop ----------

JOB2 = {"id": "J2", "lesson_id": "L1", "owner_id": "U1"}


def once(store, render=fake_render, tmp=".", sleep=lambda s: None):
    logs: list[str] = []
    code = run_once(store, app_url="http://app", token="t", work_root=str(tmp), log=logs.append, render=render, sleep=sleep)
    return code, logs


def test_run_once_makes_every_waiting_video_then_stops_without_waiting(tmp_path):
    store = FakeStore(LESSON, jobs=[JOB, JOB2])
    code, logs = once(store, tmp=tmp_path)
    assert code == 0
    assert store.names().count("insert_video") == 2
    assert store.names()[0] == "fail_stale_jobs"
    assert any("2 video" in line for line in logs)


def test_run_once_with_nothing_waiting_exits_cleanly(tmp_path):
    store = FakeStore(LESSON)
    code, logs = once(store, tmp=tmp_path)
    assert code == 0
    assert "insert_video" not in store.names()
    assert any("0 video" in line for line in logs)


def test_one_failed_video_does_not_stop_the_next_one(tmp_path):
    calls = []

    def flaky_render(plan, out_dir, app_url, token, on_progress=None, **kw):
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("boom")
        return fake_render(plan, out_dir, app_url, token, on_progress, **kw)

    store = FakeStore(LESSON, jobs=[JOB, JOB2])
    code, _ = once(store, render=flaky_render, tmp=tmp_path)
    assert code == 0 and len(calls) == 2
    assert store.names().count("insert_video") == 1


def test_run_once_recovers_from_a_short_outage(tmp_path):
    class Flaky(FakeStore):
        n = 0

        def claim_next_job(self):
            Flaky.n += 1
            if Flaky.n <= 2:
                raise StoreError("offline")
            return super().claim_next_job()

    sleeps = []
    code, logs = once(Flaky(LESSON, jobs=[JOB]), tmp=tmp_path, sleep=sleeps.append)
    assert code == 0 and len(sleeps) == 2


def test_run_once_gives_up_with_an_error_code_when_supabase_stays_unreachable(tmp_path):
    class Down(FakeStore):
        def claim_next_job(self):
            raise StoreError("offline")

    sleeps = []
    code, logs = once(Down(), tmp=tmp_path, sleep=sleeps.append)
    assert code == 1
    assert len(sleeps) == 2  # tried three times in all, waiting between
    assert any("giving up" in line.lower() for line in logs)


def test_main_once_runs_the_queue_and_returns_without_looping(monkeypatch, tmp_path):
    monkeypatch.setattr(worker, "load_settings", lambda *a, **k: {
        "SUPABASE_URL": "https://x", "SUPABASE_SERVICE_ROLE_KEY": "k", "RENDER_TOKEN": "t", "WORK_DIR": str(tmp_path)})
    monkeypatch.setattr(worker, "SupabaseStore", lambda *a, **k: FakeStore(LESSON))
    assert worker.main(["--once"]) == 0


def test_main_once_still_refuses_without_the_secret_key(monkeypatch, capsys):
    monkeypatch.setattr(worker, "load_settings", lambda *a, **k: {"SUPABASE_URL": "https://x", "RENDER_TOKEN": "t"})
    assert worker.main(["--once"]) == 2


# ---------- heartbeat: a long render must not look like a stopped one ----------

def wait_for(condition, seconds=3.0):
    end = time.time() + seconds
    while time.time() < end:
        if condition():
            return True
        time.sleep(0.01)
    return condition()


def test_the_heartbeat_touches_the_job_while_running_and_stops_when_told():
    store = FakeStore()
    beat = Heartbeat(store, "J1", every=0.01)
    beat.start()
    assert wait_for(lambda: store.names().count("update_job") >= 2)
    beat.stop()
    seen = len(store.calls)
    time.sleep(0.08)
    assert len(store.calls) == seen  # nothing after stop


def test_a_failed_heartbeat_never_stops_the_video(tmp_path):
    store = FakeStore(LESSON, fail_on={"update_job"})
    beat = Heartbeat(store, "J1", every=0.01)
    beat.start()
    assert wait_for(lambda: store.names().count("update_job") >= 2)  # kept trying despite the errors
    beat.stop()
    assert not beat.alive()


def test_a_slow_render_keeps_the_job_alive_with_plain_touches(tmp_path):
    def slow_render(plan, out_dir, app_url, token, on_progress=None, **kw):
        time.sleep(0.2)
        return fake_render(plan, out_dir, app_url, token, None, **kw)

    store = FakeStore(LESSON)
    ok = process_job(store, JOB, app_url="a", token="t", work_root=str(tmp_path), render=slow_render, log=lambda m: None, heartbeat_every=0.02)
    assert ok
    touches = [c for c in store.calls if c == ("update_job", None, None, None)]
    assert len(touches) >= 2


def test_no_heartbeat_thread_is_left_behind_after_a_job(tmp_path):
    before = threading.active_count()
    run(FakeStore(LESSON), tmp=tmp_path)
    assert threading.active_count() == before


def test_edit_is_bound_to_the_requester_and_snapshot(tmp_path):
    import hmac
    import json

    secret = "temporary-test-key"
    cut = {**LESSON["plan"], "revision": 3, "title": "Earlier cut", "settings": {}}
    payload = json.dumps(dict(author="U1", lesson="L1", cut=cut))
    signature = hmac.digest(secret.encode(), ("video-edit-v1:" + payload).encode(), "sha256").hex()
    job = {**JOB, "edit_request": dict(signature=signature, payload=payload)}
    store = FakeStore(lesson={**LESSON, "owner_id": "U2", "plan_rev": 8})
    plans = []

    def render(plan, *args, **kwargs):
        plans.append(plan)
        assert kwargs["fetch_voice"]("U1/L1/private.wav") is None
        return fake_render(plan, *args, **kwargs)

    def process(item):
        return process_job(store, item, token=secret, app_url="http://app", work_root=str(tmp_path), render=render)

    assert process(job)
    assert not process({**job, "owner_id": "U2"})
    assert not process({**job, "lesson_id": "L2"})
    assert not process({**job, "edit_request": dict(payload=payload + " ", signature=signature)})
    assert plans == [cut] and store.plan_revs == [3]
