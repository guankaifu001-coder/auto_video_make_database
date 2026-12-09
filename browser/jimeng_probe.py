"""即梦（jimeng.jianying.com）链接反解探针：把视频链接交给 Agent 对话，观察是否能吃链接并返回结构化拆解。"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9222"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / ".runtime"
OUT.mkdir(exist_ok=True)


def main() -> None:
    url = sys.argv[1] if len(sys.argv) > 1 else ""
    mode = sys.argv[2] if len(sys.argv) > 2 else "inspect"
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(CDP)
        ctx = browser.contexts[0]
        page = [pg for pg in ctx.pages if "jimeng" in pg.url][-1] if any("jimeng" in pg.url for pg in ctx.pages) else ctx.new_page()
        page.goto("https://jimeng.jianying.com/ai-tool/generate", wait_until="domcontentloaded", timeout=60000)
        page.wait_for_timeout(4000)
        if mode == "inspect":
            data = page.evaluate(
                """() => {
                    const out = [];
                    document.querySelectorAll('[contenteditable="true"], textarea').forEach((el, i) => {
                        out.push({i, tag: el.tagName, cls: (el.className||'').toString().slice(0,120),
                                  placeholder: el.getAttribute('data-placeholder') || el.getAttribute('placeholder') || '',
                                  visible: !!(el.offsetWidth || el.offsetHeight)});
                    });
                    const btns = [];
                    document.querySelectorAll('button, [role="button"]').forEach((b, i) => {
                        const t = (b.innerText || '').trim().slice(0, 20);
                        if (t) btns.push({i, t, cls: (b.className||'').toString().slice(0, 80)});
                    });
                    return {editors: out, buttons: btns.slice(0, 40), title: document.title};
                }"""
            )
            print(json.dumps(data, ensure_ascii=False, indent=1)[:3000])
        elif mode == "send":
            prompt = sys.argv[3]
            editor = page.locator('[contenteditable="true"]:visible').last
            editor.click()
            page.wait_for_timeout(400)
            page.keyboard.insert_text(prompt)
            page.wait_for_timeout(1200)
            page.screenshot(path=str(OUT / "jimeng-typed.png"))
            editor.press("Enter")
            print("sent")
            for i in range(24):
                page.wait_for_timeout(5000)
                text = page.inner_text("body")
                (OUT / "jimeng-reply.txt").write_text(text, encoding="utf-8")
                if "重新生成" in text or "已完成" in text:
                    print(f"reply after {(i + 1) * 5}s")
                    break
            page.screenshot(path=str(OUT / "jimeng-reply.png"), full_page=False)
            print("reply saved:", (OUT / "jimeng-reply.txt").stat().st_size, "chars")


if __name__ == "__main__":
    main()

