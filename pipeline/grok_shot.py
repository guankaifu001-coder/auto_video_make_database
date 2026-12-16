"""Build the exact xAI request from an immutable, reviewed shot, never a browser prompt."""
import base64
import hashlib
import io
import math
import re
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageOps

from pipeline.grok_provider import CATALOG, RATIOS, GrokError
from pipeline.segment_store import digest

MODES = {"text": (0, 0), "first": (1, 1), "frames": (2, 2), "references": (1, 14)}


def image_data(store, media_id):
    record = store.media(media_id)
    file = Path(record["path"])
    if (not record["mime"].startswith("image/") or file.resolve() != (store.root / "media" / media_id).resolve()
            or file.is_symlink() or record["size"] > 20 * 1024 * 1024):
        raise GrokError("只支持本机素材库中 20 MB 以内的商品图")
    raw = file.read_bytes()
    if hashlib.sha256(raw).hexdigest() != media_id:
        raise GrokError("商品图文件发生变化，请重新导入")
    try:
        with Image.open(io.BytesIO(raw), formats=("PNG", "JPEG", "WEBP")) as original:
            if original.width * original.height > 32_000_000 or getattr(original, "is_animated", False):
                raise GrokError("请使用 3200 万像素以内的静态商品图")
            image = ImageOps.exif_transpose(original)
            image.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
            rgba = image.convert("RGBA")
            rgb = Image.new("RGB", image.size, "white")
            rgb.paste(rgba, mask=rgba.getchannel("A"))
            output = io.BytesIO()
            rgb.save(output, "JPEG", quality=93, optimize=True)
    except GrokError:
        raise
    except Exception:
        raise GrokError("无法解码商品图，请使用 PNG、JPG 或 WebP") from None
    return {"url": "data:image/jpeg;base64," + base64.b64encode(output.getvalue()).decode()}


def allowed_images(ctx, shot):
    part = next(r for r in ctx["parts"] if r["assetId"] == shot["assetId"])
    ids = part.get("imageIds") or (part.get("ownDraft") or {}).get("imageIds")
    selected = ctx.get("referenceImages") or (ctx.get("canvasDraft") or {}).get("images")
    if not selected or not ids:
        selected = [{"id": f"IMG{i+1:02}", "url": url} for i, url in enumerate(ctx["product"].get("images") or [])]
    return {row["id"]: row["url"] for row in selected if not ids or row["id"] in ids}


def shot_prompt(plan, shot, mode, voice, image_count):
    ctx = plan["context"]
    product = ctx["product"]
    facts = [f["text"] for f in product.get("verifiedFacts", []) if f["id"] in (shot["factIds"] or [])]
    lang = re.search(r"语言：([a-zA-Z-]{2,12})", shot["prompt"])
    language = lang[1] if lang else "原文语言"
    lines = ["只拍这一个电商镜头，保持产品结构、颜色、部件数量、场景与光线连续。不加字幕、水印、额外品牌或未经证实的效果。",
             "商品：" + str(product.get("name") or shot["title"]), "风格与场景：" + plan["style"],
             "画面与运镜：" + shot["visual"]]
    if facts:
        lines.append("仅使用本镜头已核实的卖点：" + "；".join(facts))
    if product.get("operations"):
        lines.append("真实操作依据：" + "；".join(product["operations"]))
    if mode == "references":
        lines.append("同一商品的外观参照：" + " ".join(f"<IMAGE_{i}>" for i in range(image_count)))
    elif mode in ("first", "frames"):
        lines.append("从指定首帧自然展开动作。" if mode == "first" else "从首帧平滑过渡到指定尾帧，保持同款、同色。")
    if voice and shot["text"]:
        actor = "<AUDIO_0>" if voice != "auto" else "一位自然的旁白"
        lines.append(f"{actor} 按 {language} 口播以下原文，不改写，不说其他台词：{shot['text']}")
    else:
        lines.append("只保留自然环境声与操作声，无人声，无音乐。")
    # Local paths, private links and material-download credentials are never video inputs.
    prompt = "\n".join(lines)
    if re.search(r"(?:https?://|file:/{2}|[A-Za-z]:\\|\\\\|data:image/|xai-[\w.-]{10,}|sk-[\w.-]{12,})", prompt, re.I):
        raise GrokError("脚本中包含链接、文件路径或密钥，请移除后重审")
    return prompt


