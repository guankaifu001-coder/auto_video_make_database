"""把「ASIN 映射 + 产品主数据 + 知识库 + ASIN 资料」合成 ProductContext。

用法：
  python -m pipeline.context --spu OPH25-1026
  python -m pipeline.context --asin B0HNSMRHZN --asin-json .runtime/asins/B0HNSMRHZN.json
  python -m pipeline.context --code SCLB24-0769            # 只用知识库
  python -m pipeline.context --spu OPH25-1026 --market UK --out .runtime/pipeline/ctx.json
"""
from __future__ import annotations

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "connectors"))
sys.path.insert(0, ROOT)

import kb  # noqa: E402
import pipeline.mapping as mapping  # noqa: E402

from pipeline.models import (  # noqa: E402
    Claim, Fact, ImageRef, ProductContext, now, read_json, write_json,
)


def master_facts(product: dict) -> list[Fact]:
    facts: list[Fact] = []
    source = "产品主数据（Miro 产品列表）"

    def add(field_name: str, value, unit: str = "") -> None:
        if value in (None, "", []):
            return
        facts.append(Fact(field=field_name, value=str(value), unit=unit, source=source))

    add("产品名称", product.get("产品名称"))
    add("长", product.get("长（cm）"), "cm")
    add("宽", product.get("宽（cm）"), "cm")
    add("高", product.get("高（cm）"), "cm")
    add("净重", product.get("净重（kg）"), "kg")
    add("毛重", product.get("毛重（kg）"), "kg")
    add("体积", product.get("体积（m³）"), "m³")
    add("产地", product.get("产地"))
    add("是否带电", product.get("是否带电"))
    add("装柜量", product.get("装柜量"))
    add("关税税率", product.get("关税税率"))
    add("产品属性", product.get("产品属性"))
    description = product.get("描述") or ""
    if description:
        for chunk in str(description).replace("\r", "\n").split("\n"):
            text = chunk.strip()
            if text:
                facts.append(Fact(field="产品描述", value=text, source=source))
    return facts


def master_images(product: dict) -> list[ImageRef]:
    url = product.get("图片地址") or ""
    if not url:
        return []
    return [ImageRef(role="exterior", url=url, note="产品主数据图片")]


def kb_extra(code: str) -> tuple[list[Fact], list[ImageRef], dict]:
    if not code:
        return [], [], {}
    product = kb.product(code)
    if not product:
        return [], [], {}
    facts = []
    for key in ("title", "category", "subcategory", "rawName"):
        if product.get(key):
            facts.append(Fact(field=key, value=str(product[key]), source="美鹰知识库"))
    for spec in product.get("specs") or []:
        facts.append(Fact(field=spec.get("title") or "规格", value=spec.get("text") or "",
                          source="美鹰知识库", version=str(spec.get("updatedAt") or "")))
    images = []
    if product.get("image"):
        images.append(ImageRef(role="exterior", url=product["image"], note="知识库产品图（相对路径）"))
    meta = {"code": code, "status": product.get("status"), "specFields": product.get("specFields"),
            "skus": product.get("skus")}
    return facts, images, meta


def asin_to_claims(asin: dict, market: str) -> tuple[list[Claim], list[ImageRef], dict]:
    claims, images = [], []
    if asin.get("title"):
        claims.append(Claim(text=str(asin["title"]), asin=asin.get("asin", ""), market=market))
    for bullet in asin.get("bullets") or []:
        text = bullet if isinstance(bullet, str) else json.dumps(bullet, ensure_ascii=False)
        claims.append(Claim(text=text, asin=asin.get("asin", ""), market=market))
    if asin.get("imageUrl"):
        images.append(ImageRef(role="exterior", url=asin["imageUrl"], variant=asin.get("asin", ""),
                               note="ASIN 主图"))
    for extra in asin.get("images") or []:
        images.append(ImageRef(role=extra.get("role", "scene"), url=extra.get("url", ""),
                               variant=extra.get("variant", ""), note="ASIN 附图"))
    meta = {"asin": asin.get("asin"), "market": market, "title": asin.get("title"),
            "capturedAt": asin.get("capturedAt"), "rating": asin.get("rating"),
            "reviewCount": asin.get("reviewCount"), "price": asin.get("price")}
    return claims, images, meta


