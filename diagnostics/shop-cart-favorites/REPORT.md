# SY 商城服务端购物车与收藏验收报告

- 日期：2026-12-15（UTC）
- 工作分支：`codync/sy-cart-favorites`
- 继承基线：`codync/sy-sku` / `d1c274b09c486e02f567d38ac2678d36db774ab2`
- 本次实施位置：当前隔离 worktree；未重建/切换工作树
- 本地最终提交：以本报告写入后该分支产生的最终提交为准（提交 SHA 在本聊天回报）
- 边界：未改 `main`、未 push、未 merge、未 deploy；未触及生产数据、MpApp 仓库、父仓 `update-log.md` 或其他工作树。

## 目标与结果

在已提交的 SKU + 店铺配置基线上完成第二批服务端购物车和收藏。购物车/收藏共用现有小程序 Bearer `mpv1` 用户身份、根 payload 存储和单 Node 进程内 `withShopOrderLock`；每名买家只能访问自己的记录。按冻结契约使用 `(productId, skuId)` 购物车组合键，旧无 SKU 商品保存空 SKU ID；收藏按用户与 productId 唯一。金额与可售状态从当前服务器商品、SKU、分类取值，客户端传入的派生金额不可信。购物车不预扣库存，订单路径再次校验并扣减。

实现并验证的行为：

- 购物车 GET / 加购 / 绝对数量修改 / 单行选择 / 删除 / 全选与取消全选；缺失行返回对应 404。
- SKU 身份、下架、缺货、隐藏分类与 SKU 删除按契约拒绝加购/改量/结算；历史行保留并返回最新 unavailable 说明。隐藏分类商品仍可按原商品公开语义显示，但不可下单。
- 数量仅接受 1–99 整数，兼容非空数字字符串；JSON boolean、null、空字符串、小数及超限拒绝。下单数量解析同时收紧，防止 `Number(true)`/`Number(null)` 等意外转化为合法数量。
- 购物车显示使用实时服务端 SKU 单价和库存；价格/库存改动会立即反映，库存不足保留该行并标明错误，不预扣。
- 收藏列表新增时间倒序；新增幂等去重，重复删除成功；商品下架后保留关系身份并报告不可用；隐藏分类商品允许收藏但 `canOrder=false`。
- 老无 SKU 商品兼容；客户端篡改金额不能改变服务端订单金额。
- 加购、收藏写入与商品/订单相关写入使用相同单进程 Promise 串行链，覆盖测试验证并发同 SKU 加购及重复收藏；未宣称跨进程或多实例保证。
- 启动根 payload 缺少集合时补空数组；独立 JSON 临时实例重启后购物车/收藏留存。

## 改动文件

| 文件 | 内容 |
| --- | --- |
| `server.mjs` | 购物车/收藏读写、用户隔离、实时价格与库存/可售状态、共享单进程锁；统一严格数量解析并拒绝非 number/string 输入。 |
| `scripts/test-shop-cart-favorites.mjs` | 新增隔离临时目录真实 HTTP 回归，自动创建/清理测试实例。 |
| `package.json` | 注册 `npm run test:shop-cart-favorites`。 |
| `docs/shop-commerce.md` | 冻结 v3 契约，记录数量转换、购物车/收藏接口及示例、验收与未验证边界。 |
| `diagnostics/shop-cart-favorites/evidence.json` | 脱敏的结构化测试结果、价格映射阻断与未部署状态。 |
| `diagnostics/shop-cart-favorites/report.html` | 可视化本地验收摘要。 |
| `diagnostics/shop-cart-favorites/REPORT.md` | 本验收报告。 |

本批未修改 `src/`、`src/admin-vue/`、`index.html`、`dist/index.html`；没有小程序页面/仓改动，故不宣称已完成页面视觉验收。构建通过但无需提交构建输出。

## 验证与证据

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| `npm run test:shop-cart-favorites` | 0 | PASS，8组隔离真实 HTTP 断言，临时 server 使用 `SY_STORAGE=json`，含进程重启后 JSON 原文读回。 |
| `npm run test:shop-api` | 0 | 原商品与分类 API 合约回归通过。 |
| `npm run test:shop-order` | 0 | 原订单、地址、权限、并发库存和订单状态回归通过。 |
| `npm run test:shop-sku` | 0 | SKU 回归 10 组 / 75 HTTP 请求通过；并发 SKU 扣减与取消回补通过。 |
| `npm run build` | 0 | Vite 构建 2133 modules 成功，便携入口和图片路径 fallback 生成成功；无前台/后台 bundle 源码改动。 |
| `node --check server.mjs` | 0 | 通过。 |
| `node --check scripts/test-shop-cart-favorites.mjs` | 0 | 通过。 |
| `git diff --check` | 0 | 通过。 |

结构化证据见 `evidence.json`。仓库 seed `seed/site-data.json` SHA-256：`3e2065858669957d3470d155e85752562e0ca37acf6b0b5ab1eee99245c587a8`，任务前后相同。全部 HTTP 验证用临时目录、合成商品和签名合成用户令牌，不读取线上 API/数据库；最终临时服务在脚本 finally 中停止并清理。

## 售价阻断

未将业主指定的 `168 / 368 / 568 / 668` 应用于商品。当前仓库 `seed/site-data.json` 没有 `shopProducts` 或 `shopCategories`（均缺失），代码/跟踪文件中也没有找到获授权且可复现的正式商品名册及既定顺序。虽然本次设计稿只读位置包含购物车与商品页面 SVG，但设计图或隔离合成商品不构成正式目录来源。该要求不阻塞本购物车/收藏批次；没有猜测映射或改任何商品价格。

## 未验证与后续

- 未验证真实微信 OAuth、生产 MariaDB、生产数据行为、OSS 行为、跨进程/多实例原子性、持久化失败回滚/故障注入。
- 未使用真实浏览器做视觉验收；本批无 UI 修改，HTTP/构建结果不冒充视觉验证。
- 本次通过真实回归的代码应作为后续礼盒/祝福卡与赠言实现的隔离基线。下一批须另建隔离分支/工作树；按已批准设计实现礼盒类型与卡片/赠言行为，分清 `badge=gift` 角标和既有 `giftNote` 文本字段，不擅自添加价格、折扣、优惠或礼卡余额。任何正式商品价格仍需先取得授权且可复现的商品列表与顺序。
- 继续保留禁止 main、push、merge、deploy 和生产数据访问边界。后续只在主会话明确接续授权后开展。
