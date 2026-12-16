"""Read already rendered videos from a previously linked Dreamina canvas."""
import re
import threading
from pathlib import Path
from pipeline.dreamina_bridge import run_cli
from pipeline.dreamina_canvas_flow import read_nodes
from pipeline.clip_library import ClipLibrary
from pipeline.segment_store import probe_video

LOCK = threading.Lock()


def linked_jobs(store):
    with store.connect() as c:
        ids = c.execute(f"SELECT id FROM {store.job_table} WHERE kind='dreamina_sync' AND status='done' ORDER BY created DESC").fetchall()
    jobs = []
    for row in ids:
        job = store.get_job(row[0])
        result = job["result"]
        if result.get("linked") and result.get("clips"):
            jobs.append(dict(id=job["id"], productKey=job["payload"]["packet"]["productKey"],
                             projectId=result["projectId"], created=job["created"]))
    return jobs


def cache_file(store, project_id, rid):
    if not all(re.fullmatch("[0-9a-f-]{36}", s) for s in (project_id, rid)):
        raise ValueError("即梦资源标识无效")
    return store.root / "dreamina-imports" / project_id / (rid + ".mp4")


def archive_resource(store, job, mapping, rid, file):
    pid = job["result"]["projectId"]
    packet = job["payload"]["packet"]
    shot = next(s for s in packet["shots"] if s["id"] == mapping["shotId"])
    product = packet["product"]
    if not 0 < file.stat().st_size <= 200 * 1024 * 1024:
        raise ValueError("视频文件过大或为空")
    info = probe_video(file)
    media = store.add_media("即梦-" + shot["id"] + ".mp4", "video/mp4", file.read_bytes())
    # Web users may have changed timing or prompt. Preserve the original text as
    # provenance, never burn an 18s script onto a 5s clip automatically.
    facts = [f for f in product["facts"] if f.get("verified") and f["id"] in shot["factIds"]]
    origin = dict(provider="jimeng", projectId=pid, nodeId=mapping["nodeId"], resourceId=rid,
                  sourceDuration=mapping["duration"], sourceText=shot["text"], shotId=shot["id"])
    return ClipLibrary(store).add_owned(
        dict(sku=product["asin"], site=product["market"], role=shot["kind"], title=shot["title"],
             mediaId=media["id"], owned=True, language=packet["language"],
             text=shot["text"] if abs(info["duration"]-mapping["duration"]) < .15 else ""),
        source=dict(product=dict(name=product["name"], verifiedFacts=facts), factIds=[f["id"] for f in facts],
                    visual=shot["visual"], origin=origin))


def pull_linked(store, job_id, cli=run_cli):
    if not LOCK.acquire(blocking=False):
        raise ValueError("正在从即梦同步，请稍后刷新视频库")
    try:
        if job_id not in {j["id"] for j in linked_jobs(store)}:
            raise ValueError("请先将已审稿关联到即梦画布")
        job = store.get_job(job_id)
        pid = job["result"]["projectId"]
        mapping = job["result"]["clips"]
        nodes = read_nodes(cli, pid, [m["nodeId"] for m in mapping], lambda: False)
        imported, waiting = [], 0
        for row in mapping:
            node = nodes[row["nodeId"]]
            rid = node.get("currentResourceId")
            if node.get("type") != "video" or node.get("status") != "success" or not rid:
                waiting += 1
                continue
            file = cache_file(store, pid, rid)
            if not file.exists():
                file.parent.mkdir(parents=True, exist_ok=True)
                tmp = file.with_suffix(".part.mp4")
                cli(["resource","download",rid,"--project-id",pid,"--output",tmp])
                probe_video(tmp)
                tmp.replace(file)
            imported.append(archive_resource(store, job, row, rid, file))
        return {"clips":imported, "waiting":waiting}
    finally:
        LOCK.release()
