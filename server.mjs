import http from 'node:http'
import { createAdminSessionToken, verifyAdminSessionToken } from './admin-session.mjs'
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import crypto from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import tls from 'node:tls'
import { closeStorage, initStorage, queryStorageAudit, readData, saveData, storageStatus } from './storage.mjs'
import { audioEntitled, effectiveUnlockMode, isPublicAudioExcerpt, publicHeritage, signedAudioToken, streamPrivateAudio, uploadPrivateAudio, uploadPrivateAudioToOss, uploadPublicAudioToOss, uploadPublicDocumentToOss, uploadPublicImageToOss, copyPublicAudioFromPrivateOss, publicAudioUrl, ossPublicMediaBase, removePrivateAudioFiles, ossMediaRequest, validateAttraction, validateHeritageRecord, verifySignedAudioToken, ossAudioConfigured, ossAudioReadUrl, normalizeVisitorSections, sanitizeRichText, visibleTrack } from './heritage-content.mjs'
import { privateMapUrl, removePrivateMap, streamPrivateMap, uploadPrivateMap } from './private-map.mjs'
import { amountToFen, buildMiniProgramPayment, closeWechatTransaction, createMiniProgramPrepay, decryptWechatNotify, queryWechatTransaction, realPayNotifyReady, realPayRequestReady, verifyWechatNotify, wechatPayConfig } from './wechat-pay.mjs'
import { applyPlannerPaymentNonSuccess, applyPlannerPaymentSuccess, newPlannerOrderId, newPlannerOrderNumber, normalizePlannerDepositContent, plannerAdminOrder, plannerDepositConfig, plannerKeyHash, plannerOrderSummary, plannerPublicOrder, providerTransactionMatches, validPlannerUuid } from './planner-deposit.mjs'
import { requestAdminDraft, requestAudioTrackTranslation, requestDestinationTranslation, requestTextTranslation } from './attraction-ai-fill.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const demoContentPath = resolve(root, 'seed/content-demo.json')
const demoContent = existsSync(demoContentPath) ? JSON.parse(readFileSync(demoContentPath, 'utf8')) : null
const demoLocaleShape = { zh: '', tw: '', en: '' }
const demoTrilingualFields = (fields) => Object.fromEntries(fields.flatMap((field) => [[field, ''], [`${field}Tw`, ''], [`${field}En`, '']]))
const detailDemoShape = {
  summary: demoLocaleShape,
  exhibit: { ...demoTrilingualFields(['name', 'description']) },
  highlight: { ...demoTrilingualFields(['name', 'desc']) },
  visitorInfo: Object.fromEntries(['hours', 'tickets', 'transport', 'map', 'faq'].map((key) => [key, demoLocaleShape])),
  route: { ...demoTrilingualFields(['title', 'description']) },
  audioGuides: ['route', 'online', 'expert'].map((category) => ({ category, ...demoTrilingualFields(['title', 'description']) })),
}
const detailSectionDefaults = {
  overview: { label: { zh: '景点概览', tw: '景點概覽', en: 'Overview' }, subtitle: { zh: '认识这处景点', tw: '認識這處景點', en: 'Get to know this attraction' } },
  visitor: { label: { zh: '参观指南', tw: '參觀指南', en: 'Visitor guide' }, subtitle: { zh: '开放、门票、交通、地图与常见问题', tw: '開放、門票、交通、地圖與常見問題', en: 'Hours, tickets, transport, map and FAQ' }, notice: { zh: '参观信息可能变化，出行前请查看官方公告', tw: '參觀資訊可能變動，出行前請查看官方公告', en: 'Visiting details may change. Check the official site before you go.' } },
  highlights: { label: { zh: '必看亮点', tw: '必看亮點', en: 'Highlights' }, subtitle: { zh: '值得关注的内容', tw: '值得關注的內容', en: 'What to look for' } },
  audioHow: { label: { zh: '语音导览使用指南', tw: '語音導覽使用指南', en: 'How to use audio guides' }, subtitle: { zh: '了解试听与正式讲解', tw: '了解試聽與正式講解', en: 'Learn about previews and full guides' } },
  route: { label: { zh: '路线导览', tw: '路線導覽', en: 'Route guide' }, subtitle: { zh: '按路线探索讲解点', tw: '按路線探索講解點', en: 'Explore interpretation points by route' } },
  online: { label: { zh: '专业介绍', tw: '專業介紹', en: 'Professional Introduction' }, subtitle: { zh: '远程了解景点内容', tw: '遠端了解景點內容', en: 'Explore the attraction remotely' } },
  expert: { label: { zh: '游览攻略', tw: '遊覽攻略', en: 'Touring Guide' }, subtitle: { zh: '专业讲解内容', tw: '專業講解內容', en: 'Expert interpretation' } },
}
const detailAudioHowDefaults = {
  steps: [
    { zh: '选择景点与讲解内容，先阅读简介。', tw: '選擇景點與講解內容，先閱讀簡介。', en: 'Choose an attraction and guide, then read its introduction.' },
    { zh: '有真实音频时可试听；演示条目不可播放。', tw: '有真實音訊時可試聽；演示條目不可播放。', en: 'Preview real audio when available; demo entries cannot play.' },
    { zh: '如需完整讲解，请按正式页面提示确认访问权益。', tw: '如需完整講解，請依正式頁面提示確認存取權益。', en: 'For a full guide, follow the official page to check access.' },
  ],
  note: { zh: '演示内容不提供音频、购买或解锁功能；请以真实发布内容和官方信息为准。', tw: '演示內容不提供音訊、購買或解鎖功能；請以真實發佈內容與官方資訊為準。', en: 'Demo content has no audio, purchase or unlock action. Rely on published content and official sources.' },
}
const detailVisitorSectionDefaults = {
  hours: { zh: '开放时间', tw: '開放時間', en: 'Opening hours' },
  tickets: { zh: '门票信息', tw: '門票資訊', en: 'Tickets' },
  transport: { zh: '交通信息', tw: '交通資訊', en: 'Transport' },
  map: { zh: '景点地图', tw: '景點地圖', en: 'Map' },
  faq: { zh: '常见问题', tw: '常見問題', en: 'FAQ' },
}
function mergeDetailDefaults(shape, values) {
  if (typeof shape === 'string') return typeof values === 'string' ? values : shape
  if (Array.isArray(shape)) return shape.map((entry, index) => mergeDetailDefaults(entry, values?.[index]))
  return Object.fromEntries(Object.entries(shape).map(([key, entry]) => [key, mergeDetailDefaults(entry, values?.[key])]))
}
function defaultAttractionDetailPage() { return { sections: structuredClone(detailSectionDefaults), visitorSections: structuredClone(detailVisitorSectionDefaults), audioHow: structuredClone(detailAudioHowDefaults), demo: mergeDetailDefaults(detailDemoShape, demoContent) } }
function normalizeAttractionDetailPage(input) {
  const defaults = defaultAttractionDetailPage()
  const walk = (value, fallback) => {
    if (typeof fallback === 'string') return typeof value === 'string' && value.trim() ? value.trim().slice(0, 2000) : fallback
    if (Array.isArray(fallback)) return fallback.map((entry, index) => walk(value?.[index], entry))
    return Object.fromEntries(Object.entries(fallback).map(([key, entry]) => [key, walk(value?.[key], entry)]))
  }
  const page = walk(input, defaults)
  // Rename historical built-in labels too; preserve independently customized titles.
  const oldLabels = {
    online: ['线上预览', '线上游览', '線上預覽', '線上遊覽', 'Online preview', 'Online tour'],
    expert: ['名导讲解', '名师讲解', '名導講解', '名師講解', 'Expert guide'],
  }
  for (const key of ['online', 'expert']) for (const locale of ['zh', 'tw', 'en']) {
    if (oldLabels[key].includes(page.sections[key].label[locale])) page.sections[key].label[locale] = defaults.sections[key].label[locale]
  }
  page.demo.audioGuides.forEach((entry, index) => { entry.category = defaults.demo.audioGuides[index].category })
  // Current platform policy overrides historical global visibility settings.
  page.sections.route.hidden = true
  page.sections.expert.hidden = true
  delete page.sections.online.hidden
  return page
}
const VEHICLE_OPTION_GROUPS = ['vehicle', 'duration', 'people']
const VEHICLE_OPTION_LABELS = { vehicle: '车型', duration: '时长', people: '人数' }
const DEFAULT_VEHICLE_SERVICE = {
  enabled: true,
  sort: 1,
  title: '在地用车资源', titleTw: '在地用車資源', titleEn: 'Local transport',
  subtitle: '对接咨询', subtitleTw: '對接諮詢', subtitleEn: 'Resource coordination',
  description: '根据出行节奏，咨询希腊本地车型与司导资源，顾问协助你完成预约对接。',
  descriptionTw: '根據出行節奏，諮詢希臘本地車型與司導資源，顧問協助你完成預約對接。',
  descriptionEn: 'Discuss local vehicles and driver-guides for your travel rhythm, with a consultant helping you coordinate the booking.',
  tags: ['欧6车型信息', '中英双语咨询', '按需匹配'],
  tagsTw: ['歐6車型資訊', '中英雙語諮詢', '按需匹配'],
  tagsEn: ['Euro 6 vehicles', 'Chinese-English support', 'Matched to your needs'],
  note: '仅提供用车信息咨询与预约对接，车辆及司导劳务由客户直接与希腊本土主体签约结算。',
  noteTw: '僅提供用車資訊諮詢與預約對接，車輛及司導勞務由客戶直接與希臘本土主體簽約結算。',
  noteEn: 'Advice and booking coordination only; vehicles and driver-guide services are contracted and settled directly with local Greek providers.',
  disclaimer: '', disclaimerTw: '', disclaimerEn: '',
  images: [],
  form: {
    title: '说说你的用车计划',
    tip: '提交后，顾问将在 24 小时内联系你说明对接方式。',
    dateLabel: '用车日期',
    durationLabel: '用车时长',
    vehicleLabel: '意向车型',
    peopleLabel: '随行人数',
    routeLabel: '路线与用车需求',
    contactLabel: '联系方式',
    submitLabel: '提交用车咨询',
    routePlaceholder: '如：机场 → 市区酒店',
    phonePlaceholder: '手机号',
    wechatPlaceholder: '微信号',
    contactPhone: true,
    contactWechat: true,
    routeRequired: true,
    dateStart: 'today',
    dateEnd: '',
  },
  options: {
    vehicle: [
      { id: 'vehicle-bmw-suv-5', label: '宝马 SUV / 5座', labelTw: 'BMW SUV / 5座', labelEn: 'BMW SUV / 5 seats', sort: 1, enabled: true },
      { id: 'vehicle-comfort-sedan', label: '舒适型轿车', labelTw: '舒適型轎車', labelEn: 'Comfort sedan', sort: 2, enabled: true },
      { id: 'vehicle-business', label: '商务车型', labelTw: '商務車型', labelEn: 'Business vehicle', sort: 3, enabled: true },
    ],
    duration: [
      { id: 'duration-half-day', label: '半日', labelTw: '半日', labelEn: 'Half day', sort: 1, enabled: true },
      { id: 'duration-one-day', label: '1日', labelTw: '1日', labelEn: '1 day', sort: 2, enabled: true },
      { id: 'duration-multi-day', label: '多日', labelTw: '多日', labelEn: 'Multiple days', sort: 3, enabled: true },
    ],
    people: [
      { id: 'people-1-2', label: '1-2人', labelTw: '1-2人', labelEn: '1–2 people', sort: 1, enabled: true },
      { id: 'people-3-5', label: '3-5人', labelTw: '3-5人', labelEn: '3–5 people', sort: 2, enabled: true },
      { id: 'people-6-plus', label: '6人以上', labelTw: '6人以上', labelEn: '6+ people', sort: 3, enabled: true },
    ],
  },
}
// 出行指南默认内容：取自 MpApp 内置文案，后台保存后覆盖。
const DEFAULT_TRAVEL_GUIDE = {
  enabled: true,
  kicker: 'TRAVEL GUIDE', kickerTw: 'TRAVEL GUIDE', kickerEn: 'TRAVEL GUIDE',
  title: '出行指南', titleTw: '出行指南', titleEn: 'Travel Guide',
  subtitle: '实用攻略', subtitleTw: '實用攻略', subtitleEn: 'Practical guides',
  sections: [
    {
      key: 'prepare', kicker: 'PREPARE WELL', title: '出发准备', intro: '把签证、行李与穿搭先安排好，轻装出发。',
      cards: [
        { key: 'visa', mark: '签', source: '申根签证申请表', title: '签证与材料清单', desc: '按申请表逐项核对个人信息、行程、住宿与保险资料。', points: ['护照与复印件', '行程、住宿与交通', '保险、照片与签名'] },
        { key: 'packing', mark: '箱', source: '希腊旅行必备物品清单', title: '行李怎么带', desc: '从证件银行卡到药品、防晒和电子设备，按类别收进行李。', points: ['证件与现金卡类', '防晒、常用药品', '转换插头与充电宝'] },
        { key: 'outfit', mark: '衣', source: '地中海旅行穿搭全攻略', title: '四季穿搭方案', desc: '用“下装锚定、外套定调”的流动衣橱，应对海岛温差与长时间步行。', points: ['4—9月：亚麻与轻棉', '10月—次年3月：叠穿保暖', '舒适鞋履优先'] },
      ],
    },
    {
      key: 'experience', kicker: 'LIVE LIKE GREECE', title: '旅途体验', intro: '吃得地道、拍得好看，也更懂当地人的生活节奏。',
      cards: [
        { key: 'food', mark: '食', source: '希腊美食与生活方式探索', title: '希腊美食地图', desc: '从希腊沙拉、Moussaka 到海岛海鲜，边吃边认识地中海生活。', points: ['Meze 适合多人分享', '晚餐通常较晚开始', '餐后小费约 5%—10%'] },
        { key: 'photo', mark: '光', source: '地中海光影诗篇', title: '旅行摄影小课', desc: '用黄金时刻、九宫格和天然画框，拍出蓝白小镇与海岸的层次。', points: ['日出后/日落前一小时', '地平线放在上或下 1/3', '擦镜头、稳住再按快门'] },
      ],
    },
    {
      key: 'culture', kicker: 'READ THE LAND', title: '文化深读', intro: '先读懂历史与目的地，再走进每一处遗址和岛屿。',
      cards: [
        { key: 'athens', mark: '城', source: '雅典历史古迹与博物馆详解', title: '雅典文明巡礼', desc: '从卫城、古市集到国家考古博物馆，把遗址、馆藏与游览动线串起来。', points: ['先上山，后逛卫城博物馆', '防滑鞋与饮用水必备', '门票与开放时间出发前确认'] },
        { key: 'mythology', mark: '神', source: '希腊神话谱系解析', title: '神话谱系入门', desc: '从原始神、泰坦神到奥林匹斯十二主神，读懂雅典娜、宙斯与海神的故事。', points: ['原始神：宇宙起源', '泰坦神：第二代神族', '奥林匹斯：神界秩序'] },
        { key: 'destinations', mark: '图', source: 'Lonely Planet Greece', title: '目的地与路线参考', desc: '覆盖雅典、伯罗奔尼撒、北希腊与基克拉泽斯群岛，适合做路线灵感库。', points: ['雅典与周边古迹', '圣托里尼等基克拉泽斯群岛', '按区域组合行程'] },
      ],
    },
  ],
}

const VEHICLE_TEXT_FIELDS = ['title', 'subtitle', 'description', 'note', 'disclaimer']
function defaultVehicleService() { return JSON.parse(JSON.stringify(DEFAULT_VEHICLE_SERVICE)) }

// 希腊商旅页（MpApp pages/business）：与在地用车同型的单记录配置；表单文案缺失时由小程序回退本地 i18n。
const DEFAULT_BUSINESS_SERVICE = {
  enabled: true,
  sort: 1,
  kicker: 'GREECE BUSINESS COMPANION', kickerTw: 'GREECE BUSINESS COMPANION', kickerEn: 'GREECE BUSINESS COMPANION',
  title: '希腊商旅', titleTw: '希臘商旅', titleEn: 'Greece Business Companion',
  subtitle: '一站式随行服务', subtitleTw: '一站式隨行服務', subtitleEn: 'One-stop companion service',
  description: 'Richard 李顾问提供中英双语沟通、商务行程规划与语言陪同咨询，帮助你把拜访、会议与文化体验安排得更从容。',
  descriptionTw: 'Richard 李顧問提供中英雙語溝通、商務行程規劃與語言陪同咨詢，幫助你把拜訪、會議與文化體驗安排得更從容。',
  descriptionEn: 'Consultant Richard Li provides bilingual communication, business itinerary planning and language-companion consulting so visits, meetings and cultural experiences go smoothly.',
  tags: ['涉外商务陪同', '会议口译 / 文件笔译', '企业拜访咨询'],
  tagsTw: ['涉外商務陪同', '會議口譯 / 文件筆譯', '企業拜訪咨詢'],
  tagsEn: ['Business companion', 'Interpreting / translation', 'Corporate visit consulting'],
  note: '仅提供商务陪同咨询、行程策划与语言翻译对接；交通、场地、劳务由客户直接与希腊本土主体签约。',
  noteTw: '僅提供商務陪同咨詢、行程策劃與語言翻譯對接；交通、場地、勞務由客戶直接與希臘本土主體簽約。',
  noteEn: 'Consulting, itinerary planning and language coordination only; transport, venues and labor are contracted directly with local Greek providers.',
  disclaimer: '', disclaimerTw: '', disclaimerEn: '',
  images: [],
  form: {
    cardTitle: '说说你的商务需求', cardTip: '提交后，顾问将在 24 小时内联系你说明对接方式。',
    cycleLabel: '往返周期', durationLabel: '陪同时长', languageLabel: '语言需求',
    industryLabel: '行业与需求', industryPlaceholder: '说说你的行业背景与本次来希腊的目标…', industryRequired: '（必填）',
    peopleLabel: '随行人数', contactLabel: '联系方式', wechatLabel: '微信', phoneLabel: '手机号',
    phonePlaceholder: '手机号', wechatPlaceholder: '微信号', submitLabel: '提交商旅咨询',
  },
  options: {
    cycle: [
      { id: 'cycle-1-3d', label: '1-3天', labelTw: '1-3天', labelEn: '1–3 days', sort: 1, enabled: true },
      { id: 'cycle-4-7d', label: '4-7天', labelTw: '4-7天', labelEn: '4–7 days', sort: 2, enabled: true },
      { id: 'cycle-1-2w', label: '1-2周', labelTw: '1-2週', labelEn: '1–2 weeks', sort: 3, enabled: true },
      { id: 'cycle-long', label: '长期往返', labelTw: '長期往返', labelEn: 'Long-term', sort: 4, enabled: true },
    ],
    duration: [
      { id: 'duration-half', label: '半日陪同', labelTw: '半日陪同', labelEn: 'Half day', sort: 1, enabled: true },
      { id: 'duration-one', label: '1日陪同', labelTw: '1日陪同', labelEn: 'Full day', sort: 2, enabled: true },
      { id: 'duration-full', label: '全程陪同', labelTw: '全程陪同', labelEn: 'Full service', sort: 3, enabled: true },
    ],
    language: [
      { id: 'lang-bilingual', label: '中英双语陪同', labelTw: '中英雙語陪同', labelEn: 'Chinese-English support', sort: 1, enabled: true },
      { id: 'lang-conference', label: '会议口译', labelTw: '會議口譯', labelEn: 'Conference interpreting', sort: 2, enabled: true },
      { id: 'lang-document', label: '文件笔译', labelTw: '文件筆譯', labelEn: 'Document translation', sort: 3, enabled: true },
      { id: 'lang-combo', label: '综合需求', labelTw: '綜合需求', labelEn: 'Combined needs', sort: 4, enabled: true },
    ],
    people: [
      { id: 'people-1-2', label: '1-2人', labelTw: '1-2人', labelEn: '1–2 people', sort: 1, enabled: true },
      { id: 'people-3-5', label: '3-5人', labelTw: '3-5人', labelEn: '3–5 people', sort: 2, enabled: true },
      { id: 'people-6-plus', label: '6人以上', labelTw: '6人以上', labelEn: '6+ people', sort: 3, enabled: true },
    ],
  },
}
const vehicleText = (value) => (typeof value === 'string' ? value.trim().slice(0, 2000) : '')
const vehicleTags = (value) => (Array.isArray(value) ? value.map((tag) => String(tag == null ? '' : tag).trim().slice(0, 200)).filter(Boolean) : [])
const VEHICLE_FORM_TEXT_FIELDS = ['title', 'tip', 'dateLabel', 'durationLabel', 'vehicleLabel', 'peopleLabel', 'routeLabel', 'contactLabel', 'submitLabel', 'routePlaceholder', 'phonePlaceholder', 'wechatPlaceholder']
const VEHICLE_DATE_VALUE = /^\d{4}-\d{2}-\d{2}$/
function normalizeVehicleForm(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const form = {}
  for (const field of VEHICLE_FORM_TEXT_FIELDS) {
    form[field] = vehicleText(source[field])
    form[`${field}Tw`] = vehicleText(source[`${field}Tw`]) || form[field]
    form[`${field}En`] = vehicleText(source[`${field}En`]) || form[field]
  }
  form.contactPhone = source.contactPhone !== false
  form.contactWechat = source.contactWechat !== false
  form.routeRequired = source.routeRequired !== false
  form.dateStart = vehicleText(source.dateStart) || 'today'
  form.dateEnd = vehicleText(source.dateEnd)
  return form
}
function validateVehicleForm(form) {
  if (!form.contactPhone && !form.contactWechat) throw new Error('联系方式至少保留一种（手机 / 微信）')
  const isDateValue = (value) => value === 'today' || VEHICLE_DATE_VALUE.test(value)
  if (!isDateValue(form.dateStart)) throw new Error('开始日期需为 today 或 YYYY-MM-DD')
  if (form.dateEnd && !isDateValue(form.dateEnd)) throw new Error('结束日期需为 today 或 YYYY-MM-DD')
  if (form.dateEnd && form.dateEnd !== 'today') {
    const start = form.dateStart === 'today' ? new Date().toISOString().slice(0, 10) : form.dateStart
    if (form.dateEnd < start) throw new Error('结束日期不能早于开始日期')
  }
}
function normalizeVehicleOptions(input) {
  const groups = {}
  for (const group of VEHICLE_OPTION_GROUPS) {
    const source = Array.isArray(input?.[group]) ? input[group] : []
    groups[group] = source.map((entry, index) => ({
      id: String(entry?.id || `${group}-${index + 1}`).trim().slice(0, 64) || `${group}-${index + 1}`,
      label: vehicleText(entry?.label),
      labelTw: vehicleText(entry?.labelTw),
      labelEn: vehicleText(entry?.labelEn),
      sort: Number(entry?.sort) > 0 ? Math.floor(Number(entry.sort)) : index + 1,
      enabled: entry?.enabled !== false,
    }))
  }
  return groups
}
function normalizeVehicleService(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return defaultVehicleService()
  const result = {
    enabled: input.enabled !== false,
    sort: Number(input.sort) > 0 ? Math.floor(Number(input.sort)) : 1,
    images: Array.isArray(input.images) ? input.images.map((image) => String(image || '').replace(/^(?:\.\/|\/)?(?:images\/)+/, '').trim()).filter(Boolean) : [],
    form: normalizeVehicleForm(input.form),
    options: normalizeVehicleOptions(input.options),
  }
  for (const field of VEHICLE_TEXT_FIELDS) {
    result[field] = vehicleText(input[field])
    result[`${field}Tw`] = vehicleText(input[`${field}Tw`])
    result[`${field}En`] = vehicleText(input[`${field}En`])
  }
  for (const field of ['tags', 'tagsTw', 'tagsEn']) result[field] = vehicleTags(input[field])
  // 后台只维护简体：繁体 / 英文缺失时回退简体，公开接口仍返回三语字段。
  for (const field of VEHICLE_TEXT_FIELDS) {
    if (!result[`${field}Tw`]) result[`${field}Tw`] = result[field]
    if (!result[`${field}En`]) result[`${field}En`] = result[field]
  }
  result.tagsTw = result.tags.map((tag, index) => result.tagsTw[index] || tag)
  result.tagsEn = result.tags.map((tag, index) => result.tagsEn[index] || tag)
  for (const group of VEHICLE_OPTION_GROUPS) {
    for (const option of result.options[group]) {
      if (!option.labelTw) option.labelTw = option.label
      if (!option.labelEn) option.labelEn = option.label
    }
  }
  return result
}
function validateVehicleService(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('在地用车配置格式无效')
  const service = normalizeVehicleService(input)
  for (const [field, label] of [['title', '页面标题'], ['subtitle', '副标题'], ['description', '页面说明']]) {
    if (!service[field]) throw new Error(`${label}（简体）不能为空`)
  }
  for (const group of VEHICLE_OPTION_GROUPS) {
    const label = VEHICLE_OPTION_LABELS[group]
    const items = service.options[group]
    if (!items.length) throw new Error(`${label}选项至少需要 1 项`)
    const sorts = new Set()
    items.forEach((item, index) => {
      if (!item.label) throw new Error(`${label}第 ${index + 1} 项的名称（简体）不能为空`)
      if (sorts.has(item.sort)) throw new Error(`${label}选项排序不能重复（${item.sort}）`)
      sorts.add(item.sort)
    })
  }
  validateVehicleForm(service.form)
  return service
}
function publicVehicleService(data) {
  const service = normalizeVehicleService(data.vehicleService)
  const options = {}
  for (const group of VEHICLE_OPTION_GROUPS) options[group] = service.options[group].filter((item) => item.enabled !== false).sort((a, b) => a.sort - b.sort)
  return {
    ...service,
    options,
    images: service.images.map((image) => (/^(?:https?:)?\/\//i.test(image) || image.startsWith('/') ? image : `./images/${image}`)),
  }
}

const BUSINESS_OPTION_GROUPS = ['cycle', 'duration', 'language', 'people']
const BUSINESS_OPTION_LABELS = { cycle: '往返周期', duration: '陪同时长', language: '语言需求', people: '随行人数' }
const BUSINESS_TEXT_FIELDS = ['kicker', 'title', 'subtitle', 'description', 'note', 'disclaimer']
const BUSINESS_FORM_TEXT_FIELDS = ['cardTitle', 'cardTip', 'cycleLabel', 'durationLabel', 'languageLabel', 'industryLabel', 'industryPlaceholder', 'peopleLabel', 'contactLabel', 'submitLabel', 'industryRequired', 'phonePlaceholder', 'wechatPlaceholder', 'wechatLabel', 'phoneLabel']
function defaultBusinessService() { return JSON.parse(JSON.stringify(DEFAULT_BUSINESS_SERVICE)) }
function normalizeBusinessOptions(input) {
  const groups = {}
  for (const group of BUSINESS_OPTION_GROUPS) {
    const source = Array.isArray(input?.[group]) ? input[group] : []
    groups[group] = source.map((entry, index) => ({
      id: String(entry?.id || `${group}-${index + 1}`).trim().slice(0, 64) || `${group}-${index + 1}`,
      label: vehicleText(entry?.label),
      labelTw: vehicleText(entry?.labelTw),
      labelEn: vehicleText(entry?.labelEn),
      sort: Number(entry?.sort) > 0 ? Math.floor(Number(entry.sort)) : index + 1,
      enabled: entry?.enabled !== false,
    }))
  }
  return groups
}
function normalizeBusinessForm(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const form = {}
  for (const field of BUSINESS_FORM_TEXT_FIELDS) {
    form[field] = vehicleText(source[field])
    form[`${field}Tw`] = vehicleText(source[`${field}Tw`])
    form[`${field}En`] = vehicleText(source[`${field}En`])
  }
  return form
}
function normalizeBusinessService(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return defaultBusinessService()
  const result = {
    enabled: input.enabled !== false,
    sort: Number(input.sort) > 0 ? Math.floor(Number(input.sort)) : 1,
    images: Array.isArray(input.images) ? input.images.map((image) => String(image || '').replace(/^(?:\.|\/|\/)?(?:images\/)+/, '').trim()).filter(Boolean) : [],
    form: normalizeBusinessForm(input.form),
    options: normalizeBusinessOptions(input.options),
  }
  for (const field of BUSINESS_TEXT_FIELDS) {
    result[field] = vehicleText(input[field])
    result[`${field}Tw`] = vehicleText(input[`${field}Tw`])
    result[`${field}En`] = vehicleText(input[`${field}En`])
  }
  for (const field of ['tags', 'tagsTw', 'tagsEn']) result[field] = vehicleTags(input[field])
  // 后台只维护简体：繁体 / 英文缺失时回退简体，公开接口仍返回三语字段。
  for (const field of BUSINESS_TEXT_FIELDS) {
    if (!result[`${field}Tw`]) result[`${field}Tw`] = result[field]
    if (!result[`${field}En`]) result[`${field}En`] = result[field]
  }
  for (const field of BUSINESS_FORM_TEXT_FIELDS) {
    if (!result.form[`${field}Tw`]) result.form[`${field}Tw`] = result.form[field]
    if (!result.form[`${field}En`]) result.form[`${field}En`] = result.form[field]
  }
  result.tagsTw = result.tags.map((tag, index) => result.tagsTw[index] || tag)
  result.tagsEn = result.tags.map((tag, index) => result.tagsEn[index] || tag)
  for (const group of BUSINESS_OPTION_GROUPS) {
    for (const option of result.options[group]) {
      if (!option.labelTw) option.labelTw = option.label
      if (!option.labelEn) option.labelEn = option.label
    }
  }
  return result
}
function validateBusinessService(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('希腊商旅配置格式无效')
  const service = normalizeBusinessService(input)
  for (const [field, label] of [['title', '页面标题'], ['subtitle', '副标题'], ['description', '页面说明']]) {
    if (!service[field]) throw new Error(`${label}（简体）不能为空`)
  }
  for (const group of BUSINESS_OPTION_GROUPS) {
    const label = BUSINESS_OPTION_LABELS[group]
    const items = service.options[group]
    if (!items.length) throw new Error(`${label}选项至少需要 1 项`)
    const sorts = new Set()
    items.forEach((item, index) => {
      if (!item.label) throw new Error(`${label}第 ${index + 1} 项的名称（简体）不能为空`)
      if (sorts.has(item.sort)) throw new Error(`${label}选项排序不能重复（${item.sort}）`)
      sorts.add(item.sort)
    })
  }
  return service
}
function publicBusinessService(data) {
  const service = normalizeBusinessService(data.businessService)
  const options = {}
  for (const group of BUSINESS_OPTION_GROUPS) options[group] = service.options[group].filter((item) => item.enabled !== false).sort((a, b) => a.sort - b.sort)
  return {
    ...service,
    options,
    images: service.images.map((image) => (/^(?:https?:)?\/\//i.test(image) || image.startsWith('/') ? image : `./images/${image}`)),
  }
}

// 出行指南页（MpApp pages/travel-guide）：分组 + 卡片两级结构；标题/描述/要点均为三语，繁英缺失回退简体。
const TRAVEL_GUIDE_MAX_SECTIONS = 6
const TRAVEL_GUIDE_MAX_CARDS_PER_SECTION = 8
const travelGuideText = (value) => (typeof value === 'string' ? value.trim().slice(0, 2000) : '')
const travelGuidePointList = (value) => (Array.isArray(value) ? value.map((point) => String(point == null ? '' : point).trim().slice(0, 300)).filter(Boolean).slice(0, 12) : [])
function normalizeTravelGuideCard(input, index) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const card = {
    key: String(source.key || `card-${index + 1}`).trim().slice(0, 64) || `card-${index + 1}`,
    mark: travelGuideText(source.mark).slice(0, 4),
    source: travelGuideText(source.source),
    title: travelGuideText(source.title),
    desc: travelGuideText(source.desc),
    points: travelGuidePointList(source.points),
  }
  for (const suffix of ['Tw', 'En']) {
    card[`title${suffix}`] = travelGuideText(source[`title${suffix}`])
    card[`desc${suffix}`] = travelGuideText(source[`desc${suffix}`])
    card[`points${suffix}`] = travelGuidePointList(source[`points${suffix}`])
  }
  card.titleTw = card.titleTw || card.title
  card.titleEn = card.titleEn || card.title
  card.descTw = card.descTw || card.desc
  card.descEn = card.descEn || card.desc
  card.pointsTw = card.pointsTw.length ? card.pointsTw : card.points
  card.pointsEn = card.pointsEn.length ? card.pointsEn : card.points
  return card
}
function normalizeTravelGuideSection(input, index) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const section = {
    key: String(source.key || `section-${index + 1}`).trim().slice(0, 64) || `section-${index + 1}`,
    kicker: travelGuideText(source.kicker).slice(0, 120),
    title: travelGuideText(source.title),
    intro: travelGuideText(source.intro),
    cards: (Array.isArray(source.cards) ? source.cards : []).slice(0, TRAVEL_GUIDE_MAX_CARDS_PER_SECTION).map((card, cardIndex) => normalizeTravelGuideCard(card, cardIndex)),
  }
  for (const suffix of ['Tw', 'En']) {
    section[`title${suffix}`] = travelGuideText(source[`title${suffix}`])
    section[`intro${suffix}`] = travelGuideText(source[`intro${suffix}`])
  }
  section.titleTw = section.titleTw || section.title
  section.titleEn = section.titleEn || section.title
  section.introTw = section.introTw || section.intro
  section.introEn = section.introEn || section.intro
  return section
}
function defaultTravelGuide() { return JSON.parse(JSON.stringify(DEFAULT_TRAVEL_GUIDE)) }
function normalizeTravelGuide(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return defaultTravelGuide()
  const result = {
    enabled: input.enabled !== false,
    kicker: travelGuideText(input.kicker).slice(0, 120),
    title: travelGuideText(input.title),
    subtitle: travelGuideText(input.subtitle),
    sections: (Array.isArray(input.sections) ? input.sections : []).slice(0, TRAVEL_GUIDE_MAX_SECTIONS).map((section, index) => normalizeTravelGuideSection(section, index)),
  }
  for (const suffix of ['Tw', 'En']) {
    result[`title${suffix}`] = travelGuideText(input[`title${suffix}`])
    result[`subtitle${suffix}`] = travelGuideText(input[`subtitle${suffix}`])
  }
  result.titleTw = result.titleTw || result.title
  result.titleEn = result.titleEn || result.title
  result.subtitleTw = result.subtitleTw || result.subtitle
  result.subtitleEn = result.subtitleEn || result.subtitle
  result.docs = normalizeTravelGuideDocs(input.docs)
  return result
}
function validateTravelGuide(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('出行指南配置格式无效')
  const guide = normalizeTravelGuide(input)
  if (!guide.title) throw new Error('页面标题（简体）不能为空')
  if (!guide.sections.length) throw new Error('至少需要 1 个分组')
  guide.sections.forEach((section, sectionIndex) => {
    if (!section.title) throw new Error(`第 ${sectionIndex + 1} 个分组的组名（简体）不能为空`)
    if (!section.cards.length) throw new Error(`分组「${section.title}」至少需要 1 张卡片`)
    section.cards.forEach((card, cardIndex) => {
      if (!card.title) throw new Error(`分组「${section.title}」第 ${cardIndex + 1} 张卡片的标题（简体）不能为空`)
    })
  })
  return guide
}
function publicTravelGuide(data) {
  return normalizeTravelGuide(data.travelGuide)
}
const escapeDetailText = (value) => String(value || '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
const distDir = resolve(root, 'dist')
const port = Number(process.env.PORT || 4173)
const adminPassword = String(process.env.SY_ADMIN_PASSWORD || '')
const miniProgramTokenSecret = process.env.SY_MINIPROGRAM_TOKEN_SECRET || ''
const wechatApiBase = String(process.env.WX_API_BASE_URL || 'https://api.weixin.qq.com').replace(/\/$/, '')
const allowedOrigin = String(process.env.SY_ALLOWED_ORIGIN || '').replace(/\/$/, '')
const notificationRecipient = '19908621956@163.com'
const smtpHost = String(process.env.SY_SMTP_HOST || 'smtp.qq.com')
const smtpPort = Number(process.env.SY_SMTP_PORT || 465)
const smtpUser = String(process.env.SY_SMTP_USER || 'ro_ye@foxmail.com')
const smtpPassword = String(process.env.SY_SMTP_PASSWORD || '')
const adminTokenTtlMs = 8 * 60 * 60 * 1000
const adminSessionSecret = crypto.createHash('sha256')
  .update(`sy-greece-admin-session-v1\0${process.env.SY_ADMIN_SESSION_SECRET || ''}\0${adminPassword}`)
  .digest()
const wechatPay = wechatPayConfig()
let plannerDepositQueue = Promise.resolve()
async function withPlannerDepositLock(task) {
  const run = plannerDepositQueue.then(task, task)
  plannerDepositQueue = run.catch(() => {})
  return run
}
let wechatAccessToken = { value: '', expiresAt: 0 }
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.pdf': 'application/pdf', '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }
const immutableExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.woff', '.woff2'])
const runtimeImageDir = resolve(root, 'public/images')
const runtimeDocDir = resolve(root, 'public/docs')
// 出行指南在线阅读文档：MpApp 按 settings.travelGuideDocs[cardKey] 取 URL，wx.downloadFile + openDocument。
const ALLOWED_DOC_EXTENSIONS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx'])
const DOC_MIME_BY_EXTENSION = { '.pdf': 'application/pdf', '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }
const DOC_MAX_BYTES = 20 * 1024 * 1024
// Guide videos live in a private OSS bucket; playback URLs are signed per request after an entitlement check.
function ossVideoConfig() {
  const accessKeyId = String(process.env.SY_OSS_ACCESS_KEY_ID || '').trim()
  const accessKeySecret = String(process.env.SY_OSS_ACCESS_KEY_SECRET || '').trim()
  if (!accessKeyId || !accessKeySecret) return null
  return { accessKeyId, accessKeySecret, bucket: String(process.env.SY_OSS_BUCKET || 'sy-mpapp').trim(), host: String(process.env.SY_OSS_HOST || 'oss-cn-shenzhen.aliyuncs.com').trim() }
}
function ossSignedGetUrl(objectKey, expiresInSeconds = 600) {
  const config = ossVideoConfig()
  if (!config) return null
  const key = String(objectKey || '').trim().replace(/^\/+/, '')
  if (!key || key.split('/').includes('..')) return null
  const expires = Math.floor(Date.now() / 1000) + expiresInSeconds
  const stringToSign = `GET\n\n\n${expires}\n/${config.bucket}/${key}`
  const signature = crypto.createHmac('sha1', config.accessKeySecret).update(stringToSign).digest('base64')
  return `https://${config.bucket}.${config.host}/${encodeURI(key)}?OSSAccessKeyId=${encodeURIComponent(config.accessKeyId)}&Expires=${expires}&Signature=${encodeURIComponent(signature)}`
}
const mediaUploadPartSize = 5 * 1024 * 1024
const videoUploadMaxSize = 2 * 1024 * 1024 * 1024
const mediaUploadSessions = new Map()
function mediaUploadError(message, status = 422, code = 'INVALID_MEDIA_UPLOAD') {
  return Object.assign(new Error(message), { status, code })
}
async function requireOssResponse(key, options) {
  let response
  try { response = await ossMediaRequest(key, options) } catch { throw mediaUploadError('OSS 连接失败，请重试上传', 502, 'OSS_UPLOAD_FAILED') }
  if (!response.ok) { await response.arrayBuffer(); throw mediaUploadError('OSS 操作失败，请检查存储权限后重试', 502, 'OSS_UPLOAD_FAILED') }
  return response
}
async function discardMediaUpload(session) {
  const query = session.uploaded ? {} : { uploadId: session.uploadId }
  const response = await requireOssResponse(session.ossKey, { method: 'DELETE', query })
  await response.arrayBuffer()
}
async function startMediaUpload(input) {
  for (const [id, session] of mediaUploadSessions) {
    if (Date.now() - session.updatedAt > 60 * 60 * 1000 && !session.busy) {
      mediaUploadSessions.delete(id)
      if (!session.result) void discardMediaUpload(session).catch(() => {})
    }
  }
  if ([...mediaUploadSessions.values()].filter((session) => !session.result).length >= 8) throw mediaUploadError('同时上传的媒体过多，请稍后重试', 429)
  const kind = input.kind === 'audio' ? 'audio' : input.kind === 'video' ? 'video' : ''
  const extension = extname(String(input.name || '')).toLowerCase()
  if (!kind || (kind === 'video' ? extension !== '.mp4' || input.type !== 'video/mp4' : !['.mp3', '.m4a'].includes(extension) || !/^audio\/(mpeg|mp3|mp4|x-m4a|m4a)$/.test(input.type))) throw mediaUploadError('请选择 MP4 视频或 MP3/M4A 音频')
  const sizeBytes = Number(input.sizeBytes)
  const durationSeconds = Number(input.durationSeconds)
  const maxSize = kind === 'video' ? videoUploadMaxSize : 30 * 1024 * 1024
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 24 || sizeBytes > maxSize) throw mediaUploadError(kind === 'video' ? '视频不可为空，且须在 2GB 以内' : '音频不可为空，且须在 30MB 以内')
  if (kind === 'video' && (!Number.isFinite(durationSeconds) || durationSeconds <= 0)) throw mediaUploadError('视频时长无效，请选择可播放的 MP4 文件')
  const previewSeconds = Number(input.previewSeconds ?? 60)
  if (kind === 'audio' && (!Number.isInteger(previewSeconds) || previewSeconds < 1 || previewSeconds > 60)) throw mediaUploadError('试听时长须为 1 至 60 秒')
  const ossKey = `${kind === 'video' ? 'video' : 'audio'}/${crypto.randomBytes(16).toString('hex')}${extension}`
  const response = await requireOssResponse(ossKey, { method: 'POST', query: { uploads: '' }, headers: { 'Content-Type': input.type } })
  const xml = await response.text()
  const uploadId = xml.match(/<UploadId>([a-zA-Z0-9_-]+)<\/UploadId>/)?.[1]
  if (!uploadId) throw mediaUploadError('OSS 未返回有效的上传任务', 502, 'OSS_UPLOAD_FAILED')
  const id = crypto.randomBytes(16).toString('hex')
  mediaUploadSessions.set(id, { kind, name: `upload${extension}`, type: input.type, previewSeconds, ossKey, uploadId, sizeBytes, durationSeconds: kind === 'video' ? Math.ceil(durationSeconds) : 0, parts: new Map(), updatedAt: Date.now(), busy: false })
  return { id, partSize: mediaUploadPartSize, partCount: Math.ceil(sizeBytes / mediaUploadPartSize) }
}
async function uploadMediaPart(req, session, partNumber) {
  const count = Math.ceil(session.sizeBytes / mediaUploadPartSize)
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > count || session.uploaded) throw mediaUploadError('媒体分片编号无效')
  const expectedSize = Math.min(mediaUploadPartSize, session.sizeBytes - (partNumber - 1) * mediaUploadPartSize)
  const buffer = await audioBody(req, mediaUploadPartSize)
  if (buffer.length !== expectedSize) throw mediaUploadError('媒体分片大小不匹配，请重新上传')
  if (partNumber === 1 && session.kind === 'video' && (buffer.length < 24 || buffer.toString('ascii', 4, 8) !== 'ftyp')) throw mediaUploadError('文件不是有效的 MP4 视频')
  const response = await requireOssResponse(session.ossKey, { method: 'PUT', query: { partNumber, uploadId: session.uploadId }, headers: { 'Content-Type': 'application/octet-stream', 'Content-MD5': crypto.createHash('md5').update(buffer).digest('base64') }, body: buffer })
  const etag = response.headers.get('etag')?.replace(/^"|"$/g, '')
  await response.arrayBuffer()
  if (!etag || !/^[a-fA-F0-9]{32}$/.test(etag)) throw mediaUploadError('OSS 未确认媒体分片，请重试', 502, 'OSS_UPLOAD_FAILED')
  session.parts.set(partNumber, etag)
  return { partNumber }
}
async function completeMediaUpload(session) {
  if (session.result) return session.result
  const count = Math.ceil(session.sizeBytes / mediaUploadPartSize)
  if (session.parts.size !== count) throw mediaUploadError('媒体分片尚未全部上传')
  if (!session.uploaded) {
    const parts = Array.from({ length: count }, (_, index) => `<Part><PartNumber>${index + 1}</PartNumber><ETag>"${session.parts.get(index + 1)}"</ETag></Part>`).join('')
    const response = await requireOssResponse(session.ossKey, { method: 'POST', query: { uploadId: session.uploadId }, headers: { 'Content-Type': 'application/xml', 'x-oss-object-acl': 'private' }, body: `<CompleteMultipartUpload>${parts}</CompleteMultipartUpload>` })
    const xml = await response.text()
    if (!/<CompleteMultipartUploadResult[\s>]/.test(xml) || /<Error[\s>]/.test(xml)) throw mediaUploadError('OSS 合并媒体失败，请重试', 502, 'OSS_UPLOAD_FAILED')
    session.uploaded = true
  }
  const head = await requireOssResponse(session.ossKey, { method: 'HEAD' })
  if (Number(head.headers.get('content-length')) !== session.sizeBytes) throw mediaUploadError('OSS 媒体大小核验失败，请重新上传', 502, 'OSS_UPLOAD_FAILED')
  if (session.kind === 'audio') {
    const response = await requireOssResponse(session.ossKey, { method: 'GET' })
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length !== session.sizeBytes) throw mediaUploadError('OSS 音频大小核验失败，请重新上传', 502, 'OSS_UPLOAD_FAILED')
    session.result = await storeAudioUploadInOss({ name: session.name, type: session.type, previewSeconds: session.previewSeconds, buffer }, readData())
    // The validated full audio and clipped preview now have their final names.
    void discardMediaUpload(session).catch(() => {})
  } else session.result = { ossKey: session.ossKey, sizeBytes: session.sizeBytes, durationSeconds: session.durationSeconds, storage: 'oss' }
  return session.result
}
async function storeAudioUploadInOss(input, data) {
  let result
  let saved = false
  try {
    result = uploadPrivateAudio(input)
    const uploaded = await Promise.all([uploadPrivateAudioToOss(result.audioFile), uploadPrivateAudioToOss(result.previewFile)])
    if (!uploaded.every(Boolean)) throw mediaUploadError('音频上传 OSS 失败，未保存，请重试', 502, 'OSS_UPLOAD_FAILED')
    // The 60s excerpt is public content: publish it under the immutable public prefix.
    if (!await uploadPublicAudioToOss(result.previewFile)) throw mediaUploadError('音频试听上传 OSS 公开域名失败，请重试', 502, 'OSS_PUBLIC_AUDIO_SYNC_FAILED')
    removePrivateAudioFiles(result)
    data.audioUploads = Array.isArray(data.audioUploads) ? data.audioUploads : []
    data.audioUploads.push({ ...result, storage: 'oss' })
    await saveData(data)
    saved = true
    return { ...result, storage: 'oss' }
  } catch (error) {
    if (result && !saved) {
      data.audioUploads = (data.audioUploads || []).filter((upload) => upload.audioFile !== result.audioFile)
      await Promise.allSettled([result.audioFile, result.previewFile].map(async (name) => { const response = await ossMediaRequest(`audio/${name}`, { method: 'DELETE' }); await response.arrayBuffer() }))
      await Promise.allSettled([`public/audio/${result.previewFile}`].map(async (key) => { const response = await ossMediaRequest(key, { method: 'DELETE' }); await response.arrayBuffer() }))
    }
    throw error
  } finally { if (result) { try { removePrivateAudioFiles(result) } catch { console.error('Temporary audio cleanup failed') } } }
}
function normalizeGuideVideo(input, index) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const text = (value, max = 300) => String(value ?? '').trim().slice(0, max)
  const video = {
    id: text(source.id, 120) || `guide-video-${index + 1}`,
    category: text(source.category, 40) || 'attraction',
    sort: Number.isFinite(Number(source.sort)) ? Math.max(0, Math.round(Number(source.sort))) : 0,
    attractionId: text(source.attractionId, 120),
    albumId: text(source.albumId, 120),
    section: text(source.section, 64),
    episode: Number.isFinite(Number(source.episode)) ? Math.max(0, Math.round(Number(source.episode))) : 0,
    title: text(source.title, 200),
    description: text(source.description, 2000),
    cover: text(source.cover, 300),
    ossKey: text(source.ossKey, 300).replace(/^\/+/, ''),
    durationSeconds: Number.isFinite(Number(source.durationSeconds)) && Number(source.durationSeconds) > 0 ? Math.round(Number(source.durationSeconds)) : 0,
    sizeBytes: Number.isFinite(Number(source.sizeBytes)) && Number(source.sizeBytes) > 0 ? Math.round(Number(source.sizeBytes)) : 0,
    status: source.status === 'published' ? 'published' : 'unpublished',
    createdAt: text(source.createdAt, 40) || new Date().toISOString(),
  }
  // 真人景点讲解独立展示；旧数据中的混合专辑关联也不对外下发。
  if (video.category !== 'humanities') {
    video.albumId = ''
    video.section = ''
    video.episode = 0
  }
  video.titleTw = text(source.titleTw, 200) || video.title
  video.titleEn = text(source.titleEn, 200) || video.title
  video.descriptionTw = text(source.descriptionTw, 2000) || video.description
  video.descriptionEn = text(source.descriptionEn, 2000) || video.description
  return video
}
function guideVideoValidationError(video) {
  if (!video.title) return '请填写视频标题'
  if (!['attraction', 'humanities'].includes(video.category)) return '请选择景点讲解或希腊人文影集分类'
  if (video.status === 'published' && !video.ossKey) return '发布前需填写 OSS 文件路径'
  if (video.status === 'published' && video.category === 'attraction' && !video.attractionId) return '景点讲解发布前需关联景点'
  return ''
}
function normalizeGuideVideoAlbum(input, index) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const text = (value, max = 300) => String(value ?? '').trim().slice(0, max)
  const sections = (Array.isArray(source.sections) ? source.sections : []).map((section, position) => {
    const item = section && typeof section === 'object' && !Array.isArray(section) ? section : {}
    const normalized = {
      key: text(item.key, 64),
      title: text(item.title, 200),
      sort: Number.isFinite(Number(item.sort)) ? Math.max(0, Math.round(Number(item.sort))) : position + 1,
    }
    return { ...normalized, titleTw: text(item.titleTw, 200) || normalized.title, titleEn: text(item.titleEn, 200) || normalized.title }
  }).filter((section) => section.key)
  const album = {
    id: text(source.id, 120) || `guide-video-album-${index + 1}`,
    title: text(source.title, 200),
    description: text(source.description, 2000),
    cover: text(source.cover, 300),
    sections,
    sort: Number.isFinite(Number(source.sort)) ? Math.max(0, Math.round(Number(source.sort))) : 0,
    status: source.status === 'published' ? 'published' : 'unpublished',
    createdAt: text(source.createdAt, 40) || new Date().toISOString(),
  }
  album.titleTw = text(source.titleTw, 200) || album.title
  album.titleEn = text(source.titleEn, 200) || album.title
  album.descriptionTw = text(source.descriptionTw, 2000) || album.description
  album.descriptionEn = text(source.descriptionEn, 2000) || album.description
  return album
}
function guideVideoAlbumValidationError(album) {
  if (!album.title) return '请填写专辑名称'
  return ''
}
function publicGuideVideoAlbums(data) {
  return (data.guideVideoAlbums || []).filter((album) => album.status === 'published').map(normalizeGuideVideoAlbum).sort((a, b) => a.sort - b.sort).map((album) => ({ id: album.id, title: album.title, titleTw: album.titleTw, titleEn: album.titleEn, description: album.description, descriptionTw: album.descriptionTw, descriptionEn: album.descriptionEn, cover: album.cover, sort: album.sort, status: album.status, sections: album.sections }))
}
function publicGuideVideos(data) {
  const attractionCoverById = new Map((data.attractions || []).map((item) => [item.id, item.image]))
  return (data.guideVideos || []).filter((video) => video.status === 'published').map(normalizeGuideVideo).sort((a, b) => a.sort - b.sort).map((video) => ({ id: video.id, category: video.category, sort: video.sort, attractionId: video.attractionId, albumId: video.albumId, section: video.section, episode: video.episode, title: video.title, titleTw: video.titleTw, titleEn: video.titleEn, description: video.description, descriptionTw: video.descriptionTw, descriptionEn: video.descriptionEn, cover: video.cover, durationSeconds: video.durationSeconds, accessUrl: `/api/miniprogram/video/${encodeURIComponent(video.id)}/access` })).map((video) => ({ ...video, cover: video.cover || (video.category === 'attraction' ? attractionCoverById.get(video.attractionId) || '' : '') }))
}
function normalizeTravelGuideDocs(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const docs = {}
  for (const [key, value] of Object.entries(source)) {
    const cleanKey = String(key || '').trim().slice(0, 64)
    if (!cleanKey || typeof value !== 'string' || !value.trim()) continue
    const trimmed = value.trim()
    // 绝对 URL 原样保留；站内路径统一为带前导斜杠的 /docs/…（MpApp 端相对路径会自动补 apiBase）。
    docs[cleanKey] = /^(https?:)?\/\//i.test(trimmed) ? trimmed : `/${trimmed.replace(/^\.?\/+/, '')}`
  }
  return docs
}
const DEFAULT_HOME_EYEBROW = 'GREECE TRAVEL BUTLER · TAILOR-MADE JOURNEYS'
const DEFAULT_HOME_TITLE = '只为一生美好回忆'
const DEFAULT_HOME_DESCRIPTION = '希腊在地人文与行程咨询服务。雅典在地团队，一对一中文顾问，提供文化、行程与语言陪同咨询。'
const MINIPROGRAM_SERVICE_ACTIONS = ['customization', 'guide', 'vehicle', 'knowledge', 'business', 'travel-guide']
// Service icons live on the public OSS prefix; the keys match the ones the
// media migration uploaded (and must keep matching batch C's defaults).
const MINIPROGRAM_SERVICE_ICON = 'https://sy-mpapp.oss-cn-shenzhen.aliyuncs.com/public/images/miniprogram-service-icons/'
const DEFAULT_MINIPROGRAM_SERVICE_ENTRIES = [
  { key: 'customization', title: { 'zh-CN': '行程定制', 'zh-TW': '行程定製', en: 'Trip planning' }, subtitle: { 'zh-CN': '资讯咨询', 'zh-TW': '資訊諮詢', en: 'Trip advice' }, iconImage: `${MINIPROGRAM_SERVICE_ICON}entry-customization.opt.webp` },
  { key: 'guide', title: { 'zh-CN': '古迹讲解', 'zh-TW': '古蹟講解', en: 'Heritage guide' }, subtitle: { 'zh-CN': '预约咨询', 'zh-TW': '預約諮詢', en: 'Booking advice' }, iconImage: `${MINIPROGRAM_SERVICE_ICON}entry-guide.opt.webp` },
  { key: 'vehicle', title: { 'zh-CN': '在地用车', 'zh-TW': '在地用車', en: 'Local transport' }, subtitle: { 'zh-CN': '资源对接', 'zh-TW': '資源對接', en: 'Local resources' }, iconImage: `${MINIPROGRAM_SERVICE_ICON}entry-vehicle.opt.webp` },
  { key: 'knowledge', title: { 'zh-CN': '文史知识库', 'zh-TW': '文史知識庫', en: 'Cultural knowledge' }, subtitle: { 'zh-CN': '免费预览', 'zh-TW': '免費預覽', en: 'Free preview' }, iconImage: `${MINIPROGRAM_SERVICE_ICON}entry-knowledge.opt.webp` },
  { key: 'business', title: { 'zh-CN': '希腊商旅', 'zh-TW': '希臘商旅', en: 'Business travel' }, subtitle: { 'zh-CN': '随行咨询', 'zh-TW': '隨行諮詢', en: 'Travel support' }, iconImage: `${MINIPROGRAM_SERVICE_ICON}entry-business.opt.webp` },
  { key: 'travel-guide', title: { 'zh-CN': '出行指南', 'zh-TW': '出行指南', en: 'Travel guide' }, subtitle: { 'zh-CN': '实用攻略', 'zh-TW': '實用攻略', en: 'Practical guide' }, iconImage: `${MINIPROGRAM_SERVICE_ICON}entry-travel-guide.svg` },
]

function writeRuntimeImage(filename, buffer) {
  mkdirSync(runtimeImageDir, { recursive: true })
  writeFileSync(join(runtimeImageDir, filename), buffer)
}
async function toWebpOrOriginal(buffer, contentType) {
  if (contentType === 'image/webp') return { buffer, extension: 'webp' }
  try {
    const sharpModule = await import('sharp')
    const sharp = sharpModule.default || sharpModule
    const optimized = await sharp(buffer).rotate().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer()
    if (!optimized.length || optimized.length >= buffer.length) return { buffer, extension: contentType === 'image/jpeg' ? 'jpg' : 'png' }
    return { buffer: optimized, extension: 'webp' }
  } catch {
    return { buffer, extension: contentType === 'image/jpeg' ? 'jpg' : 'png' }
  }
}
function corsHeaders() { return { ...(allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin, Vary: 'Origin' } : {}), 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Mini-Program-Env' } }
// 应急媒体域改写：阿里云 OSS bucket 停用时，把响应里公开图片/文档的 OSS URL
// 在序列化输出时改写为官网自身域名（本地 public/images|docs 已有一一对应的文件）。
// 仅输出改写，存储不动；未配置 SY_MEDIA_ORIGIN_OVERRIDE 时零行为变化；public/audio 不改写。
const mediaOriginOverride = String(process.env.SY_MEDIA_ORIGIN_OVERRIDE || '').trim().replace(/\/+$/, '')
const OSS_PUBLIC_IMAGES_PREFIX = 'https://sy-mpapp.oss-cn-shenzhen.aliyuncs.com/public/images/'
const OSS_PUBLIC_DOCS_PREFIX = 'https://sy-mpapp.oss-cn-shenzhen.aliyuncs.com/public/docs/'
function rewriteMediaText(value) {
  if (!mediaOriginOverride || typeof value !== 'string' || !value.includes('sy-mpapp.oss-cn-shenzhen.aliyuncs.com/public/')) return value
  return value.split(OSS_PUBLIC_IMAGES_PREFIX).join(`${mediaOriginOverride}/images/`).split(OSS_PUBLIC_DOCS_PREFIX).join(`${mediaOriginOverride}/docs/`)
}
function rewriteMediaUrlsDeep(value) {
  if (!mediaOriginOverride) return value
  if (typeof value === 'string') return rewriteMediaText(value)
  if (Array.isArray(value)) return value.map((entry) => rewriteMediaUrlsDeep(entry))
  if (value && typeof value === 'object') {
    // 克隆而非原地改写：payload 常是内存缓存里的同一对象，原地改会污染存储源。
    const out = {}
    for (const [key, entry] of Object.entries(value)) out[key] = rewriteMediaUrlsDeep(entry)
    return out
  }
  return value
}
function json(res, status, body) { res.writeHead(status, { ...corsHeaders(), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(rewriteMediaUrlsDeep(body))) }
function text(res, status, body, contentType) { res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=300' }); res.end(body) }
// After the OSS migration audio files may no longer live on disk; stream them through
// from OSS (signed, short-TTL) so every deployed client keeps its byte-level contract.
async function proxyOssAudio(req, res, name, cors) {
  const url = ossAudioReadUrl(name, 120)
  if (!url) return false
  try {
    const upstream = await fetch(url, { headers: req.headers.range ? { Range: String(req.headers.range) } : {} })
    if (upstream.status === 416) {
      const contentRange = upstream.headers.get('content-range')
      await upstream.arrayBuffer()
      res.writeHead(416, { ...cors, 'Accept-Ranges': 'bytes', 'Content-Length': '0', 'Cache-Control': 'private, no-store', ...(contentRange ? { 'Content-Range': contentRange } : {}) }).end()
      return true
    }
    if (!upstream.ok || !upstream.body) { await upstream.body?.cancel(); return false }
    const headers = { ...cors, 'Content-Type': upstream.headers.get('content-type') || (name.endsWith('.mp3') ? 'audio/mpeg' : 'audio/mp4'), 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store' }
    for (const header of ['Content-Length', 'Content-Range']) { const value = upstream.headers.get(header); if (value) headers[header] = value }
    res.writeHead(upstream.status, headers)
    const { Readable } = await import('node:stream')
    Readable.fromWeb(upstream.body).pipe(res)
    return true
  } catch { return false }
}
function isGuideBooking(lead) { return lead.leadType === 'guide-booking' || Boolean(lead.guideSlug) }
function isMiniProgramBooking(lead) { return ['miniprogram', 'wechat-miniprogram'].includes(lead.platform) || ['miniprogram', 'wechat-miniprogram'].includes(lead.source) || lead.leadType === 'mini-program-booking' }
function leadsOfType(leads, leadType) { return leadType ? leads.filter((lead) => lead.leadType === leadType) : leads }
function isAdmin(req) {
  const auth = req.headers.authorization || ''
  if (!auth.startsWith('Bearer ')) return false
  return verifyAdminSessionToken(auth.slice(7), adminSessionSecret, adminTokenTtlMs)
}
const ticketsFeedToken = String(process.env.SY_TICKETS_BOT_TOKEN || '')
// 机器人只读工单：长期令牌，不做会话；没配置就一律拒绝，避免接口裸奔。
function ticketsFeedAuthorized(req) {
  if (!ticketsFeedToken) return false
  const auth = String(req.headers.authorization || '')
  if (!auth.startsWith('Bearer ')) return false
  const given = crypto.createHash('sha256').update(auth.slice(7).trim()).digest()
  const expected = crypto.createHash('sha256').update(ticketsFeedToken).digest()
  return crypto.timingSafeEqual(given, expected)
}
function workTicketFeedItem(ticket, base) {
  migrateWorkTicketNoteToThread(ticket)
  const attachments = (Array.isArray(ticket.attachments) ? ticket.attachments : []).map((entry) => ({
    name: entry.name,
    url: /^https:\/\//i.test(entry.url) ? entry.url : `${base}/${String(entry.url || '').replace(/^\.?\/+/, '')}`,
    kind: entry.kind === 'doc' ? 'doc' : 'image',
    size: Number(entry.size) || 0,
  }))
  return {
    id: ticket.id,
    title: ticket.title,
    body: ticket.body || '',
    requester: ticket.requester,
    requesterName: ticket.requesterName || '',
    priority: ticket.priority,
    status: ticket.status,
    expectedAt: ticket.expectedAt || '',
    attachments,
    note: '',
    thread: (Array.isArray(ticket.thread) ? ticket.thread : []).map((entry) => ({
      ask: entry.ask || '',
      askAt: entry.askAt || '',
      askBy: entry.askBy || 'admin',
      answer: entry.answer || '',
      answerAt: entry.answerAt || '',
      answerBy: entry.answerBy || '',
    })),
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  }
}
function workTicketFeedMarkdown(items) {
  const label = { pending: '待处理', in_progress: '处理中', done: '已完成', cancelled: '已取消' }
  const priority = { high: '高', normal: '普通', low: '低' }
  if (!items.length) return '# SY 工单\n\n当前没有符合条件的工单。\n'
  const blocks = items.map((ticket) => {
    const head = `## [${label[ticket.status] || ticket.status}] ${ticket.title}`
    const meta = [`- ID：${ticket.id}`, `- 提出人：${ticket.requesterName || ticket.requester}`, `- 优先级：${priority[ticket.priority] || ticket.priority}`, `- 期望完成：${ticket.expectedAt || '未设置'}`, `- 更新时间：${ticket.updatedAt}`].join('\n')
    const att = ticket.attachments.length ? `\n\n附件：\n${ticket.attachments.map((entry) => `- ${entry.name}：${entry.url}`).join('\n')}` : ''
    const threadBlock = (Array.isArray(ticket.thread) ? ticket.thread : []).length
      ? `\n\n处理对话：\n${ticket.thread.map((entry, index) => {
        const askTime = entry.askAt ? `（${entry.askAt}）` : ''
        const question = `Q${index + 1}${askTime}：${entry.ask || '（未填写）'}`
        const answer = entry.answer
          ? `A${index + 1}${entry.answerAt ? `（${entry.answerAt}）` : ''}：${entry.answer}`
          : `A${index + 1}：（待处理）`
        return `${question}\n${answer}`
      }).join('\n\n')}`
      : ''
    return `${head}\n${meta}\n\n${ticket.body || '（未填写正文）'}${att}${threadBlock}`
  })
  return `# SY 工单（${items.length}）\n\n${blocks.join('\n\n---\n\n')}\n`
}
function attractionAiEnabled() {
  // Explicit opt-in so the same build can run in any environment; otherwise disabled.
  return process.env.SY_LOCAL_ASSISTANT_ENABLED === 'true' && Boolean(process.env.SY_SENSENOVA_API_KEY)
}
function isMiniProgramLead(input) { return ['wechat-miniprogram', 'miniprogram'].includes(input.platform) || ['wechat-miniprogram', 'miniprogram'].includes(input.source) }
function miniProgramAccessPayload() {
  return { accessEnabled: true, title: '正常访问', message: '小程序服务正常。' }
}
function miniProgramSimulationEnabled() { return process.env.SY_MINIPROGRAM_SIMULATION_ENABLED === 'true' }
function miniProgramRealPayEnabled() { return process.env.SY_MINIPROGRAM_REAL_PAY_ENABLED === 'true' && realPayRequestReady(wechatPay) }
function plannerDepositTestMode() { return process.env.NODE_ENV === 'test' && process.env.SY_PLANNER_PAY_TEST_MODE === '1' }
function plannerDepositEnabled() {
  const testMode = plannerDepositTestMode()
  const flag = process.env.SY_PLANNER_DEPOSIT_ENABLED === 'true' || (testMode && process.env.SY_PLANNER_DEPOSIT_TEST_ENABLED === '1')
  return Boolean(flag && realPayNotifyReady(wechatPay))
}
function plannerDepositPublicConfig(data) {
  const fees = normalizeServiceFlowFees(data.settings?.serviceFlowFees)
  return { ...plannerDepositConfig(fees, plannerDepositEnabled(), data.settings?.plannerDepositContent), paymentEnvironment: plannerDepositTestMode() ? 'test' : 'production' }
}
function plannerDepositOrders(data) {
  data.plannerDepositOrders = Array.isArray(data.plannerDepositOrders) ? data.plannerDepositOrders : []
  return data.plannerDepositOrders
}
function plannerDepositUser(data, req) { return miniProgramUserFromRequest(req, data) }
function plannerDepositTermsSnapshot(config, tier) {
  return { ...config.terms, quoteVersion: config.quoteVersion, tierId: tier.id, tierLabel: tier.label, amountFen: tier.amountFen, currency: 'CNY' }
}
function plannerDepositActiveForUser(data, userId, tierId) {
  return plannerDepositOrders(data).find((order) => order.userId === userId && order.tierId === tierId && ['pending_payment', 'review_required'].includes(order.status)) || null
}
function plannerDepositByRequest(data, userId, idempotencyHash, intentHash) {
  const orders = plannerDepositOrders(data)
  const byIdempotencyKey = orders.find((order) => order.userId === userId && (order.idempotencyKeyHashes || []).includes(idempotencyHash)) || null
  const byIntentId = orders.find((order) => order.userId === userId && (order.intentIdHashes || []).includes(intentHash)) || null
  if (byIdempotencyKey && byIntentId && byIdempotencyKey.id !== byIntentId.id) return { conflict: true }
  return byIdempotencyKey || byIntentId
}
function bindPlannerRetryKeys(order, idempotencyHash, intentHash) {
  order.idempotencyKeyHashes = [...new Set([...(order.idempotencyKeyHashes || []), idempotencyHash])]
  order.intentIdHashes = [...new Set([...(order.intentIdHashes || []), intentHash])]
  order.updatedAt = new Date().toISOString()
}
function plannerPaymentMatches(order, transaction) { return providerTransactionMatches(order, transaction, wechatPay) }
async function reconcilePlannerDeposit(data, order) {
  if (!order || order.status !== 'pending_payment' || !order.orderNo) return null
  try {
    let transaction = await queryWechatTransaction(wechatPay, order.orderNo)
    if (transaction.trade_state === 'NOTPAY' && Date.parse(order.expiresAt || '') <= Date.now()) {
      await closeWechatTransaction(wechatPay, order.orderNo)
      transaction = await queryWechatTransaction(wechatPay, order.orderNo)
    }
    if (transaction.trade_state === 'SUCCESS') {
      if (!plannerPaymentMatches(order, transaction)) {
        order.status = 'review_required'
        order.reviewReason = 'WECHAT_PAY_ORDER_MISMATCH'
        order.updatedAt = new Date().toISOString()
        await saveData(data)
        return transaction
      }
      applyPlannerPaymentSuccess(order, transaction)
    } else {
      applyPlannerPaymentNonSuccess(order, transaction)
    }
    await saveData(data)
    return transaction
  } catch (error) {
    console.warn('[planner-deposit] status query unresolved', error.code || error.message)
    order.lastPaymentCheckAt = new Date().toISOString()
    return null
  }
}
function plannerOrderDetailResponse(order) {
  return { order: plannerPublicOrder(order), paymentState: order.status === 'pending_payment' ? 'pending' : order.status, paymentEnvironment: plannerDepositTestMode() ? 'test' : 'production' }
}
function miniProgramSimulationDisabled(res) { return json(res, 404, { code: 'MINIPROGRAM_SIMULATION_DISABLED', error: '模拟商品服务未开启' }) }
function miniProgramPaymentUnavailable(res) { return json(res, 503, { code: 'MINIPROGRAM_PAYMENT_NOT_CONFIGURED', error: '微信支付服务尚未配置' }) }
function simulationTokenSecret() { return process.env.SY_MINIPROGRAM_SIMULATION_SECRET || miniProgramTokenSecret }
function normalizeSimulationPhone(value) {
  const raw = String(value || '').trim().replace(/[\s()-]/g, '')
  const phone = raw.startsWith('+') ? raw : (/^1\d{10}$/.test(raw) ? `+86${raw}` : `+${raw}`)
  if (!/^\+\d{7,20}$/.test(phone)) throw new Error('请输入有效测试手机号')
  return phone
}
function simulationPhoneHash(phone) { return crypto.createHmac('sha256', simulationTokenSecret()).update(phone).digest('hex') }
function createSimulationToken(phone) {
  const now = Math.floor(Date.now() / 1000); const phoneHash = simulationPhoneHash(phone); const payload = { sub: `sim-phone-${phoneHash.slice(0, 20)}`, phone, phoneHash, iat: now, exp: now + 24 * 60 * 60 }; const encoded = encodeTokenPart(payload); const signature = crypto.createHmac('sha256', simulationTokenSecret()).update(encoded).digest('base64url'); return `smpv1.${encoded}.${signature}`
}
function verifySimulationToken(token) {
  try {
    const [version, encoded, signature] = String(token || '').split('.'); if (version !== 'smpv1' || !encoded || !signature || !simulationTokenSecret()) return null
    const expected = crypto.createHmac('sha256', simulationTokenSecret()).update(encoded).digest('base64url'); const actualBuffer = Buffer.from(signature); const expectedBuffer = Buffer.from(expected); if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return null
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')); if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null
    const phone = normalizeSimulationPhone(payload.phone); const phoneHash = simulationPhoneHash(phone); return phoneHash === payload.phoneHash ? { key: `phone-${phoneHash}`, userId: payload.sub, phone, phoneHash } : null
  } catch { return null }
}
function defaultMiniProgramKnowledgeConfig() {
  return {
    trialSeconds: 60,
    products: {
      attraction: { enabled: false, productType: 'attraction', name: '景点单篇讲解', price: 9.9, currency: 'CNY' },
      city: { enabled: false, productType: 'city', name: '城市景点通行', price: 69.9, currency: 'CNY' },
      album: { enabled: false, productType: 'album', name: '文史专辑（已停售）', price: 9.9, currency: 'CNY' },
      membership: { enabled: false, productType: 'membership', name: '终身会员', price: 99, currency: 'CNY' },
      annualMembership: { enabled: true, productType: 'annualMembership', name: '年会员', price: 199, currency: 'CNY', durationDays: 365 },
      guideVideo: { enabled: true, productType: 'guideVideo', name: '游览攻略视频', price: 168, currency: 'CNY' },
      expertTrack: { enabled: false, productType: 'expertTrack', name: '真人讲解', price: 0, currency: 'CNY' },
    },
  }
}
function miniProgramKnowledgeConfig(data) {
  const fallback = defaultMiniProgramKnowledgeConfig()
  const configured = data.settings?.miniprogramKnowledge || {}
  const products = Object.fromEntries(Object.entries(fallback.products).map(([key, product]) => {
    const value = configured.products?.[key] || {}
    return [key, {
      ...product,
      ...value,
      // Fixed-price products; stale admin settings cannot revive or reprice them.
      enabled: key === 'annualMembership' || key === 'guideVideo',
      productType: key,
      name: String(value.name || product.name).trim().slice(0, 120),
      price: key === 'annualMembership' ? 199 : key === 'guideVideo' ? 168 : (Number.isFinite(Number(value.price)) && Number(value.price) >= 0 ? Number(value.price) : product.price),
      ...(key === 'annualMembership' ? { durationDays: 365 } : {}),
      currency: 'CNY',
    }]
  }))
  const trialSeconds = Number(configured.trialSeconds)
  return { trialSeconds: Number.isInteger(trialSeconds) && trialSeconds >= 0 && trialSeconds <= 3600 ? trialSeconds : fallback.trialSeconds, products, simulation: miniProgramSimulationEnabled(), payment: miniProgramRealPayEnabled() ? 'wechat-v3' : null }
}
function simulationUserIdentity(req) {
  if (!miniProgramSimulationEnabled()) return null
  const auth = String(req.headers.authorization || '')
  if (auth.startsWith('Bearer smpv1.')) return verifySimulationToken(auth.slice('Bearer '.length))
  const header = String(req.headers['x-sy-simulation-user'] || '')
  const raw = header || (auth.startsWith('Bearer sim-') ? auth.slice('Bearer '.length) : '')
  const key = raw.replace(/^sim[-_:]/i, '').trim().toLowerCase()
  return /^[a-z0-9][a-z0-9_-]{0,40}$/.test(key) ? { key } : null
}
function simulationState(data) {
  data.miniprogramSimulation = data.miniprogramSimulation || {}
  data.miniprogramSimulation.orders = Array.isArray(data.miniprogramSimulation.orders) ? data.miniprogramSimulation.orders : []
  return data.miniprogramSimulation
}
function publishedAttractionIds(data) { return (data.attractions || []).filter((item) => item.status === 'published').map((item) => item.id) }
function paidCommerceEntitlements(data, member) {
  // Historical orders remain visible for accounting, but confer no playback rights.
  const unlockedCities = member ? [...new Set((data.cities || []).filter((city) => city.status === 'published' && city.enabled !== false && (data.attractions || []).some((attraction) => attraction.city === city.id && attraction.status === 'published')).map((city) => city.id))] : []
  const unlockedAlbums = member ? [...new Set((data.audioAlbums || []).filter((album) => album.status === 'published' && (data.audioTracks || []).some((track) => track.albumId === album.id && track.category === 'heritage' && track.status === 'published')).map((album) => album.id))] : []
  const unlockedAttractions = member ? publishedAttractionIds(data) : []
  const unlockedExpertTracks = member ? [...new Set((data.audioTracks || []).filter((track) => track.category === 'expert' && track.status === 'published').map((track) => track.id))] : []
  return { unlockedAttractions, unlockedCities, unlockedAlbums, unlockedExpertTracks }
}
function videoEntitlements(data, paidOrders, member) {
  // 2026-10-29 rule change: the guide video is a standalone purchase; annual
  // members no longer get it for free. Only per-video purchases unlock it.
  const all = [...new Set((data.guideVideos || []).filter((video) => video.status === 'published').map((video) => video.id))]
  const purchased = [...new Set(paidOrders.filter((order) => order.productType === 'guideVideo' && order.videoId).map((order) => order.videoId))]
  return { unlockedVideos: all.filter((id) => purchased.includes(id)) }
}
function isHumanitiesVideo(video) {
  return video?.category === 'humanities'
}
function videoEntitled(video, entitlements) {
  // 2026-11-16 rule change: 漫游希腊/人文影集 are annual-member only (no standalone
  // purchase). Attraction guide videos still need an explicit per-video purchase,
  // and membership does not unlock them.
  if (isHumanitiesVideo(video)) return Boolean(entitlements?.member)
  return Boolean(video && entitlements?.unlockedVideos?.includes(video.id))
}
function commercePurchaseTarget(productType, input, data) {
  if (productType === 'annualMembership') return { label: '' }
  if (productType === 'guideVideo') {
    const videoId = String(input?.videoId || '').trim()
    if (!videoId) return { error: 'VIDEO_ID_REQUIRED', message: '请指定要购买的攻略视频' }
    const video = (data.guideVideos || []).find((item) => item.id === videoId && item.status === 'published')
    if (!video) return { error: 'VIDEO_NOT_FOUND', message: '攻略视频不存在或未发布' }
    if (isHumanitiesVideo(video)) return { error: 'VIDEO_NOT_PURCHASABLE', message: '希腊人文影集需开通年会员观看，不单独出售' }
    return { label: video.title, videoId }
  }
  return { error: 'PAYMENT_PRODUCT_UNAVAILABLE', message: '仅售年会员（199元/365天）与游览攻略视频（168元），其他内容商品已停售' }
}
const membershipYearMs = 365 * 24 * 60 * 60 * 1000
function membershipOrderExpiry(order) {
  if (order?.productType !== 'annualMembership') return 0
  const explicit = Date.parse(order.membershipExpiresAt || '')
  if (Number.isFinite(explicit)) return explicit
  const paidAt = Date.parse(order.paidAt || order.createdAt || '')
  return Number.isFinite(paidAt) ? paidAt + membershipYearMs : 0
}
function membershipSummary(orders, now = Date.now(), override = null) {
  const ordinary = { member: false, membershipCanRenew: true, memberLabel: '普通用户', memberExpiresAt: '' }
  if (override?.type === 'none') return ordinary
  const paid = (orders || []).filter((order) => order.status === 'paid')
  const annualUntilMs = override?.type === 'annualMembership'
    ? Date.parse(override.expiresAt || '')
    : paid.reduce((latest, order) => Math.max(latest, membershipOrderExpiry(order)), 0)
  if (!Number.isFinite(annualUntilMs) || annualUntilMs <= now) return ordinary
  return { member: true, membershipCanRenew: true, memberLabel: '年会员', memberExpiresAt: new Date(annualUntilMs).toISOString() }
}
function assignAnnualMembershipPeriod(order, priorOrders, paidAt) {
  if (order?.productType !== 'annualMembership') return
  const paidAtMs = Date.parse(paidAt || order.paidAt || new Date().toISOString())
  if (!Number.isFinite(paidAtMs)) return
  const currentUntil = (priorOrders || []).filter((item) => item !== order && item.status === 'paid' && item.productType === 'annualMembership').reduce((latest, item) => Math.max(latest, membershipOrderExpiry(item)), 0)
  const startsAt = Math.max(paidAtMs, currentUntil)
  order.membershipStartsAt = new Date(startsAt).toISOString()
  order.membershipExpiresAt = new Date(startsAt + membershipYearMs).toISOString()
}
function simulationFixtureOrders(data, userKey) {
  const attractionId = publishedAttractionIds(data)[0] || ''
  const config = miniProgramKnowledgeConfig(data)
  if (userKey === 'attraction' && attractionId) return [{ id: `sim-fixture-attraction-${attractionId}`, testUser: userKey, status: 'paid', productType: 'attraction', attractionId, name: config.products.attraction.name, price: config.products.attraction.price, currency: config.products.attraction.currency, createdAt: '2026-01-01T00:00:00.000Z', paidAt: '2026-01-01T00:00:00.000Z' }]
  if (userKey === 'membership') return [{ id: 'sim-fixture-membership', testUser: userKey, status: 'paid', productType: 'membership', attractionId: '', name: config.products.membership.name, price: config.products.membership.price, currency: config.products.membership.currency, createdAt: '2026-01-01T00:00:00.000Z', paidAt: '2026-01-01T00:00:00.000Z' }]
  if (userKey === 'annual' || userKey === 'annual-membership') return [{ id: 'sim-fixture-annual-membership', testUser: userKey, status: 'paid', productType: 'annualMembership', attractionId: '', name: config.products.annualMembership.name, price: config.products.annualMembership.price, currency: config.products.annualMembership.currency, createdAt: new Date().toISOString(), paidAt: new Date().toISOString(), membershipExpiresAt: new Date(Date.now() + membershipYearMs).toISOString() }]
  return []
}
function simulationOrders(data, identity) { return [...(identity.phoneHash ? [] : simulationFixtureOrders(data, identity.key)), ...simulationState(data).orders.filter((order) => identity.phoneHash ? order.phoneHash === identity.phoneHash : order.testUser === identity.key)] }
function publicSimulationOrder(order) {
  const { testUser, phoneHash, verifiedPhone, ...safe } = order
  const phone = verifiedPhone || safe.phone || ''
  return { simulation: true, ...safe, phone, phoneMasked: phone ? maskPhone(phone) : null }
}
function simulationEntitlements(data, identity) {
  const orders = simulationOrders(data, identity)
  const paidOrders = orders.filter((order) => order.status === 'paid')
  const membership = membershipSummary(paidOrders, Date.now(), identity.userId ? (data.miniprogramUsers || []).find((user) => user.id === identity.userId)?.membershipOverride : null)
  const member = membership.member
  const commerce = paidCommerceEntitlements(data, member)
  return {
    simulation: true,
    testUser: identity.key,
    user: { id: identity.userId || `sim-${identity.key}`, phoneBound: Boolean(identity.phone), phoneMasked: identity.phone ? maskPhone(identity.phone) : null },
    member,
    memberLabel: membership.memberLabel,
    memberExpiresAt: membership.memberExpiresAt,
    purchases: paidOrders.map((order) => ({ orderId: order.id, productType: order.productType, name: order.name || '', attractionId: order.attractionId || '', cityId: order.cityId || '', albumId: order.albumId || '', trackId: order.trackId || '', videoId: order.videoId || '', status: order.status, purchasedAt: order.paidAt || order.createdAt })),
    ...commerce,
    ...videoEntitlements(data, paidOrders, member),
    favorites: [],
    history: [],
    orders: orders.map(publicSimulationOrder),
  }
}
function paymentOrders(data) {
  data.miniprogramOrders = Array.isArray(data.miniprogramOrders) ? data.miniprogramOrders : []
  return data.miniprogramOrders
}
function publicPaymentOrder(order) {
  const { openid, phoneHash, ...safe } = order
  return { ...safe, phoneMasked: order.phone ? maskPhone(order.phone) : null }
}
function realPaymentOrders(data, user) {
  return paymentOrders(data).filter((order) => order.userId === user.id)
}
function realPaymentEntitlements(data, user) {
  const orders = realPaymentOrders(data, user)
  const paidOrders = orders.filter((order) => order.status === 'paid')
  const membership = membershipSummary(paidOrders, Date.now(), user.membershipOverride)
  const member = membership.member
  const commerce = paidCommerceEntitlements(data, member)
  return {
    simulation: false,
    payment: 'wechat-v3',
    user: publicMiniProgramUser(user),
    member,
    memberLabel: membership.memberLabel,
    memberExpiresAt: membership.memberExpiresAt,
    purchases: paidOrders.map((order) => ({ orderId: order.id, productType: order.productType, name: order.name || '', attractionId: order.attractionId || '', cityId: order.cityId || '', albumId: order.albumId || '', trackId: order.trackId || '', videoId: order.videoId || '', status: order.status, purchasedAt: order.paidAt || order.createdAt })),
    ...commerce,
    ...videoEntitlements(data, paidOrders, member),
    favorites: [],
    history: [],
    orders: orders.map(publicPaymentOrder)
  }
}
function miniProgramCommerceUser(req, data) {
  if (miniProgramSimulationEnabled()) return null
  return miniProgramUserFromRequest(req, data)
}
function realPaymentProduct(data, productType, target) {
  const product = miniProgramKnowledgeConfig(data).products[productType]
  if (!product || product.enabled === false) return null
  const amountTotal = amountToFen(product.price)
  if (!amountTotal) return null
  const targetLabel = target?.label ? ` · ${target.label}` : ''
  return { ...product, amountTotal, description: `${product.name}${targetLabel}`.replace(/[（(]模拟[）)]/g, '').trim().slice(0, 127) || '景点文史知识讲解' }
}
function realPaymentOrderResponse(data, user, order, extra = {}) {
  return { simulation: false, payment: 'wechat-v3', order: publicPaymentOrder(order), entitlements: realPaymentEntitlements(data, user), ...extra }
}
async function refreshRealPaymentOrder(data, order) {
  if (!order || order.status !== 'pending' || !order.outTradeNo) return null
  try {
    const transaction = await queryWechatTransaction(wechatPay, order.outTradeNo)
    order.wechatTradeState = transaction.trade_state
    order.wechatTradeStateDescription = transaction.trade_state_desc || ''
    if (transaction.trade_state === 'SUCCESS') {
      order.status = 'paid'
      order.transactionId = transaction.transaction_id || order.transactionId || ''
      order.paidAt = order.paidAt || transaction.success_time || new Date().toISOString()
      assignAnnualMembershipPeriod(order, realPaymentOrders(data, { id: order.userId }), order.paidAt)
    } else if (['CLOSED', 'REVOKED'].includes(transaction.trade_state)) {
      order.status = 'closed'
      order.closedAt = order.closedAt || new Date().toISOString()
    } else if (transaction.trade_state === 'PAYERROR') {
      order.status = 'failed'
      order.failedAt = order.failedAt || new Date().toISOString()
    }
    order.updatedAt = new Date().toISOString()
    await saveData(data)
    return transaction
  } catch (error) {
    console.warn('[wechat-pay] order query failed', error.code || error.message)
    return null
  }
}
function simulationUserRequired(res) { return json(res, 401, { code: 'MINIPROGRAM_SIMULATION_USER_REQUIRED', error: '请先使用手机号创建模拟测试会话' }) }
function simulationProduct(data, productType, target) {
  const product = miniProgramKnowledgeConfig(data).products[productType]
  if (!product || product.enabled === false) return null
  const amountTotal = amountToFen(product.price)
  if (!amountTotal) return null
  const targetLabel = target?.label ? ` · ${target.label}` : ''
  return { ...product, amountTotal, description: `${product.name}${targetLabel}`.replace(/[（(]模拟[）)]/g, '').trim().slice(0, 127) }
}
function simulationOrderResponse(data, identity, order, extra = {}) { return { simulation: true, order: publicSimulationOrder(order), entitlements: simulationEntitlements(data, identity), ...extra } }
function miniProgramConfigReady() { return Boolean(process.env.WX_APPID && process.env.WX_APP_SECRET && miniProgramTokenSecret) }
function encodeTokenPart(value) { return Buffer.from(JSON.stringify(value)).toString('base64url') }
function createMiniProgramToken(userId) { const now = Math.floor(Date.now() / 1000); const payload = { sub: userId, iat: now, exp: now + 30 * 24 * 60 * 60 }; const encoded = encodeTokenPart(payload); const signature = crypto.createHmac('sha256', miniProgramTokenSecret).update(encoded).digest('base64url'); return `mpv1.${encoded}.${signature}` }
function verifyMiniProgramToken(token) { try { const [version, encoded, signature] = String(token || '').split('.'); if (version !== 'mpv1' || !encoded || !signature || !miniProgramTokenSecret) return null; const expected = crypto.createHmac('sha256', miniProgramTokenSecret).update(encoded).digest('base64url'); const actualBuffer = Buffer.from(signature); const expectedBuffer = Buffer.from(expected); if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return null; const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')); return payload.exp > Math.floor(Date.now() / 1000) ? payload : null } catch { return null } }
function validMiniNickname(value) { const nickname = String(value || '').trim(); if (!nickname || nickname.length > 64 || /^(微信用户|微信用户\d+|用户|用户\d{4})$/u.test(nickname)) return ''; return nickname }
function adminMiniUserPayload(input = {}, current = {}) { const nickname = validMiniNickname(input.nickname ?? current.nickname); if (!nickname) return null; const rawPhone = String(input.phone ?? '').trim(); if (rawPhone && !/^\+?[\d\s()-]{7,24}$/.test(rawPhone)) return null; return { nickname, ...(rawPhone ? { phone: rawPhone.replace(/[^\d+]/g, '') } : {}) } }
function miniProfile(input = {}) { const nickname = validMiniNickname(input.nickname); const avatarUrl = String(input.avatarUrl || '').trim().slice(0, 500); return { nickname, avatarUrl: /^https:\/\//i.test(avatarUrl) ? avatarUrl : '' } }
function fallbackMiniNickname() { return `用户${crypto.randomInt(1000, 10000)}` }
function publicMiniProgramUser(user) { return { id: user.id, phoneBound: Boolean(user.phone), phoneMasked: user.phone ? maskPhone(user.phone) : null, nickname: user.nickname || fallbackMiniNickname(), avatarUrl: user.avatarUrl || '' } }
// Only self-authenticated account endpoints return the full number; shared/public user payloads stay masked.
function authenticatedMiniProgramUser(user) { return { ...publicMiniProgramUser(user), phoneFull: user.phone || null } }
function maskPhone(phone) { const value = String(phone || ''); return value.length > 7 ? `${value.slice(0, 3)}****${value.slice(-4)}` : '****' }
function miniProgramUserFromRequest(req, data) { const auth = req.headers.authorization || ''; if (!auth.startsWith('Bearer ')) return null; const payload = verifyMiniProgramToken(auth.slice(7)); if (!payload) return null; return (data.miniprogramUsers || []).find((user) => user.id === payload.sub) || null }
function id(prefix = 'item') { return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}` }
async function wechatRequest(path, options = {}) { const response = await fetch(`${wechatApiBase}${path}`, { ...options, signal: AbortSignal.timeout(8000) }); const payload = await response.json(); if (!response.ok || payload.errcode) throw new Error(payload.errmsg || '微信接口请求失败'); return payload }
async function exchangeMiniProgramCode(code) { if (!miniProgramConfigReady()) throw new Error('小程序登录服务尚未配置'); const params = new URLSearchParams({ appid: process.env.WX_APPID, secret: process.env.WX_APP_SECRET, js_code: code, grant_type: 'authorization_code' }); const payload = await wechatRequest(`/sns/jscode2session?${params}`); if (!payload.openid) throw new Error('微信登录 code 无效'); return payload }
async function getWechatAccessToken() { if (wechatAccessToken.value && wechatAccessToken.expiresAt > Date.now() + 60_000) return wechatAccessToken.value; const params = new URLSearchParams({ grant_type: 'client_credential', appid: process.env.WX_APPID, secret: process.env.WX_APP_SECRET }); const payload = await wechatRequest(`/cgi-bin/token?${params}`); if (!payload.access_token) throw new Error('微信服务凭证获取失败'); wechatAccessToken = { value: payload.access_token, expiresAt: Date.now() + Number(payload.expires_in || 7200) * 1000 }; return wechatAccessToken.value }
async function exchangePhoneCode(code) { const accessToken = await getWechatAccessToken(); return wechatRequest(`/wxa/business/getuserphonenumber?access_token=${encodeURIComponent(accessToken)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }) }
function normalizedPhone(phoneInfo = {}) { const raw = phoneInfo.phoneNumber || (phoneInfo.countryCode && phoneInfo.purePhoneNumber ? `+${phoneInfo.countryCode}${phoneInfo.purePhoneNumber}` : phoneInfo.purePhoneNumber); const phone = String(raw || '').replace(/[^\d+]/g, ''); if (!/^\+?\d{7,20}$/.test(phone)) throw new Error('微信未返回有效手机号'); return phone.startsWith('+') ? phone : `+${phone}` }
function ensureMiniCollections(user) { user.travelers = Array.isArray(user.travelers) ? user.travelers : []; user.documents = Array.isArray(user.documents) ? user.documents : []; user.coupons = Array.isArray(user.coupons) ? user.coupons : []; return user }
function maskPassport(value) { const passport = String(value || ''); return passport.length > 4 ? `${passport.slice(0, 2)}****${passport.slice(-2)}` : (passport ? '****' : '') }
function safeTraveler(item, masked = false) { return { id: item.id, name: item.name, relation: item.relation || '', passportNo: masked ? maskPassport(item.passportNo) : (item.passportNo || ''), createdAt: item.createdAt, updatedAt: item.updatedAt } }
function safeDocument(item, masked = false) { return { id: item.id, name: item.name, passportNo: masked ? maskPassport(item.passportNo) : (item.passportNo || ''), expiry: item.expiry || '', visaStatus: item.visaStatus || '', createdAt: item.createdAt, updatedAt: item.updatedAt } }
function editableSensitive(value, current) { const text = String(value ?? '').trim(); return text.includes('*') ? String(current || '') : text.slice(0, 64) }
function travelerPayload(input = {}, current = {}) { const name = String(input.name ?? current.name ?? '').trim().slice(0, 64); if (!name) return null; return { name, relation: String(input.relation ?? current.relation ?? '').trim().slice(0, 32), passportNo: editableSensitive(input.passportNo, current.passportNo) } }
function documentPayload(input = {}, current = {}) { const name = String(input.name ?? current.name ?? '').trim().slice(0, 64); if (!name) return null; return { name, passportNo: editableSensitive(input.passportNo, current.passportNo), expiry: String(input.expiry ?? current.expiry ?? '').trim().slice(0, 32), visaStatus: String(input.visaStatus ?? current.visaStatus ?? '').trim().slice(0, 32) } }
function miniProgramProfile(data, user) { ensureMiniCollections(user); const leads = data.leads.filter((lead) => lead.userId === user.id); const appointments = leads.filter((lead) => ['guide-booking', 'vehicle-consultation'].includes(lead.leadType)).length; const trips = leads.filter((lead) => ['customization', 'business-travel'].includes(lead.leadType)).length; return { user: publicMiniProgramUser(user), stats: { appointments, trips, coupons: user.coupons.length, profiles: user.travelers.length + user.documents.length } } }
function couponPayload(input = {}, current = {}) { const title = String(input.title ?? current.title ?? '').trim().slice(0, 80); if (!title) return null; return { title, description: String(input.description ?? current.description ?? '').trim().slice(0, 240), code: String(input.code ?? current.code ?? '').trim().slice(0, 64), expiresAt: String(input.expiresAt ?? current.expiresAt ?? '').trim().slice(0, 32), status: String(input.status ?? current.status ?? 'active').trim().slice(0, 24) } }
function safeCoupon(item) { return { id: item.id, title: item.title, description: item.description || '', code: item.code || '', expiresAt: item.expiresAt || '', status: item.status || 'active', createdAt: item.createdAt, updatedAt: item.updatedAt } }
// Admin console payloads add phoneFull for operators; public/self payloads stay masked (see publicMiniProgramUser).
function adminMiniUserSummary(data, user) { const profile = miniProgramProfile(data, user); const leads = data.leads.filter((lead) => lead.userId === user.id); const membership = membershipSummary(paymentOrders(data).filter((order) => order.userId === user.id), Date.now(), user.membershipOverride); return { ...profile.user, phoneFull: user.phone || null, ...membership, membershipOverrideType: user.membershipOverride?.type || 'auto', membershipOverrideExpiresAt: user.membershipOverride?.expiresAt || '', stats: profile.stats, leadCount: leads.length, createdAt: user.createdAt, updatedAt: user.updatedAt } }
function adminPaymentOrder(data, order) {
  const user = (data.miniprogramUsers || []).find((item) => item.id === order.userId)
  const { openid, phone, ...safe } = order
  const membership = user ? membershipSummary(paymentOrders(data).filter((item) => item.userId === user.id), Date.now(), user.membershipOverride) : { member: false, memberLabel: '普通用户', memberExpiresAt: '' }
  const currency = String(order.currency || 'CNY').toUpperCase()
  const amount = Number.isFinite(Number(order.amountTotal)) ? Number(order.amountTotal) / 100 : Number(order.price)
  const productName = order.productName || order.name || order.description || ({ attraction: '景点单篇讲解', city: '城市景点通行', album: '文史专辑', membership: '终身会员', annualMembership: '年会员' })[order.productType] || order.productType || '未知商品'
  return {
    ...safe,
    orderNo: order.outTradeNo || order.orderNo || order.id || '',
    userId: order.userId || null,
    nickname: user?.nickname || order.userNickname || order.userId || '未知用户',
    userNickname: user?.nickname || order.userNickname || order.userId || '未知用户',
    productName,
    amount: Number.isFinite(amount) ? `${currency === 'CNY' ? '¥' : `${currency} `}${amount.toFixed(2)}` : '',
    phoneMasked: phone ? maskPhone(phone) : (user?.phone ? maskPhone(user.phone) : null),
    ...membership
  }
}
function adminPaymentMembers(data) {
  const orders = paymentOrders(data)
  return (data.miniprogramUsers || []).flatMap((user) => {
    const paidMemberships = orders.filter((order) => order.userId === user.id && order.status === 'paid' && order.productType === 'annualMembership').sort((a, b) => String(a.paidAt || a.createdAt || '').localeCompare(String(b.paidAt || b.createdAt || '')))
    const membership = membershipSummary(paidMemberships, Date.now(), user.membershipOverride)
    if (!membership.member) return []
    const latest = paidMemberships.at(-1)
    return [{ id: user.id, nickname: user.nickname || user.id, phoneMasked: user.phone ? maskPhone(user.phone) : null, memberLabel: membership.memberLabel, memberExpiresAt: membership.memberExpiresAt, paidAt: latest?.paidAt || latest?.createdAt || null, orderId: latest?.id || null, outTradeNo: latest?.outTradeNo || null, orderCount: orders.filter((order) => order.userId === user.id).length, unlockedAttractions: publishedAttractionIds(data).length, createdAt: user.createdAt || null }]
  }).sort((a, b) => String(b.paidAt || '').localeCompare(String(a.paidAt || '')))
}
function beijingWindowStart(days) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]))
  return Date.UTC(parts.year, parts.month - 1, parts.day) - (8 * 60 * 60 * 1000) - ((days - 1) * 24 * 60 * 60 * 1000)
}
function adminCommerceStats(data) {
  const orders = paymentOrders(data)
  const paidOrders = orders.filter((order) => order.status === 'paid')
  const members = new Set((data.miniprogramUsers || []).filter((user) => membershipSummary(paidOrders.filter((order) => order.userId === user.id), Date.now(), user.membershipOverride).member).map((user) => user.id))
  const amountTotalFen = (items) => items.reduce((total, order) => total + (Number(order.amountTotal) || 0), 0)
  const buildWindow = (days) => {
    const start = beijingWindowStart(days)
    const inWindow = (value) => value && new Date(value).getTime() >= start
    const windowOrders = orders.filter((order) => inWindow(order.createdAt))
    const windowPaid = windowOrders.filter((order) => order.status === 'paid')
    const windowMembers = new Set(windowPaid.filter((order) => order.productType === 'annualMembership' && members.has(order.userId) && inWindow(order.paidAt || order.createdAt)).map((order) => order.userId).filter(Boolean))
    return { orderCount: windowOrders.length, paidOrderCount: windowPaid.length, memberCount: windowMembers.size, amountTotalFen: amountTotalFen(windowPaid), amount: amountTotalFen(windowPaid) / 100 }
  }
  return { totals: { orderCount: orders.length, paidOrderCount: paidOrders.length, memberCount: members.size, amountTotalFen: amountTotalFen(paidOrders), amount: amountTotalFen(paidOrders) / 100 }, windows: { today: buildWindow(1), last7Days: buildWindow(7), last30Days: buildWindow(30) } }
}
// Mini Program user overview for the admin dashboard. Totals/member counts are computed here so the
// console never derives them from a paginated list payload; new-user windows reuse beijingWindowStart.
function adminMiniUserStats(data) {
  const users = Array.isArray(data.miniprogramUsers) ? data.miniprogramUsers : []
  const paidOrders = paymentOrders(data).filter((order) => order.status === 'paid')
  const memberIds = new Set(users.filter((user) => membershipSummary(paidOrders.filter((order) => order.userId === user.id), Date.now(), user.membershipOverride).member).map((user) => user.id))
  const phoneBoundUsers = users.filter((user) => String(user.phone || '').trim()).length
  const totalUsers = users.length
  const memberUsers = memberIds.size
  const newUsersInWindow = (days) => {
    const start = beijingWindowStart(days)
    return users.filter((user) => {
      const created = Date.parse(user.createdAt || '')
      return Number.isFinite(created) && created >= start
    }).length
  }
  const rate = (count) => totalUsers ? Math.round((count / totalUsers) * 1000) / 10 : 0
  return {
    totalUsers,
    phoneBoundUsers,
    phoneBoundRate: rate(phoneBoundUsers),
    memberUsers,
    ordinaryUsers: Math.max(totalUsers - memberUsers, 0),
    windows: { today: { newUsers: newUsersInWindow(1) }, last7Days: { newUsers: newUsersInWindow(7) }, last30Days: { newUsers: newUsersInWindow(30) } }
  }
}
function adminPaymentSummary(data) { return { items: paymentOrders(data).map((order) => adminPaymentOrder(data, order)).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))), members: adminPaymentMembers(data) } }
function adminMiniRecords(data, collection) { return (data.miniprogramUsers || []).flatMap((user) => { ensureMiniCollections(user); return user[collection].map((item) => ({ ...((collection === 'travelers' ? safeTraveler : collection === 'documents' ? safeDocument : safeCoupon)(item, true)), userId: user.id, userNickname: user.nickname || user.id })) }) }
function findMiniRecord(data, collection, itemId) { for (const user of data.miniprogramUsers || []) { ensureMiniCollections(user); const item = user[collection].find((entry) => entry.id === itemId); if (item) return { user, items: user[collection], item } } return null }
async function body(req, limit = 1024 * 1024) {
  let raw = ''
  for await (const chunk of req) { raw += chunk; if (raw.length > limit) throw new Error('payload too large') }
  return raw ? JSON.parse(raw) : {}
}
async function rawBody(req, limit = 1024 * 1024) {
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    length += buffer.length
    if (length > limit) throw new Error('payload too large')
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}
async function audioBody(req, limit = 30 * 1024 * 1024) {
  if (Number(req.headers['content-length']) > limit) throw new Error('payload too large')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('payload too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function handleWechatPayNotify(req, res) {
  if (!realPayNotifyReady(wechatPay)) return miniProgramPaymentUnavailable(res)
  const raw = await rawBody(req)
  if (!verifyWechatNotify(wechatPay, req.headers, raw)) return json(res, 401, { code: 'WECHAT_PAY_NOTIFY_SIGNATURE_INVALID', error: '微信支付回调验签失败' })
  try {
    const envelope = JSON.parse(raw)
    const transaction = JSON.parse(decryptWechatNotify(wechatPay, envelope.resource || {}))
    const data = readData()
    const order = plannerDepositOrders(data).find((item) => item.orderNo === transaction.out_trade_no)
    if (order) {
      // A verified paid order is immutable; later non-success or contradictory
      // callbacks are acknowledged without changing the settled state.
      if (order.status === 'paid') return json(res, 200, { code: 'SUCCESS', message: '成功' })
      if (transaction.trade_state === 'SUCCESS') {
        if (!plannerPaymentMatches(order, transaction)) {
          order.status = 'review_required'
          order.reviewReason = 'WECHAT_PAY_ORDER_MISMATCH'
          order.updatedAt = new Date().toISOString()
          await saveData(data)
          return json(res, 400, { code: 'PLANNER_PAYMENT_MISMATCH', error: '支付订单校验失败' })
        }
        if (order.status !== 'pending_payment') {
          order.status = 'review_required'
          order.reviewReason = 'LATE_VERIFIED_SUCCESS_AFTER_FINAL_STATE'
          order.updatedAt = new Date().toISOString()
          await saveData(data)
          return json(res, 400, { code: 'PLANNER_PAYMENT_REQUIRES_REVIEW', error: '支付状态冲突，需人工核对' })
        }
        applyPlannerPaymentSuccess(order, transaction)
        await saveData(data)
        return json(res, 200, { code: 'SUCCESS', message: '成功' })
      }
      if (order.status === 'pending_payment') {
        applyPlannerPaymentNonSuccess(order, transaction)
        await saveData(data)
      }
      return json(res, 200, { code: 'SUCCESS', message: '成功' })
    }
    const contentOrder = paymentOrders(data).find((item) => item.outTradeNo === transaction.out_trade_no)
    if (!contentOrder) return json(res, 404, { code: 'WECHAT_PAY_ORDER_NOT_FOUND', error: '支付订单不存在' })
    if (transaction.appid !== wechatPay.appid || transaction.mchid !== wechatPay.mchid || Number(transaction.amount?.total) !== Number(contentOrder.amountTotal)) return json(res, 400, { code: 'WECHAT_PAY_ORDER_MISMATCH', error: '支付订单校验失败' })
    if (transaction.trade_state === 'SUCCESS') {
      contentOrder.status = 'paid'
      contentOrder.transactionId = transaction.transaction_id || contentOrder.transactionId || ''
      contentOrder.paidAt = contentOrder.paidAt || transaction.success_time || new Date().toISOString()
      assignAnnualMembershipPeriod(contentOrder, paymentOrders(data).filter((item) => item.userId === contentOrder.userId), contentOrder.paidAt)
      contentOrder.updatedAt = new Date().toISOString()
      await saveData(data)
    }
    return json(res, 200, { code: 'SUCCESS', message: '成功' })
  } catch (error) {
    return json(res, 400, { code: 'WECHAT_PAY_NOTIFY_DECRYPT_FAILED', error: error.message })
  }
}
function redact(value) {
  return String(value ?? '').replace(/Bearer\s+[^\s]+/gi, 'Bearer [REDACTED]').replace(/(password|secret|token|authorization)\s*[:=]\s*[^,\s]+/gi, '$1=[REDACTED]')
}
function leadNotificationText(lead) {
  const fields = Object.entries(lead).filter(([key]) => !['id', 'status'].includes(key)).map(([key, value]) => `${key}: ${redact(Array.isArray(value) ? value.join(', ') : value)}`)
  return fields.join('\n').slice(0, 12000)
}
function smtpCommand(socket, command, expected = /^2|^3/) {
  return new Promise((resolve, reject) => {
    const onData = (chunk) => {
      const lines = String(chunk).split(/\r?\n/).filter(Boolean)
      const line = lines.at(-1) || ''
      if (!expected.test(line)) { socket.off('data', onData); reject(new Error(`SMTP ${line.slice(0, 120)}`)); return }
      if (!line.startsWith(`${line.slice(0, 3)}-`)) { socket.off('data', onData); resolve(line) }
    }
    socket.on('data', onData)
    if (command) socket.write(`${command}\r\n`)
  })
}
async function sendSmtpMail(lead) {
  if (!smtpPassword) { console.warn('[mail] notification skipped: SMTP password is not configured'); return { sent: false, reason: 'not_configured' } }
  const subject = `[SY Website] 新表单提交 · ${lead.leadType || '咨询'}`
  const message = [`From: ${smtpUser}`, `To: ${notificationRecipient}`, `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`, 'Content-Type: text/plain; charset=UTF-8', 'MIME-Version: 1.0', '', leadNotificationText(lead)].join('\r\n')
  const socket = tls.connect({ host: smtpHost, port: smtpPort, servername: smtpHost, timeout: 8000 })
  await new Promise((resolve, reject) => { socket.once('secureConnect', resolve); socket.once('error', reject); socket.once('timeout', () => reject(new Error('SMTP connection timeout'))) })
  await smtpCommand(socket, null)
  await smtpCommand(socket, 'EHLO sy-greece.com')
  await smtpCommand(socket, 'AUTH LOGIN')
  await smtpCommand(socket, Buffer.from(smtpUser).toString('base64'))
  await smtpCommand(socket, Buffer.from(smtpPassword).toString('base64'))
  await smtpCommand(socket, `MAIL FROM:<${smtpUser}>`)
  await smtpCommand(socket, `RCPT TO:<${notificationRecipient}>`)
  await smtpCommand(socket, 'DATA')
  await smtpCommand(socket, `${message}\r\n.`)
  await smtpCommand(socket, 'QUIT')
  socket.end()
  return { sent: true }
}
async function sendLeadNotification(lead) {
  let lastError
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const result = await sendSmtpMail(lead)
      if (result.sent) console.info(`[mail] notification sent lead=${lead.id}`)
      return result
    } catch (error) { lastError = error; if (attempt < 3) await delay(attempt * 500) }
  }
  console.error(`[mail] notification failed lead=${lead.id} attempts=3 error=${redact(lastError?.message || lastError)}`)
  return { sent: false, reason: 'delivery_failed' }
}
async function multipartImage(req, limit = 6 * 1024 * 1024) {
  const contentType = String(req.headers['content-type'] || '')
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i)
  if (!boundaryMatch) throw new Error('头像上传格式无效')
  const boundary = Buffer.from(`--${boundaryMatch[1] || boundaryMatch[2]}`)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > limit) throw new Error('头像文件不能超过 6MB')
    chunks.push(buffer)
  }
  const payload = Buffer.concat(chunks)
  const headerEnd = payload.indexOf(Buffer.from('\r\n\r\n'))
  if (headerEnd < 0) throw new Error('头像上传内容无效')
  const fileStart = headerEnd + 4
  const fileEnd = payload.indexOf(Buffer.concat([Buffer.from('\r\n'), boundary]), fileStart)
  if (fileEnd < 0) throw new Error('头像上传内容不完整')
  const header = payload.slice(0, headerEnd).toString('utf8')
  const typeMatch = header.match(/\r\nContent-Type:\s*([^\r\n]+)/i)
  const mimeType = String(typeMatch?.[1] || '').trim().toLowerCase()
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(mimeType)) throw new Error('仅支持 PNG、JPG 或 WebP 头像')
  const image = payload.slice(fileStart, fileEnd)
  if (!image.length) throw new Error('头像文件为空')
  return { image, mimeType }
}
async function saveMiniProgramAvatar(data, req, image, mimeType) {
  const converted = await toWebpOrOriginal(image, mimeType)
  const filename = `mp-avatar-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}.${converted.extension}`
  writeRuntimeImage(filename, converted.buffer)
  // Avatars are public images too: publish to OSS and keep the local copy so a
  // release rollback still has the file and legacy /images paths keep working.
  const remoteUrl = await uploadPublicImageToOss(filename, converted.buffer)
  if (!remoteUrl && ossAudioConfigured()) {
    rmSync(join(runtimeImageDir, filename), { force: true })
    throw new Error('头像上传 OSS 失败，请稍后重试')
  }
  return remoteUrl || `${siteBase(data, req)}/images/${filename}`
}
function destinationAttractionIds(item = {}) {
  if (Array.isArray(item.attractionIds)) return [...new Set(item.attractionIds.map((value) => String(value || '').trim()).filter(Boolean))]
  if (Object.prototype.hasOwnProperty.call(item, 'attractionId')) {
    const value = String(item.attractionId || '').trim()
    return value ? [value] : []
  }
  return []
}
function homeSettings(data, imageUrl = (value) => value) {
  const settings = data.settings || {}
  const configuredBanners = Array.isArray(data.homeBanners) ? data.homeBanners : (Array.isArray(settings.homeBanners) ? settings.homeBanners : data.home?.banners)
  const banners = Array.isArray(configuredBanners)
    ? configuredBanners
      .filter((item) => item && item.enabled !== false && item.image)
      .map((item, index) => ({ ...item, id: item.id || `home-banner-${index + 1}`, sort: Number(item.sort || index + 1), image: imageUrl(item.image) }))
      .sort((a, b) => a.sort - b.sort)
    : []
  return {
    eyebrow: String(settings.homeEyebrow || DEFAULT_HOME_EYEBROW).trim(),
    title: String(settings.homeTitle || DEFAULT_HOME_TITLE).trim(),
    description: String(settings.homeDescription || DEFAULT_HOME_DESCRIPTION).trim(),
    banners,
  }
}
function normalizeHomeBanner(item = {}, fallbackSort = 1) {
  const sort = Number(item.sort)
  return {
    ...item,
    id: String(item.id || id('home-banner')),
    title: String(item.title || '').trim(),
    alt: String(item.alt || item.title || '').trim(),
    image: String(item.image || '').trim(),
    enabled: item.enabled !== false,
    sort: Number.isFinite(sort) && sort > 0 ? sort : fallbackSort,
  }
}
function setHomeBanners(data, banners) {
  const { homeBanners: _legacyHomeBanners, ...settings } = data.settings || {}
  data.settings = settings
  data.homeBanners = banners
  data.home = { ...(data.home || {}), banners }
}
function normalizeHeritageGuideBanner(item = {}, fallbackSort = 1) {
  const title = String(item.title || '').trim().slice(0, 180)
  const description = String(item.description || '').trim().slice(0, 1000)
  const alt = String(item.alt || title).trim().slice(0, 180)
  const image = String(item.image || '').trim().slice(0, 500)
  const sortValue = Number(item.sort)
  const sort = Number.isFinite(sortValue) && sortValue > 0 ? sortValue : fallbackSort
  return {
    id: String(item.id || id('heritage-guide-banner')),
    image,
    title,
    description,
    alt,
    enabled: item.enabled !== false,
    sort,
    ...(item.createdAt ? { createdAt: item.createdAt } : {}),
    ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
  }
}
function publicHeritageGuideBanners(data, imageUrl = (value) => value) {
  return (Array.isArray(data.heritageGuideBanners) ? data.heritageGuideBanners : [])
    .filter((item) => item && item.enabled !== false && String(item.image || '').trim())
    .map((item, index) => {
      const banner = normalizeHeritageGuideBanner(item, index + 1)
      return { id: banner.id, image: imageUrl(banner.image), title: banner.title, description: banner.description, alt: banner.alt || banner.title, enabled: true, sort: Number(banner.sort) }
    })
    .sort((a, b) => a.sort - b.sort)
}
function normalizeMiniprogramServiceEntry(item = {}, fallbackSort = 1) {
  const key = String(item.key || '').trim()
  if (!MINIPROGRAM_SERVICE_ACTIONS.includes(key)) throw new Error('请选择有效的小程序服务入口')
  const localeMap = (value) => Object.fromEntries(['zh-CN', 'zh-TW', 'en'].map((locale) => [locale, String(value?.[locale] || '').trim().slice(0, 160)]))
  const sortValue = Number(item.sort)
  return {
    id: String(item.id || key).trim().slice(0, 100),
    key,
    title: localeMap(item.title),
    subtitle: localeMap(item.subtitle),
    iconImage: String(item.iconImage || '').trim().slice(0, 500),
    enabled: item.enabled !== false,
    sort: Number.isFinite(sortValue) && sortValue > 0 ? Math.min(9999, sortValue) : fallbackSort,
    ...(item.createdAt ? { createdAt: item.createdAt } : {}),
    ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
  }
}
function defaultMiniprogramServiceEntries() {
  return DEFAULT_MINIPROGRAM_SERVICE_ENTRIES.map((item, index) => normalizeMiniprogramServiceEntry({ ...item, id: item.key, enabled: true, sort: index + 1 }, index + 1))
}
function publicMiniprogramServiceEntries(data, imageUrl = (value) => value) {
  return (Array.isArray(data.miniprogramServiceEntries) ? data.miniprogramServiceEntries : [])
    .filter((item) => item && item.enabled !== false && String(item.iconImage || '').trim())
    .map((item, index) => {
      const entry = normalizeMiniprogramServiceEntry(item, index + 1)
      return { id: entry.id, key: entry.key, title: entry.title, subtitle: entry.subtitle, iconImage: imageUrl(entry.iconImage), enabled: true, sort: entry.sort }
    })
    .sort((a, b) => a.sort - b.sort)
}
// 小程序分享卡：按页面路径配置转发标题与图片；未配置的页面由小程序沿用页面标题与首图。
const SHARE_CARD_ROUTES = [
  '/pages/index/index', '/pages/knowledge/knowledge', '/pages/attraction/detail', '/pages/attraction/visitor-section',
  '/pages/city/index', '/pages/city/spots', '/pages/video/index', '/pages/video/detail',
  '/pages/audio/detail', '/pages/audio/album', '/pages/audio/route', '/pages/audio/collection',
  '/pages/guide/guide', '/pages/travel-guide/travel-guide', '/pages/itinerary/index', '/pages/itinerary/detail',
  '/pages/vehicle/vehicle', '/pages/business/business', '/pages/customize/customize', '/pages/service-flow/service-flow',
  '/pages/luxury/detail', '/pages/membership/shop',
]
function normalizeShareCardRoute(value) {
  let route = String(value || '').trim()
  if (!route) return ''
  route = route.split('?')[0].split('#')[0].trim()
  route = route.replace(/\/+$/, '') || '/'
  return /^\/pages\/[a-z0-9-]+\/[a-z0-9-]+$/i.test(route) ? route : ''
}
function normalizeShareCardImage(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  if (/^https:\/\/[^\s"'<>]+$/i.test(raw)) return raw.slice(0, 500)
  const cleaned = raw.replace(/^\.\//, '').replace(/^\/+/, '')
  return /^images\/[\w./-]+$/.test(cleaned) ? cleaned.slice(0, 500) : ''
}
function normalizeShareCard(item = {}, fallbackSort = 1, index = 0) {
  const text = (value, max) => String(value ?? '').trim().slice(0, max)
  const sortValue = Number(item.sort)
  return {
    id: String(item.id || `share-card-${index + 1}`).trim().slice(0, 100),
    route: normalizeShareCardRoute(item.route),
    title: text(item.title, 64),
    titleTw: text(item.titleTw, 64),
    titleEn: text(item.titleEn, 64),
    description: text(item.description, 160),
    descriptionTw: text(item.descriptionTw, 160),
    descriptionEn: text(item.descriptionEn, 160),
    image: normalizeShareCardImage(item.image),
    sort: Number.isFinite(sortValue) && sortValue > 0 ? Math.min(9999, sortValue) : fallbackSort,
    status: item.status === 'published' ? 'published' : 'unpublished',
    ...(item.createdAt ? { createdAt: item.createdAt } : {}),
    ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
  }
}
function shareCardValidationError(card) {
  if (!card.route) return '请选择有效的小程序页面路径'
  if (String(card.image || '').trim() && !card.image) return '分享图片路径无效，请通过上传按钮重新选择图片'
  return ''
}
function publicShareCards(data, imageUrl = (value) => value) {
  return (Array.isArray(data.shareCards) ? data.shareCards : [])
    .map((item, index) => normalizeShareCard(item, index + 1, index))
    .filter((card) => card.status === 'published' && card.route)
    .map((card) => ({
      id: card.id,
      route: card.route,
      title: card.title,
      titleTw: card.titleTw,
      titleEn: card.titleEn,
      description: card.description,
      descriptionTw: card.descriptionTw,
      descriptionEn: card.descriptionEn,
      image: card.image ? imageUrl(card.image) : '',
      sort: card.sort,
      status: 'published',
    }))
    .sort((a, b) => a.sort - b.sort)
}
function normalizePublicDestination(item, cities, attractions) {
  const cityById = new Map(cities.map((city) => [city.id, city]))
  const explicitCityId = String(item.cityId || '').trim()
  const configuredAttractionIds = Object.prototype.hasOwnProperty.call(item, 'attractionIds') || Object.prototype.hasOwnProperty.call(item, 'attractionId')
  const requestedIds = destinationAttractionIds(item)
  const validAttractionIds = requestedIds.filter((attractionId) => attractions.some((attraction) => attraction.id === attractionId))
  let cityId = explicitCityId ? (cityById.has(explicitCityId) ? explicitCityId : '') : (cityById.has(item.id) ? item.id : '')
  if (!cityId) cityId = validAttractionIds.map((attractionId) => attractions.find((attraction) => attraction.id === attractionId)?.city).find((candidate) => cityById.has(candidate)) || ''
  const attractionIds = configuredAttractionIds
    ? validAttractionIds
    : cityId
      ? attractions.filter((attraction) => attraction.city === cityId).map((attraction) => attraction.id)
      : validAttractionIds
  const legacyAttractionId = Object.prototype.hasOwnProperty.call(item, 'attractionId')
    ? (validAttractionIds.includes(String(item.attractionId || '').trim()) ? String(item.attractionId).trim() : '')
    : undefined
  const result = { ...item, cityId, attractionIds, ...(Object.prototype.hasOwnProperty.call(item, 'attractionId') ? { attractionId: legacyAttractionId } : {}) }
  // MpApp 首页瓷贴契约：sort（小在前；未配置省略）、featured（仅 true 下发）
  if (Number.isFinite(Number(item.sort)) && Number(item.sort) > 0) result.sort = Math.floor(Number(item.sort))
  else delete result.sort
  if (item.featured === true) result.featured = true
  else delete result.featured
  if (item.hiddenGem === true) result.hiddenGem = true
  else delete result.hiddenGem
  return result
}
const miniProgramBannerHashCache = new Map()
function optimizedPublicImageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return value
  const source = value.trim()
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(source)) return value
  if (source.startsWith('/') && !/^\/images\//i.test(source)) return value
  const suffixIndex = source.search(/[?#]/)
  const pathname = suffixIndex < 0 ? source : source.slice(0, suffixIndex)
  const suffix = suffixIndex < 0 ? '' : source.slice(suffixIndex)
  const cleaned = pathname.replace(/^(?:\.\/|\/)?(?:public\/)?(?:images\/)+/i, '')
  if (!/\.(?:png|jpe?g|webp|svg)$/i.test(cleaned)) return value
  const optimized = cleaned.replace(/\.[^.\/]+$/, '.opt.webp')
  const filename = existsSync(join(runtimeImageDir, optimized)) ? optimized : cleaned
  const prefix = source.startsWith('/') ? '/images/' : './images/'
  return `${prefix}${filename}${suffix}`
}
function optimizePublicImageReferences(value) {
  if (Array.isArray(value)) return value.map(optimizePublicImageReferences)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, optimizePublicImageReferences(item)]))
  if (typeof value === 'string' && /^(?:\.\/|\/)?(?:public\/)?(?:images\/)+.+\.(?:png|jpe?g|webp|svg)(?:[?#].*)?$/i.test(value)) return optimizedPublicImageUrl(value)
  return value
}
function miniProgramBannerImage(value, imageUrl) {
  const normalized = imageUrl(value)
  if (typeof normalized !== 'string' || !normalized || normalized.startsWith('/') || /^(https?:)?\/\//i.test(normalized)) return normalized
  const filename = normalized.replace(/^(?:\.\/images\/|images\/)/, '')
  const match = filename.match(/^([a-z0-9][a-z0-9._-]*)\.(png|jpe?g)$/i)
  if (!match || !existsSync(join(runtimeImageDir, filename))) return normalized
  const sourcePath = join(runtimeImageDir, filename)
  const metadata = statSync(sourcePath)
  const cached = miniProgramBannerHashCache.get(sourcePath)
  let sourceHash = cached && cached.size === metadata.size && cached.mtimeMs === metadata.mtimeMs ? cached.hash : ''
  if (!sourceHash) {
    sourceHash = crypto.createHash('sha256').update(readFileSync(sourcePath)).digest('hex').slice(0, 10)
    miniProgramBannerHashCache.set(sourcePath, { size: metadata.size, mtimeMs: metadata.mtimeMs, hash: sourceHash })
  }
  const optimized = `${match[1]}.mp-${sourceHash}.webp`
  return existsSync(join(runtimeImageDir, optimized)) ? `./images/${optimized}` : normalized
}
function homeBannerPayload(input = {}, current = {}) {
  const title = String(input.title ?? current.title ?? '').trim().slice(0, 120)
  const description = String(input.description ?? current.description ?? '').trim().slice(0, 500)
  const alt = String(input.alt ?? current.alt ?? title).trim().slice(0, 180)
  const image = String(input.image ?? current.image ?? '').trim().slice(0, 500)
  if (!title || !description || !alt || !image) return null
  const sort = Math.max(1, Math.min(9999, Number(input.sort ?? current.sort ?? 1) || 1))
  // Optional jump target for the mini-program home banner, e.g. 'attraction:acropolis'.
  const link = String(input.link ?? current.link ?? '').trim().slice(0, 300)
  return { title, description, alt, image, link, enabled: input.enabled !== undefined ? input.enabled !== false : current.enabled !== false, sort, ...(current.createdAt ? { createdAt: current.createdAt } : {}) }
}
function publicHomeBanners(data) {
  const imageUrl = optimizedPublicImageUrl
  return homeSettings(data, (value) => miniProgramBannerImage(value, imageUrl)).banners.map((item) => ({ ...item, description: item.description || '', alt: item.alt || item.title, enabled: true, sort: Number(item.sort || 0) }))
}
const HOME_AUDIO_PREVIEW_PATH = /^\/audio\/[a-z0-9][a-z0-9._-]*\.(?:m4a|mp3|aac|wav)$/i
// Public excerpts are served by OSS (`<public base>/audio/<file>`) with an
// immutable cache; site paths stay accepted for legacy configs and OSS-less dev.
function homeAudioPreviewOssUrl(value) {
  if (typeof value !== 'string') return ''
  const base = ossPublicMediaBase()
  if (!base) return ''
  let url
  try { url = new URL(value.trim()) } catch { return '' }
  if (url.username || url.password || url.search || url.hash) return ''
  const target = `${url.origin}${url.pathname}`
  const audioPath = target.startsWith(`${base}/audio/`) ? target.slice(base.length) : ''
  return audioPath && HOME_AUDIO_PREVIEW_PATH.test(audioPath) ? target : ''
}
function homeAudioPreviewPath(value) {
  if (typeof value !== 'string') return ''
  let audioPath = value.trim()
  if (!audioPath) return ''
  if (audioPath.startsWith('https://')) {
    try {
      const url = new URL(audioPath)
      if (!['https://sy-greece.com', 'https://www.sy-greece.com'].includes(url.origin) || url.username || url.password || url.search || url.hash) return ''
      audioPath = url.pathname
    } catch { return '' }
  }
  if (!HOME_AUDIO_PREVIEW_PATH.test(audioPath)) return ''
  if (!existsSync(resolve(root, 'public', audioPath.slice(1)))) return ''
  return audioPath
}
// Upload the local excerpt to the OSS public prefix and return the absolute URL.
async function publishHomeAudioPreview(value) {
  const audioPath = homeAudioPreviewPath(value)
  if (!audioPath || !ossAudioConfigured()) return value
  const name = audioPath.slice('/audio/'.length)
  // Only excerpts may be published; a full recording must never become public.
  if (!isPublicAudioExcerpt(name)) throw Object.assign(new Error('首页试听必须使用试听片段文件（文件名含 preview），完整录音不能公读'), { status: 422, code: 'PUBLIC_AUDIO_EXCERPT_REQUIRED' })
  const uploaded = await uploadPublicAudioToOss(name, resolve(root, 'public', audioPath.slice(1)))
  if (!uploaded) throw Object.assign(new Error('OSS 公开音频同步失败，请稍后重试'), { status: 502, code: 'OSS_PUBLIC_AUDIO_SYNC_FAILED' })
  return publicAudioUrl(name) || value
}
function publicHomeAudioPreview(data) {
  const preview = data.home?.audioPreview
  if (!preview || preview.enabled === false) return null
  const kind = String(preview.kind || '').trim()
  const attractionId = String(preview.attractionId || '').trim()
  const seconds = Number(preview.previewSeconds)
  if (!attractionId || !Number.isInteger(seconds) || seconds < 1 || seconds > 60) return null
  const rawUrl = String(preview.previewUrl || '').trim()
  const ossUrl = homeAudioPreviewOssUrl(rawUrl)
  const audioPath = ossUrl ? '' : homeAudioPreviewPath(rawUrl)
  if (!ossUrl && !audioPath) return null
  // Private video URLs never enter this contract: only the separate public excerpt is published.
  const previewUrl = ossUrl || publicAudioUrl(audioPath.slice('/audio/'.length)) || (/^https:\/\//i.test(rawUrl) ? `https://sy-greece.com${audioPath}` : audioPath)
  if (kind === 'human-video-audio') {
    if (seconds !== 60) return null
    const source = (data.guideVideos || []).find((video) => video.id === preview.sourceVideoId && video.attractionId === attractionId && video.status === 'published')
    if (!source || Number(source.durationSeconds) < 60) return null
    return { sourceVideoId: source.id, attractionId, kind, previewUrl, previewSeconds: 60 }
  }
  if (kind === 'guide-audio') {
    const sourceAudioId = String(preview.sourceAudioId || preview.sourceVideoId || '').trim().slice(0, 120)
    if (!sourceAudioId) return null
    if (!(data.attractions || []).some((attraction) => attraction.id === attractionId)) return null
    // Emit both legacy id fields: clients read `sourceAudioId` first and keep
    // `sourceVideoId` for older adapters; either may be empty.
    return { kind, attractionId, sourceVideoId: String(preview.sourceVideoId || '').trim().slice(0, 120), sourceAudioId, previewUrl, previewSeconds: seconds }
  }
  return null
}
function publicHome(data) {
  const audioPreview = publicHomeAudioPreview(data)
  return {
    eyebrow: data.settings?.homeEyebrow || 'Greece Travel Butler',
    title: data.settings?.homeTitle || '希腊旅行管家',
    description: data.settings?.homeDescription || '希伴旅 · 只为一生美好回忆',
    banners: publicHomeBanners(data),
    ...(audioPreview ? { audioPreview } : {}),
  }
}
function managedHighlightImage(value) {
  const raw = typeof value === 'string' ? value.trim() : String(value?.url || value?.path || '').trim()
  if (!raw || raw.startsWith('//') || /[\\\u0000-\u001f]/.test(raw)) return ''
  if (/^https:\/\//i.test(raw)) {
    try { const url = new URL(raw); return url.protocol === 'https:' && !url.username && !url.password ? raw : '' } catch { return '' }
  }
  const filename = raw.replace(/^(?:\.\/|\/)?(?:images\/)+/i, '')
  if (!/^[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp)$/i.test(filename) || filename.split('/').includes('..')) return ''
  return `./images/${filename}`
}
function mergeAttractionHighlights(item, detail) {
  const saved = (Array.isArray(item.highlights) ? item.highlights : []).filter((entry) => entry && (entry.status == null || entry.status === 'published'))
  const mapped = Array.isArray(detail.highlights) ? detail.highlights : []
  if (!saved.length) return mapped.length ? mapped.map((highlight) => ({ ...highlight, image: managedHighlightImage(highlight.image) })) : null
  return saved.map((source, index) => {
    const matching = mapped.find((entry) => source.id && entry.id === source.id) || mapped[index] || {}
    const value = { ...matching }
    for (const key of ['name', 'nameTw', 'nameEn', 'desc', 'descTw', 'descEn']) {
      if (source[key] != null) value[key] = String(source[key]).trim().slice(0, 2000)
    }
    value.id = String(source.id || matching.id || `${item.id}-highlight-${index + 1}`).slice(0, 160)
    value.sort = Number.isFinite(Number(source.sort)) ? Number(source.sort) : (Number(matching.sort) || index + 1)
    value.image = managedHighlightImage(source.image) || managedHighlightImage(source.imageUrl) || managedHighlightImage(source.cover) || managedHighlightImage(matching.image)
    delete value.isDemo
    return value
  })
}
function demoAttractionContent(item, detail, imageUrl, page) {
  const exhibits = detail.exhibits?.length ? detail.exhibits : []
  const savedHighlights = mergeAttractionHighlights(item, detail)
  const highlights = (savedHighlights?.length ? savedHighlights : (detail.highlights || [])).filter((entry) => entry && (entry.status == null || entry.status === 'published'))
  const visitorInfo = { ...detail.visitorInfo }
  const visitorInfoSections = (detail.visitorInfoSections || []).map((section) => {
    const labels = page.visitorSections[section.id]
    return labels ? { ...section, title: labels.zh, titleTw: labels.tw, titleEn: labels.en } : section
  })
  const realFaq = String(item.guide?.faq || item.guide?.faqTw || item.guide?.faqEn || detail.visitorInfo?.faq || '').trim()
  if (realFaq) {
    const faq = { zh: String(item.guide?.faq || item.guide?.faqTw || item.guide?.faqEn || detail.visitorInfo?.faq || ''), tw: String(item.guide?.faqTw || item.guide?.faq || item.guide?.faqEn || detail.visitorInfo?.faq || ''), en: String(item.guide?.faqEn || item.guide?.faq || item.guide?.faqTw || detail.visitorInfo?.faq || '') }
    visitorInfo.faq = faq.zh; visitorInfo.faqTw = faq.tw; visitorInfo.faqEn = faq.en
    const html = sanitizeRichText(`<p>${escapeDetailText(faq.zh)}</p>`), htmlTw = sanitizeRichText(`<p>${escapeDetailText(faq.tw)}</p>`), htmlEn = sanitizeRichText(`<p>${escapeDetailText(faq.en)}</p>`)
    const labels = page.visitorSections.faq
    visitorInfoSections.push({ id: 'faq', kind: 'faq', title: labels.zh, titleTw: labels.tw, titleEn: labels.en, bodyHtml: html.html, bodyHtmlTw: htmlTw.html, bodyHtmlEn: htmlEn.html, nodes: html.nodes, nodesTw: htmlTw.nodes, nodesEn: htmlEn.nodes, sort: 5, status: 'published' })
  }
  const routes = detail.routes?.length ? detail.routes : []
  // Only real, published content is exposed: no demo fallbacks are fabricated for audio, routes, exhibits, highlights, summary or visitor info.
  const audioGuides = detail.audioGuides || []
  return { ...detail, summary: item.summary || '', visitorInfo, visitorInfoSections, exhibits, highlights, routes, audioGuides, demoFields: {} }
}
// Platform policy locks the route section hidden everywhere; the expert (游览攻略)
// section stays hidden unless the attraction opts in via showGuideVideo (e.g. the
// Acropolis long-form video entry requested on 2026-10-29).
function attractionHiddenSections(item) { return item?.showGuideVideo === true ? ['route'] : ['route', 'expert'] }
const CITY_AUDIO_CATEGORIES = ['route', 'online', 'expert']
// durationSeconds is the uploaded length. Preview clips and prose such as "约7分钟" are not durations.
function countedAudioDurationSeconds(value) {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : null
}
function namedPublicHighlight(entry) {
  return Boolean(entry && typeof entry === 'object' && ['name', 'nameTw', 'nameEn'].some((key) => String(entry[key] ?? '').trim()))
}
function cityContentStats(cities, attractions, rawTracks) {
  const durationById = new Map()
  for (const track of rawTracks || []) if (track?.id && !durationById.has(track.id)) durationById.set(track.id, track.durationSeconds)
  const statsByCity = new Map(cities.map((city) => [city.id, {
    attractionCount: 0, highlightCount: 0, audioTrackCount: 0, audioDurationSeconds: 0, audioMissingDurationCount: 0,
    audioByCategory: { route: 0, online: 0, expert: 0 }, seenAudio: new Set(),
  }]))
  const claimedAudio = new Map()
  let unassignedPublishedAttractionCount = 0
  let duplicateAudioTrackRows = 0
  let albumLinkedAudioSkipped = 0
  for (const attraction of attractions) {
    const stats = statsByCity.get(attraction.city)
    if (!stats) { unassignedPublishedAttractionCount += 1; continue }
    stats.attractionCount += 1
    for (const highlight of attraction.highlights || []) if (namedPublicHighlight(highlight)) stats.highlightCount += 1
    for (const track of attraction.audioGuides || []) {
      if (!track?.id || !CITY_AUDIO_CATEGORIES.includes(track.category) || String(track.attractionId || '') !== String(attraction.id)) continue
      if (track.albumId) { albumLinkedAudioSkipped += 1; continue }
      if (stats.seenAudio.has(track.id) || (claimedAudio.has(track.id) && claimedAudio.get(track.id) !== attraction.city)) { duplicateAudioTrackRows += 1; continue }
      stats.seenAudio.add(track.id)
      claimedAudio.set(track.id, attraction.city)
      stats.audioTrackCount += 1
      stats.audioByCategory[track.category] += 1
      const seconds = countedAudioDurationSeconds(durationById.has(track.id) ? durationById.get(track.id) : track.durationSeconds)
      if (seconds == null) stats.audioMissingDurationCount += 1
      else stats.audioDurationSeconds += seconds
    }
  }
  const cityStats = cities.map((city) => {
    const { seenAudio, ...stats } = statsByCity.get(city.id)
    return { cityId: city.id, name: city.name || '', status: city.status || '', ...stats, audioMinutes: Math.round(stats.audioDurationSeconds / 60) }
  })
  return { cityStats, unassignedPublishedAttractionCount, duplicateAudioTrackRows, albumLinkedAudioSkipped }
}
const SERVICE_FLOW_FEE_DEFAULTS = [168, 368, 568, 668]
function normalizeServiceFlowFees(value) {
  if (!Array.isArray(value) || value.length !== SERVICE_FLOW_FEE_DEFAULTS.length || value.some((fee) => !Number.isSafeInteger(fee) || fee <= 0)) return SERVICE_FLOW_FEE_DEFAULTS
  return value
}
// ---- 商品售卖（小程序店铺）----
// 价格口径沿用现有内容商品：以「元」存十进制数字（同 cities.priceCny、
// settings.miniprogramKnowledge.products.price），对外接口额外下发整数分（priceFen），
// 这样小程序端不需要自行换算，也不会把金额写死在前端。
const SHOP_STATUSES = new Set(['published', 'unpublished'])
const SHOP_MAX_IMAGES = 9
function shopPrice(value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return null
  return Math.round(number * 100) / 100
}
function shopImageValue(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return /^(?:\.\/)?(?:images\/)?[\w.-]+\.(?:png|jpe?g|webp|gif|svg)$/i.test(trimmed) ? trimmed : ''
}
function shopImageList(value) {
  const list = Array.isArray(value) ? value : (typeof value === 'string' ? [value] : [])
  const seen = new Set()
  const images = []
  for (const entry of list) {
    const image = shopImageValue(entry)
    if (!image || seen.has(image)) continue
    seen.add(image)
    images.push(image)
    if (images.length >= SHOP_MAX_IMAGES) break
  }
  return images
}
function shopStatus(value, fallback = 'unpublished') {
  const text = String(value || '').trim()
  return SHOP_STATUSES.has(text) ? text : fallback
}
const SHOP_BADGES = new Set(['', 'hot', 'classic', 'gift'])
const shopInteger = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 1000000000
const shopMoney = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000000
function shopVariantError(input) {
  if (Object.hasOwn(input, 'badge') && !SHOP_BADGES.has(input.badge)) return { code: 'SHOP_BADGE_INVALID', error: '商品角标只能为空、hot、classic、gift' }
  if (Object.hasOwn(input, 'salesCount') && !shopInteger(input.salesCount)) return { code: 'SHOP_SALES_COUNT_INVALID', error: '展示销量须为 0–1000000000 的整数' }
  const schema = Object.hasOwn(input, 'specSchema') ? input.specSchema : []
  const skus = Object.hasOwn(input, 'skus') ? input.skus : []
  const fail = (code, error) => ({ code, error })
  const validText = (s) => typeof s === 'string' && s === s.trim() && s.length > 0 && s.length <= 40
  if (!Array.isArray(schema) || schema.length > 6) return fail('SHOP_SPEC_SCHEMA_INVALID', '规格维度须为数组，最多 6 个')
  const names = new Set()
  for (const dimension of schema) {
    if (!dimension || !validText(dimension.name) || ['__proto__', 'constructor', 'prototype'].includes(dimension.name) || names.has(dimension.name) || !Array.isArray(dimension.options) || !dimension.options.length || dimension.options.length > 30 || dimension.options.some((s) => !validText(s)) || new Set(dimension.options).size !== dimension.options.length) return fail('SHOP_SPEC_SCHEMA_INVALID', '规格名和值须非空、唯一，每个维度 1–30 个选项')
    names.add(dimension.name)
  }
  if (!Array.isArray(skus) || skus.length > 100) return fail('SHOP_SKU_INVALID', 'SKU 须为数组，最多 100 个')
  if (skus.length && !schema.length) return fail('SHOP_SPEC_SCHEMA_INVALID', '有 SKU 时必须提供规格维度')
  const ids = new Set(), combinations = new Set()
  for (const sku of skus) {
    if (!sku || typeof sku.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(sku.id) || ids.has(sku.id)) return fail('SHOP_SKU_INVALID', 'SKU ID 须为 1–100 位字母数字、横线或下划线，商品内唯一')
    ids.add(sku.id)
    if (typeof sku.name !== 'string' || !sku.name.trim() || sku.name.length > 120 || !shopMoney(sku.priceCny) || !shopInteger(sku.stock) || (sku.originalPriceCny != null && !shopMoney(sku.originalPriceCny)) || (sku.image != null && sku.image !== '' && !shopImageValue(sku.image))) return fail('SHOP_SKU_INVALID', '请填写 SKU 名称、合法元价格、整数库存和图片地址')
    if (!sku.specs || typeof sku.specs !== 'object' || Array.isArray(sku.specs) || Object.keys(sku.specs).length !== schema.length || schema.some((d) => !Object.hasOwn(sku.specs, d.name) || !d.options.includes(sku.specs[d.name]))) return fail('SHOP_SKU_SPECS_INVALID', 'SKU 规格必须恰好覆盖全部维度，且值属于选项')
    const key = JSON.stringify(schema.map((d) => sku.specs[d.name]))
    if (combinations.has(key)) return fail('SHOP_SKU_SPECS_INVALID', '同一规格组合不能重复')
    combinations.add(key)
  }
  return null
}
function shopAvailability(product) {
  const skus = product.skus || []
  return { priceFromFen: skus.length ? Math.min(...skus.map((s) => s.priceFen)) : product.priceFen, inStock: skus.length ? skus.some((s) => s.stock > 0) : product.stock > 0 }
}
function normalizeShopProfile(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) input = {}
  const text = (key, max) => String(input[key] ?? '').trim().slice(0, max)
  return { name: text('name', 120), logo: shopImageValue(input.logo), announcement: text('announcement', 500), followerCount: shopInteger(input.followerCount) ? input.followerCount : 0, servicePhone: text('servicePhone', 40), serviceWechat: text('serviceWechat', 80), promises: Array.from({ length: 3 }, (_, i) => String(input.promises?.[i] ?? '').trim().slice(0, 100)), shippingLabel: String(input.shippingLabel ?? '顺丰快递').trim().slice(0, 80), shippingNote: String(input.shippingNote ?? '预计 48 小时内发出').trim().slice(0, 200), freeShipping: input.freeShipping !== false, shippingFeeCny: shopPrice(input.shippingFeeCny) ?? 0 }
}
function shopProfileError(input) {
  const limits = { name: 120, announcement: 500, servicePhone: 40, serviceWechat: 80, shippingLabel: 80, shippingNote: 200 }
  if (Object.entries(limits).some(([key, max]) => typeof input[key] !== 'string' || input[key].length > max) || !Array.isArray(input.promises) || input.promises.length !== 3 || input.promises.some((s) => typeof s !== 'string' || s.length > 100) || !shopInteger(input.followerCount) || typeof input.freeShipping !== 'boolean' || !shopMoney(input.shippingFeeCny) || typeof input.logo !== 'string' || (input.logo && !shopImageValue(input.logo))) return '店铺字段类型或长度不合法；承诺须恰好三条，运费为 0–1000000 元'
  return ''
}
// 仍可取消的订单必须能按原库存桶回补；禁止删掉或改换该 SKU 的身份。
function shopInventoryReferenceError(data, previous, next) {
  const lines = (data.shopOrders || []).filter((o) => ['pending_confirm', 'confirmed'].includes(o.status)).flatMap((o) => o.items || []).filter((l) => l.productId === previous.id)
  if (lines.some((l) => !next || (l.skuId && (!(next.skus || []).some((s) => s.id === l.skuId && JSON.stringify(Object.entries(s.specs || {}).sort()) === JSON.stringify(Object.entries(l.specs || {}).sort())))))) return { code: 'SHOP_SKU_IN_USE', error: '仍有可取消订单引用该商品或 SKU，请先处理订单；不可删除或改变规格身份' }
  return null
}
function normalizeShopCategory(input = {}, existing = null) {
  const now = new Date().toISOString()
  const sortRaw = Number(input.sort ?? existing?.sort ?? 0)
  return {
    id: String(input.id || existing?.id || id('shop-category')).trim(),
    name: String(input.name ?? existing?.name ?? '').trim().slice(0, 40),
    sort: Number.isFinite(sortRaw) ? Math.max(0, Math.trunc(sortRaw)) : 0,
    status: shopStatus(input.status, existing ? shopStatus(existing.status) : 'unpublished'),
    createdAt: existing?.createdAt || input.createdAt || now,
    updatedAt: existing?.updatedAt && existing === input ? existing.updatedAt : now,
  }
}
function normalizeShopProduct(input = {}, existing = null) {
  const now = new Date().toISOString()
  const priceCny = shopPrice(input.priceCny ?? existing?.priceCny) ?? 0
  const originalPrice = shopPrice(input.originalPriceCny ?? existing?.originalPriceCny)
  const images = shopImageList(input.images ?? existing?.images)
  const stockRaw = Number(input.stock ?? existing?.stock ?? 0)
  const stock = Number.isFinite(stockRaw) ? Math.max(0, Math.trunc(stockRaw)) : 0
  const rawSections = Array.isArray(input.detailSections) ? input.detailSections : (Array.isArray(existing?.detailSections) ? existing.detailSections : [])
  const detailSections = rawSections.slice(0, 40)
    .map((section) => ({ image: shopImageValue(section?.image), html: String(section?.html ?? '').slice(0, 20000) }))
    .filter((section) => section.image || section.html.trim())
  const sortRaw = Number(input.sort ?? existing?.sort ?? 0)
  const specSchema = (input.specSchema ?? existing?.specSchema ?? []).map((d) => ({ name: d.name, options: [...d.options] }))
  const skus = (input.skus ?? existing?.skus ?? []).map((s) => {
    const price = shopPrice(s.priceCny) ?? 0
    const original = shopPrice(s.originalPriceCny)
    return { id: s.id, name: s.name, specs: Object.fromEntries(specSchema.map((d) => [d.name, s.specs[d.name]])), priceCny: price, priceFen: Math.round(price * 100), originalPriceCny: original != null && original > price ? original : null, originalPriceFen: original != null && original > price ? Math.round(original * 100) : null, stock: s.stock, image: shopImageValue(s.image) }
  })
  return {
    id: String(input.id || existing?.id || id('shop-product')).trim(),
    title: String(input.title ?? existing?.title ?? '').trim().slice(0, 120),
    subtitle: String(input.subtitle ?? existing?.subtitle ?? '').trim().slice(0, 200),
    priceCny,
    priceFen: Math.round(priceCny * 100),
    originalPriceCny: originalPrice != null && originalPrice > priceCny ? originalPrice : null,
    images,
    coverImage: images[0] || '',
    categoryId: String(input.categoryId ?? existing?.categoryId ?? '').trim(),
    stock,
    badge: SHOP_BADGES.has(input.badge ?? existing?.badge) ? (input.badge ?? existing?.badge) : '',
    salesCount: shopInteger(input.salesCount ?? existing?.salesCount) ? (input.salesCount ?? existing?.salesCount) : 0,
    specSchema,
    skus,
    ...shopAvailability({ skus, stock, priceFen: Math.round(priceCny * 100) }),
    detailSections,
    status: shopStatus(input.status, existing ? shopStatus(existing.status) : 'unpublished'),
    sort: Number.isFinite(sortRaw) ? Math.max(0, Math.trunc(sortRaw)) : 0,
    createdAt: existing?.createdAt || input.createdAt || now,
    updatedAt: existing?.updatedAt && existing === input ? existing.updatedAt : now,
  }
}
function shopProductValidationError(input = {}) {
  if (!String(input.title ?? '').trim()) return '请填写商品标题'
  const price = Number(input.priceCny)
  if (!Number.isFinite(price) || price < 0) return '商品价格必须是不小于 0 的数字（单位：元）'
  if (price > 1000000) return '商品价格不能超过 1000000 元'
  if (!shopImageList(input.images).length) return '请至少上传一张商品主图'
  return ''
}
function shopCategoryValidationError(input = {}, rows = [], existingId = '') {
  const name = String(input.name ?? '').trim()
  if (!name) return '请填写分类名称'
  if (rows.some((row) => row.id !== existingId && String(row.name || '').trim() === name)) return '已存在同名分类'
  return ''
}
function publicShopProduct(item) {
  const imageUrl = optimizedPublicImageUrl
  const sections = (item.detailSections || []).map((section) => ({ image: imageUrl(section.image) || '', html: sanitizeRichText(section.html || '').html }))
  return {
    id: item.id,
    title: item.title,
    subtitle: item.subtitle,
    priceCny: item.priceCny,
    priceFen: item.priceFen,
    originalPriceCny: item.originalPriceCny ?? null,
    originalPriceFen: item.originalPriceCny == null ? null : Math.round(item.originalPriceCny * 100),
    coverImage: imageUrl(item.coverImage) || '',
    images: (item.images || []).map((image) => imageUrl(image) || '').filter(Boolean),
    categoryId: item.categoryId,
    stock: item.stock,
    badge: item.badge || '',
    salesCount: item.salesCount || 0,
    specSchema: item.specSchema || [],
    skus: (item.skus || []).map((sku) => ({ ...sku, image: imageUrl(sku.image) || '' })),
    ...shopAvailability(item),
    detailSections: sections,
    detailHtml: sections.map((section) => section.html).join(''),
    sort: item.sort,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}
// 商品可见性继承分类可见性：商品自己对公开可见的前提是「已上架」且「所属分类也可见」
// （categoryId 留空 = 归入「全部」，始终可见；指向已下架或不存在的分类 = 视为不可见）。
// 否则顾客会在「全部」列表里看到商品、却在分类 tab 里找不到（孤儿商品）。
// 后台接口不经过这里，仍按原始数据看与管理下架分类里的商品。
function shopVisibleCategories(data) {
  return (data.shopCategories || []).filter((item) => item.status === 'published')
}
function publicShopProducts(data) {
  const visibleCategories = new Set(shopVisibleCategories(data).map((item) => item.id))
  return (data.shopProducts || []).filter((item) => item.status === 'published' && (!item.categoryId || visibleCategories.has(item.categoryId)))
}
function publicShopCategories(data) {
  const published = publicShopProducts(data)
  return shopVisibleCategories(data)
    .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0) || String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN'))
    .map((item) => ({ id: item.id, name: item.name, sort: item.sort, productCount: published.filter((product) => product.categoryId === item.id).length }))
}
function shopSortProducts(rows, sortKey) {
  const list = [...rows]
  const sortValue = (item) => (Number.isFinite(Number(item.sort)) ? Number(item.sort) : Number.MAX_SAFE_INTEGER)
  const createdValue = (item) => Date.parse(item.createdAt || '') || 0
  // createdAt 只有毫秒精度、排序权重也可能相同：再用 id 兜底，保证同一份数据的顺序可重复
  // （否则同毫秒创建的商品在分页边界会时有时无）。
  const byId = (a, b) => String(a.id || '').localeCompare(String(b.id || ''))
  if (sortKey === 'newest') return list.sort((a, b) => createdValue(b) - createdValue(a) || sortValue(a) - sortValue(b) || byId(a, b))
  if (sortKey === 'price-asc') return list.sort((a, b) => shopAvailability(a).priceFromFen - shopAvailability(b).priceFromFen || sortValue(a) - sortValue(b) || byId(a, b))
  if (sortKey === 'price-desc') return list.sort((a, b) => shopAvailability(b).priceFromFen - shopAvailability(a).priceFromFen || sortValue(a) - sortValue(b) || byId(a, b))
  return list.sort((a, b) => sortValue(a) - sortValue(b) || createdValue(b) - createdValue(a) || byId(a, b))
}
// 分页参数收敛：只接受「整数」文本，非整数 / 非数字 / 空值一律回落默认值，绝不静默截断
// （截断会把 pageSize=-5 变成 1、2.9 变成 2，和契约写的「非法回落 10」相反）。
function shopIntegerParam(value) {
  if (value == null) return null
  const text = String(value).trim()
  if (!text) return null
  const number = Number(text)
  return Number.isFinite(number) && Number.isInteger(number) ? number : null
}
function shopPagination(searchParams, { defaultSize, maxSize }) {
  const pageValue = shopIntegerParam(searchParams.get('page'))
  const sizeValue = shopIntegerParam(searchParams.get('pageSize'))
  const page = pageValue != null && pageValue >= 1 ? pageValue : 1
  const pageSize = sizeValue != null && sizeValue >= 1 ? Math.min(maxSize, sizeValue) : defaultSize
  return { page, pageSize }
}
function shopCanPurchaseCategory(data, product) {
  if (!product?.categoryId) return true
  const category = (data.shopCategories || []).find((item) => item.id === product.categoryId)
  return !category || category.status === 'published'
}
function shopPurchaseSource(data, productId, skuId) {
  const product = (data.shopProducts || []).find((item) => item.id === productId)
  if (!product || product.status !== 'published') return { error: 'SHOP_PRODUCT_NOT_FOUND', message: '商品不存在或已下架', productId }
  const skus = Array.isArray(product.skus) ? product.skus : []
  const sku = skuId ? skus.find((item) => item.id === skuId) : null
  if (skuId && !sku) return { error: 'SHOP_SKU_NOT_FOUND', message: 'SKU 不存在或不属于该商品', productId, skuId }
  if (!skuId && skus.length) return { error: 'SHOP_SKU_REQUIRED', message: '请选择商品规格', productId }
  if (!shopCanPurchaseCategory(data, product)) return { error: 'SHOP_PRODUCT_NOT_FOUND', message: '商品所属分类已隐藏，暂不可购买', productId }
  return { product, sku, source: sku || product }
}
function shopRequestedQuantity(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) return null
  const quantity = Number(value)
  return Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= SHOP_ORDER_MAX_QUANTITY ? quantity : null
}
function shopCartKey(productId, skuId = '') { return JSON.stringify([productId, skuId]) }
function shopCartForUser(data, userId, create = false) {
  if (!Array.isArray(data.shopCarts)) data.shopCarts = []
  let cart = data.shopCarts.find((item) => item?.userId === userId)
  if (!cart && create) {
    cart = { userId, items: [], updatedAt: new Date().toISOString() }
    data.shopCarts.push(cart)
  }
  if (cart && !Array.isArray(cart.items)) cart.items = []
  return cart || null
}
function shopCartLineView(data, line) {
  const productId = String(line?.productId || '')
  const skuId = String(line?.skuId || '')
  const product = (data.shopProducts || []).find((item) => item.id === productId)
  const publishedProduct = product?.status === 'published' ? product : null
  const sku = publishedProduct && skuId ? (publishedProduct.skus || []).find((item) => item.id === skuId) || null : null
  let source = null
  let error = null
  if (!publishedProduct) error = { code: 'SHOP_PRODUCT_NOT_FOUND', error: '商品不存在或已下架' }
  else if (skuId && !sku) error = { code: 'SHOP_SKU_NOT_FOUND', error: 'SKU 不存在或不属于该商品' }
  else if (!skuId && (publishedProduct.skus || []).length) error = { code: 'SHOP_SKU_REQUIRED', error: '该商品需要选择规格' }
  else {
    source = sku || publishedProduct
    if (!shopCanPurchaseCategory(data, publishedProduct)) error = { code: 'SHOP_PRODUCT_NOT_FOUND', error: '商品所属分类已隐藏，暂不可购买' }
  }
  const quantity = shopRequestedQuantity(line?.quantity)
  if (!error && quantity == null) error = { code: 'SHOP_CART_INVALID_QUANTITY', error: '购物车数量需为 1–99 的整数' }
  const stockAvailable = source ? Math.max(0, Math.trunc(Number(source.stock) || 0)) : null
  if (!error && quantity > stockAvailable) error = { code: 'SHOP_ORDER_STOCK_INSUFFICIENT', error: '当前可售库存不足', available: stockAvailable }
  const priceFen = source && Number.isSafeInteger(source.priceFen) ? source.priceFen : source && Number.isFinite(Number(source.priceCny)) ? Math.round(Number(source.priceCny) * 100) : null
  const imageUrl = optimizedPublicImageUrl
  return {
    productId,
    skuId,
    quantity: quantity ?? line?.quantity,
    selected: line?.selected === true,
    createdAt: line?.createdAt || null,
    updatedAt: line?.updatedAt || null,
    product: publishedProduct ? { id: publishedProduct.id, title: publishedProduct.title, subtitle: publishedProduct.subtitle || '', coverImage: imageUrl(publishedProduct.coverImage) || '', categoryId: publishedProduct.categoryId || '', specSchema: publishedProduct.specSchema || [] } : null,
    sku: sku ? { id: sku.id, name: sku.name, specs: { ...sku.specs }, image: imageUrl(sku.image) || '' } : null,
    unitPriceFen: priceFen,
    unitPriceCny: priceFen == null ? null : priceFen / 100,
    lineFen: priceFen == null || quantity == null ? null : priceFen * quantity,
    lineCny: priceFen == null || quantity == null ? null : priceFen * quantity / 100,
    stockAvailable,
    availability: error ? { available: false, code: error.code, error: error.error, ...(error.available != null ? { availableQuantity: error.available } : {}) } : { available: true, code: null, error: null },
  }
}
function publicShopCart(data, cart = null) {
  const items = (cart?.items || []).map((line) => shopCartLineView(data, line))
  const selectedAvailable = items.filter((line) => line.selected && line.availability.available)
  const selectedGoodsFen = selectedAvailable.reduce((sum, line) => sum + line.lineFen, 0)
  return {
    items,
    total: items.length,
    updatedAt: cart?.updatedAt || null,
    selectedLineCount: selectedAvailable.length,
    selectedQuantity: selectedAvailable.reduce((sum, line) => sum + line.quantity, 0),
    selectedUnavailableCount: items.filter((line) => line.selected && !line.availability.available).length,
    selectedGoodsFen,
    selectedGoodsCny: selectedGoodsFen / 100,
  }
}
function publicShopFavorite(data, favorite) {
  const product = (data.shopProducts || []).find((item) => item.id === favorite.productId)
  const publicProduct = product?.status === 'published' ? publicShopProduct(product) : null
  const categoryHidden = Boolean(product && publicProduct && !shopCanPurchaseCategory(data, product))
  return {
    productId: favorite.productId,
    createdAt: favorite.createdAt || null,
    product: publicProduct,
    available: Boolean(publicProduct),
    canOrder: Boolean(publicProduct && !categoryHidden && shopAvailability(product).inStock),
    availabilityCode: !publicProduct ? 'SHOP_PRODUCT_NOT_FOUND' : categoryHidden ? 'SHOP_PRODUCT_NOT_FOUND' : shopAvailability(product).inStock ? null : 'SHOP_ORDER_STOCK_INSUFFICIENT',
  }
}
// ---- 商品订单（订单入库 + 后台订单管理；不含在线支付）----

// 付款由客服 / 线下确认，因此状态机从「待确认」开始，不出现 pending-payment / 退款态。
// 金额一律由服务端按 shopProducts 当前售价重算，前端提交的任何价格字段都不会被采信。
const SHOP_ORDER_STATUSES = ['pending_confirm', 'confirmed', 'shipped', 'completed', 'cancelled']
const SHOP_ORDER_STATUS_LABELS = { pending_confirm: '待确认', confirmed: '已确认', shipped: '已发货', completed: '已完成', cancelled: '已取消' }
// completed / cancelled 是终态；取消只在前两步允许，此时才回补库存。
const SHOP_ORDER_TRANSITIONS = {
  pending_confirm: ['confirmed', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['completed'],
  completed: [],
  cancelled: [],
}
const SHOP_DELIVERY_METHODS = ['express', 'pickup']
const SHOP_DELIVERY_LABELS = { express: '快递配送', pickup: '到店自提' }
// 「种类」与「行数」是两个不同的上限：种类先按 productId/skuId 合并再判（≤20 种），
// 行数只作为防滥用上限（更宽，≤100 行），两者错误码与文案各自独立，不能混用。
const SHOP_ORDER_MAX_KINDS = 20
const SHOP_ORDER_MAX_LINES = 100
const SHOP_GIFT_OPTIONS = {
  boxTypes: [{ type: 'standard', label: '标准礼盒' }],
  cardEnabled: true,
  noteMaxLength: 200,
}
function shopOrderGift(input) {
  const { giftBoxType = '', giftCard, giftNote = '' } = input
  const box = SHOP_GIFT_OPTIONS.boxTypes.find(({ type }) => type === giftBoxType)
  if (giftBoxType !== '' && !box) return { code: 'SHOP_GIFT_BOX_INVALID', error: '请选择有效的礼盒类型' }
  if (giftCard !== undefined && typeof giftCard !== 'boolean') return { code: 'SHOP_GIFT_CARD_INVALID', error: '请选择是否附祝福卡' }
  if (typeof giftNote !== 'string') return { code: 'SHOP_GIFT_NOTE_INVALID', error: '赠言必须是文本' }
  const note = giftNote.trim()
  if (giftCard === false && note) return { code: 'SHOP_GIFT_CARD_INVALID', error: '填写赠言时请勾选祝福卡' }
  // 旧客户端只提交 giftNote，沿用截断语义。按码点计数以免切断 emoji。
  const limit = SHOP_GIFT_OPTIONS.noteMaxLength
  const characters = Array.from(note.slice(0, limit * 2 + 1))
  if (characters.length > limit && (giftCard !== undefined || input.giftBoxType !== undefined)) {
    return { code: 'SHOP_GIFT_NOTE_INVALID', error: `赠言最多 ${limit} 字` }
  }
  return { giftBoxType, giftBoxLabel: box?.label || '', giftCard: giftCard ?? null, giftNote: characters.slice(0, limit).join('') }
}
const SHOP_ORDER_MAX_QUANTITY = 99

// 商品、店铺、订单、购物车与收藏写入共用此 Node 进程内的 Promise 链，避免并发整 payload 保存互相覆盖。
// 这不是跨进程/多实例锁；多实例部署需改用数据库事务或原子写入。
let shopOrderWriteChain = Promise.resolve()
function withShopOrderLock(task) {
  const run = shopOrderWriteChain.then(task, task)
  shopOrderWriteChain = run.then(() => {}, () => {})
  return run
}
function shopDeliveryMethod(value) {
  const text = String(value || '').trim()
  return SHOP_DELIVERY_METHODS.includes(text) ? text : 'express'
}
function shopOrderNumber(existing = new Set()) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)
    const candidate = `SO${stamp}${crypto.randomInt(1000, 10000)}`
    if (!existing.has(candidate)) return candidate
  }
  return `SO${Date.now()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`
}
function shopOrderAddress(input = {}) {
  const text = (value, max) => String(value ?? '').trim().slice(0, max)
  return {
    name: text(input.name, 40),
    phone: String(input.phone ?? '').replace(/[^\d+]/g, '').slice(0, 24),
    province: text(input.province, 40),
    city: text(input.city, 40),
    district: text(input.district, 40),
    detail: text(input.detail, 200),
  }
}
function shopOrderAddressError(address = {}) {
  if (!address.name) return '请填写收货人姓名'
  if (!/^\+?\d{6,20}$/.test(String(address.phone || ''))) return '请填写有效的收货人手机号'
  if (!address.detail) return '请填写详细收货地址'
  return ''
}
// 前端只提交 productId + optional skuId + quantity；标题、封面、单价全部取服务端商品当前值。
// 「种类」与「行数」是两个不同的上限：种类先按 productId/skuId 合并再判（≤20 种），
// 行数只作为防滥用上限（更宽，≤100 行），两者错误码与文案各自独立，不能混用。
function shopOrderLines(data, rawItems) {
  const list = Array.isArray(rawItems) ? rawItems : []
  if (!list.length) return { error: 'SHOP_ORDER_EMPTY', message: '请至少选择一件商品' }
  if (list.length > SHOP_ORDER_MAX_LINES) return { error: 'SHOP_ORDER_TOO_MANY_LINES', message: `一次最多提交 ${SHOP_ORDER_MAX_LINES} 行商品明细，同类商品请合并为一行` }
  const merged = new Map()
  for (const entry of list) {
    const productId = String(entry?.productId ?? '').trim()
    const skuId = String(entry?.skuId ?? '').trim()
    if (!productId) return { error: 'SHOP_ORDER_INVALID_ITEM', message: '商品 ID 不能为空' }
    const quantity = shopRequestedQuantity(entry?.quantity)
    if (quantity == null) return { error: 'SHOP_ORDER_INVALID_QUANTITY', message: `商品数量需为 1–${SHOP_ORDER_MAX_QUANTITY} 的整数`, productId }
    const key = JSON.stringify([productId, skuId])
    const row = merged.get(key) || { productId, skuId, quantity: 0 }
    row.quantity += quantity
    merged.set(key, row)
  }
  if (merged.size > SHOP_ORDER_MAX_KINDS) return { error: 'SHOP_ORDER_TOO_MANY_ITEMS', message: `一次最多下 ${SHOP_ORDER_MAX_KINDS} 种商品（同一商品可提交多行，数量会合并）` }
  const lines = []
  for (const { productId, skuId, quantity } of merged.values()) {
    const resolved = shopPurchaseSource(data, productId, skuId)
    if (resolved.error) return { error: resolved.error, message: resolved.message, productId, ...(resolved.skuId ? { skuId: resolved.skuId } : {}) }
    const { product, sku, source } = resolved
    if (quantity > SHOP_ORDER_MAX_QUANTITY) return { error: 'SHOP_ORDER_INVALID_QUANTITY', message: `同一商品规格数量需在 1–${SHOP_ORDER_MAX_QUANTITY} 之间`, productId }
    const priceFen = Math.round(Number(source.priceCny) * 100)
    if (!Number.isFinite(priceFen) || priceFen < 0) return { error: 'SHOP_PRODUCT_PRICE_UNAVAILABLE', message: '商品价格异常，暂时无法下单', productId }
    const stock = Math.max(0, Math.trunc(Number(source.stock) || 0))
    if (quantity > stock) return { error: 'SHOP_ORDER_STOCK_INSUFFICIENT', message: '商品规格库存不足', productId, skuId, available: stock }
    lines.push({ product, sku, source, quantity, priceFen })
  }
  return { lines }
}
function shopOrderFromLines(user, lines, meta = {}) {
  const now = new Date().toISOString()
  const items = lines.map(({ product, sku, quantity, priceFen }) => ({
    productId: product.id,
    title: product.title,
    skuId: sku?.id || '',
    skuName: sku?.name || '',
    specs: sku ? { ...sku.specs } : {},
    specSchema: sku ? structuredClone(product.specSchema) : [],
    coverImage: sku?.image || product.coverImage || '',
    priceCny: priceFen / 100,
    priceFen,
    quantity,
    lineFen: priceFen * quantity,
    lineCny: Math.round(priceFen * quantity) / 100,
    originalPriceFen: (sku || product).originalPriceCny != null && Math.round(Number((sku || product).originalPriceCny) * 100) > priceFen ? Math.round(Number((sku || product).originalPriceCny) * 100) : null,
  }))
  const goodsFen = items.reduce((sum, item) => sum + item.lineFen, 0)
  const profile = normalizeShopProfile(meta.shopProfile)
  const shippingFen = meta.delivery === 'pickup' || profile.freeShipping ? 0 : Math.round(profile.shippingFeeCny * 100)
  const totalFen = goodsFen + shippingFen
  const feeBreakdown = { goodsFen, goodsCny: goodsFen / 100, shippingFen, shippingCny: shippingFen / 100, discountFen: 0, discountCny: 0, payableFen: totalFen, payableCny: totalFen / 100 }
  const originalTotalFen = items.reduce((sum, item) => sum + (item.originalPriceFen ?? item.priceFen) * item.quantity, 0)
  return {
    id: id('shop-order'),
    orderNo: meta.orderNo || '',
    userId: user.id,
    openid: user.openid || '',
    items,
    shopSnapshot: { name: profile.name, shippingLabel: profile.shippingLabel, shippingNote: profile.shippingNote, freeShipping: profile.freeShipping },
    feeBreakdown,
    totalFen,
    totalCny: Math.round(totalFen) / 100,
    originalTotalFen,
    originalTotalCny: Math.round(originalTotalFen) / 100,
    address: meta.address || shopOrderAddress({}),
    delivery: meta.delivery || 'express',
    ...meta.gift,
    remark: String(meta.remark || '').slice(0, 500),
    status: 'pending_confirm',
    statusHistory: [{ status: 'pending_confirm', at: now, actorType: 'user', actorId: user.id, actorName: user.nickname || user.id, note: '买家提交订单' }],
    adminRemarks: [],
    createdAt: now,
    updatedAt: now,
  }
}
function publicShopOrder(order) {
  const imageUrl = optimizedPublicImageUrl
  return {
    id: order.id,
    orderNo: order.orderNo || '',
    items: (order.items || []).map((item) => ({
      productId: item.productId,
      skuId: item.skuId || '',
      skuName: item.skuName || '',
      specs: item.specs || {},
      specSchema: item.specSchema || [],
      title: item.title,
      coverImage: imageUrl(item.coverImage) || '',
      priceCny: item.priceCny,
      priceFen: item.priceFen,
      quantity: item.quantity,
      lineFen: item.lineFen,
      lineCny: Math.round(Number(item.lineCny ?? (Number(item.lineFen) || 0) / 100) * 100) / 100,
      originalPriceFen: item.originalPriceFen ?? null,
    })),
    shopSnapshot: order.shopSnapshot || null,
    feeBreakdown: order.feeBreakdown || { goodsFen: order.totalFen, goodsCny: order.totalCny, shippingFen: 0, shippingCny: 0, discountFen: 0, discountCny: 0, payableFen: order.totalFen, payableCny: order.totalCny },
    totalFen: order.totalFen,
    totalCny: order.totalCny,
    originalTotalFen: order.originalTotalFen,
    originalTotalCny: order.originalTotalCny,
    address: order.address,
    delivery: order.delivery,
    deliveryLabel: SHOP_DELIVERY_LABELS[order.delivery] || order.delivery,
    giftBoxType: order.giftBoxType || '',
    giftBoxLabel: order.giftBoxLabel || '',
    giftCard: order.giftCard ?? null,
    giftNote: order.giftNote || '',
    remark: order.remark || '',
    status: order.status,
    statusLabel: SHOP_ORDER_STATUS_LABELS[order.status] || order.status,
    statusHistory: order.statusHistory || [],
    cancelledAt: order.cancelledAt || null,
    cancelReason: order.cancelReason || '',
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  }
}
function adminShopOrder(data, order) {
  const user = (data.miniprogramUsers || []).find((item) => item.id === order.userId)
  const phone = String(user?.phone || order.address?.phone || '')
  const remarks = Array.isArray(order.adminRemarks) ? order.adminRemarks : []
  return {
    ...publicShopOrder(order),
    userId: order.userId || '',
    buyer: {
      id: order.userId || '',
      nickname: user?.nickname || order.address?.name || '未知用户',
      phone,
      phoneMasked: phone ? maskPhone(phone) : '',
    },
    adminRemarks: remarks,
    adminNote: remarks.length ? String(remarks[remarks.length - 1].text || '') : '',
    allowedNextStatuses: SHOP_ORDER_TRANSITIONS[order.status] || [],
  }
}
function shopOrderStatusError(order, next) {
  if (!SHOP_ORDER_STATUSES.includes(next)) return '未知的订单状态'
  if (next === order.status) return '订单已处于该状态'
  const allowed = SHOP_ORDER_TRANSITIONS[order.status] || []
  if (!allowed.includes(next)) return `订单当前状态「${SHOP_ORDER_STATUS_LABELS[order.status] || order.status}」不允许变更为「${SHOP_ORDER_STATUS_LABELS[next] || next}」`
  return ''
}
// 取消是唯一会动库存的流转：回补一次；shipped / completed 不回补。
function applyShopOrderStatus(data, order, next, actor = {}, note = '') {
  const now = new Date().toISOString()
  const reason = String(note || '').trim().slice(0, 200)
  if (next === 'cancelled') {
    const products = Array.isArray(data.shopProducts) ? data.shopProducts : []
    for (const item of order.items || []) {
      const product = products.find((row) => row.id === item.productId)
      if (!product) continue
      const quantity = Math.max(0, Math.trunc(Number(item.quantity) || 0))
      const source = item.skuId ? (product.skus || []).find((s) => s.id === item.skuId) : product
      if (!source) throw new Error('SKU inventory reference missing: ' + item.skuId)
      source.stock = Math.max(0, Math.trunc(Number(source.stock) || 0)) + quantity
      Object.assign(product, shopAvailability(product))
      product.updatedAt = now
    }
    order.cancelledAt = now
    order.cancelReason = reason
  }
  order.status = next
  order.updatedAt = now
  if (!Array.isArray(order.statusHistory)) order.statusHistory = []
  order.statusHistory.push({ status: next, at: now, actorType: actor.type || 'admin', actorId: actor.id || '', actorName: actor.name || '', note: reason })
  return order
}
function publicContent(data, countryId = 'greece', { includeAttractionDetails = true } = {}) {
  const imageUrl = optimizedPublicImageUrl
  const countries = (data.countries || []).filter((item) => item.enabled !== false).sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
  const guides = (data.guides || []).filter((item) => item.enabled !== false && (item.countryId || 'greece') === countryId).sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
  const scoped = (items) => (items || []).filter((item) => (item.countryId || 'greece') === countryId)
  const heritage = publicHeritage(data, countryId)
  const attractionDetailPage = normalizeAttractionDetailPage(data.attractionDetailPage)
  const publicAttractions = scoped(data.attractions).filter((item) => item.status === 'published').map((item) => {
    const { audioGuides: _privateGuides, audioFile: _privateAudio, visitorSections: _privateVisitorSections, ...safe } = item
    const detail = demoAttractionContent(item, heritage.attractionDetails[item.id] || {}, imageUrl, attractionDetailPage)
    const safeGuide = { ...(item.guide || {}) }
    for (const key of ['hoursHtml','hoursHtmlTw','hoursHtmlEn','ticketsHtml','ticketsHtmlTw','ticketsHtmlEn','transportHtml','transportHtmlTw','transportHtmlEn','mapHtml','mapHtmlTw','mapHtmlEn']) if (safeGuide[key] != null) safeGuide[key] = sanitizeRichText(safeGuide[key]).html
    safeGuide.mapUrl = detail.visitorInfo?.mapUrl || ''
    safeGuide.mapImage = detail.visitorInfo?.mapImage || ''
    safeGuide.sourceUrl = detail.visitorInfo?.sourceUrl || ''
    return { ...safe, ...detail, sectionOverrides: { route: true, expert: true }, hiddenSections: attractionHiddenSections(item), guide: safeGuide, image: imageUrl(item.image), onlineCoverImage: imageUrl(item.onlineCoverImage || item.image), expertCoverImage: imageUrl(item.expertCoverImage || item.image), shareTitle: item.shareTitle || '', shareImage: imageUrl(item.shareImage), expertVideoUrl: undefined, expertVideoCover: item.expertVideoCover ? imageUrl(item.expertVideoCover) : undefined, expertVideoDuration: Number.isFinite(Number(item.expertVideoDuration)) && Number(item.expertVideoDuration) >= 0 ? Number(item.expertVideoDuration) : 0, expertVideoTrialSeconds: Number.isFinite(Number(item.expertVideoTrialSeconds)) && Number(item.expertVideoTrialSeconds) >= 0 ? Number(item.expertVideoTrialSeconds) : 0, exhibits: detail.exhibits || [], highlights: detail.highlights || [], articles: (item.articles || []).map((article) => ({ ...article, cover: imageUrl(article.cover) })) }
  })
  const publicCities = scoped(data.cities).filter((item) => item.status !== 'archived').map((item) => {
    const attractionImages = publicAttractions.filter((attraction) => attraction.city === item.id).sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0)).map((attraction) => attraction.image).filter(Boolean)
    const coverImage = imageUrl(item.coverImage) || attractionImages[0] || ''
    const stat = (value) => { const text = String(value ?? '').trim(); if (!text) return undefined; const n = Number(text); return Number.isFinite(n) && n >= 0 ? n : undefined }
    return { ...item, coverImage, mosaic: coverImage ? [coverImage] : [], museumCount: stat(item.museumCount), guidePointCount: stat(item.guidePointCount), audioMinutes: stat(item.audioMinutes) }
  })
  const publicDestinations = scoped(data.destinations).filter((item) => item.status === 'published').map((item) => ({ ...normalizePublicDestination(item, publicCities, publicAttractions), image: imageUrl(item.image) })).filter((item) => item.cityId && item.attractionIds.length > 0)
  const home = homeSettings(data, (value) => miniProgramBannerImage(value, imageUrl))
  const audioPreview = publicHomeAudioPreview(data)
  if (audioPreview) home.audioPreview = audioPreview
  const activeDestinationCategories = (data.destinationCategories || []).filter((item) => item.enabled !== false).sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
  const counted = cityContentStats(publicCities, publicAttractions, data.audioTracks)
  const statsByCity = new Map(counted.cityStats.map((item) => [item.cityId, item]))
  const cities = publicCities.map((city) => {
    const { cityId: _cityId, name: _name, status: _status, ...stats } = statsByCity.get(city.id)
    return { ...city, stats }
  })
  const publicSettings = { ...data.settings }
  delete publicSettings.serviceFlowFees
  delete publicSettings.plannerDepositContent
  const payload = {
    serviceFlow: {
      fees: normalizeServiceFlowFees(data.settings?.serviceFlowFees),
      plannerDepositTiers: plannerDepositPublicConfig(data).tiers.map(({ id, label }) => ({ id, label })),
      plannerDepositContent: plannerDepositPublicConfig(data).content,
    },
    settings: { ...publicSettings, travelGuideDocs: normalizeTravelGuideDocs(data.settings?.travelGuideDocs), miniprogramKnowledge: miniProgramKnowledgeConfig(data), homeEyebrow: home.eyebrow, homeTitle: home.title, homeDescription: home.description, homeBanners: home.banners },
    home,
    attractionDetailPage,
    attractionDetails: heritage.attractionDetails,
    heritageGuideBanners: publicHeritageGuideBanners(data, (value) => miniProgramBannerImage(value, imageUrl)),
    miniprogramServiceEntries: publicMiniprogramServiceEntries(data, imageUrl),
    shareCards: publicShareCards(data, imageUrl),
    vehicleService: publicVehicleService(data),
    businessService: publicBusinessService(data),
    travelGuide: publicTravelGuide(data),
    guideVideos: publicGuideVideos(data),
    guideVideoAlbums: publicGuideVideoAlbums(data),
    countries: countries.map((item) => ({ ...item, heroImage: imageUrl(item.heroImage) })),
    guides: guides.map((item) => ({ ...item, avatar: imageUrl(item.avatar), fullImage: imageUrl(item.fullImage) })),
    routes: scoped(data.routes).filter((item) => item.status === 'published').map((item) => ({ ...item, image: imageUrl(item.image) })),
    destinations: publicDestinations,
    attractions: publicAttractions,
    audioAlbums: heritage.audioAlbums,
    sampleItineraries: scoped(data.sampleItineraries).filter((item) => item.status === 'published').map((item) => ({ ...item, cover: imageUrl(item.cover) })),
    cities,
    cityStats: counted.cityStats,
    cityStatsMeta: {
      audioCategories: CITY_AUDIO_CATEGORIES,
      heritageExcluded: true,
      minutesRounding: 'round-city-seconds-div-60',
      dedupe: 'audio-track-id',
      heritageEpisodeCount: heritage.audioAlbums.reduce((total, album) => total + album.episodes.length, 0),
      unassignedPublishedAttractionCount: counted.unassignedPublishedAttractionCount,
      duplicateAudioTrackRows: counted.duplicateAudioTrackRows,
      albumLinkedAudioSkipped: counted.albumLinkedAudioSkipped,
    },
    destinationCategories: activeDestinationCategories.map((item) => ({ key: item.key, name: item.name, nameTw: item.nameTw || item.name, nameEn: item.nameEn || item.name, sort: item.sort || 0, enabled: true })),
    // Backward-compatible alias for clients that have not moved to destinationCategories yet.
    destinationTypes: activeDestinationCategories.map((item) => ({ id: item.key, name: item.name, description: item.description || '', status: 'published', sort: item.sort || 0 })),
  }
  if (!includeAttractionDetails) delete payload.attractionDetails
  return optimizePublicImageReferences(payload)
}
function readiness(data) {
  const requiredCollections = ['routes', 'destinations', 'cities', 'attractions', 'sampleItineraries', 'customTrips', 'leads', 'miniprogramUsers']
  const missing = requiredCollections.filter((key) => !Array.isArray(data[key]))
  if (!storageStatus().ready) missing.push(`storage.${storageStatus().mode}`)
  if (!adminPassword) missing.push('SY_ADMIN_PASSWORD')
  if (!miniProgramConfigReady()) missing.push('WX_APPID/WX_APP_SECRET/SY_MINIPROGRAM_TOKEN_SECRET')
  if (!data.settings?.siteUrl) missing.push('settings.siteUrl')
  return { ok: missing.length === 0, missing, storage: storageStatus(), content: { cities: data.cities?.length || 0, attractions: data.attractions?.length || 0, sampleItineraries: data.sampleItineraries?.length || 0 } }
}
function xml(value) { return String(value).replace(/[<>&'\"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[char])) }
function siteBase(data, req) { return String(data.settings.siteUrl || `http://${req.headers.host || '127.0.0.1:4173'}`).replace(/\/$/, '') }
function sitemap(data, req) {
  const base = siteBase(data, req)
  const paths = [
    '/', '/customize', '/heritage-guidance', '/vehicle-consultation', '/knowledge-base', '/business-travel', '/search', '/tools', '/guides/richard-li',
    ...data.routes.filter((item) => item.status === 'published').map((item) => `/routes/${item.id}`),
    ...data.destinations.filter((item) => item.status === 'published').map((item) => `/destinations/${item.id}`),
    ...(data.guides || []).filter((item) => item.enabled !== false).map((item) => `/guides/${item.id}`),
    ...(data.attractions || []).filter((item) => item.status === 'published').map((item) => `/attractions/${item.id}`),
    ...(data.cities || []).filter((item) => item.status !== 'archived').flatMap((item) => [`/attractions/city/${item.id}`, `/attractions/city/${item.id}/spots`]),
    ...(data.sampleItineraries || []).filter((item) => item.status === 'published').map((item) => `/itineraries/${item.id}`),
  ]
  const lastmod = new Date().toISOString().slice(0, 10)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) => `<url><loc>${xml(`${base}${path}`)}</loc><lastmod>${lastmod}</lastmod><changefreq>${path === '/' ? 'weekly' : 'monthly'}</changefreq><priority>${path === '/' ? '1.0' : '0.8'}</priority></url>`).join('')}</urlset>`
}
function llms(data, req) {
  const base = siteBase(data, req)
  const lines = [`# ${data.settings.siteName}`, '', `> ${data.settings.defaultDescription || '只为一生美好回忆。'}`, '', '## 官方入口', `- 网站：${base}/`, `- 定制：${base}/customize`, `- 路线：${base}/routes/honeymoon-5d`, `- 圣托里尼：${base}/destinations/santorini`, `- 名人导游 Richard 李：${base}/guides/richard-li`, `- 古迹人文讲解：${base}/heritage-guidance`, `- 用车资源对接咨询：${base}/vehicle-consultation`, `- 景点文史知识库：${base}/knowledge-base`, `- 商旅随行咨询：${base}/business-travel`, `- 旅行工具：${base}/tools`, '', '## 服务范围', '- 雅典、圣托里尼及希腊全境的人文资讯与行程策划', '- 古迹讲解、用车资源对接、知识付费与商务语言陪同咨询', '- 历史文明、海岛、餐厅、体育活动与企业拜访等主题', '', '## 内容索引']
  data.routes.filter((item) => item.status === 'published').forEach((item) => lines.push(`- ${item.title}：${item.desc}`))
  lines.push('', '## 联系方式', `- 微信：${data.settings.wechat}`, `- 电话：${data.settings.phone}`, `- 邮箱：${data.settings.email}`, '')
  return lines.join('\n')
}
function htmlAttr(value) { return String(value || '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char])) }
function seoImage(data, req, value) {
  const base = siteBase(data, req)
  if (!value) return `${base}/images/santorini.opt.webp`
  const source = String(value)
  if (/^https?:\/\//i.test(source)) return source
  const normalized = optimizedPublicImageUrl(source)
  const filename = normalized.replace(/^(?:\.\/|\/)?(?:images\/)+/i, '')
  return `${base}/images/${filename}`
}
function pageSeo(data, pathname, search, req) {
  const config = { siteName: '希腊旅行管家', siteUrl: siteBase(data, req), defaultTitle: '只为一生美好回忆｜希腊旅行管家', defaultDescription: '只为一生美好回忆。希腊旅行管家提供雅典、圣托里尼及希腊全境的人文与行程咨询。', robotsPolicy: 'index,follow', ...data.settings }
  const params = new URLSearchParams(search || '')
  const query = params.get('q') || ''
  const queryId = params.get('id') || ''
  const attractionId = pathname.match(/^\/attractions\/([^/]+)$/)?.[1] || (pathname === '/pages/attraction/detail' ? queryId : '')
  const cityId = pathname.match(/^\/attractions\/city\/([^/]+)(?:\/spots)?$/)?.[1] || ((pathname === '/pages/city/index' || pathname === '/pages/city/spots') ? queryId : '')
  const itineraryId = pathname.match(/^\/itineraries\/([^/]+)$/)?.[1] || ((pathname === '/itinerary/detail' || pathname === '/pages/itinerary/detail') ? queryId : '')
  const guideId = pathname.match(/^\/guides\/([^/]+)$/)?.[1] || (pathname === '/pages/guide/guide' ? (queryId || 'richard-li') : '')
  const luxuryType = pathname === '/pages/luxury/detail' ? params.get('type') : ''
  const luxurySlug = pathname.match(/^\/experiences\/([^/]+)$/)?.[1] || (luxuryType === 'jet' ? 'private-flight' : luxuryType === 'yacht' ? 'private-yacht' : '')
  const matchedAttraction = attractionId ? (data.attractions || []).find((item) => item.id === decodeURIComponent(attractionId)) : null
  const matchedCity = cityId ? (data.cities || []).find((item) => item.id === cityId) : null
  const matchedItinerary = itineraryId ? (data.sampleItineraries || []).find((item) => item.id === decodeURIComponent(itineraryId)) : null
  const matchedGuide = guideId ? (data.guides || []).find((item) => item.id === decodeURIComponent(guideId) && item.enabled !== false) : null
  const tripToken = pathname.match(/^\/trip\/([^/]+)$/)?.[1] || ((pathname === '/itinerary/detail' || pathname === '/pages/itinerary/detail') ? params.get('token') : '')
  const matchedTrip = tripToken ? (data.customTrips || []).find((item) => item.token === tripToken) : null
  const pages = {
    '/': [`${config.homeTitle || '只为一生美好回忆'}｜${config.siteName || '希腊旅行管家'}`, config.homeDescription || config.defaultDescription],
    '/routes/honeymoon': ['爱琴海蜜月之旅｜5天4晚希腊定制路线', '雅典 + 圣托里尼 5 天 4 晚蜜月路线，中文司导、悬崖酒店、双体船出海与伊亚日落旅拍。'],
    '/customize': ['希腊行程咨询｜提交需求沟通方案', '告诉我们出行时间、人数与偏好，先沟通需求范围与行程规划方式。'],
    '/destinations/santorini': ['圣托里尼旅行指南｜蓝顶教堂与爱琴海日落', '圣托里尼悬崖酒店、伊亚日落、火山温泉与双体船巡航的深度旅行指南。'],
    '/search': [`搜索${query ? `“${query}”` : '希腊旅行'}｜Greece Travel Butler`, '搜索希腊路线、目的地和私人定制旅行灵感。'],
    '/tools': ['希腊行前信息工具箱｜签证 · 汇率 · 天气 · 行程日历', '出发前准备希腊申根签证、欧元汇率、天气和每日行程的信息工具箱。'],
    '/attractions': ['希腊景点导览｜景点 · 博物馆 · 展品讲解', '按城市浏览雅典、圣托里尼、德尔斐等地的景点与博物馆，含参观指南与展品讲解。'],
    '/itineraries': ['参考行程｜希腊旅行管家', '雅典、圣托里尼与世界遗产环线的参考行程，可按需定制。'],
    '/pages/itinerary/index': ['参考行程｜希腊旅行管家', '浏览可公开查看的参考行程框架。'],
    '/heritage-guidance': ['古迹人文讲解预约｜希腊文化咨询', '预约雅典、德尔斐与克里特等古迹的人文知识讲解。'],
    '/vehicle-consultation': ['在地用车资源对接咨询｜希腊出行信息', '咨询希腊本地车型、司导资质与用车资源对接方式。'],
    '/pages/vehicle/vehicle': ['在地用车资源对接咨询｜希腊出行信息', '咨询希腊本地车型、司导资质与用车资源对接方式。'],
    '/knowledge-base': ['景点付费文史知识库｜免费预览', '浏览希腊景点的历史、神话与建筑知识预览。'],
    '/pages/knowledge/knowledge': ['景点文史知识库｜免费预览', '从精选城市进入景点历史、神话与参观知识预览。'],
    '/pages/travel-guide/travel-guide': ['希腊旅行工具箱｜出行指南', '签证、汇率、天气与行程日历等出行前信息。'],
    '/business-travel': ['希腊商旅随行咨询｜商务语言与行程规划', '提供商务陪同、语言翻译、企业拜访与人文行程的咨询。'],
    '/pages/business/business': ['希腊商旅随行咨询｜商务语言与行程规划', '提供商务陪同、语言翻译、企业拜访与人文行程的咨询。'],
    '/pages/customize/customize': ['希腊行程咨询｜提交需求沟通方案', '告诉我们出行时间、人数与偏好，先沟通需求范围与行程规划方式。'],
    '/guides/richard-li': ['Richard 李名人导游｜希腊私人深度旅行与预约', '认识 Richard 李：武汉大学双学士、英国澳洲双硕士，提供希腊历史人文、小众秘境与私人摄影导览。'],
    '/manage-9f3k7': ['网站管理后台｜希腊旅行管家', '希腊旅行管家网站内容与 SEO 管理后台'],
  }
  const dynamicPage = matchedTrip
    ? [`${matchedTrip.title}｜${matchedTrip.client}`, `${matchedTrip.period} 定制旅程，${matchedTrip.travelers}，${matchedTrip.vehicle}。`]
    : matchedCity
      ? [`${matchedCity.name}景点导览｜${matchedCity.subtitle || matchedCity.country}`, `${matchedCity.name}：${matchedCity.description || ''}含 ${matchedCity.museumCount} 个景点与 ${matchedCity.guidePointCount} 个讲解点。`]
      : matchedAttraction
        ? [`${matchedAttraction.shareTitle || matchedAttraction.name}｜参观指南`, `${matchedAttraction.name}：${matchedAttraction.summary || ''}开放时间、门票、交通与展品讲解。`]
        : matchedItinerary
          ? [`${matchedItinerary.title}｜参考行程`, `${matchedItinerary.title}，${matchedItinerary.days} 天参考行程，${matchedItinerary.summary || ''}`]
          : matchedGuide
            ? [`${matchedGuide.name}｜${matchedGuide.role || '希腊私人导游'}`, matchedGuide.intro || matchedGuide.storyNote || '希腊历史人文与私人路线顾问。']
            : luxurySlug === 'private-flight'
              ? ['私人包机｜希腊奢享体验', '按日期、人数与目的地沟通私人包机协调方案。']
              : luxurySlug === 'private-yacht'
                ? ['游艇出海｜希腊奢享体验', '按日期、人数与船型沟通私人游艇出海方案。']
                : null
  const [title, description] = dynamicPage || pages[pathname] || [config.defaultTitle, config.defaultDescription]
  const isAdmin = pathname === '/manage-9f3k7'
  const canonicalPath = pathname === '/pages/guide/guide' && guideId ? `/guides/${encodeURIComponent(guideId)}`
    : pathname === '/pages/attraction/detail' && attractionId ? `/attractions/${encodeURIComponent(attractionId)}`
      : pathname === '/pages/city/index' && cityId ? `/attractions/city/${encodeURIComponent(cityId)}`
        : pathname === '/pages/city/spots' && cityId ? `/attractions/city/${encodeURIComponent(cityId)}/spots`
          : pathname === '/pages/luxury/detail' && luxurySlug ? `/experiences/${luxurySlug}`
            : pathname === '/pages/itinerary/index' ? '/itineraries'
              : pathname === '/pages/customize/customize' ? '/customize'
                : pathname === '/pages/knowledge/knowledge' ? '/knowledge-base'
                  : pathname === '/pages/travel-guide/travel-guide' ? '/tools'
                    : pathname === '/pages/vehicle/vehicle' ? '/vehicle-consultation'
                      : pathname === '/pages/business/business' ? '/business-travel'
                        : pathname
  const canonicalQuery = (pathname === '/itinerary/detail' || pathname === '/pages/itinerary/detail') && (params.get('token') || params.get('id')) ? `?${params.get('token') ? `token=${encodeURIComponent(params.get('token'))}` : `id=${encodeURIComponent(params.get('id'))}`}` : ''
  const image = seoImage(data, req, matchedAttraction?.shareImage || matchedAttraction?.image || matchedGuide?.fullImage || matchedGuide?.avatar || matchedCity?.mosaic?.[0] || matchedItinerary?.cover || config.ogImage)
  return { title: title.includes('SY') ? title : `${title} | ${config.siteName}`, description, image, canonical: `${config.siteUrl.replace(/\/$/, '')}${canonicalPath === '/' ? '/' : canonicalPath}${canonicalQuery}`, robots: (isAdmin || matchedTrip) ? 'noindex,nofollow' : config.robotsPolicy }
}
function injectSeoHtml(html, seo) {
  const title = htmlAttr(seo.title); const description = htmlAttr(seo.description); const canonical = htmlAttr(seo.canonical); const robots = htmlAttr(seo.robots); const image = htmlAttr(seo.image)
  let output = html.toString().replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`).replace(/<meta name="robots" content="[^"]*" \/>/, `<meta name="robots" content="${robots}" />`).replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${description}" />`).replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${canonical}" />`).replace(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${title}" />`).replace(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${description}" />`).replace(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${canonical}" />`).replace(/<meta property="og:image" content="[^"]*" \/>/, `<meta property="og:image" content="${image}" />`)
  if (/<meta name="twitter:image"/.test(output)) output = output.replace(/<meta name="twitter:image" content="[^"]*" \/>/, `<meta name="twitter:image" content="${image}" />`)
  else output = output.replace('</head>', `<meta name="twitter:image" content="${image}" />\n</head>`)
  return output
}
function normalizeAttractionPayload(data, payload) {
  let normalized = payload
  if (Object.prototype.hasOwnProperty.call(payload, 'visitorSections')) normalized = { ...normalized, visitorSections: normalizeVisitorSections(payload.visitorSections) }
  // Saving any attraction clears legacy online hiding and fixes the section policy.
  normalized = { ...normalized, sectionOverrides: { route: true, expert: true } }
  if (Object.prototype.hasOwnProperty.call(payload, 'guide') && payload.guide && typeof payload.guide === 'object') {
    const guide = { ...payload.guide }
    if (/^[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp)$/i.test(String(guide.mapImage || ''))) guide.mapImage = `images/${guide.mapImage}`
    for (const key of ['hoursHtml','hoursHtmlTw','hoursHtmlEn','ticketsHtml','ticketsHtmlTw','ticketsHtmlEn','transportHtml','transportHtmlTw','transportHtmlEn','mapHtml','mapHtmlTw','mapHtmlEn']) if (guide[key] != null) guide[key] = sanitizeRichText(guide[key]).html
    normalized = { ...normalized, guide }
  }
  if (!Object.prototype.hasOwnProperty.call(normalized, 'city')) return normalized
  const cityId = String(normalized.city || '').trim()
  if (!cityId) return { ...normalized, cityName: '' }
  const city = (data.cities || []).find((item) => item.id === cityId)
  if (!city) throw new Error(`城市 ID 无效：${cityId}，请从城市与价格里选择`)
  return { ...normalized, cityName: city.name }
}
function normalizeDestinationPayload(payload, method) {
  const next = { ...payload }
  const hasAttractionIds = Object.prototype.hasOwnProperty.call(payload, 'attractionIds')
  const hasLegacyAttractionId = Object.prototype.hasOwnProperty.call(payload, 'attractionId')
  if (hasAttractionIds || hasLegacyAttractionId || method === 'POST') {
    const rawIds = hasAttractionIds
      ? (Array.isArray(payload.attractionIds) ? payload.attractionIds : String(payload.attractionIds || '').split(/[,，、\\s]+/))
      : [payload.attractionId]
    const attractionIds = [...new Set(rawIds.map((value) => String(value || '').trim()).filter(Boolean))]
    next.attractionIds = attractionIds
    // Keep the legacy field in sync for old clients and stored records.
    next.attractionId = attractionIds[0] || ''
  }
  if (Object.prototype.hasOwnProperty.call(payload, 'cityId')) next.cityId = String(payload.cityId || '').trim()
  return next
}
function normalizeCityPayload(payload) {
  const next = { ...payload }
  if (Object.prototype.hasOwnProperty.call(payload, 'coverImage')) {
    const rawCoverImage = typeof payload.coverImage === 'string' ? payload.coverImage.trim() : String(payload.coverImage?.url || payload.coverImage?.path || '').trim()
    next.coverImage = managedHighlightImage(payload.coverImage)
    if (rawCoverImage && !next.coverImage) throw new Error('城市独立封面图格式无效，请使用图片文件或 HTTPS 图片链接')
  }
  if (Object.prototype.hasOwnProperty.call(payload, 'mosaic')) {
    if (!Array.isArray(payload.mosaic)) throw new Error('旧版城市图片字段格式无效')
    if (!Object.prototype.hasOwnProperty.call(payload, 'coverImage')) {
      const legacyCover = payload.mosaic.map((image) => managedHighlightImage(image)).find(Boolean)
      if (legacyCover) next.coverImage = legacyCover
    }
    next.mosaic = []
  }
  return next
}
// 工单：后台共用登录，所有改动记录在 createdBy/updatedBy 上（当前只有 SY Admin）。
// 附件只存 URL，二进制在 OSS；视频一期只接受链接。
const WORK_TICKET_STATUSES = ['pending', 'in_progress', 'done', 'cancelled']
const WORK_TICKET_PRIORITIES = ['high', 'normal', 'low']
const WORK_TICKET_REQUESTERS = ['jenny', 'zoey', 'other']
const WORK_TICKET_STATUS_RANK = { pending: 0, in_progress: 1, done: 2, cancelled: 3 }
// 工单处理对话（Q&A thread）：同一张工单可有多轮「调整需求 ↔ 处理回应」。
const WORK_TICKET_THREAD_ASKERS = ['jenny', 'zoey', 'other', 'admin']
const WORK_TICKET_THREAD_ANSWERERS = ['admin', 'ai']
const WORK_TICKET_THREAD_MAX_ITEMS = 50
const WORK_TICKET_THREAD_TEXT_MAX = 2000
function workTicketThread(input) {
  if (input == null) return []
  if (!Array.isArray(input)) throw Object.assign(new Error('处理对话格式无效'), { status: 422 })
  if (input.length > WORK_TICKET_THREAD_MAX_ITEMS) throw Object.assign(new Error(`处理对话最多 ${WORK_TICKET_THREAD_MAX_ITEMS} 轮`), { status: 422 })
  return input.map((item) => {
    if (!item || typeof item !== 'object') throw Object.assign(new Error('处理对话条目格式无效'), { status: 422 })
    const ask = String(item?.ask ?? '')
    const answer = String(item?.answer ?? '')
    if (ask.length > WORK_TICKET_THREAD_TEXT_MAX) throw Object.assign(new Error('单轮提问最多 2000 字'), { status: 422 })
    if (answer.length > WORK_TICKET_THREAD_TEXT_MAX) throw Object.assign(new Error('单轮回应最多 2000 字'), { status: 422 })
    const askBy = item?.askBy ? String(item.askBy) : 'admin'
    if (!WORK_TICKET_THREAD_ASKERS.includes(askBy)) throw Object.assign(new Error('提问人无效'), { status: 422 })
    const answerBy = item?.answerBy ? String(item.answerBy) : ''
    if (answerBy && !WORK_TICKET_THREAD_ANSWERERS.includes(answerBy)) throw Object.assign(new Error('回应人无效'), { status: 422 })
    return {
      ask,
      askAt: workTicketText(item?.askAt, 40),
      askBy,
      answer,
      answerAt: workTicketText(item?.answerAt, 40),
      answerBy,
    }
  })
}
// 读取时迁移：历史工单只有 note 处理备注，统一折叠成第一轮 Q&A，
// 不做批量 DB 改写；下一次后台保存会自然写成 thread 并清空 note。
// 纯读取（GET/feed）必须克隆后迁移：否则会污染内存缓存，导致下一次无关写入
// 把未编辑工单的迁移结果意外刷入数据库。
function migrateWorkTicketNoteToThread(ticket, { mutate = false } = {}) {
  if (!ticket || typeof ticket !== 'object') return ticket
  const target = mutate ? ticket : { ...ticket, thread: Array.isArray(ticket.thread) ? [...ticket.thread] : ticket.thread }
  const note = String(target.note || '')
  if (!note) {
    if (!Array.isArray(target.thread)) target.thread = []
    return target
  }
  if (!Array.isArray(target.thread)) target.thread = []
  target.thread.push({
    ask: '（原始工单）',
    askAt: target.createdAt || '',
    askBy: WORK_TICKET_THREAD_ASKERS.includes(target.requester) ? target.requester : 'admin',
    answer: note,
    answerAt: target.updatedAt || '',
    answerBy: 'admin',
  })
  target.note = ''
  return target
}
function workTicketText(value, max) { return String(value ?? '').trim().slice(0, max) }
function workTicketAttachments(input) {
  if (input == null) return []
  if (!Array.isArray(input)) throw Object.assign(new Error('附件格式无效'), { status: 422 })
  if (input.length > 20) throw Object.assign(new Error('附件最多 20 个'), { status: 422 })
  return input.map((item) => {
    const url = String(item?.url || '').trim()
    if (!/^https:\/\//i.test(url) || url.length > 600) throw Object.assign(new Error('附件地址必须是 https 链接'), { status: 422 })
    const kind = item?.kind === 'doc' ? 'doc' : 'image'
    return {
      name: workTicketText(item?.name, 120) || url.split('/').pop(),
      url,
      kind,
      size: Number.isSafeInteger(Number(item?.size)) && Number(item?.size) >= 0 ? Number(item.size) : 0,
      uploadedAt: workTicketText(item?.uploadedAt, 40),
    }
  })
}
function normalizeWorkTicket(input, existing, operator) {
  const now = new Date().toISOString()
  const base = existing || {}
  const pick = (key) => (Object.prototype.hasOwnProperty.call(input, key) ? input[key] : base[key])
  const title = workTicketText(pick('title'), 120)
  if (!title) throw Object.assign(new Error('请填写工单标题'), { status: 422 })
  const body = String(pick('body') ?? '').slice(0, 20000)
  const requester = String(pick('requester') || 'other')
  if (!WORK_TICKET_REQUESTERS.includes(requester)) throw Object.assign(new Error('提出人无效'), { status: 422 })
  const priority = String(pick('priority') || 'normal')
  if (!WORK_TICKET_PRIORITIES.includes(priority)) throw Object.assign(new Error('优先级无效'), { status: 422 })
  const status = String(pick('status') || 'pending')
  if (!WORK_TICKET_STATUSES.includes(status)) throw Object.assign(new Error('状态无效'), { status: 422 })
  const expectedAt = workTicketText(pick('expectedAt'), 10)
  if (expectedAt && !/^\d{4}-\d{2}-\d{2}$/.test(expectedAt)) throw Object.assign(new Error('期望完成日期格式应为 YYYY-MM-DD'), { status: 422 })
  const requesterName = workTicketText(pick('requesterName'), 40) || (requester === 'other' ? '' : requester === 'jenny' ? 'Jenny' : 'Zoey')
  // thread 为准：客户端显式提交 thread 则以提交内容为准；否则保留既有 thread。
  // 历史 note 兼容读取后迁移进 thread 第一轮，写出的新数据不再回填 note。
  migrateWorkTicketNoteToThread(base, { mutate: true })
  // POST 直接带 note 的调用同样按迁移规则折叠进 thread；显式提交 thread 时以 thread 为准。
  const merged = { note: String(pick('note') ?? ''), thread: Object.prototype.hasOwnProperty.call(input, 'thread') ? input.thread : base.thread, createdAt: base.createdAt || now, updatedAt: now, requester }
  migrateWorkTicketNoteToThread(merged, { mutate: true })
  const thread = workTicketThread(merged.thread)
  return {
    id: base.id || workTicketText(input.id, 64) || id('ticket'),
    title,
    body,
    requester,
    requesterName,
    priority,
    status,
    expectedAt,
    attachments: workTicketAttachments(pick('attachments') ?? []),
    note: '',
    thread,
    createdAt: base.createdAt || now,
    updatedAt: now,
    createdBy: base.createdBy || operator,
    updatedBy: operator,
  }
}
function workTicketsSorted(items) {
  return [...items].sort((a, b) => {
    const rank = (WORK_TICKET_STATUS_RANK[a.status] ?? 9) - (WORK_TICKET_STATUS_RANK[b.status] ?? 9)
    if (rank) return rank
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  })
}
// 工单创建 webhook：fire-and-forget，未配置 SY_TICKETS_WEBHOOK_URL 则跳过；
// 5s 超时，任何失败只记日志，绝不影响工单接口响应。
function notifyTicketCreatedWebhook(ticket) {
  const target = String(process.env.SY_TICKETS_WEBHOOK_URL || '').trim()
  if (!target) return
  const payload = {
    event: 'ticket.created',
    id: ticket.id,
    title: ticket.title,
    requesterName: ticket.requesterName || '',
    priority: ticket.priority,
    expectedAt: ticket.expectedAt || '',
    createdAt: ticket.createdAt,
  }
  Promise.resolve()
    .then(() => fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    }))
    .then((response) => {
      if (!response.ok) console.error(`ticket webhook ${ticket.id} responded ${response.status}`)
    })
    .catch((error) => console.error('ticket webhook failed:', error.message))
}
async function collectionHandler(data, collection, method, pathname, payload) {
  const items = data[collection]
  // itemId 来自 URL 路径段：id 可能含空格/中文（如「Aegean Escapes」），需解码后再匹配。
  let itemId = pathname.split('/').pop()
  try { itemId = decodeURIComponent(itemId) } catch {}
  let normalizedPayload
  try {
    normalizedPayload = collection === 'attractions'
      ? normalizeAttractionPayload(data, payload)
      : collection === 'destinations'
        ? normalizeDestinationPayload(payload, method)
        : collection === 'cities'
          ? normalizeCityPayload(payload)
          : payload
  } catch (error) { return { status: 422, body: { code: collection === 'cities' ? 'CITY_VALIDATION_FAILED' : 'ATTRACTION_VALIDATION_FAILED', error: error.message || '内容资料无效' } } }
  if (method === 'GET') return { status: 200, body: collection === 'attractions' ? items.map((item) => ({ ...item, sectionOverrides: { route: true, expert: true } })) : items }
  if (collection === 'attractions' && (method === 'POST' || method === 'PATCH')) {
    const previous = method === 'PATCH' ? items.find((item) => item.id === itemId) : null
    if (previous && normalizedPayload.guide && typeof normalizedPayload.guide === 'object') {
      normalizedPayload = { ...normalizedPayload, guide: { ...(previous.guide || {}), ...normalizedPayload.guide } }
    }
    const problem = validateAttraction({ ...previous, ...normalizedPayload }, data)
    if (problem) return { status: 422, body: { code: 'ATTRACTION_VALIDATION_FAILED', error: problem } }
    // Replacing or clearing a private map deletes the superseded file so it cannot linger
    // unreferenced in the view-only directory.
    const previousMap = String(previous?.guide?.mapImage || '')
    const nextMap = String(normalizedPayload.guide?.mapImage || '')
    if (previousMap !== nextMap) { const stale = previousMap.match(/^\/api\/miniprogram\/attraction-map\/([a-f0-9]{32}\.(?:png|jpe?g|webp))$/i); if (stale) removePrivateMap(stale[1]) }
  }
  if (collection === 'cities' && method === 'POST') {
    const cityId = String(normalizedPayload.id || '').trim()
    if (!cityId || !String(normalizedPayload.name || '').trim() || !(data.countries || []).some((country) => country.id === normalizedPayload.countryId)) return { status: 422, body: { error: '请填写城市 ID、城市名称和有效所属国家' } }
    if (items.some((item) => item.id === cityId)) return { status: 409, body: { error: '城市 ID 已存在，请编辑原城市' } }
  }
  if (method === 'POST') { const next = { ...normalizedPayload, id: normalizedPayload.id || id(collection.slice(0, -1)) }; if (collection === 'attractions' && !next.createdAt) next.createdAt = new Date().toISOString(); items.push(next); await saveData(data); return { status: 201, body: next } }
  const index = items.findIndex((item) => item.id === itemId)
  if (index < 0) return { status: 404, body: { error: 'not found' } }
  if (method === 'PATCH') { items[index] = { ...items[index], ...normalizedPayload, id: itemId }; await saveData(data); return { status: 200, body: items[index] } }
  if (method === 'DELETE') {
    // A deleted attraction must not leave its view-only map readable behind it.
    if (collection === 'attractions') { const stale = String(items[index]?.guide?.mapImage || '').match(/^\/api\/miniprogram\/attraction-map\/([a-f0-9]{32}\.(?:png|jpe?g|webp))$/i); if (stale) removePrivateMap(stale[1]) }
    items.splice(index, 1); await saveData(data); return { status: 204, body: null }
  }
  return { status: 405, body: { error: 'method not allowed' } }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    const method = req.method || 'GET'
    if (method === 'OPTIONS' && url.pathname.startsWith('/api/')) return res.writeHead(204, corsHeaders()).end()
    if (url.pathname === '/api/health') return json(res, 200, { ok: true, service: 'sy-greece-admin', time: new Date().toISOString() })
    if (url.pathname === '/api/miniprogram/home' && method === 'GET') { const data = readData(); return json(res, 200, { home: publicHome(data) }) }
    // ---- 商品售卖公开接口：只读、只返回已上架数据 ----
    if (method === 'GET' && (url.pathname === '/api/miniprogram/shop/categories' || url.pathname === '/api/miniprogram/shop/summary' || /^\/api\/miniprogram\/shop\/products(?:\/[^/]+)?$/.test(url.pathname))) {
      const data = readData()
      const published = publicShopProducts(data)
      if (url.pathname === '/api/miniprogram/shop/categories') return json(res, 200, { items: publicShopCategories(data) })
      if (url.pathname === '/api/miniprogram/shop/summary') {
        const categories = publicShopCategories(data)
        return json(res, 200, { productCount: published.length, categoryCount: categories.length, categories })
      }
      const detailMatch = url.pathname.match(/^\/api\/miniprogram\/shop\/products\/([^/]+)$/)
      if (detailMatch) {
        const productId = decodeURIComponent(detailMatch[1])
        const product = published.find((item) => item.id === productId)
        if (!product) return json(res, 404, { code: 'SHOP_PRODUCT_NOT_FOUND', error: '商品不存在或已下架' })
        return json(res, 200, { product: publicShopProduct(product) })
      }
      const { page, pageSize } = shopPagination(url.searchParams, { defaultSize: 10, maxSize: 50 })
      const categoryId = String(url.searchParams.get('categoryId') || '').trim()
      const requestedSort = String(url.searchParams.get('sort') || '').trim()
      const sortKey = ['recommend', 'newest', 'price-asc', 'price-desc'].includes(requestedSort) ? requestedSort : 'recommend'
      const scoped = categoryId ? published.filter((item) => item.categoryId === categoryId) : published
      const sorted = shopSortProducts(scoped, sortKey)
      const start = (page - 1) * pageSize
      const items = sorted.slice(start, start + pageSize).map(publicShopProduct)
      return json(res, 200, { items, total: sorted.length, page, pageSize, sort: sortKey, categoryId, hasMore: start + items.length < sorted.length })
    }
    if (url.pathname === '/api/miniprogram/shop/profile' && method === 'GET') {
      const profile = normalizeShopProfile(readData().shopProfile)
      return json(res, 200, { profile: { ...profile, logo: optimizedPublicImageUrl(profile.logo) || '' }, giftOptions: SHOP_GIFT_OPTIONS })
    }
    // ---- 服务端购物车与收藏（用户令牌、整 payload 持久化）----
    const shopCartPath = '/api/miniprogram/shop/cart'
    const shopCartItemsPath = `${shopCartPath}/items`
    const shopCartSelectionPath = `${shopCartPath}/selection`
    const shopFavoritesPath = '/api/miniprogram/shop/favorites'
    const shopFavoriteMatch = url.pathname.match(/^\/api\/miniprogram\/shop\/favorites\/([^/]+)$/)
    if (url.pathname === shopCartPath || url.pathname === shopCartItemsPath || url.pathname === shopCartSelectionPath || url.pathname === shopFavoritesPath || shopFavoriteMatch) {
      const needsBody = (url.pathname === shopCartItemsPath && ['POST', 'PATCH'].includes(method)) || (url.pathname === shopCartSelectionPath && method === 'PATCH') || (url.pathname === shopFavoritesPath && method === 'POST')
      const parsedInput = needsBody ? await body(req) : {}
      const input = parsedInput && typeof parsedInput === 'object' && !Array.isArray(parsedInput) ? parsedInput : {}
      const outcome = await withShopOrderLock(async () => {
        const data = readData()
        const user = miniProgramUserFromRequest(req, data)
        if (!user) return { status: 401, body: { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' } }
        if (url.pathname === shopCartPath) {
          if (method !== 'GET') return { status: 405, body: { error: 'method not allowed' } }
          return { status: 200, body: { cart: publicShopCart(data, shopCartForUser(data, user.id)) } }
        }
        if (url.pathname === shopCartItemsPath) {
          if (method === 'POST') {
            if (typeof input.productId !== 'string' || !input.productId.trim() || (input.skuId != null && typeof input.skuId !== 'string')) return { status: 422, body: { code: 'SHOP_CART_INVALID_ITEM', error: '请提供有效的商品 ID 和 SKU ID' } }
            const productId = input.productId.trim()
            const skuId = String(input.skuId ?? '').trim()
            const quantity = shopRequestedQuantity(input.quantity)
            if (quantity == null) return { status: 422, body: { code: 'SHOP_CART_INVALID_QUANTITY', error: '购物车数量需为 1–99 的整数' } }
            const resolved = shopPurchaseSource(data, productId, skuId)
            if (resolved.error) return { status: 422, body: { code: resolved.error, error: resolved.message, productId, ...(resolved.skuId ? { skuId: resolved.skuId } : {}) } }
            const cart = shopCartForUser(data, user.id, true)
            const key = shopCartKey(productId, skuId)
            let line = cart.items.find((item) => shopCartKey(item.productId, item.skuId || '') === key)
            const currentQuantity = line ? shopRequestedQuantity(line.quantity) : 0
            if (line && currentQuantity == null) return { status: 422, body: { code: 'SHOP_CART_INVALID_QUANTITY', error: '购物车已有数量异常，请先删除该商品' } }
            const nextQuantity = currentQuantity + quantity
            if (nextQuantity > SHOP_ORDER_MAX_QUANTITY) return { status: 422, body: { code: 'SHOP_CART_INVALID_QUANTITY', error: '同一商品规格累计数量需为 1–99 的整数', productId, skuId } }
            const available = Math.max(0, Math.trunc(Number(resolved.source.stock) || 0))
            if (nextQuantity > available) return { status: 422, body: { code: 'SHOP_ORDER_STOCK_INSUFFICIENT', error: '当前可售库存不足', productId, ...(skuId ? { skuId } : {}), available } }
            const now = new Date().toISOString()
            if (line) { line.quantity = nextQuantity; line.updatedAt = now }
            else {
              line = { productId, skuId, quantity, selected: true, createdAt: now, updatedAt: now }
              cart.items.push(line)
            }
            cart.updatedAt = now
            await saveData(data)
            return { status: 200, body: { cart: publicShopCart(data, cart) } }
          }
          if (method === 'PATCH') {
            if (typeof input.productId !== 'string' || !input.productId.trim() || (input.skuId != null && typeof input.skuId !== 'string')) return { status: 422, body: { code: 'SHOP_CART_INVALID_ITEM', error: '请提供有效的商品 ID 和 SKU ID' } }
            const productId = input.productId.trim()
            const skuId = String(input.skuId ?? '').trim()
            const hasQuantity = Object.hasOwn(input, 'quantity')
            const hasSelected = Object.hasOwn(input, 'selected')
            if (!hasQuantity && !hasSelected) return { status: 422, body: { code: 'SHOP_CART_NOTHING_TO_UPDATE', error: '请提供数量或选中状态' } }
            if (hasSelected && typeof input.selected !== 'boolean') return { status: 422, body: { code: 'SHOP_CART_INVALID_SELECTION', error: 'selected 必须是布尔值' } }
            const cart = shopCartForUser(data, user.id)
            const line = cart?.items.find((item) => shopCartKey(item.productId, item.skuId || '') === shopCartKey(productId, skuId))
            if (!line) return { status: 404, body: { code: 'SHOP_CART_ITEM_NOT_FOUND', error: '购物车商品不存在' } }
            let resolved = null
            const quantity = hasQuantity ? shopRequestedQuantity(input.quantity) : shopRequestedQuantity(line.quantity)
            if (hasQuantity && quantity == null) return { status: 422, body: { code: 'SHOP_CART_INVALID_QUANTITY', error: '购物车数量需为 1–99 的整数' } }
            if (hasQuantity || input.selected === true) {
              resolved = shopPurchaseSource(data, productId, skuId)
              if (resolved.error) return { status: 422, body: { code: resolved.error, error: resolved.message, productId, ...(resolved.skuId ? { skuId: resolved.skuId } : {}) } }
              const available = Math.max(0, Math.trunc(Number(resolved.source.stock) || 0))
              if (quantity > available) return { status: 422, body: { code: 'SHOP_ORDER_STOCK_INSUFFICIENT', error: '当前可售库存不足', productId, ...(skuId ? { skuId } : {}), available } }
            }
            const now = new Date().toISOString()
            if (hasQuantity) line.quantity = quantity
            if (hasSelected) line.selected = input.selected
            line.updatedAt = now
            cart.updatedAt = now
            await saveData(data)
            return { status: 200, body: { cart: publicShopCart(data, cart) } }
          }
          if (method === 'DELETE') {
            const productId = String(url.searchParams.get('productId') || '').trim()
            const skuId = String(url.searchParams.get('skuId') || '').trim()
            if (!productId) return { status: 422, body: { code: 'SHOP_CART_INVALID_ITEM', error: '请提供商品 ID' } }
            const cart = shopCartForUser(data, user.id)
            const index = cart?.items.findIndex((item) => shopCartKey(item.productId, item.skuId || '') === shopCartKey(productId, skuId)) ?? -1
            if (index < 0) return { status: 404, body: { code: 'SHOP_CART_ITEM_NOT_FOUND', error: '购物车商品不存在' } }
            cart.items.splice(index, 1)
            cart.updatedAt = new Date().toISOString()
            await saveData(data)
            return { status: 200, body: { cart: publicShopCart(data, cart) } }
          }
          return { status: 405, body: { error: 'method not allowed' } }
        }
        if (url.pathname === shopCartSelectionPath) {
          if (method !== 'PATCH') return { status: 405, body: { error: 'method not allowed' } }
          if (typeof input.selected !== 'boolean') return { status: 422, body: { code: 'SHOP_CART_INVALID_SELECTION', error: 'selected 必须是布尔值' } }
          const cart = shopCartForUser(data, user.id)
          if (!cart || !cart.items.length) return { status: 200, body: { cart: publicShopCart(data, cart) } }
          const now = new Date().toISOString()
          let changed = false
          for (const line of cart.items) {
            const selected = input.selected && shopCartLineView(data, line).availability.available
            if (line.selected !== selected) { line.selected = selected; line.updatedAt = now; changed = true }
          }
          if (changed) { cart.updatedAt = now; await saveData(data) }
          return { status: 200, body: { cart: publicShopCart(data, cart) } }
        }
        if (url.pathname === shopFavoritesPath) {
          if (method === 'GET') {
            const items = (Array.isArray(data.shopFavorites) ? data.shopFavorites : [])
              .filter((item) => item?.userId === user.id)
              .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
              .map((item) => publicShopFavorite(data, item))
            return { status: 200, body: { items, total: items.length } }
          }
          if (method === 'POST') {
            if (typeof input.productId !== 'string' || !input.productId.trim()) return { status: 422, body: { code: 'SHOP_FAVORITE_INVALID_PRODUCT', error: '请提供有效的商品 ID' } }
            const productId = input.productId.trim()
            const product = (data.shopProducts || []).find((item) => item.id === productId && item.status === 'published')
            if (!product) return { status: 422, body: { code: 'SHOP_PRODUCT_NOT_FOUND', error: '商品不存在或已下架', productId } }
            if (!Array.isArray(data.shopFavorites)) data.shopFavorites = []
            let favorite = data.shopFavorites.find((item) => item?.userId === user.id && item.productId === productId)
            if (!favorite) {
              favorite = { userId: user.id, productId, createdAt: new Date().toISOString() }
              data.shopFavorites.push(favorite)
              await saveData(data)
            }
            return { status: 200, body: { favorite: publicShopFavorite(data, favorite) } }
          }
          return { status: 405, body: { error: 'method not allowed' } }
        }
        if (shopFavoriteMatch) {
          if (method !== 'DELETE') return { status: 405, body: { error: 'method not allowed' } }
          let productId = ''
          try { productId = decodeURIComponent(shopFavoriteMatch[1]).trim() } catch {}
          if (!productId) return { status: 422, body: { code: 'SHOP_FAVORITE_INVALID_PRODUCT', error: '请提供有效的商品 ID' } }
          const favorites = Array.isArray(data.shopFavorites) ? data.shopFavorites : []
          const remaining = favorites.filter((item) => !(item?.userId === user.id && item.productId === productId))
          if (remaining.length !== favorites.length) { data.shopFavorites = remaining; await saveData(data) }
          return { status: 204, body: null }
        }
        return { status: 404, body: { error: 'not found' } }
      })
      if (outcome.status === 204) return res.writeHead(204, corsHeaders()).end()
      return json(res, outcome.status, outcome.body)
    }
    // ---- 商品订单（小程序侧）：复用现有小程序身份（miniProgramUserFromRequest）----

    // 未登录错误码与其它 miniprogram 接口保持一致：401 MINIPROGRAM_LOGIN_REQUIRED。
    if (url.pathname === '/api/miniprogram/shop/orders' && method === 'POST') {
      const input = await body(req)
      const outcome = await withShopOrderLock(async () => {
        const data = readData()
        const user = miniProgramUserFromRequest(req, data)
        if (!user) return { status: 401, body: { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' } }
        const address = shopOrderAddress(input.address || {})
        const addressError = shopOrderAddressError(address)
        if (addressError) return { status: 422, body: { code: 'SHOP_ORDER_INVALID_ADDRESS', error: addressError } }
        const gift = shopOrderGift(input)
        if (gift.code) return { status: 422, body: gift }
        const picked = shopOrderLines(data, input.items)
        if (picked.error) {
          return { status: 422, body: { code: picked.error, error: picked.message, ...(picked.productId ? { productId: picked.productId } : {}), ...(picked.skuId ? { skuId: picked.skuId } : {}), ...(picked.available != null ? { available: picked.available } : {}) } }
        }
        const orders = Array.isArray(data.shopOrders) ? data.shopOrders : (data.shopOrders = [])
        const orderNo = shopOrderNumber(new Set(orders.map((row) => String(row.orderNo || '')).filter(Boolean)))
        const order = shopOrderFromLines(user, picked.lines, {
          orderNo,
          shopProfile: data.shopProfile,
          address,
          delivery: shopDeliveryMethod(input.delivery),
          gift,
          remark: String(input.remark ?? '').trim(),
        })
        // 校验已在 shopOrderLines 完成；这里同步扣减，再和其它写入一起落库。
        const now = new Date().toISOString()
        for (const line of picked.lines) {
          const source = line.sku || line.product
          source.stock = Math.max(0, Math.trunc(Number(source.stock) || 0) - line.quantity)
          Object.assign(line.product, shopAvailability(line.product))
          line.product.updatedAt = now
        }
        orders.push(order)
        await saveData(data)
        return { status: 201, body: { order: publicShopOrder(order) } }
      })
      return json(res, outcome.status, outcome.body)
    }
    if (url.pathname === '/api/miniprogram/shop/orders' && method === 'GET') {
      const data = readData()
      const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      const { page, pageSize } = shopPagination(url.searchParams, { defaultSize: 10, maxSize: 50 })
      const requestedStatus = String(url.searchParams.get('status') || '').trim()
      const status = SHOP_ORDER_STATUSES.includes(requestedStatus) ? requestedStatus : ''
      const mine = (Array.isArray(data.shopOrders) ? data.shopOrders : [])
        .filter((order) => order.userId === user.id && (!status || order.status === status))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      const start = (page - 1) * pageSize
      const items = mine.slice(start, start + pageSize).map(publicShopOrder)
      return json(res, 200, { items, total: mine.length, page, pageSize, status, hasMore: start + items.length < mine.length })
    }
    const miniShopOrderMatch = url.pathname.match(/^\/api\/miniprogram\/shop\/orders\/([^/]+)$/)
    if (miniShopOrderMatch && method === 'GET') {
      const data = readData()
      const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      const orderId = decodeURIComponent(miniShopOrderMatch[1])
      const order = (Array.isArray(data.shopOrders) ? data.shopOrders : []).find((row) => row.id === orderId)
      // 别人的订单与不存在的订单同样返回 404，避免泄露订单是否存在。
      if (!order || order.userId !== user.id) return json(res, 404, { code: 'SHOP_ORDER_NOT_FOUND', error: '订单不存在' })
      return json(res, 200, { order: publicShopOrder(order) })
    }
    if (url.pathname === '/api/readiness' && method === 'GET') { const result = readiness(readData()); return json(res, result.ok ? 200 : 503, result) }
    if (url.pathname === '/robots.txt' && method === 'GET') { const data = readData(); const base = siteBase(data, req); return text(res, 200, `User-agent: *\nAllow: /\nDisallow: /manage-9f3k7\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`, 'text/plain; charset=utf-8') }
    if (url.pathname === '/sitemap.xml' && method === 'GET') return text(res, 200, sitemap(readData(), req), 'application/xml; charset=utf-8')
    if (url.pathname === '/llms.txt' && method === 'GET') return text(res, 200, llms(readData(), req), 'text/plain; charset=utf-8')
    if (url.pathname === '/api/auth/login' && method === 'POST') {
      if (!adminPassword) return json(res, 503, { error: '后台安全密码尚未配置' })
      const input = await body(req)
      if (input.password !== adminPassword) return json(res, 401, { error: '密码不正确' })
      const token = createAdminSessionToken(adminSessionSecret, adminTokenTtlMs)
      return json(res, 200, { token, tokenType: 'Bearer', expiresIn: Math.floor(adminTokenTtlMs / 1000), user: { name: 'SY Admin', role: 'editor' } })
    }
    if (url.pathname === '/api/content' && method === 'GET') return json(res, 200, publicContent(readData(), url.searchParams.get('country') || 'greece', { includeAttractionDetails: url.searchParams.get('includeAttractionDetails')?.toLowerCase() !== 'false' }))
    if (url.pathname === '/api/tickets/feed' && method === 'GET') {
      if (!ticketsFeedAuthorized(req)) return json(res, 401, { code: 'UNAUTHORIZED', error: '缺少或无效的工单读取令牌' })
      const data = readData()
      if (!Array.isArray(data.workTickets)) data.workTickets = []
      const requested = String(url.searchParams.get('status') || '').trim()
      const allowed = requested && requested !== 'all' ? new Set(requested.split(',').map((value) => value.trim()).filter((value) => WORK_TICKET_STATUSES.includes(value))) : null
      const since = String(url.searchParams.get('since') || '').trim()
      const sinceTime = since ? Date.parse(since) : NaN
      const limit = Math.min(200, Math.max(1, Number.parseInt(url.searchParams.get('limit') || '50', 10) || 50))
      const items = workTicketsSorted(data.workTickets)
        .filter((ticket) => (allowed ? allowed.has(ticket.status) : ticket.status !== 'cancelled'))
        .filter((ticket) => (Number.isFinite(sinceTime) ? Date.parse(ticket.updatedAt || '') >= sinceTime : true))
        .slice(0, limit)
        .map((ticket) => workTicketFeedItem(ticket, siteBase(data, req)))
      if (String(url.searchParams.get('format') || '').toLowerCase() === 'md') {
        res.writeHead(200, { ...corsHeaders(), 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' })
        return res.end(rewriteMediaText(workTicketFeedMarkdown(items)))
      }
      return json(res, 200, { generatedAt: new Date().toISOString(), count: items.length, items })
    }
    if (url.pathname === '/api/miniprogram/access' && method === 'GET') return json(res, 200, miniProgramAccessPayload(readData()))
    if (url.pathname === '/api/miniprogram/planner-deposits/config' && method === 'GET') {
      const data = readData()
      return json(res, 200, plannerDepositPublicConfig(data))
    }
    if (url.pathname === '/api/miniprogram/planner-deposits/orders' && method === 'POST') {
      const input = await body(req)
      const outcome = await withPlannerDepositLock(async () => {
        const data = readData()
        const user = plannerDepositUser(data, req)
        if (!user) return { status: 401, body: { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' } }
        if (!user.phone) return { status: 403, body: { code: 'PHONE_BIND_REQUIRED', error: '支付前请先绑定手机号' } }
        const tierId = String(input.tierId || '')
        const config = plannerDepositPublicConfig(data)
        const tier = config.tiers.find((item) => item.id === tierId)
        if (!tier) return { status: 422, body: { code: 'PLANNER_TIER_INVALID', error: '定金档位无效' } }
        const idempotencyKey = String(req.headers['idempotency-key'] || '')
        const intentId = String(input.intentId || '')
        if (!validPlannerUuid(idempotencyKey) || !validPlannerUuid(intentId)) return { status: 422, body: { code: 'PLANNER_IDEMPOTENCY_KEY_INVALID', error: '付款意图标识格式无效' } }
        const idempotencyHash = plannerKeyHash(idempotencyKey)
        const intentHash = plannerKeyHash(intentId)
        const orders = plannerDepositOrders(data)
        let prior = plannerDepositByRequest(data, user.id, idempotencyHash, intentHash)
        if (prior?.conflict) return { status: 409, body: { code: 'PLANNER_IDEMPOTENCY_CONFLICT', error: '幂等键和付款意图分别绑定到不同订单' } }
        if (prior) {
          const sameIntent = (prior.intentIdHashes || []).includes(intentHash)
          const sameIdempotencyKey = (prior.idempotencyKeyHashes || []).includes(idempotencyHash)
          if (prior.tierId !== tierId || (sameIdempotencyKey && !sameIntent) || (sameIntent && prior.quoteVersion !== input.quoteVersion && prior.status !== 'pending_payment')) {
            return { status: 409, body: { code: 'PLANNER_IDEMPOTENCY_CONFLICT', error: '幂等键或付款意图已绑定到不同请求' } }
          }
          if (!sameIdempotencyKey || !sameIntent) bindPlannerRetryKeys(prior, idempotencyHash, intentHash)
          if (prior.status === 'pending_payment' && realPayRequestReady(wechatPay)) await reconcilePlannerDeposit(data, prior)
          if (prior.status === 'pending_payment' && (prior.quoteVersion !== config.quoteVersion || input.quoteVersion !== config.quoteVersion)) {
            await saveData(data)
            return { status: 409, body: { code: 'PLANNER_PAYMENT_UNRESOLVED', error: '原支付订单仍未确认，请先查询原订单', details: { order: plannerOrderSummary(prior) } } }
          }
          if (prior.status !== 'pending_payment' || !plannerDepositEnabled()) {
            await saveData(data)
            return { status: 200, body: { ...plannerOrderDetailResponse(prior), payment: null, idempotent: true } }
          }
          try {
            let payment = null
            if (prior.prepayId) payment = buildMiniProgramPayment(wechatPay, prior.prepayId)
            else {
              const prepay = await createMiniProgramPrepay(wechatPay, { description: prior.description, outTradeNo: prior.orderNo, amountTotal: prior.amountFen, currency: prior.currency, openid: prior.openid })
              prior.prepayId = prepay.prepayId
              payment = prepay.payment
              prior.updatedAt = new Date().toISOString()
              await saveData(data)
            }
            return { status: 200, body: { ...plannerOrderDetailResponse(prior), payment, idempotent: true } }
          } catch (error) {
            await saveData(data)
            return { status: 502, body: { code: error.code || 'WECHAT_PAY_PREPAY_FAILED', error: '微信支付下单失败，请重试原订单', retryable: true, order: plannerOrderSummary(prior) } }
          }
        }
        const active = plannerDepositActiveForUser(data, user.id, tierId)
        if (active) {
          bindPlannerRetryKeys(active, idempotencyHash, intentHash)
          if (active.status === 'pending_payment' && realPayRequestReady(wechatPay)) await reconcilePlannerDeposit(data, active)
          if (active.status === 'pending_payment' && active.quoteVersion !== config.quoteVersion) {
            await saveData(data)
            return { status: 409, body: { code: 'PLANNER_PAYMENT_UNRESOLVED', error: '该档位旧报价订单仍未确认，请先查询原订单', details: { order: plannerOrderSummary(active) } } }
          }
          if (active.status === 'pending_payment') {
            if (!plannerDepositEnabled()) {
              await saveData(data)
              return { status: 503, body: { code: 'PLANNER_DEPOSIT_UNAVAILABLE', error: '该订单可继续查单，当前未开放新的支付调起', order: plannerOrderSummary(active) } }
            }
            try {
              let payment = null
              if (active.prepayId) payment = buildMiniProgramPayment(wechatPay, active.prepayId)
              else {
                const prepay = await createMiniProgramPrepay(wechatPay, { description: active.description, outTradeNo: active.orderNo, amountTotal: active.amountFen, currency: active.currency, openid: active.openid })
                active.prepayId = prepay.prepayId
                payment = prepay.payment
                active.updatedAt = new Date().toISOString()
              }
              await saveData(data)
              return { status: 200, body: { ...plannerOrderDetailResponse(active), payment, idempotent: true, recovered: true } }
            } catch (error) {
              await saveData(data)
              return { status: 502, body: { code: error.code || 'WECHAT_PAY_PREPAY_FAILED', error: '微信支付下单失败，请重试原订单', retryable: true, order: plannerOrderSummary(active) } }
            }
          }
          if (active.status === 'review_required') {
            await saveData(data)
            return { status: 409, body: { code: 'PLANNER_PAYMENT_UNRESOLVED', error: '该档位订单需人工核对', details: { order: plannerOrderSummary(active) } } }
          }
          prior = active
        }
        if (input.quoteVersion !== config.quoteVersion) return { status: 409, body: { code: 'PLANNER_QUOTE_CHANGED', error: '定金报价已更新，请重新确认', details: { latestConfig: config } } }
        if (!plannerDepositEnabled()) return { status: 503, body: { code: 'PLANNER_DEPOSIT_UNAVAILABLE', error: '规划师定金收款暂不可用' } }
        const now = new Date().toISOString()
        const order = {
          id: newPlannerOrderId(), orderNo: newPlannerOrderNumber(), userId: user.id, openid: user.openid,
          phone: user.phone, status: 'pending_payment', tierId, tierLabel: tier.label, quoteVersion: config.quoteVersion,
          amountFen: tier.amountFen, currency: 'CNY', termsSnapshot: plannerDepositTermsSnapshot(config, tier),
          idempotencyKeyHashes: [idempotencyHash], intentIdHashes: [intentHash],
          description: `规划师服务定金 · ${tier.label}`,
          createdAt: now, updatedAt: now, expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          serviceStatus: 'not_started', fulfillmentStatus: 'not_started', offsetStatus: 'not_created', audit: [],
        }
        orders.push(order)
        // Persist the order number and retry indexes before any provider request.
        await saveData(data)
        try {
          const prepay = await createMiniProgramPrepay(wechatPay, { description: order.description, outTradeNo: order.orderNo, amountTotal: order.amountFen, currency: order.currency, openid: user.openid })
          order.prepayId = prepay.prepayId
          order.updatedAt = new Date().toISOString()
          await saveData(data)
          return { status: 201, body: { ...plannerOrderDetailResponse(order), payment: prepay.payment } }
        } catch (error) {
          await saveData(data)
          return { status: 502, body: { code: error.code || 'WECHAT_PAY_PREPAY_FAILED', error: '微信支付下单失败，请重试原订单', retryable: true, order: plannerOrderSummary(order) } }
        }
      })
      return json(res, outcome.status, outcome.body)
    }
    if (url.pathname === '/api/miniprogram/planner-deposits/orders' && method === 'GET') {
      const data = readData()
      const user = plannerDepositUser(data, req)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      const page = Math.max(1, Math.trunc(Number(url.searchParams.get('page') || 1)) || 1)
      const pageSize = Math.min(50, Math.max(1, Math.trunc(Number(url.searchParams.get('pageSize') || 10)) || 10))
      const status = String(url.searchParams.get('status') || '')
      const rows = plannerDepositOrders(data).filter((order) => order.userId === user.id && (!status || order.status === status)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      const start = (page - 1) * pageSize
      return json(res, 200, { items: rows.slice(start, start + pageSize).map(plannerOrderSummary), total: rows.length, page, pageSize, hasMore: start + pageSize < rows.length })
    }
    const plannerDepositOrderMatch = url.pathname.match(/^\/api\/miniprogram\/planner-deposits\/orders\/([^/]+)$/)
    if (plannerDepositOrderMatch && method !== 'GET') return json(res, 405, { code: 'METHOD_NOT_ALLOWED', error: '客户端仅支持订单查询' })
    if (url.pathname.startsWith('/api/miniprogram/planner-deposits/orders/') && method !== 'GET') return json(res, 404, { code: 'PLANNER_ROUTE_NOT_FOUND', error: '订单写入操作不存在' })
    if (plannerDepositOrderMatch && method === 'GET') {
      const data = readData()
      const user = plannerDepositUser(data, req)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      const order = plannerDepositOrders(data).find((item) => item.id === decodeURIComponent(plannerDepositOrderMatch[1]) && item.userId === user.id)
      if (!order) return json(res, 404, { code: 'PLANNER_ORDER_NOT_FOUND', error: '订单不存在' })
      if (order.status === 'pending_payment' && realPayRequestReady(wechatPay)) await withPlannerDepositLock(() => reconcilePlannerDeposit(data, order))
      return json(res, 200, plannerOrderDetailResponse(order))
    }
    if (url.pathname === '/api/wechat/pay/notify' && method === 'POST') return withPlannerDepositLock(() => handleWechatPayNotify(req, res))
    const mapRoute = url.pathname.match(/^\/api\/miniprogram\/attraction-map\/([a-f0-9]{32}\.(?:png|jpe?g|webp))$/i)
    if (mapRoute && ['GET', 'HEAD'].includes(method)) {
      // View-only: streamed from a private directory with no download filename and no static path.
      if (streamPrivateMap(req, res, mapRoute[1], corsHeaders())) return
      return json(res, 404, { code: 'MAP_NOT_FOUND', error: '地图不存在' })
    }
    const audioRoute = url.pathname.match(/^\/api\/miniprogram\/audio\/([^/]+)\/(preview|access|full)$/)
    if (audioRoute && ['GET', 'HEAD'].includes(method)) {
      const data = readData()
      const track = visibleTrack(data, audioRoute[1])
      if (!track) return json(res, 404, { code: 'AUDIO_NOT_FOUND', error: '音频不存在、未发布或不可播放' })
      const section = audioRoute[2]
      if (section === 'preview') {
        if (streamPrivateAudio(req, res, { previewFile: track.previewFile, audioFile: track.audioFile }, corsHeaders())) return
        if (await proxyOssAudio(req, res, track.previewFile, corsHeaders())) return
        return json(res, 404, { code: 'AUDIO_NOT_FOUND', error: '试听文件不可用' })
      }
      const simulation = miniProgramSimulationEnabled()
      const identity = simulation ? simulationUserIdentity(req) : miniProgramUserFromRequest(req, data)
      const subject = simulation ? identity && (identity.phoneHash ? `sim-phone:${identity.phoneHash}` : `sim-key:${identity.key}`) : identity && `user:${identity.id}`
      const entitlements = identity ? (simulation ? simulationEntitlements(data, identity) : realPaymentEntitlements(data, identity)) : null
      const authorized = audioEntitled(track, entitlements)
      const previewUrl = publicAudioUrl(track.previewFile) || `/api/miniprogram/audio/${encodeURIComponent(track.id)}/preview`
      if (section === 'access') {
        if (method !== 'GET') return json(res, 405, { code: 'METHOD_NOT_ALLOWED', error: 'method not allowed' })
        const access = authorized ? 'full' : 'preview'
        const token = authorized ? signedAudioToken(track.id, subject || 'anonymous', adminSessionSecret) : null
        const effectiveMode = effectiveUnlockMode(track)
        return json(res, 200, { id: track.id, access, unlockMode: effectiveMode, previewSeconds: Math.min(60, Math.max(1, Number(track.previewSeconds) || 60)), previewUrl, fullUrl: token ? `/api/miniprogram/audio/${encodeURIComponent(track.id)}/full?token=${encodeURIComponent(token)}` : null, expiresIn: token ? 300 : null, reason: authorized ? null : effectiveMode === 'locked' ? 'NO_PRODUCT_CONFIGURED' : !identity ? 'MINIPROGRAM_LOGIN_REQUIRED' : 'AUDIO_ENTITLEMENT_REQUIRED' })
      }
      const signedSubject = verifySignedAudioToken(url.searchParams.get('token'), adminSessionSecret, track.id)
      if (!signedSubject) return json(res, 401, { code: 'AUDIO_TOKEN_REQUIRED', error: '请重新获取播放地址' })
      let playbackIdentity = null
      if (simulation && signedSubject.startsWith('sim-phone:')) {
        const phoneHash = signedSubject.slice(10)
        playbackIdentity = { phoneHash, userId: `sim-phone-${phoneHash.slice(0, 20)}`, key: '' }
      }
      else if (simulation && signedSubject.startsWith('sim-key:')) playbackIdentity = { key: signedSubject.slice(8) }
      else if (!simulation && signedSubject.startsWith('user:')) playbackIdentity = (data.miniprogramUsers || []).find((user) => user.id === signedSubject.slice(5)) || null
      const playbackEntitlements = playbackIdentity ? (simulation ? simulationEntitlements(data, playbackIdentity) : realPaymentEntitlements(data, playbackIdentity)) : null
      if (!playbackIdentity || !audioEntitled(track, playbackEntitlements)) return json(res, 403, { code: 'AUDIO_ENTITLEMENT_REQUIRED', error: '尚未获得该音频完整播放权限' })
      if (streamPrivateAudio(req, res, { previewFile: track.previewFile, audioFile: track.audioFile }, corsHeaders())) return
      if (await proxyOssAudio(req, res, track.audioFile, corsHeaders())) return
      return json(res, 404, { code: 'AUDIO_NOT_FOUND', error: '音频文件不可用' })
    }
    if (url.pathname === '/api/miniprogram/simulation/session' && method === 'POST') {
      if (!miniProgramSimulationEnabled()) return miniProgramSimulationDisabled(res)
      if (!simulationTokenSecret()) return json(res, 503, { code: 'SIMULATION_SECRET_NOT_CONFIGURED', error: '模拟测试会话未配置签名密钥' })
      const input = await body(req)
      try {
        const phone = normalizeSimulationPhone(input.phone); const phoneHash = simulationPhoneHash(phone)
        return json(res, 200, { simulation: true, accessToken: createSimulationToken(phone), tokenType: 'Bearer', expiresIn: 24 * 60 * 60, user: { id: `sim-phone-${phoneHash.slice(0, 20)}`, phoneBound: true, phoneMasked: maskPhone(phone), phoneFull: phone } })
      } catch (error) { return json(res, 422, { code: 'INVALID_SIMULATION_PHONE', error: error.message }) }
    }
    if (url.pathname === '/api/miniprogram/knowledge/config' && method === 'GET') {
      return json(res, 200, miniProgramKnowledgeConfig(readData()))
    }
    const videoAccessMatch = url.pathname.match(/^\/api\/miniprogram\/video\/([^/]+)\/access$/)
    if (videoAccessMatch && method === 'GET') {
      const data = readData()
      const video = (data.guideVideos || []).find((item) => item.id === decodeURIComponent(videoAccessMatch[1]) && item.status === 'published')
      if (!video) return json(res, 404, { code: 'VIDEO_NOT_FOUND', error: '攻略视频不存在或未发布' })
      let identity = null
      if (miniProgramSimulationEnabled()) identity = simulationUserIdentity(req)
      else if (miniProgramRealPayEnabled()) { const user = miniProgramUserFromRequest(req, data); identity = user ? { key: 'user-'+user.id, userId: user.id, phone: user.phone, phoneHash: '' } : null }
      let entitlements = null
      if (identity) entitlements = miniProgramSimulationEnabled() ? simulationEntitlements(data, identity) : realPaymentEntitlements(data, miniProgramUserFromRequest(req, data))
      if (!identity) return json(res, 200, { id: video.id, access: 'locked', reason: 'MINIPROGRAM_LOGIN_REQUIRED', message: '请先微信登录' })
      if (isHumanitiesVideo(video) && !entitlements?.member) {
        // 年会员专属内容：锁定提示不能携带商品价格，避免被当成单独购买。
        return json(res, 200, { id: video.id, access: 'locked', reason: 'ANNUAL_MEMBERSHIP_REQUIRED', message: '开通年会员即可观看这部影集' })
      }
      if (!videoEntitled(video, entitlements)) return json(res, 200, { id: video.id, access: 'locked', reason: 'VIDEO_PURCHASE_REQUIRED', message: '购买后可观看完整视频', product: miniProgramKnowledgeConfig(data).products.guideVideo })
      const playUrl = ossSignedGetUrl(video.ossKey, 600)
      if (!playUrl) return json(res, 503, { code: 'VIDEO_STREAM_NOT_CONFIGURED', error: '视频服务未配置，请稍后再试' })
      if (isHumanitiesVideo(video)) {
        return json(res, 200, { id: video.id, access: 'full', playUrl, expiresIn: 600, unlockedVia: 'member', validUntil: entitlements?.memberExpiresAt || '' })
      }
      return json(res, 200, { id: video.id, access: 'full', playUrl, expiresIn: 600, unlockedVia: 'purchase' })
    }
    if (url.pathname === '/api/miniprogram/entitlements' && method === 'GET') {
      if (miniProgramSimulationEnabled()) {
        const data = readData(); const identity = simulationUserIdentity(req)
        if (!identity) return simulationUserRequired(res)
        return json(res, 200, simulationEntitlements(data, identity))
      }
      if (!miniProgramRealPayEnabled()) return miniProgramPaymentUnavailable(res)
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      return json(res, 200, realPaymentEntitlements(data, user))
    }
    if (url.pathname === '/api/miniprogram/orders' && method === 'GET') {
      if (miniProgramSimulationEnabled()) {
        const data = readData(); const identity = simulationUserIdentity(req)
        if (!identity) return simulationUserRequired(res)
        return json(res, 200, { simulation: true, items: simulationOrders(data, identity).map(publicSimulationOrder) })
      }
      if (!miniProgramRealPayEnabled()) return miniProgramPaymentUnavailable(res)
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      return json(res, 200, { simulation: false, payment: 'wechat-v3', items: realPaymentOrders(data, user).map(publicPaymentOrder) })
    }
    if (url.pathname === '/api/miniprogram/orders' && method === 'POST') {
      const data = readData(); const input = await body(req); const productType = String(input.productType || '').trim()
      if (miniProgramSimulationEnabled()) {
        const identity = simulationUserIdentity(req)
        if (!identity) return simulationUserRequired(res)
        if (!identity.phoneHash) return json(res, 422, { code: 'SIMULATION_PHONE_REQUIRED', error: '创建模拟订单前请先使用手机号创建测试会话' })
        const target = commercePurchaseTarget(productType, input, data)
        if (target.error) return json(res, 422, { code: target.error, error: target.message })
        const product = simulationProduct(data, productType, target)
        if (!product || product.enabled === false) return json(res, 422, { code: 'SIMULATION_PRODUCT_UNAVAILABLE', error: '模拟商品不可用' })
        const now = new Date().toISOString()
        const order = { id: id('sim-order'), testUser: identity.key, userId: identity.userId, verifiedPhone: identity.phone, phoneHash: identity.phoneHash, phone: identity.phone, status: 'pending', productType, attractionId: target.attractionId || '', cityId: target.cityId || '', albumId: target.albumId || '', trackId: target.trackId || '', videoId: target.videoId || '', name: product.description, description: product.description, price: product.price, amountTotal: product.amountTotal, currency: product.currency, createdAt: now }
        simulationState(data).orders.push(order); await saveData(data)
        return json(res, 201, { simulation: true, order: publicSimulationOrder(order), payment: null })
      }
      if (!miniProgramRealPayEnabled()) return miniProgramPaymentUnavailable(res)
      const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      if (!user.phone) return json(res, 403, { code: 'PHONE_BIND_REQUIRED', error: '支付前请先绑定手机号' })
      const target = commercePurchaseTarget(productType, input, data)
      if (target.error) return json(res, 422, { code: target.error, error: target.message })
      const product = realPaymentProduct(data, productType, target)
      if (!product) return json(res, 422, { code: 'PAYMENT_PRODUCT_UNAVAILABLE', error: '支付商品不可用或价格未配置' })
      const now = new Date().toISOString()
      const order = { id: id('mp-order'), outTradeNo: `SY${Date.now()}${crypto.randomBytes(5).toString('hex')}`, userId: user.id, openid: user.openid, phone: user.phone, status: 'pending', productType, attractionId: target.attractionId || '', cityId: target.cityId || '', albumId: target.albumId || '', trackId: target.trackId || '', videoId: target.videoId || '', name: product.description, description: product.description, price: product.price, amountTotal: product.amountTotal, currency: product.currency, createdAt: now }
      try {
        const prepay = await createMiniProgramPrepay(wechatPay, { ...order, openid: user.openid })
        order.prepayId = prepay.prepayId
        paymentOrders(data).push(order); await saveData(data)
        return json(res, 201, { simulation: false, paymentMode: 'wechat-v3', order: publicPaymentOrder(order), payment: prepay.payment })
      } catch (error) {
        console.error('[wechat-pay] prepay failed', JSON.stringify({
          status: Number(error.status) || 0,
          code: error.code || 'WECHAT_PAY_PREPAY_FAILED',
          message: redact(error.message || '微信支付下单失败'),
          appid: wechatPay.appid,
          mchid: wechatPay.mchid,
          serialNo: wechatPay.serialNo,
          outTradeNo: order.outTradeNo,
        }))
        return json(res, error.status >= 400 && error.status < 500 ? 422 : 502, { code: error.code || 'WECHAT_PAY_PREPAY_FAILED', error: '微信支付下单失败，请稍后再试' })
      }
    }
    const paymentOrderMatch = url.pathname.match(/^\/api\/miniprogram\/orders\/([^/]+)$/)
    if (paymentOrderMatch && method === 'GET' && !miniProgramSimulationEnabled()) {
      if (!miniProgramRealPayEnabled()) return miniProgramPaymentUnavailable(res)
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      const order = realPaymentOrders(data, user).find((item) => item.id === paymentOrderMatch[1])
      if (!order) return json(res, 404, { code: 'PAYMENT_ORDER_NOT_FOUND', error: '支付订单不存在' })
      const transaction = await refreshRealPaymentOrder(data, order)
      return json(res, 200, realPaymentOrderResponse(data, user, order, transaction ? { wechatTradeState: transaction.trade_state, wechatTradeStateDescription: transaction.trade_state_desc || '' } : {}))
    }
    const simulationOrderMatch = url.pathname.match(/^\/api\/miniprogram\/orders\/([^/]+)\/(simulate-paid|simulate-failed)$/)
    if (simulationOrderMatch && method === 'POST') {
      if (!miniProgramSimulationEnabled()) return miniProgramSimulationDisabled(res)
      const data = readData(); const identity = simulationUserIdentity(req)
      if (!identity) return simulationUserRequired(res)
      const order = simulationState(data).orders.find((item) => item.id === simulationOrderMatch[1] && (identity.phoneHash ? item.phoneHash === identity.phoneHash : item.testUser === identity.key))
      if (!order) return json(res, 404, { code: 'SIMULATION_ORDER_NOT_FOUND', error: '模拟订单不存在' })
      const nextStatus = simulationOrderMatch[2] === 'simulate-paid' ? 'paid' : 'failed'
      if (order.status === nextStatus) return json(res, 200, simulationOrderResponse(data, identity, order, nextStatus === 'failed' ? { code: 'SIMULATED_PAYMENT_FAILED', message: '模拟支付失败，未授予权益。', idempotent: true } : { idempotent: true }))
      if (order.status !== 'pending') return json(res, 409, { code: 'SIMULATION_ORDER_FINALIZED', error: '模拟订单已完成，不能重复改变状态' })
      order.status = nextStatus; order.updatedAt = new Date().toISOString()
      if (nextStatus === 'paid') {
        order.paidAt = order.updatedAt
        assignAnnualMembershipPeriod(order, simulationOrders(data, identity), order.paidAt)
      }
      if (nextStatus === 'failed') { order.failedAt = order.updatedAt; order.errorCode = 'SIMULATED_PAYMENT_FAILED'; order.errorMessage = '模拟支付失败，未授予权益。' }
      await saveData(data)
      return json(res, 200, simulationOrderResponse(data, identity, order, nextStatus === 'failed' ? { code: 'SIMULATED_PAYMENT_FAILED', message: '模拟支付失败，未授予权益。' } : {}))
    }
    if (url.pathname === '/api/miniprogram/simulation/reset' && method === 'POST') {
      if (!miniProgramSimulationEnabled()) return miniProgramSimulationDisabled(res)
      const data = readData(); const identity = simulationUserIdentity(req)
      if (!identity) return simulationUserRequired(res)
      const state = simulationState(data); state.orders = state.orders.filter((order) => identity.phoneHash ? order.phoneHash !== identity.phoneHash : order.testUser !== identity.key); await saveData(data)
      return json(res, 200, { simulation: true, reset: true, entitlements: simulationEntitlements(data, identity) })
    }
    const tripApiMatch = url.pathname.match(/^\/api\/trip\/([^/]+)$/)
    if (tripApiMatch && method === 'GET') {
      const data = readData()
      const trip = (data.customTrips || []).find((item) => item.token === tripApiMatch[1])
      if (!trip || trip.status === 'archived') return json(res, 404, { error: '行程链接无效或已失效' })
      return json(res, 200, trip)
    }
    if (url.pathname === '/api/miniprogram/auth/wx-login' && method === 'POST') {
      const input = await body(req)
      if (!input.code) return json(res, 422, { code: 'WX_LOGIN_CODE_REQUIRED', error: '缺少微信登录 code' })
      try {
        const session = await exchangeMiniProgramCode(String(input.code)); const profile = miniProfile(input)
        const data = readData(); data.miniprogramUsers = data.miniprogramUsers || []
        let user = data.miniprogramUsers.find((item) => item.openid === session.openid)
        if (!user) { user = { id: id('mpu'), openid: session.openid, unionid: session.unionid || '', phone: '', nickname: profile.nickname || fallbackMiniNickname(), avatarUrl: profile.avatarUrl, createdAt: new Date().toISOString() }; data.miniprogramUsers.push(user) } else {
          if (session.unionid && user.unionid !== session.unionid) user.unionid = session.unionid
          if (!user.nickname && profile.nickname) user.nickname = profile.nickname
          if (profile.avatarUrl) user.avatarUrl = profile.avatarUrl
          if (!user.nickname) user.nickname = fallbackMiniNickname()
        }
        user.updatedAt = new Date().toISOString(); await saveData(data)
        return json(res, 200, { accessToken: createMiniProgramToken(user.id), tokenType: 'Bearer', expiresIn: 30 * 24 * 60 * 60, user: authenticatedMiniProgramUser(user) })
      } catch (error) { return json(res, error.message === '小程序登录服务尚未配置' ? 503 : 502, { code: 'WECHAT_LOGIN_FAILED', error: error.message }) }
    }
    if (url.pathname === '/api/miniprogram/auth/me' && method === 'GET') {
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      if (!user.nickname) { user.nickname = fallbackMiniNickname(); await saveData(data) }
      return json(res, 200, { user: authenticatedMiniProgramUser(user) })
    }
    if (url.pathname === '/api/miniprogram/auth/phone' && method === 'POST') {
      const input = await body(req); const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      if (!input.code) return json(res, 422, { code: 'WX_PHONE_CODE_REQUIRED', error: '缺少微信手机号 code' })
      try {
        const result = await exchangePhoneCode(String(input.code)); const phone = normalizedPhone(result.phone_info)
        user.phone = phone; user.phoneBoundAt = new Date().toISOString(); user.updatedAt = new Date().toISOString(); await saveData(data)
        return json(res, 200, { user: authenticatedMiniProgramUser(user) })
      } catch (error) { return json(res, error.message === '小程序登录服务尚未配置' ? 503 : 502, { code: 'WECHAT_PHONE_BIND_FAILED', error: error.message }) }
    }
    if (url.pathname === '/api/miniprogram/profile' && method === 'GET') {
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      return json(res, 200, miniProgramProfile(data, user))
    }
    if (url.pathname === '/api/miniprogram/profile/avatar' && method === 'POST') {
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      try {
        const upload = await multipartImage(req)
        user.avatarUrl = await saveMiniProgramAvatar(data, req, upload.image, upload.mimeType)
        user.updatedAt = new Date().toISOString()
        await saveData(data)
        return json(res, 200, { user: publicMiniProgramUser(user) })
      } catch (error) {
        const status = error.message === 'payload too large' || error.message.includes('不能超过') ? 413 : 422
        return json(res, status, { code: 'MINIPROGRAM_AVATAR_UPLOAD_FAILED', error: error.message })
      }
    }
    if (url.pathname === '/api/miniprogram/profile' && method === 'PATCH') {
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      const input = await body(req); const nickname = validMiniNickname(input.nickname)
      if (!nickname) return json(res, 422, { code: 'INVALID_NICKNAME', error: '昵称不能为空或使用无效昵称' })
      user.nickname = nickname; user.updatedAt = new Date().toISOString(); await saveData(data)
      return json(res, 200, { user: publicMiniProgramUser(user) })
    }
    if (url.pathname === '/api/miniprogram/leads' && method === 'GET') {
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      const leadType = url.searchParams.get('leadType'); const status = url.searchParams.get('status')
      const items = data.leads.filter((lead) => lead.userId === user.id && (!leadType || lead.leadType === leadType) && (!status || lead.status === status)).map((lead) => { const { openid, unionid, ...safeLead } = lead; return safeLead })
      return json(res, 200, { items })
    }
    if (url.pathname === '/api/miniprogram/coupons' && method === 'GET') {
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      ensureMiniCollections(user); return json(res, 200, { items: user.coupons })
    }
    const miniCollectionMatch = url.pathname.match(/^\/api\/miniprogram\/(travelers|documents)(?:\/([^/]+))?$/)
    if (miniCollectionMatch && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
      const data = readData(); const user = miniProgramUserFromRequest(req, data)
      if (!user) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
      ensureMiniCollections(user)
      const collection = miniCollectionMatch[1]; const itemId = miniCollectionMatch[2]; const items = user[collection]; const serializer = collection === 'travelers' ? safeTraveler : safeDocument
      if (method === 'GET') {
        if (itemId) { const item = items.find((entry) => entry.id === itemId); return item ? json(res, 200, serializer(item)) : json(res, 404, { error: 'not found' }) }
        return json(res, 200, { items: items.map(serializer) })
      }
      if (method === 'POST') {
        const input = await body(req); const payload = collection === 'travelers' ? travelerPayload(input) : documentPayload(input)
        if (!payload) return json(res, 422, { error: '缺少必填字段 name' })
        const now = new Date().toISOString(); const item = { ...payload, id: id(collection === 'travelers' ? 'traveler' : 'document'), createdAt: now, updatedAt: now }; items.push(item); await saveData(data); return json(res, 201, serializer(item))
      }
      const index = items.findIndex((entry) => entry.id === itemId)
      if (index < 0) return json(res, 404, { error: 'not found' })
      if (method === 'DELETE') { items.splice(index, 1); await saveData(data); return res.writeHead(204).end() }
      const input = await body(req); const payload = collection === 'travelers' ? travelerPayload(input, items[index]) : documentPayload(input, items[index])
      if (!payload) return json(res, 422, { error: '缺少必填字段 name' })
      items[index] = { ...items[index], ...payload, updatedAt: new Date().toISOString() }; await saveData(data); return json(res, 200, serializer(items[index]))
    }
    if (url.pathname === '/api/leads' && method === 'POST') {
      const input = await body(req)
      const data = readData(); let miniProgramUser = null
      if (isMiniProgramLead(input)) {
        miniProgramUser = miniProgramUserFromRequest(req, data)
        if (!miniProgramUser) return json(res, 401, { code: 'MINIPROGRAM_LOGIN_REQUIRED', error: '请先微信登录' })
        if (!miniProgramUser.phone) return json(res, 403, { code: 'PHONE_BIND_REQUIRED', error: '提交前请先绑定手机号' })
      } else if (!input.contact) return json(res, 422, { error: '请填写联系方式' })
      const lead = { ...input, id: input.id || id('lead'), countryId: input.countryId || 'greece', source: input.source || input.platform || 'website', platform: input.platform || input.source || 'website', leadType: input.leadType || 'customization', status: 'new', createdAt: input.createdAt || new Date().toISOString() }
      // 用车咨询字段归一化：小程序与官网使用不同键名，入库时补齐别名，
      // 这样后台「用车询盘」列表与通知在两种来源下都不会出现空列。
      if (lead.leadType === 'vehicle-consultation') {
        lead.vehicleDate = lead.vehicleDate || lead.bookingDate || lead.travelDate || ''
        lead.vehicleNeed = lead.vehicleNeed || [lead.vehicleType, lead.duration, lead.route].filter(Boolean).join(' · ')
        lead.travelers = lead.travelers || lead.people || ''
      }
      if (miniProgramUser) {
        lead.userId = miniProgramUser.id
        const submittedContact = String(input.contact || '').trim()
        const appointmentLeadTypes = new Set(['guide-booking', 'business-travel', 'vehicle-consultation', 'customization', 'live-booking', 'mini-program-booking'])
        if (appointmentLeadTypes.has(lead.leadType) && submittedContact) {
          lead.contact = submittedContact
          lead.contactType = input.contactType === 'wechat' ? 'wechat' : 'phone'
        } else {
          lead.contact = miniProgramUser.phone
          lead.contactType = 'phone'
        }
      }
      data.leads.unshift(lead); await saveData(data); void sendLeadNotification(lead)
      return json(res, 201, lead)
    }
    if (url.pathname.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return json(res, 401, { error: '未授权，请先登录后台' })
      if (url.pathname === '/api/admin/work-ticket-files' && method === 'POST') {
        if (!ossAudioConfigured()) return json(res, 503, { code: 'OSS_NOT_CONFIGURED', error: 'OSS 未配置，工单附件不能上传' })
        const input = await body(req, 28 * 1024 * 1024)
        const match = String(input.data || '').match(/^data:([\w.+-]+\/[\w.+-]+);base64,(.+)$/)
        if (!match) return json(res, 422, { error: '文件内容无效' })
        const [, mimeType, base64Data] = match
        const rawBuffer = Buffer.from(base64Data, 'base64')
        const originalName = String(input.name || '')
        const extension = extname(originalName).toLowerCase()
        const prefix = `ticket-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`
        if (/^image\//i.test(mimeType)) {
          if (!/^image\/(png|jpeg|webp)$/.test(mimeType) || !['.png', '.jpg', '.jpeg', '.webp'].includes(extension)) return json(res, 422, { error: '仅支持 PNG、JPG 或 WebP 图片' })
          if (!rawBuffer.length || rawBuffer.length > 6 * 1024 * 1024) return json(res, 413, { error: '图片大小需在 6MB 以内' })
          const converted = await toWebpOrOriginal(rawBuffer, mimeType)
          const filename = `${prefix}.${converted.extension}`
          writeRuntimeImage(filename, converted.buffer)
          const remoteUrl = await uploadPublicImageToOss(filename, converted.buffer)
          if (!remoteUrl) {
            rmSync(join(runtimeImageDir, filename), { force: true })
            return json(res, 502, { code: 'OSS_PUBLIC_IMAGE_SYNC_FAILED', error: '图片上传 OSS 失败，请稍后重试' })
          }
          return json(res, 201, { name: filename, originalName, url: remoteUrl, kind: 'image', size: converted.buffer.length })
        }
        if (!ALLOWED_DOC_EXTENSIONS.has(extension)) return json(res, 422, { error: '仅支持 PDF、Word、Excel、PPT 文档' })
        const expectedMime = DOC_MIME_BY_EXTENSION[extension]
        if (mimeType !== 'application/octet-stream' && mimeType !== expectedMime && !expectedMime.includes(mimeType)) return json(res, 422, { error: `文件类型与扩展名不一致（${mimeType} ≠ ${extension}）` })
        if (!rawBuffer.length || rawBuffer.length > DOC_MAX_BYTES) return json(res, 413, { error: '文档大小需在 20MB 以内' })
        const filename = `${prefix}${extension}`
        const url = await uploadPublicDocumentToOss(filename, rawBuffer)
        if (!url) return json(res, 502, { code: 'OSS_PUBLIC_DOCUMENT_SYNC_FAILED', error: '文档上传 OSS 失败，请稍后重试' })
        // 本地副本只作回滚兜底；public/docs 断链时写入失败不影响上传结果。
        try { mkdirSync(runtimeDocDir, { recursive: true }); writeFileSync(join(runtimeDocDir, filename), rawBuffer) } catch (error) { console.error('work ticket doc local copy skipped:', error.message) }
        return json(res, 201, { name: filename, originalName, url, kind: 'doc', size: rawBuffer.length })
      }
      if (url.pathname === '/api/admin/work-tickets' || /^\/api\/admin\/work-tickets\/[^/]+$/.test(url.pathname)) {
        const data = readData()
        if (!Array.isArray(data.workTickets)) data.workTickets = []
        const itemId = url.pathname === '/api/admin/work-tickets' ? '' : decodeURIComponent(url.pathname.split('/').pop())
        if (method === 'GET') {
          if (!itemId) return json(res, 200, { items: workTicketsSorted(data.workTickets).map((ticket) => migrateWorkTicketNoteToThread(ticket)) })
          const item = data.workTickets.find((ticket) => ticket.id === itemId)
          return item ? json(res, 200, migrateWorkTicketNoteToThread(item)) : json(res, 404, { error: 'not found' })
        }
        try {
          if (method === 'POST') {
            if (itemId) return json(res, 405, { error: 'method not allowed' })
            const ticket = normalizeWorkTicket(await body(req), null, 'SY Admin')
            data.workTickets.push(ticket)
            await saveData(data)
            notifyTicketCreatedWebhook(ticket)
            return json(res, 201, ticket)
          }
          const index = data.workTickets.findIndex((ticket) => ticket.id === itemId)
          if (index < 0) return json(res, 404, { error: 'not found' })
          if (method === 'PATCH') {
            const next = normalizeWorkTicket(await body(req), data.workTickets[index], 'SY Admin')
            next.id = data.workTickets[index].id
            data.workTickets[index] = next
            await saveData(data)
            return json(res, 200, next)
          }
          if (method === 'DELETE') {
            if (data.workTickets[index].status !== 'cancelled') return json(res, 409, { code: 'TICKET_NOT_CANCELLED', error: '只能删除已取消的工单，请先把状态改为已取消' })
            data.workTickets.splice(index, 1)
            await saveData(data)
            return json(res, 204, null)
          }
          return json(res, 405, { error: 'method not allowed' })
        } catch (error) {
          return json(res, error.status || 422, { error: error.message || '工单保存失败' })
        }
      }
      if (url.pathname === '/api/admin/media-uploads' && method === 'POST') {
        if (!ossAudioConfigured()) return json(res, 503, { code: 'OSS_NOT_CONFIGURED', error: 'OSS 未配置，媒体不能上传到本机，请联系管理员配置 OSS' })
        try { return json(res, 201, await startMediaUpload(await body(req))) }
        catch (error) { return json(res, error.status || 422, { code: error.code || 'INVALID_MEDIA_UPLOAD', error: error.message }) }
      }
      const mediaUploadMatch = url.pathname.match(/^\/api\/admin\/media-uploads\/([a-f0-9]{32})(?:\/parts\/(\d+)|\/(complete))?$/)
      if (mediaUploadMatch && ['POST', 'PUT', 'DELETE'].includes(method)) {
        const session = mediaUploadSessions.get(mediaUploadMatch[1])
        if (!session || Date.now() - session.updatedAt > 60 * 60 * 1000) return json(res, 404, { code: 'UPLOAD_SESSION_EXPIRED', error: '媒体上传任务已过期，请重新选择文件' })
        if (session.busy) return json(res, 409, { error: '媒体分片正在处理，请稍后重试' })
        session.busy = true
        session.updatedAt = Date.now()
        try {
          if (method === 'PUT' && mediaUploadMatch[2]) return json(res, 200, await uploadMediaPart(req, session, Number(mediaUploadMatch[2])))
          if (method === 'POST' && mediaUploadMatch[3]) return json(res, 201, await completeMediaUpload(session))
          if (method === 'DELETE' && !mediaUploadMatch[2] && !mediaUploadMatch[3]) {
            if (!session.result) await discardMediaUpload(session)
            mediaUploadSessions.delete(mediaUploadMatch[1])
            return res.writeHead(204).end()
          }
          return json(res, 405, { error: 'method not allowed' })
        } catch (error) { return json(res, error.status || (error.message === 'payload too large' ? 413 : 422), { code: error.code || 'INVALID_MEDIA_UPLOAD', error: error.message }) }
        finally { session.busy = false; session.updatedAt = Date.now() }
      }
      if (url.pathname === '/api/admin/audio-track-translation' && method === 'POST') {
        if (!attractionAiEnabled()) return json(res, 404, { error: 'AI 翻译未启用：服务端未配置 SY_LOCAL_ASSISTANT_ENABLED 或 SY_SENSENOVA_API_KEY' })
        let input
        try { input = await body(req) } catch { return json(res, 400, { error: '请求内容无效' }) }
        try {
          const translated = await requestAudioTrackTranslation({ title: input?.title, description: input?.description, apiKey: process.env.SY_SENSENOVA_API_KEY })
          return json(res, 200, translated)
        } catch (error) {
          const status = /请先填写|请将简体/.test(error.message) ? 422 : 502
          if (error.providerDetails) console.error('[admin-audio-translation] provider request failed', JSON.stringify({ time: new Date().toISOString(), ...error.providerDetails }))
          else if (status !== 422) console.error('[admin-audio-translation] request failed', JSON.stringify({ time: new Date().toISOString(), provider: 'sensenova', model: process.env.SY_SENSENOVA_MODEL || 'sensenova-6.8-flash-lite', category: 'connection_or_response_error' }))
          return json(res, status, { error: error.message })
        }
      }
      if (url.pathname === '/api/admin/destination-translation' && method === 'POST') {
        if (!attractionAiEnabled()) return json(res, 404, { error: 'AI 翻译未启用：服务端未配置 SY_LOCAL_ASSISTANT_ENABLED 或 SY_SENSENOVA_API_KEY' })
        let input
        try { input = await body(req) } catch { return json(res, 400, { error: '请求内容无效' }) }
        try {
          const translated = await requestDestinationTranslation({ name: input?.name, apiKey: process.env.SY_SENSENOVA_API_KEY })
          return json(res, 200, translated)
        } catch (error) {
          const status = /请先填写|请将简体/.test(error.message) ? 422 : 502
          if (error.providerDetails) console.error('[admin-audio-translation] provider request failed', JSON.stringify({ time: new Date().toISOString(), ...error.providerDetails }))
          else if (status !== 422) console.error('[admin-audio-translation] request failed', JSON.stringify({ time: new Date().toISOString(), provider: 'sensenova', model: process.env.SY_SENSENOVA_MODEL || 'sensenova-6.8-flash-lite', category: 'connection_or_response_error' }))
          return json(res, status, { error: error.message })
        }
      }
      if (url.pathname === '/api/admin/text-translation' && method === 'POST') {
        if (!attractionAiEnabled()) return json(res, 404, { error: 'AI 翻译未启用：服务端未配置 SY_LOCAL_ASSISTANT_ENABLED 或 SY_SENSENOVA_API_KEY' })
        let input
        try { input = await body(req) } catch { return json(res, 400, { error: '请求内容无效' }) }
        try {
          const translated = await requestTextTranslation({ text: input?.text, apiKey: process.env.SY_SENSENOVA_API_KEY })
          return json(res, 200, translated)
        } catch (error) {
          const status = /请先填写|请将简体/.test(error.message) ? 422 : 502
          if (error.providerDetails) console.error('[admin-text-translation] provider request failed', JSON.stringify({ time: new Date().toISOString(), ...error.providerDetails }))
          else if (status !== 422) console.error('[admin-text-translation] request failed', JSON.stringify({ time: new Date().toISOString(), provider: 'sensenova', model: process.env.SY_SENSENOVA_MODEL || 'sensenova-6.8-flash-lite', category: 'connection_or_response_error' }))
          return json(res, status, { error: error.message })
        }
      }
      if (['/api/admin/ai-fill/status', '/api/admin/attractions/ai-fill/status'].includes(url.pathname) && method === 'GET') {
        return attractionAiEnabled() ? json(res, 200, { enabled: true }) : json(res, 404, { enabled: false })
      }
      if (['/api/admin/ai-fill', '/api/admin/attractions/ai-fill'].includes(url.pathname) && method === 'POST') {
        if (!attractionAiEnabled()) return json(res, 404, { error: '智能填写未启用：服务端未配置 SY_LOCAL_ASSISTANT_ENABLED 或 SY_SENSENOVA_API_KEY' })
        let input
        try { input = await body(req) } catch { return json(res, 400, { error: '请求内容无效' }) }
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        })
        const sendAiEvent = (event, value) => res.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`)
        try {
          const result = await requestAdminDraft({
            type: input?.type || 'attraction',
            name: input?.name,
            apiKey: process.env.SY_SENSENOVA_API_KEY,
            onProgress: (message) => sendAiEvent('progress', { message }),
          })
          sendAiEvent('result', { data: result })
          return res.end()
        } catch (error) {
          const status = /请先填写.*名称|不支持的智能填写类型/.test(error.message) ? 422 : 502
          if (error.providerDetails) {
            console.error('[admin-ai-fill] provider request failed', JSON.stringify({
              time: new Date().toISOString(), ...error.providerDetails,
            }))
          } else if (status !== 422) {
            console.error('[admin-ai-fill] request failed', JSON.stringify({
              time: new Date().toISOString(), type: ['attraction', 'route', 'destination'].includes(input?.type) ? input.type : 'attraction', provider: 'sensenova', model: process.env.SY_SENSENOVA_MODEL || 'sensenova-6.8-flash-lite', category: 'connection_or_response_error',
            }))
          }
          sendAiEvent('error', { status, error: error.message })
          return res.end()
        }
      }
      const data = readData()
      const masterMatch = url.pathname.match(/^\/api\/admin\/(countries|guides)(?:\/([^/]+))?$/)
      if (masterMatch && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        const collection = masterMatch[1]; const itemId = masterMatch[2]
        if (method === 'GET') return json(res, 200, { items: data[collection] || [] })
        data[collection] = Array.isArray(data[collection]) ? data[collection] : []
        if (method === 'POST') { const input = await body(req); const item = { ...input, id: input.id || id(collection.slice(0, -1)), ...(collection === 'guides' ? { countryId: input.countryId || 'greece' } : {}) }; data[collection].push(item); await saveData(data); return json(res, 201, item) }
        const index = data[collection].findIndex((item) => item.id === itemId)
        if (index < 0) return json(res, 404, { error: 'not found' })
        if (method === 'DELETE') { data[collection].splice(index, 1); await saveData(data); return res.writeHead(204).end() }
        data[collection][index] = { ...data[collection][index], ...(await body(req)), id: itemId }; await saveData(data); return json(res, 200, data[collection][index])
      }
      if (url.pathname === '/api/admin/stats' && method === 'GET') return json(res, 200, { routes: data.routes.filter((x) => x.status === 'published').length, destinations: data.destinations.filter((x) => x.status === 'published').length, leads: data.leads.length, pendingLeads: data.leads.filter((x) => x.status === 'new').length, customizationLeads: data.leads.filter((x) => x.leadType === 'customization').length, guideBookings: data.leads.filter(isGuideBooking).length, pendingGuideBookings: data.leads.filter((x) => isGuideBooking(x) && x.status === 'new').length, miniProgramBookings: data.leads.filter(isMiniProgramBooking).length, vehicleConsultations: data.leads.filter((x) => x.leadType === 'vehicle-consultation').length, knowledgeBaseLeads: data.leads.filter((x) => x.leadType === 'knowledge-base').length, businessTravelLeads: data.leads.filter((x) => x.leadType === 'business-travel').length, attractions: (data.attractions || []).filter((x) => x.status === 'published').length, sampleItineraries: (data.sampleItineraries || []).filter((x) => x.status === 'published').length, customTrips: (data.customTrips || []).filter((x) => x.status !== 'archived').length, commerce: adminCommerceStats(data), miniUsers: adminMiniUserStats(data) })
      if (url.pathname === '/api/admin/storage-audit' && method === 'GET') {
        const since = url.searchParams.get('since') || ''
        const until = url.searchParams.get('until') || ''
        const limit = url.searchParams.get('limit') || '100'
        return json(res, 200, await queryStorageAudit({ since, until, limit }))
      }
      if (url.pathname === '/api/admin/guide-bookings' && method === 'GET') return json(res, 200, data.leads.filter(isGuideBooking))
      if (url.pathname === '/api/admin/miniprogram-bookings' && method === 'GET') return json(res, 200, data.leads.filter(isMiniProgramBooking))
      if (url.pathname === '/api/admin/miniprogram-orders' && method === 'GET') return json(res, 200, adminPaymentSummary(data))
      if (url.pathname === '/api/admin/planner-deposit-orders' && method === 'GET') {
        const items = plannerDepositOrders(data).slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).map((order) => {
          const user = (data.miniprogramUsers || []).find((item) => item.id === order.userId)
          return { ...plannerAdminOrder(order), userId: order.userId, nickname: user?.nickname || '小程序用户', phoneMasked: user?.phone ? maskPhone(user.phone) : null }
        })
        return json(res, 200, { items })
      }
      const adminPlannerDepositMatch = url.pathname.match(/^\/api\/admin\/planner-deposit-orders\/([^/]+)$/)
      if (adminPlannerDepositMatch && method === 'GET') {
        const order = plannerDepositOrders(data).find((item) => item.id === decodeURIComponent(adminPlannerDepositMatch[1]))
        if (!order) return json(res, 404, { code: 'PLANNER_ORDER_NOT_FOUND', error: '订单不存在' })
        const user = (data.miniprogramUsers || []).find((item) => item.id === order.userId)
        return json(res, 200, { order: { ...plannerAdminOrder(order), userId: order.userId, nickname: user?.nickname || '小程序用户', phoneMasked: user?.phone ? maskPhone(user.phone) : null } })
      }
      if (adminPlannerDepositMatch && method === 'PATCH') {
        const order = plannerDepositOrders(data).find((item) => item.id === decodeURIComponent(adminPlannerDepositMatch[1]))
        if (!order) return json(res, 404, { code: 'PLANNER_ORDER_NOT_FOUND', error: '订单不存在' })
        const input = await body(req)
        const now = new Date().toISOString()
        order.audit = Array.isArray(order.audit) ? order.audit : []
        if (input.action === 'mark_offset_applied') {
          const reference = String(input.reference || '').trim().slice(0, 120)
          if (order.status !== 'paid') return json(res, 409, { code: 'PLANNER_ORDER_NOT_PAID', error: '仅已支付订单可登记抵扣' })
          if (order.offsetStatus === 'applied') return json(res, 409, { code: 'PLANNER_OFFSET_ALREADY_APPLIED', error: '该订单定金已登记抵扣' })
          if (!reference) return json(res, 422, { code: 'PLANNER_OFFSET_REFERENCE_REQUIRED', error: '请填写对应的服务费记录编号' })
          if (plannerDepositOrders(data).some((item) => item.id !== order.id && item.offsetStatus === 'applied' && item.offsetReference === reference)) return json(res, 409, { code: 'PLANNER_OFFSET_REFERENCE_ALREADY_USED', error: '该服务费记录编号已用于其他定金抵扣' })
          order.offsetStatus = 'applied'
          order.offsetAppliedAt = now
          order.offsetReference = reference
          order.audit.push({ id: newPlannerOrderNumber(), action: 'offset_applied', reference, actor: 'SY Admin', createdAt: now })
        } else {
          if (order.status !== 'paid') return json(res, 409, { code: 'PLANNER_ORDER_NOT_PAID', error: '仅已支付订单可更新人工交付状态' })
          const fulfillmentStatus = input.fulfillmentStatus == null ? order.fulfillmentStatus : String(input.fulfillmentStatus)
          const serviceStatus = input.serviceStatus == null ? order.serviceStatus : String(input.serviceStatus)
          if (!['queued', 'in_progress', 'delivered', 'blocked'].includes(fulfillmentStatus) || !['ready', 'in_progress', 'delivered'].includes(serviceStatus)) return json(res, 422, { code: 'PLANNER_FULFILLMENT_STATUS_INVALID', error: '人工跟进状态无效' })
          if (order.fulfillmentStatus === 'delivered' && fulfillmentStatus !== 'delivered') return json(res, 409, { code: 'PLANNER_FULFILLMENT_FINAL', error: '已交付订单不可退回处理中' })
          const note = String(input.fulfillmentNote ?? order.fulfillmentNote ?? '').trim().slice(0, 1000)
          const changed = fulfillmentStatus !== order.fulfillmentStatus || serviceStatus !== order.serviceStatus || note !== (order.fulfillmentNote || '')
          if (changed) {
            order.fulfillmentStatus = fulfillmentStatus
            order.serviceStatus = serviceStatus
            order.fulfillmentNote = note
            order.audit.push({ id: newPlannerOrderNumber(), action: 'fulfillment_updated', fulfillmentStatus, serviceStatus, note, actor: 'SY Admin', createdAt: now })
          }
        }
        order.updatedAt = now
        await saveData(data)
        return json(res, 200, { order: plannerAdminOrder(order) })
      }
      if (url.pathname === '/api/admin/attraction-detail-page' && method === 'GET') return json(res, 200, normalizeAttractionDetailPage(data.attractionDetailPage))
      if (url.pathname === '/api/admin/attraction-detail-page' && method === 'PATCH') {
        const input = await body(req)
        if (!input || typeof input !== 'object' || Array.isArray(input)) return json(res, 422, { error: '景点详情配置格式无效' })
        data.attractionDetailPage = normalizeAttractionDetailPage(input)
        await saveData(data)
        return json(res, 200, data.attractionDetailPage)
      }
      if (url.pathname === '/api/admin/vehicle-service' && method === 'GET') return json(res, 200, normalizeVehicleService(data.vehicleService))
      if (url.pathname === '/api/admin/vehicle-service' && method === 'PATCH') {
        let input
        try { input = await body(req) } catch { return json(res, 400, { error: '请求内容无效' }) }
        if (!input || typeof input !== 'object' || Array.isArray(input)) return json(res, 422, { error: '在地用车配置格式无效' })
        try { validateVehicleService(input) } catch (error) { return json(res, 422, { error: error.message }) }
        data.vehicleService = normalizeVehicleService(input)
        await saveData(data)
        return json(res, 200, data.vehicleService)
      }
      if (url.pathname === '/api/admin/business-service' && method === 'GET') return json(res, 200, normalizeBusinessService(data.businessService))
      if (url.pathname === '/api/admin/business-service' && method === 'PATCH') {
        let input
        try { input = await body(req) } catch { return json(res, 400, { error: '请求内容无效' }) }
        if (!input || typeof input !== 'object' || Array.isArray(input)) return json(res, 422, { error: '希腊商旅配置格式无效' })
        try { validateBusinessService(input) } catch (error) { return json(res, 422, { error: error.message }) }
        data.businessService = normalizeBusinessService(input)
        await saveData(data)
        return json(res, 200, data.businessService)
      }
      if (url.pathname === '/api/admin/travel-guide' && method === 'GET') return json(res, 200, { ...normalizeTravelGuide(data.travelGuide), docs: normalizeTravelGuideDocs(data.settings?.travelGuideDocs) })
      if (url.pathname === '/api/admin/travel-guide-docs' && method === 'GET') {
        // 文档库以「配置里已引用的链接」为准，本地目录只补充未引用的历史文件；
        // 这样文档搬到 OSS 后不再依赖本地 runtimeDocDir，也避免调用 OSS ListObjects。
        const files = []
        const seen = new Set()
        const configured = { ...(data.settings?.travelGuideDocs || {}), ...(data.travelGuide?.docs || {}) }
        for (const [key, value] of Object.entries(configured)) {
          const link = String(value || '').trim()
          if (!link || seen.has(link)) continue
          seen.add(link)
          const rawName = link.split('?')[0].split('/').pop() || link
          let name = rawName
          try { name = decodeURIComponent(rawName) } catch {}
          files.push({ name, url: link, key, storage: /^https?:/i.test(link) ? 'oss' : 'local', size: 0, updatedAt: '' })
        }
        try {
          for (const entry of readdirSync(runtimeDocDir)) {
            const extension = extname(entry).toLowerCase()
            if (!ALLOWED_DOC_EXTENSIONS.has(extension)) continue
            const stat = statSync(join(runtimeDocDir, entry))
            if (!stat.isFile()) continue
            const localUrl = `/docs/${entry}`
            if (seen.has(localUrl)) continue
            seen.add(localUrl)
            files.push({ name: entry, url: localUrl, key: '', storage: 'local', size: stat.size, updatedAt: stat.mtime.toISOString() })
          }
        } catch {}
        // 同一文件既上了 OSS 又留有本地副本时，按文件名只留一条并优先 OSS，
        // 否则 Jenny 把新上传文档写进配置后，列表会同时出现 oss 与 local 两条同名项。
        const byName = new Map()
        for (const file of files) {
          const previous = byName.get(file.name)
          if (!previous || (previous.storage !== 'oss' && file.storage === 'oss')) byName.set(file.name, file)
        }
        const uniqueFiles = [...byName.values()]
        uniqueFiles.sort((a, b) => {
          if (Boolean(a.updatedAt) !== Boolean(b.updatedAt)) return a.updatedAt ? 1 : -1
          if (a.updatedAt && b.updatedAt) return b.updatedAt.localeCompare(a.updatedAt)
          return a.name.localeCompare(b.name, 'zh-CN')
        })
        return json(res, 200, { files: uniqueFiles })
      }
      if (url.pathname === '/api/admin/travel-guide' && method === 'PATCH') {
        let input
        try { input = await body(req) } catch { return json(res, 400, { error: '请求内容无效' }) }
        if (!input || typeof input !== 'object' || Array.isArray(input)) return json(res, 422, { error: '出行指南配置格式无效' })
        try { validateTravelGuide(input) } catch (error) { return json(res, 422, { error: error.message }) }
        data.travelGuide = normalizeTravelGuide(input)
        // docs 为后台逐卡文档链接的唯一编辑面：保存时同步到 settings.travelGuideDocs（公开契约仍从 settings 输出）。
        const savedDocs = normalizeTravelGuideDocs(data.travelGuide.docs)
        data.settings = { ...data.settings, travelGuideDocs: savedDocs }
        await saveData(data)
        return json(res, 200, { ...data.travelGuide, docs: savedDocs })
      }
      if (url.pathname === '/api/admin/settings' && method === 'GET') {
        const { homeBanners: _homeBanners, ...settings } = data.settings || {}
        return json(res, 200, { ...settings, serviceFlowFees: normalizeServiceFlowFees(settings.serviceFlowFees), plannerDepositContent: normalizePlannerDepositContent(settings.plannerDepositContent), miniprogramKnowledge: miniProgramKnowledgeConfig(data) })
      }
      if (url.pathname === '/api/admin/settings' && method === 'PATCH') {
        const { homeBanners: _homeBanners, ...input } = await body(req)
        if (Object.prototype.hasOwnProperty.call(input, 'travelGuideDocs')) input.travelGuideDocs = normalizeTravelGuideDocs(input.travelGuideDocs)
        if (Object.prototype.hasOwnProperty.call(input, 'serviceFlowFees')) {
          const fees = input.serviceFlowFees
          if (!Array.isArray(fees) || fees.length !== SERVICE_FLOW_FEE_DEFAULTS.length || fees.some((fee) => !Number.isSafeInteger(fee) || fee <= 0)) return json(res, 422, { error: '规划师服务费必须是四档正整数金额' })
        }
        if (Object.prototype.hasOwnProperty.call(input, 'plannerDepositContent')) input.plannerDepositContent = normalizePlannerDepositContent(input.plannerDepositContent)
        data.settings = { ...data.settings, ...input }
        if (Object.keys(input).some((key) => key !== 'serviceFlowFees') || !Object.prototype.hasOwnProperty.call(input, 'serviceFlowFees')) {
          const { products, trialSeconds } = miniProgramKnowledgeConfig(data)
          data.settings.miniprogramKnowledge = { products, trialSeconds }
        }
        await saveData(data)
        const { homeBanners: _savedHomeBanners, ...settings } = data.settings
        return json(res, 200, settings)
      }
      const homeAudioPreviewPathname = '/api/admin/home-audio-preview'
      if (url.pathname === homeAudioPreviewPathname && ['GET', 'PATCH'].includes(method)) {
        data.home = data.home && typeof data.home === 'object' ? data.home : {}
        if (method === 'GET') return json(res, 200, { audioPreview: data.home.audioPreview || null, published: publicHomeAudioPreview(data) })
        const input = await body(req)
        const next = { ...(data.home.audioPreview || {}), ...input }
        // Store the OSS public URL so clients never assemble a site-relative path.
        if (next.previewUrl) next.previewUrl = await publishHomeAudioPreview(next.previewUrl)
        const published = publicHomeAudioPreview({ ...data, home: { ...data.home, audioPreview: next } })
        if (!published) return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error: '首页试听配置无效：需要 attractionId、有效的 /audio/ 片段（m4a/mp3/aac/wav）与 1–60 秒的 previewSeconds' })
        data.home.audioPreview = next
        await saveData(data)
        return json(res, 200, { audioPreview: data.home.audioPreview, published })
      }
      const miniProgramBannerMatch = url.pathname.match(/^\/api\/admin\/miniprogram-home-banners(?:\/([^/]+))?$/)
      if (miniProgramBannerMatch && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        data.home = data.home && typeof data.home === 'object' ? data.home : {}
        const current = (Array.isArray(data.homeBanners) ? data.homeBanners : (Array.isArray(data.settings?.homeBanners) ? data.settings.homeBanners : data.home.banners || [])).map((item, index) => normalizeHomeBanner(item, index + 1))
        const itemId = miniProgramBannerMatch[1]
        if (method === 'GET') return json(res, 200, { items: current.sort((a, b) => a.sort - b.sort) })
        if (method === 'POST') {
          const input = await body(req); const payload = homeBannerPayload(input)
          if (!payload) return json(res, 422, { error: '请填写标题、描述、替代文案并上传图片' })
          const now = new Date().toISOString(); const item = { ...payload, id: input.id || id('home-banner'), createdAt: now, updatedAt: now }
          setHomeBanners(data, [...current, item]); await saveData(data); return json(res, 201, item)
        }
        const index = current.findIndex((item) => item.id === itemId)
        if (index < 0) return json(res, 404, { error: 'not found' })
        if (method === 'DELETE') { current.splice(index, 1); setHomeBanners(data, current); await saveData(data); return res.writeHead(204).end() }
        const input = await body(req); const payload = homeBannerPayload(input, current[index])
        if (!payload) return json(res, 422, { error: '请填写标题、描述、替代文案并上传图片' })
        current[index] = { ...current[index], ...payload, id: itemId, updatedAt: new Date().toISOString() }; setHomeBanners(data, current); await saveData(data); return json(res, 200, current[index])
      }
      const homeBannerMatch = url.pathname.match(/^\/api\/admin\/home-banners(?:\/([^/]+))?$/)
      if (homeBannerMatch && ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        const bannerId = homeBannerMatch[1] ? decodeURIComponent(homeBannerMatch[1]) : ''
        const current = (Array.isArray(data.homeBanners) ? data.homeBanners : (Array.isArray(data.settings?.homeBanners) ? data.settings.homeBanners : data.home?.banners || [])).map((item, index) => normalizeHomeBanner(item, index + 1))
        if (method === 'GET') {
          const sorted = current.slice().sort((a, b) => a.sort - b.sort)
          if (!bannerId) return json(res, 200, sorted)
          const banner = sorted.find((item) => item.id === bannerId)
          return banner ? json(res, 200, banner) : json(res, 404, { error: 'not found' })
        }
        if (method === 'PUT') {
          const input = await body(req)
          if (!Array.isArray(input.items)) return json(res, 422, { error: 'items 必须是数组' })
          const next = input.items.map((item, index) => normalizeHomeBanner(item, index + 1))
          if (next.some((item) => !item.image)) return json(res, 422, { error: '每个 Banner 必须有图片' })
          if (new Set(next.map((item) => item.id)).size !== next.length) return json(res, 409, { error: 'Banner ID 不能重复' })
          setHomeBanners(data, next)
          await saveData(data)
          return json(res, 200, next.slice().sort((a, b) => a.sort - b.sort))
        }
        if (method === 'POST') {
          const input = await body(req)
          if (!input.image) return json(res, 422, { error: 'Banner 必须有图片' })
          const banner = normalizeHomeBanner({ ...input, id: input.id || id('home-banner') }, current.length + 1)
          if (current.some((item) => item.id === banner.id)) return json(res, 409, { error: 'Banner ID 已存在' })
          setHomeBanners(data, [...current, banner])
          await saveData(data)
          return json(res, 201, banner)
        }
        const index = current.findIndex((item) => item.id === bannerId)
        if (index < 0) return json(res, 404, { error: 'not found' })
        if (method === 'DELETE') {
          current.splice(index, 1)
          setHomeBanners(data, current)
          await saveData(data)
          return res.writeHead(204).end()
        }
        const input = await body(req)
        const banner = normalizeHomeBanner({ ...current[index], ...input, id: bannerId }, index + 1)
        if (!banner.image) return json(res, 422, { error: 'Banner 必须有图片' })
        current[index] = banner
        setHomeBanners(data, current)
        await saveData(data)
        return json(res, 200, banner)
      }
      const heritageGuideBannerMatch = url.pathname.match(/^\/api\/admin\/heritage-guide-banners(?:\/([^/]+))?$/)
      if (heritageGuideBannerMatch && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        data.heritageGuideBanners = Array.isArray(data.heritageGuideBanners) ? data.heritageGuideBanners : []
        const items = data.heritageGuideBanners
        const bannerId = heritageGuideBannerMatch[1] ? decodeURIComponent(heritageGuideBannerMatch[1]) : ''
        const sorted = () => items.slice().sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
        if (method === 'GET') {
          if (!bannerId) return json(res, 200, { items: sorted() })
          const banner = items.find((item) => item.id === bannerId)
          return banner ? json(res, 200, banner) : json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '记录不存在' })
        }
        const index = items.findIndex((item) => item.id === bannerId)
        if (method === 'PATCH' && index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '记录不存在' })
        if (method === 'DELETE') {
          if (index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '记录不存在' })
          items.splice(index, 1)
          await saveData(data)
          return res.writeHead(204).end()
        }
        const input = await body(req)
        const previous = method === 'PATCH' ? items[index] : {}
        const payload = normalizeHeritageGuideBanner({ ...previous, ...input, id: method === 'PATCH' ? bannerId : input.id || id('heritage-guide-banner'), createdAt: previous.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() }, index + 1)
        if (!payload.title || !payload.image) return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error: '请填写标题并上传图片' })
        if (items.some((item, position) => item.id === payload.id && (method === 'POST' || position !== index))) return json(res, 409, { code: 'DUPLICATE_ID', error: 'Banner ID 已存在' })
        if (method === 'POST') items.push(payload)
        else items[index] = payload
        await saveData(data)
        return json(res, method === 'POST' ? 201 : 200, payload)
      }
      const miniprogramServiceEntryMatch = url.pathname.match(/^\/api\/admin\/miniprogram-service-entries(?:\/([^/]+))?$/)
      if (miniprogramServiceEntryMatch && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        data.miniprogramServiceEntries = Array.isArray(data.miniprogramServiceEntries) ? data.miniprogramServiceEntries : []
        const items = data.miniprogramServiceEntries
        const entryId = miniprogramServiceEntryMatch[1] ? decodeURIComponent(miniprogramServiceEntryMatch[1]) : ''
        const sorted = () => items.slice().sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
        if (method === 'GET') {
          if (!entryId) return json(res, 200, { items: sorted() })
          const entry = items.find((item) => item.id === entryId)
          return entry ? json(res, 200, entry) : json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '记录不存在' })
        }
        const index = items.findIndex((item) => item.id === entryId)
        if (method === 'PATCH' && index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '记录不存在' })
        if (method === 'DELETE') {
          if (index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '记录不存在' })
          items.splice(index, 1)
          await saveData(data)
          return res.writeHead(204).end()
        }
        const input = await body(req)
        const previous = method === 'PATCH' ? items[index] : {}
        let payload
        try {
          payload = normalizeMiniprogramServiceEntry({ ...previous, ...input, id: method === 'PATCH' ? entryId : input.id || input.key, createdAt: previous.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() }, index + 1)
        } catch (error) { return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error: error.message }) }
        if (!payload.id || !payload.iconImage || ['zh-CN', 'zh-TW', 'en'].some((locale) => !payload.title[locale] || !payload.subtitle[locale])) return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error: '请填写三种语言的标题、副标题并设置图标' })
        if (items.some((item, position) => (item.id === payload.id || item.key === payload.key) && (method === 'POST' || position !== index))) return json(res, 409, { code: 'DUPLICATE_SERVICE_ENTRY', error: '该入口已存在；每个小程序服务入口只能配置一条' })
        if (method === 'POST') items.push(payload)
        else items[index] = payload
        await saveData(data)
        return json(res, method === 'POST' ? 201 : 200, payload)
      }
      const shareCardMatch = url.pathname.match(/^\/api\/admin\/shareCards(?:\/([^/]+))?$/)
      if (shareCardMatch && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        data.shareCards = Array.isArray(data.shareCards) ? data.shareCards : []
        const items = data.shareCards
        const cardId = shareCardMatch[1] ? decodeURIComponent(shareCardMatch[1]) : ''
        const sorted = () => items.map((item, index) => normalizeShareCard(item, index + 1, index)).sort((a, b) => a.sort - b.sort)
        if (method === 'GET') {
          if (!cardId) return json(res, 200, { items: sorted() })
          const card = items.find((item) => item.id === cardId)
          return card ? json(res, 200, normalizeShareCard(card, 1, items.indexOf(card))) : json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '分享设置不存在' })
        }
        const index = items.findIndex((item) => item.id === cardId)
        if (method === 'PATCH' && index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '分享设置不存在' })
        if (method === 'DELETE') {
          if (index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '分享设置不存在' })
          items.splice(index, 1)
          await saveData(data)
          return res.writeHead(204).end()
        }
        const input = await body(req)
        const previous = method === 'PATCH' ? items[index] : {}
        const payload = normalizeShareCard({ ...previous, ...input, id: method === 'PATCH' ? cardId : input.id || `share-card-${Date.now().toString(36)}`, createdAt: previous.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() }, index + 1, method === 'PATCH' ? index : items.length)
        const validationError = shareCardValidationError(payload) || (String(input.image ?? previous.image ?? '').trim() && !payload.image ? '分享图片路径无效，请通过上传按钮重新选择图片' : '')
        if (validationError) return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error: validationError })
        if (items.some((item, position) => normalizeShareCardRoute(item.route) === payload.route && (method === 'POST' || position !== index))) return json(res, 409, { code: 'DUPLICATE_SHARE_ROUTE', error: '该小程序页面已配置分享卡片；每个页面只能有一条' })
        if (method === 'POST') items.push(payload)
        else items[index] = payload
        await saveData(data)
        return json(res, method === 'POST' ? 201 : 200, payload)
      }
      const audioUnlockBatchPath = '/api/admin/audioTracks/bulk-attraction-unlock'
      if (url.pathname === `${audioUnlockBatchPath}/audits` && method === 'GET') return json(res, 200, { items: data.audioUnlockBatchAudits || [] })
      if ([`${audioUnlockBatchPath}/preview`, `${audioUnlockBatchPath}/apply`].includes(url.pathname) && method === 'POST') return json(res, 410, { code: 'AUDIO_UNLOCK_BATCH_RETIRED', error: '单景点解锁已取消，全部音频统一由有效年会员解锁' })
      const heritageAdmin = url.pathname.match(/^\/api\/admin\/(audioAlbums|audioRoutes|audioTracks)(?:\/([^/]+))?$/)
      if (url.pathname === '/api/admin/guideVideos' && method === 'GET') return json(res, 200, (data.guideVideos || []).map(normalizeGuideVideo))
      const guideVideoMatch = url.pathname.match(/^\/api\/admin\/guideVideos\/([^/]+)$/)
      if (guideVideoMatch && ['PATCH', 'DELETE'].includes(method)) {
        const videoId = decodeURIComponent(guideVideoMatch[1])
        const index = (data.guideVideos || []).findIndex((video) => video.id === videoId)
        if (index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '攻略视频不存在' })
        if (method === 'DELETE') {
          data.guideVideos.splice(index, 1); await saveData(data)
          return res.writeHead(204).end()
        }
        const input = await body(req)
        const merged = normalizeGuideVideo({ ...data.guideVideos[index], ...input, id: videoId }, index)
        const validationError = guideVideoValidationError(merged) || (merged.albumId && !(data.guideVideoAlbums || []).some((album) => album.id === merged.albumId) ? '关联的视频专辑不存在' : '')
        if (validationError) return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error: validationError })
        data.guideVideos[index] = merged; await saveData(data)
        return json(res, 200, merged)
      }
      if (url.pathname === '/api/admin/guideVideos' && method === 'POST') {
        const input = await body(req)
        const video = normalizeGuideVideo(input, (data.guideVideos || []).length)
        const validationError = guideVideoValidationError(video) || (video.albumId && !(data.guideVideoAlbums || []).some((album) => album.id === video.albumId) ? '关联的视频专辑不存在' : '')
        if (validationError) return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error: validationError })
        if ((data.guideVideos || []).some((item) => item.id === video.id)) return json(res, 409, { code: 'DUPLICATE_ID', error: '视频 ID 已存在' })
        data.guideVideos = Array.isArray(data.guideVideos) ? data.guideVideos : []
        data.guideVideos.push(video); await saveData(data)
        return json(res, 201, video)
      }
      if (url.pathname === '/api/admin/guideVideoAlbums' && method === 'GET') return json(res, 200, (data.guideVideoAlbums || []).map(normalizeGuideVideoAlbum))
      const guideVideoAlbumMatch = url.pathname.match(/^\/api\/admin\/guideVideoAlbums\/([^/]+)$/)
      if (guideVideoAlbumMatch && ['PATCH', 'DELETE'].includes(method)) {
        const albumId = decodeURIComponent(guideVideoAlbumMatch[1])
        const index = (data.guideVideoAlbums || []).findIndex((album) => album.id === albumId)
        if (index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '专辑不存在' })
        if (method === 'DELETE') {
          data.guideVideoAlbums.splice(index, 1); await saveData(data)
          return res.writeHead(204).end()
        }
        const input = await body(req)
        const merged = normalizeGuideVideoAlbum({ ...data.guideVideoAlbums[index], ...input, id: albumId }, index)
        const validationError = guideVideoAlbumValidationError(merged)
        if (validationError) return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error: validationError })
        data.guideVideoAlbums[index] = merged; await saveData(data)
        return json(res, 200, merged)
      }
      if (url.pathname === '/api/admin/guideVideoAlbums' && method === 'POST') {
        const input = await body(req)
        const album = normalizeGuideVideoAlbum(input, (data.guideVideoAlbums || []).length)
        const validationError = guideVideoAlbumValidationError(album)
        if (validationError) return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error: validationError })
        if ((data.guideVideoAlbums || []).some((item) => item.id === album.id)) return json(res, 409, { code: 'DUPLICATE_ID', error: '专辑 ID 已存在' })
        data.guideVideoAlbums = Array.isArray(data.guideVideoAlbums) ? data.guideVideoAlbums : []
        data.guideVideoAlbums.push(album); await saveData(data)
        return json(res, 201, album)
      }
      if (heritageAdmin && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        const collection = heritageAdmin[1]; const itemId = heritageAdmin[2] || ''
        data[collection] = Array.isArray(data[collection]) ? data[collection] : []
        const items = data[collection]
        if (method === 'GET') return json(res, 200, collection === 'audioTracks' ? items.map((item) => ({ ...item, unlockMode: effectiveUnlockMode(item), isPinned: item.isPinned === true })) : items)
        const index = items.findIndex((item) => item.id === itemId)
        if (method === 'DELETE') {
          if (index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '记录不存在' })
          if (collection === 'audioAlbums' && (data.audioTracks || []).some((track) => track.albumId === itemId)) return json(res, 409, { code: 'CONTENT_IN_USE', error: '专辑仍有关联节目，请先下架或移除节目' })
          if (collection === 'audioRoutes' && (data.audioTracks || []).some((track) => track.routeId === itemId)) return json(res, 409, { code: 'CONTENT_IN_USE', error: '路线仍有关联音频，请先移除音频关联' })
          items.splice(index, 1); await saveData(data); return res.writeHead(204).end()
        }
        if (method === 'PATCH' && index < 0) return json(res, 404, { code: 'CONTENT_NOT_FOUND', error: '记录不存在' })
        const input = await body(req)
        const previous = method === 'PATCH' ? items[index] : {}
        const payload = { ...previous, ...input, id: method === 'PATCH' ? itemId : input.id || id(collection.slice(0, -1)), status: input.status || previous.status || 'unpublished' }
        if (items.some((item, position) => item.id === payload.id && (method === 'POST' || position !== index))) return json(res, 409, { code: 'DUPLICATE_ID', error: 'ID 已存在' })
        // Never accept client-selected paths. Only keys previously issued by the authenticated private upload endpoint.
        if (collection === 'audioTracks' && (payload.audioFile !== previous.audioFile || payload.previewFile !== previous.previewFile || payload.durationSeconds !== previous.durationSeconds || payload.previewSeconds !== previous.previewSeconds)) {
          const uploaded = data.audioUploads?.find((upload) => upload.audioFile === payload.audioFile && upload.previewFile === payload.previewFile && upload.durationSeconds === Number(payload.durationSeconds) && upload.previewSeconds === Number(payload.previewSeconds))
          if (!uploaded) return json(res, 422, { code: 'INVALID_AUDIO_UPLOAD', error: '请通过后台音频上传后再保存' })
        }
        const error = validateHeritageRecord(collection, payload, data, previous)
        if (error) return json(res, 422, { code: 'CONTENT_VALIDATION_FAILED', error })
        if (collection === 'audioTracks') { payload.isPinned = payload.isPinned === true; payload.unlockMode = effectiveUnlockMode(payload) }
        if (method === 'POST') items.push(payload)
        else items[index] = payload
        await saveData(data)
        return json(res, method === 'POST' ? 201 : 200, payload)
      }
      if (url.pathname === '/api/admin/upload-audio' && method === 'POST') {
        if (!ossAudioConfigured()) return json(res, 503, { code: 'OSS_NOT_CONFIGURED', error: 'OSS 未配置，音频不能上传到本机，请联系管理员配置 OSS' })
        try {
          const binary = /^audio\/(?:mpeg|mp3|mp4|x-m4a|m4a)$/i.test(String(req.headers['content-type'] || ''))
          const input = binary
            ? { name: decodeURIComponent(String(req.headers['x-file-name'] || '')), type: req.headers['content-type'], previewSeconds: req.headers['x-preview-seconds'], buffer: await audioBody(req) }
            : await body(req, 42 * 1024 * 1024)
          return json(res, 201, await storeAudioUploadInOss(input, data))
        } catch (error) { return json(res, error.status || (error.message === 'payload too large' ? 413 : 422), { code: error.code || 'INVALID_AUDIO_UPLOAD', error: error.message }) }
      }
      if (url.pathname === '/api/admin/upload-map' && method === 'POST') {
        const input = await body(req, 16 * 1024 * 1024)
        try {
          const result = uploadPrivateMap(input)
          return json(res, 201, { path: privateMapUrl(result.mapFile), mapFile: result.mapFile })
        } catch (error) { return json(res, 422, { code: 'INVALID_MAP_UPLOAD', error: error.message }) }
      }
      if (url.pathname === '/api/admin/upload-image' && method === 'POST') {
        const input = await body(req, 8 * 1024 * 1024)
        const match = String(input.data || '').match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/)
        if (!match) return json(res, 422, { error: '仅支持 PNG、JPG 或 WebP 图片' })
        const rawBuffer = Buffer.from(match[2], 'base64')
        if (!rawBuffer.length || rawBuffer.length > 6 * 1024 * 1024) return json(res, 413, { error: '图片大小需在 6MB 以内' })
        const prefix = String(input.prefix || 'og').replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'image'
        const converted = await toWebpOrOriginal(rawBuffer, match[1])
        const filename = `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}.${converted.extension}`
        writeRuntimeImage(filename, converted.buffer)
        // Public images live on OSS; the local copy is kept so a release rollback
        // still has the file and legacy local references keep resolving.
        const remoteUrl = await uploadPublicImageToOss(filename, converted.buffer)
        if (!remoteUrl && ossAudioConfigured()) {
          rmSync(join(runtimeImageDir, filename), { force: true })
          return json(res, 502, { code: 'OSS_PUBLIC_IMAGE_SYNC_FAILED', error: '图片上传 OSS 失败，请稍后重试' })
        }
        const publicPath = remoteUrl || `images/${filename}`
        if (input.updateSettings !== false) {
          data.settings = { ...data.settings, ogImage: publicPath }
          await saveData(data)
        }
        return json(res, 201, { path: publicPath, url: remoteUrl || `/images/${filename}`, storage: remoteUrl ? 'oss' : 'local' })
      }
      if (url.pathname === '/api/admin/upload-doc' && method === 'POST') {
        const input = await body(req, DOC_MAX_BYTES + 1024 * 1024)
        const match = String(input.data || '').match(/^data:([\w.+-]+\/[\w.+-]+);base64,(.+)$/)
        if (!match) return json(res, 422, { error: '文档上传格式无效' })
        const [, mimeType, base64Data] = match
        const rawBuffer = Buffer.from(base64Data, 'base64')
        if (!rawBuffer.length || rawBuffer.length > DOC_MAX_BYTES) return json(res, 413, { error: '文档大小需在 20MB 以内' })
        const originalName = String(input.name || '')
        const extension = extname(originalName).toLowerCase()
        if (!ALLOWED_DOC_EXTENSIONS.has(extension)) return json(res, 422, { error: '仅支持 PDF、Word、Excel、PPT 文档' })
        const expectedMime = DOC_MIME_BY_EXTENSION[extension]
        // MIME 校验宽松：微信/浏览器可能给 octet-stream，但声明类型与扩展名冲突时拒绝。
        if (mimeType !== 'application/octet-stream' && mimeType !== expectedMime && !expectedMime.includes(mimeType)) return json(res, 422, { error: `文件类型与扩展名不一致（${mimeType} ≠ ${extension}）` })
        const prefix = String(input.prefix || 'doc').replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'doc'
        const filename = `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}${extension}`
        // 本地副本只作回滚兜底：目录不可写时忽略，不能让上传失败。
        try {
          mkdirSync(runtimeDocDir, { recursive: true })
          writeFileSync(join(runtimeDocDir, filename), rawBuffer)
        } catch (error) {
          console.error('upload-doc local copy skipped:', error.message)
        }
        const remoteUrl = await uploadPublicDocumentToOss(filename, rawBuffer)
        if (!remoteUrl && ossAudioConfigured()) return json(res, 502, { code: 'OSS_PUBLIC_DOCUMENT_SYNC_FAILED', error: '文档上传 OSS 失败，请稍后重试' })
        return json(res, 201, { path: remoteUrl || `docs/${filename}`, url: remoteUrl || `/docs/${filename}`, storage: remoteUrl ? 'oss' : 'local' })
      }
      if (url.pathname === '/api/admin/miniprogram-users' && method === 'GET') return json(res, 200, { items: (data.miniprogramUsers || []).map((user) => adminMiniUserSummary(data, user)) })
      const miniUserMembershipMatch = url.pathname.match(/^\/api\/admin\/miniprogram-users\/([^/]+)\/membership$/)
      if (miniUserMembershipMatch && method === 'PATCH') {
        const user = (data.miniprogramUsers || []).find((item) => item.id === miniUserMembershipMatch[1])
        if (!user) return json(res, 404, { error: 'not found' })
        const input = await body(req); const type = String(input.type || '')
        if (!['auto', 'none', 'annualMembership'].includes(type)) return json(res, 422, { error: '会员等级无效' })
        if (type === 'auto') delete user.membershipOverride
        else if (type === 'annualMembership') {
          const expiryDate = String(input.expiresAt || '')
          const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(expiryDate) ? new Date(`${expiryDate}T23:59:59+08:00`) : null
          if (!expiresAt || !Number.isFinite(expiresAt.getTime()) || expiresAt.toISOString().slice(0, 10) !== expiryDate || expiresAt.getTime() <= Date.now()) return json(res, 422, { error: '请选择一个未来的年会员到期日期' })
          user.membershipOverride = { type, expiresAt: expiresAt.toISOString(), updatedAt: new Date().toISOString() }
        } else user.membershipOverride = { type, updatedAt: new Date().toISOString() }
        user.updatedAt = new Date().toISOString(); await saveData(data)
        return json(res, 200, adminMiniUserSummary(data, user))
      }
      const miniUserMatch = url.pathname.match(/^\/api\/admin\/miniprogram-users\/([^/]+)$/)
      if (miniUserMatch && method === 'GET') {
        const user = (data.miniprogramUsers || []).find((item) => item.id === miniUserMatch[1])
        if (!user) return json(res, 404, { error: 'not found' })
        ensureMiniCollections(user)
        return json(res, 200, { ...adminMiniUserSummary(data, user), travelers: user.travelers.map((item) => safeTraveler(item, true)), documents: user.documents.map((item) => safeDocument(item, true)), coupons: user.coupons.map(safeCoupon) })
      }
      if (miniUserMatch && method === 'PATCH') {
        const user = (data.miniprogramUsers || []).find((item) => item.id === miniUserMatch[1])
        if (!user) return json(res, 404, { error: 'not found' })
        const payload = adminMiniUserPayload(await body(req), user)
        if (!payload) return json(res, 422, { error: '请输入有效昵称；手机号应为 7–20 位数字' })
        Object.assign(user, payload, { updatedAt: new Date().toISOString() }); await saveData(data)
        return json(res, 200, adminMiniUserSummary(data, user))
      }
      const miniCollectionAdminMatch = url.pathname.match(/^\/api\/admin\/miniprogram-(travelers|documents|coupons)(?:\/([^/]+))?$/)
      if (miniCollectionAdminMatch && ['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        const collection = miniCollectionAdminMatch[1]; const itemId = miniCollectionAdminMatch[2]; const serializer = collection === 'travelers' ? safeTraveler : collection === 'documents' ? safeDocument : safeCoupon
        if (method === 'GET') return json(res, 200, { items: adminMiniRecords(data, collection) })
        if (method === 'POST') {
          const input = await body(req); const user = (data.miniprogramUsers || []).find((item) => item.id === input.userId)
          if (!user) return json(res, 404, { error: 'user not found' })
          ensureMiniCollections(user); const payload = collection === 'travelers' ? travelerPayload(input) : collection === 'documents' ? documentPayload(input) : couponPayload(input)
          if (!payload) return json(res, 422, { error: '缺少必填字段' })
          const now = new Date().toISOString(); const item = { ...payload, id: id(collection === 'travelers' ? 'traveler' : collection === 'documents' ? 'document' : 'coupon'), createdAt: now, updatedAt: now }; user[collection].push(item); await saveData(data); return json(res, 201, { ...(collection === 'travelers' ? safeTraveler(item, true) : collection === 'documents' ? safeDocument(item, true) : serializer(item)), userId: user.id, userNickname: user.nickname || user.id })
        }
        const found = findMiniRecord(data, collection, itemId)
        if (!found) return json(res, 404, { error: 'not found' })
        if (method === 'DELETE') { found.items.splice(found.items.indexOf(found.item), 1); await saveData(data); return res.writeHead(204).end() }
        const input = await body(req); const payload = collection === 'travelers' ? travelerPayload(input, found.item) : collection === 'documents' ? documentPayload(input, found.item) : couponPayload(input, found.item)
        if (!payload) return json(res, 422, { error: '缺少必填字段' })
        Object.assign(found.item, payload, { updatedAt: new Date().toISOString() }); await saveData(data); return json(res, 200, { ...(collection === 'travelers' ? safeTraveler(found.item, true) : collection === 'documents' ? safeDocument(found.item, true) : serializer(found.item)), userId: found.user.id, userNickname: found.user.nickname || found.user.id })
      }
      if (url.pathname === '/api/admin/attractions/scan-section-overrides' && method === 'POST') {
        // Explicit admin action normalizes saved visibility without changing content.
        data.attractionDetailPage = normalizeAttractionDetailPage(data.attractionDetailPage)
        const applied = []
        for (const attraction of data.attractions || []) {
          const id = String(attraction.id || '')
          if (!id) continue
          const overrides = { route: true, expert: true }
          const before = attraction.sectionOverrides && typeof attraction.sectionOverrides === 'object' ? attraction.sectionOverrides : {}
          const changed = ['route', 'online', 'expert'].some((key) => Boolean(before[key]) !== Boolean(overrides[key]))
          if (!changed) continue
          attraction.sectionOverrides = Object.keys(overrides).length ? overrides : null
          applied.push({ id, name: attraction.name || id, hiddenSections: Object.keys(overrides), previous: ['route', 'online', 'expert'].filter((key) => before[key] === true) })
        }
        await saveData(data)
        return json(res, 200, { scanned: (data.attractions || []).length, applied })
      }
      const match = url.pathname.match(/^\/api\/admin\/(cities|routes|destinations|attractions|sampleItineraries|customTrips|leads|destinationTypes|destinationCategories)(?:\/([^/]+))?$/)
      if (match) {
        const collection = match[1] === 'destinationTypes' ? 'destinationCategories' : match[1]
        if (!data[collection]) data[collection] = []
        if (collection === 'customTrips' && method === 'POST') {
          const input = await body(req)
          if (!input.client || !input.period) return json(res, 422, { error: '请填写客户称呼与行程日期' })
          const now = new Date().toISOString()
          const trip = { ...input, id: input.id || id('customTrip'), token: input.token || `${(input.orderNo || 'trip').toLowerCase().replace(/[^a-z0-9]/g, '')}${crypto.randomBytes(4).toString('hex')}`, status: input.status || 'active', createdAt: input.createdAt || now, updatedAt: now }
          data.customTrips.unshift(trip); await saveData(data)
          return json(res, 201, trip)
        }
        if (collection === 'leads' && method === 'GET' && url.searchParams.has('leadType')) return json(res, 200, leadsOfType(data.leads, url.searchParams.get('leadType')))
        if (collection === 'destinationCategories') {
          if (method === 'GET') return json(res, 200, data.destinationCategories.map((item) => ({ ...item, id: item.key })))
          const input = method === 'DELETE' ? {} : await body(req)
          const payload = { ...input, key: input.key || input.id, enabled: input.enabled !== false }
          const itemId = match[2]
          if (method === 'POST') {
            if (!payload.key || !payload.name) return json(res, 422, { error: '请填写分类 ID 与名称' })
            if (data.destinationCategories.some((item) => item.key === payload.key)) return json(res, 409, { error: '分类 ID 已存在' })
            data.destinationCategories.push(payload); await saveData(data)
            return json(res, 201, { ...payload, id: payload.key })
          }
          const index = data.destinationCategories.findIndex((item) => item.key === itemId)
          if (index < 0) return json(res, 404, { error: 'not found' })
          if (method === 'DELETE') {
            if ((data.destinations || []).some((item) => item.type === itemId)) return json(res, 409, { error: '仍有目的地使用此分类，请先重新分配' })
            data.destinationCategories.splice(index, 1); await saveData(data)
            return res.writeHead(204).end()
          }
          if (method === 'PATCH') {
            data.destinationCategories[index] = { ...data.destinationCategories[index], ...payload, key: itemId }
            await saveData(data); return json(res, 200, { ...data.destinationCategories[index], id: itemId })
          }
          return json(res, 405, { error: 'method not allowed' })
        }
        const payload = method === 'GET' || method === 'DELETE' ? {} : await body(req)
        const result = await collectionHandler(data, collection, method, match[2] ? `/api/admin/${collection}/${match[2]}` : url.pathname, payload)
        if (result.status === 204) return res.writeHead(204).end()
        return json(res, result.status, result.body)
      }
      // ---- 商品订单后台接口（列表 / 详情 / 状态流转 + 后台备注）----
      const shopOrderAdminMatch = url.pathname.match(/^\/api\/admin\/shop-orders(?:\/([^/]+))?$/)
      if (shopOrderAdminMatch) {
        const data = readData()
        if (!Array.isArray(data.shopOrders)) data.shopOrders = []
        const orders = data.shopOrders
        const orderId = shopOrderAdminMatch[1] ? decodeURIComponent(shopOrderAdminMatch[1]) : ''
        const newestFirst = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
        if (method === 'GET' && !orderId) {
          const { page, pageSize } = shopPagination(url.searchParams, { defaultSize: 20, maxSize: 100 })
          const requestedStatus = String(url.searchParams.get('status') || '').trim()
          const status = SHOP_ORDER_STATUSES.includes(requestedStatus) ? requestedStatus : ''
          const from = Date.parse(String(url.searchParams.get('from') || ''))
          const to = Date.parse(String(url.searchParams.get('to') || ''))
          const keyword = String(url.searchParams.get('q') || '').trim().toLowerCase()
          const fromTime = Number.isFinite(from) ? from : null
          // 「到」日期按天计：给只填日期的 to 补到当天 23:59:59.999，避免漏掉当天下午的订单。
          const toTime = Number.isFinite(to) ? (/^\d{4}-\d{2}-\d{2}$/.test(String(url.searchParams.get('to') || '').trim()) ? to + 86399999 : to) : null
          const scoped = orders
            .filter((order) => !status || order.status === status)
            .filter((order) => {
              const created = Date.parse(order.createdAt || '')
              if (!Number.isFinite(created)) return fromTime == null && toTime == null
              if (fromTime != null && created < fromTime) return false
              if (toTime != null && created > toTime) return false
              return true
            })
            .filter((order) => {
              if (!keyword) return true
              const buyer = (data.miniprogramUsers || []).find((user) => user.id === order.userId)
              const haystack = [order.orderNo, order.address?.phone, order.address?.name, buyer?.phone, buyer?.nickname].map((value) => String(value || '')).join(' ').toLowerCase()
              return haystack.includes(keyword)
            })
            .sort(newestFirst)
          const counts = { all: 0 }
          for (const key of SHOP_ORDER_STATUSES) counts[key] = 0
          for (const order of orders) { counts.all += 1; if (counts[order.status] != null) counts[order.status] += 1 }
          const start = (page - 1) * pageSize
          const items = scoped.slice(start, start + pageSize).map((order) => adminShopOrder(data, order))
          return json(res, 200, { items, total: scoped.length, page, pageSize, status, q: keyword, counts, hasMore: start + items.length < scoped.length })
        }
        if (orderId) {
          const index = orders.findIndex((order) => order.id === orderId)
          if (index < 0) return json(res, 404, { code: 'SHOP_ORDER_NOT_FOUND', error: '订单不存在' })
          if (method === 'GET') return json(res, 200, adminShopOrder(data, orders[index]))
          if (method !== 'PATCH') return json(res, 405, { error: 'method not allowed' })
          const input = await body(req)
          const order = orders[index]
          const remarkText = String(input.adminNote ?? '').trim().slice(0, 500)
          const nextStatus = input.status == null ? '' : String(input.status).trim()
          const statusError = nextStatus ? shopOrderStatusError(order, nextStatus) : ''
          if (statusError) return json(res, 422, { code: 'SHOP_ORDER_STATUS_INVALID', error: statusError, allowedNextStatuses: SHOP_ORDER_TRANSITIONS[order.status] || [] })
          if (!nextStatus && !remarkText) return json(res, 422, { code: 'SHOP_ORDER_NOTHING_TO_UPDATE', error: '请提供要变更的状态或后台备注' })
          const actor = { type: 'admin', id: 'admin', name: '后台管理员' }
          const outcome = await withShopOrderLock(async () => {
            // 锁内重新定位，避免在等锁期间订单已被另一请求改变状态；状态校验也重做一次。
            const data2 = readData()
            const fresh = (data2.shopOrders || []).find((row) => row.id === orderId)
            if (!fresh) return { status: 404, body: { code: 'SHOP_ORDER_NOT_FOUND', error: '订单不存在' } }
            const freshError = nextStatus ? shopOrderStatusError(fresh, nextStatus) : ''
            if (freshError) return { status: 422, body: { code: 'SHOP_ORDER_STATUS_INVALID', error: freshError, allowedNextStatuses: SHOP_ORDER_TRANSITIONS[fresh.status] || [] } }
            const now = new Date().toISOString()
            if (remarkText) {
              if (!Array.isArray(fresh.adminRemarks)) fresh.adminRemarks = []
              fresh.adminRemarks.push({ at: now, by: actor.name, text: remarkText })
              // 备注也要进流转记录，否则后台「谁在什么时候改了什么」会漏掉备注。
              if (!nextStatus) {
                if (!Array.isArray(fresh.statusHistory)) fresh.statusHistory = []
                fresh.statusHistory.push({ status: fresh.status, at: now, actorType: actor.type, actorId: actor.id, actorName: actor.name, note: `后台备注：${remarkText}` })
              }
            }
            if (nextStatus) applyShopOrderStatus(data2, fresh, nextStatus, actor, remarkText)
            fresh.updatedAt = now
            await saveData(data2)
            return { status: 200, body: adminShopOrder(data2, fresh) }
          })
          return json(res, outcome.status, outcome.body)
        }
        return json(res, 405, { error: 'method not allowed' })
      }
      if (url.pathname === '/api/admin/shop-profile') {
        if (method === 'GET') return json(res, 200, normalizeShopProfile(readData().shopProfile))
        if (method !== 'PATCH') return json(res, 405, { error: 'method not allowed' })
        const input = await body(req)
        return await withShopOrderLock(async () => {
          const data = readData()
          const payload = { ...normalizeShopProfile(data.shopProfile), ...input }
          const error = shopProfileError(payload)
          if (error) return json(res, 422, { code: 'SHOP_PROFILE_INVALID', error })
          data.shopProfile = normalizeShopProfile(payload)
          await saveData(data)
          return json(res, 200, data.shopProfile)
        })
      }
      // ---- 商品售卖后台接口（商品 / 分类）----
      const shopAdminMatch = url.pathname.match(/^\/api\/admin\/(shop-products|shop-categories)(?:\/([^/]+))?$/)
      if (shopAdminMatch) {
        return await withShopOrderLock(async () => {
        const data = readData()
        const isProduct = shopAdminMatch[1] === 'shop-products'
        const collection = isProduct ? 'shopProducts' : 'shopCategories'
        if (!Array.isArray(data[collection])) data[collection] = []
        const rows = data[collection]
        const itemId = shopAdminMatch[2] ? decodeURIComponent(shopAdminMatch[2]) : ''
        const bySort = (a, b) => Number(a.sort || 0) - Number(b.sort || 0) || String(a.name || a.title || '').localeCompare(String(b.name || b.title || ''), 'zh-CN')
        if (method === 'GET') return json(res, 200, [...rows].sort(bySort))
        const normalize = isProduct ? normalizeShopProduct : normalizeShopCategory
        const validate = (payload, existingId) => (isProduct ? shopProductValidationError(payload) : shopCategoryValidationError(payload, rows, existingId))
        if (method === 'POST') {
          const input = await body(req)
          const variantError = isProduct ? shopVariantError(input) : null
          if (variantError) return json(res, 422, variantError)
          const validationError = validate(input, '')
          if (validationError) return json(res, 422, { code: isProduct ? 'INVALID_SHOP_PRODUCT' : 'INVALID_SHOP_CATEGORY', error: validationError })
          const item = normalize(input, null)
          if (rows.some((row) => row.id === item.id)) return json(res, 409, { code: 'DUPLICATE_ID', error: 'ID 已存在' })
          rows.push(item)
          await saveData(data)
          return json(res, 201, item)
        }
        if (!itemId) return json(res, 405, { error: 'method not allowed' })
        const index = rows.findIndex((row) => row.id === itemId)
        if (index < 0) return json(res, 404, { error: 'not found' })
        if (method === 'DELETE') {
          const referenceError = isProduct ? shopInventoryReferenceError(data, rows[index], null) : null
          if (referenceError) return json(res, 422, referenceError)
          if (!isProduct) {
            const used = (data.shopProducts || []).filter((product) => product.categoryId === itemId)
            if (used.length) return json(res, 409, { code: 'SHOP_CATEGORY_IN_USE', error: `仍有 ${used.length} 个商品使用此分类，请先重新分配` })
          }
          rows.splice(index, 1)
          await saveData(data)
          return res.writeHead(204).end()
        }
        if (method === 'PATCH') {
          const input = await body(req)
          const payload = { ...rows[index], ...input, id: rows[index].id }
          const variantError = isProduct ? shopVariantError(payload) || shopInventoryReferenceError(data, rows[index], payload) : null
          if (variantError) return json(res, 422, variantError)
          const validationError = validate(payload, itemId)
          if (validationError) return json(res, 422, { code: isProduct ? 'INVALID_SHOP_PRODUCT' : 'INVALID_SHOP_CATEGORY', error: validationError })
          rows[index] = normalize(payload, rows[index])
          await saveData(data)
          return json(res, 200, rows[index])
        }
        return json(res, 405, { error: 'method not allowed' })
        })
      }
      return json(res, 404, { error: 'api route not found' })
    }

    const requested = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)
    const safePath = normalize(requested).replace(/^\.\.(\/|\\)/, '').replace(/^\/images\/(?:images\/)+/i, '/images/')
    const filePath = join(distDir, safePath)
    const publicImagePath = safePath.startsWith('/images/') ? join(root, 'public', safePath.slice(1)) : ''
    const publicDocPath = safePath.startsWith('/docs/') && ALLOWED_DOC_EXTENSIONS.has(extname(safePath).toLowerCase()) ? join(root, 'public', safePath.slice(1)) : ''
    const publicAudioPath = safePath.startsWith('/audio/') && ['.m4a', '.mp3'].includes(extname(safePath).toLowerCase()) ? join(root, 'public', safePath.slice(1)) : ''
    const fallback = join(distDir, 'index.html')
    let target = existsSync(filePath) ? filePath : publicImagePath && existsSync(publicImagePath) ? publicImagePath : publicDocPath && existsSync(publicDocPath) ? publicDocPath : publicAudioPath && existsSync(publicAudioPath) ? publicAudioPath : ''
    if (!target) {
      // /docs/ 下缺失的合法文档类型返回真 404，避免 SPA fallback 让客户端下载 HTML。
      if (publicDocPath) return text(res, 404, 'document not found', 'text/plain; charset=utf-8')
      if (publicAudioPath) return text(res, 404, 'audio not found', 'text/plain; charset=utf-8')
      target = fallback
    }
    if (safePath.startsWith('/images/') && /\.(?:png|jpe?g|webp|svg)$/i.test(target) && !/\.opt\.webp$/i.test(target)) {
      const optimizedTargets = [target.replace(/\.[^.\\/]+$/, '.opt.webp')]
      if (publicImagePath) optimizedTargets.push(publicImagePath.replace(/\.[^.\\/]+$/, '.opt.webp'))
      const optimizedTarget = optimizedTargets.find((candidate) => existsSync(candidate))
      if (optimizedTarget) target = optimizedTarget
    }
    const extension = extname(target)
    const cacheControl = immutableExtensions.has(extension) ? 'public, max-age=31536000, immutable' : extension === '.html' ? 'no-cache' : 'public, max-age=300'
    if (['.m4a', '.mp3'].includes(extension.toLowerCase()) && ['GET', 'HEAD'].includes(method)) {
      const size = statSync(target).size
      const rangeHeader = method === 'GET' ? req.headers.range : ''
      let start = 0
      let end = size - 1
      let status = 200
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader).trim())
        if (!match || (!match[1] && !match[2]) || size === 0) {
          res.writeHead(416, { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${size}`, 'Content-Length': '0' })
          return res.end()
        }
        if (!match[1]) {
          const suffixLength = Number(match[2])
          if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
            res.writeHead(416, { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${size}`, 'Content-Length': '0' })
            return res.end()
          }
          start = Math.max(0, size - suffixLength)
        } else {
          start = Number(match[1])
          end = match[2] ? Number(match[2]) : size - 1
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) {
            res.writeHead(416, { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${size}`, 'Content-Length': '0' })
            return res.end()
          }
          end = Math.min(end, size - 1)
        }
        status = 206
      }
      const headers = {
        'Content-Type': mime[extension] || 'application/octet-stream',
        'Cache-Control': cacheControl,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(size === 0 ? 0 : end - start + 1),
      }
      if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
      res.writeHead(status, headers)
      if (method === 'HEAD' || size === 0) return res.end()
      const stream = createReadStream(target, { start, end })
      stream.on('error', (error) => { console.error('Static audio stream failed:', error); if (!res.destroyed) res.destroy() })
      return stream.pipe(res)
    }
    res.writeHead(200, { 'Content-Type': mime[extension] || 'application/octet-stream', 'Cache-Control': cacheControl })
    const page = extension === '.html' && method === 'GET' ? injectSeoHtml(readFileSync(target), pageSeo(readData(), url.pathname, url.search, req)) : readFileSync(target)
    res.end(page)
  } catch (error) {
    console.error('Request handler failed:', error)
    if (res.headersSent) {
      if (!res.writableEnded) res.end()
      return
    }
    json(res, error.status || (error.message === 'payload too large' ? 413 : 400), { ...(error.code ? { code: error.code } : {}), error: error.message })
  }
})

async function start() {
  try {
    await initStorage()
    const data = readData()
    const defaultCountry = { id: 'greece', name: '希腊', nameTw: '希臘', nameEn: 'Greece', enabled: true, sort: 1, heroImage: 'santorini.webp' }
    const defaultGuide = { id: 'richard-li', countryId: 'greece', name: 'Richard 李', nameTw: 'Richard 李', nameEn: 'Richard Li', role: '名人导游', roleTw: '名人導遊', roleEn: 'Signature guide', intro: '希腊历史人文与私人路线顾问', introTw: '希臘歷史人文與私人路線顧問', introEn: 'Greek history, culture and private route specialist', avatar: 'richard-avatar.webp', fullImage: 'richard-profile.webp', location: '雅典 / 圣托里尼', wechat: 'SY-GREECE-01', eyebrow: 'EUROPEAN SIGNATURE GUIDE', proof: '武汉大学双学士 · 英国澳洲双硕士', credentials: [], directions: [], reviews: [], featured: true, enabled: true, sort: 1 }
    data.countries = Array.isArray(data.countries) && data.countries.length ? data.countries.map((item) => ({ ...defaultCountry, ...item })) : [defaultCountry]
    data.guides = Array.isArray(data.guides) && data.guides.length ? data.guides.map((item) => ({ ...defaultGuide, ...item })) : [defaultGuide]
    const richardDetails = { storyTitle: '先认识本人，再决定这次如何徐徐深入', story1: '旅居欧美多年，我一直把希腊当成一座可以慢慢读的博物馆。历史、人文、秘境与镜头感，交给真正生活在这里的人。', story2: '我不负责把行程塞满，而是希望你离开时，仍记得某一束光、某一段海岸，以及途中那些没有被攻略写下的细节。', storyNote: '旅行最珍贵的，不是走过多少地方，而是终于有人替你读懂沿途的故事。', quoteKicker: 'Richard 李 · 在地深度陪同', quote: '把一簇辉映，变成一段真正有温度的希腊经验', quoteFoot: '武汉大学双学士 · 英国澳洲双硕士 · 欧盟 / 美国 / 中国驾照', credentialsTitle: '三项背书，足够放心与他一起探索希腊', credentials: [{ index: '01', title: '名校教育', desc: '武汉大学双学士\n英国澳洲双硕士' }, { index: '02', title: '资深履历', desc: '资深定制旅行规划师\n欧洲精品文旅金牌从业者' }, { index: '03', title: '在地资质', desc: '欧盟 · 美国 · 中国\n驾照兼备' }], signatureTitle: '他最擅长的四种希腊时光', directions: [{ key: 'history', index: '01', title: '雅典文明', subtitle: '历史与建筑讲解', desc: '从卫城到古市集，把课本里的文明讲成一次有温度的探索。', suitable: '适合：第一次到访 / 亲子家庭', duration: '半日 · 1日' }, { key: 'culture', index: '02', title: '圣地人文', subtitle: '信仰与建筑', desc: '深入德尔斐、梅黛奥拉等圣地，读懂石头背后的信仰与时间。', suitable: '适合：深度文化 / 摄影爱好者', duration: '1日 · 多日' }, { key: 'coast', index: '03', title: '小众秘境', subtitle: '海岸线与岛屿', desc: '避开人潮，沿着海岸线去看当地人才知道的蓝与风。', suitable: '适合：情侣蜜月 / 朋友出行', duration: '1日 · 多日' }, { key: 'photo', index: '04', title: '私人摄影', subtitle: '路线规划与记录', desc: '把光线、节奏和路线交给我，留下自然、不摆拍的旅行影像。', suitable: '适合：纪念日 / 家庭旅拍', duration: '半日 · 1日' }], reviewsTitle: '他们这样记住 Richard', reviews: [{ quote: '学识渊博，谈吐儒雅。一路上孩子听得入迷，大人也真正看懂了雅典。', name: '北京 · L女士', meta: '亲子文化之旅' }, { quote: '专业靠谱又细心体贴，临时调整路线也安排得很稳，拍照尤其好看。', name: '上海 · K先生', meta: '圣岛蜜月之旅' }, { quote: '不赶景点，更像和一位老朋友探索希腊。小众海岸线比想象中更惊喜。', name: '广州 · M女士', meta: '海岛深度定制' }] }
    data.guides = data.guides.map((item) => item.id === 'richard-li' ? { ...richardDetails, ...item, credentials: Array.isArray(item.credentials) && item.credentials.length ? item.credentials : richardDetails.credentials, directions: Array.isArray(item.directions) && item.directions.length ? item.directions : richardDetails.directions, reviews: Array.isArray(item.reviews) && item.reviews.length ? item.reviews : richardDetails.reviews } : item)
    for (const collection of ['routes', 'destinations', 'attractions', 'sampleItineraries', 'cities']) for (const item of data[collection] || []) item.countryId = item.countryId || 'greece'
    // Keep the denormalised city label aligned with the city ID for existing records too.
    for (const attraction of data.attractions || []) Object.assign(attraction, normalizeAttractionPayload(data, attraction))
    // Migrate legacy destinationTypes once, without changing destinations[].type.
    if (!Array.isArray(data.destinationCategories) || !data.destinationCategories.length) {
      const defaults = {
        culture: { name: '文明溯源', nameTw: '文明溯源', nameEn: 'Civilization Origins', description: '古典文明遗址，历史古城', sort: 1 },
        mountain: { name: '山海遗堡', nameTw: '山海遺堡', nameEn: 'Mountain & Sea Heritage', description: '山地古堡与自然遗迹', sort: 2 },
        island: { name: '爱琴海境', nameTw: '愛琴海境', nameEn: 'Aegean Escapes', description: '岛屿海岸线旅游地', sort: 3 },
      }
      const legacy = Array.isArray(data.destinationTypes) ? data.destinationTypes : []
      data.destinationCategories = (legacy.length ? legacy : Object.entries(defaults).map(([id, item]) => ({ id, ...item }))).map((item) => {
        const key = item.key || item.id
        const fallback = defaults[key] || {}
        return { key, name: item.name || fallback.name || key, nameTw: item.nameTw || fallback.nameTw || '', nameEn: item.nameEn || fallback.nameEn || '', description: item.description || fallback.description || '', sort: Number(item.sort ?? fallback.sort) || 0, enabled: item.enabled !== false && item.status !== 'archived' }
      })
    }
    // Keep legacy admin routes and stored consumers functional during the migration.
    data.destinationTypes = data.destinationCategories.map((item) => ({ id: item.key, name: item.name, description: item.description || '', sort: item.sort || 0, status: item.enabled === false ? 'unpublished' : 'published' }))
    data.home = data.home && typeof data.home === 'object' ? data.home : {}
    data.home.banners = Array.isArray(data.home.banners) ? data.home.banners : []
    data.heritageGuideBanners = Array.isArray(data.heritageGuideBanners) ? data.heritageGuideBanners.map((item, index) => normalizeHeritageGuideBanner(item, index + 1)) : []
    if (!Array.isArray(data.miniprogramServiceEntries)) data.miniprogramServiceEntries = defaultMiniprogramServiceEntries()
    if (!Array.isArray(data.shareCards)) data.shareCards = []
    if (!data.vehicleService || typeof data.vehicleService !== 'object' || Array.isArray(data.vehicleService)) data.vehicleService = defaultVehicleService()
    if (!data.businessService || typeof data.businessService !== 'object' || Array.isArray(data.businessService)) data.businessService = defaultBusinessService()
    if (!data.travelGuide || typeof data.travelGuide !== 'object' || Array.isArray(data.travelGuide)) data.travelGuide = defaultTravelGuide()
    if (!Array.isArray(data.guideVideos)) data.guideVideos = []
    if (!Array.isArray(data.guideVideoAlbums)) data.guideVideoAlbums = []
    if (!Array.isArray(data.shopCategories)) data.shopCategories = []
    if (!Array.isArray(data.shopProducts)) data.shopProducts = []
    if (!Array.isArray(data.shopCarts)) data.shopCarts = []
    if (!Array.isArray(data.shopFavorites)) data.shopFavorites = []
    // 启动归一化：缺字段/旧结构补齐，但保留原有 createdAt/updatedAt，避免每次启动都改动时间戳。
    data.shopCategories = data.shopCategories.map((item) => normalizeShopCategory(item, item))
    data.shopProducts = data.shopProducts.map((item) => normalizeShopProduct(item, item))
    data.shopProfile = normalizeShopProfile(data.shopProfile)
    if (!data.attractionDetailPage || typeof data.attractionDetailPage !== 'object' || Array.isArray(data.attractionDetailPage)) {
      if (!demoContent) throw new Error('seed/content-demo.json is required for the first attraction-detail-page migration')
      data.attractionDetailPage = normalizeAttractionDetailPage(defaultAttractionDetailPage())
    }
    for (const lead of data.leads || []) lead.countryId = lead.countryId || 'greece'
    if (process.env.SY_SKIP_STARTUP_SAVE !== '1') await saveData(data)
    server.listen(port, '127.0.0.1', () => console.log(`Greece Travel Butler server: http://127.0.0.1:${port}/ (console: /manage-9f3k7)`))
  } catch (error) {
    console.error(`Storage initialization failed: ${error.message}`)
    process.exitCode = 1
  }
}

process.once('SIGTERM', async () => { await closeStorage(); process.exit(0) })
process.once('SIGINT', async () => { await closeStorage(); process.exit(0) })
start()
