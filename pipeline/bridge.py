"""工作台 ↔ 即梦 的本地桥：让页面上的「一键视频拆解」真正跑起来。

工作台是静态页面，不能直接开浏览器；这个进程常驻本机（默认 3015），
把请求转成 `python -m pipeline.reverse_workflow` 子进程（复用 `.runtime/edge-profile`
里已登录的 Edge 和 0 积分的 GLM 5.3 Flash），页面轮询进度，完成后自动回填。

启动：python -m pipeline.bridge --port 3015
接口：
  GET  /api/health
  POST /api/reverse {urls:[{videoId?,url}], force?, product?} -> {jobId}
  GET  /api/job/<id> -> {status: running|done, results:[{videoId,url,ok,analysis,error}], log}
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from pipeline import reverse_workflow as rw  # noqa: E402

CDP = rw.CDP
JOBS = ROOT / ".runtime" / "bridge-jobs"


def video_id_from_url(url: str) -> str:
    m = re.search(r"/video/(\d+)\.mp4", url or "")
    if m:
        return m.group(1)
    m = re.search(r"(\d{12,})", url or "")
    return m.group(1) if m else ""


def edge_ok() -> dict:
    probe = ROOT / ".runtime" / "probe_cdp.py"
    if not probe.exists():
        probe.write_text(
            "from playwright.sync_api import sync_playwright\n"
            f"with sync_playwright() as p:\n"
            f"    b=p.chromium.connect_over_cdp({CDP!r})\n"
            "    print('ok')\n",
            encoding="utf-8",
        )
    try:
        r = subprocess.run([sys.executable, str(probe)], capture_output=True, text=True, timeout=45)
        if r.returncode == 0:
            return {"ok": True, "message": "cdp ok"}
        message = (r.stderr or "").strip()[:300]
    except Exception as e:  # noqa: BLE001
        message = f"{type(e).__name__}: {e}"[:300]
    return {"ok": False, "message": message}


def read_job(job_id: str) -> dict:
    folder = JOBS / job_id
    meta = json.loads((folder / "job.json").read_text(encoding="utf-8"))
    proc = subprocess.Popen  # placeholder for type checkers
    status = "running"
    exit_code = None
    pid_file = folder / "pid.txt"
    pid = int(pid_file.read_text().strip()) if pid_file.exists() else 0
    if pid:
        try:
            out = subprocess.run(
                ["powershell", "-NoProfile", "-Command", f"(Get-Process -Id {pid} -ErrorAction SilentlyContinue).Id"],
                capture_output=True, text=True, timeout=20,
            )
            alive = bool((out.stdout or "").strip())
            if not alive:
                status = "done"
        except Exception:  # noqa: BLE001
            status = "done"
    if (folder / "exit.txt").exists():
        status = "done"
        try:
            exit_code = int((folder / "exit.txt").read_text().strip())
        except ValueError:
            exit_code = -1

    results = []
    for item in meta.get("items", []):
        vid = item.get("videoId") or video_id_from_url(item.get("url", ""))
        target = rw.ANALYSES / f"{vid}.json"
        row = {"videoId": vid, "url": item.get("url", ""), "title": item.get("title", ""), "sourceId": item.get("sourceId"), "sourceRev": item.get("sourceRev")}
        if target.exists():
            data = json.loads(target.read_text(encoding="utf-8"))
            analysis = data.get("analysis") or {}
            row["ok"] = False
            if analysis and data.get("policy_version") == 2:
                try:
                    rw.validate_analysis(analysis)
                    row["ok"] = True
                except ValueError as exc:
                    row["error"] = str(exc)
            elif analysis:
                row["error"] = "旧版反解需按新校对规则重新运行"
            row["analysis"] = analysis
            raw_file = rw.ANALYSES / f"{vid}.md"
            row["raw"] = raw_file.read_text(encoding="utf-8") if raw_file.exists() else ""
            row["md5"] = data.get("md5", "")
            row["duplicate_of"] = data.get("duplicate_of", "")
            if not analysis:
                row["error"] = data.get("failed_reason") or "未拿到结果"
        else:
            row["ok"] = False
            row["error"] = "尚未产出"
        results.append(row)
    if status == "done":
        for row in results:
            if not row.get("ok") and row.get("error") == "尚未产出":
                row["error"] = "任务结束但未产出结果，请查看日志"
    log_path = folder / "log.txt"
    log = log_path.read_text(encoding="utf-8", errors="replace")[-2500:] if log_path.exists() else ""
    return {"status": status, "exitCode": exit_code, "results": results, "log": log,
            "product": meta.get("product", "")}


class Handler(BaseHTTPRequestHandler):
    server_version = "MeiyingBridge/2.0"

    def _send(self, code: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        try:
            print("[bridge]", (fmt % args), flush=True)
        except Exception:  # noqa: BLE001
            pass

    def do_OPTIONS(self):
        self._send(204, {})

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/health":
            edge = edge_ok()
            cached = len(list(rw.ANALYSES.glob("*.json"))) if rw.ANALYSES.exists() else 0
            return self._send(200, {"ok": True, "edge": edge, "model": rw.FREE_MODEL, "cached": cached})
        m = re.fullmatch(r"/api/job/([0-9a-f\-]+)", path)
        if m:
            try:
                return self._send(200, {"ok": True, **read_job(m.group(1))})
            except FileNotFoundError:
                return self._send(404, {"ok": False, "error": "job 不存在"})
        return self._send(404, {"ok": False, "error": "not found"})

    def do_POST(self):
        if self.path.split("?")[0] != "/api/reverse":
            return self._send(404, {"ok": False, "error": "not found"})
        length = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            return self._send(400, {"ok": False, "error": "请求体不是 JSON"})
        urls = body.get("urls") or []
        if not urls:
            return self._send(400, {"ok": False, "error": "urls 为空"})

        health = edge_ok()
        if not health["ok"]:
            return self._send(200, {"ok": False, "error": "Edge 调试端口不可用：" + health["message"]})

        items = []
        if len(urls) > 100:
            return self._send(400, {"ok": False, "error": "单次最多100条，请分批提交"})
        for item in urls:
            if isinstance(item, str):
                item = {"url": item}
            vid = item.get("videoId") or video_id_from_url(item.get("url", ""))
            if not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", str(vid)):
                return self._send(400, {"ok": False, "error": "无法识别有效视频编号"})
            items.append({"videoId": vid, "url": item.get("url", ""), "title": item.get("title", ""), "sourceId": item.get("sourceId"), "sourceRev": item.get("sourceRev")})

        job_id = uuid.uuid4().hex[:12]
        folder = JOBS / job_id
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "job.json").write_text(
            json.dumps({"items": items, "product": body.get("product", ""), "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S")},
                       ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        queue = folder / "queue.json"
        queue.write_text(json.dumps({"items": items}, ensure_ascii=False, indent=2), encoding="utf-8")

        cmd = [sys.executable, "-m", "pipeline.reverse_workflow", "--queue", str(queue)]
        if body.get("product"):
            cmd += ["--product", str(body["product"])]
        if body.get("force"):
            cmd.append("--force")
        log_path = folder / "log.txt"
        env = dict(os.environ, PYTHONIOENCODING="utf-8")
        proc = subprocess.Popen(cmd, cwd=str(ROOT), stdout=log_path.open("w", encoding="utf-8"),
                                stderr=subprocess.STDOUT, env=env, creationflags=subprocess.CREATE_NO_WINDOW)
        (folder / "pid.txt").write_text(str(proc.pid), encoding="utf-8")

        # 后台等退出码，供页面判断结束
        def watch():
            code = proc.wait()
            (folder / "exit.txt").write_text(str(code), encoding="utf-8")

        import threading
        threading.Thread(target=watch, daemon=True).start()
        return self._send(200, {"ok": True, "jobId": job_id, "count": len(items)})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=3015)
    ap.add_argument("--host", default="0.0.0.0")
    args = ap.parse_args()
    JOBS.mkdir(parents=True, exist_ok=True)
    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"bridge v2 on http://127.0.0.1:{args.port}  (subprocess + Edge CDP {CDP}, 模型 {rw.FREE_MODEL})", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
