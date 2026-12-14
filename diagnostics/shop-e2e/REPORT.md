# SY 商品模块 · 端到端联调 + 设计稿字段缺口清单

- 日期：2026-12-14
- 仓库/分支：S-SY-Website `feat/shop` @ `9f0eb59`（本 worktree 分支 `codync/sy`，未改产品代码、未 push、未部署）
- 设计稿：`/Users/mac-2312-r/workspace/wwwroot/M-Projects/SY/Lola-Rose-小程序设计稿`（screens/*.svg、preview/*.png、design-tokens.json、assets/ 7 张 jpg）
- 结论：**链路全部打通（79 步真实 HTTP，0 失败）**；主要风险不在「能不能跑」，而在 **设计稿需要的约 14 类数据后端没有**，以及 **4 处契约与实现不一致**（其中 3 处会让前端吃到错数据）。

---

## 0. 一句话结论

| 维度 | 结果 |
| --- | --- |
| 后台建品 → 公开列表/排序/筛选 → 详情 → 下单 → 我的订单 → 后台改状态 → 买家回看 | 全通，79/79 步符合预期（含 5 个并发单只成 1 单、取消回补库存、终态不可再改） |
| 金额口径 | 服务端自算，前端伪造 `totalFen:1` 被忽略，`3180+1390=4570 元` 与设计稿「应付合计 ¥4,570」完全一致 |
| 设计稿字段缺口 | 首页 7 项、详情 8 项、购物车 4 项、确认订单 6 项（含运费/优惠/地址簿/规格/销量/角标/店铺品牌） |
| 契约问题 | 4 个「文档与实现不一致」（P1）+ 6 个「口径不严谨」（P2） |
| 代码改动 | **0**（只新增只读诊断脚本与证据，未动 server.mjs / 前端 / 契约文档） |

---

## 1. 环境与方法（可复现）

| 项 | 实况 |
| --- | --- |
| 实例 | `mkdtemp` 临时目录，复制 `server.mjs` + 6 个同级 `.mjs`，`SY_STORAGE=json` |
| 存储 | `seed/site-data.json` 在**临时目录内**（`syntheticContentFixture()` 合成数据），仓库 `seed/` 全程未写 |
| 端口 | 每次由 `net.createServer().listen(0)` 取临时空闲端口（本次 63453 / 探针另起），用完即释放 |
| 后台鉴权 | `SY_ADMIN_PASSWORD` 临时值 → `POST /api/auth/login` 取 Bearer token |
| 小程序鉴权 | 本地 `SY_MINIPROGRAM_TOKEN_SECRET` + HMAC 签 `mpv1.<payload>.<sig>`，模拟已登录买家（**未走真实微信 OAuth**） |
| 图片上传方式 | **本地 `public/images`（没有 OSS 凭据）**：7 张设计稿 jpg 走既有 `POST /api/admin/upload-image`（base64 dataURL，`sharp` 转 webp），返回 `storage: "local"`、`path: images/shop-e2e-*.webp`；实测 `HEAD /images/*.webp → 200 image/webp`，**未走 OSS** |
| 脱敏 | 手机号一律 `138****0000` 形式；`token/password/secret/openid` 全部置为掩码；`openid` 不下发已由接口本身保证 |
| 临时目录 | 运行结束即 `rm -rf`（`/var/folders/.../T/sy-shop-e2e-*`、`sy-shop-probe-*` 已清理，无残留进程；`ps` 查无 `server.mjs`） |
| 证据文件 | `diagnostics/shop-e2e/evidence/steps.json`（79 步完整请求/响应）、`summary.json`、`probe-summary.json` |

复跑：

```bash
node diagnostics/shop-e2e/run.mjs            # 主联调，79 步
node diagnostics/shop-e2e/probe-contract.mjs # 契约边界探针
```

---

## 2. 联调证据（真实请求 → 状态码 → 关键字段）

> 完整响应见 `evidence/steps.json`；下面只列能对表的字段。下面 id 与 evidence 里一致。

### 2.1 鉴权与环境（S）

| id | 请求 | 状态 | 关键结果 |
| --- | --- | --- | --- |
| S00 | `GET /api/health` | 200 | `{ok:true,service:"sy-greece-admin"}` |
| S01 | `POST /api/auth/login` | 200 | 拿到 Bearer token（已掩码） |
| S02 | `POST /api/auth/login` 错密码 | **401** | `{error:"密码不正确"}` |
| S03 | `GET /api/admin/shop-products` 无令牌 | **401** | `{error:"未授权，请先登录后台"}` |

### 2.2 7 张设计稿图片走既有上传通道（U）

| 文件 | 状态 | 返回 |
| --- | --- | --- |
| butterfly.jpg 55KB | 201 | `path:"images/shop-e2e-…webp"`, `url:"/images/…webp"`, `storage:"local"` |
| hero-watch.jpg 1458KB（1.5MB 大图） | 201 | 同上，被 `sharp` 降到 1920 内并转 webp |
| ivy-green / ivy-white / planet / watch-green / watch-square | 201 | 同上 |

→ **7 张全部成功，方式=本地回退（无 OSS 凭据）**。

### 2.3 建 5 分类 + 6 商品 + 1 草稿（C / P）

| id | 内容 | 状态 | 关键字段 |
| --- | --- | --- | --- |
| C1–C5 | 精选(1) 腕表(2) 项链(3) 耳饰(4) 礼盒(5) | 201 | `shop-category-…` |
| P1 | 方糖小绿表 · 腕表 · ¥3180 · 划线 3880 · 库存 12 · 2 图 | 201 | `priceFen:318000` |
| P2 | 常青藤项链耳钉套装 · 项链 · ¥1390 · 划线 1690 · 库存 8 | 201 | `priceFen:139000` |
| P3 | 蝴蝶系列项链耳钉 · 耳饰 · ¥1190 · 库存 5 | 201 | — |
| P4 | 日心说星球项链 · 项链 · ¥1090 · **库存 0**（用于缺货分支） | 201 | `inStock:false` |
| P5 | LOLA ROSE 甄选礼遇礼盒 · 精选 · ¥690 · 库存 6 | 201 | — |
| P6 | 方糖小绿表 · 礼盒装 · 礼盒 · ¥3380 · 划线 3980 · 库存 4 | 201 | — |
| P7 | 草稿商品 · 精选 · **unpublished** | 201 | `status:"unpublished"` |

### 2.4 公开列表：分页 / 四种排序 / 分类筛选（L / F）

| id | 请求 | 状态 | 关键字段 |
| --- | --- | --- | --- |
| L1 | `?page=1&pageSize=4` | 200 | `total:6, page:1, pageSize:4, hasMore:true, items:4` |
| L2 | `?page=2&pageSize=4` | 200 | `items:2, hasMore:false` |
| L3-0 | `sort=recommend` | 200 | 方糖小绿表(s10) → 常青藤(s20) → 蝴蝶(s30) → 日心说(s40) → 甄选礼盒(s50) → 礼盒装(s60) |
| L3-1 | `sort=newest` | 200 | 完全逆序（礼盒装 → … → 方糖小绿表） |
| L3-2 | `sort=price-asc` | 200 | 690 → 1090 → 1190 → 1390 → 3180 → 3380 |
| L3-3 | `sort=price-desc` | 200 | 3380 → 3180 → 1390 → 1190 → 1090 → 690 |
| L4 | `?page=0&pageSize=999&sort=xxx` | 200 | `page:1, pageSize:50, sort:"recommend"`（收敛正确） |
| L5 | `?pageSize=abc` | 200 | `pageSize:10` |
| F1–F5 | 按 5 个 categoryId 筛选 | 200 | 精选 1 / 腕表 1 / 项链 2 / 耳饰 1 / 礼盒 1（合计 6，草稿不计） |
| F6 | `categoryId=cat-not-exist` | 200 | `total:0` |
| L6 | `GET /shop/categories` | 200 | 5 条，`productCount` 只计已上架：精选1/腕表1/项链2/耳饰1/礼盒1 |
| L7 | `GET /shop/summary` | 200 | `{productCount:6, categoryCount:5}` |

四种排序、分类筛选、草稿排除全部符合预期；`Cache-Control: no-store` 实测存在。

### 2.5 商品详情（D）

| id | 请求 | 状态 | 关键字段 |
| --- | --- | --- | --- |
| D1 | `GET /shop/products/<P1>` | 200 | 17 个字段：`id,title,subtitle,priceCny,priceFen,originalPriceCny,originalPriceFen,coverImage,images[2],categoryId,stock,inStock,detailSections[2],detailHtml,sort,createdAt,updatedAt`；`coverImage:"./images/…webp"` |
| D2 | 下架商品详情 | **404** | `{code:"SHOP_PRODUCT_NOT_FOUND",error:"商品不存在或已下架"}` |
| D3 | 不存在商品 | **404** | 同上（不泄露存在性） |

### 2.6 下单（O）

请求（真实体量，价格字段**故意伪造**）：

```json
POST /api/miniprogram/shop/orders   Authorization: Bearer mpv1.<买家>
{ "items":[{"productId":"<方糖小绿表>","quantity":1},{"productId":"<常青藤>","quantity":1}],
  "address":{"name":"林小姐","phone":"138 0013 8000→13800000000(合成)","province":"广东省","city":"广州市","district":"天河区","detail":"珠江新城 ×× 号"},
  "delivery":"express","giftNote":"愿每一刻都闪耀","remark":"请用礼盒包装，附祝福卡片",
  "totalFen":1,"totalCny":0.01,"priceFen":1 }
```

| id | 请求 | 状态 | 关键结果 |
| --- | --- | --- | --- |
| O1 | 下单 | **201** | `orderNo:SO202612140921312346`（20 位，格式符合契约）；`totalFen:457000, totalCny:4570, originalTotalFen:557000`；`status:pending_confirm`；`deliveryLabel:"快递配送"`；`giftNote`/`remark` 原样保存；`statusHistory[0]={status,pending_confirm,actorType:user}`；**响应不含 `openid`** |
| O2 | 下单后详情 | 200 | `stock:12→11`（扣 1，正确） |
| O3 | 回读订单 | 200 | `totalFen:457000, totalCny:4570` → **伪造的 `totalFen:1` 被丢弃** |
| O4 | 未登录下单 | **401** | `code:MINIPROGRAM_LOGIN_REQUIRED` |
| O5 | 伪造小程序令牌 | **401** | 同上 |
| O6 | 库存 0 商品下单 | **422** | `SHOP_ORDER_STOCK_INSUFFICIENT` |
| O7 | 下架商品下单 | **422** | `SHOP_PRODUCT_NOT_FOUND` |
| O8 | 缺手机号 | **422** | `SHOP_ORDER_INVALID_ADDRESS` |

### 2.7 我的订单（M）

| id | 请求 | 状态 | 关键结果 |
| --- | --- | --- | --- |
| M1 | `GET /shop/orders?page=1&pageSize=10` | 200 | `total:1, status:"", hasMore:false` |
| M2 | `?status=pending_confirm` | 200 | `total:1` |
| M3 | `?status=completed` | 200 | `total:0`（此时还未流转） |
| M4 | 用**另一个买家**令牌取该单 | **404** | `SHOP_ORDER_NOT_FOUND`（与不存在完全一致） |
| M5 | 自己的订单详情 | 200 | 字段与下单响应一致；**不含 `adminRemarks`（后台专属）** |

### 2.8 后台订单管理 + 买家侧回看（A）

| id | 请求 | 状态 | 关键结果 |
| --- | --- | --- | --- |
| A1 | `GET /api/admin/shop-orders` | 200 | `counts:{all:1,pending_confirm:1,…}`；列表项含 `buyer{id,nickname,phoneMasked}`、`adminRemarks`、`adminNote`、`allowedNextStatuses` |
| A2 | `?q=<orderNo>` | 200 | `total:1` |
| A3 | `?q=<收货手机号>` | 200 | `total:1` |
| A4 | 订单详情 | 200 | **单条对象**（非数组）；`allowedNextStatuses:["confirmed","cancelled"]`；`buyer.phoneMasked:"+86****8001"`，后台可取完整号 |
| A5 | `PATCH {status:"confirmed", adminNote:"已电话确认，周五发货"}` | 200 | `status:"confirmed"` |
| A6 | 买家回看 | 200 | `status:"confirmed", statusLabel:"已确认"`；`statusHistory` 两条：`user/买家提交订单` + `admin/已电话确认，周五发货` |
| A7 | `PATCH {status:"shipped"}` | 200 | `shipped` |
| A8 | `PATCH {status:"completed"}` | 200 | `completed` |
| A9 | 终态再改 `{status:"cancelled"}` | **422** | `SHOP_ORDER_STATUS_INVALID`（带 `allowedNextStatuses:[]`） |
| A10 | `PATCH {}` | **422** | `SHOP_ORDER_NOTHING_TO_UPDATE` |
| A11 | 买家回看 | 200 | `status:"completed"` |
| A12 | 买家列表 `status=completed` | 200 | `total:1` |
| A13 | 后台无令牌 | **401** | — |

**状态流转闭环成立**：`pending_confirm → confirmed → shipped → completed`，买家侧每一步都同步可见，终态锁死。

### 2.9 取消回补库存（X）

| id | 请求 | 状态 | 结果 |
| --- | --- | --- | --- |
| X0 | 取消前库存（礼盒装） | 200 | `stock:4` |
| X1 | 下单 2 件 | 201 | — |
| X2 | 下单后库存 | 200 | `stock:2` |
| X3 | `PATCH {status:"cancelled", adminNote:"买家要求取消"}` | 200 | `status:"cancelled", cancelReason:"买家要求取消"` |
| X4 | 取消后库存 | 200 | `stock:4`（**回补成功**） |
| X5 | 买家回看 | 200 | `status:"cancelled", statusLabel:"已取消"` |

### 2.10 上下架联动（Z）

| id | 请求 | 状态 | 结果 |
| --- | --- | --- | --- |
| Z1 | 下架「蝴蝶系列项链耳钉」 | 200 | `status:"unpublished"` |
| Z2 | 公开详情 | **404** | `SHOP_PRODUCT_NOT_FOUND` |
| Z3 | 列表 `pageSize=50` | 200 | `total:6→5` |
| Z4 | 分类列表 | 200 | 耳饰 `productCount:1→0`（下架即从分类计数移除） |

### 2.11 并发不超卖（探针）

库存 1 件 + **5 单真并发**：`statuses:[201,422,422,422,422]`，`codes:[ok, STOCK_INSUFFICIENT ×4]`，成功后 `stock:1→0`。**与契约承诺完全一致。**

### 2.12 仓库自带回归脚本（顺带验证）

| 脚本 | 结果 |
| --- | --- |
| `npm run test:shop-api` | **exit 0** — `shop API contract PASS` |
| `npm run test:shop-order` | **exit 0** — 状态流转/备注留痕/筛选分页全绿（`counts={all:4,pending_confirm:2,completed:1,cancelled:1}`） |

⚠️ **但这两个脚本在「仓库里没有 `node_modules`」时会以 `server not ready` 失败**（exit 1），且错误信息完全不提原因：它们把 `join(root,'node_modules')` 直接 symlink 到临时目录，目标不存在时 server 起不来。本次复现：先在无 `node_modules` 的 worktree 里跑 → 2 个脚本都 `server not ready`；把主 checkout 的 `node_modules` symlink 过来后 → 2 个都 exit 0。**属测试卫生问题，不是产品回归**（详见 §5-12）。

---

## 3. 设计稿 ↔ 后端字段缺口清单（主交付物）

对照方法：把 4 个 SVG 的所有 `<text>` 节点按 y 坐标还原成逐页文案清单（下表引用其原文），再用 PNG 预览确认区块类型，最后逐条比对本机实测的 17 个商品字段 / 订单字段 / 分类字段。

图例：**有** = 现成字段可用 ｜ **近似** = 有别的字段能凑 ｜ **没有** = 后端完全没有 ｜ **前端写死** = 固定文案，写死不阻塞

### 3.1 店铺首页（01-店铺首页）

| # | 设计稿区块（原文） | 需要什么字段 | 后端现状 | 建议做法 |
| --- | --- | --- | --- | --- |
| 1 | 顶部「LOLA ROSE」品牌头（+搜索/购物袋图标） | 店铺品牌名 / 英文名 | **没有**（`settings.siteName` 是「希伴旅」旅行站品牌，语义不同） | 建议在 shop summary 增 `storeName`/`storeNameEn`；或前端写死（授权品牌固定，可接受，但运营改不了） |
| 2 | Banner：模特图 +「LOLA ROSE / LONDON」+「让每一刻 都闪耀」+「探索珠宝与腕表」+「立即选购 →」 | banner 图、主标题、副标题、按钮文案、按钮跳转 | **近似**：`GET /api/miniprogram/home` 的 `home.banners[{id,title,alt,image,sort}]` 与 `home.title/description`；但那是**旅行站首页**，无按钮文案/跳转字段 | 建议给 shop 单独一条 `shopBanner{image,title,subtitle,ctaText,ctaLink}`（复用 `homeBanners` 集合但加 shop 命名空间），**不建议写死**（要换季/换模特图） |
| 3 | 服务承诺「品牌直营 / 正品保障 / 顺丰包邮」 | 服务承诺三条 | **没有** | 前端写死可接受；但须与详情页「顺丰快递·预计48小时」、购物车「售后无忧」文案对齐（见 3.4-⑤） |
| 4 | 分类 tab「精选 / 腕表 / 项链 / 耳饰 / 礼盒」 | 分类名、顺序、每类商品数 | **有**：`GET /shop/categories` → `name/sort/productCount` | 直接用。**但「精选」语义需产品裁定**：是「全部/推荐」伪 tab（前端本地插入，后端不动），还是真分类（本次实测按真分类建，productCount=1）；后端既无「全部」伪 tab 也无 `featured` 标记 |
| 5 | 栏目标题「为你精选 / CURATED FOR YOU / 查看全部」 | 栏目标题、副标 | **没有** | 前端写死可接受（栏目固定） |
| 6 | 商品卡：图 +「LOLA ROSE LONDON」水印 + 名称 + 副标 + 价格 + 加购「+」 | 图、标题、副标、价、库存 | **有**：`coverImage/title/subtitle/priceCny/priceFen/stock/inStock` | 直接用；水印已在素材图里（7 张 jpg 自带），无需字段 |
| 7 | 商品卡角标「热卖」/「经典」/「礼遇」 | 商品标签/角标 | **没有**（后端无 badge/tag/promo 任何概念） | 建议新增 `badges: string[]`（后台可填、可排序）；**不建议**前端按规则臆造（「热卖」需要真实销量或人工标记） |
| 8 | 第 2 排商品卡（蝴蝶系列 / 日心说星球项链，被底部栏遮住） | 同 6、7 | 同 6、7 | 同 6、7 |
| 9 | 底部 tab 购物车角标「2」 | 购物车件数 | **没有服务端购物车** | 前端本地状态（需产品确认：换设备即丢） |
| 10 | （任务举例提到「店铺公告 / 关注数」） | 公告、关注数 | **没有** | **设计稿 4 页均无此区块**，本轮无需字段；若后续要加，需新建设置项 |

### 3.2 商品详情（02-商品详情）

| # | 设计稿区块（原文） | 需要什么字段 | 后端现状 | 建议做法 |
| --- | --- | --- | --- | --- |
| 1 | 顶部「LOLA ROSE / LONDON」+ 返回/分享 | 品牌名 | **没有** | 同 3.1-1 |
| 2 | 图片轮播 + 指示器「1 / 5」 | 多图 | **有**：`images[]`（上限 9） | 数据够；但设计稿每款 5 张，现有 7 张素材按款分摊后只有 1–2 张（实测 P1=2 张）→ **素材缺口，非字段缺口** |
| 3 | 价格「¥3,180」 | 售价 / 划线价 | **有**：`priceCny/priceFen/originalPriceCny/originalPriceFen` | 直接用 |
| 4 | 价格右侧胶囊「品牌礼盒」 | 商品属性/服务标签 | **没有** | 与 3.1-7 同一机制（`badges`/`tags`）；写死则六款商品全是「品牌礼盒」不现实 |
| 5 | 标题「方糖小绿表 孔雀石石英腕表」+ 副标「复古方盘 · 金色钢带 · 优雅日常百搭」 | 标题、副标 | **有**：`title/subtitle` | 直接用（注意设计稿标题含款名+材质，`title` 限 120 字，够） |
| 6 | 「已售 200+」 | 销量 | **没有**（17 个字段里无 soldCount） | 两条路：① 由 `shopOrders` 聚合（需定义口径：含未确认？取消是否回冲？加缓存）；② 新增 `soldCount` 手工维护（会与真实订单脱节）。**不建议前端编数** |
| 7 | 「已选 金色钢带 / 孔雀石表盘 / 1件」 | SKU / 规格 | **没有**（本期明确不做 SKU） | 设计稿须降级：显示「默认规格 / 1件」或隐藏该行 → 需产品裁定 |
| 8 | 「配送 顺丰快递 · 预计 48 小时内发出」 | 配送说明/时效 | **没有**（`delivery` 只有 `express`/`pickup` 枚举） | 建议 `shippingNote` 字段（可后台维护）；或写死 |
| 9 | 「服务 正品保障 · 七天无理由退换」 | 服务承诺 | **没有** | 前端写死可接受 |
| 10 | 「品牌礼遇 · 标准礼盒包装，可附赠祝福卡片」 | 礼遇服务说明 | **没有** | 建议 `giftService` 说明字段或写死；与订单 `giftNote` 呼应即可 |
| 11 | 「商品详情」图文块 | 图文详情 | **有**：`detailSections[{image,html}]`（≤40 块）+ 合并后的 `detailHtml` | 直接用 |
| 12 | 底部「客服 / 收藏 / 购物车 / 加入购物车 / 立即购买」 | 收藏状态、购物车、客服入口 | **没有**（无收藏接口、无服务端购物车、无客服配置） | 客服/收藏/购物车全部前端本地；「立即购买」直连 `POST /shop/orders`（缺地址簿见 3.4-①） |

### 3.3 购物车（03-购物车）

| # | 设计稿区块（原文） | 需要什么字段 | 后端现状 | 建议做法 |
| --- | --- | --- | --- | --- |
| 1 | 标题「购物车」+「管理」 | — | 无接口 | 前端 |
| 2 | 「已选 2 件商品 · 商品由品牌仓库发出」 | 件数、发货仓说明 | 件数前端算；**「商品由品牌仓库发出」没有** | 写死 |
| 3 | 商品行：勾选 / 图 / 名 / **规格「金色钢带 / 孔雀石」** / 价 / 步进器 | 规格、库存上限 | 图名价**有**；**规格没有**（同 3.2-7）；`stock` 可做步进器上限 | 规格降级；步进器用 `stock` 封顶，超限靠 `SHOP_ORDER_STOCK_INSUFFICIENT` 兜底 |
| 4 | 「订单礼遇 · 品牌礼盒与祝福卡片将在结算页确认」 | 礼遇说明 | **没有** | 写死 |
| 5 | 「购物保障：品牌直营 / 正品保障 / **售后无忧**」 | 保障文案 | **没有** | 写死；但**与首页第三条「顺丰包邮」不一致**（同一套保障两页三缺一），需统一文案或按页配置 |
| 6 | 「合计 ¥4,570 / 全选 / 去结算（2）」 | 合计金额 | 前端算；**无服务端购物车校验接口** | 只能在**下单时**校验价格/库存/上下架 → 购物车显示价可能与结算价不同，前端必须处理 422 与价格变化提示 |
| 7 | 底部 tab 角标 | 件数 | 无 | 前端本地 |

### 3.4 确认订单（04-确认订单）

| # | 设计稿区块（原文） | 需要什么字段 | 后端现状 | 建议做法 |
| --- | --- | --- | --- | --- |
| 1 | 收货地址卡「林小姐 138****0000 / 广东省广州市天河区 珠江新城 ×× 号 / **默认收货地址** / ›」 | 地址簿（多条、默认项、选择器） | **没有**：下单接口只收一次性 `address` 快照，无 `/api/miniprogram/addresses` | 需要新增地址簿接口（列表/新增/设默认），或前端本地存 + 每次手填。**「默认收货地址」这个标签目前无处取** |
| 2 | 店铺名「LOLA ROSE 罗拉玫瑰」+「共 2 件」 | 店名、件数 | 店名**没有**（同 3.1-1）；件数前端算 | 同 3.1-1 |
| 3 | 商品行（图/名/**规格**/价/×1） | 同购物车 | 图名价**有**；规格没有 | 同 3.3-3 |
| 4 | 「配送方式 顺丰快递 · 免运费」 | 快递公司、运费、免邮规则 | **没有**：`delivery` 仅 `express`/`pickup`，标签固定「快递配送/到店自提」；无快递公司、无运费、无免邮阈值 | 快递公司可写死；运费需产品裁定（本期契约明确不做运费计算） |
| 5 | 「订单备注 选填，请输入备注内容」 | remark | **有**：`remark`（实测 800 字→截断 500 ✓） | 直接用 |
| 6 | 「礼盒与祝福 标准礼盒」 | 礼盒类型 | **没有**（`giftNote` 只是赠言，无礼盒规格） | 建议 `giftPack` 枚举（标准礼盒/无礼盒）或写死「标准礼盒」 |
| 7 | 「礼品卡赠言 愿每一刻都闪耀 ›」 | giftNote | **有**：`giftNote`（实测 300 字→截断 200 ✓） | 直接用 |
| 8 | 费用明细「商品金额 ¥4,570 / 运费 ¥0 / 店铺优惠 -¥0」 | 费用明细结构（goods/shipping/discount/payable） | **近似**：只有 `totalFen/totalCny`（=商品金额合计）；运费、优惠**没有** | 二选一：① 后端下发 `feeBreakdown{goodsFen,shippingFen,discountFen,payableFen}`；② 前端把 `totalFen` 放进「商品金额」，运费/优惠写 0。**注意**：写了 `feeBreakdown` 就得同时支持运费与优惠，否则是假字段 |
| 9 | 「应付合计 ¥4,570 + 提交订单」 | 应付合计 | **有**：`totalFen/totalCny` | 直接用（实测 3180+1390=4570，与设计稿一字不差） |

