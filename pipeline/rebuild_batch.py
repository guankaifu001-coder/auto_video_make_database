"""从已保存的反解结果重出批次 Excel / 素材库 / 前端文件（不再调用即梦，0 积分）。

python -m pipeline.rebuild_batch --product SF24-0770
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from pipeline.reverse_workflow import ANALYSES, ROOT, build_batch, write_excel


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--product", default="")
    parser.add_argument("--out-dir", default=str(ROOT / "deliverables" / "analysis"))
    args = parser.parse_args()

    candidates = []
    for path in sorted(ANALYSES.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        analysis = data.get("analysis") or {}
        if not analysis:
            continue
        sig = "|".join(
            (s.get("text_en") or "") + (s.get("visual") or "") for s in (analysis.get("segments") or [])
        )
        md5 = data.get("md5") or ""
        candidates.append((data.get("analyzed_at") or "", sig, md5, data))

    # 同一份结果被套用到多条视频时，保留最早分析的那条
    candidates.sort(key=lambda x: x[0])
    seen = set()
    bundles = []
    seen_md5 = set()
    for _, sig, md5, data in candidates:
        if sig and sig in seen:
            print(f"跳过重复结果（疑似套用其他视频）：{data.get('video_id')}")
            continue
        if md5 and md5 in seen_md5:
            print(f"跳过重复素材（同一文件 md5={md5}）：{data.get('video_id')}")
            continue
        seen.add(sig)
        if md5:
            seen_md5.add(md5)
        title = (data.get("title") or "").strip()
        if not title or len(title) > 60 or "视频仅" in title or "秒" in title[:20]:
            title = f"反解参考 · {data.get('video_id')}"
        bundles.append(
            {
                "video_id": data.get("video_id"),
                "video_url": data.get("video_url"),
                "title": title,
                "analysis": data["analysis"],
            }
        )
    if not bundles:
        raise SystemExit("没有可用的反解结果")

    batch = build_batch(bundles, args.product)
    batch["_bundles"] = bundles
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M")
    json_path = out_dir / f"反解批次-{args.product or 'unknown'}-{stamp}.json"
    json_path.write_text(json.dumps(batch, ensure_ascii=False, indent=2), encoding="utf-8")
    xlsx_path = out_dir / f"反解批次-{args.product or 'unknown'}-{stamp}.xlsx"
    write_excel(batch, xlsx_path)

    library_path = ROOT / ".runtime" / "pipeline" / "asset-library.json"
    merged = {}
    if library_path.exists():
        for asset in json.loads(library_path.read_text(encoding="utf-8")).get("assets", []):
            merged[asset["id"]] = asset
    for asset in batch["assets"]:
        merged[asset["id"]] = asset
    library_path.write_text(
        json.dumps(
            {"kind": "meiying_asset_library", "assets": list(merged.values()), "builtAt": time.strftime("%Y-%m-%dT%H:%M:%S")},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    front = ROOT / "demo" / "catalog" / "reverse-batch.json"
    front.write_text(json.dumps({k: v for k, v in batch.items() if not k.startswith("_")}, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"批次：{len(bundles)} 条视频 / {len(batch['segments'])} 个片段 / {len(batch['assets'])} 个素材")
    print("  json:", json_path)
    print("  excel:", xlsx_path)
    print("  library:", library_path)
    print("  front:", front)


if __name__ == "__main__":
    main()
