// Real HTTP acceptance in an isolated synthetic JSON store; never writes repository seed.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cp, mkdir, mkdtemp, symlink, writeFile, readFile, rm } from 'node:fs/promises'
import { createHmac, createHash } from 'node:crypto'
import { once } from 'node:events'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { syntheticContentFixture } from './helpers/synthetic-content-fixture.mjs'

const root = resolve(new URL('..', import.meta.url).pathname)
const temp = await mkdtemp(join(tmpdir(), 'sy-shop-sku-'))
const seedPath = join(temp, 'seed/site-data.json')
const originalSeed = createHash('sha256').update(await readFile(join(root, 'seed/site-data.json'))).digest('hex')
const listener = net.createServer()
await new Promise(r => listener.listen(0, '127.0.0.1', r))
const port = listener.address().port
await new Promise(r => listener.close(r))
const base = 'http://127.0.0.1:' + port
const password = 'synthetic-sku-admin'
const secret = 'synthetic-sku-test-secret'
const fixture = syntheticContentFixture()
fixture.shopProducts = [{ id:'legacy', title:'旧商品', priceCny:12.34, stock:9, images:['images/legacy.webp'], status:'published', createdAt:'2026-01-01T00:00:00.000Z', updatedAt:'2026-01-01T00:00:00.000Z' }]
fixture.shopOrders = []
fixture.miniprogramUsers = [{ id:'sku-buyer', openid:'synthetic', nickname:'合成买家' }]
const payload = Buffer.from(JSON.stringify({sub:'sku-buyer',iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')
const buyer = 'mpv1.' + payload + '.' + createHmac('sha256',secret).update(payload).digest('base64url')
let server, token, requests = 0, log = ''
const checks = []
const pass = label => { checks.push(label); console.log('PASS '+label) }
async function stop(){if(!server || server.exitCode!==null)return;const exited=once(server,'exit');server.kill('SIGTERM');await exited}
async function start(){
  server=spawn(process.execPath,['server.mjs'],{cwd:temp,env:{PATH:process.env.PATH,HOME:temp,PORT:String(port),SY_STORAGE:'json',SY_ADMIN_PASSWORD:password,SY_MINIPROGRAM_TOKEN_SECRET:secret},stdio:['ignore','pipe','pipe']})
  server.stderr.on('data',c=>{log+=c});server.stdout.on('data',c=>{log+=c})
  for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok)return}catch{}await sleep(100)}
  throw new Error('server startup failed: '+log.slice(-1000))
}
async function request(path,method='GET',input,auth){
  requests++
  const res=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{})},body:input===undefined?undefined:JSON.stringify(input)})
  const text=await res.text();return {status:res.status,body:text?JSON.parse(text):null}
}
const admin=(path,method='GET',input)=>request('/api/admin/'+path,method,input,token)
const product=id=>request('/api/miniprogram/shop/products/'+id)
const order=(items,extra={})=>request('/api/miniprogram/shop/orders','POST',{items,address:{name:'测试',phone:'13800000000',detail:'合成地址'},...extra},buyer)
const schema=[{name:'表带',options:['金色钢带','银色钢带']},{name:'表盘',options:['孔雀石表盘','白色表盘']}]
const sku=(id,priceCny,stock,band='金色钢带',dial='孔雀石表盘')=>({id,name:band+' / '+dial,specs:{'表盘':dial,'表带':band},priceCny,priceFen:1,originalPriceCny:priceCny+20,originalPriceFen:1,stock,image:''})
try{
  await mkdir(join(temp,'seed'),{recursive:true})
  for(const f of ['server.mjs','storage.mjs','admin-session.mjs','heritage-content.mjs','private-map.mjs','attraction-ai-fill.mjs','wechat-pay.mjs','planner-deposit.mjs'])await cp(join(root,f),join(temp,f))
  await symlink(join(root,'node_modules'),join(temp,'node_modules'),'dir')
  await writeFile(seedPath,JSON.stringify(fixture))
  await start()
  token=(await request('/api/auth/login','POST',{password})).body.token
  const old=(await product('legacy')).body.product
  assert.deepEqual([old.badge,old.salesCount,old.skus,old.specSchema,old.priceFromFen,old.inStock],['',0,[],[],1234,true])
  assert.equal(old.updatedAt,fixture.shopProducts[0].updatedAt)
  const migrated=JSON.parse(await readFile(seedPath,'utf8'))
  await stop();await start()
  const twice=JSON.parse(await readFile(seedPath,'utf8'))
  assert.deepEqual(twice.shopProducts,migrated.shopProducts)
  assert.deepEqual(twice.shopProfile,migrated.shopProfile)
  token=(await request('/api/auth/login','POST',{password})).body.token
  pass('legacy normalization is idempotent over two server starts; timestamps preserved')
  for(const auth of [undefined,'forged'])for(const method of ['GET','PATCH'])assert.equal((await request('/api/admin/shop-profile',method,method==='PATCH'?{name:'unauthorized'}:undefined,auth)).status,401)
  const initial=(await request('/api/miniprogram/shop/profile')).body.profile
  assert.equal(initial.name,'');assert.equal(initial.freeShipping,true);assert.deepEqual(initial.promises,['','',''])
  const profile={name:'测试店铺',logo:'images/logo.webp',announcement:'展示公告',followerCount:100,servicePhone:'4000000000',serviceWechat:'test-shop',promises:['品牌直营','正品保障','顺丰包邮'],shippingLabel:'顺丰快递',shippingNote:'预计 48 小时内发出',freeShipping:true,shippingFeeCny:12.5}
  assert.equal((await admin('shop-profile','PATCH',profile)).status,200)
  const publicProfile=(await request('/api/miniprogram/shop/profile')).body.profile
  assert.deepEqual(publicProfile,{...profile,logo:'./images/logo.webp'})
  for(const patch of [{promises:['one']},{freeShipping:'false'},{shippingFeeCny:-1},{followerCount:0.1}])assert.equal((await admin('shop-profile','PATCH',patch)).status,422)
  assert.equal((await admin('shop-profile')).body.name,profile.name)
  pass('profile authenticated read/write, public read, defaults and invalid fields')
  const upload=await admin('upload-image','POST',{data:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG4kAAAAASUVORK5CYII=',prefix:'shop-sku-test',updateSettings:false})
  assert.equal(upload.status,201,JSON.stringify(upload));assert.equal(upload.body.storage,'local')
  assert.equal((await fetch(base+'/'+upload.body.path)).status,200)
  const a=sku('gold',10.11,8), b=sku('silver',25.5,6,'银色钢带')
  a.image=upload.body.path
  const created=await admin('shop-products','POST',{id:'watch',title:'测试腕表',priceCny:999,stock:999,images:[upload.body.path],status:'published',badge:'hot',salesCount:200,specSchema:schema,skus:[a,b]})
  assert.equal(created.status,201,JSON.stringify(created))
  assert.equal(created.body.skus[0].priceFen,1011)
  assert.equal(created.body.skus[0].originalPriceFen,3011)
  assert.deepEqual(Object.keys(created.body.skus[0].specs),['表带','表盘'])
  assert.equal(created.body.skus[0].image,upload.body.path)
  let persisted=JSON.parse(await readFile(seedPath,'utf8')).shopProducts.find(p=>p.id==='watch')
  assert.equal(persisted.skus.length,2)
  const third=sku('third',30,3,'金色钢带','白色表盘')
  assert.equal((await admin('shop-products/watch','PATCH',{skus:[a,b,third]})).status,200)
  assert.equal((await admin('shop-products/watch','PATCH',{skus:[a,{...b,priceCny:28.12,stock:7}]})).status,200)
  persisted=JSON.parse(await readFile(seedPath,'utf8')).shopProducts.find(p=>p.id==='watch')
  assert.equal(persisted.skus.length,2);assert.equal(persisted.skus[1].priceFen,2812);assert.equal(persisted.skus[1].stock,7)
  pass('real admin HTTP SKU add/edit/delete, uploaded local image and persisted JSON readback')
  const bad=[['SHOP_BADGE_INVALID',{badge:'HOT'}],['SHOP_BADGE_INVALID',{badge:null}],['SHOP_SALES_COUNT_INVALID',{salesCount:1.5}],['SHOP_SPEC_SCHEMA_INVALID',{specSchema:[schema[0],schema[0]]}],['SHOP_SKU_INVALID',{skus:[a,{...b,id:'gold'}]}],['SHOP_SKU_INVALID',{skus:[{...a,priceCny:-1}]}],['SHOP_SKU_INVALID',{skus:[{...a,stock:1.5}]}],['SHOP_SKU_SPECS_INVALID',{skus:[{...a,specs:{'表带':'金色钢带'}}]}],['SHOP_SKU_SPECS_INVALID',{skus:[a,{...a,id:'duplicate-combination'}]}],['SHOP_SKU_SPECS_INVALID',{skus:[{...a,specs:{'表带':'bad','表盘':'孔雀石表盘'}}]}]]
  for(const [code,patch] of bad){const res=await admin('shop-products/watch','PATCH',patch);assert.equal(res.status,422);assert.equal(res.body.code,code)}
  pass('invalid badge/sales/schema/SKU ID, money, stock and combinations rejected without mutation')
  let detail=(await product('watch')).body.product
  assert.equal(detail.priceFromFen,1011);assert.equal(detail.inStock,true);assert.equal(detail.badge,'hot');assert.equal(detail.salesCount,200)
  assert.deepEqual(detail.specSchema,schema)
  const list=(await request('/api/miniprogram/shop/products?sort=price-asc')).body.items
  assert.equal(list[0].id,'watch');assert.equal(list[0].skus[0].priceFen,1011)
  assert.equal((await admin('shop-products/watch','PATCH',{skus:[{...a,stock:0},{...b,stock:0}]})).status,200)
  detail=(await product('watch')).body.product;assert.equal(detail.inStock,false);assert.equal(detail.priceFromFen,1011)
  assert.equal((await admin('shop-products/watch','PATCH',{skus:[a,b]})).status,200)
  pass('list/detail min-price, stock aggregation and price sorting use SKU values even when base stock=999')
  for(const [items,code] of [[[{productId:'watch',quantity:1}],'SHOP_SKU_REQUIRED'],[[{productId:'watch',skuId:'missing',quantity:1}],'SHOP_SKU_NOT_FOUND'],[[{productId:'legacy',skuId:'gold',quantity:1}],'SHOP_SKU_NOT_FOUND'],[[{productId:'watch',skuId:'gold',quantity:9}],'SHOP_ORDER_STOCK_INSUFFICIENT'],[[{productId:'watch',skuId:'gold',quantity:1.9}],'SHOP_ORDER_INVALID_QUANTITY']]){const res=await order(items);assert.equal(res.status,422);assert.equal(res.body.code,code)}
  const got=await order([{productId:'watch',skuId:'gold',quantity:1,priceFen:1},{productId:'watch',skuId:'silver',quantity:2},{productId:'watch',skuId:'gold',quantity:1}],{totalFen:1,shippingFen:99,discountFen:999})
  assert.equal(got.status,201,JSON.stringify(got));const saved=got.body.order
  assert.equal(saved.items.length,2);assert.equal(saved.totalFen,7122);assert.equal(saved.items[0].lineFen,2022);assert.equal(saved.items[0].lineCny,20.22)
  assert.equal(saved.items[1].lineFen,5100);assert.equal(saved.items[1].priceFen,2550)
  assert.deepEqual(saved.items[0].specSchema,schema);
  assert.equal(saved.items[0].skuId,'gold');assert.equal(saved.items[0].skuName,a.name);assert.deepEqual(saved.items[0].specs,{'表带':'金色钢带','表盘':'孔雀石表盘'})
  assert.equal(saved.feeBreakdown.shippingFen,0);assert.equal(saved.shopSnapshot.name,profile.name)
  detail=(await product('watch')).body.product;assert.equal(detail.stock,999);assert.deepEqual(detail.skus.map(s=>s.stock),[6,4]);assert.equal(detail.salesCount,200)
  assert.equal((await admin('shop-products/watch','PATCH',{skus:[b]})).body.code,'SHOP_SKU_IN_USE')
  assert.equal((await admin('shop-products/watch','DELETE')).body.code,'SHOP_SKU_IN_USE')
  assert.equal((await admin('shop-products/watch','PATCH',{skus:[{...a,specs:{'表带':'金色钢带','表盘':'白色表盘'}},b]})).body.code,'SHOP_SKU_IN_USE')
  await admin('shop-products/watch','PATCH',{skus:[{...a,priceCny:999,stock:6},{...b,stock:4}]})
  const historical=(await request('/api/miniprogram/shop/orders/'+saved.id,'GET',undefined,buyer)).body.order
  assert.equal(historical.totalFen,7122);assert.equal(historical.items[0].priceFen,1011)
  const storedOrder=JSON.parse(await readFile(seedPath,'utf8')).shopOrders.find(o=>o.id===saved.id)
  assert.equal(storedOrder.items[0].lineCny,20.22);assert.deepEqual(storedOrder.items[0].specs,historical.items[0].specs)
  pass('different SKU prices, same SKU merge, tampered prices ignored; immutable persisted SKU and lineCny snapshots')
  const cancelled=await admin('shop-orders/'+saved.id,'PATCH',{status:'cancelled'})
  assert.equal(cancelled.status,200)
  detail=(await product('watch')).body.product;assert.deepEqual(detail.skus.map(s=>s.stock),[8,6]);assert.equal(detail.stock,999)
  assert.equal((await admin('shop-orders/'+saved.id,'PATCH',{status:'cancelled'})).status,422)
  assert.deepEqual((await product('watch')).body.product.skus.map(s=>s.stock),[8,6])
  pass('SKU cancellation restores original buckets exactly once, independent from base stock')
  const concurrentProduct={...created.body,id:'race',specSchema:schema,skus:[sku('one',88,1),sku('other',99,1,'银色钢带')]}
  assert.equal((await admin('shop-products','POST',concurrentProduct)).status,201)
  const races=await Promise.all(Array.from({length:8},(_,i)=>order([{productId:'race',skuId:i<5?'one':'other',quantity:1}])))
  assert.deepEqual(races.reduce((acc,r)=>{acc[r.status]=(acc[r.status]||0)+1;return acc},{}),{201:2,422:6})
  assert.equal(races.filter(r=>r.status===422).every(r=>r.body.code==='SHOP_ORDER_STOCK_INSUFFICIENT'),true)
  assert.deepEqual((await product('race')).body.product.skus.map(s=>s.stock),[0,0])
  const raceOrder=races.find(r=>r.status===201).body.order
  const cancels=await Promise.all(Array.from({length:4},()=>admin('shop-orders/'+raceOrder.id,'PATCH',{status:'cancelled'})))
  assert.equal(cancels.filter(r=>r.status===200).length,1)
  assert.equal((await product('race')).body.product.skus.reduce((n,s)=>n+s.stock,0),1)
  pass('8 concurrent requests across 2 SKU buckets => 2 successes / 6 stock 422; 4 concurrent cancels restore once')
  const legacy=await order([{productId:'legacy',quantity:2}]);assert.equal(legacy.status,201);assert.equal(legacy.body.order.totalFen,2468);assert.deepEqual(legacy.body.order.items[0].specs,{});assert.equal(legacy.body.order.items[0].skuId,'')
  await admin('shop-profile','PATCH',{freeShipping:false,shippingFeeCny:12.5})
  const freight=await order([{productId:'legacy',quantity:1}],{shippingFen:0});assert.equal(freight.status,201);assert.equal(freight.body.order.feeBreakdown.shippingFen,1250);assert.equal(freight.body.order.totalFen,2484)
  const pickup=await order([{productId:'legacy',quantity:1}],{delivery:'pickup'});assert.equal(pickup.body.order.feeBreakdown.shippingFen,0)
  await admin('shop-profile','PATCH',{name:'已改店名',shippingFeeCny:99})
  assert.equal((await request('/api/miniprogram/shop/orders/'+freight.body.order.id,'GET',undefined,buyer)).body.order.totalFen,2484)
  assert.equal((await request('/api/miniprogram/shop/orders/'+freight.body.order.id,'GET',undefined,buyer)).body.order.shopSnapshot.name,profile.name)
  pass('legacy no-SKU order compatibility, configured fixed freight, free pickup and shop/fee snapshots')
  const beforeRestart=JSON.parse(await readFile(seedPath,'utf8'))
  await stop()
  beforeRestart.shopOrders.push({id:'historical-order',userId:'sku-buyer',items:[{productId:'legacy',title:'历史商品',priceCny:12.34,priceFen:1234,quantity:1,lineFen:1234}],totalFen:1234,totalCny:12.34,status:'completed'})
  await writeFile(seedPath,JSON.stringify(beforeRestart))
  await start();token=(await request('/api/auth/login','POST',{password})).body.token
  assert.deepEqual(JSON.parse(await readFile(seedPath,'utf8')).shopProducts,beforeRestart.shopProducts)
  assert.equal((await admin('shop-profile')).body.name,'已改店名')
  const historicalLegacy=(await request('/api/miniprogram/shop/orders/historical-order','GET',undefined,buyer)).body.order
  assert.equal(historicalLegacy.items[0].lineCny,12.34);assert.deepEqual(historicalLegacy.items[0].specSchema,[]);assert.equal(historicalLegacy.shopSnapshot,null);assert.equal(historicalLegacy.feeBreakdown.goodsFen,1234)
  const finalSeed=createHash('sha256').update(await readFile(join(root,'seed/site-data.json'))).digest('hex');assert.equal(finalSeed,originalSeed)
  pass('restart persistence and source seed SHA-256 unchanged')
  await mkdir(join(root,'diagnostics/shop-sku'),{recursive:true})
  await writeFile(join(root,'diagnostics/shop-sku/evidence.json'),JSON.stringify({passed:true,checks,requests,imageStorage:upload.body.storage,sourceSeedUnchanged:true,concurrency:{requests:8,success:2,insufficientStock:6,cancelRequests:4,cancelSuccess:1},migration:{restarts:3,idempotent:true},fixture:'isolated synthetic JSON; signed synthetic buyer token, not WeChat OAuth'},null,2)+'\n')
  console.log('SKU acceptance PASS: '+checks.length+' groups, '+requests+' real HTTP requests')
}finally{await stop();await rm(temp,{recursive:true,force:true})}
