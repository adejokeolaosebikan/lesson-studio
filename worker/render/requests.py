"""Authenticate app-rendered snapshots before using elevated storage privileges."""
from __future__ import annotations

import hmac
import json


def verified(request: dict, purpose: str, token: str) -> dict:
    payload = request.get("payload")
    signature = request.get("signature")
    if isinstance(payload, str) and isinstance(signature, str) and signature.isascii() and len(token.strip()) >= 16:
        message = f"{purpose}-v1:{payload}".encode()
        expected = hmac.digest(token.strip().encode(), message, "sha256").hex()
        if hmac.compare_digest(expected, signature):
            return json.loads(payload)
    raise ValueError("Cannot verify this edit. Check the video maker configuration and export again.")


def edited_plan(job: dict, token: str) -> dict:
    data = verified(job["edit_request"], "video-edit", token)
    if data["author"] != job["owner_id"] or data["lesson"] != job["lesson_id"]:
        raise ValueError("This edit belongs to a different lesson or author.")
    return data["cut"]
