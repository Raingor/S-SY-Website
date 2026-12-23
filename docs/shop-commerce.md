# 商品售卖唯一契约（SKU / 店铺配置 / 购物车与收藏 / 礼盒与祝福 v4）

冻结日期：2026-12-15。本文件是商城字段与接口的唯一依据。
本批在 v3 上扩展订单级礼盒与祝福卡，保留 SKU、店铺配置、购物车、收藏及费用快照。
状态仍为线下确认订单，不接支付。本次未部署，线上行为不因文档冻结而自动改变。

## 1. 通用约定与兼容

- 后台入口：/manage-9f3k7 → 商品与售卖 → 商品管理；新增「店铺与服务配置」按钮。Vue 2 实际入口为 src/admin-vue/AdminApp.vue（仓库没有 App.vue）。
- 公开 GET 无需登录；统一 Cache-Control: no-store。商品只按自身 status=published 公开。分类下架仅隐藏分类 tab、不自动改商品 status 或从公开商品列表移除；但购物车加购、选中和最终下单会拒绝所属分类已下架的商品，使用 SHOP_PRODUCT_NOT_FOUND。
- 后台接口需 Authorization: Bearer <admin token>；缺失/伪造均 401，响应 {error:"未授权，请先登录后台"}，没有业务 code。
- 下单/我的订单/购物车/收藏需小程序 Bearer mpv1 token；缺失/无效统一 401 MINIPROGRAM_LOGIN_REQUIRED。
- 金额源为元字段，由服务端四舍五入到分；所有计算用整数分，输出元=分/100。客户端提交派生金额无效。
- 图片提交使用 HTTPS/HTTP URL 或 images/file.webp、./images/file.webp（同现有商品通道）；/images/file.webp 不是商品字段的入库格式。上传响应含 path、url、storage；存 path，公开接口统一用既有优化器转换为 ./images/... 或绝对 OSS URL。无图片 SKU 用空字符串，由客户端回退商品封面。
- 价格/库存聚合规则、SKU 必填规则是 v2 有意变更，后续批次不得改回「有 SKU 也用商品总库存」。

## 2. 商品与规格（购物车必须遵守）

### 2.1 商品 shopProducts[] 字段

| 字段 | 类型 / 默认 | 含义 |
| --- | --- | --- |

| id | string | 新建允许指定，缺省服务端生成；PATCH 不可改 ID |
| title | string | 必填，保存最多 120 字 |
| subtitle | string / 空 | 卡片副标题，最多 200 字 |
| priceCny / priceFen | number | 基础售价元/派生分；0–1000000 元。即使有 SKU 也保留基础价，禁止用它为 SKU 订单计价 |
| originalPriceCny / originalPriceFen | number 或 null | 划线价，只有大于对应售价才保留；公开接口同时返回分 |
| images / coverImage | string[] / string | 最多 9 张去重主图，至少一张；封面=第一张 |
| categoryId | string / 空 | 分类关联；空归入全部 |
| stock | integer / 0 | 基础库存桶。无 SKU 才用于销售；有 SKU 时保留原值，不等于 SKU 库存之和 |
| badge | enum / 空 | 仅空字符串、hot（热卖）、classic（经典）、gift（礼遇）。单个角标，非 tags 数组 |
| salesCount | integer / 0 | 0–1000000000，人工维护的展示销量，可渲染「已售 N+」；不是成交统计，创建/取消订单均不修改 |
| specSchema | object[] / [] | 见 2.2，唯一规格显示顺序 |
| skus | object[] / [] | 见 2.3，实际可售组合，不自动生成笛卡尔积 |
| priceFromFen | integer | 任意 SKU 最低价，含缺货 SKU；无 SKU 时等于基础 priceFen。列表、详情均返回 |
| inStock | boolean | 有 SKU：任一个 SKU.stock>0；无 SKU：基础 stock>0 |
| detailSections | {image,html}[] / [] | 最多 40 块，空白块丢弃；公开 HTML 经现有富文本净化 |
| detailHtml | string | 公开接口合并详情块 HTML |
| status | published / unpublished | 默认下架 |
| sort | number / 0 | 数字小的先展示 |
| createdAt / updatedAt | ISO string | 新建/编辑由服务端维护，启动归一化保留原时间 |

基础价/库存必须保留是为旧消费者兼容，不是 SKU 商品的备用销售通道。卡片以 priceFromFen 展示起价，选定 SKU 后使用该 SKU 的 priceFen。

