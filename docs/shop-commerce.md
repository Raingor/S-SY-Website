# 商品售卖（小程序店铺）后台与只读接口契约

第一期范围：**后台维护 + 小程序只读接口**。第二期范围：**订单入库 + 后台订单管理（不含在线支付）**。
付款由客服 / 线下确认，因此没有 `pending-payment` / `refunded` 之类的状态，也不接微信支付、退款与物流接口。
前台形态参考小红书店铺（店铺卡片 → 商品网格 → 商品详情 → 提交订单），由小程序端另行实现。

- 后台入口：`/manage-9f3k7` → 侧栏「商品与售卖」
- 后台维护项：「商品管理」`shopProducts`、「商品订单」`shopOrders`、「商品分类」`shopCategories`
- 对外只读前缀：`/api/miniprogram/shop/...`
- 回归脚本：`npm run test:shop-api`（`scripts/test-shop-api.mjs`）、`npm run test:shop-order`（`scripts/test-shop-order.mjs`）

## 数据模型

### 商品 `shopProducts[]`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 新建时由服务端生成（`shop-product-<base36>-<hex>`） |
| `title` | string | 必填，≤120 字 |
| `subtitle` | string | 副标题 / 一句话卖点，≤200 字 |
| `priceCny` | number | **售价，单位「元」**，两位小数，≥0，必填 |
| `priceFen` | number | 派生：`Math.round(priceCny*100)`，服务端写入，勿手工维护 |
| `originalPriceCny` | number \| null | 划线价（元）。**仅当大于 `priceCny` 时保存**，否则为 `null` |
| `images` | string[] | 主图，最多 9 张、自动去重；`images[0]` 即封面 |
| `coverImage` | string | 派生：`images[0]` |
| `categoryId` | string | 关联 `shopCategories[].id`，可为空（小程序归入「全部」）。指向已下架分类时商品不公开（见「可见性规则」） |
| `stock` | number | 库存件数，整数 ≥0；`0` 表示缺货 |
| `inStock` | boolean | 派生：`stock > 0` |
| `detailSections` | `{ image, html }[]` | 详情图文块，按顺序展示；最多 40 块 |
| `status` | `'published' \| 'unpublished'` | 上架 / 下架；新建默认 `unpublished` |
| `sort` | number | 排序权重，数字小的在前 |
| `createdAt` / `updatedAt` | ISO string | 服务端维护 |

价格口径说明：与现有内容商品保持一致，仓储值是「元」的十进制数
（同 `cities.priceCny`、`settings.miniprogramKnowledge.products.price`）；
订单表历史上用「分」记账（`amountTotal`），所以对外接口同时下发 `priceFen` /
`originalPriceFen`，**小程序端不需要自行换算，也不得写死任何金额**。

### 分类 `shopCategories[]`

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 服务端生成（`shop-category-...`） |
| `name` | string | 必填，≤40 字，不允许同名 |
| `sort` | number | 数字小的在前 |
| `status` | `'published' \| 'unpublished'` | 只有上架分类下发小程序；**分类下架后其下商品同时退出所有公开接口**（见「可见性规则」） |
| `createdAt` / `updatedAt` | ISO string | 服务端维护 |

## 公开只读接口

所有接口 `GET`，无需登录，返回 `Cache-Control: no-store`。

### 可见性规则（商品可见性继承分类可见性）

商品在公开接口可见，必须**同时**满足两个条件：

1. 商品自身 `status === 'published'`；
2. 其 `categoryId` 为空（归入「全部」），或指向一个**存在且 `status === 'published'`** 的分类。

也就是说，**分类一旦下架，它下面的商品同时从所有公开接口消失**：列表、「全部」、`?categoryId=` 筛选、详情、`summary.productCount`、`categories[].productCount` 全部不再出现该商品，详情返回 404。`categoryId` 指向不存在分类（数据手改遗留）时同样视为不可见。

这样保证「顾客在列表里能看到的商品，一定能从某个分类 tab 里找到」，不会出现孤儿商品；分类重新上架后，其商品自动恢复公开（数据没有改，只是可见性跟着分类走）。

