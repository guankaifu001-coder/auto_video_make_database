"""Local, product-scoped clip archive and assembly of previously reviewed footage."""
import json
import re
import shutil
import threading
import time
import uuid
from pathlib import Path

from pipeline.segment_store import SegmentStore, digest, number, safe_name

ROOT = Path(__file__).resolve().parent.parent
ROLES = {"H": "01_钩子", "S": "02_卖点", "C": "03_收尾", "F": "04_成片"}
LOCK = threading.RLock()


def archive_root(store):
    root = ROOT if store.root.resolve() == (ROOT / ".runtime/workflow").resolve() else store.root
    return root / "本地视频库"


def product_dir(key):
    code, site = json.loads(key)
    return f"{safe_name(code)}_{safe_name(site)}_{digest(key)[:8]}"


def copy_file(source, dest):
    if dest.is_file() and dest.stat().st_size == source.stat().st_size:
        return
    dest.parent.mkdir(exist_ok=True, parents=True)
    tmp = dest.with_suffix("." + uuid.uuid4().hex + ".tmp")
    shutil.copyfile(source, tmp)
    tmp.replace(dest)


def is_fixture(row, data):
    # The original workflow contains protocol test uploads under a real ASIN.
    return (json.loads(row["product_key"])[0].startswith("QA-") or
            bool(re.search(r"\bQA\b|协议交互测试|静态验收标记|静态主图验收|协议测试片|测试镜头",
                           data["title"] + " " + row["review_note"] + " " + row["media_name"], re.I)))


