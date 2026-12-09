"""检查候选视频链接是否可下载（Kalodata CDN 部分视频 403），把结果写回推荐文件。

python -m pipeline.link_check --file demo/catalog/recommend-GB-沙发.json
"""

from __future__ import annotations

import argparse
import json
import urllib.request
from pathlib import Path


def check(url: str, timeout: int = 20) -> tuple[int, int]:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Range": "bytes=0-1023"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, int(resp.headers.get("Content-Length") or 0)
    except Exception as exc:
        return getattr(exc, "code", 0) or 0, 0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--file", required=True)
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()

    path = Path(args.file)
    data = json.loads(path.read_text(encoding="utf-8"))
    items = data.get("items") or []
    if args.limit:
        items = items[: args.limit]

    live = 0
    for number, item in enumerate(items, start=1):
        for video in item.get("videos") or []:
            if not isinstance(video, dict) or not video.get("url"):
                continue
            if video.get("status") == "ok":
                live += 1
                continue
            status, size = check(video["url"])
            video["status"] = "ok" if status in (200, 206) else f"http-{status}"
            video["size"] = size
            if video["status"] == "ok":
                live += 1
        print(f"{number:02d} {item.get('title', '')[:36]:36s}", [v.get("status") for v in item.get("videos") or []])

    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n可下载视频 {live} 条 / 候选 {len(items)} 个，已写回 {path}")


if __name__ == "__main__":
    main()
