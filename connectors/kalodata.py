"""Kalodata MCP 只读连接器（Miro Data MCP 1.28.1，streamable HTTP）。

用法：
  python connectors/kalodata.py tools
  python connectors/kalodata.py query --tool <tool> --args-json '{"exact_filters":{"国家站点":["GB"]},"limit":3}'
"""
from __future__ import annotations

import argparse
import json
import os
import urllib.request

ENDPOINT = os.environ.get("KALODATA_MCP_URL", "http://192.168.0.133:6789/mcp")
_KEY_FILE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".runtime", "kalodata.key")
API_KEY = os.environ.get("KALODATA_API_KEY", "")
if not API_KEY and os.path.exists(_KEY_FILE):
    API_KEY = open(_KEY_FILE, encoding="utf-8").read().strip()
SESSION = {"id": None}


def _post(payload: dict) -> dict:
    data = json.dumps(payload).encode("utf-8")
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if API_KEY:
        headers["X-API-Key"] = API_KEY
        headers["Authorization"] = f"Bearer {API_KEY}"
    if SESSION["id"]:
        headers["Mcp-Session-Id"] = SESSION["id"]
    req = urllib.request.Request(ENDPOINT, data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=30) as resp:
        sid = resp.headers.get("Mcp-Session-Id")
        if sid:
            SESSION["id"] = sid
        body = resp.read().decode("utf-8")
        ctype = resp.headers.get("Content-Type", "")
    if "text/event-stream" in ctype:
        events = [line[5:].strip() for line in body.splitlines() if line.startswith("data:")]
        body = events[-1] if events else body
    return json.loads(body)


def initialize() -> dict:
    return _post({
        "jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": {"protocolVersion": "2024-11-05", "capabilities": {},
                   "clientInfo": {"name": "meiying-workbench", "version": "0.1"}},
    })


def list_tools() -> list[dict]:
    initialize()
    out = []
    cursor = None
    for _ in range(5):
        params = {"cursor": cursor} if cursor else {}
        result = _post({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": params}).get("result", {})
        out.extend(result.get("tools", []))
        cursor = result.get("nextCursor")
        if not cursor:
            break
    return out


def call_tool(name: str, arguments: dict) -> dict:
    initialize()
    return _post({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
                  "params": {"name": name, "arguments": arguments}})


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("tools")
    q = sub.add_parser("query")
    q.add_argument("--tool", required=True)
    q.add_argument("--args-json", default="{}")
    args = parser.parse_args()
    if args.cmd == "tools":
        tools = list_tools()
        print(f"共 {len(tools)} 个工具")
        for t in tools:
            print(f"- {t['name']}: {(t.get('description') or '')[:110]}")
        return
    result = call_tool(args.tool, json.loads(args.args_json))
    text = json.dumps(result, ensure_ascii=False, indent=2)
    print(text[:8000])


if __name__ == "__main__":
    main()