def preview(segments, settings, status):
    plan = segments.plan(settings["planId"])
    shot = next((s for s in plan["segments"] if s["id"] == settings["segmentId"]), None)
    if shot is None:
        raise GrokError("镜头不属于当前审核稿")
    model = next((m for m in CATALOG if m["id"] == settings.get("model")), None)
    mode, ratio, resolution = (settings.get(k) for k in ("mode", "ratio", "resolution"))
    if not model or mode not in MODES or ratio not in RATIOS:
        raise GrokError("请选择有效的 Grok 模型、模式和画幅")
    voice = settings.get("voice") or ""
    if voice not in ["", "auto", *model["voices"]] or (voice and not shot["text"]):
        raise GrokError("当前镜头或模型不支持所选口播")
    refs = mode == "references"
    if (mode == "frames" and not model["frames"]) or (refs and not model["maxRefs"]):
        raise GrokError("当前模型不支持所选参考方式")
    duration = math.ceil(shot["duration"])
    if not 1 <= duration <= (model["refSeconds"] if refs else 15):
        raise GrokError("时长超过当前模式上限，请换模型或重新编排镜头")
    hd = model["fullHD"] and not refs and mode != "frames" and voice in ("", "auto")
    if resolution not in (["480p", "720p", "1080p"] if hd else ["480p", "720p"]):
        raise GrokError("所选模式不支持这个清晰度")
    ids, mids = settings.get("imageIds", []), settings.get("mediaIds", [])
    low, high = MODES[mode]
    if refs:
        high = model["maxRefs"]
    if (not isinstance(ids, list) or not isinstance(mids, list) or not low <= len(ids) <= high
            or len(mids) != len(ids) or len(set(ids)) != len(ids) or len(set(mids)) != len(mids)):
        raise GrokError("勾选的配图数量或顺序无效，请检查是否有重复图片")
    images = allowed_images(plan["context"], shot)
    for iid, mid in zip(ids, mids):
        if iid not in images or not re.fullmatch(r"[a-f0-9]{64}", mid):
            raise GrokError("配图不属于此镜头")
        url = images[iid]
        match = re.fullmatch(r"/api/media/([a-f0-9]{64})", urlsplit(url).path)
        if match and match[1] != mid:
            raise GrokError("配图与审核稿不符")
        if url.startswith("data:") and hashlib.sha256(base64.b64decode(url.split(",", 1)[1])).hexdigest() != mid:
            raise GrokError("内嵌配图与审核稿不符")
        record = segments.store.media(mid)
        if not record["mime"].startswith("image/"):
            raise GrokError("配图必须是图片")
    prompt = shot_prompt(plan, shot, mode, voice, len(ids))
    normalized = dict(planId=plan["id"], segmentId=shot["id"], code=shot["code"], model=model["id"],
                      mode=mode, ratio=ratio, resolution=resolution, duration=duration, voice=voice,
                      imageIds=ids, mediaIds=mids, prompt=prompt)
    result = dict(settings=normalized, providerFingerprint=status["fingerprint"], estimateCents=duration * model["cents"])
    return {**result, "signature": digest(result)}


def video_body(store, settings):
    payload = {k: settings[k] for k in ("model", "prompt", "resolution", "duration")}
    payload["aspect_ratio"] = settings["ratio"]
    inputs = [image_data(store, mid) for mid in settings["mediaIds"]]
    if settings["mode"] == "references":
        payload["reference_images"] = inputs
    elif inputs:
        payload["image"] = inputs[0]
        if len(inputs) == 2:
            payload["last_frame"] = inputs[1]
    if settings["voice"] not in ("", "auto"):
        payload["reference_audios"] = [{"voice_id": settings["voice"]}]
    return payload
