"""本地 MCP server：把工作台的数据与流水线脚本暴露成工具。

不依赖第三方 SDK，使用 stdio + JSON-RPC 2.0（每行一个消息），可直接挂到
Claude Desktop / DSH / 任意 MCP 客户端：

  python -m mcp_server.server

工具覆盖：选品、候选视频、反解提示词、反解解析、反解队列。
数据读取 demo/catalog/ 下的静态快照，不会联网、不会写业务数据。
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "demo" / "catalog"

SERVER_INFO = {
    "name": "meiying-workbench",
    "version": "1.0.0",
}

CATEGORY_FILES = {
    "沙发": ("recommend-gb-sofa.json", "recommend-GB-沙发.json"),
    "宠物家具": ("recommend-gb-pet.json",),
    "化妆台": ("recommend-gb-vanity.json",),
}


def _read_json(name: str) -> Any:
    path = CATALOG / name
    if not path.exists():
        raise FileNotFoundError(f"缺少数据文件 demo/catalog/{name}")
    return json.loads(path.read_text("utf-8"))


def _products() -> list[dict]:
    data = _read_json("our-products.json")
    if isinstance(data, dict) and data.get("categories"):
        rows: list[dict] = []
        for category in data["categories"]:
            for spu in category.get("spus") or []:
                item = dict(spu)
                item.setdefault("category", category.get("name"))
                rows.append(item)
        return rows
    if isinstance(data, dict):
        return data.get("products") or data.get("items") or []
    return data or []


def _versions(spu: dict) -> list[dict]:
    return spu.get("versions") or spu.get("asins") or []


def tool_list_products(args: dict) -> dict:
    category = (args.get("category") or "").strip()
    keyword = (args.get("keyword") or "").strip().lower()
    rows = []
    for spu in _products():
        if category and category not in (spu.get("category") or ""):
            continue
        title = spu.get("title") or spu.get("spu") or ""
        if keyword and keyword not in (title + spu.get("spu", "")).lower():
            continue
        rows.append({
            "spu": spu.get("spu"),
            "title": title,
            "category": spu.get("category"),
            "versionCount": len(_versions(spu)),
            "asins": [v.get("asin") for v in _versions(spu) if v.get("asin")][:10],
        })
    return {"count": len(rows), "items": rows[: args.get("limit") or 50]}


def tool_get_product(args: dict) -> dict:
    spu_code = (args.get("spu") or "").strip()
    asin = (args.get("asin") or "").strip().upper()
    for spu in _products():
        if spu.get("spu") != spu_code:
            continue
        versions = _versions(spu)
        version = None
        for item in versions:
            if not asin or (item.get("asin") or "").upper() == asin:
                version = item
                break
        if version is None:
            raise ValueError(f"{spu_code} 没有版本 {asin or '（任意）'}")
        bullets = version.get("bullets") or []
        return {
            "spu": spu_code,
            "spuTitle": spu.get("title"),
            "category": spu.get("category"),
            "asin": version.get("asin"),
            "site": version.get("site"),
            "price": version.get("price"),
            "title": version.get("title"),
            "titleOriginal": version.get("titleOriginal"),
            "specs": version.get("specs") or {},
            "facts": [
                {"id": f"P{i + 1:02d}", "text": (b.get("title") or "").strip() or (b.get("text") or "")[:60]}
                for i, b in enumerate(bullets[:5])
            ],
            "claims": [
                {"text": b.get("text"), "original": b.get("original"), "index": b.get("index")}
                for b in bullets[:5]
            ],
            "images": version.get("images") or [],
            "url": version.get("url"),
        }
    raise ValueError(f"没有找到 SPU {spu_code}")


def _candidates(category: str) -> list[dict]:
    names = CATEGORY_FILES.get(category)
    if not names:
        raise ValueError(f"未知品类 {category}，可选：{', '.join(CATEGORY_FILES)}")
    last_error = None
    for name in names:
        try:
            data = _read_json(name)
            return data.get("items") or data.get("candidates") or []
        except FileNotFoundError as exc:
            last_error = exc
    raise last_error or FileNotFoundError(category)


def tool_recommend(args: dict) -> dict:
    category = args.get("category") or "沙发"
    minimum = float(args.get("minGmv") or 0)
    limit = int(args.get("limit") or 10)
    rows = []
    for item in _candidates(category):
        gmv = float(item.get("gmv") or 0)
        if gmv < minimum:
            continue
        rows.append({
            "productId": item.get("productId"),
            "title": item.get("title"),
            "site": item.get("site"),
            "price": item.get("price"),
            "gmv": gmv,
            "sales": item.get("sales"),
            "productImage": item.get("productImage"),
            "videoCount": len(item.get("videos") or []),
        })
    rows.sort(key=lambda row: row["gmv"], reverse=True)
    return {"category": category, "count": len(rows), "items": rows[:limit]}


def _video_id(video: dict) -> str:
    direct = video.get("id") or video.get("videoId")
    if direct:
        return str(direct)
    url = video.get("url") or ""
    marker = "/video/"
    if marker in url:
        return url.split(marker, 1)[1].split(".", 1)[0].split("?", 1)[0]
    return ""


def tool_candidate_videos(args: dict) -> dict:
    category = args.get("category") or "沙发"
    limit = int(args.get("limit") or 20)
    rows = []
    for item in _candidates(category):
        gmv = float(item.get("gmv") or 0)
        for video in item.get("videos") or []:
            rows.append({
                "videoId": _video_id(video),
                "url": video.get("url"),
                "cover": video.get("cover"),
                "status": video.get("status") or "unknown",
                "productId": item.get("productId"),
                "productTitle": item.get("title"),
                "gmv": gmv,
            })
    rows.sort(key=lambda row: row["gmv"], reverse=True)
    return {"category": category, "count": len(rows), "items": rows[:limit]}


PROMPT_HEAD = (
    "你是一名 TikTok 短视频拆解专家。请把这条视频拆成三频共振结构，"
    "严格按 JSON 返回，不要输出解释性文字：\n"
    "{script_type,language,duration_seconds,dna,segments[{label,start,end,text_zh,text_en,visual,"
    "hook_type,selling_point,selling_point_tier,audience,buying_point,evidence,method,reason}],"
    "hooks[],selling_points[],cta{}}"
)


def tool_handoff(args: dict) -> dict:
    url = (args.get("url") or "").strip()
    if not url:
        raise ValueError("缺少 url")
    product = args.get("productCode") or args.get("spu") or "我方产品"
    asin = args.get("asin") or ""
    title = args.get("productTitle") or ""
    facts = args.get("facts") or []
    lines = [
        f"目标产品：{title or product}" + (f"（{asin}）" if asin else ""),
        f"参考视频：{url}",
        "",
        PROMPT_HEAD,
    ]
    if facts:
        lines.insert(3, "已知事实（不要编造规格）：" + "；".join(str(f) for f in facts[:6]))
    return {"url": url, "prompt": "\n".join(lines)}


def tool_parse_analysis(args: dict) -> dict:
    raw = args.get("json_text") or ""
    if not raw.strip():
        raise ValueError("缺少 json_text")
    text = raw.strip()
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("内容里没有 JSON 对象")
    data = json.loads(text[start:end + 1])
    segments = data.get("segments") or []
    assets = []
    for index, seg in enumerate(segments):
        label = str(seg.get("label") or seg.get("kind") or seg.get("段") or "").upper()
        kind = "H" if label.startswith("A") or label == "H" else "C" if label.startswith("C") or label == "K" else "S"
        assets.append({
            "kind": kind,
            "index": index,
            "start": seg.get("start", seg.get("起")),
            "end": seg.get("end", seg.get("止")),
            "text": seg.get("text_zh") or seg.get("中文") or "",
            "visual": seg.get("visual") or seg.get("画面") or "",
            "tag": seg.get("hook_type") or seg.get("钩子类型") or "",
        })
    return {
        "scriptType": data.get("script_type"),
        "language": data.get("language"),
        "duration": data.get("duration_seconds"),
        "segmentCount": len(segments),
        "segments": segments,
        "assets": assets,
    }


def tool_build_queue(args: dict) -> dict:
    picks = args.get("picks") or []
    if not picks:
        raise ValueError("缺少 picks（[{videoId, url}]）")
    return {
        "product": args.get("product") or "",
        "count": len(picks),
        "items": [
            {
                "productId": pick.get("productId"),
                "title": pick.get("title"),
                "site": pick.get("site"),
                "gmv": pick.get("gmv"),
                "videos": [{"videoId": pick.get("videoId") or pick.get("id"), "url": pick.get("url"), "status": "pending"}],
            }
            for pick in picks
        ],
    }


TOOLS: list[dict] = [
    {
        "name": "list_products",
        "description": "列出我方产品（可按品类 / 关键词过滤），返回 SPU 与可用 ASIN。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "category": {"type": "string", "description": "沙发 | 宠物家具 | 化妆台"},
                "keyword": {"type": "string"},
                "limit": {"type": "integer", "default": 50},
            },
        },
    },
    {
        "name": "get_product",
        "description": "取某个 SPU（可指定 ASIN）的真实资料：标题、规格、五点、图片、ASIN 链接。",
        "inputSchema": {
            "type": "object",
            "properties": {"spu": {"type": "string"}, "asin": {"type": "string"}},
            "required": ["spu"],
        },
    },
    {
        "name": "recommend_candidates",
        "description": "按品类返回按成交额排序的爆款候选商品。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "category": {"type": "string", "default": "沙发"},
                "minGmv": {"type": "number"},
                "limit": {"type": "integer", "default": 10},
            },
        },
    },
    {
        "name": "candidate_videos",
        "description": "把候选商品展开成可反解的参考视频列表（含 GMV、直链、可用状态）。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "category": {"type": "string", "default": "沙发"},
                "limit": {"type": "integer", "default": 20},
            },
        },
    },
    {
        "name": "reverse_handoff",
        "description": "为一条参考视频生成即梦「视频反解」交接单（链接 + 提示词）。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "url": {"type": "string"},
                "productCode": {"type": "string"},
                "asin": {"type": "string"},
                "productTitle": {"type": "string"},
                "facts": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["url"],
        },
    },
    {
        "name": "parse_analysis",
        "description": "把即梦返回的 JSON 解析成三频片段与 H/S/C 素材条目。",
        "inputSchema": {
            "type": "object",
            "properties": {"json_text": {"type": "string"}},
            "required": ["json_text"],
        },
    },
    {
        "name": "build_queue",
        "description": "把勾选的参考视频整理成反解队列 JSON。",
        "inputSchema": {
            "type": "object",
            "properties": {"product": {"type": "string"}, "picks": {"type": "array", "items": {"type": "object"}}},
            "required": ["picks"],
        },
    },
]

HANDLERS: dict[str, Callable[[dict], dict]] = {
    "list_products": tool_list_products,
    "get_product": tool_get_product,
    "recommend_candidates": tool_recommend,
    "candidate_videos": tool_candidate_videos,
    "reverse_handoff": tool_handoff,
    "parse_analysis": tool_parse_analysis,
    "build_queue": tool_build_queue,
}


def _result(text: str, is_error: bool = False) -> dict:
    return {"content": [{"type": "text", "text": text}], "isError": is_error}


def handle(request: dict) -> dict | None:
    method = request.get("method")
    request_id = request.get("id")
    params = request.get("params") or {}
    if method == "initialize":
        payload = {
            "protocolVersion": params.get("protocolVersion") or "2024-11-05",
            "capabilities": {"tools": {}},
            "serverInfo": SERVER_INFO,
        }
        return {"jsonrpc": "2.0", "id": request_id, "result": payload}
    if method == "notifications/initialized":
        return None
    if method == "ping":
        return {"jsonrpc": "2.0", "id": request_id, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": request_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        name = params.get("name")
        arguments = params.get("arguments") or {}
        handler = HANDLERS.get(name)
        if not handler:
            return {"jsonrpc": "2.0", "id": request_id, "error": {"code": -32601, "message": f"未知工具 {name}"}}
        try:
            payload = handler(arguments)
            return {"jsonrpc": "2.0", "id": request_id, "result": _result(json.dumps(payload, ensure_ascii=False))}
        except Exception as exc:  # noqa: BLE001 - 工具错误要回给客户端
            return {"jsonrpc": "2.0", "id": request_id, "result": _result(f"{type(exc).__name__}: {exc}", True)}
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": -32601, "message": f"未知方法 {method}"}}


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stdin, "reconfigure"):
        sys.stdin.reconfigure(encoding="utf-8")
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
        except json.JSONDecodeError:
            continue
        response = handle(request)
        if response is not None:
            sys.stdout.write(json.dumps(response, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
