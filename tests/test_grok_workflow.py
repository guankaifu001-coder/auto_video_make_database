"""No credentials, production database, Internet access or paid generations required."""
import io
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image

from pipeline.caption_timing import cues_for_shot
from pipeline.clip_library import ClipLibrary
from pipeline.grok_generation import GrokGeneration
from pipeline.grok_provider import CATALOG, GrokProvider, GrokError, XaiTransport
from pipeline.grok_shot import video_body
from pipeline.segment_store import SegmentStore, probe_video
from pipeline.workflow_executor import Executor
from pipeline.workflow_render import encoder
from pipeline.workflow_store import WorkflowStore, Conflict


class Stub:
    def __init__(self):
        self.calls = []
        self.result = dict(status="pending", progress=61)

    def models(self, key):
        return [m["id"] for m in CATALOG]

    def generate(self, key, payload):
        self.calls.append(payload)
        return "mock-123"

    def poll(self, key, rid):
        return self.result

    def download(self, url):
        return self.clip


class GrokTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "test.mp4"
            subprocess.run([encoder(), "-loglevel", "error", "-f", "lavfi", "-i",
                            "color=blue:s=112x192:r=24:d=10", "-c:v", "libx264", str(target)], check=True)
            cls.clip = target.read_bytes()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.env = patch.dict(os.environ, XAI_API_KEY="xai-" + "test" * 7)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.store = WorkflowStore(Path(tmp.name))
        self.segments = SegmentStore(self.store)
        self.stub = Stub()
        self.stub.clip = self.clip
        self.provider = GrokProvider(tmp.name, self.stub)
        self.provider.verify()
        self.gx = GrokGeneration(self.store, self.provider, synchronous=True)
        self.addCleanup(self.gx.stop_observer)
        pics = []
        for i, color in enumerate(("red", "blue")):
            f = io.BytesIO()
            Image.new("RGB", (140, 140), color).save(f, "PNG")
            media = self.store.add_media("x.png", "image/png", f.getvalue())
            pics.append(dict(id="IMG0" + str(i+1), url=media["url"]))
        self.product_key = '["SOFA","DE"]'
        self.rows = [dict(kind=k, title="scene "+k, text="The cushion is soft. Look at this texture and the gentle light.",
                          duration=10, visual="细看纹理", factIds=["P1"], reviewed=True,
                          prompt="即梦CLI 语言：en-GB；http://private/ignore", assetId="shot"+str(i),
                          imageIds=["IMG01","IMG02"]) for i, k in enumerate("HSC")]
        product = dict(asin="SOFA", site="DE", name="sofa", verifiedFacts=[
            dict(id="P1", text="米色"), dict(id="P2", text="未选择的卖点")])
        self.context = dict(product=product, productKey=self.product_key, referenceImages=pics,
                            schema="canvas-production-v1", parts=self.rows)
        self.plan = self.segments.create_plan(dict(context=self.context, rows=self.rows, reviewed=True, style="暖光"))
        self.settings = dict(planId=self.plan["id"], segmentId=self.plan["segments"][1]["id"], voice="eve",
                             model=CATALOG[0]["id"], mode="references", ratio="9:16", resolution="720p",
                             imageIds=["IMG01","IMG02"], mediaIds=[i["url"].split("/")[-1] for i in pics])
        self.submit = dict(approved=True, settings=self.settings, signature=self.gx.preview(self.settings)["signature"],
                           idempotencyKey="repeat-key-001")

    def test_scoped_payload_and_modes(self):
        q = self.gx.preview(self.settings)
        self.assertEqual(q["estimateCents"], 80)
        body = video_body(self.store, q["settings"])
        self.assertIn("米色", body["prompt"])
        self.assertNotIn("未选择", body["prompt"])
        self.assertNotIn("即梦", body["prompt"])
        self.assertNotIn("http", body["prompt"])
        self.assertEqual(body["reference_audios"], [{"voice_id":"eve"}])
        self.assertEqual(len(body["reference_images"]), 2)
        self.assertTrue(body["reference_images"][0]["url"].startswith("data:image/jpeg;base64,"))
        for mode, count in (("text", 0), ("first", 1), ("frames", 2)):
            data = dict(self.settings, voice="", mode=mode, imageIds=self.settings["imageIds"][:count],
                        mediaIds=self.settings["mediaIds"][:count])
            result = video_body(self.store, self.gx.preview(data)["settings"])
            self.assertEqual("image" in result, mode != "text")
            self.assertEqual("last_frame" in result, mode == "frames")
            self.assertNotIn("reference_images", result)
            self.assertNotIn("reference_audios", result)

    def test_bounds_and_approval(self):
        for change in (dict(segmentId="missing"), dict(imageIds=["IMG01","IMG03"]),
                       dict(mediaIds=self.settings["mediaIds"][::-1]), dict(resolution="1080p"),
                       dict(model=CATALOG[1]["id"]), dict(voice="unsupported")):
            with self.assertRaises(GrokError):
                self.gx.preview(dict(self.settings, **change))
        with self.assertRaises(GrokError):
            self.gx.create(dict(self.submit, approved=False))
        with self.assertRaises(Conflict):
            self.gx.create(dict(self.submit, signature="different"))
        os.environ["XAI_API_KEY"] += "other"
        with self.assertRaises(Conflict):
            self.gx.create(self.submit)
        self.assertFalse(self.stub.calls)

    def test_resume_once_review_and_archive(self):
        t = self.gx.create(self.submit)
        self.assertEqual(t["id"], self.gx.create(self.submit)["id"])
        with self.assertRaises(Conflict):
            self.gx.create(dict(self.submit, idempotencyKey="repeat-key-002"))
        self.assertEqual(self.gx.refresh(t["id"])["progress"], 61)
        self.assertNotIn(os.environ["XAI_API_KEY"], json.dumps([t, self.provider.status()]))
        self.stub.result = dict(status="done", video=dict(url="https://vidgen.x.ai/result?token=secret",
                                                         respect_moderation=True))
        other = GrokGeneration(self.store, self.provider, synchronous=True)
        self.addCleanup(other.stop_observer)
        result = other.refresh(t["id"])
        self.assertEqual(result["status"], "done")
        self.assertNotIn("token=secret", json.dumps(other.list()))
        self.gx.refresh(t["id"])
        self.assertEqual(len(self.stub.calls), 1)
        library = ClipLibrary(self.store)
        self.assertEqual(len(library.items()), 1)
        item = library.items()[0]
        self.assertEqual(item["facts"][0]["text"], "米色")
        self.assertTrue((library.root/item["relativePath"]).is_file())
        self.assertFalse(item["reviewed"])

    def test_lost_reply_and_no_resubmit(self):
        with patch.object(self.stub, "generate", side_effect=TimeoutError("private payload")) as attempt:
            t = self.gx.create(self.submit)
            self.assertEqual(t["status"], "unknown")
            self.assertNotIn("private payload", json.dumps(t))
            self.gx.refresh(t["id"])
            self.gx.create(self.submit)
            self.assertEqual(attempt.call_count, 1)
        self.assertEqual(self.gx.resolve(t["id"], dict(checked=True, requestId="remote1"))["status"], "running")
        self.stub.result = dict(status="done", video={"respect_moderation":False})
        self.assertEqual(self.gx.refresh(t["id"])["status"], "failed")

    def test_verified_and_keyless_mode(self):
        provider = GrokProvider(self.store.root, self.stub)
        self.assertFalse(provider.status()["verified"])
        with self.assertRaises(GrokError):
            provider.credential(provider.status()["fingerprint"], CATALOG[0]["id"])
        with patch.dict(os.environ, XAI_API_KEY=""):
            self.assertFalse(provider.status()["configured"])
            self.assertEqual(self.gx.preview(self.settings)["estimateCents"], 80)
            with self.assertRaises(GrokError):
                provider.verify("not-an-xai-key")

    def test_network_boundary(self):
        xai = XaiTransport()
        for url in ["http://vidgen.x.ai/v", "https://x.ai.evil/v", "https://x.ai@localhost/v",
                    "file:///C:/test", "https://192.168.0.4/a", "https://vidgen.x.ai:8443/v"]:
            with self.assertRaises(GrokError):
                xai.download(url)
        with patch.object(xai, "request", return_value={"models":[{"id":"ver","aliases":[CATALOG[0]["id"]]}]}) as query:
            self.assertEqual(xai.models("fake"), [CATALOG[0]["id"]])
            query.assert_called_once_with("fake", "/video-generation-models")

    def test_old_clips_remix_after_review(self):
        library = ClipLibrary(self.store)
        media = self.store.add_media("owned.mp4", "video/mp4", self.clip)
        clips = [library.add_owned(dict(sku="SOFA", site="DE", role=k, title="owned "+k, owned=True,
                                        mediaId=media["id"], text=self.rows[0]["text"])) for k in "HSC"]
        payload = dict(confirmed=True, libraryMix=True, productKey=self.product_key,
                       keepAudio=True, captions=True, rows=[dict(clipId=c["id"], duration=10) for c in clips])
        with self.assertRaises(ValueError):
            library.mix_payload(payload)
        for clip in clips:
            self.segments.review_clip(clip["id"], True, "checked")
        for change in (dict(productKey='["OTHER","DE"]'), dict(rows=payload["rows"][::-1]),
                       dict(rows=[dict(r,duration=9) for r in payload["rows"]]),dict(confirmed=False)):
            with self.assertRaises(ValueError):
                library.mix_payload(dict(payload, **change))
        job = self.store.create_job("mix", payload)
        r = Executor(self.store)(job, lambda p:None, lambda:False)
        folder = library.root/r["archive"]
        self.assertAlmostEqual(probe_video(folder/"成片.mp4")["duration"], 30, delta=.12)
        self.assertGreater((folder/"字幕.srt").read_text("utf8").count("-->"), 3)
        self.assertEqual(len(library.items()), 3)
        self.assertTrue((folder/"剪辑清单.json").is_file())
        self.assertEqual(library.mixes(library.items()), [])
        self.store.update_job(job["id"], status="done", result=r)
        edits = library.mixes(library.items())
        self.assertEqual(len(edits), 1)
        self.assertEqual(edits[0]["productKey"], self.product_key)
        self.assertEqual(library.root / edits[0]["relativePath"], folder / "成片.mp4")
        self.assertEqual(library.mixes([]), [])
        (folder / "成片.mp4").unlink()
        self.assertFalse(library.mixes(library.items())[0].get("archiveWarning"))
        self.assertTrue((folder / "成片.mp4").is_file())

    def test_captions_preserve_boundary(self):
        row = dict(start=3, end=12, text="Ein weiches Sofa. Der Hocker passt auf beide Seiten. So bleibt Platz.")
        cues = cues_for_shot(row)
        self.assertEqual(" ".join(c["text"] for c in cues), row["text"])
        self.assertEqual(cues[0]["start"], 3)
        self.assertEqual(cues[-1]["end"], 12)
        self.assertTrue(all(a["end"] == b["start"] for a,b in zip(cues,cues[1:])))
