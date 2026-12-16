"""Local-only, text-only Codex handoff. The CLI owns its own login."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import time

_LOCK = threading.Lock()
_TASKS = {}
_LOGIN = None
_FLAGS = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def executable():
    # The npm launcher can reference a superseded Desktop installation.
    path = shutil.which("codex.exe" if os.name == "nt" else "codex")
    if not path and os.name == "nt":
        folder = Path(os.getenv("LOCALAPPDATA", "")) / "OpenAI/Codex/bin"
        path = max(folder.glob("*/codex.exe"), key=lambda p: p.stat().st_mtime, default=None)
    return str(path) if path else None


def session():
    cli = executable()
    if not cli:
        return dict(ready=False, installed=False, message="未找到本机 Codex，可复制任务到 Codex 对话。")
    try:
        result = subprocess.run([cli, "login", "status"], capture_output=True, timeout=8,
                                creationflags=_FLAGS, cwd=tempfile.gettempdir())
    except (OSError, subprocess.TimeoutExpired):
        return dict(ready=False, installed=True, message="暂时无法检测登录，请稍后重试。")
    ready = result.returncode == 0
    return dict(ready=ready, installed=True, message="本机 Codex 已登录" if ready else
                "请登录本机 Codex，完成后点击「检查登录」。也可以复制任务到 Codex 对话。")


def login():
    global _LOGIN
    with _LOCK:
        state = session()
        if state["ready"] or not state["installed"]:
            return state
        if _LOGIN is None or _LOGIN.poll() is not None:
            _LOGIN = subprocess.Popen([executable(), "login"], stdin=subprocess.DEVNULL,
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                      creationflags=_FLAGS, cwd=tempfile.gettempdir())
    return dict(ready=False, installed=True, message="请在浏览器完成 Codex 登录，再回来检查。")


def task_info(text):
    if not isinstance(text, str) or len(text) > 60000 or not text.startswith("请为我方商品做短视频智能改编"):
        raise ValueError("请从当前商品重新生成 Codex 任务。")
    try:
        spec = json.loads(text.rsplit("\n\n", 1)[-1])
        if not (re.fullmatch(r"CREATE-[a-fA-F0-9]+", spec["requestId"])
                and len(json.loads(spec["productKey"])) == 2 and 1 <= len(spec["shots"]) <= 50):
            raise ValueError
    except (KeyError, ValueError, TypeError, AttributeError):
        raise ValueError("商品或镜头信息缺失，请重新保存编排。") from None
    return spec


def write_script(text, spec):
    with tempfile.TemporaryDirectory(prefix="studio-script-") as folder:
        out = Path(folder) / "result.json"
        cmd = [executable(), "exec", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check",
               "--sandbox", "read-only", "--disable", "shell_tool", "--disable", "plugins",
               "--disable", "hooks", "--disable", "multi_agent", "-c", 'web_search="disabled"',
               "--color", "never", "-o", str(out), "-"]
        instruction = "只写商品脚本。不要调用工具、运行命令、读写文件或联网。仅按下面任务返回 JSON。\n"
        result = subprocess.run(cmd, cwd=folder, input=(instruction + text).encode("utf8"), timeout=300,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=_FLAGS)
        if result.returncode or not out.is_file():
            raise ValueError("本机写稿未完成，请检查 Codex 登录、网络与可用额度，或使用手动回填。")
        raw = out.read_text(encoding="utf-8-sig").strip()
        if not raw or len(raw) > 100000:
            raise ValueError("Codex 返回为空或过长，请缩减单次镜头数后再试。")
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw).strip()
        try:
            doc = json.loads(raw)
        except ValueError:
            raise ValueError("Codex 未返回完整 JSON，请复制任务到对话继续。") from None
        if not isinstance(doc, dict) or any(doc.get(k) != spec[k] for k in ("requestId", "productKey")):
            raise ValueError("返回稿与本次编排不一致，已保留原稿。")
        return raw


def _run(key, text, spec):
    try:
        info = dict(state="done", raw=write_script(text, spec))
    except subprocess.TimeoutExpired:
        info = dict(state="failed", message="写稿超过 5 分钟，已停止等待。可手动回填。")
    except ValueError as exc:
        info = dict(state="failed", message=str(exc))
    except Exception:
        info = dict(state="failed", message="无法启动本机 Codex，请检查安装和登录。")
    with _LOCK:
        _TASKS[key].update(info, at=time.monotonic())


def submit(text, regenerate=False):
    spec = task_info(text)
    key = hashlib.sha256(text.encode("utf8")).hexdigest()
    with _LOCK:
        now = time.monotonic()
        for k in list(_TASKS):
            if now - _TASKS[k]["at"] > 3600:
                del _TASKS[k]
        old = _TASKS.get(key)
        if old and (old["state"] == "running" or old["state"] == "done" and not regenerate):
            return dict(id=key, **old)
        if any(item["state"] == "running" for item in _TASKS.values()):
            raise ValueError("本机 Codex 正在写另一份稿件，请稍后提交。")
        auth = session()
        if not auth["ready"]:
            raise ValueError(auth["message"])
        _TASKS[key] = dict(state="running", at=now)
        threading.Thread(target=_run, args=(key, text, spec), daemon=True).start()
        return dict(id=key, state="running")


def handle(handler, path, method):
    host = handler.headers.get("Host", "").lower()
    origin = handler.headers.get("Origin")
    if (handler.client_address[0] not in ("127.0.0.1", "::1")
            or not re.fullmatch(r"(localhost|127\.0\.0\.1)(:\d{1,5})?", host)
            or origin not in ("http://127.0.0.1:3014", "http://localhost:3014", "http://" + host)):
        return handler.send(403, {"ok": False, "error": "请在本机工作台使用 Codex。"})
    if method == "POST":
        if (handler.headers.get_content_type() != "application/json"
                or not 0 < int(handler.headers.get("Content-Length", 0)) <= 240000):
            raise ValueError("请检查输入格式和内容长度。")
        body = handler.body()
        if path == "/api/codex/login":
            return handler.send(200, dict(ok=True, **login()))
        if path == "/api/codex/script":
            return handler.send(200, dict(ok=True, **submit(body.get("task"), body.get("regenerate") is True)))
    if method == "GET":
        if path == "/api/codex/status":
            return handler.send(200, dict(ok=True, **session()))
        if re.fullmatch("/api/codex/script/[a-f0-9]{64}", path):
            with _LOCK:
                row = _TASKS.get(path.rsplit("/", 1)[1])
                if row:
                    return handler.send(200, dict(ok=True, **row))
    return handler.send(404, {"ok": False, "error": "未找到任务，请返回编排重新打开。"})