class ClipLibrary:
    def __init__(self, store):
        self.store = store
        self.root = archive_root(store)

    def items(self, cid=None, save=False):
        sql = """SELECT c.*,s.kind,s.code,s.data,s.product_key,m.name media_name
                 FROM segment_clips c JOIN segment_units s ON s.id=c.segment_id
                 JOIN media m ON m.id=c.media_id """
        with self.store.connect() as c:
            rows = c.execute(sql + ("WHERE c.id=?" if cid else "ORDER BY c.created DESC"),
                             (cid,) if cid else ()).fetchall()
        result = []
        for row in rows:
            data = json.loads(row["data"])
            if is_fixture(row, data):
                continue
            key = row["product_key"]
            product = data["product"]
            facts = [f for f in product.get("verifiedFacts", []) if f["id"] in (data.get("factIds") or [])]
            mid = row["media_id"]
            role = row["kind"]
            name = re.sub(r"[^\w -]", "_", data["title"])[:34].strip()
            folder = self.root / product_dir(key) / ROLES[role]
            dest = folder / f"{row['code']}_{name}_v{row['version']:02}_{row['id'][:8]}.mp4"
            item = dict(id=row["id"], segmentId=row["segment_id"], productKey=key,
                        product=product.get("name") or json.loads(key)[0], role=role, title=data["title"],
                        text=data.get("text") or "", code=row["code"], version=row["version"],
                        facts=[{"id": f["id"], "text": f["text"]} for f in facts], mediaId=mid,
                        language=data.get("language") or self._language(data.get("prompt", "")),
                        metadata=json.loads(row["metadata"]), reviewed=bool(row["reviewed"]),
                        reviewNote=row["review_note"], created=row["created"],
                        source=data.get("origin"), duration=data["duration"], url="/api/clips/" + row["id"] + "/video.mp4",
                        relativePath=str(dest.relative_to(self.root)))
            if save:
                with LOCK:
                    src = Path(row["path"])
                    if not src.is_file():
                        item["unavailable"] = True
                    else:
                        try:
                            copy_file(src, dest)
                            sidecar = dest.with_suffix(".json")
                            text = json.dumps(item, ensure_ascii=False, indent=2)
                            if not sidecar.is_file() or sidecar.read_text("utf8") != text:
                                sidecar.write_text(text, encoding="utf8")
                        except (OSError, UnicodeError):
                            item["archiveWarning"] = "原片已保留，本地副本未完整保存。检查磁盘空间或权限后点刷新重试。"
            result.append(item)
        return result

    @staticmethod
    def _language(prompt):
        match = re.search(r"语言：([a-zA-Z-]{2,12})", prompt)
        return match[1] if match else ""

    def add_owned(self, p, source=None):
        """Upload an already shot local MP4, with explicit ownership and product tags."""
        sku, site = [str(p.get(k) or "").strip() for k in ("sku", "site")]
        role, title = p.get("role"), str(p.get("title") or "").strip()
        if (not re.fullmatch(r"[\w.-]{1,100}", sku) or not re.fullmatch(r"[\w-]{1,12}", site)
                or role not in ROLES or not 1 <= len(title) <= 120 or sku.startswith("QA-")):
            raise ValueError("请填写商品编号、站点、分类和片段名称")
        if p.get("owned") is not True:
            raise ValueError("请确认已取得本片使用权且商品归属正确")
        media = self.store.media(p.get("mediaId"))
        if media["mime"] != "video/mp4":
            raise ValueError("请上传 MP4 原片")
        from pipeline.segment_store import probe_video
        metadata = probe_video(media["path"])
        key = json.dumps([sku, site], ensure_ascii=False, separators=(",", ":"))
        label = str(p.get("fact") or title).strip()[:400]
        facts = [{"id": "OWN", "text": label}] if role == "S" else []
        text = str(p.get("text") or "").strip()[:3000]
        item = dict(kind=role, title=title, text=text, visual=title, product={"name": sku, "verifiedFacts": facts},
                    duration=metadata["duration"], factIds=[f["id"] for f in facts], prompt="本机导入",
                    language=str(p.get("language") or "")[:16], sourceMedia=media["id"])
        if p.get("planName"):
            from pipeline.video_package import refill_info
            plan = refill_info(self.store, p["planName"])
            take = next((r for r in plan["takes"] if r["id"] == p.get("take")), None) if plan else None
            if not take or (sku, site, role) != (plan["sku"], plan["site"], take["kind"]):
                raise ValueError("方案与商品、站点或片段分类不一致，请重新选择。")
            item.update(language=plan.get("language", ""),
                        origin=dict(provider="grok-web", plan=plan["name"], take=take["id"],
                                    shot=take["shot"], image=take["image"], factIds=take["factIds"],
                                    sourceDuration=take["duration"]))
        if source:
            item.update(source)
        sid = digest({"key": key, "data": item})[:32]
        with LOCK:
            with self.store.connect() as c:
                c.execute("BEGIN IMMEDIATE")
                old = c.execute("SELECT id FROM segment_clips WHERE segment_id=? AND media_id=?",
                                (sid, media["id"])).fetchone()
                if old:
                    return self.items(old[0], save=True)[0]
                count = c.execute("SELECT COUNT(*) FROM segment_units WHERE product_key=? AND kind=?",
                                  (key, role)).fetchone()[0]
                code = f"{role}{count+1:03}"
                folder = self.store.root / "products" / product_dir(key) / code
                folder.mkdir(exist_ok=True, parents=True)
                c.execute("INSERT OR IGNORE INTO segment_units VALUES (?,?,?,?,?,?,?)",
                          (sid, key, role, code, json.dumps(item, ensure_ascii=False), str(folder), time.time()))
            clip = SegmentStore(self.store).add_clip(sid, media["id"])
            saved = self.items(clip["id"], save=True)
            if not saved:
                raise ValueError("测试片已保留在原始记录中，不计入视频库")
            return saved[0]

    def mix_payload(self, payload):
        rows = payload.get("rows") or []
        key = payload.get("productKey")
        if not 1 <= len(rows) <= 20 or len(set(r["clipId"] for r in rows)) != len(rows):
            raise ValueError("请勾选 1–20 个不重复的片段")
        if payload.get("confirmed") is not True:
            raise ValueError("请确认本次商品、顺序、口播与字幕")
        shots, kinds, elapsed = [], "", 0
        for row in rows:
            cid = row["clipId"]
            records = self.items(cid)
            if not records or records[0]["productKey"] != key:
                raise ValueError("片段不属于同一商品和站点")
            item = records[0]
            if not item["reviewed"]:
                raise ValueError("只能复用已审片的版本，请刷新视频库")
            clip = SegmentStore(self.store).clip(cid)
            duration, start = number(row["duration"]), number(row.get("in", 0))
            if start < 0 or duration < .1 or start + duration > clip["metadata"]["duration"] + .04:
                raise ValueError("裁剪时间超过原片范围")
            text = row.get("text", item["text"])
            if not isinstance(text, str) or len(text) > 3000:
                raise ValueError("字幕过长，请检查文案")
            kinds += item["role"]
            end = round(elapsed + duration, 3)
            shots.append(dict(start=elapsed, end=end, mediaPath=clip["path"], kind="video",
                              inPoint=start, noLoop=True, text=text.strip(), title=item["title"],
                              segmentId=item["segmentId"], clipId=cid, clipVersion=item["version"],
                              hasAudio=clip["metadata"]["hasAudio"], facts=item["facts"], role=item["role"]))
            elapsed = end
        if not re.fullmatch("H*S+C*", kinds):
            raise ValueError("请至少选择一个卖点，钩子与收尾可选并按顺序排列")
        if not 30 <= elapsed <= 50:
            raise ValueError("新混剪成片需要 30–50 秒，请调整片段或裁剪")
        pid = digest([key, rows, bool(payload.get("captions")), bool(payload.get("keepAudio"))])[:32]
        return dict(planId=pid, productKey=key, shots=shots, libraryMix=True,
                    plan={"relativePath": str(Path("remixes") / product_dir(key) / pid)},
                    keepClipAudio=bool(payload.get("keepAudio")), captions=bool(payload.get("captions")),
                    burnCaptions=bool(payload.get("captions")))

    def export_mix(self, key, job_id, output):
        dest = self.root / product_dir(key) / "04_成片" / job_id[:12]
        for src, filename in [("video.mp4", "成片.mp4"), ("subtitles.srt", "字幕.srt"),
                              ("mix-manifest.json", "剪辑清单.json")]:
            copy_file(output / src, dest / filename)
        return str(dest.relative_to(self.root))

    def mixes(self, items):
        """List completed edits from real clips, including edits made from the canvas."""
        keys = {item["id"]: item["productKey"] for item in items}
        with self.store.connect() as c:
            tables = [self.store.job_table]
            if self.store.job_table != "jobs" and c.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='jobs'").fetchone():
                tables.append("jobs")
            rows = c.execute(" UNION ALL ".join(
                f"SELECT id, updated, payload, result FROM {table} WHERE kind='mix' AND status='done'"
                for table in tables) + " ORDER BY updated DESC").fetchall()
        result = [dict(**item, count=1, imported=True) for item in items if item.get("role")=="F"]
        for row in rows:
            payload, output = json.loads(row["payload"]), json.loads(row["result"])
            refs = payload.get("rows") or []
            if not refs or any(r.get("clipId") not in keys for r in refs):
                continue
            key, jid = keys[refs[0]["clipId"]], row["id"]
            source = self.store.root / "outputs" / jid
            dest = self.root / product_dir(key) / "04_成片" / jid[:12] / "成片.mp4"
            item = dict(id=jid, productKey=key, created=row["updated"], duration=output.get("duration"),
                        count=len(refs), url=f"/api/output/{jid}/video.mp4",
                        subtitleUrl=f"/api/output/{jid}/subtitles.srt", relativePath=str(dest.relative_to(self.root)))
            if not (source / "video.mp4").is_file():
                item["unavailable"] = True
                if not dest.is_file():
                    item["archiveWarning"] = "找不到成片文件，请检查本机目录。"
            elif not dest.is_file() or output.get("archiveWarning"):
                try:
                    with LOCK:
                        self.export_mix(key, jid, source)
                except OSError:
                    item["archiveWarning"] = "本地副本未完整保存，成片仍可下载。检查磁盘空间或权限后点刷新重试。"
            result.append(item)
        return sorted(result, key=lambda item:item["created"], reverse=True)


def archive_clip(store, result):
    try:
        items = ClipLibrary(store).items(result["id"], save=True)
        if items:
            if items[0].get("archiveWarning"):
                result["archiveWarning"] = items[0]["archiveWarning"]
            elif not items[0].get("unavailable"):
                result["archivePath"] = items[0]["relativePath"]
    except OSError:
        # Never lose a provider result or submit it again due to a failed export.
        result["archiveWarning"] = "本机导出失败，原片已保留。打开视频库可重新同步。"
    return result