### 2.2 specSchema 的顺序与约束

形状：[{name:"表带",options:["金色钢带","银色钢带"]},{name:"表盘",options:["孔雀石表盘","白色表盘"]}]。
数组顺序是唯一显示顺序，options 顺序是选择器选项顺序。最多 6 个维度、每维度 1–30 个选项；维度名与值为去除首尾空白后不超过 40 字的非空字符串；同名维度/同维度重复值禁止，维度名禁用 __proto__、constructor、prototype。

specs 保持对象 {"表带":"金色钢带","表盘":"孔雀石表盘"}。服务端按 specSchema 顺序构造；客户端必须遍历 specSchema 映射 specs[name]，不可依赖 JSON 对象键顺序（数字形式键在 JS 中尤其不能依赖）。
无 SKU 时可先保留 schema 草稿；skus 非空必须有 schema，每 SKU 恰好覆盖全部维度，不接受额外键、缺维度或非选项值。

### 2.3 skus[] 字段

| 字段 | 类型 | 约束 |
| --- | --- | --- |

| id | string | 必填，商品内唯一；1–100 位字母数字、下划线或横线；编辑时保留稳定 ID。不同商品可用同一个 SKU ID |
| name | string | 必填，≤120 字；用于订单快照；组合描述可为「金色钢带 / 孔雀石表盘」 |
| specs | object | 按 2.2；同一商品内规格组合唯一，名称可以自定义 |
| priceCny / priceFen | number | 元必填，0–1000000；分服务端派生，忽略提交的分 |
| originalPriceCny / originalPriceFen | number 或 null | 划线元价选填，只有大于 SKU 售价才保留，分派生 |
| stock | integer | 必填，0–1000000000；每 SKU 独立扣减/回补 |
| image | string / 空 | 图片地址；公开同商品图片转换 |

最多 100 个 SKU。后台 POST/PATCH 对合并后的完整对象校验；skus/specSchema 为整数组替换，未传字段保留。删除 SKU 用 PATCH 提交剩余数组，清空用 []。空或非法维度、重复 ID/组合、负库存/小数库存、非法金额不静默修正，而是 422。
SKU 仍被 pending_confirm/confirmed 订单引用时，不能删除、改 ID 或改变 specs；返回 SHOP_SKU_IN_USE。可修改名称/售价/图片，也可有意调整绝对库存。整个商品删除受同一保护。已完成/已取消等无需回补订单只保留快照，不阻止删除。


## 3. 店铺 shopProfile（购物车与礼遇卡共用）

存储在根对象 shopProfile，独立于旅行站 settings、home、homeBanners。

| 字段 | 类型 / 默认 | 约束 / 语义 |
| --- | --- | --- |

| name | string / 空 | ≤120 字，店铺名；不从旅行站站名继承 |
| logo | string / 空 | 商品图片同通道格式 |
| announcement | string / 空 | ≤500 字，店铺公告 |
| followerCount | integer / 0 | 0–1000000000，人工展示数，无关注功能 |
| servicePhone | string / 空 | ≤40 字，公开客服电话 |
| serviceWechat | string / 空 | ≤80 字，公开客服微信 |
| promises | string[3] / ["","",""] | 恰好三条，每条≤100字；运营可填品牌直营/正品保障/顺丰包邮；允许空以兼容未配置状态 |
| shippingLabel | string / 顺丰快递 | ≤80 字，配送承运说明，不关联物流查询 |
| shippingNote | string / 预计 48 小时内发出 | ≤200 字，发货展示说明 |
| freeShipping | boolean / true | true：快递固定免运费 |
| shippingFeeCny | number / 0 | 0–1000000 元，保留配置；仅 express 且 freeShipping=false 时收取每单固定费用；pickup 永远 0 |

默认空店名、空承诺，不注入设计稿品牌/销量等运营数据。配送两个默认值按本批指定；不代表已核验实际服务承诺。
GET /api/miniprogram/shop/profile → 200 `{profile:{...上述全字段},giftOptions:{boxTypes:[{type:"standard",label:"标准礼盒"}],cardEnabled:true,noteMaxLength:200}}`，匿名公开。giftOptions 是服务端只读能力，与 profile 同级，不入店铺配置或后台 PATCH。仅采用正式设计稿 screens/04-确认订单.svg 的订单选项，商品行「经典礼盒」仍按该商品的规格处理。
GET /api/admin/shop-profile → 200 单对象（原入库图片路径）；PATCH 同路径合并局部更新并返回单对象。POST/DELETE 等 405；读写均需后台鉴权。
后台字段类型严格校验，不把字符串 false 当布尔值。配置属于公开内容，请勿填秘密。

