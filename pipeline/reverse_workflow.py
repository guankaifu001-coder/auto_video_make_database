"""视频反解自动工作流：候选视频链接 → 即梦「视频反解」→ 落盘 → Excel + 素材库。

这是「人工挑片」之后的自动化环节：
  1. 读队列（候选页勾选导出 / 手写 JSON / 推荐列表按序号挑）
  2. 逐条打开即梦新会话，调用官方「视频反解」技能，粘贴链接，等待回复
  3. 抽取 JSON → .runtime/pipeline/analyses/<id>.json|.md
  4. 全部跑完 → 汇总 Excel（总览 / 逐镜拆解 / 钩子库 / 卖点 / 剪辑清单）+ 素材库 JSON

用法：
  python -m pipeline.reverse_workflow --from-recommend demo/catalog/recommend-GB-沙发.json --picks 1,2 --product SF24-0770
  python -m pipeline.reverse_workflow --queue .runtime/queue.json --product SF24-0770
  python -m pipeline.reverse_workflow --url <mp4> --video-id 7695759515593100577
  python -m pipeline.reverse_workflow ... --dry-run     # 只打印将要跑什么
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

ANALYSES = ROOT / ".runtime" / "pipeline" / "analyses"
CDP = "http://127.0.0.1:9233"
GENERATE_URL = "https://jimeng.jianying.com/ai-tool/generate"

from pipeline.reverse_prompt import reference_analysis_prompt
# Retained for existing diagnostics using PROMPT.format(url=...).
PROMPT = reference_analysis_prompt('__REFERENCE_URL__').replace('{','{{').replace('}','}}').replace('__REFERENCE_URL__','{url}')

FOLLOWUP = "继续：把上面的反解结果按我给的 JSON 结构输出，只输出 JSON 代码块。"


def extract_json(text: str) -> dict:
    """从回复里找 JSON：先找 ```json 代码块，再逐个 '{' 做平衡解析（即梦经常不带代码块）。"""
    dec = json.JSONDecoder()
    for raw in re.findall(r"```json\s*(\{.*?\})\s*```", text, re.S)[::-1]:
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            continue

    found = None
    index = 0
    while True:
        pos = text.find("{", index)
        if pos == -1:
            break
        try:
            value, end = dec.raw_decode(text[pos:])
        except json.JSONDecodeError:
            index = pos + 1
            continue
        if isinstance(value, dict) and "segments" in value:
            found = value  # 保留最后一个（通常是最终的修正版）
        index = pos + max(end, 1)
    return found or {}


# ---------------- 队列 ----------------


def queue_from_recommend(path: Path, picks: str) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    items = data.get("items") or data.get("candidates") or []
    wanted = [int(x) for x in re.split(r"[,，\s]+", picks.strip()) if x.strip().isdigit()]
    out = []
    for number, item in enumerate(items, start=1):
        if wanted and number not in wanted:
            continue
        videos = item.get("videos") or []
        if not videos:
            continue
        # 优先挑链接仍可下载的（先用 pipeline.link_check 扫一遍）
        videos = sorted(videos, key=lambda v: 0 if (isinstance(v, dict) and v.get("status") == "ok") else 1)
        first = videos[0]
        url = first.get("url") if isinstance(first, dict) else str(first)
        if not url or (isinstance(first, dict) and first.get("status", "").startswith("http-")):
            continue
        video_id = first.get("video_id") if isinstance(first, dict) and first.get("video_id") else extract_video_id(url)
        out.append(
            {
                "videoId": str(video_id),
                "url": url,
                "title": item.get("title") or "",
                "productId": item.get("product_id") or "",
                "gmv": item.get("gmv"),
                "linkStatus": first.get("status") if isinstance(first, dict) else "",
            }
        )
    return out


def extract_video_id(url: str) -> str:
    m = re.search(r"/video/(\d+)", url or "")
    return m.group(1) if m else re.sub(r"\W+", "", url)[-19:]


# ---------------- 即梦 ----------------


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
        assert_free_selection(self.page)
        self.page.keyboard.press("Enter")

    def wait_reply(self, before: int, timeout: int = 300) -> str:
        deadline = time.time() + timeout
        stable, last = 0, ""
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
                stable, last = 0, text
        return self.last_text()


MODEL_NAMES = [
    "自动模式", "Doubao 2.1 Lite", "Doubao 2.1 Pro", "GLM 5.4", "GLM 5.3 Flash",
    "Deepseek V4.1 Flash", "Deepseek V4 Pro", "Kimi K3.1 Pro", "Qwen 4 Max", "Qwen 3.8 Max",
]
FREE_MODEL = "GLM 5.3 Flash"  # 实测「视频反解」+ 该模型 = 本次消耗 0 积分


def _visible(page, pattern) -> bool:
    matches = page.get_by_text(pattern, exact=isinstance(pattern, str))
    return any(matches.nth(i).is_visible() for i in range(matches.count()))


def assert_free_selection(page) -> None:
    selected = page.locator('button, [role="button"], [aria-selected="true"], [aria-checked="true"]').filter(has_text=FREE_MODEL)
    if not any(selected.nth(i).is_visible() for i in range(selected.count())):
        raise RuntimeError("无法确认已选免费模型，已停止提交")
    if _visible(page, re.compile(r"(?:本次|预计)?消耗\s*[1-9]\d*\s*积分")):
        raise RuntimeError("检测到需消耗积分，已停止提交")
    if not _visible(page, re.compile(r"(?<![\d.])0\s*积分|(?:本次|此次|当前|该模型|此模型|费用|消耗|价格).{0,12}免费")):
        raise RuntimeError("无法确认当前操作免费或0积分，已停止提交")


def ensure_free_model(page) -> str:
    """Only continue with positive UI evidence; a model name alone is not a price guarantee."""
    try:
        for name in MODEL_NAMES:
            loc = page.get_by_text(name, exact=True)
            if loc.count():
                loc.first.click()
                break
        page.wait_for_timeout(900)
        target = page.get_by_text(FREE_MODEL, exact=True)
        if not target.count():
            raise RuntimeError("找不到免费模型，已停止提交")
        target.last.click()
        page.wait_for_timeout(700)
        assert_free_selection(page)
        return FREE_MODEL
    except Exception as exc:
        raise RuntimeError(f"免费模型校验未通过，已停止提交：{exc}") from exc


def validate_analysis(analysis: dict) -> None:
    if not isinstance(analysis, dict) or not isinstance(analysis.get("segments"), list) or not analysis["segments"]:
        raise ValueError("反解结果缺少有效片段列表")
    duration = analysis.get("duration_seconds")
    if duration is not None and (isinstance(duration, bool) or not isinstance(duration, (int, float)) or not math.isfinite(duration) or duration <= 0):
        raise ValueError("原片时长无效")
    for segment in analysis["segments"]:
        if not isinstance(segment, dict) or (segment.get("label") not in ("A", "B", "C") and not re.fullmatch(r"B[1-9]\d*", str(segment.get("label", "")))):
            raise ValueError("片段类型必须是A/B/C或B1、B2等卖点编号，不自动补钩子或收尾")
        start, end = segment.get("start"), segment.get("end")
        if any(isinstance(n, bool) or not isinstance(n, (int, float)) or not math.isfinite(n) for n in (start, end)) or start < 0 or end <= start or (duration is not None and end > duration):
            raise ValueError("片段时间无效或超过原片时长")


def login_ok(page) -> bool:
    body = page.inner_text("body")[:4000]
    return "扫码登录" not in body and "手机号登录" not in body


def signature(analysis: dict) -> str:
    return "|".join(
        ((s.get("text_en") or "") + (s.get("visual") or "")) for s in (analysis.get("segments") or [])
    )


def other_signatures(video_id: str) -> set[str]:
    out = set()
    for path in ANALYSES.glob("*.json"):
        if path.stem == video_id:
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            sig = signature(data.get("analysis") or {})
            if sig:
                out.add(sig)
        except Exception:
            continue
    return out


def analyze_one(page, item: dict, force: bool = False, shots_dir: Path | None = None) -> dict:
    video_id, url = item["videoId"], item["url"]
    target = ANALYSES / f"{video_id}.json"
    if target.exists() and not force:
        data = json.loads(target.read_text(encoding="utf-8"))
        if data.get("analysis") and data.get("policy_version") == 2:
            validate_analysis(data["analysis"])
            data.update(sourceId=item.get("sourceId"), sourceRev=item.get("sourceRev"))
            print(f"  跳过（已有结果）：{video_id}")
            return data

    page.goto(GENERATE_URL, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(5000)
    if not login_ok(page):
        raise SystemExit("即梦未登录：请先在 Edge 里扫码登录后再跑")

    # 每次用新对话，避免模型复用上一条视频的结论
    try:
        page.get_by_text("新建对话", exact=True).first.click()
        page.wait_for_timeout(1800)
    except Exception:
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(4000)

    chat = Chat(page)
    model = ensure_free_model(page)
    if model:
        print(f"  模型：{model}（0 积分）")
    before = chat.assistant_count()

    editor = page.locator('[contenteditable="true"]:visible').last
    editor.click()
    page.keyboard.type("/")
    page.wait_for_timeout(1200)
    page.get_by_text("视频反解", exact=False).first.click()
    page.wait_for_timeout(1500)

    chat.send(reference_analysis_prompt(url,item.get('title','')))
    print("  已发送，等待反解 ...")
    reply = chat.wait_reply(before, timeout=360)
    analysis = extract_json(reply)
    if not analysis:
        print("  JSON 缺失，追问一次")
        before2 = chat.assistant_count()
        chat.send(FOLLOWUP)
        reply2 = chat.wait_reply(before2, timeout=240)
        reply = reply + "\n\n---\n" + reply2
        analysis = extract_json(reply)

    # 校验：结果必须来自这条链接，不能是历史对话里别的视频
    md5s = re.findall(r"\b[0-9a-f]{32}\b", reply)
    md5 = md5s[0] if md5s else ""
    prior_md5 = {value for other in ANALYSES.glob("*.json")
                 if other.stem != video_id
                 for value in [json.loads(other.read_text(encoding="utf-8")).get("md5", "")] if value}
    prior = other_signatures(video_id)
    suspect = ""
    duplicate_of = ""
    if analysis:
        sig = signature(analysis)
        if md5 and md5 in prior_md5:
            duplicate_of = md5
        elif sig and sig in prior:
            suspect = "复用其他视频结果"
    if analysis and suspect:
        print(f"  校验失败（{suspect}），要求重做一次")
        before3 = chat.assistant_count()
        chat.send(f"你上面的 JSON 是其他视频的结果或对不上链接。请只针对这条链接 {url}（视频 {video_id}）重新反解；若无法读取该链接，直接说无法读取，不要套用别的视频。")
        reply3 = chat.wait_reply(before3, timeout=300)
        reply = reply + "\n\n---\n" + reply3
        analysis = extract_json(reply3)
        if analysis:
            md5s = re.findall(r"\b[0-9a-f]{32}\b", reply3)
            if md5s:
                md5 = md5s[0]
            sig = signature(analysis)
            if sig and sig in prior and not (md5 and md5 in prior_md5):
                analysis = {}
                suspect = "疑似复用其他视频结果"
            elif md5 and md5 in prior_md5:
                duplicate_of = md5
        if not suspect:
            suspect = ""

    if analysis:
        try:
            validate_analysis(analysis)
        except ValueError as exc:
            suspect = str(exc)
            analysis = {}
    if shots_dir and not analysis:
        shots_dir.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(shots_dir / f"{video_id}-failed.png"))

    failed_reason = suspect
    low = reply.lower()
    if not analysis and not failed_reason:
        for marker in ("403", "accessdenied", "拉不下来", "无法下载", "无法读取", "失效", "链接过期"):
            if marker in low:
                failed_reason = marker
                break

    (ANALYSES / f"{video_id}.md").write_text(reply, encoding="utf-8")
    payload = {
        "video_id": video_id,
        "policy_version": 2,
        "sourceId": item.get("sourceId"),
        "sourceRev": item.get("sourceRev"),
        "video_url": url,
        "title": item.get("title", ""),
        "source": "jimeng.video_reverse_skill",
        "analyzed_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "reply_chars": len(reply),
        "md5": md5,
        "duplicate_of": duplicate_of,
        "ok": bool(analysis),
        "failed_reason": failed_reason,
        "analysis": analysis,
    }
    target.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    if analysis:
        print(f"  完成：{video_id} segments={len(analysis.get('segments') or [])}")
    else:
        print(f"  失败：{video_id}（{failed_reason or '未拿到 JSON'}），已记录 .md，可稍后重试")
    return payload


# ---------------- 汇总 ----------------


def build_batch(bundles: list[dict], product: str) -> dict:
    rows = []
    for data in bundles:
        analysis = data.get("analysis") or {}
        video_id = data.get("video_id")
        for seg in analysis.get("segments") or []:
            rows.append(
                {
                    "视频": video_id,
                    "段": seg.get("label") or "",
                    "起": seg.get("start"),
                    "止": seg.get("end"),
                    "画面": seg.get("visual") or "",
                    "原文": seg.get("text_en") or "",
                    "中文": seg.get("text_zh") or "",
                    "钩子类型": seg.get("hook_type") or "",
                    "卖点": seg.get("selling_point") or "",
                    "分级": seg.get("selling_point_tier") or "",
                }
            )
    hooks = []
    sps = []
    edits = []
    for data in bundles:
        analysis = data.get("analysis") or {}
        for hook in analysis.get("hooks") or []:
            hooks.append({"视频": data.get("video_id"), **hook})
        for sp in analysis.get("selling_points") or []:
            sps.append({"视频": data.get("video_id"), **sp})
        for shot in analysis.get("edit_plan") or []:
            edits.append({"视频": data.get("video_id"), **shot})

    assets = []
    for data in bundles:
        analysis = data.get("analysis") or {}
        for seg in analysis.get("segments") or []:
            label = str(seg.get("label") or "B")
            kind = {"A": "H", "B": "S", "C": "C"}.get(label, "S")
            text = seg.get("text_zh") or ""
            if not text:
                continue
            assets.append(
                {
                    "id": f"{data.get('video_id')}-{len(assets) + 1}",
                    "kind": kind,
                    "band": label,
                    "text": text,
                    "textLocal": seg.get("text_en") or "",
                    "picture": seg.get("visual") or "",
                    "tag": seg.get("hook_type") or "",
                    "tier": seg.get("selling_point_tier") or "",
                    "sourceVideo": data.get("video_id"),
                    "sourceUrl": data.get("video_url"),
                    "sourceStart": seg.get("start"),
                    "sourceEnd": seg.get("end"),
                }
            )

    return {
        "kind": "meiying_reverse_batch",
        "schema": "three-frequency-v1",
        "product": product,
        "videos": [
            {
                "videoId": b.get("video_id"),
                "url": b.get("video_url"),
                "sourceId": b.get("sourceId"),
                "sourceRev": b.get("sourceRev"),
                "analysis": b.get("analysis"),
                "raw": (ANALYSES / f"{b.get('video_id')}.md").read_text(encoding="utf-8") if (ANALYSES / f"{b.get('video_id')}.md").exists() else "",
                "title": b.get("title") or (b.get("analysis") or {}).get("notes", "")[:40],
                "scriptType": (b.get("analysis") or {}).get("script_type") or "",
                "language": (b.get("analysis") or {}).get("language") or "",
                "dna": (b.get("analysis") or {}).get("dna") or "",
                "notes": (b.get("analysis") or {}).get("notes") or "",
            }
            for b in bundles
        ],
        "segments": rows,
        "hooks": hooks,
        "sellingPoints": sps,
        "editPlan": edits,
        "assets": assets,
        "builtAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }


def write_excel(batch: dict, path: Path) -> Path:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = "总览"
    ws.append(["视频", "链接", "脚本类型", "镜数", "钩子数", "卖点数", "备注"])
    by_id = {b["videoId"]: b for b in batch["videos"]}
    for data in batch.get("_bundles", []):
        analysis = data.get("analysis") or {}
        ws.append(
            [
                data.get("video_id"),
                data.get("video_url"),
                analysis.get("script_type") or "",
                len(analysis.get("segments") or []),
                len(analysis.get("hooks") or []),
                len(analysis.get("selling_points") or []),
                analysis.get("notes") or "",
            ]
        )

    def style(sheet, widths):
        for i, w in enumerate(widths, start=1):
            sheet.column_dimensions[get_column_letter(i)].width = w
        for cell in sheet[1]:
            cell.font = Font(bold=True)
            cell.fill = PatternFill("solid", fgColor="EAF1FF")
            cell.alignment = Alignment(vertical="center", wrap_text=True)
        sheet.freeze_panes = "A2"
        for row in sheet.iter_rows(min_row=2):
            for cell in row:
                cell.alignment = Alignment(vertical="top", wrap_text=True)

    style(ws, [20, 46, 14, 6, 8, 8, 40])

    ws2 = wb.create_sheet("逐镜拆解")
    ws2.append(["视频", "段", "起", "止", "画面", "原文", "中文", "钩子类型", "卖点", "分级"])
    for row in batch["segments"]:
        ws2.append([row["视频"], row["段"], row["起"], row["止"], row["画面"], row["原文"],
                    row["中文"], row["钩子类型"], row["卖点"], row["分级"]])
    style(ws2, [18, 6, 6, 6, 42, 38, 30, 12, 28, 8])

    ws3 = wb.create_sheet("钩子库")
    ws3.append(["视频", "类型", "原文", "中文", "为什么有效"])
    for hook in batch["hooks"]:
        ws3.append([hook.get("视频"), hook.get("type"), hook.get("text_en"), hook.get("text_zh"), hook.get("why")])
    style(ws3, [18, 12, 40, 30, 36])

    ws4 = wb.create_sheet("卖点排序")
    ws4.append(["视频", "分级", "中文", "英文", "人群", "买点"])
    for sp in batch["sellingPoints"]:
        ws4.append([sp.get("视频"), sp.get("tier"), sp.get("text_zh"), sp.get("text_en"),
                    sp.get("audience"), sp.get("buying_point")])
    style(ws4, [18, 8, 32, 38, 16, 26])

    ws5 = wb.create_sheet("剪辑清单与缺口")
    ws5.append(["视频", "镜号", "起止", "可复用镜头", "我们缺的素材"])
    for shot in batch["editPlan"]:
        ws5.append([shot.get("视频"), shot.get("shot"), f"{shot.get('start')}-{shot.get('end')}",
                    shot.get("reuse"), shot.get("gap")])
    style(ws5, [18, 6, 10, 38, 42])

    path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)
    return path


# ---------------- main ----------------


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="")
    parser.add_argument("--video-id", default="")
    parser.add_argument("--queue", default="")
    parser.add_argument("--from-recommend", default="")
    parser.add_argument("--picks", default="")
    parser.add_argument("--product", default="")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--want", type=int, default=0, help="凑够 N 条成功就停（自动跳过失效链接）")
    parser.add_argument("--reparse", action="store_true", help="只重新解析已有 .md，不再调即梦（0 积分）")
    parser.add_argument("--force", action="store_true", help="已有结果也重跑")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--out-dir", default=str(ROOT / "deliverables" / "analysis"))
    args = parser.parse_args()

    if args.reparse:
        ANALYSES.mkdir(parents=True, exist_ok=True)
        fixed = 0
        for md in sorted(ANALYSES.glob("*.md")):
            video_id = md.stem
            text = md.read_text(encoding="utf-8")
            analysis = extract_json(text)
            if not analysis:
                print(f"{video_id}: 仍无 JSON")
                continue
            target = ANALYSES / f"{video_id}.json"
            old = json.loads(target.read_text(encoding="utf-8")) if target.exists() else {}
            payload = {
                "video_id": video_id,
                "video_url": old.get("video_url", ""),
                "title": old.get("title", ""),
                "source": "jimeng.video_reverse_skill",
                "analyzed_at": old.get("analyzed_at") or time.strftime("%Y-%m-%dT%H:%M:%S"),
                "reply_chars": len(text),
                "ok": True,
                "failed_reason": "",
                "reparsed": True,
                "analysis": analysis,
            }
            target.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            fixed += 1
            print(f"{video_id}: 解析成功 segments={len(analysis.get('segments') or [])}")
        print(f"重新解析完成：{fixed} 条")
        return

    if args.url:
        queue = [{"videoId": args.video_id or extract_video_id(args.url), "url": args.url, "title": ""}]
    elif args.queue:
        raw = json.loads(Path(args.queue).read_text(encoding="utf-8"))
        items = raw.get("items") if isinstance(raw, dict) else raw
        queue = [
            {
                "videoId": str(i.get("videoId") or i.get("video_id") or extract_video_id(i.get("url", ""))),
                "sourceId": i.get("sourceId"),
                "sourceRev": i.get("sourceRev"),
                "url": i.get("url") or i.get("videoUrl") or "",
                "title": i.get("title", ""),
            }
            for i in items
        ]
    elif args.from_recommend:
        queue = queue_from_recommend(Path(args.from_recommend), args.picks)
        if args.want:
            queue = queue_from_recommend(Path(args.from_recommend), "")
    else:
        raise SystemExit("需要 --url / --queue / --from-recommend 之一")

    queue = [q for q in queue if q.get("url")]
    if args.limit:
        queue = queue[: args.limit]
    if not queue:
        raise SystemExit("队列为空")
    print(f"队列 {len(queue)} 条：{', '.join(q['videoId'] for q in queue)}")
    if args.dry_run:
        print(json.dumps(queue, ensure_ascii=False, indent=2))
        return

    ANALYSES.mkdir(parents=True, exist_ok=True)
    from playwright.sync_api import sync_playwright

    bundles = []
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(CDP)
        ctx = browser.contexts[0]
        pages = [pg for pg in ctx.pages if "jimeng" in pg.url]
        page = pages[-1] if pages else ctx.new_page()
        total = len(queue)
        for number, item in enumerate(queue, start=1):
            if args.want:
                ok_count = sum(1 for b in bundles if b.get("analysis"))
                if ok_count >= args.want:
                    print(f"已凑够 {args.want} 条成功，停止")
                    break
            print(f"[{number}/{total}] {item['videoId']}")
            try:
                data = analyze_one(page, item, force=args.force, shots_dir=ANALYSES)
            except SystemExit:
                raise
            except Exception as exc:  # 单条失败不影响整批
                print(f"  异常：{str(exc)[:160]}")
                continue
            if data.get("analysis"):
                bundles.append(data)
            else:
                failures.append(data)

    if failures:
        print(f"失败 {len(failures)} 条：" + ", ".join(f"{f['video_id']}({f.get('failed_reason') or '未拿到 JSON'})" for f in failures))
    if not bundles:
        raise SystemExit("没有成功反解的视频")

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
    existing = []
    if library_path.exists():
        existing = json.loads(library_path.read_text(encoding="utf-8")).get("assets", [])
    merged = {a["id"]: a for a in existing}
    for asset in batch["assets"]:
        merged[asset["id"]] = asset
    library_path.parent.mkdir(parents=True, exist_ok=True)
    library_path.write_text(
        json.dumps({"kind": "meiying_asset_library", "assets": list(merged.values()),
                    "builtAt": time.strftime("%Y-%m-%dT%H:%M:%S")}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # 给前端读的一份（工作台后续接「反解结果 → 素材库」时用）
    front = ROOT / "demo" / "catalog" / "reverse-batch.json"
    front.parent.mkdir(parents=True, exist_ok=True)
    public = {k: v for k, v in batch.items() if not k.startswith("_")}
    front.write_text(json.dumps(public, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n批次完成：")
    print("  json :", json_path)
    print("  excel:", xlsx_path)
    print("  素材库:", library_path, f"({len(merged)} 条素材)")
    print("  前端:", front)
    for b in bundles:
        a = b.get("analysis") or {}
        print(f"  - {b['video_id']}: {a.get('script_type') or '?'} / {len(a.get('segments') or [])} 镜")


if __name__ == "__main__":
    main()
