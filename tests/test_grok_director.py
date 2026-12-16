import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from pipeline.grok_director import analyze, prepare_reference
from pipeline.grok_provider import GrokError
from pipeline.workflow_render import encoder
from pipeline.workflow_store import WorkflowStore


class DirectorTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = WorkflowStore(tmp.name)
        self.provider = Mock()
        self.provider.status.return_value = {"verified": True, "fingerprint": "test"}
        self.provider.transport.request.return_value = dict(status="completed", output=[
            {"type": "message", "content": [{"type": "output_text", "text": '{"ok":true}'}]}])

    def test_frames_and_api(self):
        video = self.store.root / "source.mp4"
        subprocess.run([encoder(), "-loglevel", "error", "-f", "lavfi", "-i",
                        "testsrc2=size=180x320:duration=30:rate=12", "-c:v", "libx264", str(video)], check=True)
        mid = self.store.add_media("source.mp4", "video/mp4", video.read_bytes())["id"]
        p = prepare_reference(self.store, dict(videoId="12345678901234", mediaId=mid))
        self.assertEqual(len(p["images"]), 4)
        self.assertEqual(p["count"], 48)
        self.assertNotIn(str(self.store.root), p["task"])
        args = dict(kind="reference", videoId=p["videoId"], id=p["id"], approved=True)
        res = analyze(self.store, self.provider, args)
        self.assertEqual(res["raw"], '{"ok":true}')
        _, path, body = self.provider.transport.request.call_args.args
        self.assertEqual(path, "/responses")
        self.assertFalse(body["store"])
        parts = body["input"][0]["content"]
        self.assertEqual(parts[0]["text"], p["task"])
        self.assertTrue(all(part["image_url"].startswith("data:image/jpeg;base64,") for part in parts[1:]))
        Path(p["images"][0]).write_bytes(b"changed")
        with self.assertRaises(GrokError):
            analyze(self.store, self.provider, args)
        self.provider.transport.request.assert_called_once()

    def test_no_unapproved_or_incomplete_generation(self):
        args = dict(kind="match", task="match this product")
        with self.assertRaises(GrokError):
            analyze(self.store, self.provider, args)
        self.provider.transport.request.assert_not_called()
        self.provider.transport.request.return_value = {"status":"incomplete"}
        with self.assertRaises(GrokError):
            analyze(self.store, self.provider, dict(args, approved=True))
        self.provider.transport.request.assert_called_once()