## 4. 公开与后台商品接口


| 方法 | 路径 | 响应 |
| --- | --- | --- |
| GET | /api/miniprogram/shop/products | {items,total,page,pageSize,sort,categoryId,hasMore} |
| GET | /api/miniprogram/shop/products/:id | {product}；不存在/下架 404 SHOP_PRODUCT_NOT_FOUND |
| GET | /api/miniprogram/shop/categories | {items:[{id,name,sort,productCount}]}，仅已发布分类 |
| GET | /api/miniprogram/shop/summary | {productCount,categoryCount,categories}；店铺内容另取 profile |
| GET | /api/admin/shop-products | 全部商品数组，含未发布，按 sort 升序 |
| POST | /api/admin/shop-products | 完整新建，201 单对象；ID 冲突 409 DUPLICATE_ID |
| PATCH | /api/admin/shop-products/:id | 局部合并，200 单对象；SKU/schema 提交时整数组替换 |
| DELETE | /api/admin/shop-products/:id | 成功 204；仍可取消订单占用时 422 SHOP_SKU_IN_USE |
| GET/POST/PATCH/DELETE | /api/admin/shop-categories[/:id] | 沿用分类 CRUD，见下 |

列表分页保留既有实现：page 缺省 1；pageSize 缺省 10、最大50；0/非数字回落10，负数收敛1，小数截断。sort：recommend（sort 升序、同权重创建时间倒序）、newest、price-asc、price-desc；非法值回落 recommend。价格排序改用 priceFromFen。categoryId 精确匹配；全部/分类筛选都仍可包含已下架分类的已上架商品。
列表与详情商品字段一致，均含 badge、salesCount、skus、specSchema、priceFromFen、inStock。公开列表保留详情块兼容旧客户端；100 SKU 的最大商品可能较大，后续不能默默裁掉字段，若要瘦身另升契约。

分类字段：id、name（必填≤40字、不可同名）、sort、status、createdAt、updatedAt。后台 GET 返回数组；POST 201；PATCH 200；DELETE 204；仍被商品引用 409 SHOP_CATEGORY_IN_USE。商品 categoryId 保留原有行为：不验证分类存在，也不级联上下架。

## 5. 下单与快照（两后续批次必读）

POST /api/miniprogram/shop/orders，需要买家令牌。
请求：{items:[{productId,skuId?,quantity}],address:{name,phone,province,city,district,detail},delivery:"express",giftBoxType?:"standard",giftCard?:true,giftNote:"",remark:""}。礼盒和卡片均可省略，详见 5.3。

- items 非空，合并前最多20行（纠正文档原「20种」），每行 quantity 转数字后必须为1–99整数，小数拒绝；相同 (productId,skuId) 合并，合并后每组合也最多99件。
- productId 关联已上架商品且所属分类未下架；分类下架时商品仍可按其 status 出现在公开列表，但加购/选中/下单均拒绝，返回 422 SHOP_PRODUCT_NOT_FOUND。有 SKU 商品缺 skuId → 422 SHOP_SKU_REQUIRED，传错误/其他商品 SKU → 422 SHOP_SKU_NOT_FOUND。
- 仅 skus=[] 的老商品可以省略 skuId，取基础售价和库存。给老商品传虚构 skuId 也拒绝。
- SKU 按所属商品查找，不跨商品匹配；客户端价格、库存、specs、name、运费、优惠和总额均不被信任。
- 姓名、有效电话、详细地址必填；姓名最多40字，电话去掉空格/标点后匹配 ^\+?\d{6,20}$，详细地址最多200字；省市区各40字选填。长文本与此前一致截断保存。
- delivery 仅 express/pickup；缺省/非法回落 express。giftNote 最多200字，remark 最多500字。当前仍是一次性地址快照，无地址簿。
- 库存/身份/商品校验失败不生成订单、不扣任何行库存。成功201 {order:{...}}；读取自己的订单200，其他买家或不存在404 SHOP_ORDER_NOT_FOUND。

### 5.1 订单 items[] 快照