**下单也遵循同一条规则**：对分类已下架的商品下单返回 `422 SHOP_PRODUCT_NOT_FOUND`（与商品本身下架一致），避免「看不到却能提交」。

后台接口（`/api/admin/shop-*`）**不受**此规则影响，仍按原始数据返回，方便后台继续管理下架分类里的商品。

图片字段：

- 上传到 OSS 的图片：原样返回绝对地址 `https://sy-mpapp.oss-cn-shenzhen.aliyuncs.com/...`
- 历史本地图片：返回相对路径 `./images/<name>`（可能已是 `.opt.webp`）

### 1. 商品列表

```
GET /api/miniprogram/shop/products?page=1&pageSize=10&categoryId=cat-perfume&sort=recommend
```

| 参数 | 缺省 | 说明 |
| --- | --- | --- |
| `page` | 1 | 最小 1；非整数（含小数、`abc`、空值）或小于 1 一律收敛为 1 |
| `pageSize` | 10 | 范围 1–50；非整数（含小数、`abc`、空值）或小于 1 **回落为 10**；大于 50 收敛为 50 |
| `categoryId` | 空 | 精确匹配商品 `categoryId`；空表示全部；不存在的 id 返回空列表（`total:0`） |
| `sort` | `recommend` | `recommend`（`sort` 升序，同权重按创建时间倒序）/ `newest` / `price-asc` / `price-desc`；其他值回落 `recommend` |

### 参数收敛规则（商品列表与订单列表共用）

参数**不截断、不猜值**：只要不是「合法整数」就当成没传，用默认值。完整规则：

| 参数 | 合法值 | 非法值（非整数 / 负数 / 0 / 非数字 / 空串） | 超出上限 |
| --- | --- | --- | --- |
| `page` | 整数 ≥ 1 | 收敛为 `1` | 不设上限：超出末页返回 `items: []`、`total` 仍为真实总数、`hasMore:false` |
| `pageSize` | 整数 ≥ 1 | **回落默认值**（小程序 10 / 后台订单 20） | 收敛为上限（小程序 50 / 后台订单 100） |
| `sort` | `recommend` / `newest` / `price-asc` / `price-desc` | 回落 `recommend`，并在响应里回显 `sort:"recommend"` | — |
| `status` | 五个订单状态之一 | 按「全部」处理，响应里回显 `status:""`（前端不要把回显值回填筛选器，否则会清空选中态） | — |

具体到已经出现过的脏值：`pageSize=-5` → 10（**不是 1**）、`pageSize=2.9` → 10（**不是 2**）、`pageSize=0` → 10、`page=2.9` → 1、`sort=xxx` → `recommend`。

排序都带**可重复的次级键**（否则同毫秒创建 / 同权重的商品在分页边界会时有时无）：
`recommend` = `sort` 升序 → `createdAt` 倒序 → `id` 升序；
`newest` = `createdAt` 倒序 → `sort` 升序 → `id` 升序；
`price-asc` / `price-desc` = 价格 → `sort` 升序 → `id` 升序。

响应：

```json
{
  "items": [
    {
      "id": "shop-product-mxmshkle-425d8e",
      "title": "爱琴海手工香氛蜡烛",
      "subtitle": "希腊手工浇注 · 200g",
      "priceCny": 259.5,
      "priceFen": 25950,
      "originalPriceCny": 399,
      "originalPriceFen": 39900,
      "coverImage": "https://sy-mpapp.oss-cn-shenzhen.aliyuncs.com/public/images/shop-ui-smoke.opt.webp",
      "images": ["https://sy-mpapp.oss-cn-shenzhen.aliyuncs.com/public/images/shop-ui-smoke.opt.webp"],
      "categoryId": "",
      "stock": 7,
      "inStock": true,
      "detailSections": [{ "image": "", "html": "<p>橄榄木香调，手工浇注。</p>" }],
      "detailHtml": "<p>橄榄木香调，手工浇注。</p>",
      "sort": 5,
      "createdAt": "2026-12-14T04:45:32.162Z",
      "updatedAt": "2026-12-14T05:29:32.982Z"
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 10,
  "sort": "recommend",
  "categoryId": "",
  "hasMore": false
}
```

