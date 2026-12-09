"""启动独立 Edge 调试实例（用户登录态持久化在 .runtime/edge-profile）。

用法：
  python browser/edge_launch.py [url]
后续脚本用 browser/cdp.py 连接 http://127.0.0.1:9233。
"""
from __future__ import annotations

import subprocess
import sys
import time
import urllib.request
import urllib.parse
from pathlib import Path

PROFILE = Path(__file__).resolve().parent.parent / ".runtime" / "workflow-edge-profile"
EDGE = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
PORT = 9233
URL = sys.argv[1] if len(sys.argv) > 1 else "https://jimeng.jianying.com/ai-tool/home"


def cdp_alive() -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/version", timeout=3) as resp:
            return resp.status == 200
    except Exception:
        return False


def main() -> None:
    PROFILE.mkdir(parents=True, exist_ok=True)
    if not cdp_alive():
        subprocess.Popen([
            str(EDGE),
            f"--remote-debugging-port={PORT}",
            f"--user-data-dir={PROFILE}",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-blink-features=AutomationControlled",
            URL,
        ], close_fds=True)
        for _ in range(40):
            time.sleep(0.5)
            if cdp_alive():
                break
    else:
        request = urllib.request.Request(f"http://127.0.0.1:{PORT}/json/new?" + urllib.parse.quote(URL, safe=""), method="PUT")
        with urllib.request.urlopen(request, timeout=5) as response:
            response.read()
    print("CDP ready:", cdp_alive())
    print("profile:", PROFILE)


if __name__ == "__main__":
    main()
