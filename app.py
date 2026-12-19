"""Render Free entry point. The same LINE handlers also run as a Worker."""

import atexit
import base64
import hashlib
import hmac
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import tempfile
import time

from flask import Flask, request
import nodejs_wheel

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 1_048_576
node = Path(nodejs_wheel.__file__).parent / "bin" / "node"
script = Path(__file__).parent.resolve() / "src" / "render.mjs"
if not node.is_file() or not script.is_file():
    raise RuntimeError("Missing runtime")
pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="line")
storage = tempfile.TemporaryDirectory(prefix="xiaoyun-")
atexit.register(storage.cleanup)
allowed = (
    "LINE_CHANNEL_SECRET",
    "LINE_CHANNEL_ACCESS_TOKEN",
    "YOUR_LINE_USER_ID",
    "OPENAI_API_KEY",
    "OPENAI_MODE",
    "OPENAI_GRANT_UNTIL",
    "OPENAI_LIMIT_CENTS",
    "AUDIO_BASE_URL",
    "BASE_URL",
    "RENDER_EXTERNAL_URL",
    "PEXELS_API_KEY",
    "MY_HOLIDAYS",
    "CAT_BIRTHDAY",
    "PATH",
    "SSL_CERT_FILE",
)


def deliver(event, at):
    if time.monotonic() - at > 34:
        app.logger.warning("Discarded expired event")
        return
    env = {key: os.environ[key] for key in allowed if key in os.environ}
    env["INBOX_DB"] = str(Path(storage.name) / "state.db")
    try:
        subprocess.run(
            [str(node), str(script)],
            input=json.dumps([event]).encode(),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=29,
            check=True,
            env=env,
        )
    except (OSError, subprocess.SubprocessError):
        app.logger.warning("Event handling failed")


@app.get("/")
@app.get("/healthz")
def health():
    return "XiaoYun 2"


@app.post("/callback")
def callback():
    secret = os.getenv("LINE_CHANNEL_SECRET")
    if not secret or not os.getenv("LINE_CHANNEL_ACCESS_TOKEN"):
        return "", 503
    data = request.get_data()
    expected = base64.b64encode(hmac.digest(secret.encode(), data, hashlib.sha256))
    if not hmac.compare_digest(
        expected, request.headers.get("X-Line-Signature", "").encode()
    ):
        return "", 401
    try:
        body = json.loads(data)
    except (ValueError, UnicodeError):
        return "", 400
    if not isinstance(body, dict) or not isinstance(body.get("events"), list):
        return "", 400
    for event in body["events"]:
        if (
            isinstance(event, dict)
            and (event.get("source") or {}).get("type") == "user"
        ):
            pool.submit(deliver, event, time.monotonic())
    return "OK"


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "8080")), debug=False)