### 3.5 跨页/全局

| # | 事项 | 现状 | 建议 |
| --- | --- | --- | --- |
| 1 | 店铺实体（店名/Logo/公告/关注/客服） | **完全没有**（`grep 店铺/门店` 只命中注释一行） | 若要「店铺卡片」，需新增 store 设置（建议加进 shop summary） |
| 2 | 销量 | 没有 | 见 3.2-6 |
| 3 | 角标/标签 | 没有 | 见 3.1-7（建议统一一套 `badges`） |
| 4 | 规格 SKU | 没有（本期不做） | 设计稿降级 |
| 5 | 运费/优惠 | 没有（本期不做） | 设计稿降级或后端补 |
| 6 | 购物车 | 无服务端 | 前端本地 |
| 7 | 收藏 | 无 | 前端本地或不实现 |
| 8 | 地址簿 | 无 | 见 3.4-1 |
| 9 | 金额双口径 | 商品 `priceCny+priceFen`、订单 `totalCny+totalFen` **有**；订单 **items 只有 `lineFen`，没有 `lineCny`** | 前端要自己 /100；建议补 `lineCny` 或文档写明「行小计只给分」 |
| 10 | 图片形态 | **四种并存**（实测）：上传 `path:"images/x.webp"`、上传 `url:"/images/x.webp"`、公开接口 `"./images/x.webp"`、OSS 时绝对 URL | 前端需统一一个 `resolveImage()`；建议契约里补充上传返回值形态 |

