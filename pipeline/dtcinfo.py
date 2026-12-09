"""把 ASIN 知识库（DTC）的 SPU 详情转成工作台用的产品上下文。

链路：知识库选品（产品编码）→ DTC 站（SKU/ASIN/五点/规格/图）→ ProductContext
→ pipeline/adapt.py 逐段替换反解脚本。

用法：
  python -m pipeline.dtcinfo --spu SF24-0770 --market UK \
      --out .runtime/pipeline/context-SF24-0770.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors import dtc  # noqa: E402

CACHE = ROOT / ".runtime" / "dtc"
SPEC_FIELDS = {
    "品牌": "品牌",
    "颜色": "颜色",
    "材质": "材质",
    "商品尺寸": "尺寸",
    "尺寸": "尺寸",
    "承重": "承重",
    "是否需要组装": "组装",
    "包装数量": "包装数量",
    "适用场景": "场景",
    "重量": "重量",
    "商品重量": "重量",
}


def _catalog_path(spu: str) -> str:
    """从类目目录里找该 SPU 的详情页路径。"""
    catalog_file = CACHE / "catalog.json"
    if not catalog_file.exists():
        page = dtc.fetch("沙发类_产品目录.html")
        items = dtc.parse_catalog(page)
        catalog_file.parent.mkdir(parents=True, exist_ok=True)
        catalog_file.write_text(json.dumps({"items": items}, ensure_ascii=False, indent=2), encoding="utf-8")
    items = json.loads(catalog_file.read_text(encoding="utf-8"))["items"]
    for item in items:
        if item["spu"] == spu:
            return item["href"]
    # 允许只给前缀：SF24-0770A → 取第一个以它开头的
    for item in items:
        if item["spu"].startswith(spu):
            return item["href"]
    raise SystemExit(f"目录里没有 {spu}；可先跑 python -m connectors.dtc catalog --url \"沙发类_产品目录.html\"")


def load_spu(spu: str, refresh: bool = False) -> dict:
    cache_file = CACHE / f"{spu}.json"
    if cache_file.exists() and not refresh:
        data = json.loads(cache_file.read_text(encoding="utf-8"))
        # 旧缓存没有 bullets 时重抓
        if any(v.get("bullets") for v in data.get("versions", [])):
            return data
    path = _catalog_path(spu)
    data = dtc.parse_product(dtc.fetch(path))
    CACHE.mkdir(parents=True, exist_ok=True)
    data["source_path"] = path
    cache_file.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


def pick_version(data: dict, market: str = "UK", asin: str = "") -> dict:
    versions = [v for v in data.get("versions", []) if v.get("bullets")]
    if not versions:
        raise SystemExit(f"{data.get('spu')} 没有解析到五点")
    if asin:
        for v in versions:
            if v.get("asin") == asin:
                return v
    for v in versions:
        if v.get("site") == market:
            return v
    return versions[0]


def to_context(data: dict, version: dict) -> dict:
    facts = []
    for key, value in (version.get("specs") or {}).items():
        field = SPEC_FIELDS.get(key)
        if not field or not value:
            continue
        facts.append({"field": field, "value": value, "unit": "", "source": f"DTC·{data.get('spu')}·规格参数"})

    claims = []
    for bullet in version.get("bullets") or []:
        text = bullet.get("text") or ""
        claims.append(
            {
                "text": text,
                "zh": text,
                "original": bullet.get("original") or "",
                "title": bullet.get("title") or "",
                "index": bullet.get("index"),
                "asin": version.get("asin"),
                "market": version.get("site"),
                "source": f"DTC·{data.get('spu')}·五点 {bullet.get('index')}",
            }
        )

    return {
        "spu": data.get("spu"),
        "sku": (version.get("skus") or [""])[0],
        "skus": version.get("skus") or [],
        "name": version.get("title") or data.get("page_title"),
        "title_original": version.get("title_original"),
        "asis": version.get("asin"),
        "asin": version.get("asin"),
        "market": version.get("site"),
        "amazon_url": version.get("url"),
        "price": version.get("price"),
        "facts": facts,
        "claims": claims,
        "images": [
            {"role": "main" if i == 0 else "scene", "url": url, "variant": "", "note": ""}
            for i, url in enumerate(version.get("images") or [])
        ],
        "conflicts": [],
        "sources": [{"type": "dtc", "spu": data.get("spu"), "path": data.get("source_path"), "asin": version.get("asin")}],
        "built_at": "",
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--spu", required=True)
    parser.add_argument("--market", default="UK")
    parser.add_argument("--asin", default="")
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    data = load_spu(args.spu, refresh=args.refresh)
    version = pick_version(data, market=args.market, asin=args.asin)
    context = to_context(data, version)
    context["version_count"] = len(data.get("versions") or [])

    out = Path(args.out) if args.out else ROOT / ".runtime" / "pipeline" / f"context-{args.spu}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(context, ensure_ascii=False, indent=2), encoding="utf-8")

    print(
        json.dumps(
            {
                "saved": str(out),
                "spu": context["spu"],
                "asin": context["asin"],
                "market": context["market"],
                "facts": len(context["facts"]),
                "claims": len(context["claims"]),
                "images": len(context["images"]),
                "name": (context["name"] or "")[:60],
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
