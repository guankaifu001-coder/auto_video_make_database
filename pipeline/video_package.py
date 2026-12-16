"""Publish ordinary files in named video project directories without replacing user edits."""
import hashlib
import json
import os
import re
import tempfile
import threading
from pathlib import Path

from pipeline.clip_library import archive_root

_PUBLISH_LOCK = threading.Lock()


def _label(value, limit):
    text = re.sub(r'[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]+', ' ', str(value or ''))
    text = re.sub(r'\s+', ' ', text).strip(' ._')[:limit].strip(' ._')
    if re.match(r'^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)', text, re.I):
        text = '_' + text
    return text


def package_name(data):
    board = data.get('board') or {}
    title = data.get('planName') or board.get('title') or data.get('title')
    title = re.sub(r'(?:_?视频方案|方案)?(?:\.zip)?$', '', str(title or '').strip(), flags=re.I)
    sku = _label(board.get('sku') or data.get('sku'), 36)
    site = _label(data.get('site'), 12)
    duration = sum(float(shot['duration']) for shot in board.get('shots', []))
    if not duration and re.fullmatch(r'\d{1,2}(?:\.\d{1,3})?', str(data.get('seconds'))):
        seconds = float(data['seconds'])
        if 0 < seconds <= 60:
            duration = seconds
    parts = [_label(title, 40) or '商品', sku, site, f'{round(duration, 3):g}秒' if duration else '', '视频方案']
    return '_'.join(filter(None, parts))


def _base(store):
    return archive_root(store).resolve() / "视频方案"


def _normal_directory(path):
    return path.is_dir() and not path.is_symlink() and path.resolve() == path


def _inventory(path):
    """Do not follow links or index partially published folders."""
    entries = {}
    for entry in path.iterdir():
        if entry.is_symlink() or entry.resolve() != entry:
            raise OSError("linked file")
        if entry.is_dir():
            entries.update({entry.name + "/" + k: v for k, v in _inventory(entry).items()})
        elif entry.is_file():
            entries[entry.name] = entry
    return entries


def _same_folder(dest, files):
    try:
        if not _normal_directory(dest):
            return False
        entries = _inventory(dest)
        return entries.keys() == files.keys() and all(
            entries[name].stat().st_size == len(raw) and entries[name].read_bytes() == raw
            for name, raw in files.items())
    except (OSError, RuntimeError):
        return False


def _is_imagine(files):
    root = {name for name in files if "/" not in name}
    if any("/" in name and not name.startswith(("商品图/", "脚本/")) for name in files):
        return False
    count = len(root) // 2
    return 0 < count <= 40 and root == {
        f"G{i:02d}.{ext}" for i in range(1, count+1) for ext in ("jpg", "txt")}


def save_package(store, files, data):
    stem = package_name(data)
    folder = _base(store)
    imagine = _is_imagine(files)
    if imagine:
        stem = stem.removesuffix("_视频方案") + "_GrokImagine"
    # Files originate in the exporter, never accept absolute paths or aliases.
    if (not imagine and "storyboard.txt" not in files) or len({k.casefold() for k in files}) != len(files):
        raise ValueError("缺少脚本或文件名重复。")
    for name in files:
        if any(not part or _label(part, 160) != part for part in name.split("/")):
            raise ValueError("方案文件名无效。")
    try:
        folder.mkdir(parents=True, exist_ok=True)
        if not _normal_directory(folder):
            raise OSError("unexpected archive directory")
        with tempfile.TemporaryDirectory(dir=folder, prefix=".saving-") as tmp:
            staged = Path(tmp) / "files"
            for name, raw in files.items():
                dest = staged / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(raw)
            with _PUBLISH_LOCK:
                for version in range(1, 10000):
                    suffix = "" if version == 1 else f"_v{version:02d}"
                    dest = folder / (stem + suffix)
                    reused = dest.exists() or dest.is_symlink()
                    if reused:
                        if not _same_folder(dest, files):
                            continue
                    else:
                        try:
                            staged.rename(dest)
                        except FileExistsError:
                            continue
                    return dict(fileName=dest.name, folder=str(folder), savedPath=str(dest),
                                reused=reused, fileCount=len(files), format="folder")
    except OSError:
        pass
    return dict(fileName=stem, warning="未能保存方案文件夹。请检查磁盘空间和写入权限，仍可单独下载文件。")


def _refill_path(store, name):
    # Keep operator metadata outside the ordinary JPG/TXT handoff.
    key = hashlib.sha256(name.encode("utf8")).hexdigest()
    return store.root / "grok-web" / "refill" / (key + ".json")


def index_refill(store, saved, data, rows):
    board = data["board"]
    sku = board.get("sku") or data.get("sku")
    site = data.get("site")
    if not sku or not site or not saved.get("savedPath"):
        return
    name = saved["fileName"]
    record = dict(name=name, sku=sku, site=site, language=board.get("language", ""),
                  takes=rows)
    dest = _refill_path(store, name)
    try:
        dest.parent.mkdir(parents=True, exist_ok=True)
        with _PUBLISH_LOCK:
            temp = dest.with_suffix(".tmp")
            temp.write_text(json.dumps(record, ensure_ascii=False), encoding="utf8")
            temp.replace(dest)
    except OSError:
        saved["refillWarning"] = "方案已保存，回填时请手动选择商品和分类。"


def refill_info(store, name):
    if not isinstance(name, str) or not name:
        return None
    try:
        info = json.loads(_refill_path(store, name).read_text(encoding="utf8"))
        if isinstance(info, dict) and info.get("name") == name and isinstance(info.get("takes"), list):
            return info
    except (OSError, ValueError):
        pass
    return None


def list_packages(store):
    folder = _base(store)
    results = []
    if not _normal_directory(folder):
        return results
    for path in folder.iterdir():
        try:
            if path.name.startswith(".") or not _normal_directory(path):
                continue
            entries = _inventory(path)
            imagine = _is_imagine(entries)
            if not imagine and "storyboard.txt" not in entries:
                continue
            results.append(dict(fileName=path.name, savedPath=str(path), format="folder",
                                refill=refill_info(store, path.name) if imagine else None,
                                takeCount=sum(1 for name in entries if re.fullmatch(r"G\d\d\.jpg",name)) if imagine else 0,
                                created=path.stat().st_mtime, fileCount=len(entries),
                                size=sum(f.stat().st_size for f in entries.values())))
        except (OSError, RuntimeError):
            continue
    return sorted(results, key=lambda item: item["created"], reverse=True)


def open_package(store, name):
    # Only allow a known direct child of the local library, never client paths.
    item = next((p for p in list_packages(store) if p["fileName"] == name), None)
    if not item:
        raise ValueError("方案目录不存在，请刷新视频库。")
    try:
        os.startfile(item["savedPath"], "open")
    except (OSError, AttributeError):
        raise ValueError("无法打开文件夹，请复制路径到文件资源管理器。") from None
