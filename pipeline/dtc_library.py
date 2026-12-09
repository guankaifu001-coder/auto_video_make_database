"""抓取三个一级品类（宠物家具 / 化妆台 / 沙发类）的完整产品库。

产物：
  .runtime/dtc/<SPU>.json          单 SPU 详情（版本/SKU/ASIN/五点/规格/图）
  .runtime/dtc/library.json        三品类索引与统计

用法：
  python -m pipeline.dtc_library                 # 增量（已有缓存跳过）
  python -m pipeline.dtc_library --refresh       # 全量重抓
  python -m pipeline.dtc_library --categories 沙发类
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors import dtc  # noqa: E402

CACHE = ROOT / ".runtime" / "dtc"
CATEGORIES = ["宠物家具", "化妆台", "沙发类"]


def load_library() -> dict:
    path = CACHE / "library.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return {"categories": {}, "built_at": ""}


def save_library(data: dict) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / "library.json"
    payload = {**data, "built_at": time.strftime("%Y-%m-%dT%H:%M:%S")}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def crawl_category(category: str, opener, refresh: bool = False) -> list[dict]:
    page = dtc.fetch(f"{category}_产品目录.html", opener)
    items = dtc.parse_catalog(page)
    # parse_catalog 的 href 正则只认 _沙发类，这里按品类名重扫一遍
    if not items:
        import re

        items = []
        for href, label in re.findall(r'<a[^>]+href="([^"]+_产品目录[^"]*|[^"]+/[^"]+_[^"]+类[^"]*\.html)"[^>]*>(.*?)</a>', page, re.S):
            text = dtc._text(label)
            m = re.match(rf"({dtc.SPU_RE})", text)
            if m:
                items.append({"spu": m.group(1), "href": href, "title": "", "versions": None})

    rows = []
    for item in items:
        spu = item["spu"]
        cache_file = CACHE / f"{spu}.json"
        data = None
        if cache_file.exists() and not refresh:
            data = json.loads(cache_file.read_text(encoding="utf-8"))
            if not any(v.get("bullets") for v in data.get("versions", [])):
                data = None
        if data is None:
            try:
                html = dtc.fetch(item["href"], opener)
                data = dtc.parse_product(html)
                data["source_path"] = item["href"]
                data["category"] = category
                CACHE.mkdir(parents=True, exist_ok=True)
                cache_file.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            except Exception as exc:  # 单个 SPU 失败不影响整体
                rows.append({"spu": spu, "href": item["href"], "error": str(exc)[:120]})
                print(f"  ! {spu} 失败: {str(exc)[:80]}")
                continue
        versions = data.get("versions") or []
        with_bullets = [v for v in versions if v.get("bullets")]
        rows.append(
            {
                "spu": spu,
                "href": item.get("href") or data.get("source_path"),
                "versions": len(versions),
                "with_bullets": len(with_bullets),
                "asins": len({v.get("asin") for v in versions if v.get("asin")}),
                "sites": sorted({v.get("site") for v in versions if v.get("site")}),
                "sample_asin": next((v.get("asin") for v in with_bullets), ""),
                "sample_title": (with_bullets[0].get("title") if with_bullets else "") or data.get("page_title", ""),
            }
        )
        print(f"  {category} {spu}: {len(versions)} 版本 / {len(with_bullets)} 有五点 / {rows[-1]['asins']} ASIN")
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--categories", nargs="*", default=CATEGORIES)
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()

    opener = dtc.login()
    library = load_library()
    library.setdefault("categories", {})

    for category in args.categories:
        print(f"== {category} ==")
        rows = crawl_category(category, opener, refresh=args.refresh)
        library["categories"][category] = {
            "spu_count": len([r for r in rows if "error" not in r]),
            "version_count": sum(r.get("versions", 0) for r in rows),
            "versions_with_bullets": sum(r.get("with_bullets", 0) for r in rows),
            "asin_count": sum(r.get("asins", 0) for r in rows),
            "spus": rows,
        }
        path = save_library(library)
        print(f"   -> {path}")

    print("\nSUMMARY")
    for category, payload in library["categories"].items():
        print(
            f"  {category}: {payload['spu_count']} SPU / {payload['version_count']} 版本 / "
            f"{payload['versions_with_bullets']} 有五点 / {payload['asin_count']} ASIN"
        )


if __name__ == "__main__":
    main()
