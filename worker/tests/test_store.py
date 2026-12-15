"""The store talks to Supabase over plain HTTP. These tests replace the network with a recording stand-in (httpx.MockTransport)
and check the exact requests: the wrong filter on a claim could let two workers take the same job, or take a finished one."""
import json

import httpx
import pytest

from render.store import StoreError, SupabaseStore


def make_store(handler):
    return SupabaseStore("https://example.supabase.co", "secret-key", transport=httpx.MockTransport(handler))


def test_every_request_carries_the_key_in_both_headers_Supabase_wants():
    seen = {}

    def handler(req):
        seen["apikey"], seen["auth"] = req.headers["apikey"], req.headers["authorization"]
        return httpx.Response(200, json=[])

    make_store(handler).claim_next_job()
    assert seen == {"apikey": "secret-key", "auth": "Bearer secret-key"}


def test_claiming_asks_for_the_oldest_queued_video_job_then_takes_it_only_if_still_queued():
    calls = []

    def handler(req):
        calls.append((req.method, req.url.path, dict(req.url.params), json.loads(req.content) if req.content else None, req.headers.get("prefer")))
        if req.method == "GET":
            return httpx.Response(200, json=[{"id": "J1", "attempts": 0, "lesson_id": "L1", "owner_id": "U1"}])
        return httpx.Response(200, json=[{"id": "J1", "state": "working"}])

    job = make_store(handler).claim_next_job()
    assert job == {"id": "J1", "state": "working"}
    (m1, p1, q1, _, _), (m2, p2, q2, body2, prefer2) = calls
    assert (m1, p1) == ("GET", "/rest/v1/jobs")
    assert q1 == {"kind": "eq.video", "state": "eq.queued", "order": "created_at.asc", "limit": "1"}
    assert (m2, p2) == ("PATCH", "/rest/v1/jobs")
    assert q2 == {"id": "eq.J1", "state": "eq.queued"}  # the guard that makes a double-claim impossible
    assert body2["state"] == "working" and body2["attempts"] == 1 and "updated_at" in body2
    assert prefer2 == "return=representation"


def test_if_another_worker_claimed_it_first_there_is_no_job():
    def handler(req):
        return httpx.Response(200, json=[{"id": "J1", "attempts": 0}]) if req.method == "GET" else httpx.Response(200, json=[])

    assert make_store(handler).claim_next_job() is None


def test_no_queued_jobs_means_none_and_no_claim_attempt():
    methods = []

    def handler(req):
        methods.append(req.method)
        return httpx.Response(200, json=[])

    assert make_store(handler).claim_next_job() is None
    assert methods == ["GET"]


def test_stale_working_jobs_are_failed_with_a_cutoff_in_the_past():
    captured = {}

    def handler(req):
        captured["q"], captured["body"] = dict(req.url.params), json.loads(req.content)
        return httpx.Response(200, json=[{"id": "a"}, {"id": "b"}])

    n = make_store(handler).fail_stale_jobs(120)
    assert n == 2
    assert captured["q"]["state"] == "eq.working" and captured["q"]["updated_at"].startswith("lt.")
    assert captured["body"]["state"] == "error"
    assert "stopped" in captured["body"]["message"]


def test_a_refusal_becomes_a_readable_error_that_includes_what_supabase_said():
    store = make_store(lambda req: httpx.Response(401, text="permission denied"))
    with pytest.raises(StoreError, match="401.*permission denied"):
        store.get_lesson("L1")


def test_a_network_failure_becomes_a_readable_error():
    def handler(req):
        raise httpx.ConnectError("no route")

    with pytest.raises(StoreError, match="Couldn't reach Supabase"):
        make_store(handler).get_lesson("L1")


def test_the_video_is_uploaded_to_the_private_videos_bucket_and_overwrites_a_retry(tmp_path):
    f = tmp_path / "lesson.mp4"
    f.write_bytes(b"VIDEO")
    seen = {}

    def handler(req):
        seen.update(method=req.method, path=req.url.path, ctype=req.headers["content-type"], upsert=req.headers["x-upsert"], body=req.content)
        return httpx.Response(200, json={"Key": "videos/U1/L1/J1.mp4"})

    make_store(handler).upload_video("U1/L1/J1.mp4", str(f))
    assert seen == {"method": "POST", "path": "/storage/v1/object/videos/U1/L1/J1.mp4", "ctype": "video/mp4", "upsert": "true", "body": b"VIDEO"}


def test_a_failed_upload_is_an_error_not_silence(tmp_path):
    f = tmp_path / "lesson.mp4"
    f.write_bytes(b"x")
    with pytest.raises(StoreError, match="storage said 413"):
        make_store(lambda req: httpx.Response(413, text="too large")).upload_video("a/b.mp4", str(f))


def test_events_finish_with_a_time_but_progress_updates_do_not():
    bodies = []

    def handler(req):
        bodies.append(json.loads(req.content))
        return httpx.Response(200, json=[])

    s = make_store(handler)
    s.update_event("E1", "working", "Drawing")
    s.update_event("E1", "done", "Ready")
    s.update_event(None, "done", "ignored")  # no event id: nothing is sent
    assert len(bodies) == 2
    assert "finished_at" not in bodies[0] and "finished_at" in bodies[1]


def test_new_style_secret_keys_go_in_the_apikey_header_only():
    import httpx
    from render.store import SupabaseStore

    seen = []

    def handler(request):
        seen.append(dict(request.headers))
        return httpx.Response(200, json=[])

    new = SupabaseStore("https://x.supabase.co", "sb_secret_abc", transport=httpx.MockTransport(handler))
    new.get_lesson("L1")
    assert seen[-1]["apikey"] == "sb_secret_abc"
    assert "authorization" not in seen[-1]

    old = SupabaseStore("https://x.supabase.co", "eyJhbGciOi.old.jwt", transport=httpx.MockTransport(handler))
    old.get_lesson("L1")
    assert seen[-1]["authorization"] == "Bearer eyJhbGciOi.old.jwt"


def test_insert_video_sends_plan_rev_only_when_known():
    import json

    import httpx
    from render.store import SupabaseStore

    bodies = []

    def handler(request):
        bodies.append(json.loads(request.content))
        return httpx.Response(201, json=[{"id": "V1"}])

    store = SupabaseStore("https://x.supabase.co", "k", transport=httpx.MockTransport(handler))
    store.insert_video("L1", "U1", "p.mp4", 10.0, "v", True)
    assert "plan_rev" not in bodies[-1]
    store.insert_video("L1", "U1", "p.mp4", 10.0, "v", True, 4)
    assert bodies[-1]["plan_rev"] == 4
    store.insert_video("L1", "U1", "p.mp4", 10.0, "v", True, 0)  # zero is a real value, not "missing"
    assert bodies[-1]["plan_rev"] == 0


def test_a_targeted_claim_cannot_take_an_unrelated_job_when_the_queue_changes():
    def handler(req):
        assert req.url.params["id"] == "eq.J2"
        assert req.url.params["state"] == "eq.queued"
        return httpx.Response(200, json=[{"id": "J2"}] if req.method == "GET" else [])

    assert make_store(handler).claim_next_job("J2") is None