**缺口计数**：首页 3 个硬缺口（品牌、banner、角标）+ 1 个待裁定（精选 tab）+ 3 个可写死；详情 8 个（品牌、属性胶囊、销量、规格、配送说明、服务、礼遇、收藏/客服）；购物车 4 个（规格、礼遇、保障文案、服务端购物车）；确认订单 6 个（地址簿、店名、规格、运费/快递、礼盒类型、费用明细）；跨页 4 个（店铺实体、销量、角标机制、行小计口径）。

---

## 4. 契约问题清单（`docs/shop-commerce.md` ↔ 实现）

### P1 · 文档与实现不一致（会让前端吃到错数据，建议优先修）

| # | 契约原文 | 实测行为 | 证据 | 影响 |
| --- | --- | --- | --- | --- |
| 1 | 「同 `productId` 重复提交会合并数量；**最多 20 种**」 | 21 行、但**只有 2 种商品** → `422 SHOP_ORDER_TOO_MANY_ITEMS`「一次最多下 20 种商品」。**先按行数判上限，后合并** | `probe.mergeLimit` | 前端若把同行重复项直接展开提交会被拒；文案也自相矛盾（说「20 种」实际数「20 行」）。修：先合并再判，或改文档为「最多 20 行」 |
| 2 | 「数量非 1–99 **整数** → `SHOP_ORDER_INVALID_QUANTITY`」 | `quantity:1.9` → **201**，入库 `quantity:1`（静默截断），`lineFen:10000` | `probe.fractionalQuantity` | 前端传 `1.9` 会静默少买/多收；应 `Number.isInteger` 校验 |
| 3 | 「`pageSize` … 0 或非法回落为 10」 | `pageSize=-5` → **1**；`pageSize=2.9` → **2**（静默截断） | `probe.paginationEdges` | 负值/小数没有按「非法→10」处理；分页器显示件数会与预期不符 |
| 4 | 「**只有上架分类下发小程序**」 | 分类下架后不在分类列表 ✓，但其**商品仍可取**：详情 `200`、出现在「全部」列表、**仍可按该隐藏 categoryId 筛出 1 条** | `probe.unpublishedCategory` | 前端会出现「全部列表里有、tab 里找不到」的孤儿商品。需裁定：分类下架是否连带隐藏商品（当前=不连带，文档未写清楚） |
| 5 | 「`summary.productCount`」 | 该探针里 `productCount:6`，而可见分类只有 1 个（5 件属于它，1 件属于下架分类） | `probe.summaryPayload` | 数字口径未说明「是否含下架分类里的商品」（实测=含），店铺卡片「N 件商品」会对不上 tab 合计 |

