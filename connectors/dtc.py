"""ASIN 知识库（DTC）连接器。

站点：http://192.168.0.97:8088/  账号与密码通过 DTC_USER / DTC_PASSWORD 环境变量提供
能力：登录拿 session → 抓类目目录 → 抓 SPU 详情 → 解析
      {SPU, 各版本 SKU 组、价格、ASIN、站点、标题、五点（中文 + 页面原文）、规格、图库}

用法：
  python -m connectors.dtc catalog --url "沙发类_产品目录.html"
  python -m connectors.dtc product --path "沙发类/SF24-0770_沙发类.html"
  python -m connectors.dtc find --path "..." --asin B0FXWHWV7D
"""

from __future__ import annotations

import argparse
import html as htmlmod
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from http.cookiejar import CookieJar

BASE = os.environ.get("DTC_BASE", "http://192.168.0.97:8088").rstrip("/")
USER = os.environ.get("DTC_USER", "dtc")
PASSWORD = os.environ.get("DTC_PASSWORD", "")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, ".runtime", "dtc")

SPU_RE = r"[A-Z]{2,4}\d{2}-\d{3,4}[A-Z0-9]*"
_TAG = re.compile(r"<[^>]+>")


# ---------------- 网络 ----------------


def _headers():
    return {
        "Origin": BASE,
        "Referer": BASE + "/",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
    }


def login():
    """登录并返回 opener。站点校验 Origin/Referer，缺了会 403『请求来源无效』。"""
    if not PASSWORD:
        raise RuntimeError("缺少 DTC_PASSWORD：请通过环境变量或 .env 配置内网 DTC 账号密码")
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
    body = json.dumps({"username": USER, "password": PASSWORD}).encode()
    req = urllib.request.Request(
        BASE + "/api/login", data=body, headers={**_headers(), "Content-Type": "application/json"}
    )
    with opener.open(req, timeout=30) as resp:
        payload = json.loads(resp.read().decode("utf-8", "ignore") or "{}")
    if not payload.get("ok"):
        raise RuntimeError(f"DTC 登录失败：{payload}")
    return opener


def fetch(path, opener=None):
    opener = opener or login()
    url = path if path.startswith("http") else BASE + "/" + urllib.parse.quote(path)
    with opener.open(urllib.request.Request(url, headers=_headers()), timeout=60) as resp:
        return resp.read().decode("utf-8", "ignore")


# ---------------- 解析工具 ----------------


def _text(fragment: str) -> str:
    return htmlmod.unescape(_TAG.sub("", fragment or "")).strip()


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", htmlmod.unescape(text or "")).strip()


def parse_catalog(page: str):
    """类目目录页 → [{spu, href, title, summary, versions}]（通用，不限定品类名）"""
    items = []
    for href, label in re.findall(r'<a[^>]+href="([^"]+\.html)"[^>]*>(.*?)</a>', page, re.S):
        text = _text(label)
        m = re.match(rf"({SPU_RE})", text)
        if not m or "/" not in href:
            continue
        spu = m.group(1)
        rest = text[len(spu):]
        vm = re.search(r"(\d+)\s*个产品版本", rest)
        items.append(
            {
                "spu": spu,
                "href": href,
                "title": _clean(rest.split("AI 提炼")[0]),
                "summary": _clean(rest.split("AI 提炼")[-1])[:300],
                "versions": int(vm.group(1)) if vm else None,
            }
        )
    return items


def _parse_intro(section: str):
    """section#intro-N → 五条：序号 / 中文标题 / 中文描述 / 页面原文"""
    items = []
    for art in re.findall(r'<article class="feature">(.*?)</article>', section, re.S):
        num = re.search(r"<span>(\d+)</span>", art)
        h3 = re.search(r"<h3>(.*?)</h3>", art, re.S)
        p = re.search(r"<p>(.*?)</p>", art, re.S)
        orig_block = re.search(r"<details[^>]*>(.*?)</details>", art, re.S)
        orig_p = re.search(r"<p[^>]*>(.*?)</p>", orig_block.group(1), re.S) if orig_block else None
        items.append(
            {
                "index": int(num.group(1)) if num else len(items) + 1,
                "title": _clean(h3.group(1)) if h3 else "",
                "text": _clean(p.group(1)) if p else "",
                "original": _clean(orig_p.group(1)) if orig_p else "",
            }
        )
    return items


def _parse_specs(section: str):
    specs = {}
    for dt, dd in re.findall(r"<dt>(.*?)</dt><dd[^>]*>(.*?)</dd>", section, re.S):
        key = _clean(dt)
        if key:
            specs.setdefault(key, _clean(dd))
    return specs


def _parse_images(block: str):
    urls = []
    for raw in re.findall(r'(?:src|data-src)="([^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"', block, re.I):
        url = htmlmod.unescape(raw)
        if url.startswith("//"):
            url = "https:" + url
        elif url.startswith("../"):
            url = BASE + "/" + url[3:]
        elif url.startswith("/"):
            url = BASE + url
        if url not in urls:
            urls.append(url)
    return urls


