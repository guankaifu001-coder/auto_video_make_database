"""只读主链验收：走一遍六步工作台，记录每步是否渲染、有无 JS 错误，产出 JSON 报告与截图。

不修改 demo/，不写入 localStorage 的业务数据（除页面自身渲染），只观察。
用法：
  python scripts/acceptance_chain.py                     # 默认 http://127.0.0.1:3014/
  python scripts/acceptance_chain.py --base http://127.0.0.1:3014 --out .runtime/acceptance/report.json
  python scripts/acceptance_chain.py --full              # 额外走选品→候选，不粘贴反解
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
STEPS = ["参考视频", "分别反解", "文字素材库", "卖点与脚本", "适配与审阅", "片段与成片"]


def probe(page) -> dict:
    return {
        "chars": len(page.evaluate("document.body.innerText") or ""),
        "version": (page.locator("#workbench-version").inner_text() if page.locator("#workbench-version").count() else "")[:120],
        "step_buttons": page.locator('[data-action="step"]').count(),
        "our_rows": page.locator('[data-action="pick-spu"]').count(),
        "candidates": page.locator('.cand').count(),
        "asset_cards": page.locator('.asset-card').count(),
        "composer_board": page.locator('#composer-board, .cb-board').count(),
        "errors": [],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:3014/")
    parser.add_argument("--out", default="")
    parser.add_argument("--screens", default="")
    parser.add_argument("--full", action="store_true")
    args = parser.parse_args()

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    out = Path(args.out) if args.out else ROOT / ".runtime" / "acceptance" / f"report-{stamp}.json"
    shots = Path(args.screens) if args.screens else out.parent / f"shots-{stamp}"
    out.parent.mkdir(parents=True, exist_ok=True)
    shots.mkdir(parents=True, exist_ok=True)

    report = {"base": args.base, "started_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "steps": [], "ok": False}
    page_errors: list[str] = []

    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        page = browser.contexts[0].new_page()
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))
        page.goto(args.base, wait_until="load", timeout=60000)
        page.wait_for_selector('[data-action="step"]', timeout=30000)
        page.wait_for_timeout(1200)

        buttons = page.locator('[data-action="step"]')
        count = min(buttons.count(), len(STEPS))
        for i in range(count):
            buttons.nth(i).click()
            page.wait_for_timeout(900)
            info = probe(page)
            info["index"] = i
            info["label"] = STEPS[i]
            page.screenshot(path=str(shots / f"step-{i + 1}.png"), full_page=False)
            report["steps"].append(info)

        if args.full:
            page.locator('[data-action="step"]').nth(0).click()
            page.wait_for_timeout(900)
            if page.locator('[data-action="pick-spu"]').count():
                page.locator('[data-action="pick-spu"]').first.click()
                page.wait_for_timeout(1200)
                report["full"] = probe(page)
            else:
                report["full"] = {"error": "第一步没有我们的产品行（our-products 未渲染）"}

        report["page_errors"] = page_errors
        report["finished_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        report["ok"] = len(report["steps"]) == len(STEPS) and all(s["chars"] > 200 for s in report["steps"]) and not page_errors
        page.close()

    out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    for step in report["steps"]:
        print(f"step{step['index'] + 1} {step['label']}: chars={step['chars']} rows={step['our_rows']} cand={step['candidates']} assets={step['asset_cards']}")
    print(f"page_errors={len(page_errors)} ok={report['ok']}")
    print(f"报告：{out}\n截图：{shots}")
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