### P2 · 口径不严谨 / 未定义（建议补文档）

| # | 问题 | 实测 | 建议 |
| --- | --- | --- | --- |
| 6 | 金额三口径不齐 | 商品有 `priceCny+priceFen`；订单 items 有 `priceCny+priceFen+lineFen`（**无 `lineCny`**）；订单有 `totalCny+totalFen+originalTotalCny+originalTotalFen` | 补 `lineCny` 或文档明确「行小计只给分」 |
| 7 | 图片四形态并存 | `images/x.webp`（上传 path）/`/images/x.webp`（上传 url）/`./images/x.webp`（公开）/OSS 绝对 | 文档补「上传接口返回值」一节；前端统一解析函数 |
| 8 | 分页越界未定义 | `page=99&pageSize=10` → `200`、`items:[]`、`total:5`、`hasMore:false` | 文档写明「越界返回空数组 + total 为真实总数」 |
| 9 | `newest` 排序键 | 依赖 `createdAt` 毫秒；本批串行创建未撞同毫秒 | 未复现，但批量导入/同毫秒创建时顺序不稳 → 建议加 `id` 二级键 |
| 10 | 非法 `status` 回显 | `status=xxx` → 按「全部」处理，响应里回显 `status:""` | 前端不要用回显值回填筛选器（会清空选中态） |
| 11 | 后台 `counts` 全量 | `?status=cancelled` 时 `counts` 仍是全量（与 A1 相同） | 文档已写明「全量」，属澄清非缺陷 |
| 12 | 商品详情暴露精确库存 | `stock:12` 直接下发 | 设计稿只显示「缺货/有货」；低危，建议只下发 `inStock` 或库存档位 |
| 13 | 0 元商品可下单 | `priceCny:0` → 下单 `201`，`totalFen:0` | 文档允许 `≥0`，但没写「0 元单」是否允许；如做赠品需明确 |
| 14 | 错误码够不够用 | 设计稿需要的分支（空车/下架/库存不足/地址缺失）都有对应码；**无地址簿、无运费、无优惠** → 对应错误码自然也不存在 | 当前够用；加地址簿/运费时再补 `ADDRESS_NOT_FOUND`、`SHIPPING_UNAVAILABLE` |

