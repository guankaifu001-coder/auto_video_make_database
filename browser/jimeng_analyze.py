"""即梦「视频反解」技能自动化：链接 → 逐镜反解 + 聚合 JSON → 落盘。

用法：
  python -m browser.jimeng_analyze --url <mp4> --video-id <id>
输出：
  .runtime/pipeline/analyses/<id>.json   {video_id, video_url, reply, analysis}
  .runtime/pipeline/analyses/<id>.md     原始回复
"""
from __future__ import annotations

import argparse
import json
import re
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

CDP = "http://127.0.0.1:9222"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / ".runtime" / "pipeline" / "analyses"

PROMPT = """用视频反解技能拆解这条视频：{url}

拆完之后，在最后追加一个 JSON 代码块（只写 JSON），结构：
{{"script_type":"生活场景型|卖点讲解型|开箱直拍型|测评对比型|买家卖家秀型|剧情演绎型",
"language":"en","segments":[{{"label":"A|B|C","name":"钩子|信息/卖点|行动号召","start":0,"end":4,
"visual":"画面","text_en":"英文口播或字幕原文","text_zh":"中文翻译",
"hook_type":"场景|痛点|情绪|文案|信任|视觉·生理|互动|营销·促销|对比|功能|无",
"selling_point":"卖点","selling_point_tier":"S|A|B|无"}}],
"hooks":[{{"type":"钩子类型","text_en":"...","text_zh":"...","why":"为什么有效"}}],
"selling_points":[{{"text_zh":"卖点","text_en":"英文","tier":"S|A|B","audience":"人群","buying_point":"买点"}}],
"cta":{{"text_en":"...","text_zh":"...","type":"限时优惠|清库存|赠品|折扣|加购提醒|引导关注|无"}},
"edit_plan":[{{"shot":1,"start":0,"end":2,"reuse":"可复用镜头","gap":"我们缺的素材"}}],
"notes":"限制说明"}}
时间轴：0-4s 为 A，最后 4s 为 C，中间为 B；片长不足 10s 按真实时长切分并在 notes 说明。"""

FOLLOWUP = "继续：把上面的反解结果按我给的 JSON 结构输出，只输出 JSON 代码块。"


def extract_json(text: str) -> dict:
    for raw in re.findall(r"```json\s*(\{.*?\})\s*```", text, re.S)[::-1]:
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            continue
    for raw in re.findall(r"\{[\s\S]{80,}\}", text)[::-1]:
        try:
            data = json.loads(raw)
            if isinstance(data, dict) and "segments" in data:
                return data
        except json.JSONDecodeError:
            continue
    return {}


class Chat:
    def __init__(self, page):
        self.page = page

    def assistant_count(self) -> int:
        return self.page.locator('[class*="assistant-message-text"]').count()

    def last_text(self) -> str:
        items = self.page.locator('[class*="assistant-message-text"]')
        return items.last.inner_text() if items.count() else ""

    def send(self, text: str) -> None:
        editor = self.page.locator('[contenteditable="true"]:visible').last
        editor.click()
        self.page.keyboard.insert_text(text)
        self.page.wait_for_timeout(800)
        self.page.keyboard.press("Enter")

    def wait_reply(self, before: int, timeout: int = 240) -> str:
        deadline = time.time() + timeout
        stable = 0
        last = ""
        while time.time() < deadline:
            self.page.wait_for_timeout(4000)
            if self.assistant_count() <= before:
                continue
            text = self.last_text()
            if len(text) > 200 and text == last:
                stable += 1
                if stable >= 2:
                    return text
            else:
                stable = 0
                last = text
        return self.last_text()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True)
    parser.add_argument("--video-id", required=True)
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(CDP)
        ctx = browser.contexts[0]
        page = [pg for pg in ctx.pages if "jimeng" in pg.url][-1]
        page.goto("https://jimeng.jianying.com/ai-tool/generate", wait_until="domcontentloaded", timeout=60000)
        page.wait_for_timeout(5000)
        chat = Chat(page)
        before = chat.assistant_count()

        editor = page.locator('[contenteditable="true"]:visible').last
        editor.click()
        page.keyboard.type("/")
        page.wait_for_timeout(1200)
        page.get_by_text("视频反解", exact=False).first.click()
        page.wait_for_timeout(1500)
        page.screenshot(path=str(OUT / f"{args.video_id}-skill.png"))

        chat.send(PROMPT.format(url=args.url))
        print("sent prompt, waiting ...")
        reply = chat.wait_reply(before, timeout=300)
        print("reply chars:", len(reply))
        analysis = extract_json(reply)
        if not analysis:
            print("json 缺失，追问一次")
            before2 = chat.assistant_count()
            chat.send(FOLLOWUP)
            reply2 = chat.wait_reply(before2, timeout=180)
            reply = reply + "\n\n---\n" + reply2
            analysis = extract_json(reply)

        page.screenshot(path=str(OUT / f"{args.video_id}-reply.png"))
        (OUT / f"{args.video_id}.md").write_text(reply, encoding="utf-8")
        payload = {"video_id": args.video_id, "video_url": args.url,
                   "source": "jimeng.video_reverse_skill", "analysis": analysis,
                   "reply_chars": len(reply)}
        (OUT / f"{args.video_id}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2),
                                                   encoding="utf-8")
        print("json:", bool(analysis), "segments:", len(analysis.get("segments") or []))


if __name__ == "__main__":
    main()
