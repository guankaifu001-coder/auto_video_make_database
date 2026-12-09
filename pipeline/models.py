"""内容工作流的数据契约（唯一真相的字段定义）。

四层：
  ProductContext  产品事实层（知识库）+ 表达层（ASIN 五点）+ 图片角色
  Candidate       Kalodata 候选（商品 + 3 条关联视频）
  Analysis        即梦反解结果（A/B/C 三段）
  Asset/Recipe/Shot/ScriptPackage  素材库、配方、脚本与制作包
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@dataclass
class Fact:
    field: str
    value: str
    unit: str = ""
    source: str = ""
    version: str = ""
    basis: str = ""


@dataclass
class Claim:
    text: str
    zh: str = ""
    audience: str = ""
    buying_point: str = ""
    facts: list[str] = field(default_factory=list)
    asin: str = ""
    market: str = ""


@dataclass
class ImageRef:
    role: str = "exterior"  # exterior | mechanism | scene
    url: str = ""
    variant: str = ""
    updated_at: str = ""
    note: str = ""


@dataclass
class ProductContext:
    spu: str = ""
    sku: str = ""
    name: str = ""
    market: str = ""
    category: str = ""
    facts: list[Fact] = field(default_factory=list)
    claims: list[Claim] = field(default_factory=list)
    images: list[ImageRef] = field(default_factory=list)
    documents: list[dict[str, Any]] = field(default_factory=list)
    conflicts: list[dict[str, Any]] = field(default_factory=list)
    sources: dict[str, Any] = field(default_factory=dict)
    built_at: str = field(default_factory=now)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class VideoRef:
    index: int
    url: str
    cover: str = ""
    status: str = "listed"  # listed | downloaded | denied


@dataclass
class Candidate:
    product_id: str
    title: str
    site: str
    category1: str = ""
    category2: str = ""
    category3: str = ""
    price: str = ""
    gmv: str = ""
    sales: str = ""
    stat_date: str = ""
    listed_at: str = ""
    brand: str = ""
    product_image: str = ""
    videos: list[VideoRef] = field(default_factory=list)


@dataclass
class Segment:
    index: int
    kind: str  # A | B | C
    sub_type: str = ""
    start: float = 0.0
    end: float = 0.0
    text_zh: str = ""
    text_local: str = ""
    visual: str = ""
    source_video: str = ""
    source_start: float = 0.0
    source_end: float = 0.0


@dataclass
class Analysis:
    video_id: str = ""
    url: str = ""
    script_type: str = ""
    language: str = ""
    dna: str = ""
    segments: list[Segment] = field(default_factory=list)
    hooks: list[str] = field(default_factory=list)
    selling_points: list[str] = field(default_factory=list)
    cta: list[str] = field(default_factory=list)
    raw: str = ""
    notes: str = ""
    analyzed_at: str = field(default_factory=now)


@dataclass
class Asset:
    id: str
    kind: str  # H | S | C
    text: str = ""
    tag: str = ""
    audience: str = ""
    buying_point: str = ""
    reason: str = ""
    source_video: str = ""
    source_start: float = 0.0
    source_end: float = 0.0


@dataclass
class Shot:
    index: int
    asset_id: str
    kind: str
    start: float
    end: float
    text: str = ""
    visual: str = ""
    tag: str = ""
    source_video: str = ""
    source_start: float = 0.0
    source_end: float = 0.0


@dataclass
class ScriptPackage:
    recipe_id: str = ""
    product: dict[str, Any] = field(default_factory=dict)
    shots: list[Shot] = field(default_factory=list)
    prompt: str = ""
    voiceover: str = ""
    srt: str = ""
    csv: str = ""
    languages: dict[str, Any] = field(default_factory=dict)
    built_at: str = field(default_factory=now)


def write_json(path: str | Path, payload: Any) -> Path:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return target


def read_json(path: str | Path) -> Any:
    return json.loads(Path(path).read_text(encoding="utf-8"))
