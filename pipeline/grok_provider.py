"""xAI video API. Keys stay in the service account. No POST retries or redirects."""
import hashlib
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

BASE = "https://api.x.ai/v1"
RATIOS = ["9:16", "16:9", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9", "5:2"]
# Indicative base rates only, in US cents per second (official pricing table).
CATALOG = [
    dict(id="grok-imagine-video-1.5", name="Imagine 1.5", cents=8, maxRefs=14, refSeconds=15,
         fullHD=True, frames=True, voices=["eve", "leo"]),
    dict(id="grok-imagine-video-1.5-lite", name="Imagine 1.5 Lite", cents=2, maxRefs=0,
         fullHD=True, frames=False, voices=[]),
    dict(id="grok-imagine-video", name="Imagine Video", cents=5, maxRefs=7, refSeconds=10,
         fullHD=False, frames=False, voices=[]),
]
MAX_VIDEO = 200 * 1024 * 1024
RID = re.compile(r"[a-zA-Z0-9_-]{1,180}")


class GrokError(ValueError):
    """Safe for UI. Do not propagate response bodies, URLs or exception strings."""
    def __init__(self, message, code=0):
        super().__init__(message)
        self.code = code


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class XaiTransport:
    def __init__(self):
        self.opener = urllib.request.build_opener(NoRedirect())

    def request(self, key, path, body=None):
        req = urllib.request.Request(
            BASE + path, data=None if body is None else json.dumps(body, ensure_ascii=False).encode(),
            headers={"Authorization": "Bearer " + key, "Content-Type": "application/json",
                     "Accept": "application/json", "User-Agent": "MeiyingStudio/1.0"})
        try:
            with self.opener.open(req, timeout=15 if body is None else 75) as res:
                data = json.loads(res.read(2 * 1024 * 1024))
                if not isinstance(data, dict):
                    raise GrokError("xAI 返回的数据格式异常")
                return data
        except urllib.error.HTTPError as exc:
            descriptions = {400: "参数被拒绝，请检查模式、内容、图片与时长",
                            401: "密钥无效或已撤销，请在 Grok 设置中重新验证",
                            402: "API 余额不足，请检查 xAI 账单",
                            403: "无权访问，请检查团队权限、模型授权和 API 余额",
                            404: "未找到该模型、接口或任务",
                            413: "图片总量过大，请减少配图",
                            422: "输入不符合模型要求，请核对图片、文案和设置",
                            429: "已达调用限制，请检查额度或稍后再试"}
            exc.close()
            raise GrokError(f"xAI {exc.code} · " + descriptions.get(exc.code, "请求未正常完成"), exc.code) from None
        except (OSError, ValueError, TimeoutError):
            raise GrokError("暂时无法读取 xAI 响应，请检查本机网络") from None

    def models(self, key):
        try:
            rows = self.request(key, "/video-generation-models").get("models")
        except GrokError as exc:
            if exc.code != 404:
                raise
            rows = self.request(key, "/models").get("data")
        if not isinstance(rows, list):
            raise GrokError("未收到 xAI 模型列表，未更新配置")
        available = set()
        for entry in rows:
            if isinstance(entry, dict):
                available.add(entry.get("id"))
                available.update(entry.get("aliases") or [])
        return [m["id"] for m in CATALOG if m["id"] in available]

    def generate(self, key, payload):
        result = self.request(key, "/videos/generations", payload)
        rid = result.get("request_id")
        if not isinstance(rid, str) or not RID.fullmatch(rid):
            raise GrokError("未取得有效任务号")
        return rid

    def poll(self, key, rid):
        if not RID.fullmatch(rid):
            raise GrokError("任务号异常")
        return self.request(key, "/videos/" + rid)

    def download(self, url):
        # Deliberately separate from request(): never forward the API key to a CDN.
        p = urllib.parse.urlsplit(url)
        if (p.scheme != "https" or p.port not in (None, 443) or p.username is not None
                or not re.fullmatch(r"(?:[a-z0-9-]+\.)*x\.ai", p.hostname or "")):
            raise GrokError("未识别的视频下载域名，已暂停归档")
        try:
            with self.opener.open(urllib.request.Request(url), timeout=90) as res:
                if int(res.headers.get("Content-Length") or 0) > MAX_VIDEO:
                    raise GrokError("视频超过本机 200MB 限制")
                data = res.read(MAX_VIDEO + 1)
        except (OSError, urllib.error.URLError):
            raise GrokError("原片下载中断，请重新查询任务") from None
        if len(data) > MAX_VIDEO or data[4:8] != b"ftyp":
            raise GrokError("未收到有效的 MP4，请重新查询任务")
        return data


def fingerprint(key):
    return hashlib.sha256(key.encode()).hexdigest()[:24] if key else ""


def protect(data, decrypt=False):
    try:
        import win32crypt
        if decrypt:
            return win32crypt.CryptUnprotectData(data, None, None, None, 1)[1]
        return win32crypt.CryptProtectData(data, "Meiying xAI", None, None, None, 1)
    except Exception:
        raise GrokError("无法使用当前 Windows 账户加解密，请检查 pywin32 或使用服务环境变量 XAI_API_KEY") from None


class GrokProvider:
    def __init__(self, root, transport=None):
        self.transport = transport or XaiTransport()
        self.path = Path(root) / "credentials" / "xai-video.dpapi"
        self.lock = threading.RLock()
        self.cache = None

    def _load(self):
        env = os.environ.get("XAI_API_KEY", "").strip()
        if env:
            return env, "environment", self.cache or {}
        if self.path.exists():
            item = json.loads(protect(self.path.read_bytes(), decrypt=True))
            return item["key"], "windows", item
        return "", "", {}

    def status(self):
        with self.lock:
            key, source, item = self._load()
            verified = bool(key and item.get("fingerprint") == fingerprint(key))
            return dict(configured=bool(key), source=source, verified=verified, fingerprint=fingerprint(key),
                        verifiedAt=item.get("verifiedAt") if verified else None,
                        available=item.get("available", []) if verified else [], catalog=CATALOG, ratios=RATIOS)

    def verify(self, candidate=None):
        with self.lock:
            env = os.environ.get("XAI_API_KEY", "").strip()
            if candidate is not None and env:
                raise GrokError("服务使用 XAI_API_KEY，请在服务环境中更换密钥")
            key = candidate.strip() if isinstance(candidate, str) else self._load()[0]
            if not re.fullmatch(r"xai-[A-Za-z0-9_.-]{10,508}", key):
                raise GrokError("请填写 xAI 控制台创建的 xai- 开头的 API Key")
            expected = self._load()[0] if candidate is None else None
        available = self.transport.models(key)
        if not available:
            raise GrokError("已读取 xAI 账号，但没有可用的 Imagine 视频模型，请检查团队或模型权限。原配置未更换")
        meta = dict(fingerprint=fingerprint(key), available=available, verifiedAt=int(time.time()))
        with self.lock:
            if expected is not None and self._load()[0] != expected:
                raise GrokError("密钥已更换，请重新验证")
            if env:
                self.cache = meta
            else:
                sealed = protect(json.dumps(dict(meta, key=key)).encode())
                self.path.parent.mkdir(parents=True, exist_ok=True)
                tmp = self.path.with_suffix("." + uuid.uuid4().hex)
                tmp.write_bytes(sealed)
                tmp.replace(self.path)
            return self.status()

    def clear(self):
        with self.lock:
            if os.environ.get("XAI_API_KEY", "").strip():
                raise GrokError("当前密钥由服务环境提供，请在服务环境中移除")
            self.path.unlink(missing_ok=True)
            self.cache = None
            return self.status()

    def credential(self, expected, model=None):
        with self.lock:
            key, _, _ = self._load()
            if not key or fingerprint(key) != expected:
                raise GrokError("请先验证本任务使用的 xAI 密钥，密钥已变更或未配置")
            if model and model not in self.status()["available"]:
                raise GrokError("请先在 Grok 设置验证此模型的访问权限")
            return key
