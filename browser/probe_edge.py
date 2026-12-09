"""用 Playwright 打开 Edge（独立 profile），探测即梦页面状态。"""
from __future__ import annotations

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

PROFILE = Path(__file__).resolve().parent.parent / ".runtime" / "edge-profile"
URL = sys.argv[1] if len(sys.argv) > 1 else "https://jimeng.jianying.com/ai-tool/home"


def main() -> None:
    PROFILE.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            user_data_dir=str(PROFILE),
            channel="msedge",
            headless=False,
            viewport={"width": 1280, "height": 860},
            args=["--disable-blink-features=AutomationControlled"],
        )
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(URL, wait_until="domcontentloaded", timeout=60000)
        page.wait_for_timeout(5000)
        print("URL:", page.url)
        print("TITLE:", page.title())
        shot = PROFILE.parent / "jimeng-probe.png"
        page.screenshot(path=str(shot), full_page=False)
        print("SHOT:", shot)
        text = page.inner_text("body")[:600].replace("\n", " | ")
        print("BODY:", text)
        ctx.close()


if __name__ == "__main__":
    main()
