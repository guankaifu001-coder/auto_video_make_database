# 美鹰内容工作台（auto_video_database）

面向跨境家居/宠物类目短视频的**选品 → 爆款参考 → 反解 → 素材库 → 组合 → 制作包**内部工作台。前端是纯静态页面（无框架、无构建），后端是 Python 的本地桥与数据流水线；AI 环节采用「人工免费交接即梦」的方式，不依赖付费 API。

> 内部工具仓库，默认私有。数据快照、密钥、浏览器登录态均不入库（见 `.gitignore`）。

## 主流程（页面六步）

| 步骤 | 做什么 | 数据来源 |
| --- | --- | --- |
| 01 参考视频 | 选我方产品（SPU/ASIN），看同类目爆款候选与 3 段视频 | `demo/catalog/our-products.json`、`recommend-*.json` |
| 02 分别反解 | 复制链接与拆解提示词到即梦「视频反解」，粘回 JSON 自动回填 | 人工 + 即梦免费模型 |
| 03 文字素材库 | 钩子 H / 卖点 S / 收尾 C 入库、校对、按产品品类隔离 | 反解结果 + 产品五点 |
| 04 参考组合 | 画布式挑选：A 钩子、B 卖点、C 收尾拖拽排列，存 15 秒配方 | 素材库 |
| 05 适配与审阅 | 事实核对、卖点匹配、冲突检查、人工审阅 | 产品资料 + ASIN |
| 06 片段与成片 | 分段生成/回传、片段库、真实混剪导出 | 本地 FFmpeg / 即梦回传 |

## 快速开始

```powershell
# 依赖（Python 3.10+）
python -m pip install -r requirements-workflow.txt

# 启动：3014 静态页面 + 3015 本地桥（需要即梦自动反解时）
.\启动工作台.ps1
```

- 本机入口：<http://127.0.0.1:3014/>
- 局域网入口：`http://<本机IP>:3014/`（`serve_preview.py` 绑定 `0.0.0.0`）
- 网页教程：<http://127.0.0.1:3014/tutorial.html>
- 打开即梦登录态窗口：`.\打开即梦登录.ps1`（Edge 调试端口 9233，登录一次后续复用）

## 目录结构

```
demo/            前端静态应用（studio.mjs 入口，无构建步骤）
  catalog/       商品/候选/反解快照（大文件，不入库；见 catalog/README.md）
  shots/         教程截图
pipeline/        数据流水线与本地工作流服务（Python）
connectors/      Kalodata MCP、Miro ASIN 映射、DTC ASIN 知识库、美鹰知识库只读客户端
browser/         Edge CDP 封装与即梦反解脚本
backend/         早期可执行画布原型（非当前主线）
design/          交互设计稿、MVP 范围与接口设计
docs/            方案、教程、交付与验收记录（索引见 docs/INDEX.md）
deliverables/    本机生成的 Excel/JSON 交付物（xlsx 不入库）
tests/           前端与流水线的冒烟测试脚本
```

## 数据准备（仓库不含大快照）

```powershell
# 1) DTC 产品资料（含 ASIN、五点、规格、图片）→ demo/catalog/dtc-library.json
python -m pipeline.dtc_library --refresh
python -m pipeline.dtc_export

# 2) 我方产品精简库 → demo/catalog/our-products.json
python -m pipeline.our_products

# 3) Kalodata 爆款候选（按三级品类）→ demo/catalog/recommend-GB-沙发.json
python -m pipeline.recommend --country GB --category 沙发 --pages 5

# 4) 反解（可选，自动跑即梦；页面里人工交接则不需要）
python -m pipeline.reverse_workflow --from-recommend demo/catalog/recommend-gb-sofa.json --picks 1,2,3 --product SF24-0770
python -m pipeline.rebuild_batch --product SF24-0770
```

## 凭据与密钥（放在 `.runtime/`，不入库）

| 文件 / 变量 | 用途 |
| --- | --- |
| `.runtime/kalodata.key` 或 `KALODATA_API_KEY` | Kalodata MCP Bearer Key |
| `.runtime/miro_asin.key` 或 `MIRO_ASIN_KEY` | Miro ASIN 映射与产品主数据 |
| `.runtime/read-token.txt` 或 `MEIYING_KB_TOKEN` | 美鹰知识库只读 token（`X-Myhome-Token`） |
| `DTC_BASE` / `DTC_USER` / `DTC_PASSWORD` | 内网 DTC 产品库（`http://192.168.0.97:8088`） |

复制 `.env.example` 为 `.env` 后按需填写。

## MCP 接入（对外提供工具）

本仓库自带一个本地 MCP server，不依赖第三方 SDK：

```bash
python -m mcp_server.server
```

在 Claude Desktop / DSH 里挂载（工作目录设为仓库根目录）：

```json
{
  "mcpServers": {
    "meiying-workbench": {
      "command": "python",
      "args": ["-m", "mcp_server.server"],
      "cwd": "C:\\path\\to\\auto_video_make_database"
    }
  }
}
```

提供 7 个工具：`list_products`、`get_product`、`recommend_candidates`、`candidate_videos`、`reverse_handoff`、`parse_analysis`、`build_queue`。详见 [mcp_server/README.md](mcp_server/README.md)。

## 边界与已知限制

- **即梦**：页面技能「视频反解」没有公开 API，采用人工复制交接或本地 Edge 复用登录态；免费模型为 GLM 5.3 Flash（0 积分）。
- **Kalodata 视频直链**：约 2/3 返回 403，仅可用链接能反解；不同视频 ID 可能指向同一文件（按 MD5 去重）。
- **生成**：不做付费生成；成片依赖即梦回传或本地 FFmpeg 混剪，只使用我方明确绑定的素材。
- **数据**：商品库是快照，需要时用 `pipeline` 重新拉取；页面数据默认存浏览器本机（localStorage / IndexedDB）。

## 文档

- [文档索引](docs/INDEX.md)
- [运营简化版教程](docs/运营简化版教程-2026-12-09.md)
- [分段生产与组合混剪教程](docs/分段生产与组合混剪教程-2026-12-08.md)
- [工作流与自动化方案](docs/工作流与自动化方案-2026-12-03.md)
- [反解回填与格式说明](docs/修补记录-2026-12-08-即梦回填.md)