| 字段 | 语义 |
| --- | --- |
| productId / title / coverImage | 商品身份与下单时标题；SKU 有图片优先用 SKU 图，否则商品封面 |
| skuId / skuName | 对应 SKU 身份与下单名称；老商品均空字符串 |
| specs | 选定规格对象快照，老商品 {} |
| specSchema | 下单时完整规格 schema 快照，老商品 []；订单显示顺序用此快照，不用当前商品 schema |
| priceFen / priceCny | SKU 当前售价（或老商品基础价），整数分/对应元 |
| quantity | 合并后的整数数量 |
| lineFen / lineCny | priceFen*quantity / 对应元，两字段均入库及返回 |
| originalPriceFen | 对应 SKU 划线价分（或老商品基础划线价），无则 null |

商品之后调价/改名称/改 schema，不修改历史快照。历史订单缺少新增字段时公开映射补 skuId/skuName 空、specs={}、specSchema=[]、lineCny=lineFen/100，无需重写原历史订单。

### 5.2 店铺与费用快照

订单新增 shopSnapshot:{name,shippingLabel,shippingNote,freeShipping}，均来自下单时 profile；旧订单为 null（不可用今天店名伪造历史）。
订单新增 feeBreakdown:{goodsFen,goodsCny,shippingFen,shippingCny,discountFen,discountCny,payableFen,payableCny}。

- goodsFen = 所有 lineFen 总和。
- shippingFen = express 且 freeShipping=false 时 Math.round(shippingFeeCny*100)，其他情况0。
- discountFen = 0，为费用结构保留，不接受客户端折扣，本批未实现店铺优惠/优惠券。
- payableFen = goodsFen+shippingFen-discountFen。
- totalFen/totalCny = 应付合计，与 payable 字段相等；不再保证等于商品金额（新增非免邮配置时有所不同）。
- originalTotalFen/originalTotalCny 仍是商品划线金额合计，不含运费；没有划线价的行按售价算。
- 旧订单没有 feeBreakdown 时回读派生 goods=payable=旧total，shipping=discount=0，符合旧接口没有运费的事实；不写回历史。

店铺或运费改配置不会更改已入库订单。前端下单前取 profile 作预览，提交后以服务端订单快照为准；本批没有报价确认/价格锁定 API，尚无价格变动确认握手。

### 5.3 礼盒与祝福卡快照及小程序接入

确认订单时读取第 3 节 `giftOptions`，没有该字段的旧服务端只用原有 `giftNote`。按返回顺序展示可选礼盒，卡片开关按 `cardEnabled` 展示。提交时只在订单根对象附加选项，例如 `{"giftBoxType":"standard","giftCard":true,"giftNote":"祝你生日快乐"}`。整单共用，独立于商品行、SKU、购物车与 `remark`。不加价、不折扣、不预存余额，201 仍为待确认、线下付款。

| 输入 | 保存与读取 |
| --- | --- |
| `giftBoxType` 可选字符串 | 精确匹配 `standard`，服务端保存 `giftBoxType` 和 `giftBoxLabel`（标准礼盒）。省略或 `""` 表示未指定，两个字段均为空串。客户端标签、费用和快照无效。 |
| `giftCard` 可选布尔值 | `true` 请求附卡，赠言可空。`false` 明确不附卡，须先清空赠言。未传则返回 `null`（未指定），不从赠言推断。可独立选卡或礼盒。 |
| `giftNote` 可选字符串 | 省略为空串，去首尾空白，保留内部换行，按纯文本展示。传任一新字段时超过 200 个 Unicode 码点拒绝，避免卡片文字被截断。仅旧字段的请求保留原先截取前 200 字的兼容行为。 |

显式 `null` 不作为省略处理。失败按第 8 节提示修改，不生成订单或扣库存。订单列表与详情用服务端保存的标签、卡片状态及赠言，不按现行选项回填。历史订单缺失字段时映射为空串、空串、`null`，保留原赠言，不重写历史。重下单时不要回传 `null`，未指定的字段直接省略。小程序使用文本控件渲染，勿按 HTML 解释。

## 6. 库存、并发与归一化

