"""从 Kalodata MCP 拉取候选（商品 + 视频1~3），去重后写入 candidates.json。

用法：
  python -m pipeline.candidates --country GB --category 沙发 --limit 12
  python -m pipeline.candidates --country GB --category 家具 --limit 30 --min-gmv 500
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from dataclasses import asdict
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "connectors"))
sys.path.insert(0, ROOT)

import kalodata  # noqa: E402

from pipeline.models import Candidate, VideoRef, now, write_json  # noqa: E402

TOOL = "query_miro_kalodata_tk_3e104b388c"


def fetch(country: str, category: str, limit: int, offset: int = 0, desc: bool = True,
          level: str = "三级品类") -> dict:
    filters: dict[str, list[str]] = {"国家站点": [country]}
    if category:
        filters[level] = [category]
    args = {
        "exact_filters": filters,
        "order_by": "成交金额",
        "desc": desc,
        "limit": min(limit, 100),
        "offset": offset,
    }
    res = kalodata.call_tool(TOOL, args)
    return json.loads(res["result"]["content"][0]["text"])


def to_candidate(row: dict) -> Candidate:
    videos = []
    for idx in (1, 2, 3):
        url = row.get(f"成交金额最高视频{idx}") or ""
        cover = row.get(f"视频封面{idx}") or ""
        if url or cover:
            videos.append(VideoRef(index=idx, url=url, cover=cover))
    return Candidate(
        product_id=str(row.get("商品ID") or ""),
        title=row.get("商品名称") or "",
        site=row.get("国家站点") or "",
        category1=row.get("一级品类") or "",
        category2=row.get("二级品类") or "",
        category3=row.get("三级品类") or "",
        price=row.get("商品价格") or "",
        gmv=str(round(float(row.get("成交金额") or 0), 2)),
        sales=row.get("销量") or "",
        stat_date=row.get("统计时间") or "",
        listed_at=row.get("上架时间") or "",
        brand=row.get("品牌") or "",
        product_image=row.get("商品首图链接") or "",
        videos=videos,
    )


def _gmv(candidate: Candidate) -> float:
    try:
        return float(candidate.gmv or 0)
    except ValueError:
        return 0.0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--country", default="GB")
    parser.add_argument("--category", default="")
    parser.add_argument("--limit", type=int, default=12)
    parser.add_argument("--min-gmv", type=float, default=0.0)
    parser.add_argument("--pages", type=int, default=3)
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    seen: dict[str, Candidate] = {}
    scanned = 0
    raw_total = 0
    for page in range(max(1, args.pages)):
        payload = fetch(args.country, args.category, 100, page * 100)
        rows = payload.get("rows") or []
        raw_total = payload.get("total_count") or raw_total
        scanned += len(rows)
        for row in rows:
            cand = to_candidate(row)
            if not cand.product_id:
                continue
            if _gmv(cand) < args.min_gmv:
                continue
            # 同一商品跨日期多行，保留成交额最高的一条
            if cand.product_id not in seen or _gmv(cand) > _gmv(seen[cand.product_id]):
                seen[cand.product_id] = cand

    ranked = sorted(seen.values(), key=_gmv, reverse=True)[: max(1, args.limit)]
    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    out = args.out or os.path.join(ROOT, ".runtime", "pipeline", f"candidates-{args.country}-{stamp}.json")
    payload = {
        "kind": "meiying_candidates",
        "schema": "kalodata-v1",
        "generated_at": now(),
        "source": {"tool": TOOL, "table": "miro.kalodata.TK日度分析"},
        "filters": {"country": args.country, "category1": args.category, "min_gmv": args.min_gmv},
        "stats": {"rows_scanned": scanned, "unique_products": len(seen), "matched_total": raw_total},
        "notes": [
            "成交金额最高视频1~3 是商品关联视频的播放链接，视频侧没有播放/完播/GMV 指标",
            "同一商品在表里有多天统计行，这里按商品去重并保留成交额最高的一天",
        ],
        "items": [asdict(c) for c in ranked],
    }
    target = write_json(out, payload)
    print(f"写入 {target}")
    print(f"扫描 {scanned} 行，唯一商品 {len(seen)}，输出 {len(ranked)} 个候选")
    for cand in ranked[:5]:
        print(f"- {cand.product_id} | {cand.category3 or cand.category1} | GMV {cand.gmv} | "
              f"视频 {len(cand.videos)} 条 | {cand.title[:48]}")


if __name__ == "__main__":
    main()
