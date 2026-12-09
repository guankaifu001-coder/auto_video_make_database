"""把三品类产品库导出成前端可读的紧凑 JSON。

输入：.runtime/dtc/library.json + .runtime/dtc/<SPU>.json
输出：demo/catalog/dtc-library.json

用法：python -m pipeline.dtc_export
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".runtime" / "dtc"
OUT = ROOT / "demo" / "catalog" / "dtc-library.json"
MAX_IMAGES = 3


def slim_version(version: dict) -> dict:
    return {
        "asin": version.get("asin", ""),
        "site": version.get("site", ""),
        "price": version.get("price", ""),
        "title": version.get("title", ""),
        "titleOriginal": version.get("title_original", ""),
        "url": version.get("url", ""),
        "skus": version.get("skus", [])[:6],
        "bullets": [
            {
                "index": b.get("index"),
                "title": b.get("title", ""),
                "text": b.get("text", ""),
                "original": b.get("original", ""),
            }
            for b in version.get("bullets", [])
        ],
        "specs": version.get("specs", {}),
        "images": [img for img in version.get("images", [])][:MAX_IMAGES],
    }


def main() -> None:
    library = json.loads((CACHE / "library.json").read_text(encoding="utf-8"))
    categories = []
    for name, payload in library.get("categories", {}).items():
        spus = []
        for row in payload.get("spus", []):
            spu = row.get("spu")
            if not spu:
                continue
            cache_file = CACHE / f"{spu}.json"
            if cache_file.exists():
                data = json.loads(cache_file.read_text(encoding="utf-8"))
                versions = [slim_version(v) for v in data.get("versions", [])]
            else:
                versions = []
            spus.append(
                {
                    "spu": spu,
                    "title": (versions[0]["title"] if versions else "") or row.get("sample_title", ""),
                    "versions": versions,
                }
            )
        categories.append(
            {
                "name": name,
                "spuCount": payload.get("spu_count", len(spus)),
                "versionCount": payload.get("version_count", 0),
                "asinCount": payload.get("asin_count", 0),
                "spus": spus,
            }
        )

    payload = {
        "builtAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "source": "http://192.168.0.97:8088",
        "categories": categories,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size = OUT.stat().st_size
    print(
        json.dumps(
            {
                "saved": str(OUT),
                "bytes": size,
                "categories": [
                    {"name": c["name"], "spus": len(c["spus"]), "versions": c["versionCount"], "asins": c["asinCount"]}
                    for c in categories
                ],
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