- 无 SKU：扣/回补 product.stock；有 SKU：扣/回补 product.skus[skuId].stock。只按 item.skuId 选库存桶，不可将 SKU 数量加到基础库存。
- 下单、取消、购物车/收藏写入、后台商品/分类/配置操作进入同一 withShopOrderLock Promise 链。库存写入前在锁内重新读取当前商品；同 Node 进程内校验→扣减→写订单串行，两个 SKU 不相互挤占，购物车/收藏整 payload 写入不互相覆盖。后台手工库存为绝对盘点数，运营主动加库存不属于超卖保护的外部库存保证。
- 取消只允许 pending_confirm/confirmed，回补原桶一次；状态机锁内重验，因此并发重复取消只成功一次。SKU 删除/规格身份变更的引用保护见2.3。
- 跨进程/多实例不保证：当前数据缓存+整个 payload 落库，不是数据库 SKU 行锁；上多实例前必须换数据库原子扣减/事务。
- 存储系统保留原 saveData 行为；本批未改造全站持久化失败回滚或 MariaDB saveQueue 失败恢复，不把 HTTP 用例当故障注入验收。
- server.mjs/start() 既有商品启动归一化 normalizeShopProduct 扩展补 badge=''、salesCount=0、skus=[]、specSchema=[]，派生 priceFromFen/inStock；normalizeShopProfile 补店铺默认值；缺 shopProducts/shopCarts/shopFavorites 集合补[]。购物车与收藏保存为根 payload 数组，不更改数据库表结构。保留历史 createdAt/updatedAt，不编辑仓库 seed。
- 对历史无 SKU 结构无需离线迁移。重复启动归一化幂等；按照既有启动逻辑持久化运行中的 JSON/MariaDB payload（SY_SKIP_STARTUP_SAVE=1 时仅内存补齐），不导入测试 fixture、不更改数据库表结构。

## 7. 订单查询、后台状态与鉴权

订单创建、买家与后台列表/详情、后台状态变更回包均包含第 5.3 节的四个订单根字段。后台只读回显，PATCH 不修改礼盒、卡片、赠言。

订单根字段保留：id、orderNo（SO+14位日期+4随机数，冲突耗尽后有随机后缀兜底）、userId/openid（openid仅存储不公开）、items、金额字段、address、delivery/deliveryLabel、giftNote、remark、status/statusLabel、statusHistory、adminRemarks、cancelledAt/cancelReason、createdAt/updatedAt。

- GET /api/miniprogram/shop/orders?page=1&pageSize=10&status=pending_confirm → {items,total,page,pageSize,status,hasMore}，仅当前用户，创建时间倒序；pageSize上限50，非法status按全部。
- GET /api/miniprogram/shop/orders/:id → {order}，别人订单404，同不存在。
- GET /api/admin/shop-orders → {items,total,page,pageSize,status,q,counts,hasMore}；pageSize默认20、上限100。
- 后台筛选 status、q（订单号/收货姓名电话/账号电话昵称）、from/to（创建时间；仅日期to取当天结束）。counts 是全量状态计数，不受筛选影响。
- GET /api/admin/shop-orders/:id → 单对象，额外 buyer:{id,nickname,phone,phoneMasked}、adminRemarks、adminNote、allowedNextStatuses；后台有完整电话权限，公开接口无 adminRemarks。
- PATCH 同路径 {status?,adminNote?}，200 单对象。状态与备注均缺失返回422 SHOP_ORDER_NOTHING_TO_UPDATE；备注最多500字。

状态：pending_confirm → confirmed → shipped → completed；pending_confirm、confirmed 可转 cancelled；completed/cancelled 终态；重复或跳步422 SHOP_ORDER_STATUS_INVALID，附 allowedNextStatuses。
每次状态变更追加 statusHistory（status,at,actorType,actorId,actorName,note）。只写 adminNote 也追加历史，note 前缀后台备注，并保存 adminRemarks。取消理由使用该次备注。
买家暂时不能自行取消/改地址，没有支付、退款或运单查询。

## 8. 完整错误码

业务错误形状 {code,error,...}；下列未特别标记均 HTTP422。

