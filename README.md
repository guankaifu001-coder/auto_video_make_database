# 内容工作台（auto_video_database）

面向跨境家居/类目短视频的**选品 → 爆款参考 → 反解 → 素材库 → 组合 → 制作包**内部工作台。前端是纯静态页面（无框架、无构建），后端是 Python 的本地桥与数据流水线。原免费人工交接保留；另可通过已授权的即梦 CLI 获取视频报价，经用户明确确认积分上限后生成、下载并归档。画布的镜头生成节点与第 6 步共用计划、任务、视频版本和审片，操作说明见 [镜头生成原生接入](docs/镜头生成原生接入-2026-12-11.md)。

> 内部工具仓库，默认私有。数据快照、密钥、浏览器登录态均不入库（见 `.gitignore`）。

产品替换 Agent 已接入公司配置的文本模型，复用已有分析生成我方脚本，并保留属性替换对照及审核记录。操作说明见 [产品属性替换 Agent](docs/产品属性替换Agent与工厂流程-2026-12-11.md)。

## 运营主流程

[打开工作台](http://127.0.0.1:3014/) · [网页版说明书](demo/operator-manual.html) · [本地 PDF](demo/operator-manual.pdf)

1. 选定 ASIN 和站点，从同类参考中选一条。已经解析的可在反解记录中直接复用。
2. 首次拆解可手动回填或使用已连接的反解工具。核对时码，确认使用哪些参考素材。
3. 在「素材库」打开本项目拆解，点击「勾选卖点，编排脚本」。
4. 核实参考和商品依据，勾选图片，选择 30–50 秒、口播语言和表现方式。点「Codex 写稿」，使用本机登录或手动回填。后端通过本机 Codex CLI 提交文字和图片编号，登录由 CLI 管理，不需要将会员凭据写入项目。公司模型在「其他写稿方式」中。
5. 审阅画布并确认本稿。打开「Grok 视频方案」，逐段取首帧、复制指令，或「保存到文件夹」。文件在「本地视频库 / 视频方案」。默认输出为每段同名的 JPG 与 TXT。全片脚本、画布和字幕可单独下载。选择原稿、最长 10 秒和后期配音可保留提供的 grokPrompts。Grok 网页生成和下载由运营确认。
6. 「片段与成片」可按制作镜头回传单个足长版本。多个 G 段推荐用「视频库 → 导入 MP4」，按商品与站点归档，审片后按钩子、卖点和收尾重剪，导出 MP4 和 SRT。

## 快速开始

```powershell
# 依赖（Python 3.10+）
python -m pip install -r requirements-workflow.txt

# 启动：3014 静态页面 + 配置指定的本地服务（当前 3017）
.\启动工作台.ps1
```

- 本机入口：<http://127.0.0.1:3014/>
- 局域网入口：`http://<本机IP>:3014/`（`serve_preview.py` 绑定 `0.0.0.0`）
- 网页教程：<http://127.0.0.1:3014/tutorial.html>
- 即梦 CLI 视频生成：<http://127.0.0.1:3014/jimeng.html>（本机专用，先报价再确认，支持图片输入与生成结果回收）。详见 [接入与使用说明](docs/即梦CLI接入与使用-2026-12-11.md)。
- 打开即梦登录态窗口：`.\打开即梦登录.ps1`（Edge 调试端口 9233，登录一次后续复用）

## 目录结构

```
demo/            前端静态应用（studio.mjs 入口，无构建步骤）
  catalog/       商品/候选/反解快照（大文件，不入库；见 catalog/README.md）
  shots/         教程截图
pipeline/        数据流水线与本地工作流服务（Python）
connectors/      Kalodata MCP、Miro ASIN 映射、DTC ASIN 知识库、my知识库只读客户端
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
| `.runtime/read-token.txt` 或 `MEIYING_KB_TOKEN` | my知识库只读 token（`X-Myhome-Token`） |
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
- **生成**：原流程仍采用免费人工交接或本地 FFmpeg 混剪；新增 CLI 生成入口需逐任务明确确认积分，不做付费自动兜底。生成视频先归档待审片，不自动通过审核。
- **数据**：商品库是快照，需要时用 `pipeline` 重新拉取；页面数据默认存浏览器本机（localStorage / IndexedDB）。

## 文档

- [文档索引](docs/INDEX.md)
- [运营简化版教程](docs/运营简化版教程-2026-12-09.md)
- [分段生产与组合混剪教程](docs/分段生产与组合混剪教程-2026-12-08.md)
- [工作流与自动化方案](docs/工作流与自动化方案-2026-12-03.md)
- [反解回填与格式说明](docs/修补记录-2026-12-08-即梦回填.md)
