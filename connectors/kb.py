"""美鹰知识库只读连接器（通过 X-Myhome-Token，仅 GET）。

仅依赖标准库。token 读取顺序：
1. 环境变量 MEIYING_KB_TOKEN
2. 文件 %MEIYING_KB_TOKEN_FILE% 或默认
   C:/Users/Administrator/Desktop/knowledge/meiying_knowledge/.runtime/read-token.txt
"""
from __future__ import annotations

import json
import os
import urllib.parse
import urllib.request
from pathlib import Path

DEFAULT_BASE = os.environ.get("MEIYING_KB_URL", "http://127.0.0.1:3004")
DEFAULT_TOKEN_FILE = Path(os.environ.get(
    "MEIYING_KB_TOKEN_FILE",
    r"C:\Users\Administrator\Desktop\knowledge\meiying_knowledge\.runtime\read-token.txt",
))


def token() -> str:
    env = (os.environ.get("MEIYING_KB_TOKEN") or "").strip()
    if env:
        return env
    return DEFAULT_TOKEN_FILE.read_text(encoding="utf-8").strip()


def get(path: str, params: dict | None = None, timeout: int = 60) -> dict:
    url = DEFAULT_BASE + path
    if params:
        url += "?" + urllib.parse.urlencode({k: v for k, v in params.items() if v not in (None, "")})
    req = urllib.request.Request(url, headers={
        "X-Myhome-Token": token(),
        "Accept": "application/json",
    })
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def search(q: str, kind: str = "product", code: str = "") -> list[dict]:
    return get("/api/v1/search", {"q": q, "kind": kind, "code": code}).get("results", [])


def product(code: str) -> dict | None:
    try:
        return get("/api/v1/product", {"code": code}).get("product")
    except urllib.error.HTTPError as err:
        if err.code == 404:
            return None
        raise


def sources(code: str) -> list[dict]:
    return get("/api/v1/sources", {"code": code}).get("results", [])


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1:
        code = sys.argv[1]
        print(json.dumps(product(code), ensure_ascii=False, indent=2)[:4000])
    else:
        print(json.dumps(search("沙发", "product")[:3], ensure_ascii=False, indent=2)[:2000])