| code | 触发 / 附加信息 |
| --- | --- |
| SHOP_BADGE_INVALID | badge 非四个允许枚举（包括显式null） |
| SHOP_SALES_COUNT_INVALID | 展示销量非范围内整数 |
| SHOP_SPEC_SCHEMA_INVALID | schema非数组/超限、维度或选项非法、有SKU无schema |
| SHOP_SKU_INVALID | skus非数组/超100、SKU ID无效或重复、名称/金额/库存/图片非法 |
| SHOP_SKU_SPECS_INVALID | specs形状、维度或选项不符、规格组合重复 |
| SHOP_SKU_IN_USE | 删除商品或删除/更换仍可取消订单引用的SKU规格身份 |
| SHOP_SKU_REQUIRED | SKU商品漏传skuId；附productId |
| SHOP_SKU_NOT_FOUND | skuId不存在或不属于该商品（同一响应，不跨商品泄露）；附productId、skuId |
| SHOP_PROFILE_INVALID | 店铺配置字段类型/长度/范围/三条承诺不符 |
| INVALID_SHOP_PRODUCT | 标题/基础售价/主图基本校验失败 |
| INVALID_SHOP_CATEGORY | 分类缺名称/重复 |
| DUPLICATE_ID | HTTP409，新建ID冲突 |
| SHOP_CATEGORY_IN_USE | HTTP409，分类仍被商品引用 |
| SHOP_GIFT_BOX_INVALID | giftBoxType 类型错误或非允许值 |
| SHOP_GIFT_CARD_INVALID | giftCard 非布尔，或明确不附卡却有非空赠言 |
| SHOP_GIFT_NOTE_INVALID | giftNote 非字符串，或使用新字段时赠言超限 |
| SHOP_ORDER_EMPTY | 空items |
| SHOP_ORDER_TOO_MANY_ITEMS | 合并前超过20行 |
| SHOP_ORDER_INVALID_ITEM | 缺productId |
| SHOP_ORDER_INVALID_QUANTITY | 数量非1–99整数，或同商品SKU合并超99 |
| SHOP_ORDER_INVALID_ADDRESS | 姓名/电话/详细地址不符 |
| SHOP_CART_INVALID_ITEM | 购物车操作缺失或提供非法productId/SKU ID |
| SHOP_CART_INVALID_QUANTITY | 购物车数量非1–99整数，或同组合加购后超99 |
| SHOP_CART_INVALID_SELECTION | selected 不是布尔值 |
| SHOP_CART_NOTHING_TO_UPDATE | PATCH未提供quantity或selected |
| SHOP_CART_ITEM_NOT_FOUND | HTTP404，当前用户购物车中没有该(productId,skuId)行 |
| SHOP_FAVORITE_INVALID_PRODUCT | 收藏请求缺少有效productId |
| SHOP_PRODUCT_NOT_FOUND | 下单422、购物车增改422、收藏新增422；详情404。商品不存在/下架或所属分类已下架，附productId（下单可定位时） |
| SHOP_PRODUCT_PRICE_UNAVAILABLE | 对应基础或SKU售价无法计价，附productId |
| SHOP_ORDER_STOCK_INSUFFICIENT | 对应库存桶不足；附productId、available；SKU分支另附skuId |
| SHOP_ORDER_NOT_FOUND | HTTP404，订单不存在/非本人 |
| SHOP_ORDER_STATUS_INVALID | 非法流转，附allowedNextStatuses |
| SHOP_ORDER_NOTHING_TO_UPDATE | 后台更新未给状态/备注 |
| MINIPROGRAM_LOGIN_REQUIRED | HTTP401，买家令牌无效或缺失 |
| OSS_PUBLIC_IMAGE_SYNC_FAILED | HTTP502，配置OSS但同步失败，不自动回退成本地长期保存 |

后台商品单条不存在仍为404 {error:"not found"}；未实现方法405 {error:"method not allowed"}。后台商品GET保持原列表行为，不另承诺单品GET路由。schema/skus多处同时非法时仅报告首个错误。

## 9. 后续批次接入冻结点

**购物车 + 收藏已在本分支按第1、2、3、5、6、8节实现并以隔离 HTTP 验证**：购物车身份键为(productId,skuId)，禁止仅按productId合并；SKU商品必须选择完整规格，不在加购时扣库存；列表、详情、购物车和订单金额均来自服务端当前商品/SKU记录，订单提交时再次重验；收藏按productId去重，不将展示salesCount/followerCount写成实时关系计数。商品删除/下架、所属分类下架、SKU消失会保留购物车行并标明不可用状态；增改量与下单返回对应422，不吞掉原因。运费与优惠的费用口径沿用第5.2节，不把购物车商品小计称为订单应付金额。

购物车数量和订单数量均接受 JSON number 或可转为整数的非空数字字符串，限定 1–99；拒绝 boolean、null、空字符串、小数与超范围值。

