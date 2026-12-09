# demo/catalog 数据说明

本目录存放前端直接 fetch 的**静态数据快照**，体积较大（日/月商品库约 200MB），不纳入 Git。

页面运行所需的最小文件：

| 文件 | 用途 | 生成方式 |
| --- | --- | --- |
| `our-products.json` | 第 01 步「我们的产品」列表 | `python -m pipeline.our_products` |
| `dtc-library.json` | DTC 完整产品库（五点/规格/图片） | `python -m pipeline.dtc_export` |
| `recommend-gb-sofa.json` / `recommend-GB-沙发.json` | 沙发类爆款候选 | `python -m pipeline.recommend --category 沙发` |
| `recommend-GB-pet.json` | 宠物家具候选 | `python -m pipeline.recommend --category 宠物家具` |
| `recommend-GB-vanity.json` | 化妆台候选 | `python -m pipeline.recommend --category 化妆台` |
| `reverse-batch.json` | 反解批次（导入第 02 步） | `python -m pipeline.rebuild_batch --product <SPU>` |

旧的全量商品库 `index.json`、`daily-*.json`、`monthly-*.json` 仍可被「原始商品库」浏览使用；缺失时页面会提示数量为 0，不影响六步主流程。

首次使用建议按 README「数据准备」依次生成。
