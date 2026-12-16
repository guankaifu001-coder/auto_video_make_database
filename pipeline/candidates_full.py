"""全量候选池：把 Kalodata 日表某个三级品类的**所有行**拉下来，按商品聚合成「每日 GMV / 销量 / 当日成交最高视频」。

与 `pipeline/recommend.py` 的区别：
- recommend.py 只拉前 N 页、每个商品只留一行（丢失时间维度），用于早期打分演示；
- 本脚本拉全量（翻页到空），保留每个商品按天的观测，供工作台按「近 3/7/14/30 天」筛选爆款。

用法：
  python -m pipeline.candidates_full --category 沙发 --out demo/catalog/recommend-gb-sofa.json
  python -m pipeline.candidates_full --category 化妆台 --out demo/catalog/recommend-GB-vanity.json
  python -m pipeline.candidates_full --category 猫砂盆、猫厕所 --out demo/catalog/recommend-GB-pet.json
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from connectors import kalodata  # noqa: E402

TOOL = "query_miro_kalodata_tk_3e104b388c"
PAGE_SIZE = 100
MAX_PAGES = 220


def fetch_all(country: str, category: str) -> list[dict]:
    rows: list[dict] = []
    offset = 0
    for page in range(MAX_PAGES):
        raw = kalodata.call_tool(TOOL, {
            "limit": PAGE_SIZE, "offset": offset, "desc": True, "order_by": "成交金额",
            "exact_filters": {"国家站点": [country], "三级品类": [category]},
        })
        payload = json.loads(raw["result"]["content"][0]["text"])
        chunk = payload.get("rows") or []
        rows.extend(chunk)
        offset += len(chunk)
        if page % 5 == 0 or len(chunk) < PAGE_SIZE:
            print(f"page {page + 1}: +{len(chunk)} (rows {len(rows)})", flush=True)
        if len(chunk) < PAGE_SIZE:
            break
    return rows


def videos_of(row: dict) -> list[dict]:
    out = []
    for index in (1, 2, 3):
        url = row.get(f"成交金额最高视频{index}")
        if url:
            out.append({"url": url, "cover": row.get(f"视频封面{index}") or ""})
    return out


def num(value, default=0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def build(rows: list[dict], recent_days: int) -> tuple[list[dict], list[str]]:
    today = date.today()
    cutoff = today - timedelta(days=recent_days)
    products: dict[str, dict] = {}
    dates: set[str] = set()

    for row in rows:
        pid = str(row.get("商品ID") or row.get("商品名称") or "").strip()
        day = str(row.get("统计时间") or "")[:10]
        if not pid or not day or len(day) < 10:
            continue
        try:
            day_date = date.fromisoformat(day)
        except ValueError:
            continue
        if day_date < cutoff:
            continue
        item = products.setdefault(pid, {
            "productId": pid,
            "title": "",
            "country": row.get("国家站点") or "",
            "category": "/".join(filter(None, [row.get("一级品类"), row.get("二级品类"), row.get("三级品类")])),
            "price": row.get("商品价格"),
            "listedAt": "",
            "brand": row.get("品牌") or "",
            "image": row.get("商品首图链接") or "",
            "days": {},
        })
        gmv = round(num(row.get("成交金额")), 2)
        videos = videos_of(row)
        slot = item["days"].get(day)
        # 同商品同一天若出现多行，保留 GMV 较高、视频更全的一行
        if slot is None or slot["gmv"] < gmv or (slot["gmv"] == gmv and len(slot["videos"]) < len(videos)):
            item["days"][day] = {"gmv": gmv, "sales": int(num(row.get("销量"))), "videos": videos}
        if day >= item.get("latestAt", ""):
            item["latestAt"] = day
            item["title"] = row.get("商品名称") or item["title"]
            item["price"] = row.get("商品价格")
            item["image"] = row.get("商品首图链接") or item["image"]
            item["listedAt"] = str(row.get("上架时间") or "")[:10].replace("/", "-")
        dates.add(day)

    items = []
    for item in products.values():
        if not item.get("title") or not item["days"]:
            continue
        total = round(sum(day["gmv"] for day in item["days"].values()), 2)
        item["gmvTotal"] = total
        item["days"] = dict(sorted(item["days"].items()))
        items.append(item)

    items.sort(key=lambda entry: entry["gmvTotal"], reverse=True)
    return items, sorted(dates)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--country", default="GB")
    parser.add_argument("--category", default="沙发")
    parser.add_argument("--recent-days", type=int, default=60, help="只保留最近 N 天的观测，避免文件过大")
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    rows = fetch_all(args.country, args.category)
    print(f"rows fetched: {len(rows)}")
    items, dates = build(rows, args.recent_days)
    print(f"products: {len(items)} | dates: {len(dates)}")

    out = Path(args.out) if args.out else ROOT / "demo" / "catalog" / "candidates.json"
    payload = {
        "kind": "meiying_candidates_full",
        "schema": "recommend-v2",
        "generatedAt": date.today().isoformat(),
        "country": args.country,
        "category": args.category,
        "recentDays": args.recent_days,
        "dates": dates,
        "total": len(items),
        "items": items,
    }
    out.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size = out.stat().st_size / 1024 / 1024
    print(f"written: {out} ({size:.1f} MB)")


if __name__ == "__main__":
    main()
