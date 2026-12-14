# 商品售卖（小程序店铺）后台与只读接口契约

第一期范围：**后台维护 + 小程序只读接口**。不含在线支付、下单、购物车、库存扣减。
前台形态参考小红书店铺（店铺卡片 → 商品网格 → 商品详情），由小程序端另行实现。

- 后台入口：`/manage-9f3k7` → 侧栏「商品与售卖」
- 后台维护项：「商品管理」`shopProducts`、「商品分类」`shopCategories`
- 对外只读前缀：`/api/miniprogram/shop/...`
- 回归脚本：`npm run test:shop-api`（`scripts/test-shop-api.mjs`）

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
| `categoryId` | string | 关联 `shopCategories[].id`，可为空（小程序归入「全部」） |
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
| `status` | `'published' \| 'unpublished'` | 只有上架分类下发小程序 |
| `createdAt` / `updatedAt` | ISO string | 服务端维护 |

## 公开只读接口

所有接口 `GET`，无需登录，返回 `Cache-Control: no-store`。
**只返回 `status === 'published'` 的数据。** 图片字段：

- 上传到 OSS 的图片：原样返回绝对地址 `https://sy-mpapp.oss-cn-shenzhen.aliyuncs.com/...`
- 历史本地图片：返回相对路径 `./images/<name>`（可能已是 `.opt.webp`）

### 1. 商品列表

```
GET /api/miniprogram/shop/products?page=1&pageSize=10&categoryId=cat-perfume&sort=recommend
```

| 参数 | 缺省 | 说明 |
| --- | --- | --- |
| `page` | 1 | 最小 1；非法/小于 1 收敛为 1 |
| `pageSize` | 10 | 范围 1–50；0 或非法回落为 10；>50 收敛为 50 |
| `categoryId` | 空 | 精确匹配商品 `categoryId`；空表示全部 |
| `sort` | `recommend` | `recommend`（`sort` 升序，同权重按创建时间倒序）/ `newest` / `price-asc` / `price-desc`；其他值回落 `recommend` |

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

`total` 是**过滤后**（已上架、分类筛选之后）的条数，用于分页器；`hasMore` 便于上拉加载。

### 2. 商品详情

```
GET /api/miniprogram/shop/products/:id
```

- 已上架：`200 { "product": { …同上单条… } }`
- 下架或不存在：`404 { "code": "SHOP_PRODUCT_NOT_FOUND", "error": "商品不存在或已下架" }`（不回传草稿内容）

### 3. 分类列表

```
GET /api/miniprogram/shop/categories
```

```json
{ "items": [{ "id": "cat-perfume", "name": "香氛", "sort": 1, "productCount": 3 }] }
```

`productCount` 只统计**已上架**商品，便于小红书式「N 件商品」文案。

### 4. 店铺汇总（店铺卡片用）

```
GET /api/miniprogram/shop/summary
```

```json
{ "productCount": 1, "categoryCount": 0, "categories": [] }
```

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

## 尚未实现（第一期不做）

- 在线支付、下单、购物车、订单状态机
- 库存扣减 / 超卖控制（`stock` 仅供展示，需人工维护）
- 商品 SKU / 规格、优惠券叠加、运费
- 店铺级品牌信息（店名、Logo、公告）——当前成果只有商品与分类
- 小程序端页面

## 回归覆盖

`npm run test:shop-api` 使用真实 `server.mjs`（临时目录 + `SY_STORAGE=json`），覆盖：
上架过滤、分页与参数收敛、排序、分类筛选与 `productCount`、
价格/分（`priceCny` ↔ `priceFen`）、划线价抑制、`inStock` 派生、
下架商品详情 404、后台写接口 401（无令牌/伪造令牌都不会写入）、
商品与分类 CRUD、占用中分类不可删。
