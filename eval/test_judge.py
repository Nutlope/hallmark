"""Regression coverage for malformed vision-judge responses (issue #209)."""
import base64
import copy
import json
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from eval import judge


VALID = {
    "axes": {
        "philosophy": 1, "hierarchy": 2, "execution": 3,
        "specificity": 4, "restraint": 5, "variety": 1,
    },
    "gates": {"6": "pass", "9": "fail", "42": "unclear", "43": "pass", "81": "fail"},
    "overall": 10,
    "rationale": "The layout is coherent.",
}
# Generated 1x1 PNG. No actual user screenshot or API credential is needed.
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2Z0AAAAASUVORK5CYII="
)


class ParseJudgementTests(unittest.TestCase):
    def test_valid_plain_and_fenced_json(self):
        text = json.dumps(VALID)
        for raw in (text, " ```json\n" + text + "\n``` ", "Preface: " + text):
            with self.subTest(raw=raw):
                self.assertEqual(judge.parse_judgement(raw), VALID)
        low = {**VALID, "overall": 1}
        self.assertEqual(judge.parse_judgement(json.dumps(low)), low)

    def test_rejects_malformed_shapes_and_values(self):
        cases = [
            {"axes": {}, "overall": "not-a-score"},
            {**VALID, "axes": []},
            {**VALID, "gates": []},
            {**VALID, "axes": None},
            {**VALID, "overall": 0},
            {**VALID, "overall": 11},
            {**VALID, "overall": True},
            {**VALID, "overall": 5.0},
            {**VALID, "overall": "5"},
            {**VALID, "rationale": None},
            {**VALID, "rationale": 5},
        ]
        for field in VALID:
            obj = copy.deepcopy(VALID)
            del obj[field]
            cases.append(obj)
        for axis in VALID["axes"]:
            obj = copy.deepcopy(VALID)
            del obj["axes"][axis]
            cases.append(obj)
        for gate in VALID["gates"]:
            obj = copy.deepcopy(VALID)
            del obj["gates"][gate]
            cases.append(obj)
        for value in (0, 6, True, 3.0, "3", None):
            obj = copy.deepcopy(VALID)
            obj["axes"]["philosophy"] = value
            cases.append(obj)
        for value in ("PASS", "unknown", None, False, ["pass"]):
            obj = copy.deepcopy(VALID)
            obj["gates"]["6"] = value
            cases.append(obj)
        for obj in cases:
            with self.subTest(obj=obj):
                self.assertIsNone(judge.parse_judgement(json.dumps(obj)))

    def test_rejects_unparseable_text(self):
        for text in ("no json", "{broken}", "null"):
            self.assertIsNone(judge.parse_judgement(text))


class JudgePersistenceTests(unittest.TestCase):
    def test_both_providers_write_errors_for_invalid_scores(self):
        # Exercise main, both HTTP response decoders, shared validation and the actual judge.json write.
        invalid = {**VALID, "overall": "not-a-score"}
        requests = []
        response_text = json.dumps(invalid)

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                requests.append((self.path, body))
                if self.path == "/anthropic":
                    payload = {"content": [{"type": "text", "text": response_text}], "usage": {"input_tokens": 1}}
                else:
                    payload = {"choices": [{"message": {"content": response_text}}]}
                encoded = json.dumps(payload).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(encoded)))
                self.end_headers()
                self.wfile.write(encoded)

            def log_message(self, fmt, *args):
                pass

        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server, tempfile.TemporaryDirectory() as temp:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                root = Path(temp)
                run = root / "runs" / "b1" / "fixture"
                shots = root / "shots"
                run.mkdir(parents=True)
                shots.mkdir()
                (run / "index.html").write_text("<!doctype html>", encoding="utf-8")
                for view in ("hero", "mobile"):
                    (shots / f"b1-fixture-{view}.png").write_bytes(PNG)
                url = f"http://127.0.0.1:{server.server_port}"
                for provider in ("anthropic", "together"):
                    with self.subTest(provider=provider), patch.object(judge, "RUNS", root / "runs"), \
                         patch.object(judge, "SHOTS", shots), patch.object(judge, "API_URL", url + "/anthropic"), \
                         patch.object(judge, "FALLBACK_URL", url + "/together"), \
                         patch.object(judge, "_FORCE_TOGETHER", False, create=True), \
                         patch.object(judge, "load_env_key", return_value="fake-key"), \
                         patch("sys.argv", ["judge.py", "--provider", provider, "--force"]), \
                         patch.object(judge.time, "sleep"):
                        response_text = json.dumps(invalid)
                        self.assertEqual(judge.main(), 0)
                        saved = json.loads((run / "judge.json").read_text())
                        self.assertEqual(saved.get("error"), "unparseable judge response")
                        self.assertEqual(saved["raw"], response_text)
                        for field in VALID:
                            self.assertNotIn(field, saved)
                        self.assertEqual(requests[-1][0], "/" + provider)
                        response_text = "```json\n" + json.dumps(VALID) + "\n```"
                        self.assertEqual(judge.main(), 0)
                        saved = json.loads((run / "judge.json").read_text())
                        self.assertNotIn("error", saved)
                        self.assertEqual({field: saved[field] for field in VALID}, VALID)
                        self.assertEqual(requests[-1][0], "/" + provider)
            finally:
                server.shutdown()
                thread.join()
        self.assertEqual(len(requests), 4)


if __name__ == "__main__":
    unittest.main()
