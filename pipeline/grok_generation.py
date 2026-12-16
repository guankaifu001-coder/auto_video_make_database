"""Durable Grok shot tasks. Automatic work only polls known provider IDs."""
import json
import re
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from pipeline.grok_provider import GrokProvider, GrokError, RID
from pipeline.grok_shot import preview, video_body
from pipeline.segment_store import SegmentStore
from pipeline.workflow_store import Conflict

UNKNOWN = "未取得 xAI 任务号，可能已受理。请先在 xAI 控制台核对用量。本机不会自动重发。"
ACTIVE = ("submitting", "running", "downloading", "unknown", "paused")


class GrokGeneration:
    def __init__(self, store, provider=None, synchronous=False):
        self.store = store
        self.segments = SegmentStore(store)
        self.provider = provider or GrokProvider(store.root)
        self.transport = self.provider.transport
        self.sync = synchronous
        self.lock = threading.RLock()
        self.active = set()
        self.stop = threading.Event()
        self.pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="grok")
        with store.connect() as c:
            c.executescript("""
                CREATE TABLE IF NOT EXISTS grok_tasks (
                    id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, segment TEXT NOT NULL,
                    state TEXT NOT NULL, updated REAL NOT NULL, record TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS grok_tasks_segment ON grok_tasks(segment, state);
            """)

    def start_observer(self):
        # Run recovery only under the workflow server's exclusive worker lock.
        for task in self._unfinished():
            if task["status"] == "submitting":
                self._save(task, "unknown", UNKNOWN)
        threading.Thread(target=self._observe, name="grok-observer", daemon=True).start()

    def stop_observer(self):
        self.stop.set()
        self.pool.shutdown(wait=False, cancel_futures=True)

    def _unfinished(self):
        with self.store.connect() as c:
            return [json.loads(r[0]) for r in c.execute(
                "SELECT record FROM grok_tasks WHERE state IN ('running','submitting','downloading')")]

    def _observe(self):
        while not self.stop.wait(3):
            try:
                for t in self._unfinished():
                    if t.get("requestId") and t.get("checkAt", 0) <= time.time():
                        self.refresh(t["id"])
            except Exception:
                # Keep other products observable even after a transient DB error.
                continue

    def get(self, tid):
        with self.store.connect() as c:
            row = c.execute("SELECT record FROM grok_tasks WHERE id=?", (tid,)).fetchone()
        if not row:
            raise KeyError("Grok 任务不存在")
        return json.loads(row[0])

    def list(self, plan_id=None):
        with self.store.connect() as c:
            if plan_id:
                rows = c.execute("SELECT record FROM grok_tasks WHERE json_extract(record,'$.settings.planId')=? "
                                 "ORDER BY updated DESC", (plan_id,))
            else:
                rows = c.execute("SELECT record FROM grok_tasks ORDER BY updated DESC LIMIT 200")
            return [json.loads(r[0]) for r in rows]

    def _save(self, t, state, message):
        t.update(status=state, message=message, updated=time.time())
        with self.store.connect() as c:
            c.execute("UPDATE grok_tasks SET record=?,state=?,updated=? WHERE id=?",
                      (json.dumps(t, ensure_ascii=False), state, t["updated"], t["id"]))

    def _schedule(self, tid, callback):
        with self.lock:
            if tid in self.active:
                return
            self.active.add(tid)

        def run():
            try:
                callback(self.get(tid))
            finally:
                with self.lock:
                    self.active.discard(tid)
        if self.sync:
            run()
        else:
            self.pool.submit(run)

    def preview(self, settings):
        return preview(self.segments, settings, self.provider.status())

    def create(self, data):
        token = data.get("idempotencyKey")
        if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{12,100}", token):
            raise GrokError("缺少有效的防重复任务编号")
        if data.get("approved") is not True:
            raise GrokError("请先确认本镜头上传和 xAI 计费")
        quote = self.preview(data["settings"])
        if quote["signature"] != data.get("signature"):
            raise Conflict("镜头、密钥或费用已变化，请重新预览")
        s = quote["settings"]
        self.provider.credential(quote["providerFingerprint"], s["model"])
        tid = uuid.uuid4().hex
        now = time.time()
        task = dict(quote, id=tid, created=now, updated=now, status="submitting", message="正在准备并提交至 xAI")
        with self.store.connect() as c:
            c.execute("BEGIN IMMEDIATE")
            prior = c.execute("SELECT record FROM grok_tasks WHERE token=?", (token,)).fetchone()
            if prior:
                old = json.loads(prior[0])
                if old["signature"] != quote["signature"]:
                    raise Conflict("任务编号已用于其他请求")
                return old
            if c.execute("SELECT id FROM grok_tasks WHERE segment=? AND state IN (?,?,?,?,?)",
                         (s["segmentId"], *ACTIVE)).fetchone():
                raise Conflict("此镜头已有未结束的 Grok 任务，请先查询原任务，避免重复计费")
            c.execute("INSERT INTO grok_tasks VALUES (?,?,?,?,?,?)",
                      (tid, token, s["segmentId"], task["status"], now, json.dumps(task, ensure_ascii=False)))
        self._schedule(tid, self._submit)
        return self.get(tid)

    def _submit(self, t):
        sent = False
        try:
            body = video_body(self.store, t["settings"])
            key = self.provider.credential(t["providerFingerprint"], t["settings"]["model"])
            sent = True
            rid = self.transport.generate(key, body)
            t.update(requestId=rid, checkAt=time.time() + 4)
            self._save(t, "running", "xAI 已受理，后台会自动查询并归档原片")
        except Exception as exc:
            rejected = isinstance(exc, GrokError) and exc.code in (400, 401, 402, 403, 404, 413, 422, 429)
            if sent and not rejected:
                self._save(t, "unknown", UNKNOWN)
            else:
                self._save(t, "failed", str(exc) if isinstance(exc, GrokError) else "本机准备输入失败，未提交到 xAI")

    def refresh(self, tid):
        task = self.get(tid)
        if task["status"] in ("running", "downloading", "paused") and task.get("requestId"):
            self._schedule(tid, self._poll)
        return self.get(tid)

    def resolve(self, tid, data):
        with self.lock:
            t = self.get(tid)
            if tid in self.active or t["status"] not in ("unknown", "paused") or data.get("checked") is not True:
                raise GrokError("请先核对原任务状态和用量")
            rid = str(data.get("requestId") or "").strip()
            if rid:
                if t.get("requestId") or not RID.fullmatch(rid):
                    raise GrokError("无效的 xAI 任务号")
                t.update(requestId=rid, checkAt=time.time(), errors=0)
                self._save(t, "running", "将按手动提供的任务号查询，请在审片时核对商品")
            else:
                self._save(t, "archived", "已人工核对并停止本机跟进。此操作不撤销远端计费。")
            return t

    def _poll(self, t):
        try:
            if not t.get("mediaId"):
                key = self.provider.credential(t["providerFingerprint"])
                result = self.transport.poll(key, t["requestId"])
                status = result.get("status")
                if status in ("pending", "processing", "running", "queued"):
                    progress = result.get("progress")
                    if type(progress) in (float, int) and 0 <= progress <= 99:
                        t["progress"] = int(progress)
                    t.update(checkAt=time.time() + 8, errors=0)
                    self._save(t, "running", "正在生成，关闭页面后本机后台继续查询")
                    return
                video = result.get("video") or {}
                if status in ("failed", "expired", "cancelled", "canceled", "rejected") or video.get("respect_moderation") is False:
                    message = "结果已过期" if status == "expired" else "生成失败或未通过内容审核"
                    self._save(t, "failed", "xAI " + message + "，请核对控制台记录。未自动重发。")
                    return
                if status != "done" or not video.get("url"):
                    raise GrokError("暂未取得可下载的结果")
                self._save(t, "downloading", "生成完成，正在下载原片")
                data = self.transport.download(video["url"])
                media = self.store.add_media("Grok-" + t["settings"]["code"] + ".mp4", "video/mp4", data)
                t.update(mediaId=media["id"], progress=100)
                self._save(t, "downloading", "原片已保存，正在核验并回填")
            sid = t["settings"]["segmentId"]
            clip = next((c for c in self.segments.list_clips(sid) if c["mediaId"] == t["mediaId"]), None)
            if not clip:
                clip = self.segments.add_clip(sid, t["mediaId"])
            t["clip"] = {k: clip[k] for k in ("id", "url", "version", "segmentId")}
            self._save(t, "done", f"原片已归入当前镜头 v{clip['version']}，请审片")
        except Exception as exc:
            retries = t.get("errors", 0) + 1
            t.update(errors=retries, checkAt=time.time() + min(120, 5 * 2 ** min(5, retries)))
            paused = retries >= 6 or isinstance(exc, GrokError) and exc.code in (401, 403)
            message = str(exc) if isinstance(exc, GrokError) else "查询或本地归档失败"
            self._save(t, "paused" if paused else "running",
                       message + ("。请手动查询原任务。" if paused else "。稍后自动查询。") + "不会再次提交生成。")