**礼盒与祝福卡按第 5.3 节接入**：现有badge=gift只是角标，giftNote只是200字文本，都不是礼遇卡权益/余额/礼盒规格。新增礼遇实体/订单字段须另补契约和错误码，不能改写SKU specs、现有金额快照或状态机来冒充支付；保留服务端计价与库存边界。涉及折扣时须明确修改discountFen的来源与校验，不能接收客户端数值。

冻结结构如需变动，先更新本文对应节和验收，再通知上下游，不能仅改实现。

## 10. 购物车与收藏接口

所有接口使用小程序 Bearer mpv1 令牌，只能读取/改动令牌对应用户的记录。每个请求都用最新的 shopProducts/shopCategories/SKU 数据计算当前价格和可购买状态；请求中的 priceCny、priceFen、lineFen、totalCny、totalFen、stock、specs 等派生字段不采信。

存储在根 payload：

- shopCarts: [{userId,items:[{productId,skuId,quantity,selected,createdAt,updatedAt}],updatedAt}]。每位用户有自己的购物车；SKU 身份键是 (productId,skuId)，老商品 skuId 保存为空字符串。
- shopFavorites: [{userId,productId,createdAt}]。同一用户+商品最多一行，不跨用户合并。

| 方法 | 路径 | 请求 | 响应 / 行为 |
| --- | --- | --- | --- |
| GET | /api/miniprogram/shop/cart | — | 200 {cart}；只返回当前用户 |
| POST | /api/miniprogram/shop/cart/items | {productId,skuId?,quantity} | 200 {cart}；对既有同组合数量递增，不超过99及当前库存；新行默认 selected=true |
| PATCH | /api/miniprogram/shop/cart/items | {productId,skuId?,quantity?,selected?} | 200 {cart}；quantity 是设置后的绝对数量，selected 必须是布尔值；至少提供一项 |
| DELETE | /api/miniprogram/shop/cart/items?productId=...&skuId=... | skuId 对老商品可省略 | 200 {cart}；只删指定组合。未找到返回404 SHOP_CART_ITEM_NOT_FOUND |
| PATCH | /api/miniprogram/shop/cart/selection | {selected:boolean} | 200 {cart}；全选 true 仅选当前可下单行，不可用行自动不选；false 全部取消 |
| GET | /api/miniprogram/shop/favorites | — | 200 {items,total}；只返回当前用户，新增时间倒序 |
| POST | /api/miniprogram/shop/favorites | {productId} | 200 {favorite}；同一商品重复新增幂等，不产生重复行；商品当前需已上架 |
| DELETE | /api/miniprogram/shop/favorites/:productId | — | 204；存在与否、重复删除均成功，不影响其他用户 |

购物车行响应：{productId,skuId,quantity,selected,createdAt,updatedAt,product,sku,unitPriceFen,unitPriceCny,lineFen,lineCny,stockAvailable,availability}。product/sku 对象只含当前展示所需字段；对应商品/规格已不存在或商品已下架时保留行，product/sku 可为 null，availability.available=false 并带 code/error。隐藏分类商品保持其已发布的公开列表语义，但 availability.available=false，code=SHOP_PRODUCT_NOT_FOUND。

cart 汇总字段：items、total、updatedAt、selectedLineCount、selectedQuantity、selectedUnavailableCount、selectedGoodsFen、selectedGoodsCny。商品金额只计算已选且当前可下单行；这是商品金额小计，不含运费或优惠，不是订单应付总额。若库存后来不足，保留购物车行并以 SHOP_ORDER_STOCK_INSUFFICIENT 标记，不扣库存；订单创建时再锁内校验库存并扣对应基础/SKU桶。

数量要求 1–99 整数；沿用下单接口的数字转换约定，数值字符串可转换，小数拒绝，不截断。SKU 商品漏 skuId 返回422 SHOP_SKU_REQUIRED，错误或属于其他商品的 skuId 返回422 SHOP_SKU_NOT_FOUND。购物车增改量和最终订单都要求商品已上架、所属分类已上架、SKU身份有效且请求数量不超过当前库存；库存不足不等于预留库存。

收藏返回 {productId,createdAt,product,available,canOrder,availabilityCode}。商品已下架/删除时保留 favorite 关系行，返回 product=null 与 SHOP_PRODUCT_NOT_FOUND；恢复上架后仍可显示。收藏只表达关系，不代表购买资格或库存预留；隐藏分类的已上架商品可以收藏，但 canOrder=false。