`total` 是**过滤后**（已上架、分类可见、分类筛选之后）的条数，用于分页器；`hasMore` 便于上拉加载。

> 商品条目里的 `stock` 是**精确库存件数**，故意保留：购物车步进器与商品详情的数量上限都直接用它（设计稿需要），且后台订货也要参考。小程序展示层只考虑「缺货 / 有货」时读派生的 `inStock` 即可，不要展示具体数字。

### 2. 商品详情

```
GET /api/miniprogram/shop/products/:id
```

- 已上架且分类可见：`200 { "product": { …同上单条… } }`
- 下架 / 所属分类已下架 / 不存在：`404 { "code": "SHOP_PRODUCT_NOT_FOUND", "error": "商品不存在或已下架" }`（不回传草稿内容）

### 3. 分类列表

```
GET /api/miniprogram/shop/categories
```

```json
{ "items": [{ "id": "cat-perfume", "name": "香氛", "sort": 1, "productCount": 3 }] }
```

`productCount` 只统计**已上架且分类可见**的商品，便于小红书式「N 件商品」文案。

- 下架分类本身不出现在 `items` 里（其 `productCount` 自然也不会下发）。
- 统计口径与商品列表一致：`categoryId` 指向已下架分类的商品不计入任何分类；`categoryId` 为空的商品归「全部」，不计入任何分类 tab。

### 4. 店铺汇总（店铺卡片用）

```
GET /api/miniprogram/shop/summary
```

```json
{ "productCount": 1, "categoryCount": 0, "categories": [] }
```

`productCount` 与商品列表的 `total` 完全同口径（已上架 + 分类可见），`categories` 与分类列表同口径（只有上架分类）。
因此「店铺卡片 N 件商品」不会把下架分类里的孤儿商品算进去。

## 后台接口（需 `Authorization: Bearer <admin token>`）

未带或伪造令牌一律 `401 { "error": "未授权，请先登录后台" }`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/shop-products` | 全部商品（含下架），按 `sort` 升序 |
| POST | `/api/admin/shop-products` | 新建；校验失败 `422`，ID 冲突 `409` |
| PATCH | `/api/admin/shop-products/:id` | 局部更新（未提交字段保持原值），上下架 / 排序都走这里 |
| DELETE | `/api/admin/shop-products/:id` | 删除，成功 `204` |
| GET | `/api/admin/shop-categories` | 全部分类 |
| POST | `/api/admin/shop-categories` | 新建；名称重复 `422` |
| PATCH | `/api/admin/shop-categories/:id` | 局部更新 |
| DELETE | `/api/admin/shop-categories/:id` | 仍被商品引用时 `409 SHOP_CATEGORY_IN_USE` |

校验规则（新建与局部更新后统一校验）：

- `title` 非空；`priceCny` 为 ≥0 的数字且 ≤1,000,000；`images` 至少 1 张
- `originalPriceCny` 不大于售价时自动置 `null`
- `detailSections` 中空白块（无图片且无文字）自动丢弃

## 图片上传

商品主图与详情配图复用既有通道 `POST /api/admin/upload-image`
（`{ data: <base64 dataURL>, prefix, updateSettings: false }`），
返回 `{ path, url, storage }`；已配置 OSS 时图片落到 OSS
（失败返回 `502 OSS_PUBLIC_IMAGE_SYNC_FAILED`，不回退成本地长期保存）。
未配置 OSS 的本地环境才会退回 `images/<file>` 本地副本。

## 订单 `shopOrders[]`（第二期）

> 服务端集合名 `shopOrders`；`server.mjs` 里的读写入口分别是
> `POST/GET /api/miniprogram/shop/orders` 与 `/api/admin/shop-orders`。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 服务端生成（`shop-order-<base36>-<hex>`） |
| `orderNo` | string | 人可读、唯一的订单号，格式 `SO` + `yyyyMMddHHmmss` + 4 位随机数（共 20 位） |
| `userId` / `openid` | string | 关联 `miniprogramUsers[]`；`openid` 只在库里，**不会**下发小程序 |
| `items[]` | object[] | `{ productId, title, coverImage, priceCny, priceFen, quantity, lineFen, lineCny, originalPriceFen }` |
| `totalFen` / `totalCny` | number | 应收合计（分 / 元），服务端按商品现价重算 |
| `originalTotalFen` / `originalTotalCny` | number | 划线价合计；无划线价的商品按售价计 |
| `address` | object | 收货信息快照 `{ name, phone, province, city, district, detail }` |
| `delivery` | `'express' \| 'pickup'` | 配送方式：`express` 快递配送、`pickup` 到店自提；缺省 / 非法值收敛为 `express` |
| `deliveryLabel` | string | 派生中文：`快递配送` / `到店自提` |
| `giftNote` | string | 礼盒赠言，≤200 字 |
| `remark` | string | 买家备注，≤500 字 |
| `status` | `'pending_confirm' \| 'confirmed' \| 'shipped' \| 'completed' \| 'cancelled'` | 新建固定 `pending_confirm`（待确认） |
| `statusLabel` | string | 派生中文标签 |
| `statusHistory[]` | object[] | 流转记录 `{ status, at, actorType, actorId, actorName, note }`；`actorType` 为 `user` / `admin` |
| `adminRemarks[]` | object[] | 后台备注 `{ at, by, text }`（仅后台下发） |
| `cancelledAt` / `cancelReason` | string | 取消时间与取消原因（取消时写入） |
| `createdAt` / `updatedAt` | ISO string | 服务端维护 |

**价格口径**：订单金额**只**从服务端 `shopProducts[].priceCny` 取值并重算成
`priceFen`，前端提交的任何 `priceFen` / `totalFen` / `priceCny` 都会被忽略。
下单后即使商品调价，历史订单金额也保持不变（`items[]` 已快照）。

### 状态机

```
pending_confirm（待确认） ──► confirmed（已确认） ──► shipped（已发货） ──► completed（已完成）
        │                          │
        └────────► cancelled（已取消） ◄────────┘
