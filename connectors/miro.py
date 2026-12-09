"""Miro Data MCP 通用客户端（按 Key 区分权限/数据源）。

用法：
  python -m connectors.miro tools --key-env MIRO_ASIN_KEY
  python -m connectors.miro call <tool> '<args-json>' --key <key>

Key 读取顺序：--key > 环境变量 --key-env > .runtime/<name>.key 文件。
"""
from __future__ import annotations

import argparse
import json
import os
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENDPOINT = os.environ.get("MIRO_MCP_URL", "http://192.168.0.133:6789/mcp")
SESSION: dict[str, str] = {}


def _key(args) -> str:
    if getattr(args, "key", ""):
        return args.key.strip()
    env = getattr(args, "key_env", "")
    if env and os.environ.get(env):
        return os.environ[env].strip()
    path = os.path.join(ROOT, ".runtime", f"{getattr(args, 'key_name', 'kalodata')}.key")
    if os.path.exists(path):
        return open(path, encoding="utf-8").read().strip()
    return ""


def post(payload: dict, key: str = "") -> dict:
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
    if key:
        headers["Authorization"] = f"Bearer {key}"
    if "id" in SESSION and key:
        headers["Mcp-Session-Id"] = SESSION[key]
    req = urllib.request.Request(ENDPOINT, data=json.dumps(payload).encode(), headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=60) as resp:
        sid = resp.headers.get("Mcp-Session-Id")
        if sid and key:
            SESSION[key] = sid
        body = resp.read().decode("utf-8")
        ctype = resp.headers.get("Content-Type", "")
    if "text/event-stream" in ctype:
        events = [line[5:].strip() for line in body.splitlines() if line.startswith("data:")]
        body = events[-1] if events else body
    return json.loads(body)


def client(key: str):
    post({"jsonrpc": "2.0", "id": 1, "method": "initialize",
          "params": {"protocolVersion": "2024-11-05", "capabilities": {},
                     "clientInfo": {"name": "meiying-workflow", "version": "0.1"}}}, key)

    def tools() -> list[dict]:
        out, cursor = [], None
        for _ in range(10):
            params = {"cursor": cursor} if cursor else {}
            result = post({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": params}, key).get("result", {})
            out.extend(result.get("tools", []))
            cursor = result.get("nextCursor")
            if not cursor:
                break
        return out

    def call(name: str, arguments: dict) -> dict:
        raw = post({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
                    "params": {"name": name, "arguments": arguments}}, key)
        content = raw.get("result", {}).get("content", [])
        text = content[0]["text"] if content else json.dumps(raw, ensure_ascii=False)
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            return {"raw": text}

    return tools, call


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("tools")
    t.add_argument("--key", default="")
    t.add_argument("--key-env", default="")
    t.add_argument("--key-name", default="kalodata")
    c = sub.add_parser("call")
    c.add_argument("tool")
    c.add_argument("args_json")
    c.add_argument("--key", default="")
    c.add_argument("--key-env", default="")
    c.add_argument("--key-name", default="kalodata")
    args = parser.parse_args()

    key = _key(args)
    list_tools, call = client(key)
    if args.cmd == "tools":
        found = list_tools()
        print(f"共 {len(found)} 个工具")
        for item in found:
            desc = (item.get("description") or "").replace("\n", " ")[:120]
            print(f"- {item['name']}: {desc}")
    else:
        result = call(args.tool, json.loads(args.args_json))
        print(json.dumps(result, ensure_ascii=False, indent=2)[:6000])


if __name__ == "__main__":
    main()
