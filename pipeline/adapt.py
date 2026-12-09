"""把「反解脚本」替换成「我们产品的脚本」：知识库/主数据事实 + 亚马逊五点 → 逐段替换。

用法：
  python -m pipeline.adapt --context .runtime/pipeline/context-OPH25-1026.json \
      --analysis .runtime/pipeline/analyses/7695759515593100577.json \
      --out deliverables/analysis/adapt-OPH25-1026.json
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parent.parent

BASIC_FIELDS = {
    # 知识库/Miro 主数据
    "产品名称": "产品名", "长": "长度", "宽": "宽度", "高": "高度",
    "净重": "净重", "毛重": "毛重", "体积": "体积", "产地": "产地",
    "产品属性": "属性", "是否带电": "是否带电",
    # ASIN 知识库（DTC）规格参数
    "品牌": "品牌", "颜色": "颜色", "材质": "材质", "尺寸": "尺寸",
    "承重": "承重", "组装": "组装", "重量": "重量",
    "包装数量": "包装数量", "场景": "场景",
}


def load(path: str) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def basic_info(context: dict) -> list[dict]:
    rows = []
    name = context.get("name") or context.get("spu") or ""
    if name:
        rows.append({"field": "产品名称", "value": name, "source": f"DTC·{context.get('spu')}"})
    seen = set()
    for fact in context.get("facts") or []:
        field = BASIC_FIELDS.get(fact.get("field"))
        if not field or field in seen:
            continue
        seen.add(field)
        value = fact.get("value") or ""
        unit = fact.get("unit") or ""
        rows.append({"field": field, "value": f"{value}{unit}".strip(),
                     "source": fact.get("source") or ""})
    for claim in context.get("claims") or []:
        rows.append({"field": f"五点{claim.get('index') or ''}",
                     "value": (claim.get("text") or "")[:300],
                     "source": f"ASIN {claim.get('asin') or ''}"})
    return rows


def keywords(text: str) -> set[str]:
    """英文按词、中文按 2~3 字滑窗切分，避免整段中文被当成一个 token 导致匹配度为 0。"""
    text = text or ""
    words = {w.lower() for w in re.findall(r"[A-Za-z]{3,}", text)}
    cjk = re.sub(r"[^\u4e00-\u9fa5]+", " ", text)
    grams: set[str] = set()
    for chunk in cjk.split():
        grams.update(chunk[i:i + 2] for i in range(len(chunk) - 1))
        grams.update(chunk[i:i + 3] for i in range(len(chunk) - 2))
    return words | grams


def map_selling_points(analysis: dict, facts: list[dict], claims: list[dict]) -> list[dict]:
    pool = []
    for fact in facts:
        pool.append(("事实", fact.get("field") or "", str(fact.get("value") or "")))
    for claim in claims:
        pool.append(("ASIN", f"五点{claim.get('index') or ''}", claim.get("text") or ""))
    rows = []
    for sp in analysis.get("selling_points") or []:
        target = keywords(f"{sp.get('text_zh') or ''} {sp.get('text_en') or ''}")
        best, best_score = None, 0
        for kind, field, value in pool:
            common = target & keywords(value)
            score = sum(len(token) for token in common)
            if score > best_score:
                best, best_score = (kind, field, value), score
        weak = best is not None and best_score < 6
        rows.append({
            "卖点": sp.get("text_zh") or "",
            "英文": sp.get("text_en") or "",
            "分级": sp.get("tier") or "",
            "人群": sp.get("audience") or "",
            "买点": sp.get("buying_point") or "",
            "对应我方素材": (best[2][:120] if best else ""),
            "来源": ((f"{best[0]}·{best[1]}" + ("（弱匹配，建议人工改选）" if weak else ""))
                     if best else "缺（需要补产品事实）"),
            "匹配度": best_score,
        })
    return rows


def adapt_segments(analysis: dict, product_name: str, basic: list[dict], claims: list[dict] | None = None) -> list[dict]:
    claims = claims or []
    size = next((row["value"] for row in basic if row["field"] in ("尺寸", "长度", "宽度", "高度")), "")
    material_fact = next(
        (row["value"] for row in basic if row["field"] in ("材质", "颜色", "属性")), ""
    )

    def best_claim(text: str) -> dict | None:
        target = keywords(text)
        best, best_score = None, 0
        for claim in claims:
            common = target & keywords(claim.get("text") or "")
            score = sum(len(token) for token in common)
            if score > best_score:
                best, best_score = claim, score
        return best

    rows = []
    for seg in analysis.get("segments") or []:
        label = seg.get("label") or "B"
        original = seg.get("text_zh") or ""
        if label == "A":
            draft = (f"（我方钩子）沿用原片情绪/痛点节奏，换成我们的场景：{product_name}；"
                     f"参考卖点：{material_fact or '待补'}")
        elif label == "B":
            claim = best_claim(original)
            if claim:
                draft = f"（我方卖点 {claim.get('index')}）{claim.get('text') or ''}"
            else:
                draft = (f"（我方卖点段）产品：{product_name}；规格：{size or material_fact or '待补'}；"
                         f"对照原片卖点节奏逐条替换")
        else:
            draft = f"（我方收尾）{product_name} 定格 + 字幕「now on TikTok Shop」"
        rows.append({
            "段": label,
            "原片文案": original,
            "原片英文": seg.get("text_en") or "",
            "原片画面": (seg.get("visual") or "")[:120],
            "我方替换草稿": draft,
            "状态": "草稿（需模型润色或人工改写）",
        })
    return rows


HEADERS = {
    "我方脚本": ["段", "原片文案", "原片英文", "原片画面", "我方替换草稿", "状态"],
    "基本信息": ["字段", "值", "来源"],
    "卖点映射": ["卖点", "英文", "分级", "人群", "买点", "对应我方素材", "来源", "匹配度"],
    "缺口": ["类型", "说明", "处理方式"],
}


def style(ws, widths):
    for index, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(index)].width = width
    for cell in ws[1]:
        cell.font = Font(bold=True)
        cell.fill = PatternFill("solid", fgColor="EAF1FF")
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    ws.freeze_panes = "A2"
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = Alignment(vertical="top", wrap_text=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--context", required=True)
    parser.add_argument("--analysis", required=True)
    parser.add_argument("--out", default=str(ROOT / "deliverables" / "analysis" / "adapt.json"))
    args = parser.parse_args()

    context = load(args.context)
    analysis = load(args.analysis)["analysis"]
    product_name = context.get("name") or context.get("spu") or ""
    basic = basic_info(context)
    mapping = map_selling_points(analysis, context.get("facts") or [], context.get("claims") or [])
    shots = adapt_segments(analysis, product_name, basic, context.get("claims") or [])

    gaps = []
    for item in mapping:
        if not item["对应我方素材"]:
            gaps.append({"类型": "卖点缺依据", "说明": item["卖点"], "处理方式": "补产品事实或改写成可验证表述"})
    for seg in analysis.get("edit_plan") or []:
        if seg.get("gap"):
            gaps.append({"类型": "素材缺口", "说明": seg.get("gap"),
                         "处理方式": "实拍补拍或生成，按 ABC 归档"})
    facts = context.get("facts") or []
    missing = [field for field in ("材质", "重量", "尺寸", "品牌") if field not in {f.get("field") for f in facts}]
    if missing:
        gaps.append({"类型": "规格缺失", "说明": f"缺少：{'、'.join(missing)}",
                     "处理方式": "在 ASIN 知识库补齐规格参数，或人工补录后重跑"})
    if context.get("conflicts"):
        for conflict in context["conflicts"]:
            gaps.append({"类型": "事实冲突", "说明": f"{conflict['field']}：{conflict['fact_span']} vs {conflict['claim_span']}",
                         "处理方式": "运营确认对外口径后再上脚本"})

    bundle = {"product": product_name, "spu": context.get("spu"), "market": context.get("market"),
              "analysisVideo": Path(args.analysis).stem, "basic": basic, "mapping": mapping,
              "shots": shots, "gaps": gaps}
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(bundle, ensure_ascii=False, indent=2), encoding="utf-8")

    wb = Workbook()
    first = wb.active
    first.title = "我方脚本"
    first.append(HEADERS["我方脚本"])
    for shot in shots:
        first.append([shot["段"], shot["原片文案"], shot["原片英文"], shot["原片画面"],
                      shot["我方替换草稿"], shot["状态"]])
    style(first, [8, 40, 40, 40, 46, 26])

    ws2 = wb.create_sheet("基本信息")
    ws2.append(HEADERS["基本信息"])
    for row in basic:
        ws2.append([row["field"], row["value"], row["source"]])
    style(ws2, [14, 70, 30])

    ws3 = wb.create_sheet("卖点映射")
    ws3.append(HEADERS["卖点映射"])
    for row in mapping:
        ws3.append([row["卖点"], row["英文"], row["分级"], row["人群"], row["买点"],
                    row["对应我方素材"], row["来源"], row["匹配度"]])
    style(ws3, [30, 40, 8, 16, 26, 46, 22, 8])

    ws4 = wb.create_sheet("缺口")
    ws4.append(HEADERS["缺口"])
    for row in gaps:
        ws4.append([row["类型"], row["说明"], row["处理方式"]])
    style(ws4, [14, 70, 30])

    xlsx = out.with_suffix(".xlsx")
    wb.save(xlsx)
    print("json:", out)
    print("excel:", xlsx)
    print(f"shots {len(shots)} | basic {len(basic)} | mapping {len(mapping)} | gaps {len(gaps)}")


if __name__ == "__main__":
    main()
