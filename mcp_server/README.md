# Meiying Workbench MCP Server

本地 MCP（Model Context Protocol）server，把工作台的数据与流水线能力暴露成工具。零第三方依赖，stdio + JSON-RPC 2.0。

## 启动

```bash
python -m mcp_server.server
```

`mcp_server/server.py` 使用仓库内 `demo/catalog/` 的静态数据，不联网、不写业务数据。

## 客户端配置

Claude Desktop（`%APPDATA%\Claude\claude_desktop_config.json`）或任意支持 MCP 的客户端：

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

仓库根目录的 `mcp.json` 是同一份配置模板，复制后改 `cwd` 即可。

## 工具

| 工具 | 入参 | 返回 |
| --- | --- | --- |
| `list_products` | `category?` `keyword?` `limit?` | SPU、标题、可用 ASIN |
| `get_product` | `spu` `asin?` | 标题、站点、价格、规格、五点、图片、ASIN 链接 |
| `recommend_candidates` | `category?` `minGmv?` `limit?` | 按 GMV 降序的候选商品 |
| `candidate_videos` | `category?` `limit?` | 参考视频直链、封面、状态、GMV |
| `reverse_handoff` | `url` `productCode?` `asin?` `facts?` | 即梦「视频反解」交接单（链接 + 提示词） |
| `parse_analysis` | `json_text` | 三频片段 + H/S/C 素材 |
| `build_queue` | `product?` `picks[]` | 反解队列 JSON |

## 数据依赖

- `demo/catalog/our-products.json`
- `demo/catalog/recommend-gb-sofa.json` / `recommend-gb-pet.json` / `recommend-gb-vanity.json`

缺失时对应工具返回错误（`isError: true`），按仓库 README 的「数据准备」重新生成即可。
