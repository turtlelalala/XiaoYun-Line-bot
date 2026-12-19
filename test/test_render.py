import base64
import hashlib
import hmac
import json
import os
import subprocess
import unittest
from unittest.mock import patch
import app


class Webhook(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(
            os.environ, LINE_CHANNEL_SECRET="mock", LINE_CHANNEL_ACCESS_TOKEN="test"
        )
        self.env.start()
        self.addCleanup(self.env.stop)
        self.client = app.app.test_client()

    def post(self, payload):
        data = json.dumps(payload).encode()
        key = base64.b64encode(hmac.digest(b"mock", data, hashlib.sha256)).decode()
        return self.client.post(
            "/callback", data=data, headers={"X-Line-Signature": key}
        )

    def test_callback(self):
        self.assertEqual(self.client.post("/callback").status_code, 401)
        self.assertEqual(self.post({"events": []}).status_code, 200)
        self.assertEqual(self.post({}).status_code, 400)
        self.assertEqual(self.client.get("/memory_status").status_code, 404)
        self.assertEqual(self.client.get("/clear_memory/a").status_code, 404)
        self.assertEqual(self.client.get("/healthz").data, b"XiaoYun 2")
        with self.client.head("/static/audio/meows/greeting_trill.m4a") as r:
            self.assertEqual(r.status_code, 200)

    def test_queue(self):
        with patch.object(app.pool, "submit") as submit:
            self.post(
                {
                    "events": [
                        {"source": {"type": "group"}},
                        {"source": {"type": "user"}},
                    ]
                }
            )
            self.assertEqual(submit.call_count, 1)

    def test_node_and_sqlite(self):
        subprocess.run(
            [str(app.node), str(app.script)],
            env={
                "INBOX_DB": ":memory:",
                "LINE_CHANNEL_SECRET": "mock",
                "LINE_CHANNEL_ACCESS_TOKEN": "test",
            },
            input=b'[{"type":"unfollow","source":{"type":"user","userId":"test"}}]',
            check=True,
        )
