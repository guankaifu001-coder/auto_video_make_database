"""Split voiceover into readable cues without repeating, losing or changing words."""
import math
import re


def cues_for_shot(shot):
    text = shot.get("text", "").strip()
    if not text:
        return []
    start, end = shot["start"], shot["end"]
    tokens = re.findall(r"[\u3400-\u9fff][，。！？、：；]?\s*|[^\u3400-\u9fff\s]+\s*|\s+", text)
    cjk = bool(re.search(r"[\u3400-\u9fff]", text))
    limit = 16 if cjk else 43
    groups, current = [], ""
    for token in tokens:
        if current and len((current + token).strip()) > limit:
            groups.append(current.strip())
            current = ""
        current += token
        if len(current.strip()) >= limit * .38 and re.search(r'[.!?。！？;；]["”’]?\s*$', current):
            groups.append(current.strip())
            current = ""
    if current.strip():
        groups.append(current.strip())
    weights = [max(1, len(re.findall(r"[\u3400-\u9fff]|[^\s\u3400-\u9fff]+", s))) for s in groups]
    if not weights or len(weights) > 60 or len(weights) > math.ceil((end - start) / .6) + 1:
        raise ValueError("当前片段字幕过密，请缩短文案或延长片段")
    pos, cues, total = start, [], sum(weights)
    count = 0
    for i, (words, weight) in enumerate(zip(groups, weights)):
        count += weight
        # Blend speaking time with a minimum share so short final phrases are legible.
        boundary = end if i == len(groups) - 1 else round(
            start + (end - start) * (.7 * count / total + .3 * (i + 1) / len(groups)), 3)
        cues.append(dict(start=pos, end=boundary, text=words))
        pos = boundary
    return cues


def burn_cues(args, cues, start, output, index, keep_audio, has_audio):
    from pathlib import Path
    from PIL import Image, ImageDraw, ImageFont
    path = next((Path(p) for p in ("C:/Windows/Fonts/msyh.ttc", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
                 if Path(p).is_file()), None)
    font = ImageFont.truetype(str(path), 25) if path else ImageFont.load_default(size=25)
    insert_at = args.index("-t")
    first_input = 2 if keep_audio and not has_audio else 1
    filter_index = args.index("-vf")
    filters = ["[0:v]" + args[filter_index + 1] + ",setpts=PTS-STARTPTS[base0]"]
    inputs = []
    for i, cue in enumerate(cues):
        overlay = Image.new("RGBA", (576, 1024))
        draw = ImageDraw.Draw(overlay)
        lines, line = [], ""
        for char in cue["text"]:
            if char == "\n" or draw.textlength(line + char, font=font) > 480:
                cut = line.rfind(" ") if char != "\n" and " " in line else len(line)
                if cut < len(line) // 2:
                    cut = len(line)
                lines.append(line[:cut].strip())
                line = line[cut:].strip() + ("" if char == "\n" else char)
            else:
                line += char
        if line.strip():
            lines.append(line.strip())
        if len(lines) > 4:
            raise ValueError(f"第{index+1}段有超长字幕，请分句")
        height = len(lines) * 36 + 20
        draw.rounded_rectangle((30, 863 - height, 546, 863), radius=10, fill=(0, 0, 0, 165))
        for n, value in enumerate(lines):
            draw.text((288, 876 - height + n * 36), value, font=font, anchor="mt", fill="white")
        caption = output / f"caption-{index}-{i}.png"
        overlay.save(caption)
        inputs += ["-i", str(caption)]
        a, b = cue["start"] - start, cue["end"] - start
        filters.append(f"[base{i}][{first_input+i}:v]overlay=0:0:enable='gte(t,{a:.3f})*lt(t,{b:.3f})'[base{i+1}]")
    label = f"[base{len(cues)}]"
    args[filter_index:filter_index + 2] = ["-filter_complex", ";".join(filters)]
    args[insert_at:insert_at] = inputs
    if keep_audio:
        args[args.index("0:v")] = label
    else:
        args[-1:-1] = ["-map", label]
    return args
