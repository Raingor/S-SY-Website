# 商品模块端到端联调 · 只读诊断脚本

临时实例专用。**不写仓库 seed、不碰生产、不改产品代码。**

## 运行

```bash
node diagnostics/shop-e2e/run.mjs            # 主联调：79 步真实 HTTP
node diagnostics/shop-e2e/probe-contract.mjs # 契约边界探针
```

两个脚本都会：

1. `mkdtemp` 建临时目录，只复制 `server.mjs` 与它同级的 6 个 `.mjs`；
2. 用 `scripts/helpers/synthetic-content-fixture.mjs` 写**临时** `seed/site-data.json`；
3. `SY_STORAGE=json`、临时端口（`listen(0)`）、临时 `SY_ADMIN_PASSWORD` / `SY_MINIPROGRAM_TOKEN_SECRET`；
4. 从仓库或主 checkout `symlink` `node_modules`（仓库自身没有 `node_modules`）；
5. 跑完 `SIGTERM` → 读回临时 seed 核对落库 → `rm -rf` 临时目录。

## 产物

- `evidence/steps.json`：每一步的 method/path/body、状态码、Cache-Control、响应全文（token/secret/openid/手机号已掩码）
- `evidence/summary.json`：排序、筛选、订单、库存、状态机等关键值汇总
- `evidence/probe-summary.json`：契约探针原始结果
- `REPORT.md`：结论与缺口清单

## 注意

- 图片上传走的是**本地 `public/images` 回退**（本机无 OSS 凭据），`storage` 字段会显示 `local`；要验 OSS 必须换成有凭据的环境。
- 测试手机号是合成值 `13800000000`（设计稿里是 `138****0000`），后台「按手机号搜索」那一步的 query string 里会带明文，因为那是被测接口的入参。
- 脚本假定设计稿目录在 `/Users/mac-2312-r/workspace/wwwroot/M-Projects/SY/Lola-Rose-小程序设计稿`。
- 主 checkout 有 `node_modules` 时会优先用本仓库的。
