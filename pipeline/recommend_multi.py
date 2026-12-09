"""按类目批量生成候选文件（宠物用品 / 化妆台），结构与 recommend.go 输出一致。

用法：
  python -m pipeline.recommend_multi
"""
from __future__ import annotations

import json
import sys
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors import kalodata  # noqa: E402

TOOL = "query_miro_kalodata_tk_3e104b388c"
COUNTRY = "GB"


def fetch(filters: dict, pages: int = 4) -> list[dict]:
    rows: list[dict] = []
    for page in range(pages):
        raw = kalodata.call_tool(
            TOOL,
            {"limit": 100, "offset": page * 100, "desc": True, "order_by": "成交金额", "exact_filters": filters},
        )
        payload = json.loads(raw["result"]["content"][0]["text"])
        chunk = payload.get("rows") or []
        rows.extend(chunk)
        print(f"  page {page + 1}: +{len(chunk)} (total {len(rows)})")
        if len(chunk) < 100:
            break
    return rows


def videos_of(row: dict) -> list[dict]:
    items = []
    for index in (1, 2, 3):
        url = row.get(f"成交金额最高视频{index}")
        if url:
            items.append({"index": index, "url": url, "cover": row.get(f"视频封面{index}") or "", "status": "ok"})
    return items


def to_item(row: dict) -> dict:
    return {
        "productId": str(row.get("商品ID") or ""),
        "title": row.get("商品名称") or "",
        "country": row.get("国家站点") or COUNTRY,
        "category": f'{row.get("一级品类") or ""}/{row.get("二级品类") or ""}/{row.get("三级品类") or ""}',
        "price": row.get("商品价格"),
        "gmv": round(float(row.get("成交金额") or 0), 2),
        "gmvGrowth": row.get("成交金额增长率"),
        "sales": row.get("销量"),
        "statDate": row.get("统计时间"),
        "listedAt": str(row.get("上架时间") or "")[:10].replace("-", "/"),
        "image": row.get("商品首图链接") or "",
        "videos": videos_of(row),
    }


def build(name: str, filters: dict, limit: int = 12) -> dict:
    print(f"== {name} filters={filters}")
    rows = fetch(filters)
    best: dict[str, dict] = {}
    for row in rows:
        key = str(row.get("商品ID") or row.get("商品名称"))
        gmv = float(row.get("成交金额") or 0)
        if key not in best or float(best[key].get("成交金额") or 0) < gmv:
            best[key] = row
    items = [to_item(r) for r in best.values() if videos_of(r)]
    items.sort(key=lambda x: x["gmv"], reverse=True)
    items = items[:limit]
    return {
        "kind": "meiying_candidates",
        "schema": "kalodata-daily-v1",
        "generatedAt": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "country": COUNTRY,
        "category": name,
        "total": len(items),
        "items": items,
    }


if __name__ == "__main__":
    out_dir = ROOT / "demo" / "catalog"
    targets = {
        "宠物用品": {"国家站点": [COUNTRY], "一级品类": ["宠物用品"]},
        "化妆台": {"国家站点": [COUNTRY], "三级品类": ["化妆台"]},
    }
    for name, filters in targets.items():
        payload = build(name, filters)
        path = out_dir / f"recommend-GB-{name if not name.isascii() else name}.json"
        path = out_dir / f"recommend-GB-{ {'宠物用品':'pet','化妆台':'vanity'}[name] }.json"
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"  -> {path.name} items={payload['total']} top={payload['items'][0]['gmv'] if payload['items'] else 0}")
