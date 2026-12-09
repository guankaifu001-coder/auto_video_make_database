"""SKU / SPU / ASIN 映射与产品主数据（Miro MCP「ASIN链接」Key）。

用法：
  python -m pipeline.mapping --asin B0HNSMRHZN
  python -m pipeline.mapping --spu OPH25-1026 --market UK
  python -m pipeline.mapping --seller-sku AG-1026-SD-UK
  python -m pipeline.mapping --product --spu OPH25-1026

注意：ASIN链接_SKU转化关系 是视图，存在重复行；输出会按 (Asin, Seller SKU, SPU) 去重。
"""
from __future__ import annotations

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from connectors.miro import _key, client  # noqa: E402

TOOL_MAP = "query_miro_public_asin_sku_6341ebe825"
TOOL_PRODUCT = "query_miro_public_object_506ed2f43e"
TOOL_ERP = "query_miro_public_erp_397f9bfc7c"


class _Args:
    key = ""
    key_env = ""
    key_name = "miro_asin"


_TOOLS, _CALL = client(_key(_Args()))


def mapping_rows(**filters) -> list[dict]:
    payload = _CALL(TOOL_MAP, {"exact_filters": filters, "limit": 200})
    rows = payload.get("rows") or []
    seen, out = set(), []
    for row in rows:
        key = (row.get("Asin"), row.get("Seller SKU"), row.get("SPU"))
        if key in seen:
            continue
        seen.add(key)
        out.append(row)
    return out


def product_rows(**filters) -> list[dict]:
    payload = _CALL(TOOL_PRODUCT, {"exact_filters": filters, "limit": 5})
    return payload.get("rows") or []


def erp_rows(**filters) -> list[dict]:
    payload = _CALL(TOOL_ERP, {"exact_filters": filters, "limit": 50})
    return payload.get("rows") or []


def resolve_asin(*, asin: str = "", spu: str = "", spu_code: str = "", sku: str = "",
                 seller_sku: str = "", market: str = "") -> dict:
    """返回 {asin, spu, site, account, seller_sku, spu_row, product, erp}。"""
    filters: dict[str, list[str]] = {}
    if asin:
        filters["Asin"] = [asin]
    if seller_sku:
        filters["Seller SKU"] = [seller_sku]
    if sku:
        filters["ERP SKU"] = [sku]
    if spu:
        filters["SPU"] = [spu]
    if market:
        filters["店铺站点"] = [market]
    if not filters:
        raise ValueError("需要 asin / seller_sku / sku / spu 中至少一个")
    rows = mapping_rows(**filters)
    if not rows:
        return {"found": False, "query": filters}
    row = rows[0]
    spu_value = row.get("SPU") or ""
    products = product_rows(**{"产品系列编码": [spu_value]}) if spu_value else []
    product = products[0] if products else {}
    erp = erp_rows(**{"SKU": [row.get("Seller SKU")]}) if row.get("Seller SKU") else []
    return {
        "found": True,
        "query": filters,
        "asin": row.get("Asin"),
        "site": row.get("店铺站点"),
        "account": row.get("账号"),
        "seller_sku": row.get("Seller SKU"),
        "erp_sku": row.get("ERP SKU"),
        "spu": spu_value,
        "category": " / ".join(x for x in (row.get("一级品类"), row.get("二级品类"), row.get("三级品类")) if x),
        "link": row.get("ASIN链接"),
        "owner": row.get("业务负责人"),
        "product": product,
        "erp": erp,
        "candidates": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--asin", default="")
    parser.add_argument("--spu", default="")
    parser.add_argument("--seller-sku", default="")
    parser.add_argument("--sku", default="")
    parser.add_argument("--market", default="")
    parser.add_argument("--product", action="store_true")
    args = parser.parse_args()

    if args.product:
        rows = product_rows(**{"产品系列编码": [args.spu]}) if args.spu else []
        print(json.dumps(rows[:1], ensure_ascii=False, indent=2)[:3000])
        return

    result = resolve_asin(asin=args.asin, spu=args.spu, seller_sku=args.seller_sku,
                          sku=args.sku, market=args.market)
    if not result.get("found"):
        print("未找到映射：", json.dumps(result, ensure_ascii=False))
        return
    brief = {k: result[k] for k in ("asin", "site", "account", "seller_sku", "erp_sku", "spu",
                                    "category", "link", "owner")}
    print(json.dumps(brief, ensure_ascii=False, indent=2))
    product = result.get("product") or {}
    if product:
        keep = ("产品名称", "图片地址", "长（cm）", "宽（cm）", "高（cm）", "净重（kg）", "视频链接", "描述")
        print("产品主数据：", json.dumps({k: product.get(k) for k in keep}, ensure_ascii=False)[:900])
    print(f"同组候选 {len(result['candidates'])} 条")


if __name__ == "__main__":
    main()
