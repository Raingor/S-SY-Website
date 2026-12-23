# SY 商品 SKU / 店铺配置验收报告

可访问的可视化报告：http://127.0.0.1:3425/a/5ex75idz3es7jmwrscphtzdo6a/ （本机私有 Artifact，非生产页面）。

日期：2026-12-14。起点 feat/shop 的 3967b77；交付分支 codync/sy-sku。未合并、未 push、未部署、未改 main、未改父仓 update-log、未改小程序仓。

## 目标与实际结果

完成本批指定的 SKU、badge、人工展示销量、shopProfile 后台与公开接口；有 SKU 的订单强制选规格，按对应价格计费和库存桶扣减/回补。旧商品 skus=[] 继续按基础价与库存下单。
已先核对 diagnostics/shop-e2e/REPORT.md 全部字段缺口（实际在第三节）及设计稿四张 screens/*.svg；本批按派单明确形状冻结，没有把全部设计稿缺口视作本次获准范围。

后台实际文件为 src/admin-vue/AdminApp.vue，仓库没有 brief 中所称 App.vue。沿用原商品管理页，新增 ShopSkuEditor 子组件、badge 选择、展示销量，以及商品列表上的「店铺与服务配置」对话框。没有新建独立后台。

## 冻结契约与上下游

唯一依据：docs/shop-commerce.md，v2，冻结于2026-12-14。

- specs 仍为对象，specSchema 数组是唯一维度显示顺序；服务端按 schema 构造，后台按 schema 渲染。订单额外保存 specSchema 快照以保持历史显示顺序。
- badge 仅空/hot/classic/gift；salesCount 是人工展示值，订单不自动累加或回冲。
- 有SKU必须传skuId，缺失422 SHOP_SKU_REQUIRED；错误或不属于商品422 SHOP_SKU_NOT_FOUND；无SKU兼容旧调用。
- 组合键(productId,skuId)合并数量，不能按productId合并不同SKU；补齐 lineFen、lineCny 双口径持久化快照。
- 列表/详情新增priceFromFen（全部SKU最低价，含缺货SKU）、inStock（任一SKU有货），价格排序同步使用起价。基础stock不冒充SKU总库存。
- 店铺新增公开GET /api/miniprogram/shop/profile，响应{profile}；后台GET/PATCH /api/admin/shop-profile，响应单对象，读写都需管理员身份。
- 为让 shippingFeeCny 真正参与结算，新增 feeBreakdown 与 shopSnapshot：固定每单运费，免邮/自提为0；discount固定0；total=payable=goods+shipping。客户端金额/折扣全部忽略。配置变化不会改旧单。
- 原来数量1.9会截断为1的问题在本批修正为422；20上限明确为合并前20行。分类下架不级联商品、分页负数收敛1等既有行为仅如实写进契约，没有额外扩大业务改造。

**购物车批次按契约第1、2、3、5、6、8节实施；礼遇卡批次按第1、3、5.1、5.2、7、8节扩展。** 第9节列明专属接入要求；改形状须先同步契约，不可只改实现。

gift角标不是礼盒类型，giftNote不是礼遇卡权益。礼遇卡如影响discount必须另行明确服务端计算来源。

## 测试证据与退出码

最终执行链：npm run test:shop-api && npm run test:shop-order && npm run test:shop-sku && npm run build && node --check server.mjs && git diff --check，整体真实exit=0；因此每个串行命令均exit=0。无跳过、无吞掉断言。

| 命令 | exit | 实际证据 |
| --- | --- | --- |
| npm run test:shop-api | 0 | 原商品/分类API完整脚本PASS |
| npm run test:shop-order | 0 | 原订单完整脚本PASS；原库存1件5并发仅1单成功 |
| npm run test:shop-sku | 0 | 10组、75个真实HTTP业务请求；见evidence.json |
| npm run build | 0 | Vite构建2133模块，产出单文件管理bundle |
| node --check server.mjs | 0 | 服务端语法通过 |
| node --check scripts/test-shop-sku.mjs | 0 | 新验收脚本语法通过 |
| git diff --check | 0 | 无空白错误 |

SKU脚本的真实HTTP验收包括：

1. 管理员新建2个SKU→增加第3个→改价格/库存并移除第3个→直接读临时JSON持久化核对；商品、规格图片走既有upload-image，返回storage=local，实际GET图片200。
2. 不同SKU 10.11元和25.50元，前者2件、后者2件，合计71.22元；前端伪造价忽略；相同SKU合并、不同SKU保留两行。
3. SKU不存在/属其他商品、缺SKU、库存不足、数量小数均422；非法角标/销量/schema/重复SKU ID/组合/价库存均拒绝。
4. priceFromFen=1011、基础库存999也不能为缺货SKU兜底；全部SKU无货时inStock=false；公开列表、详情与价格排序一致。
5. 两个SKU各库存1，8个请求并发，**201×2、422库存不足×6**，两个SKU均归零；4个并发取消只有1个200，仅回补对应桶1件。
6. 引用中的SKU删除/改规格、整商品删除被阻止，调价不会改历史订单。订单skuId、skuName、specs、specSchema、lineCny真实落盘。
7. 旧商品省略skuId继续下单；旧订单缺新增字段时兼容回读。shopProfile鉴权读写、公开读取、免邮/固定12.5元运费/自提、订单店名与费用快照均验证。
8. 临时实例重复启动验证归一化幂等与时间戳不漂移，最后再启验证商品/SKU/配置持久化；仓库seed SHA256前后相同。

本批采用任务允许的真实HTTP后台验收，未声明浏览器鼠标操作或视觉验收已完成。前端由生产构建验证编译；没有伪造浏览器截图。

## 数据兼容与隔离

normalizeShopProduct 扩展既有 start() 归一化，补空badge、0展示销量、空schema/SKU并派生聚合；normalizeShopProfile在同一启动路径补配置。历史createdAt/updatedAt不变。运行时沿既有saveData持久化；SY_SKIP_STARTUP_SAVE=1仅内存补齐。仓库seed文件未编辑，无数据库schema迁移。

验收使用mkdtemp内复制服务端、合成fixture、SY_STORAGE=json、白名单env与合成mpv1买家令牌，不是微信OAuth或线上MariaDB。新增脚本finally等待进程退出并移除临时目录。无后台常驻任务启动。
本机没有给验收注入OSS凭据，上传如实走local；不宣称已验OSS。实际运营仍按项目规则配OSS。

## 改动文件

| 文件 | 改动 |
| --- | --- |
| server.mjs | SKU校验/归一化/聚合、profile接口、SKU下单和快照、费用结构、库存桶/引用保护与共享串行锁 |
| src/admin-vue/AdminApp.vue | 沿原后台接入SKU组件、badge/销量及店铺配置对话框 |
| src/admin-vue/ShopSkuEditor.vue | 维度选项/顺序、SKU增删改、各SKU价格库存图 |
| scripts/test-shop-sku.mjs | 独立合成真实HTTP验收与自动清理 |
| package.json | 新增test:shop-sku，不改原两脚本 |
| docs/shop-commerce.md | 唯一v2契约，字段表/枚举/错误码/库存/上下游章节 |
| index.html、dist/index.html | 由npm run build产生的两个已跟踪bundle；未手工编辑 |
| diagnostics/shop-sku/evidence.json | 75请求、10组结果、并发计数及隔离边界 |
| diagnostics/shop-sku/REPORT.md、report.html | 本报告及可视化报告 |

## 未做、风险与后续

- 未做服务端购物车、收藏、礼遇卡/礼盒类型、支付、退款、物流、优惠券、评分评价、地址簿；未改小程序仓。
- 指定profile中没有独立banner/CTA、品牌英文/口号、商品「品牌礼盒」胶囊和包装说明字段，本批没有擅自加进冻结形状。这些设计稿差异仍在，不能宣称C选项的所有批次全部完成。
- 扣减/取消保护边界为单Node进程。多实例需数据库事务/原子扣减；本批不改变全站saveData写失败缓存回滚、MariaDB saveQueue故障恢复等原有行为，未做故障注入。
- 手工编辑库存是绝对盘点值，旧表单保存可覆盖运营在另一客户端的盘点；未加乐观版本锁。订单并发库存用例不代表人工持续加库存的实物保证。
- 下单时使用实时服务端价；还没有价格变化确认或报价锁定协议；购物车批次必须提示并处理重验失败。
- 列表按要求包含完整schema/SKU，最多100SKU/商品，未来如要拆列表字段须另升契约。
- UI未做真实浏览器视觉检查；HTTP覆盖不能替代最终视觉认可。商品素材数量、品牌授权与实际承诺未在本批核实。
- 未push、未部署、未合并；main仍不动。主聊天后续可把本分支提交合到feat/shop，接续两批。没有可见线上新版入口；验收报告以Artifact提供访问链接。