def detect_conflicts(ctx: ProductContext) -> None:
    """粗粒度冲突检测：功率瓦数。只记录双方原值，不自动覆盖。"""
    import re

    def span(text: str) -> tuple[int, int] | None:
        values = []
        for match in re.finditer(r"(\d{3,4})\s*(?:[-–~至到]\s*(\d{3,4}))?\s*[Ww]", text or ""):
            low = int(match.group(1))
            high = int(match.group(2) or low)
            values.append((low, high))
        if not values:
            return None
        return min(v[0] for v in values), max(v[1] for v in values)

    fact_span = span(" ".join(f.value for f in ctx.facts))
    if not fact_span:
        return
    for claim in ctx.claims:
        claim_span = span(claim.text)
        if not claim_span:
            continue
        low, high = claim_span
        if high < fact_span[0] or low > fact_span[1]:
            ctx.conflicts.append({
                "field": "功率",
                "fact_span": f"{fact_span[0]}-{fact_span[1]}W",
                "claim_span": f"{low}-{high}W",
                "claim_asin": claim.asin,
                "claim_text": claim.text[:160],
                "note": "ASIN 文案与产品主数据功率不一致，需运营确认对外口径",
            })


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--spu", default="")
    parser.add_argument("--asin", default="")
    parser.add_argument("--seller-sku", default="")
    parser.add_argument("--code", default="", help="知识库产品编码（可选）")
    parser.add_argument("--market", default="")
    parser.add_argument("--asin-json", default="")
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    ctx = ProductContext(market=args.market, built_at=now())
    mapped = {}
    if args.spu or args.asin or args.seller_sku:
        mapped = mapping.resolve_asin(spu=args.spu, asin=args.asin,
                                      seller_sku=args.seller_sku, market=args.market)
        if not mapped.get("found"):
            print("映射未命中：", json.dumps(mapped, ensure_ascii=False))
        else:
            ctx.spu = mapped.get("spu") or ""
            ctx.sku = mapped.get("seller_sku") or ""
            ctx.market = ctx.market or mapped.get("site") or ""
            ctx.category = mapped.get("category") or ""
            product = mapped.get("product") or {}
            ctx.name = product.get("产品名称") or ""
            ctx.facts.extend(master_facts(product))
            ctx.images.extend(master_images(product))
            ctx.sources["mapping"] = {
                "asin": mapped.get("asin"), "site": mapped.get("site"),
                "account": mapped.get("account"), "seller_sku": mapped.get("seller_sku"),
                "erp_sku": mapped.get("erp_sku"), "spu": mapped.get("spu"),
                "link": mapped.get("link"), "owner": mapped.get("owner"),
                "candidates": len(mapped.get("candidates") or []),
            }
            if mapped.get("erp"):
                ctx.sources["erp"] = {"rows": len(mapped["erp"]),
                                      "stock": sum(int(r.get("库存数量") or 0) for r in mapped["erp"])}

    facts, images, meta = kb_extra(args.code)
    ctx.facts.extend(facts)
    ctx.images.extend(images)
    if meta:
        ctx.sources["kb"] = meta

    if args.asin_json:
        claims, images, meta = asin_to_claims(read_json(args.asin_json), ctx.market or args.market)
        ctx.claims.extend(claims)
        ctx.images.extend(images)
        ctx.sources["asin"] = meta

    detect_conflicts(ctx)

    out = args.out or os.path.join(ROOT, ".runtime", "pipeline",
                                   f"context-{ctx.spu or ctx.sku or 'unknown'}.json")
    target = write_json(out, ctx.to_dict())
    print(f"写入 {target}")
    print(f"{ctx.spu} | {ctx.name} | {ctx.market} | 事实 {len(ctx.facts)} / 表达 {len(ctx.claims)} / 图片 {len(ctx.images)}")
    for fact in ctx.facts[:8]:
        print(f"- {fact.field}: {fact.value[:70]}")


if __name__ == "__main__":
    main()