给 MpApp 的调用示例（价格只用于展示，不回传下单）：

```js
// 加购当前选定的服务端 SKU；身份和数量之外的金额字段即使误传也会被忽略。
await request('/api/miniprogram/shop/cart/items', {
  method: 'POST',
  data: { productId: 'p-123', skuId: 'sku-green', quantity: 1, priceFen: 1 },
})

const { cart } = await request('/api/miniprogram/shop/cart')
const items = cart.items
  .filter((line) => line.selected && line.availability.available)
  .map(({ productId, skuId, quantity }) => ({ productId, ...(skuId ? { skuId } : {}), quantity }))
// checkout 将 items 与地址/配送信息发给既有订单接口；不传客户端金额。
await request('/api/miniprogram/shop/orders', { method: 'POST', data: { items, address, delivery: 'express' } })
```

当前 API 没有购物车结算/支付状态，购物车不会自动预扣或删除商品；订单成功后客户端可按本契约删除已结算的对应购物车组合。运费和优惠仍只由既有订单接口计算。

## 11. 本批未做与验证

未做：储值礼遇卡、支付、退款、物流查询、优惠券、评分评价、地址簿、小程序页面/小程序仓修改。指定 profile 形状未增加独立 banner/CTA、品牌英文名/口号、商品「品牌礼盒」胶囊或包装说明字段；这些设计稿差异仍待后续裁定，不能把 gift 角标当礼盒类型。

v3 购物车与收藏验证使用隔离临时目录、SY_STORAGE=json、合成用户令牌和合成商品；不读取生产数据库/线上管理 API，不编辑仓库 seed。新增 `npm run test:shop-cart-favorites` 以真实 HTTP 覆盖认证与用户隔离、SKU 分行/当前价格和库存、严格数量、选中/删除、收藏去重、隐藏分类/下架商品/SKU 消失、旧商品、忽略客户端金额与服务重启持久化；原商品 API、订单与 SKU 测试以及 `npm run build`、服务端和测试脚本语法检查、`git diff --check` 全部通过，详见 `diagnostics/shop-cart-favorites/REPORT.md` 与 `evidence.json`。测试不编辑仓库 seed。单 Node 进程串行及 JSON 重启持久化有隔离 HTTP 证据；跨进程/多实例安全、真实微信 OAuth、生产 MariaDB、持久化失败故障注入及浏览器视觉未验证。

v4 礼盒与祝福卡通过 `npm run test:shop-gifts` 隔离 HTTP 验收。浏览器可选检查使用本地 Chrome 和已安装的 Playwright，构建后执行 `npm run test:shop-gifts -- --ui`。证据、复验步骤与未验项见 `diagnostics/shop-gifts/REPORT.md`。


业主指定的售价顺序 168/368/568/668 未落到商品：当前仓库正式 seed 没有 shopProducts/shopCategories，且没有找到获授权、可复现的正式商品名册及顺序；不得依据设计稿或合成 fixture 猜测。

## 附：P1 契约修复（与 v4 合并后仍生效）

- 商品可见性继承分类可见性：商品自身 `status=published` 且其 `categoryId` 为空或指向 `status=published` 的分类，才出现在公开列表、筛选、详情、`summary.productCount` 与 `categories[].productCount`；分类下架时其商品同时退出所有公开接口，详情返回 404 `SHOP_PRODUCT_NOT_FOUND`；下单同样拒绝，后台接口仍可管理。
- 分页参数收敛：`page` / `pageSize` 只接受整数文本；非整数（含小数、`abc`、空值）或小于 1 一律回落默认值（10 / 20），绝不做 `Math.trunc` 静默截断。
- 排序稳定：同 `createdAt`、同 `sort` 时按 `id` 升序兜底，避免分页边界出现或消失；价格排序按 SKU 的 `priceFromFen`。
- 下单数量：必须是正整数（`1.9`、`"1.9"`、`"2abc"`、`true`、`null` 均 422 `SHOP_ORDER_INVALID_QUANTITY` 并回带 `productId`），纯数字字符串如 `"3"` 合法。
- 订单上限：「种类」与「行数」分离——按 `productId + skuId` 合并后最多 20 种（`SHOP_ORDER_TOO_MANY_ITEMS`，文案含「20 种商品」），原始明细最多 100 行（`SHOP_ORDER_TOO_MANY_LINES`，文案含「100 行」）。
