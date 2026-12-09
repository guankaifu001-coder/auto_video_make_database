"""候选推荐：拉 Kalodata 日表 → 按类目+关键词打分 → 输出工作台用的 JSON。

用法：
  python -m pipeline.recommend --country GB --category 沙发 --pages 5 \
      --keywords "沙发,沙发床,转角,模块,布艺,绒,三人,双人,储物,客厅,小户型,睡床,贵妃" \
      --out demo/catalog/recommend-GB-sofa.json
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors import kalodata  # noqa: E402

TOOL = "query_miro_kalodata_tk_3e104b388c"


def fetch(country: str, category: str, pages: int) -> list[dict]:
    rows: list[dict] = []
    for page in range(pages):
        raw = kalodata.call_tool(TOOL, {
            "limit": 100, "offset": page * 100, "desc": True, "order_by": "成交金额",
            "exact_filters": {"国家站点": [country], "三级品类": [category]},
        })
        payload = json.loads(raw["result"]["content"][0]["text"])
        chunk = payload.get("rows") or []
        rows.extend(chunk)
        print(f"page {page + 1}: +{len(chunk)} (total {len(rows)})")
        if len(chunk) < 100:
            break
    return rows


def dedupe(rows: list[dict]) -> list[dict]:
    best: dict[str, dict] = {}
    for row in rows:
        key = str(row.get("商品ID") or row.get("商品名称"))
        gmv = float(row.get("成交金额") or 0)
        if key not in best or float(best[key].get("成交金额") or 0) < gmv:
            best[key] = row
    return list(best.values())


def videos_of(row: dict) -> list[dict]:
    items = []
    for index in (1, 2, 3):
        url = row.get(f"成交金额最高视频{index}")
        cover = row.get(f"视频封面{index}")
        if url:
            items.append({"index": index, "url": url, "cover": cover or ""})
    return items


def score(row: dict, keywords: list[str]) -> tuple[float, list[str], dict]:
    title = (row.get("商品名称") or "").lower()
    hits = [word for word in keywords if word.lower() in title]
    gmv = float(row.get("成交金额") or 0)
    sales = float(row.get("销量") or 0)
    growth = float(row.get("成交金额增长率") or 0)
    videos = len(videos_of(row))
    listed = str(row.get("上架时间") or "")[:10]
    fresh = 1.0
    try:
        year, month, day = (int(part) for part in listed.split("-"))
        fresh = max(0.0, 1 - (date.today() - date(year, month, day)).days / 900)
    except Exception:
        pass
    parts = {
        "gmv": min(1.0, math.log10(gmv + 1) / 6) * 40,
        "sales": min(1.0, math.log10(sales + 1) / 4) * 20,
        "video": min(1.0, videos / 3) * 15,
        "keyword": min(1.0, len(hits) / 3) * 15,
        "growth": min(1.0, max(0.0, growth) / 2) * 5,
        "fresh": fresh * 5,
    }
    return round(sum(parts.values()), 1), hits, parts


def reason(hits: list[str], videos: list[dict], gmv: float, parts: dict) -> str:
    bits = []
    if hits:
        bits.append("命中关键词 " + "/".join(hits[:3]))
    if videos:
        bits.append(f"带 {len(videos)} 条成交视频")
    if gmv >= 50000:
        bits.append("高成交商品")
    if parts["fresh"] > 3.5:
        bits.append("上新不久")
    return "；".join(bits) or "类目头部候选"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--country", default="GB")
    parser.add_argument("--category", default="沙发")
    parser.add_argument("--pages", type=int, default=5)
    parser.add_argument("--top", type=int, default=48)
    parser.add_argument("--keywords", default="沙发,沙发床,转角,模块,布艺,绒,三人,双人,储物,客厅,小户型,睡床,贵妃")
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    keywords = [k.strip() for k in args.keywords.split(",") if k.strip()]
    rows = dedupe(fetch(args.country, args.category, args.pages))
    print("unique products:", len(rows))

    items = []
    for row in rows:
        videos = videos_of(row)
        if not videos:
            continue
        total, hits, parts = score(row, keywords)
        items.append({
            "productId": str(row.get("商品ID") or ""),
            "title": row.get("商品名称") or "",
            "country": row.get("国家站点") or "",
            "category": "/".join(filter(None, [row.get("一级品类"), row.get("二级品类"),
                                               row.get("三级品类")])),
            "price": row.get("商品价格"),
            "gmv": round(float(row.get("成交金额") or 0), 2),
            "gmvGrowth": row.get("成交金额增长率"),
            "sales": row.get("销量"),
            "statDate": row.get("统计时间"),
            "listedAt": str(row.get("上架时间") or "")[:10],
            "brand": row.get("品牌") or "",
            "image": row.get("商品首图链接") or "",
            "videos": videos,
            "keywordHits": hits,
            "score": total,
            "scoreParts": {k: round(v, 1) for k, v in parts.items()},
            "reason": reason(hits, videos, float(row.get("成交金额") or 0), parts),
        })
    items.sort(key=lambda item: item["score"], reverse=True)
    items = items[: args.top]

    out = Path(args.out) if args.out else ROOT / "demo" / "catalog" / f"recommend-{args.country}-{args.category}.json"
    payload = {
        "kind": "meiying_candidates",
        "schema": "recommend-v1",
        "generatedAt": date.today().isoformat(),
        "country": args.country,
        "category": args.category,
        "keywords": keywords,
        "total": len(items),
        "items": items,
    }
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print("written:", out, "items:", len(items))
    for item in items[:5]:
        print(f"  {item['score']:>5} | {item['title'][:42]} | GMV {item['gmv']:.0f} | {item['reason']}")


if __name__ == "__main__":
    main()
