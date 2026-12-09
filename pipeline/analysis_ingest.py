"""即梦反解结果 → 工作台素材（H/S/C）+ Excel 回填（按用户的《三频共振视频拆解》表）。

用法：
  python -m pipeline.analysis_ingest --analysis .runtime/pipeline/analyses/<id>.json \
      --product OPH25-1026 --out-dir deliverables/analysis
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parent.parent
KIND_BY_LABEL = {"A": "H", "B": "S", "C": "C"}


def load(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    analysis = data.get("analysis") or {}
    if not analysis:
        raise SystemExit("分析 JSON 为空")
    return data


def to_workbench(data: dict, product: str) -> dict:
    analysis = data["analysis"]
    video_id = data["video_id"]
    segments = []
    for index, seg in enumerate(analysis.get("segments") or [], start=1):
        label = str(seg.get("label") or "B")
        segments.append({
            "key": f"{video_id}-{index}",
            "kind": KIND_BY_LABEL.get(label, "S"),
            "band": label,
            "start": seg.get("start"),
            "end": seg.get("end"),
            "title": seg.get("name") or "",
            "text": seg.get("text_zh") or "",
            "translation": seg.get("text_en") or "",
            "visual": seg.get("visual") or "",
            "tag": seg.get("hook_type") or "",
            "audience": seg.get("audience") or "",
            "buyingPoint": seg.get("selling_point") or "",
            "tier": seg.get("selling_point_tier") or "",
            "selected": True,
        })
    assets = []
    for seg in segments:
        assets.append({
            "id": f"A-{seg['key']}",
            "kind": seg["kind"],
            "band": seg["band"],
            "text": seg["text"],
            "textLocal": seg["translation"],
            "tag": seg["tag"],
            "tier": seg["tier"],
            "sourceVideo": video_id,
            "sourceStart": seg["start"],
            "sourceEnd": seg["end"],
            "status": "draft",
        })
    return {
        "kind": "meiying_analysis_ingest",
        "schema": "three-frequency-v1",
        "product": product,
        "videoId": video_id,
        "videoUrl": data.get("video_url"),
        "scriptType": analysis.get("script_type"),
        "language": analysis.get("language"),
        "segments": segments,
        "assets": assets,
        "hooks": analysis.get("hooks") or [],
        "sellingPoints": analysis.get("selling_points") or [],
        "cta": analysis.get("cta") or {},
        "editPlan": analysis.get("edit_plan") or [],
        "notes": analysis.get("notes") or "",
    }


HEADERS_ANALYSIS = ["镜号", "三段", "起止秒", "时长", "画面内容", "文案原文", "中文翻译",
                    "钩子类型", "卖点", "卖点分级"]
HEADERS_HOOKS = ["序号", "钩子类型", "开头文案英文原文", "中文翻译", "为什么有效"]
HEADERS_SP = ["序号", "卖点分级", "卖点内容（中文）", "卖点内容（英文）", "对应人群", "对应买点"]
HEADERS_EDIT = ["镜号", "起止秒", "可复用镜头", "我们缺的素材"]


def style_sheet(ws, widths: list[int], freeze: str = "A2") -> None:
    fill = PatternFill("solid", fgColor="EAF1FF")
    for index, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(index)].width = width
    for cell in ws[1]:
        cell.font = Font(bold=True)
        cell.fill = fill
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    ws.freeze_panes = freeze
    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.alignment = Alignment(vertical="top", wrap_text=True)


def build_workbook(bundle: dict) -> Workbook:
    wb = Workbook()
    ws = wb.active
    ws.title = "第二步-视频拆解"
    ws.append(HEADERS_ANALYSIS)
    for index, seg in enumerate(bundle["segments"], start=1):
        start, end = seg.get("start") or 0, seg.get("end") or 0
        ws.append([index, f"{seg['band']}（{seg['kind']}）", f"{start}-{end}",
                   round(float(end) - float(start), 2), seg["visual"], seg["translation"],
                   seg["text"], seg["tag"], seg["buyingPoint"], seg["tier"]])
    style_sheet(ws, [6, 10, 12, 8, 46, 40, 32, 12, 30, 10])

    ws2 = wb.create_sheet("第三步-钩子库")
    ws2.append(HEADERS_HOOKS)
    for index, hook in enumerate(bundle["hooks"], start=1):
        ws2.append([index, hook.get("type"), hook.get("text_en"), hook.get("text_zh"), hook.get("why")])
    style_sheet(ws2, [6, 12, 42, 32, 40])

    ws3 = wb.create_sheet("第四步-卖点排序")
    ws3.append(HEADERS_SP)
    for index, sp in enumerate(bundle["sellingPoints"], start=1):
        ws3.append([index, sp.get("tier"), sp.get("text_zh"), sp.get("text_en"),
                    sp.get("audience"), sp.get("buying_point")])
    style_sheet(ws3, [6, 10, 34, 42, 18, 30])

    ws4 = wb.create_sheet("剪辑清单与缺口")
    ws4.append(HEADERS_EDIT)
    for shot in bundle["editPlan"]:
        ws4.append([shot.get("shot"), f"{shot.get('start')}-{shot.get('end')}",
                    shot.get("reuse"), shot.get("gap")])
    style_sheet(ws4, [6, 12, 40, 44])

    ws5 = wb.create_sheet("说明")
    ws5.append(["字段", "值"])
    for key, value in (("产品", bundle["product"]), ("视频ID", bundle["videoId"]),
                       ("链接", bundle["videoUrl"]), ("脚本类型", bundle["scriptType"]),
                       ("语言", bundle["language"]), ("来源", "即梦「视频反解」技能（官方）"),
                       ("说明", bundle["notes"])):
        ws5.append([key, value])
    style_sheet(ws5, [14, 100])
    return wb


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--analysis", required=True)
    parser.add_argument("--product", default="")
    parser.add_argument("--out-dir", default=str(ROOT / "deliverables" / "analysis"))
    args = parser.parse_args()

    source = Path(args.analysis)
    data = load(source)
    bundle = to_workbench(data, args.product)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = f"{args.product or 'unknown'}-{bundle['videoId']}"

    json_path = out_dir / f"{stem}.workbench.json"
    json_path.write_text(json.dumps(bundle, ensure_ascii=False, indent=2), encoding="utf-8")

    wb = build_workbook(bundle)
    xlsx_path = out_dir / f"三频共振拆解-{stem}.xlsx"
    wb.save(xlsx_path)
    print(f"workbench: {json_path}")
    print(f"excel: {xlsx_path}")
    print(f"segments {len(bundle['segments'])} | assets {len(bundle['assets'])} | "
          f"hooks {len(bundle['hooks'])} | sp {len(bundle['sellingPoints'])} | "
          f"edit {len(bundle['editPlan'])}")


if __name__ == "__main__":
    main()