def parse_product(page: str):
    """SPU 详情页 → 版本列表。

    每个版本是 <main class="product-card" data-erp-sku="..." id="sku-...">，块内包含
    <p class="title"> 中文标题、<strong>价格</strong>、<dl class="id"> 里的 ASIN/站点、
    <section id="intro-N"> 五点、<section id="specs-N"> 规格参数。
    """
    starts = [m.start() for m in re.finditer(r'<main class="product-card"', page)]
    versions = []
    for i, start in enumerate(starts):
        end = starts[i + 1] if i + 1 < len(starts) else len(page)
        block = page[start:end]

        open_tag = re.search(r'<main class="product-card"[^>]*>', block)
        skus_raw = ""
        if open_tag:
            m = re.search(r'data-erp-sku="([^"]*)"', open_tag.group(0))
            skus_raw = htmlmod.unescape(m.group(1)) if m else ""
        skus = [s.strip() for part in skus_raw.split(" / ") for s in part.split(",") if s.strip()]

        title = re.search(r'<p class="title">(.*?)</p>', block, re.S)
        title_orig = re.search(r"<summary>查看原标题</summary><p[^>]*>(.*?)</p>", block, re.S)
        price = re.search(r"<strong>(.*?)</strong>", block, re.S)
        asin = re.search(r"<dt>ASIN</dt><dd>([A-Z0-9]{10})</dd>", block)
        site = re.search(r"<dt>站点</dt><dd>([A-Z]{2,3})</dd>", block)
        url = re.search(r'href="(https://www\.amazon\.[^"]+/dp/[A-Z0-9]{10}[^"]*)"', block)
        intro = re.search(r'<section id="intro-\d+">(.*?)</section>', block, re.S)
        specs = re.search(r'<section id="specs-\d+">(.*?)</section>', block, re.S)

        versions.append(
            {
                "skus": skus,
                "title": _clean(title.group(1)) if title else "",
                "title_original": _clean(title_orig.group(1)) if title_orig else "",
                "price": _clean(price.group(1)) if price else "",
                "asin": asin.group(1) if asin else "",
                "site": site.group(1) if site else "",
                "url": url.group(1) if url else "",
                "bullets": _parse_intro(intro.group(1)) if intro else [],
                "specs": _parse_specs(specs.group(1)) if specs else {},
                "images": _parse_images(block)[:10],
            }
        )

    head = page[: starts[0]] if starts else page
    spu_m = re.search(r"<h1>([^<]*)</h1>", head) or re.search(rf"({SPU_RE})\s*系列", head)
    summary_m = re.search(r"AI 产品速览.*?<p[^>]*>(.*?)</p>", head, re.S)
    title_m = re.search(r"<title>(.*?)</title>", page, re.S)

    return {
        "spu": _clean(spu_m.group(1)) if spu_m else "",
        "page_title": _clean(title_m.group(1)) if title_m else "",
        "summary": _clean(summary_m.group(1)) if summary_m else "",
        "versions": versions,
    }


# ---------------- CLI ----------------


def _save(name: str, payload):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, name)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
    return path


def main(argv=None):
    parser = argparse.ArgumentParser(description="ASIN 知识库连接器")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_cat = sub.add_parser("catalog", help="抓类目目录")
    p_cat.add_argument("--url", required=True)

    p_prod = sub.add_parser("product", help="抓单个 SPU 详情")
    p_prod.add_argument("--path", required=True)

    p_find = sub.add_parser("find", help="按 ASIN 或 SKU 定位版本")
    p_find.add_argument("--path", required=True)
    p_find.add_argument("--asin", default="")
    p_find.add_argument("--sku", default="")

    args = parser.parse_args(argv)
    opener = login()

    if args.cmd == "catalog":
        items = parse_catalog(fetch(args.url, opener))
        path = _save("catalog.json", {"url": args.url, "items": items})
        print(json.dumps({"saved": path, "spu_count": len(items), "sample": items[:3]}, ensure_ascii=False, indent=2))
        return 0

    data = parse_product(fetch(args.path, opener))

    if args.cmd == "product":
        path = _save(f"{data.get('spu') or 'product'}.json", data)
        print(
            json.dumps(
                {
                    "saved": path,
                    "spu": data["spu"],
                    "versions": len(data["versions"]),
                    "versions_with_bullets": sum(1 for v in data["versions"] if v["bullets"]),
                    "asin_sample": [v["asin"] for v in data["versions"][:5]],
                    "bullet_sample": data["versions"][0]["bullets"][:1] if data["versions"] else [],
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return 0

    for v in data["versions"]:
        if (args.asin and v["asin"] == args.asin) or (args.sku and args.sku in v["skus"]):
            print(json.dumps({"spu": data["spu"], "version": v}, ensure_ascii=False, indent=2))
            return 0
    print(json.dumps({"error": "not_found", "spu": data["spu"], "versions": len(data["versions"])}, ensure_ascii=False))
    return 1


if __name__ == "__main__":
    sys.exit(main())
