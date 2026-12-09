"""通过 CDP 连接已启动的 Edge：截图 / 列页面 / 点击文本 / 输入。

用法：
  python browser/cdp.py shot [out.png]
  python browser/cdp.py pages
  python browser/cdp.py goto <url>
  python browser/cdp.py click "<text>"
  python browser/cdp.py fill "<selector>" "<value>"
  python browser/cdp.py text
"""
from __future__ import annotations

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9222"


def page_of(ctx):
    pages = [p for p in ctx.pages if not p.is_closed()]
    return pages[-1] if pages else ctx.new_page()


def main() -> None:
    cmd = sys.argv[1] if len(sys.argv) > 1 else "shot"
    out = Path(__file__).resolve().parent.parent / ".runtime"
    out.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(CDP)
        ctx = browser.contexts[0] if browser.contexts else browser.new_context()
        page = page_of(ctx)
        if cmd == "pages":
            for item in ctx.pages:
                print(item.url, "|", item.title())
        elif cmd == "goto":
            page.goto(sys.argv[2], wait_until="domcontentloaded", timeout=60000)
            page.wait_for_timeout(3000)
            print("URL:", page.url, "|", page.title())
        elif cmd == "click":
            page.get_by_text(sys.argv[2], exact=False).first.click(timeout=15000)
            page.wait_for_timeout(2500)
            print("clicked:", sys.argv[2], "->", page.url)
        elif cmd == "fill":
            page.fill(sys.argv[2], sys.argv[3], timeout=15000)
            print("filled:", sys.argv[2])
        elif cmd == "text":
            print(page.inner_text("body")[:1500].replace("\n", " | "))
        else:
            target = Path(sys.argv[2]) if len(sys.argv) > 2 else out / "cdp-shot.png"
            page.screenshot(path=str(target), full_page=False)
            print("URL:", page.url)
            print("SHOT:", target)


if __name__ == "__main__":
    main()

