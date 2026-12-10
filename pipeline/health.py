"""数据体检：只读检查工作台依赖的数据文件，输出 JSON + 人类可读摘要。

用法：
  python -m pipeline.health            # 默认写 .runtime/pipeline/health-<stamp>.json
  python -m pipeline.health --out x.json
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "demo" / "catalog"
ANALYSES = ROOT / ".runtime" / "pipeline" / "analyses"
BATCH = CATALOG / "reverse-batch.json"


def _load(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        return {"_error": f"{type(exc).__name__}: {exc}"}


def _stamp() -> str:
    return datetime.now().strftime("%Y%m%d-%H%M%S")


def check_products(path: Path) -> dict:
    data = _load(path)
    if "_error" in data:
        return {"file": str(path.relative_to(ROOT)), "error": data["_error"]}
    cats = data.get("categories") or []
    spus = [spu for cat in cats for spu in (cat.get("spus") or [])]
    versions = [v for spu in spus for v in (spu.get("versions") or [])]
    with_asin = [v for v in versions if v.get("asin")]
    with_bullets = [v for v in versions if v.get("bullets")]
    images = [len(v.get("images") or []) for v in versions]
    return {
        "file": str(path.relative_to(ROOT)),
        "categories": len(cats),
        "spus": len(spus),
        "versions": len(versions),
        "versions_with_asin": len(with_asin),
        "versions_with_bullets": len(with_bullets),
        "images_total": sum(images),
        "images_avg": round(sum(images) / len(images), 2) if images else 0,
        "images_zero": sum(1 for n in images if n == 0),
        "bullet_coverage": round(len(with_bullets) / len(versions), 3) if versions else 0,
        "asin_coverage": round(len(with_asin) / len(versions), 3) if versions else 0,
    }


def check_candidates() -> dict:
    result = {"files": [], "candidates": 0, "videos": 0, "video_status": {}, "ok_rate": 0.0}
    status = Counter()
    cands = 0
    vids = 0
    for path in sorted(CATALOG.glob("recommend-*.json")):
        data = _load(path)
        if "_error" in data:
            result["files"].append({"file": path.name, "error": data["_error"]})
            continue
        items = data.get("items") or []
        cands += len(items)
        for item in items:
            for video in item.get("videos") or []:
                vids += 1
                status[video.get("status") or "unknown"] += 1
        result["files"].append({"file": path.name, "items": len(items)})
    result["candidates"] = cands
    result["videos"] = vids
    result["video_status"] = dict(status)
    checked = status.get("ok", 0) + status.get("http-403", 0) + status.get("error", 0)
    result["checked"] = checked
    result["ok_rate"] = round(status.get("ok", 0) / checked, 3) if checked else 0.0
    result["checked_rate"] = round(checked / vids, 3) if vids else 0.0
    return result


def check_analyses() -> dict:
    files = sorted(ANALYSES.glob("*.json")) if ANALYSES.exists() else []
    rows = []
    md5s = Counter()
    missing_segments = 0
    failed = 0
    for path in files:
        data = _load(path)
        if "_error" in data:
            rows.append({"file": path.name, "error": data["_error"]})
            continue
        analysis = data.get("analysis") if isinstance(data.get("analysis"), dict) else data
        if data.get("ok") is False:
            failed += 1
            rows.append({"file": path.name, "ok": False, "failed_reason": (data.get("failed_reason") or "")[:80]})
            continue
        segs = analysis.get("segments") or []
        if not segs:
            missing_segments += 1
        md5 = (data.get("md5") or analysis.get("md5") or "").strip()
        md5s[md5] += 1
        rows.append(
            {
                "file": path.name,
                "ok": bool(data.get("ok", True)),
                "script_type": analysis.get("script_type", ""),
                "duration": analysis.get("duration_seconds", 0),
                "segments": len(segs),
                "hooks": len(analysis.get("hooks") or []),
                "selling_points": len(analysis.get("selling_points") or []),
                "md5": md5[:12],
                "duplicate_md5": bool(md5) and md5s[md5] > 1,
            }
        )
    dup = sum(1 for r in rows if r.get("duplicate_md5"))
    return {"count": len(files), "failed": failed, "missing_segments": missing_segments, "duplicate_md5": dup, "items": rows}


def check_batch() -> dict:
    data = _load(BATCH) if BATCH.exists() else {"_error": "missing"}
    if "_error" in data:
        return {"file": str(BATCH.relative_to(ROOT)), "error": data["_error"]}
    return {
        "file": str(BATCH.relative_to(ROOT)),
        "videos": len(data.get("videos") or []),
        "segments": len(data.get("segments") or []),
        "hooks": len(data.get("hooks") or []),
        "selling_points": len(data.get("sellingPoints") or []),
        "assets": len(data.get("assets") or []),
    }


def check_asset_library() -> dict:
    path = ROOT / ".runtime" / "pipeline" / "asset-library.json"
    data = _load(path) if path.exists() else {"_error": "missing"}
    if "_error" in data:
        return {"file": str(path.relative_to(ROOT)), "error": data["_error"]}
    assets = data if isinstance(data, list) else data.get("assets") or []
    kinds = Counter((a.get("kind") or "?") for a in assets)
    with_media = sum(1 for a in assets if a.get("media"))
    return {"count": len(assets), "kinds": dict(kinds), "with_media": with_media}


def render(report: dict) -> str:
    lines = [f"数据体检 · {report['checked_at']}"]
    p = report["products"]["our_products"]
    if "error" not in p:
        lines.append(
            f"- 我方产品：{p['spus']} SPU / {p['versions']} 版本；ASIN 覆盖 {p['asin_coverage']:.0%}、"
            f"五点覆盖 {p['bullet_coverage']:.0%}；图片共 {p['images_total']} 张（均值 {p['images_avg']}，无图 {p['images_zero']} 个）"
        )
    d = report["products"]["dtc_library"]
    if "error" not in d:
        lines.append(
            f"- DTC 全量：{d['spus']} SPU / {d['versions']} 版本；ASIN 覆盖 {d['asin_coverage']:.0%}、"
            f"五点覆盖 {d['bullet_coverage']:.0%}；无图 {d['images_zero']} 个"
        )
    c = report["candidates"]
    lines.append(
        f"- 候选池：{c['candidates']} 商品 / {c['videos']} 条视频；已校验 {c.get('checked', 0)} 条"
        f"（可下载 {c['ok_rate']:.0%}），未校验 {c['videos'] - c.get('checked', 0)} 条"
    )
    a = report["analyses"]
    lines.append(
        f"- 反解记录：{a['count']} 条；失败 {a.get('failed', 0)} 条；成功但无片段 {a['missing_segments']} 条；重复 MD5 {a['duplicate_md5']} 条"
    )
    b = report["batch"]
    if "error" in b:
        lines.append(f"- 反解批次：{b['error']}")
    else:
        lines.append(f"- 反解批次：{b['videos']} 视频 / {b['segments']} 片段 / {b['assets']} 素材")
    lib = report["asset_library"]
    if "error" in lib:
        lines.append(f"- 素材库导出：{lib['error']}")
    else:
        lines.append(f"- 素材库导出：{lib['count']} 条（{lib.get('kinds')}），带媒体 {lib.get('with_media', 0)} 条")
    warnings = report.get("warnings") or []
    if warnings:
        lines.append("- 需关注：")
        lines.extend(f"  - {w}" for w in warnings)
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    report = {
        "checked_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "products": {
            "our_products": check_products(CATALOG / "our-products.json"),
            "dtc_library": check_products(CATALOG / "dtc-library.json"),
        },
        "candidates": check_candidates(),
        "analyses": check_analyses(),
        "batch": check_batch(),
        "asset_library": check_asset_library(),
    }
    warnings = []
    cand = report["candidates"]
    if cand["videos"] and cand.get("checked_rate", 0) < 0.5:
        warnings.append(
            f"候选视频仅校验 {cand.get('checked', 0)}/{cand['videos']} 条（{cand.get('checked_rate', 0):.0%}），"
            f"已校验中可下载 {cand['ok_rate']:.0%}；反解前先跑 pipeline.link_check"
        )
    ana = report["analyses"]
    if ana["duplicate_md5"]:
        warnings.append(f"{ana['duplicate_md5']} 条反解来自同一 MD5，疑似重复候选")
    if ana.get("failed"):
        warnings.append(f"{ana['failed']} 条反解失败，需重跑")
    if ana["missing_segments"]:
        warnings.append(f"{ana['missing_segments']} 条反解没有片段，需 --reparse 或重跑")
    report["warnings"] = warnings

    out = Path(args.out) if args.out else ROOT / ".runtime" / "pipeline" / f"health-{_stamp()}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(render(report))
    print(f"\n明细：{out}")


if __name__ == "__main__":
    main()