```

- 只允许上图里的流转；`completed` / `cancelled` 是终态，任何进一步变更都返回 `422 SHOP_ORDER_STATUS_INVALID`。
- **取消会回补库存**（`items[].quantity` 加回 `shopProducts[].stock`），且只回补一次；
  `shipped` / `completed` 不回补。
- 货不对板、需要退款的场景本期不处理，请取消后线下重下。

### 库存与并发

- `POST` 下单时在同一段同步代码内完成「校验库存 → 扣减库存 → 写订单」，
  且整个写操作排进进程内的同一条 promise 链（`withShopOrderLock`）串行执行，
  所以同一个 Node 进程内不会超卖：库存 1 件时并发 5 单，只有 1 单 `201`，其余 4 单 `422 SHOP_ORDER_STOCK_INSUFFICIENT`。
- 该保证的边界是**单进程**（当前部署就是单个 `sy-greece.service` 进程）。
  如果将来改成多进程 / 多实例（例如 PM2 cluster、多台机器共用一个 MariaDB），
  这把锁不再覆盖跨进程并发，需要改成数据库行锁或原子扣减。

## 小程序端订单接口

三个接口都需要小程序登录令牌（`Authorization: Bearer mpv1.…`，与其它 `/api/miniprogram/*` 一致）。
**未登录或令牌无效一律返回** `401 { "code": "MINIPROGRAM_LOGIN_REQUIRED", "error": "请先微信登录" }`，
与 `/api/miniprogram/profile`、`/travelers`、`/coupons` 等现有接口完全一致。
返回 `Cache-Control: no-store`（由 `json()` 统一设置）。

### 1. 创建订单

```
POST /api/miniprogram/shop/orders
```

```json
{
  "items": [
    { "productId": "shop-product-mxmshkle-425d8e", "quantity": 2 },
    { "productId": "prod-soap", "quantity": 1 }
  ],
  "address": {
    "name": "李四",
    "phone": "13900139000",
    "province": "上海市",
    "city": "上海市",
    "district": "浦东新区",
    "detail": "世纪大道 100 号 A 座 1001"
  },
  "delivery": "express",
  "giftNote": "生日快乐",
  "remark": "请用礼盒包装"
}
```

| 入参 | 必填 | 说明 |
| --- | --- | --- |
| `items[]` | 是 | 每项只需 `productId` + `quantity`（见下方规则：先合并再判种类） |
| `address.name` | 是 | ≤40 字 |
| `address.phone` | 是 | 服务端会去掉空格与 `-`，需匹配 `^\+?\d{6,20}$` |
| `address.detail` | 是 | ≤200 字；省 / 市 / 区选填 |
| `delivery` | 否 | `express`（默认）/ `pickup` |
| `giftNote` | 否 | ≤200 字 |
| `remark` | 否 | ≤500 字 |

**`items` 的规则（按顺序生效）**：

1. `productId` 必填，为空 → `422 SHOP_ORDER_INVALID_ITEM`；
2. `quantity` 必须是 **1–99 的整数**：数字必须是整数，字符串只接受纯数字文本（`"3"` 合法，`"1.9"` / `"2abc"` 非法），布尔 / `null` / 对象一律非法。
   非整数（**包括 `1.9`**）、0、负数、超 99 一律 `422 SHOP_ORDER_INVALID_QUANTITY`（带 `productId`）。
   **不做 `Math.trunc` 静默截断**：过去 `1.9` 会静默按 1 件成交并扣 1 件库存，已修。
3. 同 `productId` 的多行**先合并数量**，再判种类数：合并后超过 **20 种**（`SHOP_ORDER_TOO_MANY_ITEMS`）；
   21 行但只有 2 种商品是合法的（合并后就是 2 条明细）。
4. 明细**行数**另有一条更宽的上限：超过 **100 行** → `422 SHOP_ORDER_TOO_MANY_LINES`（与「种类」是两回事，错误码与文案都独立）。
5. 合并后单种商品数量仍须 ≤ 99（超限同样 `SHOP_ORDER_INVALID_QUANTITY`），再校验商品存在性 / 可见性 / 价格 / 库存。

> 合并后的金额、库存扣减都按合并后的整数件数计算，没有任何截断值参与计价。

> 前端**不要**传价格字段；即便传了也会被服务端丢弃。

成功 `201`：

```json
{
  "order": {
    "id": "shop-order-mxk2p9a1-7f3c2b",
    "orderNo": "SO202612140731416675",
    "items": [
      {
        "productId": "prod-candle",
        "title": "爱琴海手工香氛蜡烛",
        "coverImage": "https://sy-mpapp.oss-cn-shenzhen.aliyuncs.com/public/images/candle.opt.webp",
        "priceCny": 259.5,
        "priceFen": 25950,
        "quantity": 2,
        "lineFen": 51900,
        "lineCny": 519,
        "originalPriceFen": 39900
      }
    ],
    "totalFen": 51900,
    "totalCny": 519,
    "originalTotalFen": 79800,
    "originalTotalCny": 798,
    "address": { "name": "李四", "phone": "13900139000", "province": "上海市", "city": "上海市", "district": "浦东新区", "detail": "世纪大道 100 号 A 座 1001" },
    "delivery": "express",
    "deliveryLabel": "快递配送",
    "giftNote": "生日快乐",
    "remark": "请用礼盒包装",
    "status": "pending_confirm",
    "statusLabel": "待确认",
    "statusHistory": [
      { "status": "pending_confirm", "at": "2026-12-14T07:31:41.675Z", "actorType": "user", "actorId": "mpu-buyer1", "actorName": "实测买家", "note": "买家提交订单" }
    ],
    "cancelledAt": null,
    "cancelReason": "",
    "createdAt": "2026-12-14T07:31:41.675Z",
    "updatedAt": "2026-12-14T07:31:41.675Z"
  }
}
```

错误码（全部 `422`，`code` + 中文 `error`）：

| `code` | 触发条件 | 额外字段 |
| --- | --- | --- |
| `SHOP_ORDER_EMPTY` | `items` 为空 | — |
| `SHOP_ORDER_TOO_MANY_ITEMS` | 按 `productId` 合并后超过 **20 种**商品 | — |
| `SHOP_ORDER_TOO_MANY_LINES` | 提交的明细行数超过 **100 行** | — |
| `SHOP_ORDER_INVALID_ITEM` | 某一项缺 `productId` | — |
| `SHOP_ORDER_INVALID_QUANTITY` | 数量不是 1–99 的**整数**（含合并后超限；`1.9`、字符串脏值、布尔都算） | `productId`（如可定位） |
| `SHOP_ORDER_INVALID_ADDRESS` | 姓名 / 手机号 / 详细地址缺失或格式不对 | — |
| `SHOP_PRODUCT_NOT_FOUND` | 商品不存在、`status !== 'published'`，或**其所属分类已下架** | `productId` |
| `SHOP_PRODUCT_PRICE_UNAVAILABLE` | 商品价格异常（负数等脏数据） | `productId` |
| `SHOP_ORDER_STOCK_INSUFFICIENT` | 库存不够（含并发的最后一个名额被别人抢走） | `productId`、`available` |

> 任何一次失败都**不会**扣库存、也**不会**留下订单记录。

### 2. 我的订单列表

```
GET /api/miniprogram/shop/orders?page=1&pageSize=10&status=pending_confirm
```

| 参数 | 缺省 | 说明 |
| --- | --- | --- |
| `page` | 1 | 最小 1；非整数 / 小于 1 收敛为 1（同商品列表） |
| `pageSize` | 10 | 1–50；非整数 / 小于 1 **回落 10**，大于 50 收敛 50（同商品列表，规则见上文「参数收敛规则」） |
| `status` | 空 | 精确匹配；非法值按「全部」处理，响应里回显 `status:""` |

只返回 `userId` 等于当前登录用户的订单，按 `createdAt` 倒序。

```json
{ "items": [], "total": 2, "page": 1, "pageSize": 10, "status": "", "hasMore": false }
```

### 3. 订单详情

```
GET /api/miniprogram/shop/orders/:id
```

- 自己的订单：`200 { "order": { …同上单条… } }`
- 别人的订单 / 不存在：`404 { "code": "SHOP_ORDER_NOT_FOUND", "error": "订单不存在" }`
  （**两种情况响应完全一致**，不泄露订单是否存在）

## 后台订单接口（需 `Authorization: Bearer <admin token>`）

未带或伪造令牌一律 `401 { "error": "未授权，请先登录后台" }`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/shop-orders` | 订单列表（分页 + 筛选），返回 `{ items, total, page, pageSize, status, q, counts, hasMore }` |
| GET | `/api/admin/shop-orders/:id` | 订单详情（单条对象，不是数组） |
| PATCH | `/api/admin/shop-orders/:id` | 状态流转 + 后台备注，返回更新后的单条详情 |

### 列表筛选参数

| 参数 | 缺省 | 说明 |
| --- | --- | --- |
| `page` / `pageSize` | 1 / 20 | `pageSize` 1–100；非整数 / 小于 1 回落 20，大于 100 收敛 100（同一套「参数收敛规则」） |
| `status` | 空 | 精确匹配五种状态之一；非法值按「全部」 |
| `from` / `to` | 空 | 按 `createdAt` 过滤，`yyyy-MM-dd` 或 ISO 时间；`to` 只填日期时按当天 23:59:59.999 计 |
| `q` | 空 | 关键字，忽略大小写，匹配**订单号 / 收货人手机号 / 收货人姓名 / 账号手机号 / 账号昵称** |

`counts` 是**全量**（不受筛选影响）的状态计数，供后台顶部状态胶囊使用：

```json
{ "all": 4, "pending_confirm": 2, "confirmed": 0, "shipped": 0, "completed": 1, "cancelled": 1 }
```

`items` 每条在单条详情的基础上多出：

| 字段 | 说明 |
| --- | --- |
| `buyer` | `{ id, nickname, phone, phoneMasked }`；`phone` 是**完整**号码，后台联系买家要用 |
| `adminRemarks[]` | 后台备注历史 |
| `adminNote` | 最后一条后台备注（便于列表直接显示） |
| `allowedNextStatuses` | 当前状态允许的下一步数组；终态为空数组 |

### 状态流转 / 备注

```
PATCH /api/admin/shop-orders/:id
```

```json
{ "status": "confirmed", "adminNote": "已电话确认，周五发货" }
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `status` | 否 | 目标状态；必须是 `allowedNextStatuses` 之一 |
| `adminNote` | 条件 | ≤500 字。只传 `adminNote` 时仅追加备注、不改状态；与 `status` 一起传时同时作为该次流转的 `note`（取消时即 `cancelReason`） |

两个字段都不传 → `422 SHOP_ORDER_NOTHING_TO_UPDATE`。

错误：

| 状态码 | `code` | 说明 |
| --- | --- | --- |
| `404` | `SHOP_ORDER_NOT_FOUND` | 订单不存在 |
| `422` | `SHOP_ORDER_STATUS_INVALID` | 不允许的流转（终态、跳步、同状态），响应带 `allowedNextStatuses` |
| `422` | `SHOP_ORDER_NOTHING_TO_UPDATE` | 既没给状态也没给备注 |

留痕规则：

- 每次状态变更都往 `statusHistory` 追加一条 `{ status, at, actorType: 'admin', actorName: '后台管理员', note }`；
- 只写备注时也追加一条 `statusHistory`（`status` 保持当前状态，`note` 前缀「后台备注：」），
  同时写入 `adminRemarks`，保证「谁在什么时候改了什么」不会漏。

## 尚未实现（本期不做）

- 在线支付 / 微信支付、退款、发票
- 物流单号与物流查询（「已发货」只是状态，不带运单号）
- 买家自助取消 / 自助改地址（当前只能由后台取消）
- 商品 SKU / 规格、优惠券、运费计算、多仓发货
- 店铺级品牌信息（店名、Logo、公告）
- 小程序端页面

## 回归覆盖

`npm run test:shop-api` 使用真实 `server.mjs`（临时目录 + `SY_STORAGE=json`），覆盖：
上架过滤、商品可见性继承分类可见性（下架分类中的商品从列表 / 详情 / 筛选 / `productCount` / `summary` 全部消失，后台仍可见，分类改回上架即恢复）、
分页与参数收敛（`pageSize=-5` / `2.9` / `abc` 回落 10，`>50` 收敛 50，`page=2.9` 收敛 1）、
排序（含同 sort + 同 `createdAt` 时按 id 的稳定次级排序）、分类筛选与 `productCount`、
价格/分（`priceCny` ↔ `priceFen`）、划线价抑制、`inStock` 派生、
下架商品详情 404、后台写接口 401（无令牌/伪造令牌都不会写入）、
商品与分类 CRUD、占用中分类不可删。

`npm run test:shop-order` 同样起真实 `server.mjs`，覆盖订单链路：
金额服务端自算（前端传 `totalFen=1` 不生效）、行小计双口径（`lineFen` + `lineCny`）、未登录 / 伪造令牌、
下架商品、不存在商品、**所属分类已下架的商品**、库存不足、空车、地址缺失都不下单且不扣库存、
**数量必须是正整数**（`1.9` / `2.5` / `"2abc"` / `"1.9"` / `true` / `null` 全 422 且不扣库存，`"3"` 按 3 件成交）、
**「最多 20 种」按合并后的种类判**（21 行/2 种 → 201 合并为 11+10；21 种 → `SHOP_ORDER_TOO_MANY_ITEMS`；120 行 → `SHOP_ORDER_TOO_MANY_LINES`）、
**库存 1 件 + 5 单并发只成功 1 单**、取消回补库存且不二次回补、
只能看自己的订单（别人的 404）、后台鉴权、后台列表的状态 / 时间 / 订单号 / 手机号筛选与分页（含非法 `pageSize` 回落）、
状态流转顺序校验、后台备注留痕。

两个脚本启动前会检查仓库根目录的 `node_modules`：缺失时直接提示「请先 `npm install`」并以非 0 退出，
不再只剩下看不出原因的 `server not ready`（脚本不会自动安装依赖，也不会提交 `node_modules`）。