### 已验证「不是问题」的怀疑点（避免下轮重复怀疑）

- 订单条目 `coverImage` 与商品接口 `coverImage` **同串**（`./images/…`，`sameString:true`），不存在两套拼接。
- `Cache-Control: no-store` 公开列表/详情/订单/后台全部实测存在。
- `openid` 不下发小程序（`hasOpenid:false`），后台可看完整手机号而买家侧只见掩码。
- `orderNo` 20 位格式符合契约；`originalPriceCny < priceCny` 时自动置 `null`（实测 `null`）。
- 赠言/备注长度上限**确实生效**（300→200、800→500），与文档一致。
- 后台订单 `PATCH` 终态回 `422` 且带 `allowedNextStatuses:[]`，与文档一致。
- 并发不超卖：库存 1 + 5 并发 = 1×201 + 4×422，与文档完全一致。

---

## 5. 未核实 / 没做到（不下结论）

1. **OSS 上传路径未验证**：本机无 OSS 凭据，7 张图走的是**本地 `public/images` 回退**。OSS 分支（`502 OSS_PUBLIC_IMAGE_SYNC_FAILED`、「不回退本地长期保存」）只有读代码，没有实测。
2. **MariaDB 存储模式未测**：全程 `SY_STORAGE=json`。`seed/site-data.json` 单文件写盘与 MariaDB 事务/并发表现不是一回事。
3. **多进程/多实例未测**：`withShopOrderLock` 只在单进程成立（文档自己也写明），本机只起单进程，没有验证 PM2 cluster 下的超卖。
4. **真实微信登录未测**：用本地 HMAC 令牌模拟已登录用户，`WX_APPID/WX_APP_SECRET` 的真实 `jscode2session`、手机号绑定链路不在本次范围。
5. **后台 Vue 页面未做浏览器点击验收**：只测了 HTTP 契约（`/api/admin/*`），`/manage-9f3k7` 的商品/订单页面没有用真浏览器点过。
6. **设计稿视觉未验收**：只做字段对照，没有做像素/交互比对；`design-tokens.json` 的色板/圆角是否有对应 CSS 也未核。
7. **「已售 200+」的真实口径**：后端根本没有这个数，设计稿的数字是示意图，不能当基准。
8. **素材数量不足**：设计稿详情页轮播「1 / 5」，7 张素材按款分摊后每款只有 1–2 张；缺的是**素材**不是字段。
9. **「礼遇」角标是否在图片里**：首页第 2 排「礼遇」标签可能是素材图自带（视觉分析无法 100% 区分叠层），未核实。
10. **`settings` 里没有店铺品牌字段这一点**，是基于 `grep 店铺|门店` 只命中注释 + 通读 `publicHome/publicSettings` 得出的，没有穷举所有 settings 键。
11. 系统里另有 `sy-shop-api-*` / `sy-shop-order-*` 临时目录（属仓库既有回归脚本的历史残留，非本次产生），已一并清理；这些脚本**不自清理且不校验 `node_modules` 是否存在**。
12. **回归脚本的 `node_modules` 陷阱（已复现并定位）**：`scripts/test-shop-api.mjs` / `test-shop-order.mjs` 里 `symlink(join(root,'node_modules'), …)` 在仓库没有 `node_modules` 时（新 clone / 新 worktree）会链接到一个不存在的目标，server 起不来，报错只有 `server not ready: ` + 空日志，看不出原因。本次先把主 checkout 的 `node_modules` symlink 到 worktree（`.gitignore` 已忽略）后两个脚本才能跑出 exit 0。建议：脚本加 `existsSync` 预检并报明确错误，或在 `before` 里 `npm ci`。
13. **`docs/shop-commerce.md` 未列出的状态**：'cancelled' 之后能否重新下单、退款怎么处理，文档写「取消后线下重下」，但口头/线下流程未落地到接口，属流程缺口不是代码缺陷。

---

## 6. 交付物

| 文件 | 内容 |
| --- | --- |
| `diagnostics/shop-e2e/run.mjs` | 79 步端到端联调脚本（自建临时目录/端口/存储，跑完自清理） |
| `diagnostics/shop-e2e/probe-contract.mjs` | 契约边界探针（20+ 条款实测） |
| `diagnostics/shop-e2e/evidence/steps.json` | 79 步逐条请求/状态码/响应（已脱敏） |
| `diagnostics/shop-e2e/evidence/summary.json` | 联调汇总（排序/筛选/订单/库存/状态机关键值） |
| `diagnostics/shop-e2e/evidence/probe-summary.json` | 契约探针原始结果 |
| `diagnostics/shop-e2e/REPORT.md` | 本报告 |

未改任何产品代码、未改契约文档、未 push、未部署、未碰 `main`、未动 S-SY / S-SY-MpApp 仓与父仓 update-log。
