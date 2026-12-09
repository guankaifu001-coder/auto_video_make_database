"""导出前端用的「我们的产品」库：三品类、每 SPU 最多 2 个版本，字段裁剪。

输入：demo/catalog/dtc-library.json（由 pipeline.dtc_export 生成）
输出：demo/catalog/our-products.json
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "demo" / "catalog" / "dtc-library.json"
OUT = ROOT / "demo" / "catalog" / "our-products.json"


def slim_version(version: dict) -> dict:
    specs = version.get("specs") or {}
    bullets = []
    for b in (version.get("bullets") or [])[:5]:
        bullets.append(
            {
                "index": b.get("index"),
                "text": (b.get("text") or "")[:240],
                "original": (b.get("original") or "")[:240],
            }
        )
    return {
        "asin": version.get("asin", ""),
        "site": version.get("site", ""),
        "price": version.get("price", ""),
        "title": (version.get("title") or "")[:120],
        "titleOriginal": (version.get("titleOriginal") or "")[:160],
        "skus": (version.get("skus") or [])[:3],
        "bullets": bullets,
        "specs": {k: str(v)[:80] for k, v in list(specs.items())[:12]},
        "images": (version.get("images") or [])[:2],
    }


def main() -> int:
    data = json.loads(SRC.read_text(encoding="utf-8"))
    out = {"builtAt": data.get("builtAt", ""), "source": "DTC ASIN 知识库（内网 192.168.0.97:8088）", "categories": []}
    total = 0
    for category in data.get("categories", []):
        spus = []
        for spu in category.get("spus", []):
            versions = [slim_version(v) for v in (spu.get("versions") or [])[:2]]
            if not versions:
                continue
            spus.append({"spu": spu.get("spu", ""), "title": (spu.get("title") or "")[:120], "versions": versions})
            total += len(versions)
        out["categories"].append(
            {
                "name": category.get("name", ""),
                "spuCount": len(spus),
                "versionCount": sum(len(s["versions"]) for s in spus),
                "spus": spus,
            }
        )
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size = OUT.stat().st_size
    print(f"导出 {total} 个版本 / {sum(len(c['spus']) for c in out['categories'])} 个 SPU → {OUT} ({size / 1024:.0f}KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
