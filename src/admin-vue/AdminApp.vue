<template>
  <div class="el-admin">
    <div v-if="!token" class="login-screen">
      <el-card class="login-card">
        <div class="brand-mark">SY</div><span class="eyebrow">GREECE TRAVEL BUTLER</span>
        <h1>网站管理后台</h1><p>管理路线、目的地、预约与小程序资料</p>
        <el-form @submit.native.prevent="login">
          <el-form-item label="管理员密码"><el-input v-model="password" type="password" show-password @keyup.enter.native="login" /></el-form-item>
          <el-button type="primary" class="login-submit" :loading="busy" @click="login">进入后台</el-button>
          <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
        </el-form>
      </el-card>
    </div>
    <el-container v-else class="admin-layout">
      <el-aside width="232px" class="admin-aside">
        <div class="brand-lockup"><span class="brand-mark">SY</span><span><b>希腊旅行管家</b><small>CONTENT ADMIN</small></span></div>
        <!-- Recents lives outside el-menu: inside it, unique-opened would collapse this block on
             every click, and the block must stay open where the admin left it. -->
        <div v-if="recentMenuItems.length" class="side-recents" :class="{ 'is-collapsed': recentsCollapsed }">
          <button type="button" class="side-recents-head" :aria-expanded="!recentsCollapsed" aria-controls="side-recents-list" @click="toggleRecents">
            <i class="el-icon-time"></i><span>最近访问</span><i class="side-recents-arrow" :class="recentsCollapsed ? 'el-icon-arrow-down' : 'el-icon-arrow-up'"></i>
          </button>
          <ul v-show="!recentsCollapsed" id="side-recents-list" class="side-recents-list">
            <li v-for="entry in recentMenuItems" :key="'recent-'+entry.id">
              <button type="button" class="side-recent-item" :class="{ 'is-active': entry.id === active }" @click="selectMenu(entry.id)">
                <b>{{ entry.label }}</b><small>{{ entry.group }}</small>
              </button>
            </li>
            <li><button type="button" class="side-recents-clear" @click="clearRecentMenu"><i class="el-icon-delete"></i>清空最近访问</button></li>
          </ul>
        </div>
        <el-menu ref="sideMenu" :default-active="active" :default-openeds="menuOpenSnapshot" unique-opened class="side-menu" background-color="#20222a" text-color="#aeb3bd" active-text-color="#fff" @select="selectMenu">
          <template v-for="group in menuGroups">
            <el-menu-item-group v-if="group.label === '共同数据'" :key="group.label" :title="group.label">
              <el-menu-item v-for="item in group.items" :key="item[0]" :index="item[0]"><i :class="item[2]"></i><span slot="title">{{ item[1] }}</span></el-menu-item>
            </el-menu-item-group>
            <el-submenu v-else :key="group.label" :index="group.label">
              <template slot="title"><span>{{ group.label }}</span></template>
              <template v-if="group.sections">
                <el-submenu v-for="section in group.sections" :key="section.index" :index="section.index" class="side-menu-section">
                  <template slot="title"><span>{{ section.label }}</span></template>
                  <el-menu-item v-for="item in section.items" :key="item[0]" :index="item[0]"><i :class="item[2]"></i><span slot="title">{{ item[1] }}</span></el-menu-item>
                </el-submenu>
              </template>
              <el-menu-item v-else v-for="item in group.items" :key="item[0]" :index="item[0]"><i :class="item[2]"></i><span slot="title">{{ item[1] }}</span></el-menu-item>
            </el-submenu>
          </template>
        </el-menu>
        <div class="aside-foot"><el-tag size="mini" type="success">API 已连接</el-tag><el-button type="text" icon="el-icon-switch-button" @click="logout">退出</el-button></div>
      </el-aside>
      <el-container class="admin-main">
        <el-header class="admin-header" height="72px">
          <div><span class="eyebrow">GREECE TRAVEL BUTLER / ADMIN</span><h1>{{ currentMenu.label }}</h1></div>
          <div class="header-actions"><el-button icon="el-icon-notebook-2" @click="guideVisible=true">后台入口指南</el-button><el-button type="primary" plain icon="el-icon-guide" @click="workflowGuideVisible=true">操作指南</el-button><el-button icon="el-icon-refresh" @click="reloadAll">重新加载</el-button><el-button icon="el-icon-view" @click="openWebsite">查看前台</el-button></div>
        </el-header>
        <main class="admin-content" v-loading="batchBusy" element-loading-text="正在处理勾选景点，请勿重复操作">
          <el-card v-if="active==='attractions'&&publicationResults.length" shadow="never" class="publication-panel" aria-live="polite">
            <div class="publication-heading"><div><strong>公开展示状态核验</strong><p>{{ apiOrigin }} · {{ publicationCheckedAt || '核验中…' }}</p><small>仅核对同环境 Website 公开 API，不代表小程序缓存已刷新；不会重启服务。</small></div><el-button size="small" icon="el-icon-refresh" :disabled="busy||batchBusy||publicationChecking" @click="verifyAttractions(publicationResults.filter(row=>!row.saveError),publicationResults.filter(row=>row.saveError))">重新核验</el-button></div>
            <el-table :data="publicationResults" size="small" max-height="240" class="publication-table">
              <el-table-column label="景点" min-width="200"><template slot-scope="{row}">{{ row.name || row.id }}<small class="publication-id">{{ row.id }}</small></template></el-table-column>
              <el-table-column label="预期" width="90"><template slot-scope="{row}">{{ row.status==='published'?'已公开':'已下架' }}</template></el-table-column>
              <el-table-column label="保存结果" min-width="140"><template slot-scope="{row}"><span :class="{'danger-text':row.saveError}">{{ row.saveError || '后台已保存' }}</span></template></el-table-column>
              <el-table-column label="公开 API" min-width="220"><template slot-scope="{row}"><el-tag size="mini" :type="row.state==='matched'?'success':row.state==='mismatch'?'danger':'warning'">{{ publicationLabel(row) }}</el-tag><small class="publication-id">{{ row.message }}</small></template></el-table-column>
            </el-table>
          </el-card>
          <template v-if="!editor">
            <section v-if="active === 'overview'">
              <el-row :gutter="16" class="stat-grid"><el-col v-for="card in statCards" :key="card.label" :xs="12" :sm="8" :lg="6"><el-card shadow="hover" class="stat-card"><span>{{ card.label }}</span><strong>{{ card.value }}</strong></el-card></el-col></el-row>
              <el-card shadow="never" class="section-card"><div slot="header" class="card-heading"><div><span class="eyebrow">PAYMENT / MEMBERSHIP</span><h2>支付经营概览</h2></div><el-button icon="el-icon-refresh" @click="loadAll">重新加载</el-button></div>
                <el-row :gutter="12" class="commerce-windows"><el-col v-for="window in commerceRows" :key="window.label" :xs="24" :sm="8"><el-card shadow="never" class="commerce-window"><span>{{ window.label }}</span><el-row :gutter="8"><el-col :span="12"><small>订单量</small><b>{{ window.orderCount || 0 }}</b></el-col><el-col :span="12"><small>已支付</small><b>{{ window.paidOrderCount || 0 }}</b></el-col><el-col :span="12"><small>有效年会员</small><b>{{ window.memberCount || 0 }}</b></el-col><el-col :span="12"><small>支付金额</small><b>{{ money(window.amount) }}</b></el-col></el-row></el-card></el-col></el-row>
              </el-card>
              <el-card shadow="never" class="section-card"><div slot="header" class="card-heading"><div><span class="eyebrow">MINI PROGRAM USERS</span><h2>小程序用户概况</h2></div><el-button icon="el-icon-refresh" @click="loadAll">重新加载</el-button></div>
                <el-row :gutter="12" class="commerce-windows">
                  <el-col :xs="12" :sm="6"><el-card shadow="never" class="commerce-window"><span>用户总数</span><el-row :gutter="8"><el-col :span="24"><small>全部用户</small><b>{{ miniUserSummary.total }}</b></el-col></el-row></el-card></el-col>
                  <el-col :xs="12" :sm="6"><el-card shadow="never" class="commerce-window"><span>已绑定手机号</span><el-row :gutter="8"><el-col :span="12"><small>人数</small><b>{{ miniUserSummary.phone }}</b></el-col><el-col :span="12"><small>占比</small><b>{{ miniUserSummary.phoneShare }}</b></el-col></el-row></el-card></el-col>
                  <el-col :xs="12" :sm="6"><el-card shadow="never" class="commerce-window"><span>有效年会员</span><el-row :gutter="8"><el-col :span="12"><small>人数</small><b>{{ miniUserSummary.members }}</b></el-col><el-col :span="12"><small>占比</small><b>{{ miniUserSummary.memberShare }}</b></el-col></el-row></el-card></el-col>
                  <el-col :xs="12" :sm="6"><el-card shadow="never" class="commerce-window"><span>普通用户</span><el-row :gutter="8"><el-col :span="12"><small>人数</small><b>{{ miniUserSummary.ordinary }}</b></el-col><el-col :span="12"><small>占比</small><b>{{ miniUserSummary.ordinaryShare }}</b></el-col></el-row></el-card></el-col>
                </el-row>
                <el-row :gutter="12" class="commerce-windows"><el-col v-for="window in miniUserRows" :key="'mini-users-'+window.label" :xs="24" :sm="8"><el-card shadow="never" class="commerce-window"><span>{{ window.label }}</span><el-row :gutter="8"><el-col :span="12"><small>新增用户</small><b>{{ window.newUsers }}</b></el-col><el-col :span="12"><small>占全部用户</small><b>{{ window.share }}</b></el-col></el-row></el-card></el-col></el-row>
              </el-card>
            </section>
            <section v-else-if="active === 'settings'">
              <el-card shadow="never" class="section-card"><div slot="header" class="card-heading"><div><span class="eyebrow">SITE SETTINGS / SEO</span><h2>站点与 SEO 配置</h2></div></div>
                <el-alert title="配置保存后会同步用于网站页面元信息与分享预览。" type="info" :closable="false" show-icon />
                <el-form label-position="top" class="settings-form">
                  <el-tabs v-model="settingsTab" type="border-card" class="settings-tabs">
                    <el-tab-pane v-for="tab in settingTabs" :key="tab.name" :name="tab.name" :label="tab.label">
                      <p class="settings-tab-note">{{ tab.description }}</p>
                      <div v-if="tab.fields.length" class="form-grid">
                        <el-form-item v-for="field in tab.fields" :key="field.key" :label="field.label" :class="{ 'full-field': field.full }">
                          <el-input v-else-if="field.type==='textarea'" v-model="settings[field.key]" type="textarea" :rows="3"/>
                          <el-select v-else-if="field.type==='select'" v-model="settings[field.key]"><el-option label="允许收录" value="index,follow"/><el-option label="暂不收录" value="noindex,nofollow"/></el-select>
                          <el-switch v-else-if="field.type==='switch'" v-model="settings[field.key]" active-text="正常访问" inactive-text="维护中"/>
                              <div v-else-if="field.type==='image'" class="image-editor"><div v-if="settings.ogImage" class="image-preview"><img :src="assetUrl(settings.ogImage)" alt="OG 分享图预览"/></div><div class="image-actions"><el-upload action="#" :show-file-list="false" :http-request="(req)=>uploadImage(req,'og')"><el-button icon="el-icon-upload">{{ settings.ogImage ? '重新上传图片' : '上传分享图片' }}</el-button></el-upload><el-button v-if="settings.ogImage" type="danger" plain size="small" icon="el-icon-delete" @click="removeSettingsImage">删除图片</el-button></div><small class="image-guidance">{{ imageGuidance('settings',field.key) }}</small></div>
                          <el-input v-else v-model="settings[field.key]"/>
                        </el-form-item>
                      </div>
                      <div v-else-if="tab.name==='serviceFlow'" class="form-grid">
                        <el-form-item v-for="(fee,index) in settings.serviceFlowFees" :key="index" :label="['1 天','2–5 天','6–9 天','10 天以上'][index]+'服务费（元）'">
                          <el-input-number v-model="settings.serviceFlowFees[index]" :min="1" :precision="0" :step="1"/>
                        </el-form-item>
                        <el-alert title="金额以人民币元计，须为正整数；保存后立即通过小程序内容接口生效。" type="info" :closable="false" show-icon class="full-field"/>
                      </div>
                      <div v-else-if="tab.name==='knowledge'" class="form-grid">
                        <el-form-item label="讲解试听时长（秒）"><el-input-number v-model="settings.miniprogramKnowledge.trialSeconds" :min="0" :max="3600"/></el-form-item>
                        <el-alert title="所有已发布音频统一由有效年会员解锁完整收听；非年会员仅试听。内容商品仅售年会员 ¥199 / 365 天。" type="info" :closable="false" show-icon class="full-field"/>
                      </div>
                      <div v-else-if="tab.name==='destinationBadges'">
                        <el-alert title="图标优先于文字；清空图标后显示当前语言文案，繁体或英文留空时回退简体，全部留空时使用默认文案。胶囊颜色与形状由小程序固定展示。" type="info" :closable="false" show-icon/>
                        <section v-for="badge in [{key:'featured',label:'热门'},{key:'hiddenGem',label:'小众'}]" :key="badge.key" class="settings-structured" :data-destination-badge="badge.key">
                          <h3>{{ badge.label }}角标</h3>
                          <div class="form-grid">
                            <el-form-item label="简体文案"><el-input v-model="settings.destinationBadges[badge.key].text" :label="badge.label+'简体文案'" placeholder="留空使用默认文案"/></el-form-item>
                            <el-form-item label="繁体文案"><el-input v-model="settings.destinationBadges[badge.key].textTw" :label="badge.label+'繁体文案'" placeholder="留空回退简体文案"/></el-form-item>
                            <el-form-item label="英文文案"><el-input v-model="settings.destinationBadges[badge.key].textEn" :label="badge.label+'英文文案'" placeholder="留空回退简体文案"/></el-form-item>
                            <el-form-item label="图标路径或 HTTPS 地址" class="full-field">
                              <el-input v-model="settings.destinationBadges[badge.key].icon" :label="badge.label+'图标路径'" clearable placeholder="https://... 或 images/badge.webp"/>
                              <div class="image-editor">
                                <div v-if="settings.destinationBadges[badge.key].icon" class="image-preview"><img :src="assetUrl(settings.destinationBadges[badge.key].icon)" :alt="badge.label+'角标图标预览'"/></div>
                                <div class="image-actions"><el-upload action="#" accept="image/png,image/jpeg,image/webp" :show-file-list="false" :http-request="req=>uploadImage(req,'destination-badge-'+badge.key,settings.destinationBadges[badge.key],'icon')"><el-button icon="el-icon-upload">上传图标</el-button></el-upload><el-button v-if="settings.destinationBadges[badge.key].icon" plain size="small" @click="settings.destinationBadges[badge.key].icon=''">清空图标</el-button></div>
                                <small class="image-guidance">支持 PNG、JPG、WebP，6MB 以内；建议使用透明背景图标。也可填写已有站内图片路径。上传或清空后请点击「保存配置」。</small>
                              </div>
                            </el-form-item>
                          </div>
                        </section>
                      </div>
                      <template v-if="tab.name==='site'">
                        <section class="settings-structured">
                          <div class="settings-structured-head"><div><h3>奢享体验内容</h3><p>每条体验使用固定 ID；服务要点可逐条添加。</p></div><el-button plain size="small" icon="el-icon-plus" @click="settings.experiences.push(newExperience())">新增体验</el-button></div>
                          <div v-for="(experience,index) in settings.experiences" :key="index" class="array-entry">
                            <div class="array-entry-head"><b>体验 {{ index+1 }}</b><el-button type="text" class="danger-text" @click="settings.experiences.splice(index,1)">移除</el-button></div>
                            <div class="array-fields">
                              <el-form-item label="体验 ID"><el-input v-model="experience.id" placeholder="如 private-yacht"/></el-form-item>
                              <el-form-item label="标题"><el-input v-model="experience.title"/></el-form-item>
                              <el-form-item label="分类标签"><el-input v-model="experience.label"/></el-form-item>
                              <el-form-item label="英文名称"><el-input v-model="experience.nameEn"/></el-form-item>
                              <el-form-item label="副标题"><el-input v-model="experience.subtitle"/></el-form-item>
                              <el-form-item label="分享类型"><el-input v-model="experience.shareType" placeholder="可选，如 yacht"/></el-form-item>
                              <el-form-item label="介绍" class="full-field"><el-input v-model="experience.desc"/></el-form-item>
                              <el-form-item label="图片路径" class="full-field"><el-input v-model="experience.image" placeholder="如 images/yacht.webp"/><small class="field-help">建议引用 1200×900 px（4:3）横图；服务卡片使用 cover 裁切，主体居中。此处填写已有图片路径，不上传文件。</small></el-form-item>
                              <el-form-item label="预订说明" class="full-field"><el-input v-model="experience.notice"/></el-form-item>
                              <el-form-item label="发布状态"><el-select v-model="experience.status"><el-option label="发布" value="published"/><el-option label="下架" value="unpublished"/></el-select></el-form-item>
                              <el-form-item label="启用"><el-switch :value="experience.enabled!==false" @change="value=>$set(experience,'enabled',value)"/></el-form-item>
                            </div>
                            <div class="settings-list-head"><b>服务要点</b><el-button plain size="mini" icon="el-icon-plus" @click="experience.points.push('')">添加要点</el-button></div>
                            <div v-for="(point,pointIndex) in experience.points" :key="pointIndex" class="settings-list-row"><el-input :value="settingListText(point)" @input="value=>updateSettingListText(experience.points,pointIndex,value)"/><el-button type="text" class="danger-text" @click="experience.points.splice(pointIndex,1)">移除</el-button></div>
                          </div>
                        </section>
                        <section class="settings-structured">
                          <div class="settings-structured-head"><div><h3>出行工具公开资料</h3><p>汇率与天气为人工维护的参考数据，不会自动更新。</p></div></div>
                          <h4>签证参考</h4>
                          <div class="array-fields">
                            <el-form-item label="标题"><el-input v-model="settings.travelTools.visa.title"/></el-form-item>
                            <el-form-item label="参考来源链接"><el-input v-model="settings.travelTools.visa.url" placeholder="https://"/></el-form-item>
                            <el-form-item label="摘要" class="full-field"><el-input v-model="settings.travelTools.visa.summary"/></el-form-item>
                          </div>
                          <div class="settings-list-head"><b>签证材料清单</b><el-button plain size="mini" icon="el-icon-plus" @click="settings.travelTools.visa.checklist.push('')">添加项目</el-button></div>
                          <div v-for="(item,index) in settings.travelTools.visa.checklist" :key="index" class="settings-list-row"><el-input :value="settingListText(item)" @input="value=>updateSettingListText(settings.travelTools.visa.checklist,index,value)"/><el-button type="text" class="danger-text" @click="settings.travelTools.visa.checklist.splice(index,1)">移除</el-button></div>
                          <h4>汇率参考</h4>
                          <div class="array-fields">
                            <el-form-item label="1 EUR 约合人民币"><el-input-number v-model="settings.travelTools.eurCny" :min="0" :step="0.01" :precision="2"/></el-form-item>
                            <el-form-item label="汇率更新时间"><el-input v-model="settings.travelTools.rateUpdatedAt" placeholder="YYYY-MM-DD"/></el-form-item>
                            <el-form-item label="汇率来源" class="full-field"><el-input v-model="settings.travelTools.rateSource"/></el-form-item>
                          </div>
                          <div class="settings-list-head"><b>天气参考城市</b><el-button plain size="mini" icon="el-icon-plus" @click="settings.travelTools.weatherCities.push({name:'',temperature:'',condition:''})">添加城市</el-button></div>
                          <div v-for="(city,index) in settings.travelTools.weatherCities" :key="index" class="array-entry">
                            <div class="array-entry-head"><b>城市 {{ index+1 }}</b><el-button type="text" class="danger-text" @click="settings.travelTools.weatherCities.splice(index,1)">移除</el-button></div>
                            <div class="array-fields">
                              <el-form-item label="城市 ID（可选）"><el-input v-model="city.id"/></el-form-item>
                              <el-form-item label="城市名称"><el-input v-model="city.name"/></el-form-item>
                              <el-form-item label="参考温度"><el-input :value="weatherTemperature(city)" placeholder="如 22°C" @input="value=>updateWeatherTemperature(city,value)"/></el-form-item>
                              <el-form-item label="天气状况"><el-input v-model="city.condition"/></el-form-item>
                            </div>
                          </div>
                          <div class="array-fields"><el-form-item label="天气更新时间" class="full-field"><el-input v-model="settings.travelTools.weatherUpdatedAt" placeholder="YYYY-MM-DD"/></el-form-item></div>
                        </section>
                      </template>
                    </el-tab-pane>
                  </el-tabs>
                  <div class="form-actions"><el-button type="primary" icon="el-icon-check" :loading="busy" @click="saveSettings">保存配置</el-button></div>
                </el-form>
              </el-card>
            </section>
            <section v-else-if="active === 'membershipSettings'">
              <el-card shadow="never" class="section-card">
                <div slot="header" class="card-heading"><div><span class="eyebrow">MINI PROGRAM / COMMERCE</span><h2>会员等级设置</h2><p class="admin-muted">年会员统一为人民币 199 元 / 365 天。</p></div></div>
                <el-alert title="仅售年会员 ¥199 / 365 天，有效期内可完整收听全平台已发布内容。历史终身会员、城市包、专辑和单篇订单保留记录，但不再授予完整收听权限。" type="info" :closable="false" show-icon class="banner-note" />
                <el-form label-position="top" class="settings-form">
                  <div class="form-grid">
                    <div class="full-field membership-level-heading"><strong>年会员</strong><span>支付成功后获得 365 天全平台已发布内容收听权益；续费会顺延到当前订单有效期之后。</span></div>
                    <el-form-item label="年会员商品名称"><el-input v-model="settings.miniprogramKnowledge.products.annualMembership.name"/></el-form-item>
                    <el-form-item label="年会员价格（元）"><el-input-number v-model="settings.miniprogramKnowledge.products.annualMembership.price" :min="199" :max="199" :precision="2" disabled/></el-form-item>
                    <el-form-item label="年会员商品状态"><el-switch v-model="settings.miniprogramKnowledge.products.annualMembership.enabled" active-text="启用" inactive-text="停用" disabled/></el-form-item>
                    <el-form-item label="年会员币种"><el-select v-model="settings.miniprogramKnowledge.products.annualMembership.currency" disabled><el-option label="人民币 CNY" value="CNY"/></el-select></el-form-item>
                  </div>
                  <div class="form-actions"><el-button type="primary" icon="el-icon-check" :loading="busy" @click="saveSettings('会员等级')">保存会员等级</el-button></div>
                </el-form>
              </el-card>
            </section>
            <section v-else-if="active === 'miniProgramCommerce'">
              <el-card shadow="never" class="section-card">
                <div slot="header" class="card-heading"><h2>历史商品（已停售）</h2></div>
                <el-alert title="城市包、景点单篇、文史专辑、真人讲解单篇及终身会员均已停售。历史订单仅供查询，不授予完整收听权限。内容商品仅售年会员 ¥199 / 365 天，请到「会员等级」维护商品名称。" type="info" :closable="false" show-icon/>
              </el-card>
            </section>
            <section v-else-if="active === 'attractionDetailPage'">
              <el-card shadow="never" class="section-card" v-if="detailPage">
                <div slot="header" class="card-heading"><div><span class="eyebrow">ATTRACTION DETAIL / SHARED CONTENT</span><h2>景点详情页配置</h2></div><el-button type="primary" icon="el-icon-check" :loading="busy" @click="saveDetailPage">保存配置</el-button></div>
                <el-alert title="仅补足缺失的景点内容；真实已发布资料、FAQ 与音频始终优先。演示路线及讲解条目不可播放、购买或解锁。" type="info" :closable="false" show-icon class="banner-note"/>
                <el-tabs v-model="detailTab" type="border-card" class="settings-tabs">
                  <el-tab-pane label="板块标题与副标题" name="sections">
                    <el-form label-position="top">
                      <div v-for="section in detailSectionKeys" :key="section.key" class="settings-structured">
                        <h3>{{ section.label }}<span v-if="section.hiddenToggle && detailPage.sections[section.key].hidden" class="section-hidden-tag">已隐藏</span></h3>
                        <el-form-item v-if="section.hiddenToggle" label="是否显示（关闭后小程序不展示该板块）"><el-switch v-model="detailPage.sections[section.key].visible" active-text="显示" inactive-text="隐藏" disabled/><small>统一规则：路线导览、游览攻略隐藏；专业介绍显示。</small></el-form-item>
                        <div class="detail-locale-grid" v-for="locale in detailLocales" :key="locale.key">
                          <el-form-item :label="locale.label + '标题'"><el-input v-model="detailPage.sections[section.key].label[locale.key]"/></el-form-item>
                          <el-form-item :label="locale.label + '副标题'"><el-input v-model="detailPage.sections[section.key].subtitle[locale.key]"/></el-form-item>
                        </div>
                        <div v-if="section.key==='visitor'" class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="locale.label + '参观提示'"><el-input v-model="detailPage.sections.visitor.notice[locale.key]" type="textarea" :rows="2"/></el-form-item></div>
                      </div>
                      <div class="settings-structured"><h3>参观指南内页标题</h3><div v-for="section in detailVisitorKeys" :key="section.key" class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="section.label + ' · ' + locale.label"><el-input v-model="detailPage.visitorSections[section.key][locale.key]"/></el-form-item></div></div>
                    </el-form>
                  </el-tab-pane>
                  <el-tab-pane label="语音使用说明" name="audioHow">
                    <el-form label-position="top">
                      <div v-for="(step,index) in detailPage.audioHow.steps" :key="index" class="settings-structured"><h3>步骤 {{ index+1 }}</h3><div class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="locale.label"><el-input v-model="step[locale.key]" type="textarea" :rows="2"/></el-form-item></div></div>
                      <div class="settings-structured"><h3>使用提醒</h3><div class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="locale.label"><el-input v-model="detailPage.audioHow.note[locale.key]" type="textarea" :rows="3"/></el-form-item></div></div>
                    </el-form>
                  </el-tab-pane>
                  <el-tab-pane label="缺项演示模板" name="demo">
                    <el-alert title="请只填写安全的通用提示，不写具体票价、时间或地图事实；演示 FAQ 用“问题？答案”格式。" type="warning" :closable="false" show-icon class="banner-note"/>
                    <el-form label-position="top">
                      <div class="settings-structured"><h3>概览摘要</h3><div class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="locale.label"><el-input v-model="detailPage.demo.summary[locale.key]" type="textarea" :rows="2"/></el-form-item></div></div>
                      <div v-for="field in detailExhibitFields" :key="field.key" class="settings-structured"><h3>讲解点 · {{ field.label }}</h3><div class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="locale.label"><el-input v-model="detailPage.demo.exhibit[field.keys[locale.key]]" type="textarea" :rows="2"/></el-form-item></div></div>
                      <div v-for="field in detailHighlightFields" :key="field.key" class="settings-structured"><h3>亮点 · {{ field.label }}</h3><div class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="locale.label"><el-input v-model="detailPage.demo.highlight[field.keys[locale.key]]" type="textarea" :rows="2"/></el-form-item></div></div>
                      <div v-for="field in detailVisitorKeys" :key="field.key" class="settings-structured"><h3>参观指南 · {{ field.label }}</h3><div class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="locale.label"><el-input v-model="detailPage.demo.visitorInfo[field.key][locale.key]" type="textarea" :rows="2"/></el-form-item></div></div>
                      <div v-for="field in detailRouteFields" :key="field.key" class="settings-structured"><h3>路线 · {{ field.label }}</h3><div class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="locale.label"><el-input v-model="detailPage.demo.route[field.keys[locale.key]]" type="textarea" :rows="2"/></el-form-item></div></div>
                      <div v-for="(audio,index) in detailPage.demo.audioGuides" :key="audio.category" class="settings-structured"><h3>{{ detailAudioCategoryLabels[audio.category] }}</h3><div v-for="field in detailAudioFields" :key="field.key" class="detail-locale-grid"><el-form-item v-for="locale in detailLocales" :key="locale.key" :label="locale.label + field.label"><el-input v-model="detailPage.demo.audioGuides[index][field.keys[locale.key]]" type="textarea" :rows="2"/></el-form-item></div></div>
                    </el-form>
                  </el-tab-pane>
                </el-tabs>
                <div class="form-actions"><el-button type="primary" icon="el-icon-check" :loading="busy" @click="saveDetailPage">保存配置</el-button></div>
              </el-card>
              <el-empty v-else description="正在加载景点详情配置"/>
            </section>
            <section v-else-if="active === 'shopOrders'" class="list-page">
              <el-card shadow="never" class="section-card">
                <div slot="header" class="card-heading">
                  <div><span class="eyebrow">SHOP / ORDERS</span><h2>商品订单</h2></div>
                  <div class="card-actions">
                    <el-select v-model="shopOrderPanel.status" size="small" clearable placeholder="全部状态" class="list-filter-select" @change="reloadShopOrders">
                      <el-option v-for="option in shopOrderStatusOptions" :key="option.value" :label="option.label" :value="option.value"/>
                    </el-select>
                    <el-date-picker v-model="shopOrderPanel.range" type="daterange" size="small" value-format="yyyy-MM-dd" range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" class="list-filter-date" @change="reloadShopOrders"/>
                    <el-input v-model="shopOrderPanel.q" clearable prefix-icon="el-icon-search" size="small" placeholder="订单号 / 手机号 / 收货人" class="list-search" @keyup.enter.native="reloadShopOrders" @clear="reloadShopOrders"/>
                    <el-button size="small" icon="el-icon-search" @click="reloadShopOrders">查询</el-button>
                    <el-button size="small" icon="el-icon-refresh" :loading="shopOrderPanel.loading" @click="loadShopOrders()">重新加载</el-button>
                  </div>
                </div>
                <el-alert title="订单由小程序提交，金额一律按商品当前售价由服务端重算。付款由客服 / 线下确认，本模块不含在线支付、退款与物流对接；取消订单会回补库存。" type="info" :closable="false" show-icon class="banner-note"/>
                <div class="shop-order-counts">
                  <el-tag v-for="chip in shopOrderCountChips" :key="chip.key || 'all'" size="small" effect="plain" :type="shopOrderPanel.status===chip.key?'primary':'info'" class="shop-order-count" @click="filterShopOrdersByStatus(chip.key)">{{ chip.label }} {{ chip.count }}</el-tag>
                </div>
                <el-table v-if="shopOrderPanel.items.length" :data="shopOrderPanel.items" :row-key="rowKey" border stripe size="small" class="admin-data-table" v-loading="shopOrderPanel.loading">
                  <el-table-column label="订单号 / 提交时间" min-width="200"><template slot-scope="{row}"><b>{{ row.orderNo }}</b><small class="publication-id">{{ dateTime(row.createdAt) }}</small></template></el-table-column>
                  <el-table-column label="买家" min-width="150"><template slot-scope="{row}">{{ row.buyer.nickname || '—' }}<small class="publication-id">{{ row.address.name }} · {{ row.address.phone }}</small></template></el-table-column>
                  <el-table-column label="商品" min-width="220"><template slot-scope="{row}"><span v-for="item in row.items" :key="item.productId" class="shop-order-line">{{ item.title }} ×{{ item.quantity }}</span></template></el-table-column>
                  <el-table-column label="礼盒与祝福" width="138">
                    <template slot-scope="{row}">
                      {{ row.giftBoxLabel || '礼盒未指定' }}
                      <small class="publication-id">{{ shopGiftCardText(row.giftCard) }}{{ row.giftNote ? ' · 有赠言' : '' }}</small>
                    </template>
                  </el-table-column>
                  <el-table-column label="应收" width="120"><template slot-scope="{row}">{{ money(row.totalCny) }}<small v-if="row.originalTotalFen>row.totalFen" class="publication-id">原价 {{ money(row.originalTotalCny) }}</small></template></el-table-column>
                  <el-table-column label="收货地址" min-width="200"><template slot-scope="{row}">{{ shopOrderAddressText(row.address) }}</template></el-table-column>
                  <el-table-column label="状态" width="100"><template slot-scope="{row}"><el-tag size="mini" :type="shopOrderStatusTag(row.status)">{{ row.statusLabel }}</el-tag></template></el-table-column>
                  <el-table-column label="操作" width="90"><template slot-scope="{row}"><el-button size="mini" type="text" icon="el-icon-view" @click="openShopOrder(row)">查看</el-button></template></el-table-column>
                </el-table>
                <el-empty v-else :description="shopOrderPanel.loading ? '正在加载订单…' : '没有符合条件的订单'"/>
                <div v-if="shopOrderPanel.total>shopOrderPanel.pageSize" class="list-pagination"><el-pagination :current-page="shopOrderPanel.page" :page-size="shopOrderPanel.pageSize" :page-sizes="[20,50,100]" :total="shopOrderPanel.total" layout="total, sizes, prev, pager, next" @current-change="changeShopOrderPage" @size-change="changeShopOrderPageSize"/></div>
              </el-card>
              <el-dialog :visible.sync="shopOrderPanel.detailVisible" title="商品订单详情" width="780px" append-to-body>
                <div v-if="shopOrderPanel.detail" v-loading="shopOrderPanel.detailLoading" class="shop-order-detail">
                  <div class="shop-order-head">
                    <div><span class="eyebrow">ORDER NO</span><h3>{{ shopOrderPanel.detail.orderNo }}</h3><small>提交于 {{ dateTime(shopOrderPanel.detail.createdAt) }}</small></div>
                    <el-tag :type="shopOrderStatusTag(shopOrderPanel.detail.status)">{{ shopOrderPanel.detail.statusLabel }}</el-tag>
                  </div>
                  <el-table :data="shopOrderPanel.detail.items" size="small" border class="shop-order-items">
                    <el-table-column label="商品" min-width="200"><template slot-scope="{row}">{{ row.title }}<small class="publication-id">{{ row.productId }}</small></template></el-table-column>
                    <el-table-column label="单价" width="110"><template slot-scope="{row}">{{ money(row.priceCny) }}</template></el-table-column>
                    <el-table-column label="数量" width="70" align="center"><template slot-scope="{row}">{{ row.quantity }}</template></el-table-column>
                    <el-table-column label="小计" width="110"><template slot-scope="{row}">{{ money(row.lineFen/100) }}</template></el-table-column>
                  </el-table>
                  <div class="shop-order-summary">
                    <span>划线价合计：<b>{{ money(shopOrderPanel.detail.originalTotalCny) }}</b></span>
                    <span>应收金额：<b class="shop-order-total">{{ money(shopOrderPanel.detail.totalCny) }}</b></span>
                    <span>配送方式：<b>{{ shopOrderPanel.detail.deliveryLabel }}</b></span>
                  </div>
                  <div class="shop-order-meta">
                    <div><label>买家昵称</label><span>{{ shopOrderPanel.detail.buyer.nickname || '—' }}</span></div>
                    <div><label>账号手机号</label><span>{{ shopOrderPanel.detail.buyer.phone || '未绑定' }}</span></div>
                    <div><label>收货人</label><span>{{ shopOrderPanel.detail.address.name }}</span></div>
                    <div><label>联系电话</label><span>{{ shopOrderPanel.detail.address.phone }}</span></div>
                    <div class="shop-order-meta-wide"><label>收货地址</label><span>{{ shopOrderAddressText(shopOrderPanel.detail.address) }}</span></div>
                    <div><label>礼盒类型</label><span>{{ shopOrderPanel.detail.giftBoxLabel || '未指定' }}</span></div>
                    <div><label>祝福卡</label><span>{{ shopGiftCardText(shopOrderPanel.detail.giftCard) }}</span></div>
                    <div class="shop-order-meta-wide"><label>礼品卡赠言</label><span class="shop-order-gift-note">{{ shopOrderPanel.detail.giftNote || '—' }}</span></div>
                    <div><label>买家备注</label><span>{{ shopOrderPanel.detail.remark || '—' }}</span></div>
                    <div v-if="shopOrderPanel.detail.cancelReason"><label>取消原因</label><span>{{ shopOrderPanel.detail.cancelReason }}</span></div>
                  </div>
                  <h4 class="shop-order-subtitle">状态流转记录</h4>
                  <ul class="shop-order-history">
                    <li v-for="(entry, index) in shopOrderPanel.detail.statusHistory" :key="'status-'+index">
                      <el-tag size="mini" :type="shopOrderStatusTag(entry.status)">{{ shopOrderStatusLabel(entry.status) }}</el-tag>
                      <span class="shop-order-history-time">{{ dateTime(entry.at) }}</span>
                      <span class="shop-order-history-actor">{{ entry.actorName || entry.actorType }}</span>
                      <span v-if="entry.note" class="shop-order-history-note">{{ entry.note }}</span>
                    </li>
                  </ul>
                  <h4 class="shop-order-subtitle">后台备注</h4>
                  <ul v-if="shopOrderPanel.detail.adminRemarks && shopOrderPanel.detail.adminRemarks.length" class="shop-order-history">
                    <li v-for="(entry, index) in shopOrderPanel.detail.adminRemarks" :key="'remark-'+index">
                      <span class="shop-order-history-time">{{ dateTime(entry.at) }}</span>
                      <span class="shop-order-history-actor">{{ entry.by }}</span>
                      <span class="shop-order-history-note">{{ entry.text }}</span>
                    </li>
                  </ul>
                  <p v-else class="shop-order-empty">暂无后台备注</p>
                  <el-input v-model="shopOrderPanel.remark" type="textarea" :rows="3" maxlength="500" show-word-limit placeholder="填写后台备注（例如客服沟通结果、客户改期的要求）；可以只保存备注，也可以随状态一起提交。"/>
                  <div class="shop-order-actions">
                    <el-button size="small" :loading="shopOrderPanel.busy" @click="saveShopOrderRemark">只保存备注</el-button>
                    <el-button v-for="next in shopOrderPanel.detail.allowedNextStatuses" :key="next" size="small" :type="next==='cancelled'?'danger':'primary'" :loading="shopOrderPanel.busy" @click="changeShopOrderStatus(next)">标记为{{ shopOrderStatusLabel(next) }}</el-button>
                    <span v-if="!shopOrderPanel.detail.allowedNextStatuses || !shopOrderPanel.detail.allowedNextStatuses.length" class="shop-order-empty">该订单已是终态，不能再流转。</span>
                  </div>
                </div>
              </el-dialog>
            </section>
            <section v-else class="list-page">
              <el-card shadow="never" class="section-card">
                <div slot="header" class="card-heading"><div><span class="eyebrow">{{ currentMenu.eyebrow || 'CONTENT MANAGEMENT' }}</span><h2>{{ currentMenu.label }}</h2></div><div class="card-actions"><el-input v-model="filterText" clearable prefix-icon="el-icon-search" placeholder="筛选当前列表" class="list-search"/><el-button icon="el-icon-refresh" @click="loadAll">重新加载</el-button><el-button v-if="currentMenu.addLabel" type="primary" icon="el-icon-plus" @click="startCreate">{{ currentMenu.addLabel }}</el-button></div></div>
                <el-alert v-if="active==='destinations'" title="新增目的地没显示？点击每行名称下的「关联景点」：先选城市，再勾选至少一个已发布景点，最后保存。仅填写名称、图片并发布还不够。" type="info" :closable="false" show-icon class="banner-note"/>
                <el-alert v-if="active==='cities'" title="这里维护城市主数据，不会根据目的地自动新增城市或价格。城市封面只设置一张完整图片：编辑城市行，在「城市独立封面图」上传；未设置时依次使用已有封面首图、本城市第一张已发布景点主图、国家代表图。" type="info" :closable="false" show-icon class="banner-note"/>
                <el-alert v-if="active==='miniprogramBanners'" title="网站与小程序首页共用同一组 Banner；在任一入口新增、编辑或下架，都会同步影响两端。" type="info" :closable="false" show-icon class="banner-note"/>
                <el-alert v-if="active==='miniprogramServiceEntries'" title="与首页 Banner 完全独立。服务入口有独立列表、图标与三语文案；仅支持六个固定入口，点击跳转仍由小程序端控制。" type="info" :closable="false" show-icon class="banner-note"/>
                <el-alert v-if="active==='heritageGuideBanners'" title="仅用于小程序古迹讲解页轮播；与 Website 首页 Banner、小程序首页 Banner 完全独立。发布后由公开内容 API 的 heritageGuideBanners 字段提供。" type="info" :closable="false" show-icon class="banner-note"/>
                <el-button v-if="active==='shopProducts'" size="small" icon="el-icon-setting" @click="openShopProfile">店铺与服务配置</el-button>
                <el-alert v-if="currentMenu.miniProgramDisplay" :title="'小程序展示位置：'+currentMenu.miniProgramDisplay" type="info" :closable="false" show-icon class="banner-note module-display-note"/>
                <div v-if="active==='audioTracks'" class="audio-category-toolbar" role="tablist" aria-label="按音频内容分类">
                  <span class="audio-category-heading">内容分类</span>
                  <button v-for="tab in audioTrackCategoryTabs" :key="tab.key||'all'" type="button" role="tab" :aria-selected="audioTrackCategoryFilter===tab.key" :class="{'is-active':audioTrackCategoryFilter===tab.key}" @click="selectAudioTrackCategory(tab.key)">
                    <span>{{ tab.label }}</span><b>{{ tab.count }}</b>
                  </button>
                </div>
                <div v-if="active==='audioTracks'&&filters.attractionId" class="audio-destination-toolbar">
                  <span>当前景点：{{ (data.attractions.find(item=>item.id===filters.attractionId)||{}).name || filters.attractionId }}</span>
                  <el-button type="text" @click="$set(filters,'attractionId','')">查看其他景点音频</el-button>
                </div>
                <div v-if="active==='audioTracks'&&audioTrackCategoryFilter==='online'" class="audio-destination-toolbar">
                  <span class="audio-destination-hint">所有已发布专业介绍：有效年会员完整收听，其他用户仅试听</span>
                  <span class="filter-toolbar-label">目的地分类</span>
                  <el-select v-model="audioDestinationFilter" clearable filterable size="small" class="audio-destination-select" placeholder="全部目的地">
                    <el-option v-for="option in audioDestinationOptions" :key="option.value" :label="option.label" :value="option.value"/>
                  </el-select>
                  <span class="audio-destination-hint">按目的地查看其下关联景点与音频</span>
                </div>
                <div v-if="availableFilters.length" class="list-filter-toolbar">
                  <div class="list-filter-controls"><template v-for="filter in availableFilters">
                    <el-date-picker v-if="filter.type==='daterange'" :key="filter.key" v-model="filters[filter.key]" type="daterange" class="list-filter-date" size="small" value-format="yyyy-MM-dd" range-separator="至" :start-placeholder="filter.label+'开始'" :end-placeholder="filter.label+'结束'" clearable/>
                    <div v-else-if="filter.type==='numberrange'" :key="filter.key" class="list-filter-number"><el-input :value="filters[filter.key][0] == null ? '' : filters[filter.key][0]" type="number" min="0" step="0.01" size="small" :placeholder="filter.label+'最低'" @input="value=>setNumberBound(filter.key,0,value)"/><span>至</span><el-input :value="filters[filter.key][1] == null ? '' : filters[filter.key][1]" type="number" min="0" step="0.01" size="small" :placeholder="filter.label+'最高'" @input="value=>setNumberBound(filter.key,1,value)"/></div>
                    <el-select v-else :key="filter.key" v-model="filters[filter.key]" class="list-filter-select" size="small" clearable :placeholder="'按'+filter.label+'筛选'"><el-option v-for="option in filter.options" :key="String(option.value)" :label="option.label" :value="option.value"/></el-select>
                  </template></div>
                  <div class="list-filter-summary"><span>筛选结果 <b>{{ filteredItems.length }}</b> / {{ active==='audioTracks' ? audioTrackCategoryCount : items.length }}</span><el-button v-if="hasActiveFilters" type="text" icon="el-icon-refresh-left" @click="resetFilters">清空条件</el-button></div>
                </div>
                <div v-if="active==='attractions'" class="attraction-view-toolbar">
                  <span class="filter-toolbar-label">景点视图</span>
                  <el-radio-group v-model="attractionView" size="small"><el-radio-button label="list">现有列表</el-radio-button><el-radio-button label="destination">按目的地分组</el-radio-button></el-radio-group>
                  <el-select v-if="attractionView==='destination'" v-model="attractionDestinationFilter" clearable filterable size="small" class="attraction-destination-select" placeholder="筛选目的地（含未关联）">
                    <el-option v-for="option in attractionDestinationOptions" :key="option.value" :label="option.label" :value="option.value"/>
                  </el-select>
                  <div v-if="attractionView==='destination'" class="group-page-size"><span>每页</span><el-select :value="pageSize" size="mini" @change="changePageSize"><el-option v-for="size in pageSizes" :key="size" :label="size+' 条'" :value="size"/></el-select></div>
                </div>
                <div v-if="active==='attractions'&&attractionView==='list'" class="bulk-attraction-toolbar">
                  <span>已选当前页 <b>{{ selectedAttractionIds.length }}</b> 项</span>
                  <el-button size="small" type="primary" plain :disabled="!selectedAttractionIds.length||busy||batchBusy||publicationChecking" @click="batchAttractionStatus('published')">批量发布</el-button>
                  <el-button size="small" type="warning" plain :disabled="!selectedAttractionIds.length||busy||batchBusy||publicationChecking" @click="batchAttractionStatus('unpublished')">批量下架</el-button>
                  <el-button size="small" type="info" plain icon="el-icon-search" :loading="sectionScanBusy" :disabled="busy||batchBusy||publicationChecking" @click="scanSectionOverrides">统一板块显隐设置</el-button>
                  <el-button size="small" type="text" :disabled="batchBusy" @click="selectedAttractionIds=[]">清空勾选</el-button>
                  <small>仅处理勾选项；切页、筛选或重新加载后清空，不包含隐藏记录。</small>
                </div>
                <div v-if="active==='attractions'&&attractionView==='destination'" class="attraction-destination-groups">
                  <el-card v-for="group in visibleAttractionGroups" :key="group.key" shadow="never" class="attraction-destination-card">
                    <div slot="header" class="attraction-destination-heading"><div><strong>{{ group.title }}</strong><el-tag v-if="group.cityId" size="mini" effect="plain">cityId: {{ group.cityId }}</el-tag><el-tag v-if="group.destinationId" size="mini" type="info" effect="plain">destinationId: {{ group.destinationId }}</el-tag><span class="attraction-group-count">{{ group.items.length }} 个景点</span></div><div class="attraction-destination-actions"><el-button v-if="group.destinationId" size="mini" icon="el-icon-edit" @click="editDestinationGroup(group.destinationId)">维护关联</el-button><el-button size="mini" type="primary" icon="el-icon-plus" @click="startCreateAttractionForGroup(group.destinationId)">新增景点</el-button></div></div>
                    <el-table v-if="group.items.length" :data="groupPageItems(group)" :row-key="rowKey" border stripe size="small" class="admin-data-table">
                      <el-table-column label="景点" min-width="220"><template slot-scope="{row}"><div class="table-image-cell"><img v-if="row.image" :src="assetUrl(row.image)" :alt="row.name || row.id"/><span>{{ row.name || row.id }}</span></div></template></el-table-column>
                      <el-table-column prop="city" label="cityId" min-width="130" show-overflow-tooltip/>
                      <el-table-column label="关联目的地" min-width="250"><template slot-scope="{row}"><el-select :value="linkedDestinationIdsForAttraction(row.id)" multiple filterable :data-tag-cap="linkedDestinationIdsForAttraction(row.id).length" data-tag-max="5" size="mini" class="attraction-link-select" :disabled="!!destinationLinkSaving[row.id]" placeholder="选择关联目的地" @change="ids=>changeAttractionDestinationLinks(row,ids)"><el-option v-for="option in associationDestinationOptions" :key="option.value" :label="option.label" :value="option.value"/></el-select></template></el-table-column>
                      <el-table-column prop="type" label="类型" min-width="120"><template slot-scope="{row}">{{ displayValue(row.type) }}</template></el-table-column>
                      <el-table-column label="状态" width="130"><template slot-scope="{row}"><el-select :value="rowStatus(row)" size="mini" class="status-inline" @change="value=>changeStatus(row,value)"><el-option v-for="option in statusOptionsForCurrent" :key="option.value" :label="option.label" :value="option.value"/></el-select></template></el-table-column>
                      <el-table-column label="操作" width="145" align="right"><template slot-scope="{row}"><el-button size="mini" @click="editRow(row)">编辑</el-button><el-button size="mini" type="danger" plain @click="deleteRow(row)">删除</el-button></template></el-table-column>
                    </el-table>
                    <div v-if="group.items.length>pageSize" class="list-pagination"><el-pagination small :current-page="groupPage(group)" :page-size="pageSize" :total="group.items.length" layout="total, prev, pager, next" @current-change="page=>$set(groupPages,group.key,page)"/></div>
                    <el-empty v-if="!group.items.length" description="该目的地暂未关联景点" :image-size="54"/>
                  </el-card>
                  <el-empty v-if="!visibleAttractionGroups.length" description="没有符合当前筛选条件的目的地景点"/>
                </div>
                <div v-else-if="active==='audioTracks'&&audioTrackCategoryFilter==='heritage'" class="audio-hierarchy">
                  <el-collapse v-if="heritageAlbumGroups.length" v-model="expandedAudioGroups">
                    <el-collapse-item v-for="group in heritageAlbumGroups" :key="group.key" :name="group.key">
                      <template slot="title"><div class="audio-group-title"><strong>{{ group.title }}</strong><span>{{ group.items.length }} 个节目</span><el-tag v-if="group.unassigned" size="mini" type="warning" effect="plain">未关联专辑</el-tag></div></template>
                      <el-table v-if="group.items.length" :data="group.items" :row-key="rowKey" border stripe size="small" class="admin-data-table audio-group-table">
                        <el-table-column label="节目" min-width="240"><template slot-scope="{row}">{{ localizedText(row.title) }}</template></el-table-column>
                        <el-table-column label="排序" width="90"><template slot-scope="{row}">{{ row.sort==null?'—':row.sort }}</template></el-table-column>
                        <el-table-column label="状态" width="145"><template slot-scope="{row}"><el-select :value="rowStatus(row)" size="mini" class="status-inline" @change="value=>changeStatus(row,value)"><el-option v-for="option in statusOptionsForCurrent" :key="option.value" :label="option.label" :value="option.value"/></el-select></template></el-table-column>
                        <el-table-column label="操作" width="145" align="right"><template slot-scope="{row}"><el-button size="mini" @click="editRow(row)">编辑</el-button><el-button size="mini" type="danger" plain @click="deleteRow(row)">删除</el-button></template></el-table-column>
                      </el-table>
                      <el-empty v-else description="该专辑暂无节目" :image-size="54"/>
                    </el-collapse-item>
                  </el-collapse>
                  <el-empty v-else description="暂无符合条件的文史节目"/>
                </div>
                <div v-else-if="active==='audioTracks'&&audioTrackCategoryFilter==='online'" class="audio-hierarchy">
                  <el-collapse v-if="onlineDestinationGroups.length" v-model="expandedAudioGroups">
                    <el-collapse-item v-for="destination in onlineDestinationGroups" :key="destination.key" :name="destination.key">
                      <template slot="title"><div class="audio-group-title"><strong>{{ destination.title }}</strong><span>{{ destination.attractions.length }} 个景点 · {{ destination.trackCount }} 个音频</span><el-tag v-if="destination.unassigned" size="mini" type="warning" effect="plain">未关联目的地</el-tag></div></template>
                      <section v-for="attraction in destination.attractions" :key="attraction.key" class="audio-attraction-group">
                        <div class="audio-attraction-heading"><strong>{{ attraction.title }}</strong><span>{{ attraction.items.length }} 个音频</span></div>
                        <el-table :data="attraction.items" :row-key="rowKey" border stripe size="small" class="admin-data-table audio-group-table">
                          <el-table-column label="音频 / 节目" min-width="240"><template slot-scope="{row}">{{ localizedText(row.title) }}</template></el-table-column>
                          <el-table-column label="置顶" width="110"><template slot-scope="{row}"><el-button size="mini" :type="row.isPinned===true?'warning':'primary'" plain :disabled="busy||batchBusy||publicationChecking" @click="changeAudioPin(row,row.isPinned!==true)">{{ row.isPinned===true?'取消置顶':'置顶' }}</el-button></template></el-table-column>
                          <el-table-column label="排序" width="90"><template slot-scope="{row}">{{ row.sort==null?'—':row.sort }}</template></el-table-column>
                          <el-table-column label="状态" width="145"><template slot-scope="{row}"><el-select :value="rowStatus(row)" size="mini" class="status-inline" @change="value=>changeStatus(row,value)"><el-option v-for="option in statusOptionsForCurrent" :key="option.value" :label="option.label" :value="option.value"/></el-select></template></el-table-column>
                          <el-table-column label="操作" width="145" align="right"><template slot-scope="{row}"><el-button size="mini" @click="editRow(row)">编辑</el-button><el-button size="mini" type="danger" plain @click="deleteRow(row)">删除</el-button></template></el-table-column>
                        </el-table>
                      </section>
                    </el-collapse-item>
                  </el-collapse>
                  <el-empty v-else description="暂无符合条件的专业介绍音频"/>
                </div>
                <div v-else class="admin-table-scroll"><el-table v-if="filteredItems.length" :data="paginatedItems" :row-key="rowKey" border stripe size="small" class="admin-data-table">
                  <el-table-column v-if="active==='attractions'" width="48" align="center"><template slot="header"><el-checkbox :value="allPageAttractionsSelected" :indeterminate="selectedAttractionIds.length>0&&!allPageAttractionsSelected" :disabled="busy||batchBusy||publicationChecking" aria-label="勾选当前页景点" @change="selectAttractionPage"/></template><template slot-scope="{row}"><el-checkbox :value="selectedAttractionIds.includes(row.id)" :disabled="busy||batchBusy||publicationChecking" :aria-label="'勾选景点 '+(row.name||row.id)" @change="checked=>selectAttraction(row.id,checked)"/></template></el-table-column>
                  <el-table-column v-for="column in currentMenu.columns" :key="column.key" :prop="(active==='destinations'&&column.key==='sort')?undefined:column.key" :label="column.label" :width="column.width" :min-width="column.minWidth || (column.width ? undefined : column.type==='image' ? 190 : column.type==='status' ? 125 : column.type==='association' ? 250 : 135)" :show-overflow-tooltip="column.type!=='image' && column.type!=='status' && column.type!=='tags' && column.type!=='association' && column.type!=='destinationLinks'" :sortable="columnSortable(column)" :sort-method="columnSortable(column)?(column.key==='sort'?((a,b)=>(Number(a.sort)||Number.MAX_SAFE_INTEGER)-(Number(b.sort)||Number.MAX_SAFE_INTEGER)):undefined):undefined"><template slot-scope="{row}">
                    <template v-if="(active==='destinations'||active==='shopProducts')&&column.key==='sort'"><div class="sort-inline-cell"><el-input-number :value="row.sort ?? undefined" :min="0" size="mini" controls-position="right" style="width:96px" placeholder="—" @change="value=>active==='destinations'?changeDestSort(row,value):changeShopSort(row,value)"/><span v-if="active==='destinations'" class="sort-rank-badge" :title="'「'+(destinationCategoryName(row.type)||row.type)+'」分类内第 '+destinationSortRank[row.id]+' 位（小程序首页 '+destinationCategoryName(row.type)+' 分组顺序）'">#{{ destinationSortRank[row.id] }}</span></div></template><div v-if="column.type==='image'" class="table-image-cell"><img v-if="row[column.key]" :src="assetUrl(row[column.key])" :alt="imageCellTitle(row,column)"/><span>{{ imageCellTitle(row,column) }}</span></div>
                    <div v-else-if="column.type==='cityCover'" class="table-image-cell"><img v-if="cityCoverImage(row)" :src="assetUrl(cityCoverImage(row))" :alt="row.name+'城市封面'"/><span>{{ cityCoverImage(row) ? '单张封面图' : '未设置' }}</span></div>
                    <div v-else-if="column.type==='destinationLinks'" class="destination-link-cell"><strong>{{ row.name || row.id }}</strong><small>已关联 {{ destinationLinkState(row).linkedCount }} 个 · 其中已发布 {{ destinationLinkState(row).publicCount }} 个</small><el-tag size="mini" :type="destinationLinkState(row).ready?'success':'warning'">{{ destinationLinkState(row).label }}</el-tag><el-button class="destination-link-entry" size="mini" type="primary" plain icon="el-icon-connection" @click="editDestinationLinks(row)">关联景点</el-button></div>
                    <span v-else-if="column.type==='date'">{{ dateTime(row[column.key]) }}</span>
                    <span v-else-if="column.type==='bookingDate'">{{ bookingDateLabel(row[column.key]) }}</span>
                    <span v-else-if="column.type==='bookingType'">{{ filterOptionLabel('leadType',row[column.key]) }}</span>
                    <span v-else-if="column.type==='bookingContactType'">{{ bookingContactTypeLabel(row[column.key]) }}</span>
                    <div v-else-if="column.type==='membership'" class="membership-user-cell"><el-tag size="small" :type="row.member?'success':'info'">{{ row.memberLabel || '普通用户' }}</el-tag><small v-if="row.membershipOverrideType && row.membershipOverrideType!=='auto'">后台调整<span v-if="row.membershipOverrideType==='annualMembership' && row.membershipOverrideExpiresAt"> · 至 {{ row.membershipOverrideExpiresAt.slice(0,10) }}</span></small></div>
                    <el-tag v-else-if="column.type==='badge'" size="small" :type="statusTone(row[column.key])">{{ statusLabel(row[column.key]) }}</el-tag>
                    <el-select v-else-if="column.type==='status'" :value="rowStatus(row)" size="mini" class="status-inline" @change="value=>changeStatus(row,value)"><el-option v-for="option in statusOptionsForCurrent" :key="option.value" :label="option.label" :value="option.value"/></el-select>
                    <el-select v-else-if="column.type==='association'" :value="linkedDestinationIdsForAttraction(row.id)" multiple filterable :data-tag-cap="linkedDestinationIdsForAttraction(row.id).length" data-tag-max="5" size="mini" class="attraction-link-select" :disabled="!!destinationLinkSaving[row.id]" placeholder="选择关联目的地" @change="ids=>changeAttractionDestinationLinks(row,ids)"><el-option v-for="option in associationDestinationOptions" :key="option.value" :label="option.label" :value="option.value"/></el-select>
                    <el-tag v-else-if="column.key==='featured'" size="small" :type="row.featured===true?'danger':row.hiddenGem===true?'success':'info'" effect="plain">{{ row.featured===true?"热门🔥":row.hiddenGem===true?"小众💎":"普通" }}</el-tag><el-tag v-else-if="column.key==='source'" size="small" :type="attractionSource(row)=='initial'?'info':'warning'" effect="plain">{{ attractionSource(row)==='batch-1020'?'1020 导入':attractionSource(row)==='batch-import'?'批量导入':'初始内容' }}</el-tag><el-tag v-else-if="active==='audioTracks'&&column.key==='category'" size="small" effect="plain" class="audio-category-tag">{{ audioCategoryLabel(row.category) }}</el-tag>
                    <span v-else-if="column.type==='audioPin'"><template v-if="['online','expert'].includes(row.category)"><el-button size="mini" :type="row.isPinned===true?'warning':'primary'" plain :disabled="busy||batchBusy||publicationChecking" @click="changeAudioPin(row,row.isPinned!==true)">{{ row.isPinned===true?'取消置顶':'置顶' }}</el-button></template><span v-else>—</span></span>
                    <span v-else-if="column.type==='tags'" class="table-tags"><el-tag v-for="tag in tagValues(row[column.key]).slice(0,3)" :key="tag" size="mini" effect="plain">{{ tag }}</el-tag><span v-if="!tagValues(row[column.key]).length">—</span></span>
                    <span v-else-if="active==='guideVideos'&&column.key==='category'">{{ row.category==='humanities' ? '希腊人文影集' : '景点讲解' }}</span>
                    <span v-else-if="active==='miniprogramUsers'&&column.key==='phoneFull'">{{ row.phoneFull || '未绑定' }}</span>
                    <div v-else-if="active==='miniprogramUsers'&&column.key==='nickname'" class="table-user-cell"><el-avatar :size="30" :src="userAvatarUrl(row.avatarUrl)" fit="cover">{{ (row.nickname||row.id||'用').slice(0,1) }}</el-avatar><span>{{ row.nickname || row.id }}</span></div>
                    <el-tag v-else-if="column.type==='ticketPriority'" size="small" :type="row.priority==='high'?'danger':row.priority==='low'?'info':'warning'" effect="plain">{{ priorityLabel(row.priority) }}</el-tag>
                    <span v-else-if="column.type==='ticketAttachments'">{{ (row.attachments||[]).length }}</span>
                    <span v-else-if="column.type==='ticketTime'">{{ dateTime(row[column.key]) }}</span>
                    <span v-else-if="active==='workTickets'&&column.key==='requesterName'">{{ row.requesterName || requesterLabel(row.requester) }}</span>
                    <span v-else-if="!((active==='destinations'||active==='shopProducts')&&column.key==='sort')">{{ column.key==='title'||column.key==='subtitle' ? localizedText(row[column.key]) : displayValue(row[column.key]) }}</span>
                  </template></el-table-column>
                  <el-table-column v-if="currentMenu.editable" label="操作" :width="active==='workTickets'?330:active==='miniProgramBookings'?250:active==='guides'?210:active==='miniprogramUsers'?210:145" align="right"><template slot-scope="{row}"><el-button v-if="active==='miniProgramBookings'" size="mini" @click="showMiniProgramBookingDetail(row)">详情</el-button><el-button size="mini" @click="editRow(row)">编辑</el-button><template v-if="active==='workTickets'"><el-button v-if="row.status==='pending'" size="mini" type="primary" plain @click="changeStatus(row,'in_progress')">开始处理</el-button><el-button v-if="row.status==='pending'||row.status==='in_progress'" size="mini" type="success" plain @click="changeStatus(row,'done')">完成</el-button><el-button v-if="row.status==='cancelled'" size="mini" type="danger" plain @click="deleteRow(row)">删除</el-button></template><el-button v-if="active==='miniprogramUsers'" size="mini" type="primary" plain @click="editMembership(row)">调整会员</el-button><el-button v-if="active==='guides'" size="mini" @click="copyGuide(row)">复制</el-button><el-button v-if="active!=='miniprogramUsers'&&active!=='workTickets'" size="mini" type="danger" plain @click="deleteRow(row)">删除</el-button></template></el-table-column>
                </el-table><el-empty v-else description="暂无记录"/></div>
                <div v-if="filteredItems.length&&!(active==='attractions'&&attractionView==='destination')&&!(active==='audioTracks'&&['heritage','online'].includes(audioTrackCategoryFilter))" class="list-pagination"><el-pagination :current-page="currentPage" :page-size="pageSize" :page-sizes="pageSizes" :total="filteredItems.length" layout="total, sizes, prev, pager, next, jumper" @current-change="page=$event" @size-change="changePageSize"/></div>
                <div v-if="active==='cities'" class="pricing-hint"><i class="el-icon-info"></i>点击城市行上的编辑，使用独立编辑页调整小程序讲解定价。</div>
              </el-card>
            </section>
          </template>
          <section v-else class="editor-page">
            <el-dialog :title="'智能填写'+aiEntityLabel+'资料'" :visible.sync="aiFillDialogVisible" width="520px" :close-on-click-modal="false" :close-on-press-escape="!aiFilling" :show-close="!aiFilling" @closed="aiAttractionName='';aiProgressMessage='正在准备…'">
              <el-form @submit.native.prevent="submitAiFill">
                <el-form-item :label="aiNameLabel" required><el-input ref="aiAttractionNameInput" v-model.trim="aiAttractionName" maxlength="120" show-word-limit :placeholder="aiNamePlaceholder" :disabled="aiFilling" @keyup.enter.native="submitAiFill"/></el-form-item>
                <el-alert v-if="aiFilling" :title="aiProgressMessage" description="实时显示资料整理阶段；不展示模型原始思维内容。" type="info" :closable="false" show-icon class="ai-live-progress"><i slot="icon" class="el-icon-loading"/></el-alert>
                <p v-else class="ai-fill-note">{{ aiFillDescription }} AI 内容可能不准确或非实时，请核对后再保存。</p>
              </el-form>
              <span slot="footer"><el-button :disabled="aiFilling" @click="aiFillDialogVisible=false">取消</el-button><el-button type="primary" :loading="aiFilling" :disabled="!aiAttractionName" @click="submitAiFill">确认并填写</el-button></span>
            </el-dialog>
            <el-card shadow="never" class="editor-card" v-loading="busy" :element-loading-text="mediaUploadKind ? '正在上传'+mediaUploadKind+'至 OSS（'+mediaUploadProgress+'%），请稍候' : '正在保存并核验，请稍候'">
              <div class="editor-heading"><el-button plain icon="el-icon-arrow-left" @click="closeEditor">返回列表</el-button><div><span class="eyebrow">EDIT CONTENT / 独立编辑</span><h1>{{ editor.title }}</h1><p>可保存后返回列表，或继续编辑。<el-tag v-if="editorDirty" size="mini" type="warning" class="editor-dirty-tag">有未保存修改</el-tag></p></div></div>
              <el-alert v-if="currentMenu.miniProgramDisplay" :title="'小程序展示位置：'+currentMenu.miniProgramDisplay" type="info" :closable="false" show-icon class="banner-note module-display-note"/>
              <el-alert v-if="active==='audioTracks'" title="只需填写简体标题与简介；点击表单底部「自动翻译」生成繁体和英文标题、简介。修改简体内容后需重新翻译，再保存。" type="info" :closable="false" show-icon class="banner-note"/>
              <el-alert v-if="active==='destinations'" title="只需填写中文名称；点击表单底部「自动翻译」生成英文名称。修改中文名称后需重新翻译，再保存。" type="info" :closable="false" show-icon class="banner-note"/>
              <el-alert v-if="active==='guideVideos'" title="填写简体标题与简介后，点击「一键翻译」生成繁体和英文；核对后再保存。" type="info" :closable="false" show-icon class="banner-note"><el-button size="small" icon="el-icon-magic-stick" :loading="aiTranslating" :disabled="!localAiEnabled||busy" :title="localAiEnabled ? '根据简体标题与简介生成繁体和英文' : 'AI 翻译未启用，请检查服务端配置'" @click="translateRecordFields">一键翻译</el-button></el-alert>
              <el-alert v-if="translatableFieldGroups[active]&&active!=='guideVideos'" title="只需填写简体内容；点击表单底部「自动翻译」生成繁体和英文内容。修改简体内容后需重新翻译，再保存。" type="info" :closable="false" show-icon class="banner-note"/>
              <div v-if="editor.template" class="template-guide"><div><span class="eyebrow">FILLING TEMPLATE / 填写引导</span><h3>{{ editor.template.title }}</h3><p>{{ editor.template.tip }}</p></div><div class="template-guide-actions"><el-button v-if="['routes','destinations','attractions'].includes(active)&&localAiEnabled" type="primary" icon="el-icon-magic-stick" @click="openAiFillDialog">智能填写</el-button><el-button type="warning" plain @click="fillTemplate">一键填写拟真示例</el-button></div></div>
              <el-form ref="editForm" :disabled="busy" :model="form" :rules="formRules" :label-position="currentMenu.singleColumn ? 'left' : 'top'" :label-width="currentMenu.singleColumn ? '200px' : undefined" :class="{ 'edit-form-horizontal': currentMenu.singleColumn }" class="edit-form" @submit.native.prevent="saveEditor">
                <div v-if="recordEditorGroups.length" class="attraction-editor-tabs record-editor-tabs" role="tablist" :aria-label="editor.title+'内容板块'">
                  <button v-for="(group,index) in recordEditorGroups" :id="'record-editor-tab-'+group.key" :key="group.key" type="button" role="tab" :aria-selected="recordEditorTab===group.key"  :aria-controls="active==='destinations'&&group.key==='links'?'destination-links-panel':'record-editor-panel'" :tabindex="recordEditorTab===group.key?0:-1" :class="{ 'is-active':recordEditorTab===group.key }" @click="recordEditorTab=group.key" @keydown.left.prevent="focusRecordEditorTab(index-1)" @keydown.right.prevent="focusRecordEditorTab(index+1)" @keydown.home.prevent="focusRecordEditorTab(0)" @keydown.end.prevent="focusRecordEditorTab(recordEditorGroups.length-1)">
                    <span>{{ group.label }}</span><small>{{ group.count||group.fields.length }}</small>
                  </button>
                </div>
                <div v-if="activeRecordEditorGroup" class="attraction-editor-tab-note"><strong>{{ activeRecordEditorGroup.label }}</strong><span>{{ activeRecordEditorGroup.description }}</span></div>
                <section v-if="active==='destinations' && recordEditorTab==='links'" id="destination-links-panel" role="tabpanel" :aria-labelledby="'record-editor-tab-'+recordEditorTab" ref="destinationLinks" tabindex="-1" class="destination-link-editor">
                  <div class="destination-link-heading"><div><span class="eyebrow">让目的地出现在小程序</span><h2>在这里关联城市和景点</h2><p>目的地是展示入口，景点才是点击后能浏览的内容。勾选后还需要点击底部「保存」。</p></div><el-tag :type="destinationFormLinks.ready?'success':'warning'">{{ destinationFormLinks.label }}</el-tag></div>
                  <div class="destination-link-steps">
                    <el-form-item label="第 1 步 · 选择这个目的地对应的城市"><el-select v-model="form.cityId" filterable clearable class="destination-city-select" placeholder="搜索城市名称，无需记城市 ID"><el-option v-for="option in resolveOptions('cities')" :key="option.value" :label="option.label" :value="option.value"/><el-option v-if="form.cityId&&!resolveOptions('cities').some(option=>option.value===form.cityId)" :label="'城市主数据缺失 · '+form.cityId" :value="form.cityId" disabled/></el-select><small class="field-help">没有这座城市？先保存资料，再到「城市与价格」新增。换城市不会自动清除已选景点。</small><el-button type="text" @click="selectMenu('cities')">打开城市与价格 <i class="el-icon-arrow-right"/></el-button></el-form-item>
                    <el-form-item label="第 2 步 · 勾选关联景点（至少一个已发布）">
                      <div class="destination-link-search"><el-input v-model="destinationAttractionSearch" clearable prefix-icon="el-icon-search" placeholder="搜索景点名称 / 英文名"/><el-checkbox v-model="destinationShowAllCities">显示其他城市景点</el-checkbox></div>
                      <el-checkbox-group v-model="form.attractionIds" class="destination-attraction-options"><el-checkbox v-for="item in destinationAttractionOptions" :key="item.id" :label="item.id"><span>{{ item.name || item.id }}</span><small>{{ destinationAttractionNote(item) }}</small></el-checkbox></el-checkbox-group>
                      <div v-if="!destinationAttractionOptions.length" class="destination-link-empty">{{ destinationAttractionSearch ? '没有匹配的景点，试试其他名称或清空搜索。' : '当前城市暂无可选景点。可显示其他城市，或先到景点管理新增并发布。' }}</div>
                      <div class="destination-selected"><span>已选 {{ asArray(form.attractionIds).length }} 个</span><el-tag v-for="id in asArray(form.attractionIds)" :key="id" size="small" closable :disable-transitions="true" @close="removeDestinationAttraction(id)">{{ destinationAttractionName(id) }}</el-tag></div>
                      <small class="field-help">勾选只建立关联，不会自动发布景点。没有所需景点？先保存资料，再去新增并发布，回来勾选即可。</small><el-button type="text" @click="selectMenu('attractions')">打开景点管理 <i class="el-icon-arrow-right"/></el-button>
                    </el-form-item>
                  </div>
                  <div class="destination-link-check" aria-live="polite"><strong>第 3 步 · 保存前检查</strong><ul v-if="destinationFormLinks.issues.length"><li v-for="issue in destinationFormLinks.issues" :key="issue">{{ issue }}</li></ul><p v-else>城市和已发布景点已关联，目的地也是发布状态；点击底部「保存」生效。</p><small>按当前后台数据预检查，实际展示仍以公开 API 和小程序分类为准。只勾选下架景点，目的地仍不会展示。</small></div>
                </section>
                <div v-if="active==='attractions'" class="attraction-editor-tabs" role="tablist" aria-label="景点编辑内容板块">
                  <button v-for="(group,index) in attractionEditorFieldGroups" :id="'attraction-editor-tab-'+group.key" :key="group.key" type="button" role="tab" :aria-selected="attractionEditorTab===group.key" :aria-controls="'attraction-editor-panel'" :tabindex="attractionEditorTab===group.key?0:-1" :class="{ 'is-active':attractionEditorTab===group.key }" @click="attractionEditorTab=group.key" @keydown.left.prevent="focusAttractionTab(index-1)" @keydown.right.prevent="focusAttractionTab(index+1)" @keydown.home.prevent="focusAttractionTab(0)" @keydown.end.prevent="focusAttractionTab(attractionEditorFieldGroups.length-1)">
                    <span>{{ group.label }}</span><small>{{ group.fields.length }}</small>
                  </button>
                </div>
                <div v-if="active==='attractions'" class="attraction-editor-tab-note"><strong>{{ activeAttractionEditorGroup.eyebrow }}</strong><span>{{ activeAttractionEditorGroup.description }}</span></div>
                <div :id="active==='attractions'?'attraction-editor-panel':active==='destinations'&&recordEditorTab==='links'?'destination-empty-panel':'record-editor-panel'" class="form-grid" :class="{ 'form-grid-single': currentMenu.singleColumn }" :role="active==='attractions'||recordEditorGroups.length?'tabpanel':null" :aria-labelledby="active==='attractions'?'attraction-editor-tab-'+attractionEditorTab:recordEditorGroups.length?'record-editor-tab-'+recordEditorTab:null" tabindex="-1">
<el-form-item v-for="field in editor.fields" v-if="(active!=='destinations'||!['cityId','attractionIds'].includes(field.key))&&(active!=='attractions'||attractionEditorFieldGroup(field.key)!=='hidden')" v-show="(active!=='attractions'||attractionEditorFieldGroup(field.key)===attractionEditorTab)&&(!recordEditorGroups.length||recordEditorFieldGroup(field.key)===recordEditorTab)&&(!field.categories||field.categories.includes(form.category))" :key="field.key" :label="field.label" :prop="field.required ? field.key : undefined" :class="{ 'full-field': field.full || ['json','array','image','imageList','object','deepDive','checkboxList','statTrio','tripDays','tripNotices'].includes(field.type) }">
                  <ShopSkuEditor v-if="field.type==='shopSkus'" :schema="form.specSchema||[]" :skus="form.skus||[]" :asset-url="assetUrl" @schema="value=>$set(form,'specSchema',value)" @skus="value=>$set(form,'skus',value)" @upload="(req,index)=>uploadNestedImage(req,'skus',index,'image')"/>
                  <el-input v-if="field.type==='textarea'" v-model="form[field.key]" type="textarea" :rows="field.rows || 3" :placeholder="field.placeholder" @input="handleEditorTextInput(field.key)"/>
                  <el-input-number v-else-if="field.type==='number'" v-model="form[field.key]" :min="field.min == null ? 0 : field.min" :max="field.max"/>
                  <el-select v-else-if="field.type==='select'" v-model="form[field.key]" :filterable="!!field.filterable" :clearable="!!field.clearable" :no-data-text="field.noDataText || '无数据'" :placeholder="field.placeholder || '请选择'" @change="handleEditorSelectChange(field.key,$event)"><el-option v-for="o in resolveOptions(field.options)" :key="o.value" :label="o.label" :value="o.value"/><el-option v-if="form[field.key] && !resolveOptions(field.options).some(o=>o.value===form[field.key])" :key="'__current'" :label="'当前值 · '+form[field.key]" :value="form[field.key]" disabled/></el-select>
                  <el-select v-else-if="field.type==='multiselect'" v-model="form[field.key]" multiple filterable :data-tag-cap="asArray(form[field.key]).length" data-tag-max="5" :placeholder="field.placeholder || '可搜索并多选'"><el-option v-for="o in resolveOptions(field.options)" :key="o.value" :label="o.label" :value="o.value"/></el-select>
                  <div v-else-if="field.type==='checkboxList'" class="checkbox-list"><el-checkbox-group v-model="form[field.key]" class="checkbox-list-body"><el-checkbox v-for="o in resolveOptions(field.options)" :key="o.value" :label="o.value" class="checkbox-list-item">{{ o.label }}</el-checkbox></el-checkbox-group><div class="checkbox-list-foot"><span>已选 {{ asArray(form[field.key]).length }} / {{ resolveOptions(field.options).length }}</span><el-button v-if="asArray(form[field.key]).length" type="text" size="mini" @click="form[field.key]=[]">清空</el-button></div><small v-if="!resolveOptions(field.options).length" class="field-help">暂无可选项，请先创建目的地。</small></div>
                  <el-switch v-else-if="field.type==='switch'" v-model="form[field.key]" :active-text="field.activeText || '启用'" :inactive-text="field.inactiveText || '停用'"/>
                  <el-date-picker v-else-if="field.type==='date'" v-model="form[field.key]" type="date" value-format="yyyy-MM-dd" placeholder="选择日期"/>
                  <el-date-picker v-else-if="field.type==='daterange'" v-model="dateRange" @change="syncTripPeriod" type="daterange" value-format="yyyy-MM-dd" range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期"/>
                  <div v-else-if="field.type==='image'" class="image-editor"><div v-if="form[field.key]" class="image-preview"><img :src="assetUrl(form[field.key])" :alt="field.label"/></div><div class="image-actions"><el-upload action="#" :show-file-list="false" :http-request="(req)=>uploadImage(req,field.key,undefined,undefined,field.uploadPrefix)"><el-button icon="el-icon-upload">{{ form[field.key] ? '重新上传' : '选择图片上传' }}</el-button></el-upload><el-button v-if="form[field.key]" type="danger" plain size="small" icon="el-icon-delete" @click="removeFormImage(field.key)">删除图片</el-button></div><small class="image-guidance">{{ imageGuidance(active,field.key,undefined,field.required) }}</small></div>
                  <div v-else-if="field.type==='imageList'" class="image-list-editor"><div v-for="(image,index) in asArray(form[field.key])" :key="index" class="image-list-entry"><div v-if="image" class="image-preview"><img :src="assetUrl(image)" :alt="field.label+' '+(index+1)"/></div><div class="image-list-actions"><b>图片 {{ index+1 }}</b><el-upload action="#" :show-file-list="false" :http-request="(req)=>uploadImageListItem(req,field.key,index)"><el-button size="mini" icon="el-icon-upload">{{ image ? '替换图片' : '上传图片' }}</el-button></el-upload><el-button size="mini" plain icon="el-icon-top" :disabled="index===0" @click="moveImageListItem(field.key,index,-1)">上移</el-button><el-button size="mini" plain icon="el-icon-bottom" :disabled="index===asArray(form[field.key]).length-1" @click="moveImageListItem(field.key,index,1)">下移</el-button><el-button size="mini" type="danger" plain icon="el-icon-delete" @click="removeImageListItem(field.key,index)">移除</el-button></div><el-input v-model="form[field.key][index]" placeholder="也可粘贴 HTTPS 图片链接"/></div><el-button plain icon="el-icon-plus" @click="addImageListItem(field.key)">添加拼贴图</el-button><small class="image-guidance">{{ imageGuidance(active,field.key,undefined,field.required) }}</small></div>
                  <div v-else-if="field.type==='array'" class="array-editor"><div v-for="(entry,index) in asArray(form[field.key])" :key="index" class="array-entry"><div class="array-entry-head"><b>{{ field.itemLabel || field.label }} {{ index+1 }}</b><el-button type="text" class="danger-text" @click="removeArrayEntry(field.key,index)">移除</el-button></div><div class="array-fields"><template v-for="sub in field.fields"><div v-if="sub.type==='object'" :key="sub.key" class="object-subfields"><span class="object-subtitle">{{ sub.label }}</span><el-form-item v-for="child in sub.fields" :key="child.key" :label="child.label"><el-input v-model="entry[sub.key][child.key]" :placeholder="child.placeholder"/></el-form-item></div><el-form-item v-else-if="sub.type==='image'" :key="sub.key" :label="sub.label" class="full-field"><div class="image-editor"><div v-if="entry[sub.key]" class="image-preview"><img :src="assetUrl(entry[sub.key])" :alt="sub.label"/></div><div class="image-actions"><el-upload action="#" :show-file-list="false" :http-request="(req)=>uploadNestedImage(req,field.key,index,sub.key)"><el-button icon="el-icon-upload">{{ entry[sub.key] ? '重新上传' : '选择图片上传' }}</el-button></el-upload><el-button v-if="entry[sub.key]" type="danger" plain size="small" icon="el-icon-delete" @click="removeNestedImage(field.key,index,sub.key)">删除图片</el-button></div><small class="image-guidance">{{ imageGuidance(active,field.key,sub.key,false) }}</small></div></el-form-item><el-form-item v-else-if="sub.type==='richText'" :key="sub.key" :label="sub.label" class="full-field"><div class="rich-text-control"><div class="rich-text-toolbar"><button type="button" @mousedown.prevent="richCommand('bold')"><b>B</b></button><button type="button" @mousedown.prevent="richCommand('italic')"><i>I</i></button><button type="button" @mousedown.prevent="richCommand('insertUnorderedList')">• 列表</button><button type="button" @mousedown.prevent="richCommand('insertOrderedList')">1. 列表</button><button type="button" @mousedown.prevent="richCommand('createLink')">插入链接</button></div><div class="rich-text-editable" contenteditable="true" :inner-html.prop="safeEditorHtml(entry[sub.key])" @input="updateArrayRichText(field.key,index,sub.key,$event)"></div></div></el-form-item><el-form-item v-else :key="sub.key" :label="sub.label" :class="{ 'full-field': sub.type==='textarea' }"><el-input-number v-if="sub.type==='number'" v-model="entry[sub.key]" :min="sub.min == null ? 0 : sub.min" :max="sub.max"/><el-select v-else-if="sub.type==='select'" v-model="entry[sub.key]"><el-option v-for="o in resolveOptions(sub.options)" :key="o.value" :label="o.label" :value="o.value"/></el-select><el-select v-else-if="sub.type==='multiselect'" v-model="entry[sub.key]" multiple filterable :data-tag-cap="asArray(entry[sub.key]).length" data-tag-max="5" :placeholder="sub.placeholder || '可搜索并多选'"><el-option v-for="o in resolveOptions(sub.options)" :key="o.value" :label="o.label" :value="o.value"/></el-select><el-input v-else-if="sub.type==='textarea'" v-model="entry[sub.key]" type="textarea" :rows="2" :placeholder="sub.placeholder"/><el-input v-else v-model="entry[sub.key]" :placeholder="sub.placeholder"/></el-form-item></template></div></div><el-button plain icon="el-icon-plus" @click="addArrayEntry(field)">{{ field.addLabel || ('添加'+(field.itemLabel || field.label)) }}</el-button></div>
                  <VisitorGuideEditor v-else-if="active==='attractions'&&field.key==='guide'" :guide="form.guide" :sanitize="safeEditorHtml" @input="$set(form,'guide',$event)">
                    <template v-slot:map>
                      <el-form-item label="地图图片（仅可在线查看，不提供下载）"><div class="image-editor"><div v-if="form.guide.mapImage" class="image-preview"><img :src="assetUrl(form.guide.mapImage)" alt="景点地图预览" draggable="false" oncontextmenu="return false"/></div><div class="image-actions"><el-upload action="#" :show-file-list="false" :http-request="uploadGuideMap" accept="image/png,image/jpeg,image/webp"><el-button plain icon="el-icon-picture">{{ form.guide.mapImage ? '重新上传地图' : '上传景点地图' }}</el-button></el-upload><el-button v-if="form.guide.mapImage" type="danger" plain size="small" @click="removeGuideMap">移除地图</el-button></div><el-input v-model="form.guide.mapImage" placeholder="已上传地图地址，或粘贴 HTTPS 图片链接"/><small class="image-guidance">{{ imageGuidance('attractions','mapImage',undefined,false) }} 上传的地图不对外提供下载地址，仅可在线查看。</small></div></el-form-item>
                    </template>
                  </VisitorGuideEditor>
                  <div v-else-if="field.type==='ticketThread'" class="array-editor ticket-thread-editor"><div v-for="(entry,index) in ticketThreadEntries()" :key="index" class="array-entry"><div class="array-entry-head"><b>第 {{ index+1 }} 轮</b><span class="ticket-thread-meta"><el-tag size="mini" type="warning">问 · {{ requesterLabel(entry.askBy) }}{{ entry.askAt ? ' · '+dateTime(entry.askAt) : '' }}</el-tag><el-tag v-if="entry.answer" size="mini" type="success">答 · {{ entry.answerBy==='ai' ? 'AI' : 'Admin' }}{{ entry.answerAt ? ' · '+dateTime(entry.answerAt) : '' }}</el-tag><el-tag v-else size="mini" type="info">待处理</el-tag><el-button type="text" class="danger-text" @click="removeTicketThreadEntry(index)">删除本轮</el-button></span></div><div class="array-fields"><el-form-item label="调整需求（问）" class="full-field"><el-input v-model="entry.ask" type="textarea" :rows="3" placeholder="填写本轮调整需求"/></el-form-item><el-form-item label="处理回应（答，由处理流程写入，只读）" class="full-field"><div class="ticket-thread-answer" :class="{'is-pending':!entry.answer}">{{ entry.answer || '（待处理）' }}</div></el-form-item></div></div><el-button plain icon="el-icon-plus" @click="addTicketThreadEntry()">新增一轮对话</el-button></div>
                  <div v-else-if="field.type==='object'" class="structured-object-editor"><el-form-item v-for="sub in field.fields" :key="sub.key" :label="active==='attractions'&&field.key==='guide'&&sub.type==='textarea' ? sub.label+'（用中文分号「；」分行）' : sub.label" :class="{ 'full-field': sub.type==='richText' }"><div v-if="sub.type==='richText'" class="rich-text-control"><div class="rich-text-toolbar"><button type="button" @mousedown.prevent="richCommand('bold')"><b>B</b></button><button type="button" @mousedown.prevent="richCommand('italic')"><i>I</i></button><button type="button" @mousedown.prevent="richCommand('insertUnorderedList')">• 列表</button><button type="button" @mousedown.prevent="richCommand('insertOrderedList')">1. 列表</button><button type="button" @mousedown.prevent="richCommand('createLink')">插入链接</button></div><div class="rich-text-editable" contenteditable="true" :inner-html.prop="safeEditorHtml(form[field.key][sub.key])" @input="updateObjectRichText(field.key,sub.key,$event)"></div></div><el-input v-else-if="sub.type==='textarea'" v-model="form[field.key][sub.key]" type="textarea" :rows="active==='attractions'&&field.key==='guide' ? 6 : sub.rows || 2" :placeholder="sub.placeholder"/><el-input v-else v-model="form[field.key][sub.key]" :placeholder="sub.placeholder"/></el-form-item></div>
                  <div v-else-if="field.type==='deepDive'" class="deep-dive-editor"><el-form-item label="免费预览内容"><el-input v-model="form[field.key].preview" type="textarea" :rows="5" placeholder="填写免费展示的内容"/></el-form-item><div class="deep-dive-sections"><div class="array-entry-head"><b>付费章节（{{ form[field.key].locked.length }}）</b><el-button plain size="small" icon="el-icon-plus" @click="addDeepDiveSection(field.key)">添加章节</el-button></div><div v-for="(section,index) in form[field.key].locked" :key="index" class="deep-dive-section"><div class="array-entry-head"><span>章节 {{ index+1 }}</span><el-button type="text" class="danger-text" @click="removeDeepDiveSection(field.key,index)">删除</el-button></div><el-input :value="section" type="textarea" :rows="4" placeholder="填写本章节内容" @input="value=>updateDeepDiveSection(field.key,index,value)"/></div><div v-if="!form[field.key].locked.length" class="deep-dive-empty">暂未添加付费章节</div></div></div>
                  <div v-else-if="field.type==='statTrio'" class="stat-trio"><div v-for="item in (field.fields||[])" :key="item.key" class="stat-trio-item"><span class="stat-trio-prefix"><b>{{ item.label }}</b></span><el-input-number v-model="form[item.key]" :min="item.min == null ? 0 : item.min" :max="item.max" controls-position="right"/><small class="stat-trio-help">{{ item.help }}</small></div></div>
                  <div v-else-if="field.type==='tripDays'" class="array-editor trip-days-editor">
                    <el-alert v-if="editor.daysError" :title="editor.daysError" type="error" show-icon :closable="false"/>
                    <template v-else>
                      <small class="field-help trip-services-help">服务图例（可多选）：★ 接送 / 包车 / 陪同 / 讲解 / 酒店 / 门票 / 机票 / 船票 / 餐厅</small>
                      <div v-for="(day,dayIndex) in form.days" :key="dayIndex" class="array-entry">
                        <div class="array-entry-head">
                          <b>第 {{ dayIndex+1 }} 天</b>
                          <el-button type="text" class="danger-text" @click="removeArrayEntry('days',dayIndex)">移除当天</el-button>
                        </div>
                        <div class="array-fields">
                          <el-form-item label="日期"><el-input :value="day.date" placeholder="月日，如 1005 表示 10 月 5 日" @input="value=>$set(day,'date',value)"/></el-form-item>
                          <el-form-item label="夜宿城市">
                            <el-input :value="day.city" placeholder="当晚住宿城市，如 雅典" @input="value=>$set(day,'city',value)"/>
                            <small v-if="day.city" class="field-help">小程序显示：夜宿{{ day.city }}</small>
                          </el-form-item>
                        </div>
                        <div v-for="(slot,slotIndex) in day.slots" :key="slotIndex" class="array-fields trip-slot-row">
                          <el-form-item label="时段">
                            <el-select :value="slot.period" clearable placeholder="选择时段" @change="value=>$set(slot,'period',value)">
                              <el-option v-for="period in tripPeriodOptionsFor(slot)" :key="period" :label="period" :value="period"/>
                            </el-select>
                          </el-form-item>
                          <el-form-item label="时间"><el-input :value="slot.time" placeholder="如 09:30，可留空" @input="value=>$set(slot,'time',value)"/></el-form-item>
                          <el-form-item label="时段标题 / 主要内容" class="trip-slot-text"><el-input :value="slot.text" type="textarea" :autosize="{minRows:1}" placeholder="填写本时段的主要安排" @input="value=>$set(slot,'text',value)"/></el-form-item>
                          <el-button type="text" class="danger-text" @click="day.slots.splice(slotIndex,1)">移除时段</el-button>
                          <el-form-item label="详细说明" class="trip-slot-desc"><el-input :value="slot.desc" type="textarea" :autosize="{minRows:2}" placeholder="填写本时段的详细说明，可留空" @input="value=>$set(slot,'desc',value)"/></el-form-item>
                          <el-form-item label="服务标签" class="trip-slot-services">
                            <el-select :value="asArray(slot.services)" multiple filterable :data-tag-cap="asArray(slot.services).length" data-tag-max="9" placeholder="选择服务标签（可多选）" @change="value=>$set(slot,'services',value)">
                              <el-option v-for="o in tripServiceOptionsFor(slot)" :key="o.value" :label="o.label" :value="o.value"/>
                            </el-select>
                          </el-form-item>
                          <el-form-item label="关联景点" class="trip-slot-attractions">
                            <el-select :value="asArray(slot.attractionIds)" multiple filterable :data-tag-cap="asArray(slot.attractionIds).length" data-tag-max="5" placeholder="可搜索并多选，可留空" @change="value=>$set(slot,'attractionIds',value)">
                              <el-option v-for="o in tripAttractionOptionsFor(slot)" :key="o.value" :label="o.label" :value="o.value"/>
                            </el-select>
                          </el-form-item>
                          <small v-if="slot.period && !tripPeriods.includes(slot.period)" class="full-field field-help">该时段不是标准时段（上午/中午/下午/晚上），网页不会展示这条安排；可保留旧值或改选标准时段。</small>
                        </div>
                        <el-button size="small" plain icon="el-icon-plus" @click="addTripSlot(day)">添加时段</el-button>
                      </div>
                      <el-button plain icon="el-icon-plus" @click="addTripDay">添加一天</el-button>
                    </template>
                  </div>
                  <div v-else-if="field.type==='tripNotices'" class="array-editor trip-notices-editor">
                    <el-alert v-if="editor.noticesError" :title="editor.noticesError" type="error" show-icon :closable="false"/>
                    <template v-else>
                      <div v-for="(group,groupIndex) in asArray(form.notices)" :key="groupIndex" class="array-entry">
                        <div class="array-entry-head">
                          <b>须知分组 {{ groupIndex+1 }}</b>
                          <el-button type="text" class="danger-text" @click="removeTripNoticeGroup(groupIndex)">移除分组</el-button>
                        </div>
                        <el-form-item label="分组标题"><el-input :value="group.title" placeholder="如 服务须知" @input="value=>$set(group,'title',value)"/></el-form-item>
                        <div v-for="(item,itemIndex) in asArray(group.items)" :key="itemIndex" class="array-fields trip-notice-item-row">
                          <el-form-item :label="'须知 '+(itemIndex+1)"><el-input :value="item" type="textarea" :autosize="{minRows:1}" placeholder="填写一条须知" @input="value=>$set(group.items,itemIndex,value)"/></el-form-item>
                          <el-button type="text" class="danger-text" @click="removeTripNoticeItem(group,itemIndex)">移除</el-button>
                        </div>
                        <el-button size="small" plain icon="el-icon-plus" @click="addTripNoticeItem(group)">添加须知</el-button>
                      </div>
                      <el-button plain icon="el-icon-plus" @click="addTripNoticeGroup">添加须知分组</el-button>
                    </template>
                  </div>
                  <el-input v-else-if="field.type==='json'" v-model="jsonFields[field.key]" type="textarea" :rows="field.rows || 8" spellcheck="false" :placeholder="field.placeholder || '请输入合法 JSON'"/>
                  <el-input v-else-if="field.type==='code'" v-model="form[field.key]" :placeholder="field.placeholder"><el-button slot="append" @click="generateCode">自动生成优惠码</el-button></el-input>
                  <el-input v-else v-model="form[field.key]" :placeholder="field.placeholder" :disabled="active==='cities'&&field.key==='id'&&!editor.isNew" @input="handleEditorTextInput(field.key)"/>
                  <small v-if="active==='miniprogramUsers'&&field.key==='phone'" class="field-help">当前：{{ form.phoneFull || '未绑定' }}，留空保持不变</small>
                  <small v-if="field.help" class="field-help">{{ field.help }}</small>
                </el-form-item>
              </div>
              <el-form-item v-if="active==='workTickets'" label="附件" class="full-field"><div class="attachment-editor"><div v-if="ticketAttachments.length" class="attachment-list"><div v-for="(file,index) in ticketAttachments" :key="file.url+index" class="attachment-entry"><img v-if="file.kind==='image'" :src="file.url" :alt="file.name"/><i v-else class="el-icon-document attachment-doc-icon"/><div class="attachment-meta"><a :href="file.url" target="_blank" rel="noopener">{{ file.name || '附件' }}</a><small>{{ file.size ? Math.max(1,Math.round(Number(file.size)/1024))+' KB' : '' }}<span v-if="file.uploadedAt"> · {{ dateTime(file.uploadedAt) }}</span></small></div><el-button size="mini" type="danger" plain icon="el-icon-delete" @click="removeTicketAttachment(index)">移除</el-button></div></div><div v-else class="attachment-empty">还没有附件</div><div class="attachment-actions"><el-upload action="#" multiple :show-file-list="false" accept="image/png,image/jpeg,image/webp" :disabled="ticketUploading||busy" :http-request="uploadTicketImage"><el-button icon="el-icon-picture" :loading="ticketUploading">上传图片</el-button></el-upload><el-upload action="#" :show-file-list="false" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx" :disabled="ticketUploading||busy" :http-request="uploadTicketDoc"><el-button icon="el-icon-document" :loading="ticketUploading">上传文档</el-button></el-upload><span class="attachment-hint">可直接拖入或 Ctrl+V 粘贴截图；图片自动缩到 1920px 内；文档 ≤20MB（PDF / Word / Excel / PPT）。附件全部存 OSS。</span></div></div></el-form-item>
              <el-form-item v-if="active==='guideVideos'" label="上传视频到 OSS（MP4，≤2GB）">
                <el-upload action="#" :show-file-list="false" :http-request="uploadVideo" accept=".mp4,video/mp4" :disabled="busy"><el-button icon="el-icon-upload" :loading="busy">{{ form.ossKey ? '重新上传视频到 OSS' : '选择视频上传到 OSS' }}</el-button></el-upload>
                <el-progress v-if="busy&&mediaUploadProgress>0" :percentage="mediaUploadProgress"/>
                <small class="field-help">分片上传至私有 OSS，成功后自动填写文件路径、时长和大小；必须再点「保存」才会绑定当前视频。上传失败会保留原视频。</small>
              </el-form-item>
              <div v-if="active==='attractions'&&attractionEditorTab==='media'" class="settings-structured">
                <el-alert title="游览攻略仅保留后台管理，小程序前台继续隐藏。音频在独立音频管理中维护，不会因进入此入口而改变发布状态。" type="info" :closable="false" show-icon/>
                <el-button plain @click="openAttractionAudio('online')">管理本景点专业介绍音频</el-button>
                <el-button plain @click="openAttractionAudio('expert')">管理本景点游览攻略音频</el-button>
              </div>
              <div v-if="active==='attractions'&&attractionEditorTab==='exhibits'" class="settings-structured">
                <el-button plain @click="openAudioHow">编辑语音导览使用指南（所有景点共用）</el-button>
              </div>
              <el-form-item v-if="active==='audioTracks'&&recordEditorTab==='audio'" label="上传音频到 OSS（MP3 / M4A，≤30MB）"><el-upload action="#" :show-file-list="false"  :http-request="uploadAudio" :disabled="busy" accept=".mp3,.m4a,audio/mpeg,audio/mp4"><el-button icon="el-icon-upload" :loading="busy">{{ form.audioFile ? '重新上传并更新试听音频' : '上传音频并生成 '+(form.previewSeconds||60)+' 秒试听' }}</el-button></el-upload><small v-if="form.audioFile">已上传：{{ form.durationSeconds }} 秒；试听：{{ form.previewSeconds }} 秒。修改试听秒数后需重新上传；必须点「保存」才生效。完整文件只会按所选收听规则授权播放。</small><small v-else>试听秒数可在上方设置（1–60 秒）；完整音频和试听片段均保存到私有 OSS。无音频的草稿可保存，但不可发布或成为可播放内容。</small></el-form-item><el-form-item v-if="active==='attractions'&&attractionEditorTab==='media'" label="小程序板块显隐"><el-alert title="路线导览、游览攻略统一隐藏；专业介绍统一显示。保存时会清除旧的专业介绍隐藏配置。" type="info" :closable="false" show-icon/></el-form-item><div v-if="active==='audioTracks' && recordEditorTab==='content' && (form.titleTw || form.titleEn || form.descriptionTw || form.descriptionEn)" class="audio-translation-preview"><b>翻译结果（只读预览）</b><p>繁体标题：{{ form.titleTw || '—' }}</p><p>英文标题：{{ form.titleEn || '—' }}</p><p>繁体简介：{{ form.descriptionTw || '—' }}</p><p>英文简介：{{ form.descriptionEn || '—' }}</p></div>            <template v-if="active==='miniprogramServiceEntries' && embeddedService">
              <el-alert v-if="embeddedService==='vehicle'" title="以下配置对应用户点击「在地用车」入口打开的页面内容；与入口图标/标题（上方表单）相互独立。" type="info" :closable="false" show-icon class="banner-note"/>
              <el-alert v-else-if="embeddedService==='business'" title="以下配置对应用户点击「希腊商旅」入口打开的页面内容；与入口图标/标题（上方表单）相互独立。" type="info" :closable="false" show-icon class="banner-note"/>
              <el-alert v-else title="以下配置对应用户点击「出行指南」入口打开的页面内容；与入口图标/标题（上方表单）相互独立。" type="info" :closable="false" show-icon class="banner-note"/>
              <div v-if="embeddedService==='vehicle' && vehicleService" class="embedded-service-config">
                <div slot="header" class="card-heading"><div><span class="eyebrow">VEHICLE SERVICE / CONFIG</span><h2>在地用车内容</h2><p class="admin-muted">配置在地用车页面文案、图片与车型 / 时长 / 人数选项；保存后小程序重新进入页面即生效。</p></div><div class="header-actions"><el-button type="primary" icon="el-icon-check" :loading="busy" @click="saveVehicleService">保存在地用车配置</el-button></div></div>
                <el-alert title="只维护简体：繁体 / 英文缺失时服务端自动回退简体，公开接口仍返回三语字段。保存校验：页面标题 / 副标题 / 页面说明（简体）必填，选项非空且组内排序唯一。小程序界面固定文案不在此维护。" type="info" :closable="false" show-icon class="banner-note"/>
              <el-form label-position="top">
                  <el-tabs v-model="vehicleConfigTab" class="vehicle-config-tabs">
                    <el-tab-pane label="页面内容" name="page">
                  <div class="settings-structured"><h3>基础</h3>
                    <el-form-item label="启用状态"><el-switch v-model="vehicleService.enabled" active-text="启用" inactive-text="停用"/></el-form-item>
                    <el-form-item label="排序"><el-input-number v-model="vehicleService.sort" :min="1"/></el-form-item>
                  </div>
                  <div v-for="field in [{key:'title',label:'页面标题',area:false},{key:'subtitle',label:'副标题',area:false},{key:'description',label:'页面说明',area:true},{key:'note',label:'注意事项',area:true},{key:'disclaimer',label:'免责说明（可选）',area:true}]" :key="field.key" class="settings-structured">
                    <h3>{{ field.label }}</h3>
                    <el-form-item label="简体"><el-input v-if="field.area" v-model="vehicleService[field.key]" type="textarea" :rows="2"/><el-input v-else v-model="vehicleService[field.key]"/></el-form-item>
                  </div>
                  <div class="settings-structured"><h3>服务标签</h3>
                    <el-form-item label="简体（每行一条）"><el-input v-for="(tag,index) in (vehicleService.tags||[])" :key="index" :value="vehicleService.tags[index]" class="vehicle-tag-input" placeholder="标签内容" @input="value=>$set(vehicleService.tags,index,value)"/><small v-if="!(vehicleService.tags||[]).length" class="field-help">暂无标签</small></el-form-item>
                    <div class="form-actions"><el-button plain size="small" icon="el-icon-plus" @click="addVehicleTag">添加一条标签</el-button><el-button v-if="(vehicleService.tags||[]).length" plain size="small" type="danger" icon="el-icon-delete" @click="removeVehicleTag((vehicleService.tags||[]).length-1)">删除最后一条</el-button></div>
                  </div>
                  <div class="settings-structured"><h3>页面图片（可多张）</h3>
                    <div v-for="(image,index) in (vehicleService.images||[])" :key="image+index" class="image-editor"><div class="image-preview"><img :src="assetUrl(image)" :alt="'图片 '+(index+1)"/></div><div class="image-actions"><el-button type="danger" plain size="small" icon="el-icon-delete" @click="vehicleService.images.splice(index,1)">删除图片</el-button></div></div>
                    <el-upload action="#" :show-file-list="false" :http-request="uploadVehicleImage"><el-button icon="el-icon-upload">选择图片上传</el-button></el-upload>
                    <small class="image-guidance">选填 · 建议 1200×900 px（4:3 通用横图）；当前小程序用车预约页尚未展示这组配图，暂不按前台容器裁切。若后续增加展示，请再按实际图片框比例调整。支持 PNG / JPG / WebP，单张最大 6MB。</small>
                  </div>
                    </el-tab-pane>
                    <el-tab-pane label="预约表单" name="form">
                  <div class="settings-structured"><h3>表单文案（简体；留空则由小程序使用本地文案）</h3>
                    <div v-for="field in [{key:'title',label:'表单标题'},{key:'tip',label:'表单提示'},{key:'dateLabel',label:'日期标签'},{key:'durationLabel',label:'时长标签'},{key:'vehicleLabel',label:'车型标签'},{key:'peopleLabel',label:'人数标签'},{key:'routeLabel',label:'路线标签'},{key:'contactLabel',label:'联系方式标签'},{key:'submitLabel',label:'提交按钮文案'},{key:'routePlaceholder',label:'路线输入提示'},{key:'phonePlaceholder',label:'手机输入提示'},{key:'wechatPlaceholder',label:'微信输入提示'}]" :key="field.key" class="vehicle-form-field">
                      <el-form-item :label="field.label"><el-input v-model="vehicleService.form[field.key]"/></el-form-item>
                    </div>
                  </div>
                  <div class="settings-structured"><h3>表单开关与日期范围</h3>
                    <div class="vehicle-option-meta">
                      <el-form-item label="显示手机"><el-switch v-model="vehicleService.form.contactPhone"/></el-form-item>
                      <el-form-item label="显示微信"><el-switch v-model="vehicleService.form.contactWechat"/></el-form-item>
                      <el-form-item label="路线必填"><el-switch v-model="vehicleService.form.routeRequired"/></el-form-item>
                    </div>
                    <div class="vehicle-option-meta">
                      <el-form-item label="开始日期（today 或 YYYY-MM-DD）"><el-input v-model="vehicleService.form.dateStart" placeholder="today"/></el-form-item>
                      <el-form-item label="结束日期（可留空）"><el-input v-model="vehicleService.form.dateEnd" placeholder="YYYY-MM-DD"/></el-form-item>
                    </div>
                  </div>
                    </el-tab-pane>
                    <el-tab-pane label="车型与服务选项" name="options">
                  <div v-for="group in vehicleOptionGroups" :key="group.key" class="settings-structured">
                    <h3>{{ group.label }}选项</h3>
                    <div v-for="(option,index) in vehicleOption(group.key)" :key="index" class="array-entry">
                      <div class="array-entry-head"><b>{{ group.label }} {{ index+1 }}</b><span><el-button type="text" :disabled="index===0" @click="moveVehicleOption(group.key,index,-1)">上移</el-button><el-button type="text" :disabled="index===vehicleOption(group.key).length-1" @click="moveVehicleOption(group.key,index,1)">下移</el-button><el-button type="text" class="danger-text" @click="removeVehicleOption(group.key,index)">移除</el-button></span></div>
                      <el-form-item label="名称（简体）"><el-input v-model="option.label"/></el-form-item>
                      <div class="vehicle-option-meta"><el-form-item label="排序"><el-input-number v-model="option.sort" :min="1"/></el-form-item><el-form-item label="启用"><el-switch v-model="option.enabled"/></el-form-item><el-form-item label="稳定 ID（回传枚举值，只读）"><el-input v-model="option.id" readonly class="readonly-id-input"/></el-form-item></div>
                    </div>
                    <el-button plain icon="el-icon-plus" @click="addVehicleOption(group.key)">添加{{ group.label }}选项</el-button>
                  </div>
                    </el-tab-pane>
                  </el-tabs>
                </el-form>
                
              </div>
              <div v-else-if="embeddedService==='business' && businessService" class="embedded-service-config">
                <div slot="header" class="card-heading"><div><span class="eyebrow">BUSINESS SERVICE / CONFIG</span><h2>希腊商旅配置</h2><p class="admin-muted">配置小程序「希腊商旅」页头部文案、标签与咨询表单选项；保存后小程序重新进入页面即生效。</p></div><div class="header-actions"><el-button type="primary" icon="el-icon-check" :loading="busy" @click="saveBusinessService">保存配置</el-button></div></div>
                <el-alert title="只维护简体：繁体 / 英文缺失时服务端自动回退简体，公开接口仍返回三语字段。保存校验：页面标题 / 副标题 / 页面说明（简体）必填，四组选项非空且组内排序唯一。表单文案留空时小程序使用本地默认文案。" type="info" :closable="false" show-icon class="banner-note"/>
                <el-form label-position="top">
                  <el-tabs v-model="businessConfigTab">
                    <el-tab-pane label="页面内容" name="page">
                      <div class="settings-structured"><h3>基础</h3>
                        <el-form-item label="启用状态"><el-switch v-model="businessService.enabled" active-text="启用" inactive-text="停用"/></el-form-item>
                      </div>
                      <div v-for="field in [{key:'kicker',label:'眉标（英文小字）',area:false},{key:'title',label:'页面标题',area:false},{key:'subtitle',label:'副标题',area:false},{key:'description',label:'页面说明',area:true},{key:'note',label:'注意事项',area:true},{key:'disclaimer',label:'免责说明（可选）',area:true}]" :key="field.key" class="settings-structured">
                        <h3>{{ field.label }}</h3>
                        <el-form-item label="简体"><el-input v-if="field.area" v-model="businessService[field.key]" type="textarea" :rows="2"/><el-input v-else v-model="businessService[field.key]"/></el-form-item>
                      </div>
                      <div class="settings-structured"><h3>服务标签</h3>
                        <el-form-item label="简体（每行一条）"><el-input v-for="(tag,index) in (businessService.tags||[])" :key="index" :value="businessService.tags[index]" class="vehicle-tag-input" placeholder="标签内容" @input="value=>$set(businessService.tags,index,value)"/><small v-if="!(businessService.tags||[]).length" class="field-help">暂无标签</small></el-form-item>
                        <div class="form-actions"><el-button plain size="small" icon="el-icon-plus" @click="addBusinessTag">添加一条标签</el-button><el-button v-if="(businessService.tags||[]).length" plain size="small" type="danger" icon="el-icon-delete" @click="removeBusinessTag((businessService.tags||[]).length-1)">删除最后一条</el-button></div>
                      </div>
                      <div class="settings-structured"><h3>页面图片（可多张）</h3>
                        <div v-for="(image,index) in (businessService.images||[])" :key="image+index" class="image-editor"><div class="image-preview"><img :src="assetUrl(image)" :alt="'图片 '+(index+1)"/></div><div class="image-actions"><el-button type="danger" plain size="small" icon="el-icon-delete" @click="businessService.images.splice(index,1)">删除图片</el-button></div></div>
                        <el-upload action="#" :show-file-list="false" :http-request="uploadBusinessImage"><el-button icon="el-icon-upload">选择图片上传</el-button></el-upload>
                        <small class="image-guidance">选填 · 支持 PNG / JPG / WebP，单张最大 6MB。</small>
                      </div>
                    </el-tab-pane>
                    <el-tab-pane label="咨询表单" name="form">
                      <div class="settings-structured"><h3>表单文案（简体；留空则由小程序使用本地文案）</h3>
                        <div v-for="field in [{key:'cardTitle',label:'表单标题'},{key:'cardTip',label:'表单提示'},{key:'cycleLabel',label:'往返周期标签'},{key:'durationLabel',label:'陪同时长标签'},{key:'languageLabel',label:'语言需求标签'},{key:'industryLabel',label:'行业与需求标签'},{key:'industryPlaceholder',label:'需求输入提示'},{key:'industryRequired',label:'必填提示'},{key:'peopleLabel',label:'随行人数标签'},{key:'contactLabel',label:'联系方式标签'},{key:'wechatLabel',label:'微信选项文案'},{key:'phoneLabel',label:'手机选项文案'},{key:'phonePlaceholder',label:'手机输入提示'},{key:'wechatPlaceholder',label:'微信输入提示'},{key:'submitLabel',label:'提交按钮文案'}]" :key="field.key" class="vehicle-form-field">
                          <el-form-item :label="field.label"><el-input v-model="businessService.form[field.key]"/></el-form-item>
                        </div>
                      </div>
                    </el-tab-pane>
                    <el-tab-pane label="表单选项" name="options">
                      <div v-for="group in businessOptionGroups" :key="group.key" class="settings-structured">
                        <h3>{{ group.label }}选项</h3>
                        <div v-for="(option,index) in businessOption(group.key)" :key="index" class="array-entry">
                          <div class="array-entry-head"><b>{{ group.label }} {{ index+1 }}</b><span><el-button type="text" :disabled="index===0" @click="moveBusinessOption(group.key,index,-1)">上移</el-button><el-button type="text" :disabled="index===businessOption(group.key).length-1" @click="moveBusinessOption(group.key,index,1)">下移</el-button><el-button type="text" class="danger-text" @click="removeBusinessOption(group.key,index)">移除</el-button></span></div>
                          <el-form-item label="名称（简体）"><el-input v-model="option.label"/></el-form-item>
                          <div class="vehicle-option-meta"><el-form-item label="排序"><el-input-number v-model="option.sort" :min="1"/></el-form-item><el-form-item label="启用"><el-switch v-model="option.enabled"/></el-form-item><el-form-item label="稳定 ID（回传枚举值，只读）"><el-input v-model="option.id" readonly class="readonly-id-input"/></el-form-item></div>
                        </div>
                        <el-button plain icon="el-icon-plus" @click="addBusinessOption(group.key)">添加{{ group.label }}选项</el-button>
                      </div>
                    </el-tab-pane>
                  </el-tabs>
                </el-form>
                
              </div>
              <div v-else-if="embeddedService==='travel-guide' && travelGuide" class="embedded-service-config">
                <div slot="header" class="card-heading"><div><span class="eyebrow">TRAVEL GUIDE / CONFIG</span><h2>出行指南内容</h2><p class="admin-muted">维护出行指南正文与文档；本页任一保存按钮均会一并保存入口资料、正文及文档配置。</p></div><div class="header-actions"><el-button type="primary" icon="el-icon-check" :loading="busy" @click="saveTravelGuide">保存配置</el-button></div></div>
                <el-alert title="本面板维护简体；已有繁体 / 英文会保留，不会随简体修改自动更新，缺失时才回退简体。分组最多 6 个、每组最多 8 张卡片、每卡最多 12 条要点；页面、分组及卡片的简体标题必填。" type="info" :closable="false" show-icon class="banner-note"/>
                <el-form label-position="top">
                  <div class="settings-structured"><h3>基础</h3>
                    <el-form-item label="启用状态"><el-switch v-model="travelGuide.enabled" active-text="启用" inactive-text="停用"/></el-form-item>
                    <el-form-item label="页面标题（简体）"><el-input v-model="travelGuide.title"/></el-form-item>
                    <el-form-item label="页面副标题（简体）"><el-input v-model="travelGuide.subtitle"/></el-form-item>
                    <el-form-item label="眉标（英文小字，可选）"><el-input v-model="travelGuide.kicker"/></el-form-item>
                  </div>
                  <div v-for="(section,sIndex) in travelGuide.sections" :key="section.key" class="settings-structured travel-guide-section">
                    <h3>分组 {{ sIndex+1 }}：{{ section.title || '（未命名）' }}<span class="header-float-actions"><el-button type="text" :disabled="sIndex===0" @click="moveTravelSection(sIndex,-1)">上移</el-button><el-button type="text" :disabled="sIndex===travelGuide.sections.length-1" @click="moveTravelSection(sIndex,1)">下移</el-button><el-button type="text" class="danger-text" @click="removeTravelSection(sIndex)">删除分组</el-button></span></h3>
                    <div class="vehicle-option-meta">
                      <el-form-item label="组名（简体）"><el-input v-model="section.title"/></el-form-item>
                      <el-form-item label="眉标（可选）"><el-input v-model="section.kicker"/></el-form-item>
                    </div>
                    <el-form-item label="分组导语（简体）"><el-input v-model="section.intro" type="textarea" :rows="2"/></el-form-item>
                    <div v-for="(card,cIndex) in section.cards" :key="card.key" class="array-entry">
                      <div class="array-entry-head"><b>卡片 {{ cIndex+1 }}：{{ card.title || '（未命名）' }}</b><span><el-button type="text" :disabled="cIndex===0" @click="moveTravelCard(sIndex,cIndex,-1)">上移</el-button><el-button type="text" :disabled="cIndex===section.cards.length-1" @click="moveTravelCard(sIndex,cIndex,1)">下移</el-button><el-button type="text" class="danger-text" @click="removeTravelCard(sIndex,cIndex)">删除卡片</el-button></span></div>
                      <div class="vehicle-option-meta">
                        <el-form-item label="角标字（如 签/箱，≤4 字）"><el-input v-model="card.mark"/></el-form-item>
                        <el-form-item label="资料来源（可选）"><el-input v-model="card.source"/></el-form-item>
                      </div>
                      <el-form-item label="卡片标题（简体）"><el-input v-model="card.title"/></el-form-item>
                      <el-form-item label="卡片描述（简体）"><el-input v-model="card.desc" type="textarea" :rows="2"/></el-form-item>
                      <el-form-item label="要点（简体，每行一条）">
                        <el-input v-for="(point,pIndex) in (card.points||[])" :key="pIndex" :value="card.points[pIndex]" class="vehicle-tag-input" placeholder="要点内容" @input="value=>$set(card.points,pIndex,value)"/>
                        <div class="form-actions"><el-button plain size="small" icon="el-icon-plus" @click="addTravelPoint(card)">添加要点</el-button><el-button v-if="(card.points||[]).length" plain size="small" type="danger" icon="el-icon-delete" @click="removeTravelPoint(card,(card.points||[]).length-1)">删除最后一条</el-button></div>
                      </el-form-item>
                      <el-form-item label="在线阅读文档（小程序卡片入口）">
                        <div class="travel-doc-inline">
                          <el-input v-model="travelGuide.docs[card.key]" placeholder="上传后自动填入，也可粘贴 /docs/xxx.pdf 或 https 链接" class="travel-doc-inline-input"/>
                          <el-upload action="#" :show-file-list="false" :http-request="req=>uploadTravelDoc(req,card.key)" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx"><el-button plain size="small" icon="el-icon-upload">上传文档</el-button></el-upload>
                          <el-button v-if="travelGuide.docs[card.key]" type="danger" plain size="small" icon="el-icon-delete" @click="clearTravelDoc(card.key)">清除</el-button>
                        </div>
                        <small class="field-help">{{ travelGuide.docs[card.key] ? '已配置：小程序该卡片将出现「在线阅读」入口。修改后请点「保存配置」。' : '未配置：小程序该卡片不显示「在线阅读」入口。支持 PDF / Word / Excel / PPT，≤20MB。' }}</small>
                      </el-form-item>
                    </div>
                    <el-button plain icon="el-icon-plus" @click="addTravelCard(section)">添加卡片</el-button>
                  </div>
                  <div class="settings-structured"><el-button plain icon="el-icon-plus" @click="addTravelSection">添加分组</el-button></div>
                  <div class="settings-structured travel-guide-docs"><h3>已上传文档库与配置总览</h3>
                    <el-alert title="每张卡片的「在线阅读文档」就在上方卡片编辑区里直接上传，保存后小程序对应卡片出现入口。这里只列出已上传文件与全部卡片的配置状态，方便核对。" type="info" :closable="false" show-icon class="banner-note"/>
                    <div v-if="(travelDocFiles||[]).length" class="travel-doc-library"><h4>已上传文档库</h4>
                      <div v-for="file in travelDocFiles" :key="file.url" class="travel-doc-item"><span class="travel-doc-name">{{ file.name }}</span><el-button type="text" @click="applyTravelDocLibrary(file.url)">应用到选中卡片</el-button></div>
                    </div>
                    <small v-else class="field-help">暂无本面板上传的文档；在上方卡片里上传后自动列入。</small>
                    <el-form-item v-if="travelGuideCardList().length" label="选中卡片（用于文档库批量应用）" style="max-width:420px">
                      <el-select v-model="travelDocSelectedKey" placeholder="选择要配置的卡片">
                        <el-option v-for="card in travelGuideCardList()" :key="card.key" :label="(card.mark ? card.mark + ' · ' : '') + (card.title || card.key)" :value="card.key"/>
                      </el-select>
                    </el-form-item>
                    <div class="travel-doc-map">
                      <div v-for="card in travelGuideCardList()" :key="card.key" class="travel-doc-map-row"><span class="travel-doc-key">{{ card.mark ? card.mark + ' ' : '' }}{{ card.title || card.key }}<small>（{{ card.key }}）</small></span><span :class="travelGuide.docs[card.key] ? 'travel-doc-set' : 'travel-doc-unset'">{{ travelGuide.docs[card.key] ? travelGuide.docs[card.key] : '未配置' }}</span></div>
                    </div>
                    <small class="image-guidance">卡片 key 与上方分组内卡片一一对应（visa / packing / outfit / food / photo / athens / mythology / destinations 等）；新增卡片后此处自动同步。</small>
                  </div>
                </el-form>
                
              </div>
              <div v-else-if="embeddedService" class="embedded-service-config"><el-empty :description="embeddedLoadingLabel"/></div>
            </template>
<el-alert v-if="jsonError" :title="jsonError" type="error" :closable="false" show-icon/><div class="form-actions"><el-button plain :disabled="busy||aiTranslating" @click="closeEditor">取消</el-button><el-button v-if="active==='audioTracks'&&recordEditorTab==='content'" icon="el-icon-magic-stick" :loading="aiTranslating" :disabled="!localAiEnabled || busy" :title="localAiEnabled ? '根据简体标题和简介生成繁体及英文内容' : 'AI 翻译未启用，请检查服务端配置'" @click="translateAudioTrack">自动翻译</el-button><el-button v-if="active==='destinations'" icon="el-icon-magic-stick" :loading="aiTranslating" :disabled="!localAiEnabled || busy" :title="localAiEnabled ? '根据简体名称生成英文名称' : 'AI 翻译未启用，请检查服务端配置'" @click="translateDestination">自动翻译</el-button><el-button v-if="translatableFieldGroups[active]" icon="el-icon-magic-stick" :loading="aiTranslating" :disabled="!localAiEnabled || busy" :title="localAiEnabled ? '根据简体内容生成繁体和英文翻译' : 'AI 翻译未启用，请检查服务端配置'" @click="translateRecordFields">{{ active==='guideVideos' ? '一键翻译' : '自动翻译' }}</el-button><el-button class="save-continue" type="primary" plain :loading="busy" :disabled="publicationChecking||aiFilling||aiTranslating" @click="saveEditor(true)">保存并继续编辑</el-button><el-button class="save-return" type="primary" icon="el-icon-check" :loading="busy" :disabled="publicationChecking||aiFilling||aiTranslating" @click="saveEditor(false)">保存并返回</el-button></div></el-form>
            </el-card>
          </section>
        </main>
      </el-container>
      <el-dialog title="店铺与服务配置" :visible.sync="shopProfileVisible" width="min(680px, calc(100vw - 32px))" :close-on-click-modal="false">
        <el-form label-position="top" :model="shopProfileForm">
          <el-form-item label="店铺名称"><el-input v-model="shopProfileForm.name" :maxlength="120"/></el-form-item>
          <el-form-item label="店铺 Logo"><div v-if="shopProfileForm.logo" class="image-preview"><img :src="assetUrl(shopProfileForm.logo)" alt="店铺 Logo"/></div><el-upload action="#" :show-file-list="false" :http-request="uploadShopLogo"><el-button :disabled="busy">上传 Logo</el-button></el-upload><el-input v-model="shopProfileForm.logo" placeholder="HTTPS 图片链接或本地上传路径"/></el-form-item>
          <el-form-item label="公告"><el-input v-model="shopProfileForm.announcement" type="textarea" :maxlength="500"/></el-form-item>
          <el-form-item label="展示关注数"><el-input-number v-model="shopProfileForm.followerCount" :min="0" :max="1000000000" :precision="0"/></el-form-item>
          <el-form-item label="客服电话"><el-input v-model="shopProfileForm.servicePhone" :maxlength="40"/></el-form-item>
          <el-form-item label="客服微信"><el-input v-model="shopProfileForm.serviceWechat" :maxlength="80"/></el-form-item>
          <el-form-item v-for="(_,index) in shopProfileForm.promises" :key="index" :label="'服务承诺 '+(index+1)"><el-input v-model="shopProfileForm.promises[index]" :maxlength="100"/></el-form-item>
          <el-form-item label="配送名称"><el-input v-model="shopProfileForm.shippingLabel" :maxlength="80"/></el-form-item>
          <el-form-item label="发货说明"><el-input v-model="shopProfileForm.shippingNote" :maxlength="200"/></el-form-item>
          <el-form-item label="快递免运费"><el-switch v-model="shopProfileForm.freeShipping"/></el-form-item>
          <el-form-item label="固定运费（元，关闭免邮时收取）"><el-input-number v-model="shopProfileForm.shippingFeeCny" :min="0" :max="1000000" :precision="2"/></el-form-item>
        </el-form>
        <span slot="footer"><el-button :disabled="busy" @click="shopProfileVisible=false">取消</el-button><el-button type="primary" :loading="busy" @click="saveShopProfile">保存店铺配置</el-button></span>
      </el-dialog>
      <el-dialog title="后台入口指南" :visible.sync="guideVisible" width="min(1280px, calc(100vw - 32px))" top="4vh" custom-class="admin-entry-guide">
        <div class="entry-guide-intro"><span class="eyebrow">MINI PROGRAM CONTENT MAP</span><p>按小程序里的展示位置找后台板块。点击「进入编辑」会打开对应列表；音频入口会自动筛选类别。</p></div>
        <div class="entry-guide-groups">
          <section v-for="group in guideGroups" :key="group.title" class="entry-guide-group">
            <h3>{{ group.title }}</h3>
            <div class="entry-guide-card-row">
              <article v-for="entry in group.items" :key="entry.title" class="entry-guide-card">
                <div class="entry-guide-card-head"><strong>{{ entry.title }}</strong><el-tag size="mini" effect="plain">{{ entry.menuLabel }}</el-tag></div>
                <p><b>小程序位置</b>{{ entry.location }}</p>
                <p class="entry-guide-desc">{{ entry.description }}</p>
                <el-button type="primary" plain size="small" icon="el-icon-right" @click="openGuideEntry(entry)">进入编辑</el-button>
              </article>
            </div>
          </section>
        </div>
        <span slot="footer"><el-button @click="guideVisible=false">关闭说明</el-button></span>
      </el-dialog>
      <el-dialog title="操作指南 · 新增与关联链路" :visible.sync="workflowGuideVisible" width="min(1180px, calc(100vw - 32px))" top="4vh" custom-class="admin-workflow-guide">
        <div class="entry-guide-intro"><span class="eyebrow">STEP BY STEP WORKFLOWS</span><p>每个板块从零到在小程序展示的完整操作顺序。先建上游数据，再建下游关联，顺序错了会导致内容不出现在小程序。</p></div>
        <el-collapse v-model="workflowOpenSections" class="workflow-guide-collapse">
          <el-collapse-item v-for="flow in workflowGuide" :key="flow.title" :name="flow.title">
            <template slot="title"><span class="workflow-guide-flow-title"><b>{{ flow.title }}</b><small>{{ flow.goal }}</small></span></template>
            <ol class="workflow-guide-steps">
              <li v-for="(step,index) in flow.steps" :key="index" class="workflow-guide-step">
                <span class="workflow-step-no">{{ index+1 }}</span>
                <div class="workflow-step-body">
                  <strong>{{ step.action }}</strong>
                  <small v-if="step.where" class="workflow-step-where"><i class="el-icon-location-outline"></i>{{ step.where }}</small>
                  <p v-if="step.detail">{{ step.detail }}</p>
                </div>
              </li>
            </ol>
            <el-alert v-if="flow.notice" :title="flow.notice" type="warning" :closable="false" show-icon class="workflow-guide-notice"/>
          </el-collapse-item>
        </el-collapse>
        <span slot="footer"><el-button @click="workflowGuideVisible=false">关闭指南</el-button></span>
      </el-dialog>

      <el-dialog title="调整用户会员等级" :visible.sync="membershipDialogVisible" width="520px" custom-class="membership-edit-dialog" :close-on-click-modal="false">
        <p v-if="membershipEditingUser" class="admin-muted">{{ membershipEditingUser.nickname || '小程序用户' }} · {{ membershipEditingUser.phoneFull || '未绑定手机号' }}</p>
        <el-alert title="后台等级调整不会创建或修改支付订单。选择「按订单计算」会清除后台调整并恢复根据已支付订单判定的会员权益。" type="info" :closable="false" show-icon class="banner-note" />
        <el-form label-position="top" class="membership-edit-form">
          <el-form-item label="会员等级"><el-select v-model="membershipForm.type" @change="handleMembershipTypeChange"><el-option label="按订单计算" value="auto"/><el-option label="普通用户" value="none"/><el-option label="年会员" value="annualMembership"/></el-select></el-form-item>
          <el-form-item v-if="membershipForm.type==='annualMembership'" label="年会员到期日"><el-date-picker v-model="membershipForm.expiresAt" type="date" value-format="yyyy-MM-dd" placeholder="选择到期日期"/></el-form-item>
          <small v-if="membershipForm.type==='none' && membershipEditingUser && membershipEditingUser.member" class="field-help">保存后会立即按普通用户计算访问权限；历史支付订单仍保留，可选择「按订单计算」恢复。</small>
        </el-form>
        <span slot="footer"><el-button @click="membershipDialogVisible=false">取消</el-button><el-button type="primary" :loading="membershipSaving" @click="saveMembershipOverride">保存会员等级</el-button></span>
      </el-dialog>
      <el-dialog title="请确认" :visible.sync="confirmVisible" width="420px" custom-class="admin-confirm-dialog" :before-close="()=>resolveConfirm(false)"><div class="admin-confirm-text">{{ confirmText }}</div><span slot="footer"><el-button @click="resolveConfirm(false)">取消</el-button><el-button type="danger" @click="resolveConfirm(true)">确认</el-button></span></el-dialog>
      <el-dialog title="小程序预约详情" :visible.sync="bookingDetailVisible" width="min(700px, calc(100vw - 32px))" custom-class="mini-booking-detail-dialog">
        <el-form v-if="bookingDetail" label-position="top" class="mini-booking-detail-form">
          <el-row :gutter="16">
            <el-col :xs="24" :sm="12"><el-form-item label="预约类型"><span>{{ filterOptionLabel('leadType', bookingDetail.leadType) }}</span></el-form-item></el-col>
            <el-col :xs="24" :sm="12"><el-form-item label="提交时间"><span>{{ dateTime(bookingDetail.createdAt) }}</span></el-form-item></el-col>
            <el-col :xs="24" :sm="12"><el-form-item label="预约日期 / 时段"><span>{{ bookingDateLabel(bookingDetail.bookingDate) }}</span></el-form-item></el-col>
            <el-col :xs="24" :sm="12"><el-form-item label="目的地"><span>{{ displayValue(bookingDetail.destination) }}</span></el-form-item></el-col>
            <el-col :xs="24" :sm="12"><el-form-item label="服务时长"><span>{{ displayValue(bookingDetail.duration) }}</span></el-form-item></el-col>
            <el-col :xs="24" :sm="12"><el-form-item label="出行人数"><span>{{ displayValue(bookingDetail.travelers) }}</span></el-form-item></el-col>
            <el-col :xs="24" :sm="12"><el-form-item label="联系方式"><span>{{ bookingContactTypeLabel(bookingDetail.contactType) }} · {{ displayValue(bookingDetail.contact) }}</span></el-form-item></el-col>
            <el-col v-if="bookingDetail.vehicleType" :xs="24" :sm="12"><el-form-item label="意向车型"><span>{{ displayValue(bookingDetail.vehicleType) }}</span></el-form-item></el-col>
            <el-col v-if="bookingDetail.businessCycle" :xs="24" :sm="12"><el-form-item label="商务周期"><span>{{ displayValue(bookingDetail.businessCycle) }}</span></el-form-item></el-col>
            <el-col v-if="bookingDetail.languageNeeds" :xs="24" :sm="12"><el-form-item label="语言需求"><span>{{ displayValue(bookingDetail.languageNeeds) }}</span></el-form-item></el-col>
            <el-col v-if="bookingDetail.industryNeeds" :span="24"><el-form-item label="行业需求"><span>{{ displayValue(bookingDetail.industryNeeds) }}</span></el-form-item></el-col>
            <el-col v-if="bookingDetail.clientName" :xs="24" :sm="12"><el-form-item label="客户称呼"><span>{{ displayValue(bookingDetail.clientName) }}</span></el-form-item></el-col>
            <el-col v-if="bookingDetail.childAge" :xs="24" :sm="12"><el-form-item label="随行儿童年龄"><span>{{ displayValue(bookingDetail.childAge) }}</span></el-form-item></el-col>
            <el-col v-if="bookingDetail.carDistance" :xs="24" :sm="12"><el-form-item label="单日车程"><span>{{ displayValue(bookingDetail.carDistance) }}</span></el-form-item></el-col>
            <el-col v-if="bookingDetail.budget" :xs="24" :sm="12"><el-form-item label="预算"><span>{{ displayValue(bookingDetail.budget) }}</span></el-form-item></el-col>
            <el-col v-if="bookingDetail.themes && bookingDetail.themes.length" :span="24"><el-form-item label="行程主题"><span>{{ displayValue(bookingDetail.themes) }}</span></el-form-item></el-col>
            <el-col :span="24"><el-form-item label="服务需求"><div class="mini-booking-requirements">{{ displayValue(bookingDetail.route) }}</div></el-form-item></el-col>
            <el-col :span="24"><el-form-item label="跟进状态"><span>{{ statusLabel(bookingDetail.status || 'new') }}</span></el-form-item></el-col>
          </el-row>
        </el-form>
        <span slot="footer"><el-button @click="bookingDetailVisible=false">关闭</el-button><el-button type="primary" @click="editMiniProgramBooking">编辑预约</el-button></span>
      </el-dialog>
      <el-backtop :right="24" :bottom="24"/>
    </el-container>
  </div>
</template>

<script>
import { adminAssetUrl } from './asset-url.mjs'
import VisitorGuideEditor from './VisitorGuideEditor.vue'
import ShopSkuEditor from './ShopSkuEditor.vue'
import { attractionEditorFieldGroups, attractionFieldGroup, matchesAttractionAudio } from './visitor-guide-editor.mjs'
import { clearRecents, describeMenu, pushRecent, readRecents, writeRecents } from './recents.mjs'
import { bookingContactTypeLabel as formatBookingContactType, bookingDateValue, isBookingDateOnly, normalizeMiniProgramBooking, miniProgramBookingPayload } from './booking-fields.mjs'
const TOKEN = 'sy-greece-admin-token'
const ACTIVE_MENU = 'sy-greece-admin-menu'
const RECENTS_COLLAPSED_KEY = 'sy-greece-admin-recents-collapsed'
const groups = [
  { label:'共同数据', items:[['overview','总览','el-icon-s-data'],['workTickets','工单','el-icon-tickets'],['countries','国家管理','el-icon-map-location'],['guides','导游管理','el-icon-user'],['leads','咨询 CRM','el-icon-chat-line-round'],['guideBookings','导游预约','el-icon-date']] },
  { label:'路线与目的地', items:[['routes','路线管理','el-icon-document'],['cities','城市与价格','el-icon-location-outline'],['miniProgramCommerce','历史商品（已停售）','el-icon-s-goods'],['destinationTypes','目的地分类','el-icon-collection-tag'],['destinations','目的地','el-icon-map-location'],['attractions','景点管理','el-icon-school'],['sampleItineraries','甄选路线','el-icon-guide']] },
  { label:'网站管理', items:[['homeBanners','首页 Banner','el-icon-picture'],['settings','站点配置','el-icon-setting'],['attractionDetailPage','景点详情配置','el-icon-document']] },
  { label:'语音与文史', items:[['audioRoutes','路线导览','el-icon-location-information'],['audioTracks','导览音频 / 文史节目','el-icon-headset'],['audioAlbums','希腊文史专辑','el-icon-collection'],['heritageGuideBanners','古迹讲解 Banner','el-icon-picture-outline']] },
  { label:'开发配置', items:[['guideVideoAlbums','人文影集专辑','el-icon-collection-video'],['guideVideos','攻略视频','el-icon-video-camera']] },
  { label:'商品与售卖', items:[['shopProducts','商品管理','el-icon-s-goods'],['shopOrders','商品订单','el-icon-s-order'],['shopCategories','商品分类','el-icon-collection-tag']] },
  { label:'小程序管理', items:[['membershipSettings','会员等级','el-icon-user'],['miniProgramBookings','小程序预约','el-icon-mobile-phone'],['miniprogramBanners','小程序 Banner','el-icon-picture-outline'],['miniprogramServiceEntries','首页服务入口','el-icon-menu'],['shareCards','小程序分享设置','el-icon-share'],['miniprogramUsers','小程序用户','el-icon-user'],['miniprogramOrders','订单管理','el-icon-s-finance'],['miniprogramTrips','小程序行程','el-icon-map-location'],['customTrips','定制行程订单','el-icon-link'],['miniprogramTravelers','出行人资料','el-icon-user-solid'],['miniprogramDocuments','签证资料','el-icon-document'],['miniprogramCoupons','优惠券','el-icon-s-ticket']], sections:[
    {index:'小程序展示与会员',label:'展示与会员',items:[['membershipSettings','会员等级','el-icon-user'],['miniprogramBanners','小程序 Banner','el-icon-picture-outline'],['miniprogramServiceEntries','首页服务入口','el-icon-menu'],['shareCards','小程序分享设置','el-icon-share']]},
    {index:'小程序用户与订单',label:'用户与订单',items:[['miniProgramBookings','小程序预约','el-icon-mobile-phone'],['miniprogramUsers','小程序用户','el-icon-user'],['miniprogramOrders','订单管理','el-icon-s-finance'],['miniprogramCoupons','优惠券','el-icon-s-ticket']]},
    {index:'小程序行程与资料',label:'行程与资料',items:[['miniprogramTrips','小程序行程','el-icon-map-location'],['customTrips','定制行程订单','el-icon-link'],['miniprogramTravelers','出行人资料','el-icon-user-solid'],['miniprogramDocuments','签证资料','el-icon-document']]}
  ] },
]
const MENU_IDS = new Set(groups.flatMap(group=>group.items).map(item=>item[0]))
const emptyData = { audioRoutes:[],audioTracks:[],audioAlbums:[],routes:[],destinations:[],cities:[],attractions:[],sampleItineraries:[],customTrips:[],leads:[],guides:[],countries:[],destinationTypes:[],guideBookings:[],miniProgramBookings:[],miniprogramUsers:[],miniprogramOrders:[],miniprogramTravelers:[],miniprogramDocuments:[],miniprogramCoupons:[],homeBanners:[],miniprogramBanners:[],miniprogramServiceEntries:[],heritageGuideBanners:[],guideVideos:[],guideVideoAlbums:[],shareCards:[],workTickets:[],shopProducts:[],shopCategories:[],settings:{} }
const routes = { audioRoutes:'/admin/audioRoutes',audioTracks:'/admin/audioTracks',audioAlbums:'/admin/audioAlbums',stats:'/admin/stats',routes:'/admin/routes',destinations:'/admin/destinations',cities:'/admin/cities',attractions:'/admin/attractions',sampleItineraries:'/admin/sampleItineraries',customTrips:'/admin/customTrips',leads:'/admin/leads',guideBookings:'/admin/guide-bookings',miniProgramBookings:'/admin/miniprogram-bookings',settings:'/admin/settings',attractionDetailPage:'/admin/attraction-detail-page',miniprogramUsers:'/admin/miniprogram-users',miniprogramOrders:'/admin/miniprogram-orders',miniprogramTravelers:'/admin/miniprogram-travelers',miniprogramDocuments:'/admin/miniprogram-documents',miniprogramCoupons:'/admin/miniprogram-coupons',countries:'/admin/countries',guides:'/admin/guides',destinationTypes:'/admin/destinationCategories',homeBanners:'/admin/home-banners',miniprogramBanners:'/admin/miniprogram-home-banners',miniprogramServiceEntries:'/admin/miniprogram-service-entries',heritageGuideBanners:'/admin/heritage-guide-banners',guideVideos:'/admin/guideVideos',guideVideoAlbums:'/admin/guideVideoAlbums',shareCards:'/admin/share-cards',workTickets:'/admin/work-tickets',shopProducts:'/admin/shop-products',shopCategories:'/admin/shop-categories' }
const detailLocales = [{key:'zh',label:'简体'},{key:'tw',label:'繁体'},{key:'en',label:'英文'}]
const vehicleOptionGroups = [{key:'vehicle',label:'车型'},{key:'duration',label:'时长'},{key:'people',label:'人数'}]
const detailSectionKeys = [{key:'overview',label:'概览'},{key:'visitor',label:'参观指南'},{key:'highlights',label:'必看亮点'},{key:'audioHow',label:'语音导览使用指南'},{key:'route',label:'路线导览',hiddenToggle:true},{key:'online',label:'专业介绍',hiddenToggle:true},{key:'expert',label:'游览攻略',hiddenToggle:true}]
const detailVisitorKeys = [{key:'hours',label:'开放时间'},{key:'tickets',label:'门票与预约'},{key:'transport',label:'交通方式'},{key:'map',label:'地图'},{key:'faq',label:'FAQ'}]
const detailExhibitFields = [{key:'name',label:'标题',keys:{zh:'name',tw:'nameTw',en:'nameEn'}},{key:'description',label:'描述',keys:{zh:'description',tw:'descriptionTw',en:'descriptionEn'}}]
const detailHighlightFields = [{key:'name',label:'标题',keys:{zh:'name',tw:'nameTw',en:'nameEn'}},{key:'desc',label:'描述',keys:{zh:'desc',tw:'descTw',en:'descEn'}}]
const detailRouteFields = [{key:'title',label:'标题',keys:{zh:'title',tw:'titleTw',en:'titleEn'}},{key:'description',label:'描述',keys:{zh:'description',tw:'descriptionTw',en:'descriptionEn'}}]
const detailAudioFields = detailRouteFields
// 操作指南：每个内容链路从上游到下游的编号步骤；新增板块链路时同步维护这里。
const workflowGuide = [
  { title: '城市与景点（基础资料）', goal: '所有讲解内容的地基，先建这个', steps: [
    { action: '确认国家与分类已就绪', where: '路线与目的地 → 国家管理 / 目的地分类', detail: '目的地分类只需 3 个固定 key：culture 文明溯源、mountain 山海遗堡、island 爱琴海境；一般无需新增。' },
    { action: '新增城市', where: '路线与目的地 → 城市与价格 → 新增', detail: '填写城市 ID（英文小写，如 aegina）、名称、所属国家；保存后城市即可被景点和目的地引用。' },
    { action: '设置城市讲解价格（可选）', where: '城市列表 → 编辑 → 讲解价格', detail: '历史城市价格仅作参考，城市包已停售；收听统一使用年会员。' },
    { action: '上传城市独立封面图', where: '城市列表 → 编辑 → 城市独立封面图', detail: '一张 1400×900 横图；留空时自动回退到本城市第一个已发布景点主图。' },
    { action: '新增景点并填写资料', where: '路线与目的地 → 景点管理 → 新增景点', detail: '所属城市必选；名称、图片、摘要、亮点、参观信息按需填写；简体必填，繁体/英文可用「自动翻译」生成。' },
    { action: '发布景点', where: '景点列表 → 状态下拉 → 发布', detail: '只有「发布」状态的景点才会出现在小程序与公开接口；未发布的景点不可被目的地关联。' },
  ], notice: '城市与景点是一切的上游：目的地、讲解路线、音频全部引用这里的数据。' },
  { title: '目的地（首页精选目的地）', goal: '让景点出现在小程序首页「精选目的地」', steps: [
    { action: '确认上游：城市已有已发布景点', where: '路线与目的地 → 景点管理', detail: '目的地必须关联至少 1 个已发布景点，否则保存后也不会展示。' },
    { action: '新增目的地', where: '路线与目的地 → 目的地 → 新增目的地', detail: '填写名称、图片、分类。分类必须从下拉选择已启用的 key（culture / mountain / island），不要手填中文名。' },
    { action: '关联城市与景点', where: '目的地列表 → 行内「关联景点」', detail: '第 1 步选城市，第 2 步勾选该城市下要展示的已发布景点，第 3 步保存。' },
    { action: '发布目的地', where: '目的地列表 → 状态下拉 → 发布', detail: '发布 + 关联≥1 个已发布景点，目的地才会出现在首页对应分类下。' },
  ], notice: '分类填错（如填了「海岛」）时该目的地不归属任何分类；可编辑改分类，或删除重建（ID 含空格/中文也能正常删除）。' },
  { title: '讲解路线与路线导览音频', goal: '景点详情页的「路线导览」板块', steps: [
    { action: '确认上游：景点已发布', where: '路线与目的地 → 景点管理', detail: '路线必须挂在已发布景点下。' },
    { action: '新增讲解路线', where: '语音与文史 → 路线导览 → 新增', detail: '填写路线名称、所属景点、路线说明。' },
    { action: '编排讲解点顺序', where: '路线导览 → 编辑 → 讲解点', detail: '从该景点的讲解点中按游览顺序添加；顺序就是小程序里播放的顺序。' },
    { action: '录制并上传路线音频', where: '语音与文史 → 导览音频 / 文史节目（筛选：路线导览）→ 新增', detail: '上传 MP3/M4A，类别选「路线导览」，关联对应路线，保存并发布。' },
  ], notice: '「路线导览」板块的显示 = 有讲解路线且有已发布的路线音频；景点编辑页可勾选隐藏该板块。' },
  { title: '专业介绍音频', goal: '景点详情页的「专业介绍」板块', steps: [
    { action: '新增音频并选择「专业介绍」类别', where: '语音与文史 → 导览音频 / 文史节目（筛选：专业介绍）→ 新增', detail: '上传 MP3/M4A；类别必须选「专业介绍」。' },
    { action: '关联景点', where: '音频编辑页 → 关联景点', detail: '一条音频挂一个景点；多个景点需分别创建。' },
    { action: '设置试听秒数并发布', where: '音频编辑页 → 试听秒数 / 状态', detail: '试听默认 60 秒（1–60 可调）；发布后小程序「专业介绍」列表立即出现。' },
  ], notice: '非年会员可试听；有效年会员可完整收听全部已发布内容。' },
  { title: '游览攻略（音频 + 视频）', goal: '景点详情页的「游览攻略」板块', steps: [
    { action: '新增音频并选择「游览攻略」类别', where: '语音与文史 → 导览音频 / 文史节目（筛选：游览攻略）→ 新增', detail: '上传 MP3/M4A，类别选「游览攻略」，关联景点。' },
    { action: '（可选）配置游览攻略视频', where: '路线与目的地 → 景点管理 → 编辑景点 → 游览攻略页签', detail: '上传视频封面、填写视频地址、总时长与试看秒数；视频是板块的强化内容。' },
    { action: '发布音频', where: '音频列表 → 状态 → 发布', detail: '游览攻略板块当前统一隐藏；发布状态和音频资料保留供维护。' },
  ], notice: '游览攻略与路线导览统一隐藏；音频完整收听仅对有效年会员开放。' },
  { title: '文史知识库专辑', goal: '小程序「文史知识库」的免费预览内容', steps: [
    { action: '新增专辑', where: '语音与文史 → 希腊文史专辑 → 新增', detail: '填写专辑名称、简介、封面。' },
    { action: '新增节目音频并挂到专辑', where: '语音与文史 → 导览音频 / 文史节目 → 新增', detail: '类别按内容选择；在音频编辑页把专辑字段设为对应专辑。' },
    { action: '发布专辑与节目', where: '专辑列表 / 音频列表 → 状态 → 发布', detail: '专辑与其下至少一条已发布节目同时就绪，知识库入口才会展示内容。' },
  ], notice: '文史专辑不单独售卖；有效年会员可完整收听，其他用户仅试听。' },
  { title: '小程序售卖与权益', goal: '让用户能购买并解锁内容', steps: [
    { action: '查看历史停售商品', where: '路线与目的地 → 历史商品（已停售）', detail: '城市包、专辑、单篇和终身会员已停售，历史订单不授予完整收听权限。' },
    { action: '设置会员等级与价格', where: '小程序管理 → 会员等级', detail: '年会员商品名可编辑；价格固定为 CNY 199 元 / 365 天，唯一在售内容商品。' },
    { action: '检查小程序 Banner 与服务入口', where: '小程序管理 → 小程序 Banner / 首页服务入口', detail: '首页轮播图与 6 个服务入口的图标、标题、副标题在这里维护。' },
    { action: '验证购买链路', where: '小程序体验版 → 景点详情 → 购买', detail: '使用隔离模拟服务验证年会员下单、支付结果及权益；正式支付验证按发布流程安排。' },
  ], notice: '仅有效年会员可完整收听，历史终身会员、城市包、专辑和单篇权益均不再授权。' },
  { title: '每日运营与客服', goal: '处理咨询、预约与用户档案', steps: [
    { action: '处理咨询与用车询盘', where: '共同数据 → 咨询 CRM', detail: '所有 leadType（用车/商旅/定制/预约）统一在这里跟进状态：待处理 → 已联系 → 已报价 → 已完成。' },
    { action: '管理导游预约', where: '共同数据 → 导游预约', detail: '按预约日期查看与确认。' },
    { action: '查改用户会员等级', where: '小程序管理 → 小程序用户 → 调整会员', detail: '可手动设为普通用户或有到期日的年会员，或恢复按年会员支付订单计算。' },
    { action: '查看订单与出行人资料', where: '小程序管理 → 订单管理 / 出行人资料 / 签证资料', detail: '订单状态以支付回调为准；出行人与签证资料随订单归档。' },
  ], notice: '咨询 CRM 是所有表单提交的统一入口，别在小程序端单独找。' },
]

const guideGroups = [
  {title:'景点讲解与音频',items:[
    {title:'景点资料与讲解点',menu:'attractions',menuLabel:'景点管理',location:'小程序「城市景点 → 景点详情」的介绍、亮点、讲解点和参观信息。',description:'进入景点列表后编辑对应景点；主图与「专业介绍」「游览攻略」卡片封面分别在对应编辑页签管理，封面留空时使用主图；讲解点在「讲解点」页签增删改。'},
    {title:'游览攻略',menu:'audioTracks',filter:{key:'category',value:'expert'},menuLabel:'导览音频 / 文史节目',location:'景点详情页的「游览攻略」区块（音频列表 + 实地拍摄讲解视频）。',description:'进入后已筛选「游览攻略」类别；音频音轨要关联景点并在「导览音频 / 文史节目」发布。实地拍摄视频在「景点管理 → 编辑景点 → 游览攻略」页签维护（含视频封面、总长与试看秒数）。'},
    {title:'专业介绍',menu:'audioTracks',filter:{key:'category',value:'online'},menuLabel:'导览音频 / 文史节目',location:'景点详情页的「专业介绍」音频列表。',description:'进入后已筛选「专业介绍」类别；音轨关联景点，讲解点关联为可选。'},
    {title:'路线讲解音频',menu:'audioTracks',filter:{key:'category',value:'route'},menuLabel:'导览音频 / 文史节目',location:'景点详情页的「路线导览」音频。',description:'进入后已筛选「路线导览」类别；还需关联对应路线。'},
    {title:'讲解路线与点位顺序',menu:'audioRoutes',menuLabel:'路线导览',location:'景点详情页的「路线导览」路线卡片与讲解点顺序。',description:'维护路线名称、所属景点、路线说明和讲解点顺序。'},
    {title:'文史知识库节目',menu:'audioAlbums',menuLabel:'希腊文史专辑',location:'小程序「文史知识库」的专辑及其节目入口。',description:'维护专辑名称、简介和封面；节目音轨在「导览音频 / 文史节目」中编辑。'}
  ]},
  {title:'小程序页面与服务',items:[
    {title:'景点详情页面说明',menu:'attractionDetailPage',menuLabel:'景点详情配置',location:'小程序景点详情页各区块的标题、说明和使用提示。',description:'用于维护页面文案与区块说明，不编辑景点本身的资料或音频。'},
    {title:'会员等级与价格',menu:'membershipSettings',menuLabel:'会员等级',location:'小程序讲解权益购买弹窗中的会员商品与价格。',description:'编辑年会员商品名称；统一 CNY 199 元 / 365 天。历史商品已停售且不再授予完整收听权限。'},
    {title:'用户会员等级',menu:'miniprogramUsers',menuLabel:'小程序用户',location:'小程序用户档案中的会员等级与讲解权益。',description:'在用户列表行内点击「调整会员」；可手动设置普通用户或有到期日的年会员，也可恢复按年会员支付订单计算。'},
    {title:'古迹讲解 Banner',menu:'heritageGuideBanners',menuLabel:'古迹讲解 Banner',location:'小程序「古迹讲解」页面顶部轮播。',description:'只影响古迹讲解页，不影响首页 Banner。'},
    {title:'小程序首页 Banner',menu:'miniprogramBanners',menuLabel:'小程序 Banner',location:'小程序首页顶部轮播。',description:'维护首页图片、文案和点击跳转（link 填 attraction:景点ID）。注意：小程序当前只有排序最前的第一张 Banner 响应点击，调整排序即更换可点击的那一张；与网站首页 Banner 共用同一批图片记录。'},
    {title:'攻略视频与人文影集',menu:'guideVideos',menuLabel:'开发配置 → 攻略视频',location:'景点详情独立「视频讲解」板块及首页「希腊人文影集」。',description:'选择景点讲解或希腊人文影集分类，维护三语标题简介、封面、排序和 OSS 文件。人文影集无需关联景点；发布前需填写 OSS 路径。封面公开展示；人文影集仅有效年会员可观看（不单独出售），景点讲解仍需单独购买（¥168，年会员也不解锁），无试看。'},
    {title:'首页快捷服务入口',menu:'miniprogramServiceEntries',menuLabel:'首页服务入口',location:'小程序首页快捷服务区的图标、标题和副标题。',description:'仅维护固定服务入口的展示内容；入口跳转由小程序端控制。'},
    {title:'城市与讲解价格',menu:'cities',menuLabel:'城市与价格',location:'小程序城市列表、城市信息及讲解价格。',description:'维护城市名称、国家、启用状态、讲解价格和币种。'},
    {title:'城市独立封面图',menu:'cities',menuLabel:'城市与价格',location:'小程序城市页面的完整主视觉图片。',description:'点击「进入编辑」打开城市列表，找到对应城市并点「编辑」，在表单中上传一张「城市独立封面图」，不需要维护多张拼贴图。留空时按已有封面首图、城市首个已发布景点主图、国家代表图的顺序回退。'},
    {title:'历史商品（已停售）',menu:'miniProgramCommerce',menuLabel:'历史商品（已停售）',location:'历史内容商品停售说明。',description:'查看停售说明；唯一在售内容商品为年会员，在「会员等级」维护。'},
    {title:'目的地',menu:'destinations',menuLabel:'目的地',location:'小程序目的地内容与目的地下的景点关联。',description:'维护目的地文案、图片、城市和关联景点。'},
    {title:'甄选路线',menu:'sampleItineraries',menuLabel:'甄选路线',location:'小程序首页「甄选路线」和路线详情。',description:'维护路线卡片、天数、封面和逐日行程；仅发布内容会展示。'},
    {title:'在地用车',menu:'miniprogramServiceEntries',filter:{key:'key',value:'vehicle'},menuLabel:'首页服务入口',location:'小程序「在地用车」介绍、服务标签和车型选项。',description:'点击进入后在「在地用车」入口行点「编辑」，在编辑页内维护用车页面文案、图片、服务标签及车型、时长和人数选项。'},
    {title:'希腊商旅',menu:'miniprogramServiceEntries',filter:{key:'key',value:'business'},menuLabel:'首页服务入口',location:'小程序「希腊商旅」页面介绍、服务标签和咨询表单选项。',description:'点击进入后在「希腊商旅」入口行点「编辑」，在编辑页内维护商旅页面文案、图片、标签及往返周期、陪同时长、语言需求和随行人数选项。'},
    {title:'出行指南内容',menu:'miniprogramServiceEntries',filter:{key:'key',value:'travel-guide'},menuLabel:'首页服务入口',location:'小程序「出行指南」页面的分组与攻略卡片，以及卡片在线阅读文档。',description:'点击进入后在「出行指南」入口行点「编辑」，在编辑页内维护页面标题、分组导语和卡片内容，并为卡片上传 PDF 等文档。'},
    {title:'小程序预约记录',menu:'miniProgramBookings',menuLabel:'小程序预约',location:'小程序提交的预约咨询记录。',description:'查看并更新预约跟进状态；这里维护的是客户提交记录，不是页面展示文案。'}
  ]}
]
const detailAudioCategoryLabels = {route:'路线讲解',online:'专业介绍',expert:'游览攻略'}
const tripPeriods = ['上午','中午','下午','晚上']
const tripServiceOptions = ['接送','包车','陪同','讲解','酒店','门票','机票','船票','餐厅']
function newTripSlot(period='上午',text='',desc='',services=[],attractionIds=[]) {
  return {period,time:'',text,desc,services:[...services],attractionIds:[...attractionIds]}
}
const isTripRecord = value => Boolean(value) && typeof value==='object' && !Array.isArray(value)
const isTripField = value => value == null || ['string','number'].includes(typeof value)
const isTripList = value => value == null || (Array.isArray(value) && value.every(item => ['string','number'].includes(typeof item)))

// Only unwrap serialized arrays after checking every row. Keep the original on error.
function openTripDays(form) {
  let location = '每日行程'
  function readRows(value, keys) {
    if (value == null) return value
    const rows = typeof value==='string' ? JSON.parse(value) : value
    if (!Array.isArray(rows) || !rows.every(row => isTripRecord(row) && keys.every(key => isTripField(row[key])))) {
      throw new TypeError('Invalid trip rows')
    }
    return rows
  }
  function readSlots(value) {
    const rows = readRows(value,['period','time','text'])
    if (rows == null) return rows
    if (!rows.every(slot => isTripField(slot.desc) && isTripList(slot.services) && isTripList(slot.attractionIds))) {
      throw new TypeError('Invalid trip slot fields')
    }
    return rows
  }
  try {
    const days = readRows(form.days,['date','city'])
    form.days = days
    if (days == null) return ''
    const slots = days.map((day,index) => {
      location = `第 ${index+1} 天的时段`
      return readSlots(day.slots)
    })
    days.forEach((day,index) => { if (slots[index] !== undefined) day.slots = slots[index] })
    return ''
  } catch {
    return `${location}格式异常，原数据已保留。请联系管理员修复后再保存。`
  }
}

function openTripNotices(form) {
  const isNoticeItems = items => items == null || (Array.isArray(items) && items.every(item => typeof item === 'string'))
  try {
    let value = form.notices
    if (value == null) { form.notices = value; return '' }
    if (typeof value==='string') {
      if (!value.trim()) { form.notices = []; return '' }
      value = JSON.parse(value)
    }
    if (value == null) { form.notices = null; return '' }
    if (!Array.isArray(value) || !value.every(group => isTripRecord(group) && isTripField(group.title) && isNoticeItems(group.items))) {
      throw new TypeError('Invalid trip notices')
    }
    form.notices = value
    return ''
  } catch {
    return '须知格式异常，原数据已保留。请联系管理员修复后再保存。'
  }
}

const basic = (key,label,type='text',extra={}) => ({ key,label,type,...extra })
const longEditorGroups = {
  destinations:[
    {key:'basic',label:'目的地资料',description:'维护名称、图片、排序权重、热门角标和发布状态。',fields:['id','name','en','type','image','sort','badgeType','status']},
    {key:'links',label:'关联城市与景点',description:'选择目的地所属城市并关联已发布景点。',count:2,fields:['__destinationLinks']}
  ],
  guides:[
    {key:'identity',label:'身份与服务范围',description:'维护导游名称、职位、国家、服务地区和联系方式。',fields:['id','countryId','name','nameTw','nameEn','role','roleTw','roleEn','location','wechat']},
    {key:'profile',label:'简介与图片',description:'维护三语简介、头像、形象图和专业资质摘要。',fields:['intro','introTw','introEn','avatar','fullImage','eyebrow','proof']},
    {key:'expertise',label:'专业背书与擅长方向',description:'可添加多条资质说明与服务方向。',fields:['credentials','directions']},
    {key:'reviews',label:'客户评价与发布',description:'维护客户评价、首页推荐和发布状态。',fields:['reviews','featured','enabled','sort']}
  ],
  audioTracks:[
    {key:'content',label:'节目资料与关联',description:'维护标题、简介、类别和景点、路线或专辑关联。',fields:['title','description','category','attractionId','exhibitId','routeId','albumId']},
    {key:'audio',label:'音频与试听',description:'设置试听秒数后再上传；小程序会按设定时长生成试听音频。',fields:['language','cover','durationSeconds','previewSeconds']},
    {key:'access',label:'收听规则与发布',description:'有效年会员可完整收听，其他用户仅试听。',fields:['unlockMode','isPinned','sort','status']}
  ],
  sampleItineraries:[
    {key:'basic',label:'路线资料',description:'维护路线名称、标签、天数、适合人群和封面。',fields:['id','title','tag','days','crowd','cover','summary']},
    {key:'itinerary',label:'逐日行程与发布',description:'按天添加安排并关联景点，然后设置发布状态。',fields:['itinerary','status']}
  ],
  customTrips:[
    {key:'trip',label:'客户与日期',description:'维护客户、订单、日期范围、人数和语种。',fields:['client','title','orderNo','period','travelers','language']},
    {key:'service',label:'服务安排与费用',description:'维护车型、司导说明和服务费。',fields:['vehicle','guide','totalFee']},
    {key:'schedule',label:'每日行程与须知',description:'维护每日安排、出行须知和链接状态。',fields:['days','notices','status']}
  ]
}
const imageGuidanceByField = {
  'shopProducts.images':'建议 1080×1080 px（1:1 方图）；第一张作为商品列表封面，最多 9 张，主体居中。',
  'shopProducts.detailSections.image':'建议宽 1080 px、比例 3:2 的详情配图；与图文块交替展示。',
  'settings.ogImage':'建议 1200×630 px（约 1.91:1）；OG 社交分享预览按宽图展示，重要主体与文字放在中央安全区。',
  'audioAlbums.cover':'建议 1200×1200 px（1:1 方图）；专辑封面在小程序专辑列表中按正方形裁切。',
  'audioTracks.cover':'建议 1200×900 px（4:3 横图）；音频列表封面会裁切填满图片卡片，主体尽量居中。',
  'cities.coverImage':'建议 1400×900 px（约 14:9 横图）；上传一张完整横图作为城市页主视觉，不使用多图拼贴。留空时使用本城市第一张已发布景点的主图；不使用拼贴图或国家通用图。',
  'countries.heroImage':'建议 1920×1080 px（16:9 横图）；网站知识库头图使用 cover 背景，边缘会随屏幕裁切。',
  'guides.avatar':'建议 800×800 px（1:1 方图）；前台头像裁成圆形，人物脸部留足边距。',
  'guides.fullImage':'建议 1200×1200 px（1:1 方图）；当前前台形象区与头像共用圆形裁切，人物脸部保持居中。',
  'routes.image':'建议 1600×900 px（16:9 横图）；路线卡片和详情头图均使用 cover，主体放在画面中央，边缘会裁切。',
  'destinations.image':'建议 1200×900 px（4:3 横图）；网站目的地卡片约 1.38:1，窄屏约 1.2:1，四周会轻微裁切。',
  'attractions.image':'建议 1400×700 px（2:1 横图）；小程序城市景点卡片约 2.1:1（图片框 320rpx 高），网站卡片/详情头图也会 cover 裁切，请把主体放中间。',
  'attractions.onlineCoverImage':'建议 1400×700 px（2:1 横图）；小程序专业介绍入口卡片按 cover 裁切，请将主体放在画面中央。',
  'attractions.expertCoverImage':'建议 1400×700 px（2:1 横图）；小程序游览攻略入口卡片按 cover 裁切，请将主体放在画面中央。',
  'attractions.highlights.image':'建议 1200×800 px（3:2 横图）；小程序横向卡片约 2:1、双列网格约 1.5:1，均会按容器裁切，建议主体居中。',
  'attractions.exhibits.image':'建议 1000×1000 px（1:1 方图）；讲解点缩略图会裁切填充窄图框，重点放在中心。',
  'attractions.articles.cover':'建议 1800×750 px（约 2.4:1 横图）；文章卡片高度固定、宽度随屏幕变化，使用 cover 裁切，标题/主体置中。',
  'attractions.mapImage':'建议 1600×1200 px（4:3）或更清晰的横版地图；详情页按原比例缩放展示（不裁切）。上传的地图存于私有目录，只能通过查看接口读取，不提供下载。',
  'sampleItineraries.cover':'建议 1200×800 px（3:2 横图）；网站卡片与小程序路线卡片比例不同，采用 cover 裁切，请将主体置中。',
  'homeBanners.image':'建议 1080×1080 px（1:1 方图）；小程序首页 Banner 按 750×750rpx 正方形展示，网站首屏按背景 cover 铺满，两侧会裁切，主体和文字放中央安全区。',
  'miniprogramBanners.image':'建议 1080×1080 px（1:1 方图）；小程序首页 Banner 按 750×750rpx 正方形、aspectFill 裁切，超出部分会被剪掉，主体和文字放中央安全区。与网站首页 Banner 共用同一批图片。',
  'guideVideos.cover':'建议 1920×1080 px（16:9 横图）；小程序视频封面完整显示不裁切（aspectFit），上下会露出深色底，主体居中。景点讲解视频可独立上传封面；留空时自动联动关联景点的景点主图（无需重复上传）。人文影集封面请在「人文影集专辑」单独上传，不联动景点图。每次上传都会生成新的独立文件名，线上图片按一年不可变缓存，更换封面请重新上传而不是覆盖同名文件。上传成功只回填表单，必须再点「保存」才生效；封面公开展示。人文影集仅有效年会员可观看（不单独出售）；景点讲解视频播放仍需单独购买；既未上传封面也无关联景点图时才回退为锁头样式。',
  'miniprogramServiceEntries.iconImage':'建议 256×256 px（1:1 方图）；小程序入口以小图标展示，优先用透明背景 PNG/WebP，图形四周留白。',
  'shareCards.image':'建议 1200×900 px（4:3 横图）；小程序转发卡在主图区域按 cover 裁切并叠加品牌文字，主体与重要信息放在中央安全区。留空时自动使用页面首图（首页取 Banner、知识库取首个封面、城市取城市封面）。上传走独立前缀 share-，每次生成新文件名；上传成功只回填表单，必须再点「保存」才生效。',
  'heritageGuideBanners.image':'建议 1600×1000 px（16:10 横图）；小程序讲解轮播容器约 686×430rpx，按 aspectFill 裁切。'
}
const publish = [{label:'发布',value:'published'},{label:'下架',value:'unpublished'}]
const listFilterKeys = {
  workTickets:['status','requester','expectedAt','createdAt'],
  audioRoutes:['status','attractionId'], audioTracks:['status'], audioAlbums:['status'], guideVideos:['status'], guideVideoAlbums:['status'], shareCards:['status','route'],
  countries:['enabled'], guides:['enabled','countryId','featured'], routes:['status','days'], destinations:['status','type','sort'], cities:['status'], destinationTypes:['enabled'], attractions:['status','city','type','source'], sampleItineraries:['status','tag'], customTrips:['status','period'],
  leads:['status','leadType','createdAt'], guideBookings:['status','bookingDate','createdAt'], miniProgramBookings:['status','leadType','bookingDate','createdAt'], miniprogramTrips:['status','leadType','createdAt'], homeBanners:['enabled'], miniprogramBanners:['enabled'], miniprogramServiceEntries:['enabled','key'], heritageGuideBanners:['enabled'],
  shopProducts:['status'], shopCategories:['status'],
  miniprogramUsers:['member','createdAt'], miniprogramOrders:['status','productType','createdAt'], miniprogramTravelers:['relation'], miniprogramDocuments:['visaStatus','expiry'], miniprogramCoupons:['status','expiresAt']
}
const listFilterLabels = {enabled:'发布状态',featured:'首页推荐',countryId:'所属国家',status:'状态',requester:'提出人',expectedAt:'期望完成',unlockMode:'收听规则',days:'天数',type:'分类 / 类型',currency:'币种',priceCny:'讲解价格',city:'城市',tag:'标签',period:'出行日期',leadType:'记录类型',createdAt:'创建日期',vehicleDate:'用车日期',vehicleNeed:'用车场景',bookingDate:'预约日期',member:'会员类型',productType:'商品类型',relation:'关系',visaStatus:'签证状态',expiry:'证件到期日期',expiresAt:'优惠券有效期'}
const listDateFilterKeys = ['period','createdAt','bookingDate','expiry','expiresAt','vehicleDate','expectedAt']
const listNumberFilterKeys = ['priceCny']
// 商品订单（客服/线下确认付款）：状态文案与 el-tag 配色。
const shopOrderStatusOptions = [{ value: 'pending_confirm', label: '待确认' }, { value: 'confirmed', label: '已确认' }, { value: 'shipped', label: '已发货' }, { value: 'completed', label: '已完成' }, { value: 'cancelled', label: '已取消' }]
const shopOrderStatusTagTypes = { pending_confirm: 'warning', confirmed: '', shipped: 'success', completed: 'info', cancelled: 'danger' }
const translatableFieldGroups = {
  guideVideos: [
    { source: 'title', tw: 'titleTw', en: 'titleEn' },
    { source: 'description', tw: 'descriptionTw', en: 'descriptionEn' },
  ],
  guideVideoAlbums: [
    { source: 'title', tw: 'titleTw', en: 'titleEn' },
    { source: 'description', tw: 'descriptionTw', en: 'descriptionEn' },
  ],
  shareCards: [
    { source: 'title', tw: 'titleTw', en: 'titleEn' },
    { source: 'description', tw: 'descriptionTw', en: 'descriptionEn' },
  ],
  audioRoutes: [{ source: 'title', tw: 'titleTw', en: 'titleEn' }],
  countries: [{ source: 'name', tw: 'nameTw', en: 'nameEn' }],
  destinationTypes: [{ source: 'name', tw: 'nameTw', en: 'nameEn' }],
  cities: [{ source: 'name', tw: 'nameTw', en: 'nameEn' }],
  guides: [
    { source: 'name', tw: 'nameTw', en: 'nameEn' },
    { source: 'role', tw: 'roleTw', en: 'roleEn' },
    { source: 'intro', tw: 'introTw', en: 'introEn' },
  ],
}

const fields = {
  shopCategories:{label:'商品分类',endpoint:'shop-categories',addLabel:'新增分类',editorLabel:'商品分类',miniProgramDisplay:'小程序「商品」页顶部的分类筛选条；商品按此处分类归属，只有上架分类会出现在小程序。',columns:[['name','分类名称'],['sort','排序'],['status','状态','status']],fields:[basic('name','分类名称','text',{required:true,help:'例如 香氛、礼盒、首饰；同类名称不能重复。'}),basic('sort','排序','number',{min:0,help:'数字小的排在前面。'}),basic('status','发布状态','select',{options:'publish'})]},
  shopProducts:{label:'商品管理',endpoint:'shop-products',addLabel:'新增商品',editorLabel:'商品',singleColumn:true,miniProgramDisplay:'小程序「商品」店铺页：商品卡片、分类筛选与商品详情。仅「发布」状态的商品会下发给小程序；价格、主图、库存均以本页填写为准，不在小程序端写死。',columns:[['coverImage','主图','image'],['title','商品标题'],['priceCny','价格（元）'],['stock','库存'],['sort','排序'],['status','状态','status']],fields:[basic('title','商品标题','text',{required:true}),basic('subtitle','副标题 / 简介','text',{help:'一句话卖点，列表卡片第二行显示。'}),basic('badge','商品角标','select',{options:[{label:'无',value:''},{label:'热卖',value:'hot'},{label:'经典',value:'classic'},{label:'礼遇',value:'gift'}]}),basic('salesCount','展示销量','number',{min:0,max:1000000000,help:'人工维护的展示值，订单不会自动累加或回冲。'}),basic('skus','SKU 规格','shopSkus'),basic('priceCny','基础价格（元）','number',{required:true,min:0,help:'无 SKU 时使用；有 SKU 时按各规格售价销售，卡片显示最低规格价。'}),basic('originalPriceCny','划线价（元，选填）','number',{min:0,help:'只有高于售价时才作为划线价下发；留空或填 0 表示不显示。'}),basic('images','商品主图','imageList',{required:true,help:'第一张作为列表封面，建议 1080×1080 正方形，最多 9 张；图片统一存 OSS。'}),basic('categoryId','分类','select',{options:'shopCategories',filterable:true,clearable:true,help:'在「商品分类」里维护；留空则小程序归入「全部」。'}),basic('stock','基础库存（件）','number',{min:0,help:'仅无 SKU 时扣减此库存；有 SKU 时各规格独立扣减与回补，此值不计入可售库存。'}),basic('detailSections','商品详情图文','array',{itemLabel:'详情块',addLabel:'添加详情块',help:'每块可上传一张图片并写一段图文，按顺序展示；图文支持加粗、列表和链接。',fields:[basic('image','图片（选填）','image'),basic('html','图文内容','richText')]}),basic('sort','排序','number',{min:0,help:'数字小的排在前面（影响小程序商品列表顺序）。'}),basic('status','发布状态','select',{options:'publish'})]},
  workTickets:{label:'工单',endpoint:'work-tickets',addLabel:'新建工单',columns:[['title','标题'],['requesterName','提出人',null,110],['priority','优先级','ticketPriority',110],['status','状态','status',130],['expectedAt','期望完成',null,120],['attachments','附件','ticketAttachments',90],['updatedAt','更新时间','ticketTime',170]],fields:[
    basic('title','标题','text',{required:true}),
    basic('requester','提出人','select',{required:true,options:[{label:'Jenny',value:'jenny'},{label:'Zoey',value:'zoey'},{label:'其他',value:'other'}]}),
    basic('requesterName','提出人名称','text',{help:'选「其他」或需要标注具体对接人时填写；Jenny / Zoey 留空会自动用名字。'}),
    basic('priority','优先级','select',{options:[{label:'高',value:'high'},{label:'普通',value:'normal'},{label:'低',value:'low'}],help:'留空保存为「普通」。'}),
    basic('status','状态','select',{options:[{label:'待处理',value:'pending'},{label:'处理中',value:'in_progress'},{label:'已完成',value:'done'},{label:'已取消',value:'cancelled'}],help:'新建工单默认「待处理」；只有「已取消」的工单才能删除。'}),
    basic('expectedAt','期望完成','date',{help:'新建工单默认当日（当天 23:59 前）。'}),
    basic('body','需求正文','textarea',{rows:8,help:'写清页面/字段、期望效果、验收方式；越具体越好。'}),
    basic('thread','处理对话','ticketThread',{full:true,help:'同一工单可有多轮调整需求；「答」由处理流程经 API 写入，编辑器内只读展示。新增一轮自动记录提问时间与提问人。'}),
  ]},
  audioRoutes:{label:'路线导览',endpoint:'audioRoutes',addLabel:'新增路线',columns:[['title','路线'],['attractionId','所属景点'],['sort','排序'],['status','状态','status']],fields:[basic('title','路线名称','text',{required:true}),basic('titleTw','繁体名称'),basic('titleEn','英文名称'),basic('description','说明','textarea'),basic('attractionId','所属景点','select',{required:true,options:'attractions'}),basic('pointIds','点位顺序','multiselect',{options:'exhibits',help:'选择本景点讲解点，拖动排序暂不支持；顺序以当前选择顺序为准。'}),basic('sort','排序','number'),basic('status','发布状态','select',{options:'publish'})]},
  audioAlbums:{label:'希腊文史专辑',endpoint:'audioAlbums',addLabel:'新增专辑',singleColumn:true,columns:[['cover','封面','image'],['title','名称'],['sort','排序'],['status','状态','status']],fields:[basic('title','简体名称','text',{required:true}),basic('description','简体简介','textarea'),basic('cover','封面','image'),basic('sort','排序','number'),basic('status','发布状态','select',{options:'publish'})]},
  audioTracks:{label:'导览音频 / 文史节目',editorGroups:longEditorGroups.audioTracks,endpoint:'audioTracks',addLabel:'新增音频',singleColumn:true,columns:[['title','音频 / 节目'],['category','类别'],['attractionId','景点'],['isPinned','置顶','audioPin',110],['sort','排序'],['status','状态','status']],fields:[basic('title','简体标题','text',{required:true}),basic('description','简体简介','textarea'),basic('category','类别','select',{required:true,options:[{label:'路线导览',value:'route'},{label:'专业介绍',value:'online'},{label:'游览攻略',value:'expert'},{label:'希腊文史节目',value:'heritage'}]}),basic('attractionId','所属景点（文史节目留空）','select',{options:'attractions',filterable:true}),basic('exhibitId','所属讲解点（可选）','select',{options:'exhibits',filterable:true,clearable:true,noDataText:'请先选择所属景点',placeholder:'选择当前景点已发布讲解点'}),basic('routeId','路线 ID（路线导览必填）','select',{options:'audioRoutes',filterable:true,noDataText:'暂无路线导览，请先到「路线导览」新增'}),basic('albumId','专辑 ID（文史节目必填）','select',{options:'audioAlbums',filterable:true,noDataText:'暂无专辑，请先到「希腊文史专辑」新增'}),basic('language','音频语种','select',{options:[{label:'中文',value:'zh-CN'},{label:'繁体中文',value:'zh-TW'},{label:'英文',value:'en'}]}),basic('cover','封面','image'),basic('durationSeconds','音频秒数（上传后自动填入）','number'),basic('previewSeconds','试听秒数（1–60 秒）','number',{min:1,max:60,help:'非年会员只能播放此试听片段；有效年会员可播放整段。修改时长后，请重新上传音频以更新试听文件。'}),basic('unlockMode','小程序收听规则','select',{required:true,help:'全部已发布音频统一由有效年会员解锁完整收听。非年会员仅试听；历史购买或旧免费设置不授予完整收听权限。',options:[{label:'年会员完整收听 / 非会员试听',value:'membership'}]}),basic('isPinned','讲解置顶','switch',{categories:['online','expert'],activeText:'置顶',inactiveText:'普通',help:'在小程序专业介绍、游览攻略列表中优先展示；置顶组内沿用原有排序。'}),basic('sort','排序','number'),basic('status','发布状态','select',{options:'publish'})]},
  countries:{ label:'国家管理',endpoint:'countries',addLabel:'新增国家',columns:[['name','国家'],['nameEn','英文名'],['sort','排序'],['enabled','状态','status']],fields:[basic('id','国家 ID','text',{required:true}),basic('name','简体中文名称','text',{required:true}),basic('nameTw','繁体中文名称'),basic('nameEn','英文名称'),basic('sort','排序','number'),basic('enabled','启用状态','switch'),basic('heroImage','国家主图','image')] },
  guides:{ label:'导游管理',editorGroups:longEditorGroups.guides,endpoint:'guides',addLabel:'新增导游',columns:[['avatar','头像','image'],['name','导游'],['role','职位'],['location','服务地区'],['enabled','状态','status']],fields:[basic('id','导游 ID','text',{required:true}),basic('countryId','所属国家','select',{options:'countries'}),basic('name','姓名','text',{required:true}),basic('nameTw','繁体姓名'),basic('nameEn','英文姓名'),basic('role','职位'),basic('roleTw','繁体职位'),basic('roleEn','英文职位'),basic('intro','个人简介','textarea'),basic('introTw','繁体简介','textarea'),basic('introEn','英文简介','textarea'),basic('location','服务地区'),basic('wechat','微信号'),basic('avatar','导游头像','image',{required:true}),basic('fullImage','形象大图','image'),basic('eyebrow','眉题'),basic('proof','专业资质摘要','textarea'),basic('credentials','专业背书','array',{itemLabel:'背书',addLabel:'添加背书',fields:[basic('title','标题'),basic('desc','说明','textarea')]}),basic('directions','擅长方向','array',{itemLabel:'方向',addLabel:'添加方向',fields:[basic('title','标题'),basic('subtitle','副标题'),basic('desc','说明','textarea'),basic('suitable','适合人群'),basic('duration','建议时长')]}),basic('reviews','客户评价','array',{itemLabel:'评价',addLabel:'添加评价',fields:[basic('quote','评价内容','textarea'),basic('name','客户称呼'),basic('meta','行程类型')]}),basic('featured','首页推荐','switch'),basic('enabled','发布状态','switch'),basic('sort','排序','number')]},
  routes:{label:'路线管理',endpoint:'routes',addLabel:'新增路线',template:'route',miniProgramDisplay:'当前小程序不读取此板块；这里维护 Website 前台的主题路线。小程序首页「甄选路线」请在「甄选路线」板块维护。',columns:[['title','路线名称'],['days','天数'],['tags','主题','tags'],['status','状态','status']],fields:[basic('id','路线 ID','text',{required:true}),basic('title','路线名称','text',{required:true}),basic('kicker','路线副标题'),basic('days','天数','number'),basic('tags','标签（逗号分隔）'),basic('desc','路线介绍','textarea',{required:true}),basic('image','路线主图','image',{required:true}),basic('destinationIds','关联目的地 ID','multiselect',{options:'destinations'}),basic('sampleItineraryIds','关联甄选路线 ID','multiselect',{options:'sampleItineraries'}),basic('status','发布状态','select',{options:'publish'})]},
  destinations:{label:'精选目的地',editorGroups:longEditorGroups.destinations,endpoint:'destinations',addLabel:'新增目的地',template:'destination',columns:[['name','目的地 / 关联景点','destinationLinks',undefined,380],['en','英文名',null,150],['type','分类',null,110],['sort','排序',null,150],['featured','角标',null,100],['status','状态','status']],fields:[basic('id','目的地 ID','text',{required:true}),basic('name','中文名称','text',{required:true}),basic('en','英文名称'),basic('type','分类'),basic('cityId','关联城市','select',{options:'cities'}),basic('image','目的地图片','image'),basic('sort','排序权重（小在前，可空）','number',{min:1,help:'首页精选目的地瓷贴的排序权重：数字小的排前面；留空按录入顺序排在已配置项之后。建议用 10/20/30 留间隔。'}),basic('badgeType','角标类型','select',{options:[{label:'普通（无角标）',value:'none'},{label:'热门🔥',value:'featured'},{label:'小众💎',value:'hiddenGem'}],help:'小程序首页瓷贴右上角的角标：热门🔥（橙红）/ 小众💎（墨绿）；两者互斥，选普通则不显示。'}),basic('status','发布状态','select',{options:'publish'}),basic('attractionIds','关联景点','multiselect',{options:'attractions'})]},
  attractions:{label:'景点管理',endpoint:'attractions',addLabel:'新增景点',template:'attraction',columns:[['image','景点','image'],['cityName','所属城市'],['type','类型'],['source','来源',null,130],['linkedDestinationIds','关联目的地','association',240],['status','状态','status']],fields:[basic('name','景点名称','text',{required:true}),basic('en','英文名称'),basic('originalName','希腊语名称'),basic('city','所属城市','select',{options:'cities',filterable:true,clearable:true,help:'从城市与价格里选择，提交的是城市 ID；留空则不属于任何城市。'}),basic('cityName','城市名称'),basic('type','类型','select',{options:[{label:'景点',value:'landmark'},{label:'博物馆',value:'museum'}]}),basic('category','分类'),basic('sizeLabel','规模标签'),basic('tags','标签（逗号分隔）'),basic('image','景点图片','image'),basic('onlineCoverImage','专业介绍卡片封面','image',{help:'选填；只影响「专业介绍」卡片。留空时使用景点主图。'}),basic('expertCoverImage','游览攻略卡片封面','image',{help:'选填；只影响「游览攻略」卡片。留空时使用景点主图。'}),basic('expertVideoUrl','游览攻略视频 URL','text',{help:'HTTPS 视频链接或媒体库 ID；留空即无攻略视频。'}),basic('expertVideoCover','游览攻略视频封面','image',{help:'留空时使用视频链接缩略图或景点主图。'}),basic('expertVideoDuration','视频总长（秒）','number',{min:0}),basic('expertVideoTrialSeconds','试看秒数（1–60）','number',{min:0,max:60,help:'游览攻略板块当前统一隐藏，视频 URL 不向公开接口输出；此处保留资料。'}),basic('summary','景点简介','textarea',{required:true}),basic('linkedDestinationIds','关联目的地','checkboxList',{options:'destinations',help:'勾选该景点所属的目的地，可多选。'}),basic('highlights','景点亮点','array',{itemLabel:'亮点',addLabel:'添加亮点',fields:[basic('name','名称'),basic('desc','说明','textarea'),basic('image','亮点图片（可选）','image')]}),basic('exhibits','讲解点','array',{itemLabel:'讲解点',addLabel:'添加讲解点',fields:[basic('name','名称'),basic('author','年代 / 作者'),basic('duration','讲解时长'),basic('location','展厅位置','object',{fields:[basic('floor','楼层 / 区域'),basic('hall','展厅 / 具体位置')]})]}),basic('guide','参观服务信息','object',{help:'四项内容支持富文本；留空显示空态。历史扩展内容保留但不在此编辑。',fields:[basic('hours','开放时间','textarea',{rows:2}),basic('tickets','门票与预约','textarea',{rows:2}),basic('transport','交通方式','textarea',{rows:2}),basic('worth','游览建议','textarea',{rows:2}),basic('services','场馆服务','textarea',{rows:2}),basic('family','亲子参观','textarea',{rows:2}),basic('map','路线与导航提示','textarea',{rows:2}),basic('shop','商店与餐饮','textarea',{rows:2}),basic('accessibility','无障碍信息','textarea',{rows:2}),basic('exhibitions','展览信息','textarea',{rows:2}),basic('faq','常见问题','textarea',{rows:2}),basic('notices','重要提醒','textarea',{rows:2}),basic('sourceTitle','信息来源名称')]}),basic('articles','文史文章','array',{itemLabel:'文章',addLabel:'添加文章',fields:[basic('title','标题'),basic('date','日期'),basic('summary','摘要','textarea'),basic('cover','文章封面','image')]}),basic('deepDive','深度内容设置','deepDive',{help:'编辑免费预览与付费章节内容。'}),basic('status','发布状态','select',{options:'publish'})]},
  sampleItineraries:{label:'甄选路线',editorGroups:longEditorGroups.sampleItineraries,endpoint:'sampleItineraries',addLabel:'新增甄选路线',template:'itinerary',miniProgramDisplay:'小程序首页「甄选路线」卡片（最多展示前 4 条）；「查看全部甄选路线」进入列表，点击卡片查看行程详情。仅发布状态会显示。',columns:[['title','路线名称'],['days','天数'],['status','状态','status']],fields:[basic('id','甄选路线 ID','text',{required:true}),basic('title','路线名称','text',{required:true}),basic('tag','路线标签'),basic('days','天数','number'),basic('crowd','适合人群'),basic('cover','封面图片','image'),basic('summary','简介','textarea'),basic('itinerary','逐日行程','array',{itemLabel:'第',addLabel:'添加一天',help:'按天维护当天标题、所在城市、当天安排与关联景点；保存时自动按顺序记录第几天，不再需要手写 JSON。',fields:[basic('day','第几天','number',{min:1}),basic('title','当天标题','text',{required:true}),basic('city','所在城市'),basic('desc','当天安排','textarea'),basic('attractionIds','关联景点','multiselect',{options:'attractions'})]}),basic('status','发布状态','select',{options:'publish'})]},
  customTrips:{label:'定制行程订单',editorGroups:longEditorGroups.customTrips,endpoint:'customTrips',addLabel:'新增定制行程',template:'customTrip',miniProgramDisplay:'不进入小程序首页或公开行程列表。每条记录生成专属私密链接，客户通过分享链接在小程序「行程详情」页（token）或网页查看；停用后链接失效。',columns:[['client','客户 / 订单'],['period','出行日期'],['travelers','人数'],['status','状态','status']],fields:[basic('client','客户称呼','text',{required:true}),basic('title','行程标题'),basic('orderNo','订单编号'),basic('period','出行日期范围','daterange',{required:true}),basic('travelers','旅客人数'),basic('language','语种需求'),basic('vehicle','计划车型'),basic('guide','司导说明','textarea'),basic('totalFee','服务费'),basic('days','每日行程','tripDays',{full:true,help:'按天录入日期、夜宿城市与上午/中午/下午/晚上时段；服务标签可多选。'}),basic('notices','须知','tripNotices',{full:true,help:'按分组录入须知标题与逐条内容；旧记录原样保留。'}),basic('status','状态','select',{options:[{label:'生效中',value:'active'},{label:'已停用',value:'archived'}]})]},
  destinationTypes:{label:'目的地分类',endpoint:'destinationCategories',addLabel:'新增分类',columns:[['name','分类'],['nameEn','英文名'],['sort','排序'],['enabled','状态','status']],fields:[basic('key','分类 Key','text',{required:true}),basic('name','简体名称','text',{required:true}),basic('nameTw','繁体名称'),basic('nameEn','英文名称'),basic('description','分类说明','textarea'),basic('sort','排序','number'),basic('enabled','启用','switch')]},
  homeBanners:{label:'首页 Banner',endpoint:'homeBanners',addLabel:'新增 Banner',columns:[['image','图片','image'],['title','标题'],['link','点击跳转',null,160],['sort','排序'],['enabled','状态','status']],fields:[basic('title','标题','text',{required:true}),basic('description','图片替代文案','text',{required:true}),basic('alt','无障碍描述','text',{required:true}),basic('image','Banner 图片','image',{required:true}),basic('link','点击跳转（选填）','text',{help:'格式 attraction:景点ID（例：attraction:acropolis）。小程序首页只有排序最前的第一张 Banner 响应点击，其余位置即使填写也不生效；留空则点击无跳转。网站首屏不使用该跳转。'}),basic('sort','排序','number'),basic('enabled','启用状态','switch')]},
  miniprogramBanners:{label:'小程序首页 Banner',endpoint:'miniprogramBanners',addLabel:'新增 Banner',columns:[['image','图片','image'],['title','标题'],['link','点击跳转',null,160],['sort','排序'],['enabled','状态','status']],fields:[basic('title','Banner 标题','text',{required:true}),basic('description','图片替代文案','text',{required:true}),basic('alt','图片说明','text',{required:true}),basic('image','Banner 图片','image',{required:true}),basic('link','点击跳转（选填）','text',{help:'格式 attraction:景点ID（例：attraction:acropolis）。小程序首页只有排序最前的第一张 Banner 响应点击，其余位置即使填写也不生效；留空则点击无跳转。'}),basic('sort','排序','number'),basic('enabled','发布状态','switch')]},
  miniprogramServiceEntries:{label:'小程序首页服务入口',endpoint:'miniprogram-service-entries',addLabel:'新增服务入口',miniProgramDisplay:'小程序首页快捷服务区。仅允许配置 6 个固定入口 key；跳转路由由小程序端维护，后台不能填写任意链接。',columns:[['iconImage','图标','image',150],['title','标题'],['subtitle','副标题'],['key','入口标识'],['sort','排序'],['enabled','状态','status']],fields:[basic('key','固定入口','select',{required:true,options:[{label:'行程定制 · customization',value:'customization'},{label:'古迹讲解 · guide',value:'guide'},{label:'在地用车 · vehicle',value:'vehicle'},{label:'文史知识库 · knowledge',value:'knowledge'},{label:'希腊商旅 · business',value:'business'},{label:'出行指南 · travel-guide',value:'travel-guide'}],help:'每个固定入口只能配置一次；入口点击后的页面由小程序端决定。'}),basic('title','多语言标题','object',{required:true,fields:[basic('zh-CN','简体中文','text',{required:true}),basic('zh-TW','繁體中文','text',{required:true}),basic('en','English','text',{required:true})]}),basic('subtitle','多语言副标题','object',{required:true,fields:[basic('zh-CN','简体中文','text',{required:true}),basic('zh-TW','繁體中文','text',{required:true}),basic('en','English','text',{required:true})]}),basic('iconImage','入口图标','image',{required:true}),basic('sort','排序','number'),basic('enabled','启用状态','switch')]},
  heritageGuideBanners:{label:'古迹讲解 Banner',endpoint:'heritage-guide-banners',addLabel:'新增讲解 Banner',columns:[['image','图片','image'],['title','标题'],['description','描述'],['sort','排序'],['enabled','状态','status']],fields:[basic('title','Banner 标题','text',{required:true}),basic('description','Banner 描述','textarea',{rows:3}),basic('alt','图片替代文本'),basic('image','Banner 图片','image',{required:true}),basic('sort','排序','number'),basic('enabled','发布状态','switch')]},
  guideVideos:{label:'攻略视频与人文影集',endpoint:'guideVideos',addLabel:'新增视频',miniProgramDisplay:'景点讲解入口在关联景点详情页独立「视频讲解」板块；希腊人文影集展示在首页视频号之后、目的地之前，无需关联景点。人文影集仅有效年会员可观看、不单独出售；景点讲解 ¥168 单独购买（年会员也不解锁），无试看。封面公开展示；上传封面后必须点「保存」。景点讲解视频留空封面时自动使用关联景点的景点主图。',columns:[['cover','封面','image'],['title','标题'],['category','分类'],['sort','排序'],['attractionId','关联景点'],['durationSeconds','时长（秒）'],['status','状态','status']],fields:[basic('category','视频分类','select',{required:true,options:[{label:'景点讲解',value:'attraction'},{label:'希腊人文影集',value:'humanities'}],help:'人文影集展示在首页，可不关联景点，仅有效年会员可观看；景点讲解发布时必须关联一个景点，播放需单独购买。'}),basic('title','视频标题（简体）','text',{required:true}),basic('titleTw','视频标题（繁体）'),basic('titleEn','视频标题（英文）'),basic('attractionId','关联景点','select',{options:'attractions',filterable:true,clearable:true,help:'景点讲解入口展示在关联景点详情页独立的「视频讲解」板块；希腊人文影集可留空。封面公开展示；景点讲解播放需单独购买，人文影集由年会员解锁。'}),basic('albumId','所属专辑','select',{options:'guideVideoAlbums',filterable:true,clearable:true,categories:['humanities'],help:'仅收录外网博主旅行人文视频；真人景点讲解不可编入「漫游希腊」。'}),basic('section','专辑内分区','text',{categories:['humanities'],help:'专辑内的分组 key（如 history / mythology / islands）；同 key 的视频归为一组，留空则归入默认分区。'}),basic('episode','集数','number',{categories:['humanities'],min:0,help:'专辑内第几集；与分区一起决定排序，数字小的在前。'}),basic('cover','视频封面（选填，留空用景点主图）','image'),basic('description','视频简介（简体）','textarea',{rows:3}),basic('descriptionTw','视频简介（繁体）','textarea',{rows:3}),basic('descriptionEn','视频简介（英文）','textarea',{rows:3}),basic('sort','展示排序','number',{min:0,help:'数字小的排在前面，相同数字按录入顺序展示；建议用 10/20/30 留出间隔。'}),basic('ossKey','OSS 文件路径','text',{help:'通过下方上传按钮自动填写，或填写已有私有 OSS 文件路径（如 video/guide-acropolis.mp4）；发布前必填。'}),basic('durationSeconds','视频时长（秒）','number',{min:0}),basic('sizeBytes','文件大小（字节）','number',{min:0}),basic('status','发布状态','select',{options:'publish'})]},
  guideVideoAlbums:{label:'人文影集专辑',endpoint:'guideVideoAlbums',addLabel:'新增专辑',miniProgramDisplay:'「漫游希腊」只收录外网博主旅行人文视频，不收录真人景点讲解；简介与章节仅描述博主节目，封面请使用博主视频封面或独立专辑配图，不得使用卫城真人讲解封面。',singleColumn:true,columns:[['cover','封面','image'],['title','专辑名称'],['sort','排序'],['status','状态','status']],fields:[basic('title','简体名称','text',{required:true}),basic('description','简体简介','textarea',{rows:3}),basic('cover','专辑封面','image'),basic('sections','专辑内分区','array',{itemLabel:'分区',addLabel:'添加分区',help:'视频按「分区 + 集数」分组展示；key 用英文小写如 history、mythology。',fields:[basic('key','分区 Key','text',{required:true}),basic('title','分区名称','text',{required:true}),basic('sort','排序','number',{min:0})]}),basic('sort','排序','number',{min:0,help:'数字小的排在前面。'}),basic('status','发布状态','select',{options:'publish'})]},
  shareCards:{label:'小程序分享设置',endpoint:'shareCards',addLabel:'新增分享设置',miniProgramDisplay:'小程序各页面转发卡片：标题与图片按页面配置。填写后小程序优先使用这里的转发标题，并用这里的分享图片作为卡片主图；未填写的页面保持「页面标题 + 页面首图」。发布状态才下发，草稿不下发。',columns:[['route','页面路径'],['title','转发标题'],['image','分享图片','image'],['sort','排序'],['status','状态','status']],fields:[basic('route','小程序页面路径','select',{required:true,options:[{label:'首页 /pages/index/index',value:'/pages/index/index'},{label:'文史知识库 /pages/knowledge/knowledge',value:'/pages/knowledge/knowledge'},{label:'景点详情 /pages/attraction/detail',value:'/pages/attraction/detail'},{label:'景点参观指南 /pages/attraction/visitor-section',value:'/pages/attraction/visitor-section'},{label:'城市页 /pages/city/index',value:'/pages/city/index'},{label:'城市景点 /pages/city/spots',value:'/pages/city/spots'},{label:'影集列表 /pages/video/index',value:'/pages/video/index'},{label:'影集详情 /pages/video/detail',value:'/pages/video/detail'},{label:'音频详情 /pages/audio/detail',value:'/pages/audio/detail'},{label:'音频专辑 /pages/audio/album',value:'/pages/audio/album'},{label:'路线导览 /pages/audio/route',value:'/pages/audio/route'},{label:'音频合集 /pages/audio/collection',value:'/pages/audio/collection'},{label:'导游列表 /pages/guide/guide',value:'/pages/guide/guide'},{label:'出行指南 /pages/travel-guide/travel-guide',value:'/pages/travel-guide/travel-guide'},{label:'行程列表 /pages/itinerary/index',value:'/pages/itinerary/index'},{label:'行程详情 /pages/itinerary/detail',value:'/pages/itinerary/detail'},{label:'在地用车 /pages/vehicle/vehicle',value:'/pages/vehicle/vehicle'},{label:'希腊商旅 /pages/business/business',value:'/pages/business/business'},{label:'定制行程 /pages/customize/customize',value:'/pages/customize/customize'},{label:'服务流程 /pages/service-flow/service-flow',value:'/pages/service-flow/service-flow'},{label:'奢华行程 /pages/luxury/detail',value:'/pages/luxury/detail'},{label:'会员商店 /pages/membership/shop',value:'/pages/membership/shop'}],help:'每个页面只能配置一条；填写的路径必须与小程序实际页面一致，否则转发卡不会生效（仍走原来的页面标题与首图）。'}),basic('title','转发标题（简体）','text',{help:'留空时小程序沿用页面自身标题，不做拼接。建议 10–20 字。'}),basic('titleTw','转发标题（繁体）'),basic('titleEn','转发标题（英文）'),basic('description','卡片副文案（简体）','textarea',{rows:2}),basic('descriptionTw','卡片副文案（繁体）','textarea',{rows:2}),basic('descriptionEn','卡片副文案（英文）','textarea',{rows:2}),basic('image','分享图片（独立上传，留空用页面首图）','image',{uploadPrefix:'share'}),basic('sort','排序','number',{min:0,help:'数字小的排在前面（仅影响后台列表顺序）。'}),basic('status','发布状态','select',{options:'publish'})]},
  miniprogramTravelers:{label:'小程序出行人资料',endpoint:'miniprogramTravelers',addLabel:'新增出行人',columns:[['userNickname','所属用户'],['name','出行人'],['relation','关系'],['passportNo','证件号']],fields:[basic('userId','所属用户','select',{required:true,options:'users'}),basic('name','姓名','text',{required:true}),basic('relation','关系'),basic('passportNo','护照号码')]},
  miniprogramDocuments:{label:'小程序签证资料',endpoint:'miniprogramDocuments',addLabel:'新增签证资料',columns:[['userNickname','所属用户'],['name','资料名称'],['expiry','有效期'],['visaStatus','签证状态']],fields:[basic('userId','所属用户','select',{required:true,options:'users'}),basic('name','资料名称','text',{required:true}),basic('passportNo','护照号码'),basic('expiry','到期日期','date'),basic('visaStatus','签证状态')]},
  miniprogramCoupons:{label:'小程序优惠券',endpoint:'miniprogramCoupons',addLabel:'新增优惠券',template:'coupons',columns:[['userNickname','所属用户'],['title','优惠券'],['code','优惠码'],['expiresAt','有效期'],['status','状态','status']],fields:[basic('userId','所属用户','select',{required:true,options:'users'}),basic('title','优惠券名称','text',{required:true}),basic('description','使用说明','textarea'),basic('code','优惠码','code',{required:true}),basic('expiresAt','有效期','date'),basic('status','状态','select',{options:[{label:'有效',value:'active'},{label:'已使用',value:'used'},{label:'已过期',value:'expired'}]})]},
}
fields.cities={label:'城市管理',endpoint:'cities',addLabel:'新增城市',columns:[['name','城市'],['id','城市 ID'],['coverImage','城市封面','cityCover',220],['status','状态','status']],fields:[basic('id','城市 ID','text',{required:true,help:'与目的地的 cityId、景点的 city 完全一致；不要使用中文名替代 ID。'}),basic('name','城市名称','text',{required:true}),basic('nameTw','繁体名称'),basic('nameEn','英文名称'),basic('countryId','所属国家','select',{required:true,options:'countries'}),basic('status','城市状态','select',{options:[{label:'草稿（小程序不展示）',value:'draft'},{label:'发布',value:'published'},{label:'停用',value:'disabled'}]}),basic('enabled','小程序启用','switch'),basic('coverImage','城市独立封面图','image',{help:'上传一张完整图片作为小程序城市主封面。不要上传多张拼贴；留空时使用本城市第一张已发布景点的主图，没有关联景点图片时不展示封面图。'}),basic('museumCount','博物馆数（自定义）','number',{min:0,help:'小程序城市页统计数字；留空则不展示。可与实际景点数不一致。'}),basic('guidePointCount','讲解点数（自定义）','number',{min:0,help:'小程序城市页统计数字；留空则不展示。'}),basic('__cityStats','城市页统计数字','statTrio',{fields:[{key:'museumCount',label:'博物馆数',help:'小程序城市页统计数字；留空则不展示。可与实际博物馆数量不一致。'},{key:'guidePointCount',label:'讲解点数',help:'小程序城市页统计数字；留空则不展示。'},{key:'audioMinutes',label:'音频分钟数',help:'小程序城市页统计数字；留空则不展示。'}]})]}
fields.attractions.fields.find(x=>x.key==='exhibits').fields.unshift(basic('id','讲解点 ID'))
fields.attractions.fields.find(x=>x.key==='exhibits').fields.find(x=>x.key==='location').type='object'
fields.attractions.fields.find(x=>x.key==='exhibits').fields.find(x=>x.key==='location').label='位置'
fields.attractions.fields.find(x=>x.key==='exhibits').fields.find(x=>x.key==='location').fields=[basic('floor','楼层 / 区域'),basic('hall','展厅 / 位置')]
fields.attractions.fields.find(x=>x.key==='exhibits').fields.push(basic('image','讲解点图片','image'))
// Keep legacy translations in stored records, but only expose Simplified Chinese narrative fields for editing.
fields.attractions.fields.find(x=>x.key==='exhibits').fields.push(basic('description','简体介绍','textarea'),basic('sort','排序'),basic('routeOrder','路线位置'),basic('status','状态','select',{options:'publish'}))
fields.attractions.fields.find(x=>x.key==='guide').fields.push(basic('mapUrl','HTTPS 地图链接'),basic('sourceUrl','官网来源 HTTPS URL'),basic('verifiedAt','人工最后核对日期 YYYY-MM-DD'))
fields.attractions.fields.push(basic('visitorSections','自定义参观板块','array',{itemLabel:'板块',addLabel:'新增自定义板块',help:'固定的开放时间、门票、交通、地图始终存在；这里可增加、排序与下架其他说明。',fields:[basic('id','板块 ID'),basic('title','简体标题'),basic('bodyHtml','简体富文本','richText'),basic('sort','排序','number'),basic('status','状态','select',{options:'publish'})]}))
fields.leads={label:'咨询 CRM',endpoint:'leads',columns:[['createdAt','提交时间','date'],['destination','目的地 / 主题'],['contact','联系方式'],['status','状态','status']],fields:[basic('leadType','咨询类型'),basic('contact','联系方式','text',{required:true}),basic('destination','目的地 / 主题'),basic('travelDate','出行日期','date'),basic('travelers','出行人数'),basic('requirements','服务需求','textarea'),basic('status','跟进状态','select',{options:[{label:'待处理',value:'new'},{label:'已联系',value:'contacted'},{label:'已报价',value:'quoted'},{label:'已完成',value:'closed'}]})]}
fields.guideBookings={label:'导游预约',endpoint:'leads',columns:[['createdAt','提交时间','date'],['bookingDate','预约日期','date'],['contact','联系方式'],['status','状态','status']],fields:[basic('contact','联系方式','text',{required:true}),basic('bookingDate','预约日期','date'),basic('serviceLength','服务时长'),basic('travelers','出行人数'),basic('requirements','服务需求','textarea'),basic('status','跟进状态','select',{options:[{label:'待处理',value:'new'},{label:'已联系',value:'contacted'},{label:'已报价',value:'quoted'},{label:'已完成',value:'closed'}]})]}
fields.miniProgramBookings={label:'小程序预约',endpoint:'leads',columns:[['leadType','预约类型','bookingType',undefined,120],['createdAt','提交时间','date',undefined,170],['bookingDate','预约日期 / 时段','bookingDate',undefined,160],['destination','目的地',undefined,undefined,100],['duration','服务时长',undefined,undefined,110],['travelers','出行人数',undefined,undefined,90],['contactType','联系方式类型','bookingContactType',undefined,120],['route','服务需求',undefined,undefined,250],['contact','联系方式',undefined,undefined,170],['status','跟进状态','status',110]],fields:[basic('contact','联系方式','text',{required:true}),basic('contactType','联系方式类型','select',{options:[{label:'手机号',value:'phone'},{label:'微信',value:'wechat'}]}),basic('destination','目的地'),basic('bookingDate','预约日期','date'),basic('duration','服务时长'),basic('travelers','出行人数'),basic('route','服务需求','textarea',{rows:5}),basic('status','跟进状态','select',{options:[{label:'待处理',value:'new'},{label:'已联系',value:'contacted'},{label:'已报价',value:'quoted'},{label:'已完成',value:'closed'}]})]}
fields.miniprogramTrips={label:'小程序行程',endpoint:'leads',columns:[['createdAt','提交时间','date'],['destination','主题'],['travelers','人数'],['status','状态','status']],fields:fields.leads.fields}
fields.miniprogramUsers={label:'小程序用户',endpoint:'miniprogram-users',columns:[['nickname','用户',undefined,undefined,200],['phoneFull','手机号'],['memberLabel','会员等级','membership'],['createdAt','创建时间','date']],fields:[basic('nickname','用户昵称','text',{required:true}),basic('phone','手机号（选填）')]}
fields.miniprogramOrders={label:'订单管理',endpoint:'miniprogram-orders',editable:false,columns:[['orderNo','订单号'],['nickname','用户'],['productName','商品'],['amount','金额'],['status','状态','badge'],['createdAt','创建时间','date']],fields:[]}
fields.homeBanners.endpoint='home-banners'
fields.miniprogramBanners.endpoint='miniprogram-home-banners'
fields.miniprogramTravelers.endpoint='miniprogram-travelers'
fields.miniprogramDocuments.endpoint='miniprogram-documents'
fields.miniprogramCoupons.endpoint='miniprogram-coupons'
const settingTabs = [
  {name:'site',label:'站点与 SEO',description:'网站名称、默认 SEO、首页文案及联系信息。',fields:[basic('siteName','站点名称'),basic('siteUrl','站点正式网址'),basic('defaultTitle','默认页面标题'),basic('defaultDescription','默认 SEO 描述','textarea',{full:true}),basic('homeEyebrow','首页眉题'),basic('homeTitle','首页标题'),basic('homeDescription','首页描述','textarea',{full:true}),basic('keywords','关键词'),basic('googleVerification','Google 验证码'),basic('robotsPolicy','Robots 策略','select'),basic('wechat','微信号'),basic('phone','联系电话'),basic('email','联系邮箱'),basic('replyHours','回复承诺')]},
  {name:'share',label:'分享图片',description:'维护网站社交分享卡片使用的 OG 图片。',fields:[basic('ogImage','OG 分享图片','image',{full:true})]},
  {name:'serviceFlow',label:'旅行规划师服务费',description:'设置小程序旅行规划师服务的四档人民币费用，按行程天数对应。',fields:[]},
  {name:'destinationBadges',label:'目的地角标',description:'维护小程序首页热门与小众目的地的三语角标文字或自定义图标。',fields:[]},
  {name:'knowledge',label:'景点讲解',description:'统一设置所有景点的试听时长、单篇讲解价格和商品状态。',fields:[]},
]
const templates = {
  country:{title:'国家资料模板',tip:'示例以希腊为例；请按实际国家名称、主图与排序修改。',values:{id:'greece',name:'希腊',nameTw:'希臘',nameEn:'Greece',sort:1,enabled:true,heroImage:'https://sy-mpapp.oss-cn-shenzhen.aliyuncs.com/public/images/santorini.webp'}},
  guide:{title:'导游资料模板',tip:'填写三种语言的姓名、职位与简介，并补齐资质、擅长方向和客户评价。',values:{id:'guide-demo',countryId:'greece',name:'李安娜',nameTw:'李安娜',nameEn:'Anna Li',role:'中文金牌导游',roleTw:'中文金牌導遊',roleEn:'Licensed Chinese-speaking guide',intro:'常驻雅典，专注古典文明与亲子文化体验。',introTw:'常駐雅典，專注古典文明與親子文化體驗。',introEn:'Athens-based guide specializing in classical history and family experiences.',location:'雅典及周边',wechat:'anna-greece',avatar:'guide-demo.webp',fullImage:'guide-demo.webp',eyebrow:'LOCAL EXPERT',proof:'希腊国家持证导游 · 中文服务 10 年',credentials:[{title:'国家持证导游',desc:'希腊官方导游资格，熟悉雅典卫城及国家考古博物馆。'}],directions:[{title:'古典文明深度讲解',subtitle:'雅典卫城与古 Agora',desc:'结合城邦历史与建筑细节，让遗址参观更有脉络。',suitable:'历史爱好者 / 首次到访',duration:'3 小时'}],reviews:[{quote:'讲解生动细致，孩子一路听得很投入。',name:'王女士',meta:'雅典亲子文化之旅'}],featured:true,enabled:false,sort:1}},
  route:{title:'路线填写模板',tip:'先确定目的地、天数和适合人群，再写路线亮点。',values:{title:'雅典 · 圣托里尼经典 8 日',kicker:'古典文明与爱琴海慢旅',days:8,tags:'首次到访 · 亲子 · 文化',desc:'从雅典卫城到圣托里尼日落，串联希腊文明与海岛风景。',image:'santorini.webp',status:'published'}},
  destination:{title:'目的地填写模板',tip:'中英文名称用于多语言页面，请保持拼写一致。',values:{name:'圣托里尼',en:'Santorini',type:'island',image:'santorini.webp',status:'published'}},
  attraction:{title:'景点填写模板',tip:'补充标准名称、城市、图片和可维护的讲解点。',values:{name:'雅典卫城',en:'Acropolis of Athens',city:'athens',cityName:'雅典',type:'landmark',category:'世界文化遗产',tags:'古典文明 · 建筑 · 亲子',image:'athens.webp',summary:'在帕特农神庙前读懂雅典城邦、神话与古典建筑。',highlights:[{name:'帕特农神庙',desc:'雅典卫城核心建筑，可结合建筑比例与城邦历史讲解。'}],exhibits:[{id:'demo-exhibit',name:'帕特农神庙',author:'古典时期',duration:'8 分钟',location:{floor:'山顶',hall:'卫城主殿'}}],guide:{},articles:[],deepDive:{preview:'',locked:[]},status:'published'}},
  itinerary:{title:'甄选路线填写模板',tip:'封面、天数与每日安排应相互匹配。',values:{title:'雅典深度文化 5 日',tag:'短途 · 中转',days:5,crowd:'首次到访 / 亲子 / 文化旅行',cover:'athens.webp',summary:'以雅典为中心安排卫城、博物馆与海岸线的舒缓旅程。',itinerary:[{day:1,title:'抵达雅典 · 城市初见',city:'雅典',desc:'机场接送后漫步普拉卡老城。',attractionIds:[]}],status:'published'}},
  customTrip:{title:'定制行程模板',tip:'示例不覆盖已有每日行程和须知。请按与客户确认的信息选择出行日期。',values:{client:'张先生家庭',title:'张先生希腊亲子定制旅程',travelers:'2 位成人 + 1 位儿童',language:'中文普通话',vehicle:'七座奔驰商务车',guide:'中文金牌司导，兼顾亲子节奏与历史讲解。',days:[{date:'',city:'雅典',slots:[newTripSlot('上午','抵达雅典，接机后前往酒店','机场接机并协助办理入住',['接送','陪同','讲解']),newTripSlot('下午','游览雅典卫城','由中文司导陪同讲解卫城与卫城博物馆',['接送','陪同','讲解','门票'],['acropolis'])]}],notices:[{title:'服务须知',items:['行程内车辆使用费、油费、停车费已包含。','如遇不可抗力导致日程变动，将免费协助调整替代方案。']}],status:'active'}},
  coupons:{title:'优惠券填写模板',tip:'优惠码可自动生成；确认所属用户与有效期。',values:{title:'机场接送立减 €50',description:'适用于雅典机场至市区的首次接送服务。',code:'SY-AIRPORT-50',status:'active'}}
}
fields.countries.template='country'
fields.guides.template='guide'

export default {
  name:'AdminApp',
components:{VisitorGuideEditor,ShopSkuEditor},
  data(){return{tripPeriods,shopProfileVisible:false,shopProfileForm:{promises:['','','']},token:sessionStorage.getItem(TOKEN)||'',password:'',error:'',active:MENU_IDS.has(sessionStorage.getItem(ACTIVE_MENU))?sessionStorage.getItem(ACTIVE_MENU):'overview',guideVisible:false,workflowGuideVisible:false,workflowOpenSections:[workflowGuide[0].title],workflowGuide,membershipDialogVisible:false,membershipSaving:false,membershipEditingUser:null,membershipForm:{type:'auto',expiresAt:''},
    // 商品订单：分页/筛选状态放在一个对象里，菜单进入时按需拉取（不走 loadAll 的全量 routes）。
    shopOrderPanel:{items:[],total:0,page:1,pageSize:20,status:'',q:'',range:[],counts:{},hasMore:false,loading:false,detail:null,detailVisible:false,detailLoading:false,remark:'',busy:false},guideGroups,settingsTab:'site',detailTab:'sections',detailPage:null,vehicleService:null,vehicleView:'list',recents:[],pendingRecent:[],recentsCollapsed:false,detailLocales,vehicleOptionGroups,detailSectionKeys,detailVisitorKeys,detailExhibitFields,detailHighlightFields,detailRouteFields,detailAudioFields,detailAudioCategoryLabels,translatableFieldGroups,attractionView:'list',attractionEditorTab:'basic',recordEditorTab:'basic',vehicleConfigTab:'page',businessService:null,travelGuide:null,travelGuideBaseline:'',businessConfigTab:'page',travelDocFiles:[],travelDocSelectedKey:'',sectionScanBusy:false,embeddedService:'',embeddedLoadingLabel:'',menuOpenSnapshot:(()=>{const saved=sessionStorage.getItem(ACTIVE_MENU);const group=groups.find(item=>item.items.some(entry=>entry[0]===saved));if(!group||group.label==='共同数据')return [];const opened=[group.label];const section=group.sections?.find(item=>item.items.some(entry=>entry[0]===saved));if(section)opened.push(section.index);return opened})(),businessOptionGroups:[{key:'cycle',label:'往返周期'},{key:'duration',label:'陪同时长'},{key:'language',label:'语言需求'},{key:'people',label:'随行人数'}],attractionDestinationFilter:'',audioTrackCategoryFilter:'',audioDestinationFilter:'',expandedAudioGroups:[],destinationLinkSaving:{},data:JSON.parse(JSON.stringify(emptyData)),stats:{},commerce:{},settings:this.defaultSettings(),loading:false,busy:false,mediaUploadProgress:0,mediaUploadKind:'',localAiEnabled:false,aiFillDialogVisible:false,aiFilling:false,aiTranslating:false,aiAttractionName:'',aiEntityType:'attraction',aiProgressMessage:'正在准备…',filterText:'',page:1,pageSize:10,pageSizes:[5,10,20,50,100],groupPages:{},filters:{enabled:'',featured:'',countryId:'',status:'',days:'',type:'',currency:'',priceCny:[null,null],city:'',tag:'',period:[],leadType:'',createdAt:[],bookingDate:[],member:'',productType:'',relation:'',visaStatus:'',expiry:[],expiresAt:[]},editor:null,editorListPosition:null,bookingDetail:null,bookingDetailVisible:false,editorBaseline:'',destinationAttractionSearch:'',destinationShowAllCities:false,selectedAttractionIds:[],batchBusy:false,publicationResults:[],publicationChecking:false,publicationCheckedAt:'',apiOrigin:window.location.origin,form:{},jsonFields:{},dateRange:[],jsonError:'',confirmVisible:false,confirmText:'',confirmHandler:null,menuGroups:groups,rowStatusOptions:[{label:'发布',value:'published'},{label:'下架',value:'unpublished'}],settingTabs}},
  computed:{
    shopOrderCountChips(){const counts=this.shopOrderPanel.counts||{};return [{key:'',label:'全部',count:counts.all||0},...shopOrderStatusOptions.map(option=>({key:option.value,label:option.label,count:counts[option.value]||0}))]},
    // 模板只能访问 data / computed / methods，所以把模块常量包一层。
    shopOrderStatusOptions(){return shopOrderStatusOptions},
    ticketAttachments(){return Array.isArray(this.form?.attachments)?this.form.attachments:[]},
    ticketUploading(){return this.busy},
    editorDirty(){return Boolean(this.editor)&&(this.editorState()!==this.editorBaseline||(this.active==='miniprogramServiceEntries'&&this.form.key==='travel-guide'&&Boolean(this.travelGuideBaseline)&&JSON.stringify(this.travelGuide)!==this.travelGuideBaseline))},
    destinationSortRank(){if(this.active!=='destinations')return{};const groups={};for(const row of this.filteredItems){const key=String(row.type||'__none__');(groups[key]=groups[key]||[]).push(row)}const rank={};for(const key of Object.keys(groups)){groups[key].sort((a,b)=>(Number.isFinite(Number(a.sort))?Number(a.sort):Number.MAX_SAFE_INTEGER)-(Number.isFinite(Number(b.sort))?Number(b.sort):Number.MAX_SAFE_INTEGER)||String(a.name||'').localeCompare(String(b.name||''),'zh-CN'));groups[key].forEach((row,index)=>{rank[row.id]=index+1})}return rank},
    attractionEditorFieldGroups(){return attractionEditorFieldGroups},
    recordEditorGroups(){return this.editor?.editorGroups||[]},
    activeRecordEditorGroup(){return this.recordEditorGroups.find(group=>group.key===this.recordEditorTab)||null},
    activeAttractionEditorGroup(){return attractionEditorFieldGroups.find(group=>group.key===this.attractionEditorTab)||attractionEditorFieldGroups[0]},
    destinationFormLinks(){return this.destinationLinkState(this.form)},
    destinationAttractionOptions(){
      const selected=this.asArray(this.form.attractionIds),country=this.form.countryId||'greece',city=this.form.cityId||this.destinationFormLinks.cityId,q=this.destinationAttractionSearch.trim().toLowerCase()
      const items=(this.data.attractions||[]).filter(item=>(item.countryId||'greece')===country||selected.includes(item.id)).slice()
      for(const id of selected)if(!items.some(item=>item.id===id))items.push({id,name:'已失效景点 · '+id,status:'missing'})
      return items.filter(item=>(!city||this.destinationShowAllCities||item.city===city||selected.includes(item.id))&&(!q||[item.name,item.en,item.id].some(value=>String(value||'').toLowerCase().includes(q))))
    },
    allPageAttractionsSelected(){return this.paginatedItems.length>0&&this.paginatedItems.every(row=>this.selectedAttractionIds.includes(row.id))},
    activeGroupLabel(){const group=(this.menuGroups||[]).find(item=>item.items.some(entry=>entry[0]===this.active));return group&&group.label!=='共同数据'?group.label:''},
    recentMenuIds(){return this.recents},
    recentMenuItems(){return this.recentMenuIds.map(id=>{const meta=describeMenu(this.menuGroups,id);return meta?{id,label:meta.label,group:meta.group}:null}).filter(Boolean)},
    currentMenu(){const pair=groups.flatMap(g=>g.items).find(item=>item[0]===this.active);const config=fields[this.active]||{};return{id:this.active,label:pair?pair[1]:'总览',icon:pair?pair[2]:'',...config,columns:(config.columns||[]).map(column=>({key:column[0],label:column[1],type:column[2],width:column[3],minWidth:column[4]})),editable:config.editable!==false&&!!config.fields?.length,eyebrow:'CONTENT MANAGEMENT'}},
    aiEntityLabel(){return({attractions:'景点',routes:'路线',destinations:'目的地'})[this.aiEntityType]||'内容'},
    aiNameLabel(){return({attractions:'景点名称',routes:'路线名称',destinations:'目的地名称'})[this.aiEntityType]||'名称'},
    aiNamePlaceholder(){return({attractions:'例如：雅典卫城',routes:'例如：雅典古城与爱琴海 8 日游',destinations:'例如：圣托里尼'})[this.aiEntityType]||'请输入名称'},
    aiFillDescription(){return({attractions:'仅将名称发送至 SenseNova 6.8 Flash Lite。会生成基本资料、亮点、讲解点、参观服务、文史文章和深度内容；图片、关联及发布状态会保留。',routes:'仅将路线名称发送至 SenseNova 6.8 Flash Lite。会生成路线副标题、天数、主题标签和路线介绍；图片、目的地/行程关联及发布状态会保留。',destinations:'仅将目的地名称发送至 SenseNova 6.8 Flash Lite。会生成规范中英文名称和目的地分类；图片、城市/景点关联及发布状态会保留。'})[this.aiEntityType]||''},
    statusOptionsForCurrent(){const f=fields[this.active]?.fields?.find(x=>x.key==='status');return f?.options==='publish'?publish:(Array.isArray(f?.options)?f.options:this.rowStatusOptions)},
    vehicleInquiries(){return(this.data.leads||[]).filter(x=>x.leadType==='vehicle-consultation')},
    items(){if(this.active==='miniprogramTrips')return(this.data.leads||[]).filter(x=>this.isMiniBooking(x)&&['customization','business-travel'].includes(x.leadType));if(this.active==='cities')return this.data.cities;if(this.active==='leads')return this.data.leads;if(this.active==='guideBookings')return this.data.guideBookings;if(this.active==='miniProgramBookings')return(this.data.miniProgramBookings||[]).map(normalizeMiniProgramBooking);if(this.active==='miniprogramUsers')return this.data.miniprogramUsers;if(this.active==='miniprogramOrders')return(this.data.miniprogramOrders||[]).map(order=>this.normalizeAdminOrder(order));return this.data[this.active]||[]},
    attractionDestinationOptions(){return[{label:'未关联目的地',value:'__unassigned_destination__'},...(this.data.destinations||[]).filter(destination=>destination?.id).map(destination=>({value:String(destination.id),label:[destination.name||'未命名目的地',this.destinationCityLabel(destination),`destinationId: ${destination.id}`].join(' · ')}))]},
    associationDestinationOptions(){return(this.data.destinations||[]).filter(destination=>destination?.id).map(destination=>({value:String(destination.id),label:[destination.name||'未命名目的地',this.destinationCityLabel(destination)].join(' · ')}))},
    visibleAttractionGroups(){
      if(this.active!=='attractions')return[]
      const attractions=this.filteredItems
      const destinations=(this.data.destinations||[]).filter(destination=>destination?.id)
      const groups=destinations.map(destination=>{
        const linkedIds=new Set(this.destinationAttractionIds(destination))
        return{key:`destination:${destination.id}`,title:destination.name||'未命名目的地',destinationId:String(destination.id),cityId:String(destination.cityId||''),items:attractions.filter(attraction=>linkedIds.has(String(attraction.id||'')))}
      })
      const linkedAttractionIds=new Set(destinations.flatMap(destination=>this.destinationAttractionIds(destination)))
      const unassigned=attractions.filter(attraction=>!linkedAttractionIds.has(String(attraction.id||'')))
      const unassignedGroup={key:'destination:unassigned',title:'未关联目的地',destinationId:'',cityId:'',items:unassigned}
      let visible=groups.filter(group=>group.items.length>0)
      if(unassigned.length)visible.push(unassignedGroup)
      if(this.attractionDestinationFilter==='__unassigned_destination__')return[unassignedGroup]
      if(this.attractionDestinationFilter)return groups.filter(group=>group.destinationId===String(this.attractionDestinationFilter))
      return visible
    },
    availableFilters(){return(listFilterKeys[this.active]||[]).map(key=>{const type=listDateFilterKeys.includes(key)?'daterange':listNumberFilterKeys.includes(key)?'numberrange':'select';let options=[];if(type==='select'){if(['status','enabled'].includes(key))options=this.active==='miniprogramOrders'?[{label:'待支付',value:'pending'},{label:'已支付',value:'paid'},{label:'失败',value:'failed'},{label:'已关闭 / 过期',value:'expired'}]:this.statusOptionsForCurrent;else if(key==='featured')options=[{label:'首页推荐',value:true},{label:'普通展示',value:false}];else if(key==='member')options=[{label:'有效年会员',value:'member'},{label:'普通用户',value:'regular'}];else{const values=[...new Set(this.items.map(row=>this.filterValue(row,key)).filter(value=>value!==''&&value!=null))];options=values.map(value=>({value,label:this.filterOptionLabel(key,value)})).sort((a,b)=>a.label.localeCompare(b.label,'zh-CN'))}}const label=key==='createdAt'&&['leads','guideBookings','miniProgramBookings','miniprogramTrips'].includes(this.active)?'提交日期':key==='source'?'来源':key==='sort'?'排序权重':listFilterLabels[key]||key;return{key,type,label,options}}).filter(filter=>this.items.length>0&&(filter.type==='daterange'?this.items.some(row=>this.filterValue(row,filter.key)):filter.type==='numberrange'?this.items.some(row=>Number.isFinite(Number(this.filterValue(row,filter.key)))):(['status','enabled','featured','member'].includes(filter.key)||filter.options.length>1)))},
    audioTrackCategoryTabs(){const categories=[{key:'',label:'全部音频'},{key:'route',label:'路线导览'},{key:'online',label:'专业介绍'},{key:'expert',label:'游览攻略'},{key:'heritage',label:'文史节目'}];return categories.map(tab=>({...tab,count:tab.key?this.items.filter(row=>row.category===tab.key).length:this.items.length}))},
    audioTrackCategoryCount(){return this.audioTrackCategoryFilter?this.items.filter(row=>row.category===this.audioTrackCategoryFilter).length:this.items.length},
    heritageAlbumGroups(){
      if(this.active!=='audioTracks'||this.audioTrackCategoryFilter!=='heritage')return[]
      const tracks=this.filteredItems,albums=(this.data.audioAlbums||[]).slice().sort((a,b)=>(Number(a.sort)||0)-(Number(b.sort)||0)||String(a.title||a.id).localeCompare(String(b.title||b.id),'zh-CN'))
      const groups=albums.map(album=>({key:`album:${album.id}`,title:this.localizedText(album.title)||album.id,albumId:String(album.id),items:tracks.filter(track=>String(track.albumId||'')===String(album.id))}))
      const albumIds=new Set(albums.map(album=>String(album.id))),unassigned=tracks.filter(track=>!albumIds.has(String(track.albumId||'')))
      if(unassigned.length)groups.push({key:'album:unassigned',title:'未关联专辑',albumId:'',unassigned:true,items:unassigned})
      return groups
    },
    audioDestinationLookup(){
      const lookup=Object.create(null)
      ;(this.data.destinations||[]).filter(destination=>destination?.id).forEach(destination=>this.destinationAttractionIds(destination).forEach(attractionId=>{if(!lookup[attractionId])lookup[attractionId]=[];lookup[attractionId].push(String(destination.id))}))
      return lookup
    },
    audioDestinationOptions(){
      if(this.active!=='audioTracks')return[]
      const tracks=this.items.filter(track=>track.category==='online'),destinations=(this.data.destinations||[]).filter(destination=>destination?.id)
      const options=destinations.map(destination=>{const count=tracks.filter(track=>this.audioDestinationIdsForTrack(track).includes(String(destination.id))).length;return{value:String(destination.id),name:destination.name||'未命名目的地',count}}).filter(option=>option.count>0).map(option=>({value:option.value,label:`${option.name} (${option.count})`}))
      const unassigned=tracks.filter(track=>!this.audioDestinationIdsForTrack(track).length).length
      if(unassigned)options.push({value:'__unassigned_destination__',label:`未关联目的地 (${unassigned})`})
      return options
    },
    onlineDestinationGroups(){
      if(this.active!=='audioTracks'||this.audioTrackCategoryFilter!=='online')return[]
      const tracks=this.filteredItems,destinations=(this.data.destinations||[]).filter(destination=>destination?.id)
      const groupFor=(destination,items,unassigned=false)=>{
        const grouped=new Map()
        items.forEach(track=>{const attractionId=String(track.attractionId||''),attraction=(this.data.attractions||[]).find(item=>String(item.id)===attractionId),key=attractionId||`missing:${track.id}`;if(!grouped.has(key))grouped.set(key,{key,title:attraction?.name|| (attractionId?`景点记录缺失 · ${attractionId}`:'未关联景点'),items:[]});grouped.get(key).items.push(track)})
        return{key:unassigned?'destination:unassigned':`destination:${destination.id}`,title:unassigned?'未关联目的地':destination.name||'未命名目的地',unassigned,attractions:[...grouped.values()],trackCount:items.length}
      }
      const groups=destinations.map(destination=>groupFor(destination,tracks.filter(track=>this.audioDestinationIdsForTrack(track).includes(String(destination.id))))).filter(group=>group.trackCount)
      const unassigned=tracks.filter(track=>!this.audioDestinationIdsForTrack(track).length);if(unassigned.length)groups.push(groupFor(null,unassigned,true))
      return groups
    },
    hasActiveFilters(){return Boolean(this.filterText.trim())||(this.active==='audioTracks'&&(Boolean(this.audioTrackCategoryFilter)||Boolean(this.audioDestinationFilter)))||Object.values(this.filters).some(value=>Array.isArray(value)?value.some(item=>item!==''&&item!=null):Boolean(value))},
    filteredItems(){const q=this.filterText.trim().toLowerCase();return this.items.filter(row=>{if(this.active==='audioTracks'&&!matchesAttractionAudio(row,this.filters.attractionId))return false;if(this.active==='audioTracks'&&this.audioTrackCategoryFilter&&row.category!==this.audioTrackCategoryFilter)return false;if(this.active==='audioTracks'&&this.audioTrackCategoryFilter==='online'&&this.audioDestinationFilter){const destinationIds=this.audioDestinationIdsForTrack(row);if(this.audioDestinationFilter==='__unassigned_destination__'?destinationIds.length>0:!destinationIds.includes(String(this.audioDestinationFilter)))return false}if(q&&!this.audioTrackMatchesQuery(row,q))return false;for(const filter of this.availableFilters){const selected=this.filters[filter.key];if(filter.type==='daterange'){if(selected?.length===2&&!this.matchesDateRange(row,filter.key,selected))return false}else if(filter.type==='numberrange'){const raw=this.filterValue(row,filter.key);if(raw==null||raw===''||!Number.isFinite(Number(raw)))return false;const number=Number(raw);if((selected?.[0]!=null&&number<selected[0])||(selected?.[1]!=null&&number>selected[1]))return false}else if(selected!==''&&selected!=null&&String(this.filterValue(row,filter.key))!==String(selected))return false}return true}).sort((a,b)=>{if(this.active!=='destinations')return 0;const order=(this.data.destinationCategories||[]).map(c=>c.key);const ia=order.indexOf(String(a.type||'')),ib=order.indexOf(String(b.type||''));if(ia!==ib)return (ia<0?999:ia)-(ib<0?999:ib);const sa=Number.isFinite(Number(a.sort))?Number(a.sort):Number.MAX_SAFE_INTEGER;const sb=Number.isFinite(Number(b.sort))?Number(b.sort):Number.MAX_SAFE_INTEGER;return sa-sb||String(a.name||'').localeCompare(String(b.name||''),'zh-CN')})},
    currentPage(){return Math.min(this.page,Math.max(1,Math.ceil(this.filteredItems.length/this.pageSize)))},
    paginatedItems(){return this.filteredItems.slice((this.currentPage-1)*this.pageSize,this.currentPage*this.pageSize)},
    statCards(){return[{label:'已发布路线',value:this.stats.routes||0},{label:'目的地',value:this.stats.destinations||0},{label:'全部线索',value:this.stats.leads||0},{label:'待处理',value:this.stats.pendingLeads||0},{label:'导游预约',value:this.stats.guideBookings||0},{label:'小程序预约',value:this.stats.miniProgramBookings||0},{label:'已支付订单',value:this.commerce.totals?.paidOrderCount||0},{label:'有效年会员',value:this.commerce.totals?.memberCount||0}]},
    commerceRows(){return[['today','今天'],['last7Days','近 7 天'],['last30Days','近 30 天']].map(([key,label])=>({label,...(this.commerce.windows?.[key]||{})}))},
    miniUserSummary(){const src=this.stats.miniUsers||{};const total=Number(src.totalUsers)||0;const share=(value)=>{const n=Number(value)||0;return total?`${Math.round((n/total)*1000)/10}%`:'0%'};const phone=Number(src.phoneBoundUsers)||0;const members=Number(src.memberUsers)||0;const ordinary=Number(src.ordinaryUsers)||0;const phoneRate=Number(src.phoneBoundRate);return{total,phone,members,ordinary,phoneShare:Number.isFinite(phoneRate)?`${phoneRate}%`:share(phone),memberShare:share(members),ordinaryShare:share(ordinary)}},
    miniUserRows(){const src=this.stats.miniUsers||{};const total=Number(src.totalUsers)||0;return[['today','今天'],['last7Days','近 7 天'],['last30Days','近 30 天']].map(([key,label])=>{const newUsers=Number(src.windows?.[key]?.newUsers)||0;return{label,newUsers,share:total?`${Math.round((newUsers/total)*1000)/10}%`:'0%'}})},
    formRules(){const result={};(this.editor?.fields||[]).filter(f=>f.required).forEach(f=>{result[f.key]=[{required:true,message:'请填写'+f.label,trigger:'blur'}]});return result}
  },
  watch:{
    filterText(){this.resetPagination()},
    filters:{handler(){this.resetPagination()},deep:true},
    attractionDestinationFilter(){this.resetPagination()},
    audioDestinationFilter(){this.resetPagination()},
    attractionView(){this.resetPagination()},
    active(value){sessionStorage.setItem(ACTIVE_MENU,value);this.selectedAttractionIds=[]},
  },
  created(){this.recents=readRecents(sessionStorage,MENU_IDS);this.pendingRecent=this.recents.slice();try{this.recentsCollapsed=sessionStorage.getItem(RECENTS_COLLAPSED_KEY)==='1'}catch{this.recentsCollapsed=false}if(this.token){this.loadAll();this.checkLocalAiAvailability();if(this.active==='attractionDetailPage')this.loadDetailPage();if(this.active==='miniprogramServiceEntries')this.preloadEmbeddedServices()}},
  mounted(){window.addEventListener('beforeunload',this.handleBeforeUnload);document.addEventListener('paste',this.handleTicketPaste)},
  beforeDestroy(){window.removeEventListener('beforeunload',this.handleBeforeUnload);document.removeEventListener('paste',this.handleTicketPaste)},
  updated(){this.applyTagCaps()},
  methods:{
    // Records the visit for the NEXT page load only. The visible list is frozen for this
    // session so entries do not reorder or jump under the cursor while working.
    rememberRecent(id){if(!id)return;this.pendingRecent=pushRecent(this.pendingRecent,id);writeRecents(sessionStorage,this.pendingRecent)},
    toggleRecents(){this.recentsCollapsed=!this.recentsCollapsed;try{sessionStorage.setItem(RECENTS_COLLAPSED_KEY,this.recentsCollapsed?'1':'0')}catch{}},
    clearRecentMenu(){clearRecents(sessionStorage);this.pendingRecent=[];this.recents=[];this.$message.success('已清空最近访问；下次刷新后生效')},
    editMembership(row){const suggested=new Date(Date.now()+365*24*60*60*1000).toISOString().slice(0,10);this.membershipEditingUser=row;this.membershipForm={type:['auto','none','annualMembership'].includes(row.membershipOverrideType)?row.membershipOverrideType:'auto',expiresAt:(row.membershipOverrideExpiresAt||'').slice(0,10)||suggested};this.membershipDialogVisible=true},
    handleMembershipTypeChange(type){if(type==='annualMembership'&&!this.membershipForm.expiresAt)this.membershipForm.expiresAt=new Date(Date.now()+365*24*60*60*1000).toISOString().slice(0,10)},
    async saveMembershipOverride(){if(this.membershipSaving||!this.membershipEditingUser)return;const user=this.membershipEditingUser,type=this.membershipForm.type;if(type==='none'&&user.member&&!await this.confirm('将立即把该用户的访问权限调整为普通用户。已有支付订单会保留，但会员讲解权限会按普通用户计算。确认继续？'))return;if(type==='annualMembership'&&!this.membershipForm.expiresAt){this.$message.warning('请选择年会员到期日期');return}this.membershipSaving=true;try{await this.request('/admin/miniprogram-users/'+encodeURIComponent(user.id)+'/membership',{method:'PATCH',body:JSON.stringify({type,expiresAt:this.membershipForm.expiresAt})});this.membershipDialogVisible=false;this.membershipEditingUser=null;await this.loadAll();this.$message.success('用户会员等级已更新')}catch(error){this.$message.error(error.message)}finally{this.membershipSaving=false}},
    attractionEditorFieldGroup(fieldKey){return attractionFieldGroup(fieldKey)},
    async openAttractionAudio(category){const id=this.form.id;if(!id){this.$message.warning('请先保存新景点，再管理对应音频');return}if(!await this.selectMenu('audioTracks'))return;this.selectAudioTrackCategory(category);this.$set(this.filters,'attractionId',id)},
    async openAudioHow(){if(await this.selectMenu('attractionDetailPage'))this.detailTab='audioHow'},
    recordEditorFieldGroup(fieldKey){const group=this.recordEditorGroups.find(item=>item.fields.includes(fieldKey));return group?.key||''},
    focusRecordEditorTab(index){const groups=this.recordEditorGroups;const count=groups.length;if(!count)return;const target=groups[(index+count)%count];this.recordEditorTab=target.key;this.$nextTick(()=>this.$el.querySelector('#record-editor-tab-'+target.key)?.focus())},
    focusAttractionTab(index){const count=attractionEditorFieldGroups.length;const target=attractionEditorFieldGroups[(index+count)%count];this.attractionEditorTab=target.key;this.$nextTick(()=>this.$el.querySelector('#attraction-editor-tab-'+target.key)?.focus())},
    destinationCityLabel(destination){const cityId=String(destination.cityId||'').trim(),city=(this.data.cities||[]).find(item=>item.id===cityId);return cityId?(city?`城市：${city.name||cityId} (${cityId})`:`城市主数据缺失 (${cityId})`):'未关联城市 ID'},
    // 多选控件默认只折叠为 1 个标签；此处改为最多显示 5 个，超出部分用内联“+N”标签折叠。
    applyTagCaps(){const hosts=this.$el?Array.from(this.$el.querySelectorAll('[data-tag-cap]')):[];hosts.forEach((host)=>{const tagsBox=host.querySelector('.el-select__tags');if(!tagsBox)return;const max=Number(host.getAttribute('data-tag-max'))||5;const count=Number(host.getAttribute('data-tag-cap'))||0;const sizeClass=host.classList.contains('el-select--mini')||host.classList.contains('el-select--small')?'el-tag--mini':'el-tag--small';const tags=Array.from(tagsBox.querySelectorAll('.el-tag')).filter(node=>!node.classList.contains('sy-tag-cap'));tags.forEach((tag,index)=>{tag.style.display=index>=max?'none':''});let chip=tagsBox.querySelector('.sy-tag-cap');if(count>max){if(!chip){chip=document.createElement('span');const input=tagsBox.querySelector('input');if(input)tagsBox.insertBefore(chip,input);else tagsBox.appendChild(chip)}chip.className=`el-tag el-tag--info ${sizeClass} sy-tag-cap`;chip.textContent=`+${count-max}`}else if(chip){chip.remove()}})},
    imageGuidance(entity,key,nestedKey,required=false){const lookup=`${entity}.${nestedKey?`${key}.${nestedKey}`:key}`;const size=imageGuidanceByField[lookup]||'建议使用清晰、主体居中的横图；预览区域会显示实际上传结果。';return `${required?'必填':'选填'} · ${size} 支持 PNG / JPG / WebP，单张最大 6MB。`},
    normalizeAdminOrder(order){const user=(this.data.miniprogramUsers||[]).find(item=>item.id===order.userId);const names={attraction:'景点单篇讲解',city:'城市景点通行',album:'文史专辑（已停售）',expertTrack:'真人讲解（已停售）',annualMembership:'年会员',membership:'终身会员'};const rawAmount=order.amountTotal!==undefined&&order.amountTotal!==null&&order.amountTotal!==''?Number(order.amountTotal)/100:Number(order.price);const currency=String(order.currency||'CNY').toUpperCase();return{...order,orderNo:order.orderNo||order.outTradeNo||order.id||'',nickname:order.nickname||order.userNickname||user?.nickname||order.userId||'未知用户',productName:order.productName||order.name||order.description||names[order.productType]||order.productType||'未知商品',amount:order.amount!==undefined&&order.amount!==null&&order.amount!==''?order.amount:(Number.isFinite(rawAmount)?`${currency==='CNY'?'¥':`${currency} `}${rawAmount.toFixed(2)}`:'')}},
    shopGiftCardText(value){return value === true ? '附祝福卡' : value === false ? '不附卡' : '卡片未指定'},
    shopOrderStatusTag(status){return shopOrderStatusTagTypes[status] ?? 'info'},
    shopOrderStatusLabel(status){return (shopOrderStatusOptions.find(option=>option.value===status)||{}).label || status || ''},
    shopOrderAddressText(address){if(!address)return '—';const text=[address.province,address.city,address.district,address.detail].map(value=>String(value||'').trim()).filter(Boolean).join(' ');return text||'—'},
    async loadShopOrders(reset){if(!this.token)return;const panel=this.shopOrderPanel;if(reset)panel.page=1;panel.loading=true;try{const params=new URLSearchParams({page:String(panel.page),pageSize:String(panel.pageSize)});if(panel.status)params.set('status',panel.status);if(String(panel.q||'').trim())params.set('q',String(panel.q).trim());if(Array.isArray(panel.range)&&panel.range[0]&&panel.range[1]){params.set('from',panel.range[0]);params.set('to',panel.range[1])}const result=await this.request('/admin/shop-orders?'+params.toString());panel.items=result?.items||[];panel.total=result?.total||0;panel.counts=result?.counts||{};panel.hasMore=result?.hasMore===true}catch(error){this.$message.error('订单加载失败：'+error.message)}finally{panel.loading=false}},
    reloadShopOrders(){return this.loadShopOrders(true)},
    filterShopOrdersByStatus(key){this.shopOrderPanel.status=key||'';return this.loadShopOrders(true)},
    changeShopOrderPage(page){this.shopOrderPanel.page=page;return this.loadShopOrders()},
    changeShopOrderPageSize(size){this.shopOrderPanel.pageSize=size;this.shopOrderPanel.page=1;return this.loadShopOrders()},
    async openShopOrder(row){const panel=this.shopOrderPanel;panel.detail=row;panel.detailVisible=true;panel.detailLoading=true;panel.remark='';try{panel.detail=await this.request('/admin/shop-orders/'+encodeURIComponent(row.id))}catch(error){this.$message.error('订单详情加载失败：'+error.message)}finally{panel.detailLoading=false}},
    async changeShopOrderStatus(next){const panel=this.shopOrderPanel,order=panel.detail;if(!order||panel.busy)return;if(next==='cancelled'&&!await this.confirm('取消订单会立即回补库存，且不可撤销。确认取消这张订单？'))return;panel.busy=true;try{const remark=String(panel.remark||'').trim();const updated=await this.request('/admin/shop-orders/'+encodeURIComponent(order.id),{method:'PATCH',body:JSON.stringify({status:next,...(remark?{adminNote:remark}:{})})});panel.detail=updated;panel.remark='';await this.loadShopOrders();this.$message.success('订单已标记为「'+(updated.statusLabel||next)+'」')}catch(error){this.$message.error(error.message)}finally{panel.busy=false}},
    async saveShopOrderRemark(){const panel=this.shopOrderPanel,order=panel.detail,text=String(panel.remark||'').trim();if(!order||!text||panel.busy)return;panel.busy=true;try{const updated=await this.request('/admin/shop-orders/'+encodeURIComponent(order.id),{method:'PATCH',body:JSON.stringify({adminNote:text})});panel.detail=updated;panel.remark='';await this.loadShopOrders();this.$message.success('后台备注已保存')}catch(error){this.$message.error(error.message)}finally{panel.busy=false}},
    rowKey(row){return row.id||row.key||row.orderNo||row.openid||undefined},
    destinationAttractionIds(destination){
      const hasExplicitIds=Array.isArray(destination.attractionIds)||Object.prototype.hasOwnProperty.call(destination,'attractionId')
      if(hasExplicitIds){const ids=Array.isArray(destination.attractionIds)?destination.attractionIds:(destination.attractionId?[destination.attractionId]:[]);return ids.map(id=>String(id??'')).filter(Boolean)}
      const cityId=String(destination.cityId||'').trim()
      return cityId?(this.data.attractions||[]).filter(attraction=>String(attraction.city||'')===cityId).map(attraction=>String(attraction.id||'')).filter(Boolean):[]
    },
    audioDestinationIdsForTrack(track){
      const attractionId=String(track?.attractionId||'')
      return attractionId?this.audioDestinationLookup[attractionId]||[]:[]
    },
    audioTrackMatchesQuery(track,query){
      if(this.active!=='audioTracks'||!query)return JSON.stringify(track).toLowerCase().includes(query)
      const album=(this.data.audioAlbums||[]).find(item=>String(item.id)===String(track.albumId||'')),attraction=(this.data.attractions||[]).find(item=>String(item.id)===String(track.attractionId||'')),destinationIds=this.audioDestinationIdsForTrack(track),destinations=(this.data.destinations||[]).filter(item=>destinationIds.includes(String(item.id)))
      const context=[album?.title,attraction?.name,...destinations.map(item=>item.name)].map(value=>this.localizedText(value)).join(' ')
      return(JSON.stringify(track)+' '+context).toLowerCase().includes(query)
    },
    destinationLinkState(row={}){
      const country=row.countryId||'greece',cities=(this.data.cities||[]).filter(item=>(item.countryId||'greece')===country&&item.status!=='archived'),attractions=(this.data.attractions||[]).filter(item=>(item.countryId||'greece')===country&&item.status==='published')
      const configured=Object.prototype.hasOwnProperty.call(row,'attractionIds')||Object.prototype.hasOwnProperty.call(row,'attractionId'),requested=[...new Set((Array.isArray(row.attractionIds)?row.attractionIds:typeof row.attractionIds==='string'?this.listValue(row.attractionIds):row.attractionId?[row.attractionId]:[]).map(id=>String(id||'').trim()).filter(Boolean))],valid=requested.filter(id=>attractions.some(item=>item.id===id)),explicit=String(row.cityId||'').trim()
      let city=cities.find(item=>item.id===(explicit||row.id))
      if(!city)city=valid.map(id=>cities.find(item=>item.id===attractions.find(attraction=>attraction.id===id)?.city)).find(Boolean)
      const ids=configured?valid:city?attractions.filter(item=>item.city===city.id).map(item=>item.id):[],issues=[]
      if(!city)issues.push('未关联有效城市：请在第 1 步选择城市；没有该城市时先到「城市与价格」新增。')
      else if(city.enabled===false||['disabled','inactive','archived','draft'].includes(String(city.status||'').trim().toLowerCase()))issues.push('城市处于停用或草稿状态，小程序会隐藏该目的地；请到「城市与价格」检查。')
      if(!ids.length)issues.push(requested.length?'已选景点均不可公开：可能未发布、已删除或属于其他国家，请至少关联一个已发布景点。':'尚未关联景点：请在第 2 步勾选至少一个已发布景点。')
      if(this.data.destinationTypes.length&&!this.data.destinationTypes.some(item=>item.id===row.type&&item.enabled!==false))issues.push('分类未启用或不存在：请检查下方「分类」是否为已启用的目的地分类 key。')
      if(row.status!=='published')issues.push('目的地尚未发布：完善关联后，将下方「发布状态」设为发布再保存。')
      return{cityId:city?.id||'',attractionIds:ids,requestedIds:requested,linkedCount:configured?requested.length:ids.length,publicCount:ids.length,issues,ready:issues.length===0,label:!city?'待选择城市':issues.some(issue=>issue.startsWith('城市处于'))?'城市待启用':!ids.length?'待关联已发布景点':issues.some(issue=>issue.startsWith('分类未'))?'分类待启用':row.status!=='published'?'目的地未发布':'关联已就绪'}
    },
    destinationAttractionName(id){return(this.data.attractions||[]).find(item=>item.id===id)?.name||'已失效 · '+id},
    destinationAttractionNote(item){const city=(this.data.cities||[]).find(city=>city.id===item.city);return[(item.countryId||'greece')!==(this.form.countryId||'greece')?'其他国家':item.status==='published'?'已发布':item.status==='missing'?'记录不存在':'未发布 / 下架',city?.name||item.city||'未填城市'].join(' · ')},
    removeDestinationAttraction(id){if(!this.busy)this.$set(this.form,'attractionIds',this.asArray(this.form.attractionIds).filter(value=>value!==id))},
    editDestinationLinks(row){this.openEditor(row,false);this.$nextTick(()=>{this.$refs.destinationLinks?.scrollIntoView({behavior:'smooth',block:'start'});this.$refs.destinationLinks?.focus({preventScroll:true})})},
    async confirmDestinationPublish(row){const state=this.destinationLinkState(row);return row.status!=='published'||state.ready||await this.confirm('该目的地尚未满足展示条件：\n'+state.issues.join('\n')+'\n\n可以先保存资料再完善关联。确认仍要保存吗？')},
    linkedDestinationIdsForAttraction(attractionId){if(!attractionId)return[];const id=String(attractionId);return(this.data.destinations||[]).filter(destination=>this.destinationAttractionIds(destination).includes(id)).map(destination=>String(destination.id))},
    async syncAttractionDestinationLinks(attractionId,requestedIds){
      if(!attractionId)throw new Error('景点 ID 缺失，无法保存关联')
      const validIds=new Set(this.associationDestinationOptions.map(option=>option.value))
      const desired=new Set((Array.isArray(requestedIds)?requestedIds:[]).map(String).filter(id=>validIds.has(id)))
      const changes=(this.data.destinations||[]).filter(destination=>destination?.id).map(destination=>{
        const id=String(destination.id),before=this.destinationAttractionIds(destination),has=before.includes(String(attractionId)),want=desired.has(id)
        if(has===want)return null
        const after=want?[...new Set([...before,String(attractionId)])]:before.filter(item=>item!==String(attractionId))
        return{ id,before,after }
      }).filter(Boolean)
      const applied=[]
      try{for(const change of changes){await this.request('/admin/destinations/'+encodeURIComponent(change.id),{method:'PATCH',body:JSON.stringify({attractionIds:change.after,attractionId:change.after[0]||''})});applied.push(change)}}
      catch(error){let rollbackError=null;for(const change of applied.reverse()){try{await this.request('/admin/destinations/'+encodeURIComponent(change.id),{method:'PATCH',body:JSON.stringify({attractionIds:change.before,attractionId:change.before[0]||''})})}catch(rollback){rollbackError=rollback}}if(rollbackError)throw new Error(error.message+'；部分关联回滚失败，请重新加载核对');throw error}
    },
    newExperience(item={}){return{id:'',title:'',label:'',nameEn:'',subtitle:'',shareType:'',desc:'',image:'',notice:'',status:'published',enabled:true,...item,points:Array.isArray(item.points)?item.points:[]}},
    settingListText(item){return typeof item==='string'?item:item?.text??item?.title??''},
    weatherTemperature(city){return city.temperature??city.temp??''},
    updateSettingListText(list,index,value){const item=list[index];if(item&&typeof item==='object')this.$set(item,Object.prototype.hasOwnProperty.call(item,'text')?'text':'title',value);else this.$set(list,index,value)},
    updateWeatherTemperature(city,value){this.$set(city,Object.prototype.hasOwnProperty.call(city,'temperature')?'temperature':Object.prototype.hasOwnProperty.call(city,'temp')?'temp':'temperature',value)},
    destinationBadgeSettings(value){
      const current=value&&typeof value==='object'&&!Array.isArray(value)?value:{}
      return{...current,...Object.fromEntries(['featured','hiddenGem'].map(key=>{
        const badge=current[key]&&typeof current[key]==='object'&&!Array.isArray(current[key])?current[key]:{}
        return[key,{...badge,...Object.fromEntries(['text','textTw','textEn','icon'].map(field=>[field,typeof badge[field]==='string'?badge[field]:'']))}]
      }))}
    },
    defaultSettings(){return{siteName:'',siteUrl:'',defaultTitle:'',defaultDescription:'',homeEyebrow:'',homeTitle:'',homeDescription:'',keywords:'',ogImage:'',googleVerification:'',robotsPolicy:'index,follow',wechat:'',phone:'',email:'',replyHours:'',serviceFlowFees:[388,588,788,1168],experiences:[],destinationBadges:this.destinationBadgeSettings(),travelTools:{visa:{title:'',summary:'',url:'',checklist:[]},eurCny:null,rateUpdatedAt:'',rateSource:'',weatherCities:[],weatherUpdatedAt:''},miniprogramKnowledge:{trialSeconds:60,products:{attraction:{name:'景点单篇讲解',productType:'attraction',price:9.9,enabled:false,currency:'CNY'},city:{name:'城市景点通行',productType:'city',price:69.9,enabled:false,currency:'CNY'},album:{name:'文史专辑（已停售）',productType:'album',price:9.9,enabled:false,currency:'CNY'},membership:{name:'终身会员',price:99,enabled:false,currency:'CNY'},annualMembership:{name:'年会员',productType:'annualMembership',price:199,enabled:true,currency:'CNY',durationDays:365},expertTrack:{name:'真人讲解',productType:'expertTrack',price:0,enabled:false,currency:'CNY'}}}}},
    async request(path,options={}){const headers={...(typeof Blob!=='undefined'&&options.body instanceof Blob?{}:{'Content-Type':'application/json'}),...(this.token?{Authorization:'Bearer '+this.token}:{}),...(options.headers||{})};const response=await fetch('/api'+path,{...options,headers});const contentType=response.headers.get('content-type')||'',isJson=/\bapplication\/(?:[\w.+-]*\+)?json\b/i.test(contentType);let result=null;if(response.status!==204&&isJson){try{result=await response.json()}catch{throw new Error(`接口 /api${path} 返回无效 JSON（HTTP ${response.status}）`)}}if(response.status===401&&path!=='/auth/login'){this.logout(true);throw new Error('登录已过期，请重新登录')}if(response.status!==204&&!isJson)throw new Error(`接口 /api${path} 返回非 JSON（HTTP ${response.status}，${contentType||'未提供 Content-Type'}${response.redirected?'，发生跳转':''}），请检查接口部署和上传大小限制`);if(!response.ok)throw Object.assign(new Error(result?.error||'请求失败（'+response.status+'）'),{status:response.status});return result},
    async checkLocalAiAvailability(){try{const result=await this.request('/admin/ai-fill/status');this.localAiEnabled=result?.enabled===true}catch{this.localAiEnabled=false}},
    openAiFillDialog(){this.aiEntityType=this.active;this.aiAttractionName=this.active==='routes'?(this.form.title||''):(this.form.name||'');this.aiFillDialogVisible=true;this.$nextTick(()=>this.$refs.aiAttractionNameInput?.focus())},
    async submitAiFill(){
      const name=this.aiAttractionName.trim();if(!name||this.aiFilling)return
      this.aiFilling=true;this.aiProgressMessage='正在连接 SenseNova…'
      try{
        const contentType=({attractions:'attraction',routes:'route',destinations:'destination'})[this.aiEntityType]||'attraction'
        const response=await fetch('/api/admin/ai-fill',{method:'POST',headers:{'Content-Type':'application/json',...(this.token?{Authorization:'Bearer '+this.token}:{})},body:JSON.stringify({type:contentType,name})})
        if(response.status===401){this.logout(true);throw new Error('登录已过期，请重新登录')}
        if(!response.ok){let failure={};try{failure=await response.json()}catch{};throw new Error(failure.error||'请求失败（'+response.status+'）')}
        if(!response.body?.getReader)throw new Error('当前浏览器不支持实时反馈，请更新浏览器后重试')
        const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',draft=null,streamError=null
        const consume=eventText=>{const event=eventText.split(/\r?\n/).find(line=>line.startsWith('event:'))?.slice(6).trim();const data=eventText.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n');if(!data)return;let value;try{value=JSON.parse(data)}catch{return}if(event==='progress'&&typeof value.message==='string')this.aiProgressMessage=value.message;if(event==='result')draft=value.data||{};if(event==='error')streamError=new Error(value.error||'AI 服务暂不可用')}
        while(true){const{value,done}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});let boundary;while((boundary=buffer.search(/\r?\n\r?\n/))>=0){const eventText=buffer.slice(0,boundary),separator=buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];buffer=buffer.slice(boundary+separator.length);consume(eventText)}if(done)break}
        if(buffer.trim())consume(buffer)
        if(streamError)throw streamError
        if(!draft)throw new Error('AI 实时连接已结束，但没有收到完整资料，请重试')
        if(this.aiEntityType==='routes'){
          ;['title','kicker','tags','desc'].forEach(key=>{if(typeof draft[key]==='string'&&draft[key].trim())this.$set(this.form,key,draft[key])})
          if(Number.isInteger(draft.days)&&draft.days>0)this.$set(this.form,'days',draft.days)
        }else if(this.aiEntityType==='destinations'){
          ;['name','en','type'].forEach(key=>{if(typeof draft[key]==='string'&&draft[key].trim())this.$set(this.form,key,draft[key])})
        }else{
        const textKeys=['name','en','originalName','cityName','type','category','sizeLabel','tags','summary'];textKeys.forEach(key=>{if(typeof draft[key]==='string'&&draft[key].trim())this.$set(this.form,key,draft[key])})
        if(draft.cityName){const normalize=value=>String(value||'').trim().toLocaleLowerCase();const city=(this.data.cities||[]).find(item=>[item.name,item.nameTw,item.nameEn,item.id].some(value=>normalize(value)===normalize(draft.cityName)));if(city)this.$set(this.form,'city',city.id)}
        const mergeArray=(key,rows,merge)=>{if(!Array.isArray(rows)||!rows.length)return;const existing=Array.isArray(this.form[key])?this.form[key]:[];this.$set(this.form,key,[...rows.map((entry,index)=>merge(existing[index]||{},entry)),...existing.slice(rows.length)])}
        mergeArray('highlights',draft.highlights,(existing,entry)=>({...existing,...entry}))
        mergeArray('exhibits',draft.exhibits,(existing,entry)=>({...existing,...entry,location:{...(existing.location||{}),...(entry.location||{})}}))
        if(draft.guide&&typeof draft.guide==='object'){const guide={...(this.form.guide||{})};Object.entries(draft.guide).forEach(([key,value])=>{if(typeof value==='string'&&value.trim())guide[key]=value});this.$set(this.form,'guide',guide)}
        mergeArray('articles',draft.articles,(existing,entry)=>({...existing,...entry}))
        if(draft.deepDive&&typeof draft.deepDive==='object'){const existing=this.form.deepDive||{preview:'',locked:[]};const locked=Array.isArray(draft.deepDive.locked)?draft.deepDive.locked:[];this.$set(this.form,'deepDive',{...existing,...(draft.deepDive.preview?{preview:draft.deepDive.preview}:{}),locked:locked.length?[...locked,...(Array.isArray(existing.locked)?existing.locked.slice(locked.length):[])]:existing.locked||[]})}
        }
        this.aiFillDialogVisible=false;this.$message.success('AI 资料已填入，请核实内容后再保存')
      }catch(error){this.$message.error('智能填写失败：'+error.message)}finally{this.aiFilling=false}
    },
    async translateRecordFields(){
      if(this.aiTranslating||this.busy)return
      const groups=translatableFieldGroups[this.active]
      if(!groups)return
      const pending=groups.map((group)=>({...group,text:String(this.form[group.source]||'').trim()})).filter((group)=>group.text)
      if(!pending.length){this.$message.warning('请先填写简体内容');return}
      const editor=this.editor,editorActive=this.active
      this.aiTranslating=true
      try{
        const translated=[]
        for(const group of pending){
          const text=group.text
          const result=await this.request('/admin/text-translation',{method:'POST',body:JSON.stringify({text})})
          if(this.editor!==editor||this.active!==editorActive||pending.some((item)=>String(this.form[item.source]||'').trim()!==item.text)){this.$message.warning('简体内容或编辑页面已改变，请重新翻译');return}
          if(typeof result?.tw!=='string'||!result.tw.trim()||typeof result?.en!=='string'||!result.en.trim())throw new Error('接口未返回完整的繁体及英文翻译')
          translated.push({group,tw:result.tw,en:result.en})
        }
        translated.forEach(({group,tw,en})=>{this.$set(this.form,group.tw,tw);this.$set(this.form,group.en,en)})
        this.$message.success('繁体与英文内容已自动翻译，请核对后保存')
      }catch(error){this.$message.error('自动翻译失败：'+error.message)}finally{this.aiTranslating=false}
    },
    async translateDestination(){
      if(this.aiTranslating||this.busy)return
      const name=String(this.form.name||'').trim()
      if(!name){this.$message.warning('请先填写简体名称');return}
      const editor=this.editor
      this.aiTranslating=true
      try{
        const result=await this.request('/admin/destination-translation',{method:'POST',body:JSON.stringify({name})})
        if(this.editor!==editor||this.active!=='destinations'||String(this.form.name||'').trim()!==name){this.$message.warning('简体内容已改变，请重新点击自动翻译');return}
        this.$set(this.form,'en',result?.en||'')
        this.$message.success('英文名称已自动翻译，请核对后保存')
      }catch(error){this.$message.error('自动翻译失败：'+error.message)}finally{this.aiTranslating=false}
    },
    async translateAudioTrack(){
      if(this.aiTranslating||this.busy)return
      const title=String(this.form.title||'').trim(),description=String(this.form.description||'').trim()
      if(!title){this.$message.warning('请先填写简体标题');return}
      const editor=this.editor
      this.aiTranslating=true
      try{
        const result=await this.request('/admin/audio-track-translation',{method:'POST',body:JSON.stringify({title,description})})
        if(this.editor!==editor||this.active!=='audioTracks'||String(this.form.title||'').trim()!==title||String(this.form.description||'').trim()!==description){this.$message.warning('简体内容已改变，请重新点击自动翻译');return}
        ;['titleTw','titleEn','descriptionTw','descriptionEn'].forEach(key=>this.$set(this.form,key,result?.[key]||''))
        this.$message.success('繁体与英文标题、简介已自动翻译，请核对后保存')
      }catch(error){this.$message.error('自动翻译失败：'+error.message)}finally{this.aiTranslating=false}
    },
    async login(){if(!this.password){this.error='请输入管理员密码';return}this.busy=true;this.error='';try{const result=await this.request('/auth/login',{method:'POST',body:JSON.stringify({password:this.password})});this.token=result.token;sessionStorage.setItem(TOKEN,result.token);await Promise.all([this.loadAll(),this.checkLocalAiAvailability()])}catch(e){this.error=e.message}finally{this.busy=false}},
    async logout(force=false){if(force!==true&&!await this.canLeaveEditor())return;sessionStorage.removeItem(TOKEN);this.token='';this.localAiEnabled=false;this.data=JSON.parse(JSON.stringify(emptyData));if(force!==true)this.resetEditor(false)},
    async selectMenu(id){if(!await this.canLeaveEditor()){this.$refs.sideMenu?.updateActiveIndex(this.active);return false}this.active=id;this.rememberRecent(id);this.resetEditor(false);this.filterText='';this.attractionDestinationFilter='';this.attractionView='list';this.vehicleView='list';this.clearFilterValues();this.resetPagination();if(id==='attractionDetailPage')this.loadDetailPage();if(id==='miniprogramServiceEntries')this.preloadEmbeddedServices();if(id==='shopOrders')this.loadShopOrders(true);this.expandMenuForActive();return true},
    async preloadEmbeddedServices(){this.embeddedService='';const results=await Promise.allSettled([this.loadVehicleService(),this.loadBusinessService(),this.loadTravelGuide(),this.refreshTravelDocLibrary()]);if(results.some(r=>r.status==='rejected'))this.$message.warning('部分入口内容配置加载失败，可重试「重新加载」')},
    async scanSectionOverrides(){if(this.sectionScanBusy)return;const confirmed=await this.confirm('将统一全部景点和全局设置：隐藏路线导览与游览攻略，显示专业介绍，清除旧的专业介绍隐藏配置。\n\n确认应用？');if(!confirmed)return;this.sectionScanBusy=true;try{const result=await this.request('/admin/attractions/scan-section-overrides',{method:'POST'});const applied=result?.applied||[];this.$message.success(`扫描完成：共 ${result?.scanned??0} 个景点，更新 ${applied.length} 个`);await this.loadAll()}catch(e){this.$message.error('扫描失败：'+e.message)}finally{this.sectionScanBusy=false}},
    async ensureEmbeddedService(key){const service=({vehicle:'vehicle',business:'business','travel-guide':'travel-guide'})[String(key||'')]||'';this.embeddedService=service;if(!service)return;const loaded={vehicle:this.vehicleService,business:this.businessService,'travel-guide':this.travelGuide}[service];if(loaded)return;this.embeddedLoadingLabel='正在加载内容配置…';try{if(service==='vehicle')await this.loadVehicleService();else if(service==='business')await this.loadBusinessService();else await this.loadTravelGuide();if(service==='travel-guide')this.refreshTravelDocLibrary()}catch(e){this.$message.error('内容配置加载失败：'+e.message)}finally{this.embeddedLoadingLabel=''}},
    expandMenuForActive(){this.$nextTick(()=>{if(!this.$refs.sideMenu)return;const group=(this.menuGroups||[]).find(item=>item.items.some(entry=>entry[0]===this.active));if(!group||group.label==='共同数据')return;const opened=[group.label];const section=group.sections?.find(item=>item.items.some(entry=>entry[0]===this.active));if(section)opened.push(section.index);const current=this.$refs.sideMenu.openedMenus||[];opened.filter(index=>!current.includes(index)).forEach(index=>this.$refs.sideMenu.open(index))})},
    async openGuideEntry(entry){if(!entry?.menu)return;const opened=await this.selectMenu(entry.menu);if(!opened)return;if(entry.filter)this.$set(this.filters,entry.filter.key,entry.filter.value);this.page=1;this.guideVisible=false},
    async loadDetailPage(){try{const page=await this.request('/admin/attraction-detail-page');for(const key of ['route','online','expert'])this.$set(page.sections[key],'visible',page.sections[key].hidden!==true);this.detailPage=page}catch(e){this.$message.error('景点详情配置加载失败：'+e.message)}},
    normalizeVehicle(value){const locales=['','Tw','En'];const service=value&&typeof value==='object'&&!Array.isArray(value)?value:{};['title','subtitle','description','note','disclaimer'].forEach(field=>locales.forEach(suffix=>{if(typeof service[field+suffix]!=='string')this.$set(service,field+suffix,'')}));['tags','tagsTw','tagsEn'].forEach(key=>{if(!Array.isArray(service[key]))this.$set(service,key,[])});if(!Array.isArray(service.images))this.$set(service,'images',[]);if(typeof service.sort!=='number')this.$set(service,'sort',1);if(typeof service.enabled!=='boolean')this.$set(service,'enabled',true);if(!service.options||typeof service.options!=='object'||Array.isArray(service.options))this.$set(service,'options',{});vehicleOptionGroups.forEach(group=>{if(!Array.isArray(service.options[group.key]))this.$set(service.options,group.key,[]);service.options[group.key].forEach(item=>{['label','labelTw','labelEn'].forEach(key=>{if(typeof item[key]!=='string')this.$set(item,key,'')});if(typeof item.sort!=='number')this.$set(item,'sort',1);if(typeof item.enabled!=='boolean')this.$set(item,'enabled',true);if(!item.id)this.$set(item,'id',group.key+'-'+Date.now().toString(36))})});if(!service.form||typeof service.form!=='object'||Array.isArray(service.form))this.$set(service,'form',{});['title','tip','dateLabel','durationLabel','vehicleLabel','peopleLabel','routeLabel','contactLabel','submitLabel','routePlaceholder','phonePlaceholder','wechatPlaceholder'].forEach(key=>{if(typeof service.form[key]!=='string')this.$set(service.form,key,'')});['contactPhone','contactWechat','routeRequired'].forEach(key=>{if(typeof service.form[key]!=='boolean')this.$set(service.form,key,true)});if(typeof service.form.dateStart!=='string')this.$set(service.form,'dateStart','today');if(typeof service.form.dateEnd!=='string')this.$set(service.form,'dateEnd','');return service},
    async loadVehicleService(){try{this.vehicleService=this.normalizeVehicle(await this.request('/admin/vehicle-service'))}catch(e){this.$message.error('在地用车配置加载失败：'+e.message)}},
    async saveVehicleService(){if(!this.vehicleService)return;try{this.busy=true;this.vehicleService=this.normalizeVehicle(await this.request('/admin/vehicle-service',{method:'PATCH',body:JSON.stringify(this.vehicleService)}));this.$message.success('在地用车配置已保存')}catch(e){this.$message.error(e.message)}finally{this.busy=false}},
    vehicleOption(group){if(!this.vehicleService)return[];if(!this.vehicleService.options||typeof this.vehicleService.options!=='object')this.$set(this.vehicleService,'options',{});if(!Array.isArray(this.vehicleService.options[group]))this.$set(this.vehicleService.options,group,[]);return this.vehicleService.options[group]},
    addVehicleOption(group){const list=this.vehicleOption(group);list.push({id:group+'-'+Date.now().toString(36),label:'',labelTw:'',labelEn:'',sort:list.length+1,enabled:true})},
    removeVehicleOption(group,index){this.vehicleOption(group).splice(index,1)},
    moveVehicleOption(group,index,offset){const list=this.vehicleOption(group);const target=index+offset;if(target<0||target>=list.length)return;const moved=list.splice(index,1)[0];list.splice(target,0,moved);list.forEach((item,itemIndex)=>{item.sort=itemIndex+1})},
    addVehicleTag(){if(!this.vehicleService)return;if(!Array.isArray(this.vehicleService.tags))this.$set(this.vehicleService,'tags',[]);this.vehicleService.tags.push('')},
    removeVehicleTag(index){if(!this.vehicleService)return;if(Array.isArray(this.vehicleService.tags)&&index<this.vehicleService.tags.length)this.vehicleService.tags.splice(index,1)},
    async uploadVehicleImage(req){try{if(!/^image\/(png|jpeg|webp)$/.test(req.file.type))throw new Error('仅支持 PNG、JPG 或 WebP 图片');if(req.file.size>6*1024*1024)throw new Error('图片大小需在 6MB 以内');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(req.file)});const result=await this.request('/admin/upload-image',{method:'POST',body:JSON.stringify({name:req.file.name,type:req.file.type,data,prefix:'vehicle',updateSettings:false})});if(!Array.isArray(this.vehicleService.images))this.$set(this.vehicleService,'images',[]);this.vehicleService.images.push(result.path);this.$message.success('图片上传成功');req.onSuccess(result)}catch(e){this.$message.error('图片上传失败：'+e.message);req.onError(e)}},
    normalizeBusiness(value){const locales=['','Tw','En'];const service=value&&typeof value==='object'&&!Array.isArray(value)?value:{};['kicker','title','subtitle','description','note','disclaimer'].forEach(field=>locales.forEach(suffix=>{if(typeof service[field+suffix]!=='string')this.$set(service,field+suffix,'')}));['tags','tagsTw','tagsEn'].forEach(key=>{if(!Array.isArray(service[key]))this.$set(service,key,[])});if(!Array.isArray(service.images))this.$set(service,'images',[]);if(typeof service.enabled!=='boolean')this.$set(service,'enabled',true);if(typeof service.sort!=='number')this.$set(service,'sort',1);if(!service.form||typeof service.form!=='object'||Array.isArray(service.form))this.$set(service,'form',{});['cardTitle','cardTip','cycleLabel','durationLabel','languageLabel','industryLabel','industryPlaceholder','industryRequired','peopleLabel','contactLabel','wechatLabel','phoneLabel','phonePlaceholder','wechatPlaceholder','submitLabel'].forEach(key=>locales.forEach(suffix=>{if(typeof service.form[key+suffix]!=='string')this.$set(service.form,key+suffix,'')}));if(!service.options||typeof service.options!=='object'||Array.isArray(service.options))this.$set(service,'options',{});this.businessOptionGroups.forEach(group=>{if(!Array.isArray(service.options[group.key]))this.$set(service.options,group.key,[]);service.options[group.key].forEach(item=>{['label','labelTw','labelEn'].forEach(key=>{if(typeof item[key]!=='string')this.$set(item,key,'')});if(typeof item.sort!=='number')this.$set(item,'sort',1);if(typeof item.enabled!=='boolean')this.$set(item,'enabled',true);if(!item.id)this.$set(item,'id',group.key+'-'+Date.now().toString(36))})});return service},
    async loadBusinessService(){try{this.businessService=this.normalizeBusiness(await this.request('/admin/business-service'))}catch(e){this.$message.error('希腊商旅配置加载失败：'+e.message)}},
    async saveBusinessService(){if(!this.businessService)return;try{this.busy=true;this.businessService=this.normalizeBusiness(await this.request('/admin/business-service',{method:'PATCH',body:JSON.stringify(this.businessService)}));this.$message.success('希腊商旅配置已保存')}catch(e){this.$message.error(e.message)}finally{this.busy=false}},
    businessOption(group){if(!this.businessService)return[];if(!this.businessService.options||typeof this.businessService.options!=='object')this.$set(this.businessService,'options',{});if(!Array.isArray(this.businessService.options[group]))this.$set(this.businessService.options,group,[]);return this.businessService.options[group]},
    addBusinessOption(group){const list=this.businessOption(group);list.push({id:group+'-'+Date.now().toString(36),label:'',labelTw:'',labelEn:'',sort:list.length+1,enabled:true})},
    removeBusinessOption(group,index){this.businessOption(group).splice(index,1)},
    moveBusinessOption(group,index,offset){const list=this.businessOption(group);const target=index+offset;if(target<0||target>=list.length)return;const moved=list.splice(index,1)[0];list.splice(target,0,moved);list.forEach((item,itemIndex)=>{item.sort=itemIndex+1})},
    addBusinessTag(){if(!this.businessService)return;if(!Array.isArray(this.businessService.tags))this.$set(this.businessService,'tags',[]);this.businessService.tags.push('')},
    removeBusinessTag(index){if(!this.businessService)return;if(Array.isArray(this.businessService.tags)&&index<this.businessService.tags.length)this.businessService.tags.splice(index,1)},
    async uploadBusinessImage(req){try{if(!/^image\/(png|jpeg|webp)$/.test(req.file.type))throw new Error('仅支持 PNG、JPG 或 WebP 图片');if(req.file.size>6*1024*1024)throw new Error('图片大小需在 6MB 以内');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(req.file)});const result=await this.request('/admin/upload-image',{method:'POST',body:JSON.stringify({name:req.file.name,type:req.file.type,data,prefix:'business',updateSettings:false})});if(!Array.isArray(this.businessService.images))this.$set(this.businessService,'images',[]);this.businessService.images.push(result.path);this.$message.success('图片上传成功');req.onSuccess(result)}catch(e){this.$message.error('图片上传失败：'+e.message);req.onError(e)}},
    normalizeTravelGuide(value){const guide=value&&typeof value==='object'&&!Array.isArray(value)?value:{};if(typeof guide.enabled!=='boolean')this.$set(guide,'enabled',true);['kicker','title','subtitle','titleTw','titleEn','subtitleTw','subtitleEn'].forEach(key=>{if(typeof guide[key]!=='string')this.$set(guide,key,'')});if(!Array.isArray(guide.sections))this.$set(guide,'sections',[]);guide.sections.forEach(section=>{['key','kicker','title','titleTw','titleEn','intro','introTw','introEn'].forEach(key=>{if(typeof section[key]!=='string')this.$set(section,key,'')});if(!Array.isArray(section.cards))this.$set(section,'cards',[]);section.cards.forEach(card=>{['key','mark','source','title','titleTw','titleEn','desc','descTw','descEn'].forEach(key=>{if(typeof card[key]!=='string')this.$set(card,key,'')});['points','pointsTw','pointsEn'].forEach(key=>{if(!Array.isArray(card[key]))this.$set(card,key,[])})})});if(!guide.docs||typeof guide.docs!=='object'||Array.isArray(guide.docs))this.$set(guide,'docs',{});Object.keys(guide.docs).forEach(key=>{if(typeof guide.docs[key]!=='string')this.$set(guide.docs,key,'')});return guide},
    travelGuideCardList(){if(!this.travelGuide)return[];return this.travelGuide.sections.flatMap(section=>(section.cards||[]).map(card=>({key:card.key,mark:card.mark,title:card.title})))},
    async loadTravelGuide(){try{this.travelGuide=this.normalizeTravelGuide(await this.request('/admin/travel-guide'));this.travelGuideBaseline=JSON.stringify(this.travelGuide);this.refreshTravelDocLibrary()}catch(e){this.$message.error('出行指南配置加载失败：'+e.message)}},
    async saveTravelGuide(){return this.saveEditor(true)},
    async persistTravelGuide(){
      if(this.embeddedService!=='travel-guide'||!this.travelGuide||!this.travelGuideBaseline)throw new Error('出行指南配置尚未加载，请重新加载后再保存')
      // Preserve existing translations; only the server fills missing language fields.
      const payload=JSON.parse(JSON.stringify(this.travelGuide))
      this.travelGuide=this.normalizeTravelGuide(await this.request('/admin/travel-guide',{method:'PATCH',body:JSON.stringify(payload)}))
      this.travelGuideBaseline=JSON.stringify(this.travelGuide)
    },
    addTravelSection(){if(!this.travelGuide)return;this.travelGuide.sections.push({key:'section-'+Date.now().toString(36),kicker:'',title:'',titleTw:'',titleEn:'',intro:'',introTw:'',introEn:'',cards:[]})},
    removeTravelSection(index){if(!this.travelGuide)return;this.travelGuide.sections.splice(index,1)},
    moveTravelSection(index,offset){if(!this.travelGuide)return;const list=this.travelGuide.sections;const target=index+offset;if(target<0||target>=list.length)return;const moved=list.splice(index,1)[0];list.splice(target,0,moved)},
    addTravelCard(section){section.cards.push({key:'card-'+Date.now().toString(36),mark:'',source:'',title:'',titleTw:'',titleEn:'',desc:'',descTw:'',descEn:'',points:[],pointsTw:[],pointsEn:[]})},
    removeTravelCard(sIndex,cIndex){if(!this.travelGuide)return;this.travelGuide.sections[sIndex].cards.splice(cIndex,1)},
    moveTravelCard(sIndex,cIndex,offset){if(!this.travelGuide)return;const list=this.travelGuide.sections[sIndex].cards;const target=cIndex+offset;if(target<0||target>=list.length)return;const moved=list.splice(cIndex,1)[0];list.splice(target,0,moved)},
    addTravelPoint(card){if(!Array.isArray(card.points))this.$set(card,'points',[]);card.points.push('')},
    removeTravelPoint(card,index){if(Array.isArray(card.points)&&index<card.points.length)card.points.splice(index,1)},
    async refreshTravelDocLibrary(){try{const result=await this.request('/admin/travel-guide-docs');this.travelDocFiles=Array.isArray(result?.files)?result.files:[]}catch(e){this.travelDocFiles=[]}},
    async uploadTravelDoc(req,targetKey){try{const name=String(req.file.name||'');if(!/\.(pdf|doc|docx|xlsx?|pptx?)$/i.test(name))throw new Error('仅支持 PDF、Word、Excel、PPT 文档');if(req.file.size>20*1024*1024)throw new Error('文档大小需在 20MB 以内');const key=String(targetKey||this.travelDocSelectedKey||'');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(req.file)});const result=await this.request('/admin/upload-doc',{method:'POST',body:JSON.stringify({name,type:req.file.type||'application/octet-stream',data,prefix:'guide'})});if(!key){this.$message.warning('文档已上传，请先选择要配置的卡片');req.onSuccess(result);return}this.$set(this.travelGuide.docs,key,result.url);if(!this.travelDocFiles.some(file=>file.url===result.url))this.travelDocFiles=[{name:name,url:result.url},...this.travelDocFiles];this.$message.success(`文档已上传并应用到「${key}」；记得点「保存配置」`);req.onSuccess(result)}catch(e){this.$message.error('文档上传失败：'+e.message);req.onError(e)}},
    applyTravelDocLibrary(url){if(!this.travelDocSelectedKey){this.$message.warning('请先在上方选择要配置的卡片');return}this.$set(this.travelGuide.docs,this.travelDocSelectedKey,url);this.$message.success(`已应用到「${this.travelDocSelectedKey}」；记得点「保存配置」`)},
    clearTravelDoc(key){if(!this.travelGuide||!key)return;this.$set(this.travelGuide.docs,key,'')},
    async reloadAll(){if(!await this.canLeaveEditor())return;this.editorBaseline=this.editorState();sessionStorage.setItem(ACTIVE_MENU,this.active);location.reload()},
    editDestinationGroup(id){const destination=(this.data.destinations||[]).find(item=>String(item.id)===String(id));if(!destination)return;this.active='destinations';this.filterText='';this.clearFilterValues();this.resetPagination();this.openEditor(destination,false)},
    startCreateAttractionForGroup(destinationId){this.active='attractions';this.startCreate();this.$set(this.form,'linkedDestinationIds',destinationId?[String(destinationId)]:[])},
    clearFilterValues(){Object.keys(this.filters).forEach(key=>this.$set(this.filters,key,listDateFilterKeys.includes(key)?[]:listNumberFilterKeys.includes(key)?[null,null]:''))},
    selectAudioTrackCategory(category){this.audioTrackCategoryFilter=category;this.audioDestinationFilter='';this.expandedAudioGroups=[];this.resetPagination()},
    audioCategoryLabel(value){return({route:'路线导览',online:'专业介绍',expert:'游览攻略',heritage:'文史节目'})[value]||value||'未分类'},
    resetFilters(){this.filterText='';this.attractionDestinationFilter='';this.audioTrackCategoryFilter='';this.audioDestinationFilter='';this.expandedAudioGroups=[];this.clearFilterValues();this.resetPagination()},
    resetPagination(){this.page=1;this.groupPages={};this.selectedAttractionIds=[]},
    changePageSize(size){this.pageSize=size;this.resetPagination()},
    groupPage(group){return Math.min(this.groupPages[group.key]||1,Math.max(1,Math.ceil(group.items.length/this.pageSize)))},
    groupPageItems(group){const page=this.groupPage(group);return group.items.slice((page-1)*this.pageSize,page*this.pageSize)},
    setNumberBound(key,index,value){const bounds=(this.filters[key]||[null,null]).slice();this.$set(bounds,index,value===''||value==null?null:Number(value));this.$set(this.filters,key,bounds)},
    filterValue(row,key){if(key==='status')return this.rowStatus(row);if(key==='enabled')return row.enabled===false?'unpublished':'published';if(key==='member')return row.member?'member':'regular';if(key==='source')return this.attractionSource(row);return row[key]},
    columnSortable(column){if(!['destinations','attractions','shopProducts'].includes(this.active))return false;return ['name','en','type','category','sort','featured','cityName','title','priceCny','stock','status'].includes(column.key)},
    destinationCategoryName(key){const category=(this.data.destinationTypes||[]).find(item=>item.id===key);return category?category.name:(this.data.destinationCategories||[]).find(item=>item.key===key)?.name||key},
    attractionSource(row){if(this.active!=='attractions'&&this.active!=='destinations')return '';const id=String(row.id||'');if(id.startsWith('import-1020-'))return 'batch-1020';if(id.startsWith('import-'))return 'batch-import';return 'initial'},
    filterOptionLabel(key,value){if(key==='sort')return '权重 '+value;if(key==='requester')return({jenny:'Jenny',zoey:'Zoey',other:'其他'})[value]||value;if(key==='priority')return({high:'高',normal:'普通',low:'低'})[value]||value;if(key==='source')return({batch:'批量导入','batch-1020':'1020 批量导入','batch-import':'批量导入',initial:'初始内容'})[value]||value;if(key==='status'||key==='enabled')return this.statusLabel(value);if(key==='featured')return value?'首页推荐':'普通展示';if(key==='member')return value==='member'?'有效年会员':'普通用户';const labels={customization:'定制行程', 'business-travel':'商务出行','guide-booking':'导游预约','vehicle-consultation':'用车咨询','mini-program-booking':'小程序预约',landmark:'景点',museum:'博物馆',published:'发布',unpublished:'下架'};if(key==='leadType'||key==='type')return labels[value]||this.displayValue(value);return String(this.displayValue(value))},
    matchesDateRange(row,key,range){const value=this.filterValue(row,key);if(!value)return false;const start=range[0],end=range[1];let from='',to='';if(key==='period'){const raw=String(value).trim();const compact=raw.match(/^(\d{4})(\d{2})(\d{2})\s*[~～至—–]\s*(?:(\d{4}))?(\d{2})(\d{2})$/);if(compact){from=`${compact[1]}-${compact[2]}-${compact[3]}`;const year=Number(compact[4]||compact[1])+(compact[4]?0:Number(compact[5]+compact[6])<Number(compact[2]+compact[3])?1:0);to=`${year}-${compact[5]}-${compact[6]}`}else{const parts=raw.split(/\s*[~～至—–]\s*/);from=String(parts[0]||'').slice(0,10);to=String(parts[1]||parts[0]||'').slice(0,10)}}else from=to=String(value).slice(0,10);return Boolean(from&&to&&from<=end&&to>=start)},
    async loadAll(){if(!this.token)return;this.selectedAttractionIds=[];this.loading=true;const keys=Object.keys(routes);const results=await Promise.allSettled(keys.map(key=>this.request(routes[key]).catch(error=>{const msg=error?.message||'';return /api route not found|请求失败（404）|请求失败（405）/.test(msg)?null:error})));results.forEach((res,i)=>{if(res.status!=='fulfilled')return;const key=keys[i],value=res.value;if(key==='stats'){this.stats=value||{};this.commerce=value?.commerce||{};return}if(key==='settings'){const defaults=this.defaultSettings();const tools=value?.travelTools&&typeof value.travelTools==='object'&&!Array.isArray(value.travelTools)?value.travelTools:{};const visa=tools.visa&&typeof tools.visa==='object'&&!Array.isArray(tools.visa)?tools.visa:{};this.settings={...defaults,...value,destinationBadges:this.destinationBadgeSettings(value?.destinationBadges),experiences:Array.isArray(value?.experiences)?value.experiences.map(item=>this.newExperience(item)):[],travelTools:{...defaults.travelTools,...tools,visa:{...defaults.travelTools.visa,...visa,checklist:Array.isArray(visa.checklist)?visa.checklist:[]},weatherCities:Array.isArray(tools.weatherCities)?tools.weatherCities.map(city=>({id:'',name:'',condition:'',...city})):[]},miniprogramKnowledge:{...defaults.miniprogramKnowledge,...(value?.miniprogramKnowledge||{}),products:{...defaults.miniprogramKnowledge.products,...(value?.miniprogramKnowledge?.products||{})}}};for(const product of ['attraction','membership','annualMembership'])this.settings.miniprogramKnowledge.products[product]={...defaults.miniprogramKnowledge.products[product],...(this.settings.miniprogramKnowledge.products[product]||{})};return}const rows=Array.isArray(value)?value:(value?.items||[]);if(key==='destinationTypes')this.data.destinationTypes=rows.map(x=>({...x,id:x.key||x.id,enabled:x.enabled!==false}));else this.data[key]=rows;if(key==='leads'){this.data.guideBookings=rows.filter(x=>x.leadType==='guide-booking'||Boolean(x.guideSlug));this.data.miniProgramBookings=rows.filter(x=>this.isMiniBooking(x))}});const failure=results.find(x=>x.status==='rejected');if(failure&&this.token)this.$message.error('部分数据加载失败：'+failure.reason.message);this.loading=false},
    openWebsite(){window.open('/','_blank','noopener')},
    statusLabel(value){if(this.active==='workTickets')return({pending:'待处理',in_progress:'处理中',done:'已完成',cancelled:'已取消'})[value]||value||'—';return({published:'发布',unpublished:'下架',active:'生效中',archived:'已停用',new:'待处理',contacted:'已联系',quoted:'已报价',closed:'已完成',paid:'已支付',pending:'待支付',failed:'失败',expired:'已过期',used:'已使用'})[value]||value||'—'},
    statusTone(value){if(this.active==='workTickets')return value==='pending'?'warning':value==='done'?'success':'info';return value==='new'?'warning':(['published','active','paid','closed'].includes(value)?'success':'info')},
    rowStatus(row){let value=row.status;if(this.active==='countries'||this.active==='guides'||this.active==='destinationTypes'||this.active==='homeBanners'||this.active==='miniprogramBanners'||this.active==='miniprogramServiceEntries'||this.active==='heritageGuideBanners')value=row.enabled===false?'unpublished':'published';if(['leads','guideBookings','miniProgramBookings','miniprogramTrips'].includes(this.active))return row.status||'new';return value||'unpublished'},
    listValue(value){return Array.isArray(value)?value:(typeof value==='string'?value.split(/[,，、\s]+/).filter(Boolean):[])},
    tagValues(value){const values=Array.isArray(value)?value:(typeof value==='string'?value.split(/[,，、·•‧\s]+/):[]);return values.map(tag=>String(tag??'').trim()).filter(tag=>tag&&!/^[·•‧]+$/.test(tag))},
    displayValue(value){if(value===true)return'启用';if(value===false)return'停用';if(Array.isArray(value))return value.map(x=>typeof x==='object'?(x.name||x.title||''):x).join('、')||'—';if(value&&typeof value==='object')return value.title||value.name||JSON.stringify(value);return value||'—'},
    localizedText(value){return value&&typeof value==='object'?(value['zh-CN']||value['zh-TW']||value.en||'—'):this.displayValue(value)},
    imageCellTitle(row,column){const value=column.titleKey?row[column.titleKey]:row.title||row.name||row.id;return this.localizedText(value)},
    cityCoverImage(row){if(row?.coverImage)return row.coverImage;const countryId=row?.countryId||'greece';return(this.data.attractions||[]).filter(item=>item.city===row?.id&&(item.countryId||'greece')===countryId&&item.status==='published').sort((a,b)=>Number(a.sort||0)-Number(b.sort||0)).find(item=>item.image)?.image||''},
    dateTime(value){return value?new Date(value).toLocaleString('zh-CN'):'—'},bookingDateLabel(value){return bookingDateValue(value)||'—'},bookingContactTypeLabel(value){return formatBookingContactType(value)},money(value){return Number(value||0).toFixed(2)+' 元'},
    assetUrl(path){return adminAssetUrl(path)},
    userAvatarUrl(value){const url=String(value||'').trim();return /^http:\/\//i.test(url)?url.replace(/^http:/i,'https:'):url},
    isMiniBooking(lead){return['miniprogram','wechat-miniprogram'].includes(lead.platform)||['miniprogram','wechat-miniprogram'].includes(lead.source)||lead.leadType==='mini-program-booking'},
    resolveOptions(value){if(value==='cities')return(this.data.cities||[]).filter(item=>(item.countryId||'greece')===(this.form.countryId||'greece')).map(item=>({value:item.id,label:[item.name||item.id,item.nameEn||item.en,`cityId: ${item.id}`,item.enabled===false||['archived','draft','disabled','inactive'].includes(String(item.status||'').trim().toLowerCase())?'（小程序不可用）':''].filter(Boolean).join(' · ')}));if(value==='exhibits')return(this.data.attractions||[]).find(x=>x.id===this.form.attractionId)?.exhibits?.filter(x=>x?.id&&(x.status==null||x.status==='published')).map(x=>({label:[x.name||x.id,x.id].filter(Boolean).join(' · '),value:x.id}))||[];if(value==='audioRoutes')return(this.data.audioRoutes||[]).map(x=>({label:x.title||x.id,value:x.id}));if(value==='audioAlbums')return(this.data.audioAlbums||[]).map(x=>({label:x.title||x.id,value:x.id}));if(value==='guideVideoAlbums')return(this.data.guideVideoAlbums||[]).map(x=>({label:x.title||x.id,value:x.id}));if(value==='shopCategories')return(this.data.shopCategories||[]).map(x=>({label:[x.name||x.id,x.status==='published'?'':'(已下架)'].filter(Boolean).join(' '),value:x.id}));if(value==='publish')return publish;if(value==='users')return(this.data.miniprogramUsers||[]).map(user=>({label:(user.nickname||user.id)+' · '+user.id,value:user.id}));if(value==='countries')return(this.data.countries||[]).map(x=>({label:x.name,value:x.id}));if(value==='attractions')return(this.data.attractions||[]).map(x=>({label:(x.name||x.id)+' · '+x.id,value:x.id}));if(value==='destinations')return this.associationDestinationOptions;return value||[]},
    handleEditorTextInput(key){if(this.active!=='audioTracks'||!['title','description'].includes(key))return;['titleTw','titleEn','descriptionTw','descriptionEn'].forEach(target=>this.$set(this.form,target,''))},
    handleEditorSelectChange(key,value){if(this.active==='audioTracks'&&key==='attractionId'&&this.form.exhibitId&&!this.resolveOptions('exhibits').some(option=>option.value===this.form.exhibitId))this.$set(this.form,'exhibitId','')},
startCreate(){const config=this.currentMenu;const row={};config.fields.forEach(f=>{row[f.key]=f.type==='tripDays'||f.type==='tripNotices'||f.type==='array'||f.type==='imageList'||f.type==='multiselect'||f.type==='checkboxList'||f.type==='ticketThread'?[]:f.type==='object'?{}:f.type==='deepDive'?{preview:'',locked:[]}:f.type==='switch'?true:f.type==='number'?0:f.type==='json'?(['itinerary','days','notices'].includes(f.key)?[]:{}):''});if(this.active==='destinations'){row.sort=undefined;row.featured=false;row.hiddenGem=false}if(['audioRoutes','audioAlbums','audioTracks','guideVideos','guideVideoAlbums'].includes(this.active))row.status='unpublished';if(this.active==='audioTracks'){row.isPinned=false;row.category=this.audioTrackCategoryFilter||'online';row.attractionId=this.filters.attractionId||'';row.unlockMode='membership';row.language='zh-CN';row.previewSeconds=60;row.titleTw='';row.titleEn='';row.descriptionTw='';row.descriptionEn=''}if(this.active==='workTickets'){const now=new Date();row.status='pending';row.expectedAt=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`}if(this.active==='audioRoutes')row.pointIds=[];if(this.active==='cities'){row.countryId='greece';row.status='draft';row.priceCny=null;row.mosaic=[];row.museumCount=0;row.guidePointCount=0;row.audioMinutes=0;delete row.__cityStats}if(['homeBanners','miniprogramBanners','heritageGuideBanners'].includes(this.active)){row.id='banner-'+Date.now().toString(36);row.sort=this.items.length+1;row.enabled=true}if(this.active==='guideVideos'){row.id='guide-video-'+Date.now().toString(36);row.category='attraction'}if(this.active==='guideVideoAlbums'){row.id='guide-video-album-'+Date.now().toString(36);row.sections=[]}if(this.active==='shareCards'){row.id='share-card-'+Date.now().toString(36);row.sort=this.items.length+1;row.status='unpublished'}if(['shopProducts','shopCategories'].includes(this.active)){row.sort=this.items.length+1;row.status='unpublished'}if(this.active==='shopProducts'){row.skus=[];row.specSchema=[]}if(this.active==='miniprogramServiceEntries'){row.id='';row.sort=this.items.length+1;row.enabled=true}if(['miniprogramTravelers','miniprogramDocuments','miniprogramCoupons'].includes(this.active)&&this.data.miniprogramUsers[0])row.userId=this.data.miniprogramUsers[0].id;this.openEditor(row,true)},
    safeEditorHtml(value){const template=document.createElement('template');template.innerHTML=String(value||'');const tags=new Set(['P','DIV','BR','STRONG','B','EM','I','UL','OL','LI','BLOCKQUOTE','H2','H3','A','IMG']);const cleanUrl=(raw,image=false)=>{const value=String(raw||'').trim();if(!value||value.startsWith('//')||/[\\\\\u0000-\u001f]/.test(value)||value.split('/').includes('..'))return'';if(/^https:\/\//i.test(value)){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?value:''}catch{return''}}if(image)return/^\/?(?:\.\/)?images\/[\w./%-]+$/.test(value)?value:'';return/^mailto:[^\s@]+@[^\s@]+$/i.test(value)||value.startsWith('/')?value:''};const walk=node=>{if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.nodeValue);if(node.nodeType!==Node.ELEMENT_NODE)return null;const tag=node.tagName.toUpperCase();if(tag==='SCRIPT'||tag==='STYLE')return null;if(!tags.has(tag)){const fragment=document.createDocumentFragment();Array.from(node.childNodes).forEach(child=>{const next=walk(child);if(next)fragment.appendChild(next)});return fragment}const element=document.createElement(tag.toLowerCase());if(tag==='A'){const href=cleanUrl(node.getAttribute('href'));if(href)element.setAttribute('href',href)}if(tag==='IMG'){const src=cleanUrl(node.getAttribute('src'),true);if(!src)return null;element.setAttribute('src',src);element.setAttribute('alt',String(node.getAttribute('alt')||'').slice(0,300))}Array.from(node.childNodes).forEach(child=>{const next=walk(child);if(next)element.appendChild(next)});return element};const output=document.createElement('div');Array.from(template.content.childNodes).forEach(node=>{const next=walk(node);if(next)output.appendChild(next)});return output.innerHTML},
    richCommand(command){let value=null;if(command==='createLink'){value=window.prompt('请输入 HTTPS 或站内链接');if(!value)return}document.execCommand(command,false,value)},
    updateObjectRichText(parent,key,event){const value=this.safeEditorHtml(event.currentTarget.innerHTML);if(value!==event.currentTarget.innerHTML)event.currentTarget.innerHTML=value;this.$set(this.form[parent],key,value)},
    updateArrayRichText(parent,index,key,event){const value=this.safeEditorHtml(event.currentTarget.innerHTML);if(value!==event.currentTarget.innerHTML)event.currentTarget.innerHTML=value;this.$set(this.form[parent][index],key,value)},
    editRow(row){if(this.active==='cities'){this.openEditor({...row,coverImage:row?.coverImage||'',mosaic:Array.isArray(row?.mosaic)?row.mosaic:[]},false);return}this.openEditor(row,false)},
    showMiniProgramBookingDetail(row){this.bookingDetail=normalizeMiniProgramBooking(row);this.bookingDetailVisible=true},
    editMiniProgramBooking(){const row=this.bookingDetail;this.bookingDetailVisible=false;if(row)this.openEditor(row,false)},
    openEditor(row,isNew){if(!this.editor)this.captureListPosition();const config=this.currentMenu;this.form=JSON.parse(JSON.stringify(row));if(this.active==='miniProgramBookings')this.form={...this.form,...normalizeMiniProgramBooking(this.form)};if(this.active==='guideVideos'){this.$set(this.form,'category',row.category||'attraction');this.$set(this.form,'sort',Number(row.sort)||0);this.$set(this.form,'attractionId',Array.isArray(row.attractionId)?row.attractionId[0]||'':row.attractionId||'')};if(this.active==='audioTracks'){this.$set(this.form,'isPinned',row.isPinned===true);this.$set(this.form,'unlockMode','membership')};if(this.active==='miniprogramServiceEntries')this.ensureEmbeddedService(this.form.key);else this.embeddedService='';if(this.active==='destinations'){this.$set(this.form,'sort',row.sort==null||row.sort===''?undefined:row.sort);this.$set(this.form,'featured',row.featured===true);this.$set(this.form,'hiddenGem',row.hiddenGem===true);this.$set(this.form,'badgeType',row.featured===true?'featured':row.hiddenGem===true?'hiddenGem':'none');const state=this.destinationLinkState(row);this.$set(this.form,'cityId',row.cityId||state.cityId||'');this.$set(this.form,'attractionIds',Object.prototype.hasOwnProperty.call(row,'attractionIds')||Object.prototype.hasOwnProperty.call(row,'attractionId')?state.requestedIds:state.attractionIds);this.destinationAttractionSearch='';this.destinationShowAllCities=false}if(this.active==='attractions'){this.$set(this.form,'linkedDestinationIds',this.linkedDestinationIdsForAttraction(this.form.id));this.$set(this.form,'__hideRoute',true);this.$set(this.form,'__hideOnline',false);this.$set(this.form,'__hideExpert',true)}(config.fields||[]).filter(f=>f.type==='object').forEach(f=>{const value=this.form[f.key];if(!value||typeof value!=='object'||Array.isArray(value))this.$set(this.form,f.key,{});f.fields.forEach(sub=>{if(this.form[f.key][sub.key]==null)this.$set(this.form[f.key],sub.key,'')})});(config.fields||[]).filter(f=>f.type==='deepDive').forEach(f=>{const value=this.form[f.key];if(!value||typeof value!=='object'||Array.isArray(value))this.$set(this.form,f.key,{preview:'',locked:[]});if(this.form[f.key].preview==null)this.$set(this.form[f.key],'preview','');if(!Array.isArray(this.form[f.key].locked))this.$set(this.form[f.key],'locked',[])});if(['routes','attractions'].includes(this.active)&&this.form.tags!=null)this.form.tags=this.tagValues(this.form.tags).join(' · ');(config.fields||[]).filter(f=>f.type==='multiselect'||f.type==='checkboxList').forEach(f=>{if(!Array.isArray(this.form[f.key]))this.$set(this.form,f.key,this.listValue(this.form[f.key]))});if(this.active==='workTickets'){if(!Array.isArray(this.form.thread))this.$set(this.form,'thread',[]);if(this.form.note&&!this.form.thread.length)this.form.thread.push({ask:'（原始工单）',askAt:this.form.createdAt||'',askBy:['jenny','zoey','other','admin'].includes(this.form.requester)?this.form.requester:'admin',answer:String(this.form.note||''),answerAt:this.form.updatedAt||'',answerBy:'admin'})}(config.fields||[]).filter(f=>f.type==='array').forEach(f=>{if(typeof this.form[f.key]==='string'){try{this.$set(this.form,f.key,JSON.parse(this.form[f.key]||'[]'))}catch(e){this.$set(this.form,f.key,[])}}if(!Array.isArray(this.form[f.key]))this.$set(this.form,f.key,[]);this.form[f.key].forEach(entry=>{f.fields.forEach(sub=>{if(sub.type==='object'){if(!entry[sub.key])this.$set(entry,sub.key,{});sub.fields.forEach(child=>{if(entry[sub.key][child.key]==null)this.$set(entry[sub.key],child.key,'')})}else if(sub.type==='multiselect'||sub.type==='array'){if(!Array.isArray(entry[sub.key]))this.$set(entry,sub.key,this.listValue(entry[sub.key]))}else if(sub.type==='number'){if(entry[sub.key]==null||entry[sub.key]==='')this.$set(entry,sub.key,sub.min==null?0:sub.min)}})})});this.jsonFields={};(config.fields||[]).filter(f=>f.type==='json').forEach(f=>{this.jsonFields[f.key]=JSON.stringify(this.form[f.key]??(['itinerary','days','notices'].includes(f.key)?[]:{}),null,2)});this.dateRange=[];const daysError=this.active==='customTrips'?openTripDays(this.form):'';const noticesError=this.active==='customTrips'?openTripNotices(this.form):'';if(this.active==='customTrips'&&this.form.period){const parts=String(this.form.period).split('~').map(x=>x.trim());if(parts.length===2)this.dateRange=parts}this.editor={isNew,daysError,noticesError,rowId:row.id||row.key||'',title:(isNew?'新增':'编辑')+(config.editorLabel||config.label),template:config.template?templates[config.template]:null,fields:config.fields||[],editorGroups:config.editorGroups||[],...(this.active==='destinations'?{implicitLinks:!isNew&&!Object.prototype.hasOwnProperty.call(row,'attractionIds')&&!Object.prototype.hasOwnProperty.call(row,'attractionId'),originalCityId:this.form.cityId,originalAttractionIds:JSON.stringify(this.form.attractionIds)}:{})};this.recordEditorTab=config.editorGroups?.[0]?.key||'basic';this.jsonError='';this.editorBaseline=this.editorState();this.$nextTick(()=>this.$refs.editForm?.clearValidate())},
    syncTripPeriod(range){
      if(this.active==='customTrips')this.$set(this.form,'period',range ? range.join(' ~ ') : '')
    },
    addTripDay(){
      if(this.form.days==null)this.$set(this.form,'days',[])
      this.form.days.push({date:'',city:'',slots:[newTripSlot()]})
    },
    addTripSlot(day){
      if(day.slots==null)this.$set(day,'slots',[])
      day.slots.push(newTripSlot())
    },
    tripPeriodOptionsFor(slot){
      const values=[...tripPeriods]
      if(slot?.period && !values.includes(slot.period))values.push(slot.period)
      return values
    },
    tripServiceOptionsFor(slot){
      const values=[...tripServiceOptions]
      ;(Array.isArray(slot?.services)?slot.services:[]).forEach(service=>{const value=String(service);if(!values.includes(value))values.push(value)})
      return values.map(value=>({label:value,value}))
    },
    tripAttractionOptionsFor(slot){
      const values=[...this.resolveOptions('attractions')]
      ;(Array.isArray(slot?.attractionIds)?slot.attractionIds:[]).forEach(id=>{const value=String(id);if(!values.some(option=>String(option.value)===value))values.push({label:`${value}（当前景点库未找到）`,value})})
      return values
    },
    addTripNoticeGroup(){
      if(this.form.notices==null)this.$set(this.form,'notices',[])
      this.form.notices.push({title:'',items:['']})
    },
    addTripNoticeItem(group){
      if(!Array.isArray(group.items))this.$set(group,'items',[])
      group.items.push('')
    },
    removeTripNoticeGroup(index){this.form.notices?.splice(index,1)},
    removeTripNoticeItem(group,index){group.items?.splice(index,1)},
    fillTemplate(){
      const values=JSON.parse(JSON.stringify(this.editor.template.values))
      if(this.active==='customTrips'){
        if(this.editor.daysError || this.form.days?.length)delete values.days
        if(this.editor.noticesError || (Array.isArray(this.form.notices) ? this.form.notices.length : (this.form.notices != null && this.form.notices !== '')))delete values.notices
        if(this.form.status)delete values.status
      }
      Object.keys(values).forEach(k=>this.$set(this.form,k,values[k]))
      if(this.active==='miniprogramCoupons'&&!this.form.userId&&this.data.miniprogramUsers[0])this.$set(this.form,'userId',this.data.miniprogramUsers[0].id)
      ;(this.editor.fields||[]).filter(f=>f.type==='json').forEach(f=>{this.$set(this.jsonFields,f.key,JSON.stringify(this.form[f.key]??(['itinerary','days','notices'].includes(f.key)?[]:{}),null,2))})
      this.$message.success('示例已填入，请按实际资料调整')
    },
    editorState(){return JSON.stringify([this.form,this.jsonFields,this.dateRange])},
    async canLeaveEditor(){if(this.busy||this.batchBusy||this.aiFilling){this.$message.warning('操作进行中，请稍后再离开');return false}return !this.editorDirty||await this.confirm('有未保存的修改。离开将丢弃这些修改，确认离开？')},
    handleBeforeUnload(event){if(this.editorDirty||this.busy||this.batchBusy){event.preventDefault();event.returnValue=''}},
    captureListPosition(){
      const list=this.$el.querySelector('.list-page');if(!list)return
      this.editorListPosition={active:this.active,top:list.getBoundingClientRect().top,left:window.scrollX,scrolls:Array.from(list.querySelectorAll('.admin-table-scroll, .el-table__body-wrapper')).map(node=>({top:node.scrollTop,left:node.scrollLeft}))}
    },
    restoreListPosition(){
      const position=this.editorListPosition;this.editorListPosition=null
      if(!position||position.active!==this.active)return
      // Wait for Element tables to finish their initial layout before restoring scroll offsets.
      this.$nextTick(()=>window.requestAnimationFrame(()=>{
        if(this.editor||this.active!==position.active)return
        const list=this.$el.querySelector('.list-page');if(!list)return
        Array.from(list.querySelectorAll('.admin-table-scroll, .el-table__body-wrapper')).forEach((node,index)=>{const scroll=position.scrolls[index];if(scroll){node.scrollTop=scroll.top;node.scrollLeft=scroll.left}})
        window.scrollTo({left:position.left,top:window.scrollY+list.getBoundingClientRect().top-position.top,behavior:'instant'})
      }))
    },
    resetEditor(restorePosition=true){if(this.editor&&this.embeddedService==='travel-guide'&&this.form.key==='travel-guide'&&this.travelGuideBaseline)this.travelGuide=this.normalizeTravelGuide(JSON.parse(this.travelGuideBaseline));this.editor=null;this.editorBaseline='';this.form={};this.jsonFields={};this.dateRange=[];this.jsonError='';this.attractionEditorTab='basic';this.recordEditorTab='basic';if(restorePosition)this.restoreListPosition();else this.editorListPosition=null},
    async closeEditor(){if(await this.canLeaveEditor())this.resetEditor()},
    asArray(value){return Array.isArray(value)?value:[]},
    addArrayEntry(field){if(!Array.isArray(this.form[field.key]))this.$set(this.form,field.key,[]);const row={};field.fields.forEach(f=>{row[f.key]=f.type==='object'?{}:(f.type==='multiselect'||f.type==='array')?[]:f.type==='number'?(f.min==null?0:f.min):''});if('day' in row)row.day=this.form[field.key].length+1;this.form[field.key].push(row)},
    addImageListItem(key){if(!Array.isArray(this.form[key]))this.$set(this.form,key,[]);this.form[key].push('')},
    moveImageListItem(key,index,offset){const items=this.form[key];const target=index+offset;if(!Array.isArray(items)||target<0||target>=items.length)return;const [item]=items.splice(index,1);items.splice(target,0,item)},
    removeImageListItem(key,index){this.form[key]?.splice(index,1)},
    generateCode(){this.$set(this.form,'code','SY-'+new Date().toISOString().slice(0,10).replace(/-/g,'')+'-'+Math.random().toString(36).slice(2,7).toUpperCase())},
    removeArrayEntry(key,index){this.form[key].splice(index,1)},
    addDeepDiveSection(key){if(!Array.isArray(this.form[key]?.locked))this.$set(this.form[key],'locked',[]);this.form[key].locked.push('')},
    removeDeepDiveSection(key,index){this.form[key]?.locked?.splice(index,1)},
    priorityLabel(value){return({high:'高',normal:'普通',low:'低'})[value]||value||'—'},
    requesterLabel(value){return({jenny:'Jenny',zoey:'Zoey',other:'其他'})[value]||value||'—'},
    removeTicketAttachment(index){this.form.attachments?.splice(index,1)},
    ticketThreadEntries(){if(!Array.isArray(this.form.thread))this.$set(this.form,'thread',[]);return this.form.thread},
    addTicketThreadEntry(){this.ticketThreadEntries().push({ask:'',askAt:new Date().toISOString(),askBy:this.form.requester||'other',answer:'',answerAt:'',answerBy:''})},
    removeTicketThreadEntry(index){this.form.thread?.splice(index,1)},

    imageSize(file){return new Promise((resolve,reject)=>{const url=URL.createObjectURL(file);const img=new Image();img.onload=()=>{resolve({width:img.naturalWidth,height:img.naturalHeight});URL.revokeObjectURL(url)};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('图片读取失败'))};img.src=url})},
    async shrinkTicketImage(file){
      if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw new Error('仅支持 PNG、JPG 或 WebP 图片')
      if(file.size<=5*1024*1024){
        const size=await this.imageSize(file).catch(()=>null)
        if(size&&Math.max(size.width,size.height)<=1920)return file
      }
      const bitmap=await createImageBitmap(file)
      const scale=Math.min(1,1920/Math.max(bitmap.width,bitmap.height))
      const canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round(bitmap.width*scale))
      canvas.height=Math.max(1,Math.round(bitmap.height*scale))
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height)
      if(bitmap.close)bitmap.close()
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(result=>result?resolve(result):reject(new Error('图片压缩失败')),'image/webp',0.9))
      return new File([blob],(file.name||'image').replace(/\.[^.]+$/,'')+'.webp',{type:'image/webp'})
    },
    async uploadTicketFile(file){
      const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)})
      return this.request('/admin/work-ticket-files',{method:'POST',body:JSON.stringify({name:file.name,type:file.type||'application/octet-stream',data})})
    },
    addTicketAttachment(result){if(!Array.isArray(this.form.attachments))this.$set(this.form,'attachments',[]);this.form.attachments.push({name:result.name||result.originalName,url:result.url,kind:result.kind,size:result.size,uploadedAt:new Date().toISOString()})},
    async uploadTicketImage(req){
      this.busy=true
      try{const file=await this.shrinkTicketImage(req.file);if(file.size>6*1024*1024)throw new Error('图片处理后仍超过 6MB，请换一张');this.addTicketAttachment(await this.uploadTicketFile(file));this.$message.success('图片已上传');req.onSuccess&&req.onSuccess({})}
      catch(e){this.$message.error('图片上传失败：'+e.message);req.onError&&req.onError(e)}
      finally{this.busy=false}
    },
    async uploadTicketDoc(req){
      const name=String(req.file.name||'')
      if(!/\.(pdf|doc|docx|xlsx?|pptx?)$/i.test(name)){this.$message.error('仅支持 PDF、Word、Excel、PPT 文档');req.onError&&req.onError(new Error('unsupported'));return}
      if(req.file.size>20*1024*1024){this.$message.error('文档大小需在 20MB 以内');req.onError&&req.onError(new Error('too large'));return}
      this.busy=true
      try{this.addTicketAttachment(await this.uploadTicketFile(req.file));this.$message.success('文档已上传');req.onSuccess&&req.onSuccess({})}
      catch(e){this.$message.error('文档上传失败：'+e.message);req.onError&&req.onError(e)}
      finally{this.busy=false}
    },
    async handleTicketPaste(event){
      if(this.active!=='workTickets'||!this.editor||this.busy)return
      const files=Array.from(event.clipboardData?.files||[]).filter(file=>/^image\//i.test(file.type))
      if(!files.length)return
      event.preventDefault()
      this.busy=true
      try{
        for(const file of files)this.addTicketAttachment(await this.uploadTicketFile(await this.shrinkTicketImage(file)))
        this.$message.success('已粘贴上传 '+files.length+' 张图片')
      }catch(e){this.$message.error('粘贴上传失败：'+e.message)}
      finally{this.busy=false}
    },
    updateDeepDiveSection(key,index,value){if(Array.isArray(this.form[key]?.locked))this.$set(this.form[key].locked,index,value)},
    removeSettingsImage(){this.settings.ogImage='';this.$message.success('图片已移除，请保存设置')},
    removeFormImage(key){this.$set(this.form,key,'');this.$message.success('图片已移除，请保存后生效')},
    removeGuideMap(){if(!this.form.guide||typeof this.form.guide!=='object')this.$set(this.form,'guide',{});this.$set(this.form.guide,'mapImage','');this.$message.success('参观地图已移除，请保存后生效')},
    removeNestedImage(parentKey,index,subKey){const entry=this.form[parentKey]?.[index];if(!entry)return;this.$set(entry,subKey,'');this.$message.success('图片已移除，请保存后生效')},
    async uploadImage(req,key,target=this.form,targetKey=key,uploadPrefix=''){try{if(!/^image\/(png|jpeg|webp)$/.test(req.file.type))throw new Error('仅支持 PNG、JPG 或 WebP 图片（当前文件类型：'+(req.file.type||'未知')+'）');if(req.file.size>6*1024*1024)throw new Error('图片大小为 '+this.fileSizeLabel(req.file.size)+'，需在 6MB 以内');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(req.file)});const result=await this.request('/admin/upload-image',{method:'POST',body:JSON.stringify({name:req.file.name,type:req.file.type,data,...(key==='og'?{}:{prefix:String(uploadPrefix||key).replace(/[^a-z0-9-]/gi,'')||key,updateSettings:false})})});if(key==='og')this.settings.ogImage=result.path;else this.$set(target,targetKey,targetKey==='icon'?(result.url||result.path):result.path);this.$message.success('图片已上传，记得点「保存」后生效');req.onSuccess(result)}catch(e){this.notifyUploadError('图片上传失败',e);req.onError(e)}},
    notifyUploadError(prefix,e){const message=prefix+'：'+(e&&e.message?e.message:'未知错误，请重试');this.$message({message,type:'error',duration:8000,showClose:true})},
    fileSizeLabel(bytes){const value=Number(bytes)||0;return value>=1024*1024?(value/1024/1024).toFixed(1)+' MB':Math.round(value/1024)+' KB'},
    async uploadNestedImage(req,parentKey,index,subKey){try{if(!/^image\/(png|jpeg|webp)$/.test(req.file.type))throw new Error('仅支持 PNG、JPG 或 WebP 图片');if(req.file.size>6*1024*1024)throw new Error('图片大小需在 6MB 以内');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(req.file)});const result=await this.request('/admin/upload-image',{method:'POST',body:JSON.stringify({name:req.file.name,type:req.file.type,data,prefix:parentKey,updateSettings:false})});this.$set(this.form[parentKey][index],subKey,result.path);this.$message.success('图片上传成功');req.onSuccess(result)}catch(e){this.$message.error('图片上传失败：'+e.message);req.onError(e)}},
    async uploadImageListItem(req,key,index){try{if(!/^image\/(png|jpeg|webp)$/.test(req.file.type))throw new Error('仅支持 PNG、JPG 或 WebP 图片');if(req.file.size>6*1024*1024)throw new Error('图片大小需在 6MB 以内');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(req.file)});const result=await this.request('/admin/upload-image',{method:'POST',body:JSON.stringify({name:req.file.name,type:req.file.type,data,prefix:key,updateSettings:false})});this.$set(this.form[key],index,result.path);this.$message.success('拼贴图已上传');req.onSuccess(result)}catch(e){this.$message.error('图片上传失败：'+e.message);req.onError(e)}},
    async uploadGuideMap(req){try{const name=String(req.file.name||'');if(!/\.(png|jpe?g|webp)$/i.test(name))throw new Error('地图仅支持 PNG、JPG 或 WebP');if(req.file.size>12*1024*1024)throw new Error('地图大小需在 12MB 以内');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(req.file)});const result=await this.request('/admin/upload-map',{method:'POST',body:JSON.stringify({name,type:req.file.type||'application/octet-stream',data})});this.$set(this.form.guide,'mapImage',result.path);this.$message.success('地图已上传（仅可在线查看，不提供下载）');req.onSuccess(result)}catch(e){this.$message.error('地图上传失败：'+e.message);req.onError(e)}},
    readVideoDuration(file){return new Promise((resolve,reject)=>{
      const video=document.createElement('video'),url=URL.createObjectURL(file)
      const finish=(error)=>{clearTimeout(timer);video.onloadedmetadata=null;video.onerror=null;video.removeAttribute('src');URL.revokeObjectURL(url);if(error)reject(error)}
      const timer=setTimeout(()=>finish(new Error('读取视频信息超时，请选择可播放的 MP4 文件')),15000)
      video.preload='metadata'
      video.onloadedmetadata=()=>{const duration=video.duration;if(!Number.isFinite(duration)||duration<=0||video.videoWidth<=0){finish(new Error('视频无法读取，请选择可播放的 MP4 文件'));return}finish();resolve(duration)}
      video.onerror=()=>finish(new Error('视频无法读取，请选择可播放的 MP4 文件'))
      video.src=url
    })},
    uploadAudio(req){return this.uploadMedia(req,'audio')},
    uploadVideo(req){return this.uploadMedia(req,'video')},
    async uploadMedia(req,kind){
      if(this.busy)return
      const editor=this.editor,file=req.file,label=kind==='video'?'视频':'音频'
      let task
      this.busy=true;this.mediaUploadProgress=0;this.mediaUploadKind=label
      try{
        const video=kind==='video'
        if(!(video?/\.mp4$/i:/\.(mp3|m4a)$/i).test(file.name))throw new Error(video?'仅支持 MP4 视频':'仅支持 MP3/M4A 音频')
        if(!file.size||file.size>(video?2*1024*1024*1024:30*1024*1024))throw new Error(video?'视频须在 2GB 以内且不可为空':'音频须在 30MB 以内且不可为空')
        const type=video?'video/mp4':/\.mp3$/i.test(file.name)?'audio/mpeg':'audio/mp4'
        const metadata=video?{durationSeconds:await this.readVideoDuration(file)}:{previewSeconds:this.form.previewSeconds||60}
        task=await this.request('/admin/media-uploads',{method:'POST',body:JSON.stringify({kind,name:file.name,type,sizeBytes:file.size,...metadata})})
        if(!task?.id||!Number.isInteger(task.partSize)||task.partSize<=0||task.partSize>5*1024*1024||task.partCount!==Math.ceil(file.size/task.partSize))throw new Error('上传接口未返回有效的分片任务')
        for(let index=0;index<task.partCount;index++){
          const part=file.slice(index*task.partSize,Math.min(file.size,(index+1)*task.partSize))
          for(let attempt=0;attempt<3;attempt++){
            try{await this.request('/admin/media-uploads/'+task.id+'/parts/'+(index+1),{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:part});break}
            catch(error){if(attempt===2||(error.status&&error.status<500))throw error}
          }
          this.mediaUploadProgress=Math.min(99,Math.floor((index+1)/task.partCount*100));req.onProgress?.({percent:this.mediaUploadProgress})
        }
        const result=await this.request('/admin/media-uploads/'+task.id+'/complete',{method:'POST',body:'{}'})
        if(result?.storage!=='oss'||!Number.isFinite(Number(result.durationSeconds))||(video?!result.ossKey||result.sizeBytes!==file.size:!result.audioFile||!result.previewFile))throw new Error('OSS 未返回完整的上传结果')
        if(this.editor!==editor)throw new Error('编辑页面已改变，请重新进入原记录上传')
        const keys=video?['ossKey','durationSeconds','sizeBytes']:['audioFile','previewFile','durationSeconds','previewSeconds']
        keys.forEach(key=>this.$set(this.form,key,result[key]));this.mediaUploadProgress=100
        this.$message.success(label+'已上传至 OSS'+(video?'':'，已生成 '+result.previewSeconds+' 秒试听')+'；必须再点「保存」才生效')
        req.onSuccess(result)
      }catch(error){
        if(task?.id){try{await this.request('/admin/media-uploads/'+task.id,{method:'DELETE'})}catch{}}
        this.notifyUploadError(label+'上传失败',error);req.onError(error)
      }finally{this.busy=false;this.mediaUploadProgress=0;this.mediaUploadKind=''}
    },
    async openShopProfile(){
      try{if(!await this.canLeaveEditor())return;const profile=await this.request('/admin/shop-profile');this.shopProfileForm=profile;this.shopProfileVisible=true}catch(e){this.$message.error(e.message)}
    },
    async saveShopProfile(){
      try{this.busy=true;this.shopProfileForm=await this.request('/admin/shop-profile',{method:'PATCH',body:JSON.stringify(this.shopProfileForm)});this.shopProfileVisible=false;this.$message.success('店铺配置已保存')}catch(e){this.$message.error(e.message)}finally{this.busy=false}
    },
    async uploadShopLogo(req){
      try{this.busy=true;const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(req.file)});const result=await this.request('/admin/upload-image',{method:'POST',body:JSON.stringify({data,prefix:'shop-logo',updateSettings:false})});this.$set(this.shopProfileForm,'logo',result.path||result.url);req.onSuccess(result)}catch(e){this.$message.error(e.message);req.onError(e)}finally{this.busy=false}
    },
    async saveEditor(continueEditing=false){
      if(this.busy||this.batchBusy||this.publicationChecking||this.aiFilling)return
      const editorError=this.editor?.daysError||this.editor?.noticesError
      if(editorError){this.recordEditorTab='schedule';this.$message.error(editorError);return}
      this.busy=true;this.jsonError=''
      let guideSavedBeforeEntry=false
      try{
        if(this.active==='customTrips' && (!this.form.period || !this.form.client))this.recordEditorTab='trip'
        const valid=await new Promise(resolve=>this.$refs.editForm.validate(resolve));if(!valid)return
        const payload=JSON.parse(JSON.stringify(this.active==='miniProgramBookings'?miniProgramBookingPayload(this.form):this.form));if(this.active==='shopProducts'){payload.specSchema=payload.specSchema||[];payload.skus=payload.skus||[];payload.badge=payload.badge||'';payload.salesCount=payload.salesCount||0}const desiredDestinationIds=this.active==='attractions'?[...(payload.linkedDestinationIds||[])]:null
        for(const field of this.editor.fields.filter(f=>f.type==='json')){try{payload[field.key]=JSON.parse(this.jsonFields[field.key]||'{}')}catch(e){this.jsonError=field.label+' JSON 格式无效：'+e.message;return}}
        if(['routes','attractions'].includes(this.active)&&payload.tags!=null)payload.tags=this.tagValues(payload.tags)
        if(typeof payload.attractionIds==='string')payload.attractionIds=payload.attractionIds.split(/[,，、\s]+/).filter(Boolean)
        if(this.active==='destinations'){payload.sort=this.form.sort==null||this.form.sort===''?null:this.form.sort;const badge=this.form.badgeType||'none';payload.featured=badge==='featured';payload.hiddenGem=badge==='hiddenGem';if(!await this.confirmDestinationPublish(payload))return;if(this.editor.implicitLinks&&payload.cityId===this.editor.originalCityId&&JSON.stringify(payload.attractionIds)===this.editor.originalAttractionIds){delete payload.attractionIds;delete payload.attractionId}else payload.attractionId=payload.attractionIds?.[0]||''}
        if(this.active==='attractions')delete payload.linkedDestinationIds
        if(this.active==='attractions'){payload.sectionOverrides={route:true,expert:true};delete payload.__hideRoute;delete payload.__hideOnline;delete payload.__hideExpert}
        if(this.active==='cities')delete payload.__cityStats
        if(this.active==='customTrips'&&this.dateRange?.length===2)payload.period=this.dateRange.join(' ~ ')
        const includesTravelGuide=this.active==='miniprogramServiceEntries'&&payload.key==='travel-guide'
        // Save/validate the embedded content before reporting the entry as saved.
        if(includesTravelGuide){await this.persistTravelGuide();guideSavedBeforeEntry=true}
        let result
        if(this.active==='homeBanners'){const list=this.data.homeBanners.slice();if(this.editor.isNew)list.push(payload);else{const i=list.findIndex(x=>x.id===this.editor.rowId);if(i>=0)list.splice(i,1,payload)}await this.request('/admin/home-banners',{method:'PUT',body:JSON.stringify({items:list})});result=payload}
        else{const wasNew=this.editor.isNew,endpoint=this.currentMenu.endpoint,id=encodeURIComponent(this.editor.rowId);result=await this.request('/admin/'+endpoint+(wasNew?'':'/'+id),{method:wasNew?'POST':'PATCH',body:JSON.stringify(payload)})}
        guideSavedBeforeEntry=false
        const saved={...payload,...result};this.editor.isNew=false;this.editor.rowId=saved.id||saved.key||this.editor.rowId
        if(this.active==='attractions'){
          const attractionId=result?.id||this.editor.rowId
          if(!attractionId)throw new Error('景点内容已提交，但服务端未返回景点 ID，关联未保存')
          this.$set(this.form,'id',attractionId);this.editor.isNew=false;this.editor.rowId=attractionId
          try{await this.syncAttractionDestinationLinks(attractionId,desiredDestinationIds)}catch(error){await this.verifyAttractions([saved]);await this.loadAll();this.$message.error('景点资料已保存，但关联目的地未完成：'+error.message);return}
          await this.verifyAttractions([saved])
        }
        await this.loadAll();if(continueEditing===true)this.openEditor(saved,false);else this.resetEditor();this.$message.success(includesTravelGuide?'入口资料、出行指南正文及文档配置已保存':result?.token?'后台已保存，分享链接 /trip/'+result.token:'后台已保存')
      }catch(e){this.$message.error(guideSavedBeforeEntry?'出行指南正文及文档已保存，但入口资料未确认保存，请重试：'+e.message:e.message)}finally{this.busy=false}
    },
    async changeAttractionDestinationLinks(row,ids){
      const attractionId=String(row?.id||'');if(!attractionId)return
      this.$set(this.destinationLinkSaving,attractionId,true)
      try{await this.syncAttractionDestinationLinks(attractionId,ids);await this.loadAll();this.$message.success('景点关联已更新')}
      catch(error){this.$message.error('关联修改失败：'+error.message);await this.loadAll()}
      finally{this.$set(this.destinationLinkSaving,attractionId,false)}
    },
    async changeAudioPin(row,isPinned){
      if(this.busy||this.batchBusy||this.publicationChecking||!['online','expert'].includes(row.category))return
      this.busy=true
      try{
        await this.request('/admin/audioTracks/'+encodeURIComponent(row.id),{method:'PATCH',body:JSON.stringify({isPinned:isPinned===true})})
        await this.loadAll()
        this.$message.success(isPinned?'讲解已置顶':'已取消置顶')
      }catch(e){this.$message.error(e.message);await this.loadAll()}finally{this.busy=false}
    },
    async changeShopSort(row,value){
      if(this.busy)return
      const next=(value==null||value==='')?0:Math.max(0,Math.floor(Number(value)||0))
      this.busy=true
      try{
        await this.request('/admin/shop-products/'+encodeURIComponent(row.id),{method:'PATCH',body:JSON.stringify({sort:next})})
        await this.loadAll()
        this.$message.success('排序已保存')
      }catch(e){this.$message.error(e.message);await this.loadAll()}finally{this.busy=false}
    },
    async changeStatus(row,status){if(this.busy||this.batchBusy||this.publicationChecking)return;this.busy=true;try{if(this.active==='destinations'&&!await this.confirmDestinationPublish({...row,status}))return;const endpoint=this.currentMenu.endpoint;const id=encodeURIComponent(row.key||row.id);const path=this.active==='miniprogramTrips'?'/admin/leads/'+id:'/admin/'+endpoint+'/'+id;let patch={status};if(['countries','guides','destinationTypes','homeBanners','miniprogramBanners','miniprogramServiceEntries','heritageGuideBanners'].includes(this.active))patch={enabled:status==='published'};const result=await this.request(path,{method:'PATCH',body:JSON.stringify(patch)});if(this.active==='attractions')await this.verifyAttractions([{...row,...result,status}]);await this.loadAll();this.$message.success('后台状态已保存')}catch(e){this.$message.error(e.message);await this.loadAll()}finally{this.busy=false}},
    async updateVehicleInquiryStatus(row,status){try{await this.request('/admin/leads/'+encodeURIComponent(row.id),{method:'PATCH',body:JSON.stringify({status})});await this.loadAll();this.$message.success('询盘状态已更新')}catch(e){this.$message.error(e.message);this.loadAll()}},
    async deleteVehicleInquiry(row){if(!await this.confirm('确定删除这条用车询盘吗？此操作不可撤销。'))return;try{await this.request('/admin/leads/'+encodeURIComponent(row.id),{method:'DELETE'});await this.loadAll();this.$message.success('用车询盘已删除')}catch(e){this.$message.error(e.message)}},
    selectAttraction(id,checked){if(checked&&!this.selectedAttractionIds.includes(id))this.selectedAttractionIds.push(id);else if(!checked)this.selectedAttractionIds=this.selectedAttractionIds.filter(value=>value!==id)},
    selectAttractionPage(checked){this.selectedAttractionIds=checked?this.paginatedItems.map(row=>row.id):[]},
    async batchAttractionStatus(status){
      if(this.active!=='attractions'||this.attractionView!=='list'||this.busy||this.batchBusy||this.publicationChecking||!['published','unpublished'].includes(status))return
      const targets=this.paginatedItems.filter(row=>this.selectedAttractionIds.includes(row.id)).map(row=>({...row,status}));if(!targets.length)return
      this.batchBusy=true
      try{
        if(!await this.confirm(`将${status==='published'?'发布':'下架'}以下 ${targets.length} 个已勾选景点（仅当前页）。逐项保存，失败项会单独列出：\n${targets.map(row=>`${row.name||'未命名'} · ${row.id}`).join('\n')}`))return
        const saved=[],failed=[]
        for(const row of targets){try{if(!this.token)throw new Error('登录已过期，未执行');const result=await this.request('/admin/attractions/'+encodeURIComponent(row.id),{method:'PATCH',body:JSON.stringify({status})});if(result?.id!==row.id||result.status!==status)throw new Error('保存响应不符，请重新加载核对');saved.push({...row,...result})}catch(error){failed.push({...row,saveError:'保存未确认：'+error.message})}}
        await this.verifyAttractions(saved,failed);await this.loadAll();this.$message[failed.length?'warning':'success'](`批量操作完成：保存成功 ${saved.length} 项，失败/未确认 ${failed.length} 项`)
      }finally{this.batchBusy=false;this.selectedAttractionIds=[]}
    },
    publicationLabel(row){return({checking:'核验中',matched:row.status==='published'?'已公开（匹配）':'已下架（匹配）',mismatch:'结果不一致',unknown:'无法核验',skipped:'未核验'})[row.state]||'未核验'},
    async verifyAttractions(rows,failures=[]){
      if(this.publicationChecking)return
      this.publicationChecking=true;this.publicationCheckedAt=''
      this.publicationResults=[...rows.map(row=>({id:row.id,name:row.name,countryId:row.countryId||'greece',status:row.status,saveError:'',state:'checking',message:''})),...failures.map(row=>({...row,state:'skipped',message:'请重新加载后台核对，不自动重试写入'}))]
      try{for(const country of [...new Set(rows.map(row=>row.countryId||'greece'))]){
        const targets=this.publicationResults.filter(row=>!row.saveError&&row.countryId===country),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000)
        try{
          const response=await fetch('/api/content?country='+encodeURIComponent(country),{cache:'no-store',credentials:'omit',signal:controller.signal});if(!response.ok)throw new Error('公开 API 返回 HTTP '+response.status)
          const content=await response.json();if(!Array.isArray(content.attractions)||!content.attractionDetails||typeof content.attractionDetails!=='object'||Array.isArray(content.attractionDetails))throw new Error('公开响应结构异常')
          for(const row of targets){const item=content.attractions.find(item=>item.id===row.id),detail=Object.prototype.hasOwnProperty.call(content.attractionDetails,row.id);const matches=row.status==='published'?item?.status==='published'&&detail:!item&&!detail;row.state=matches?'matched':'mismatch';row.message=`${country} · 列表${item?'包含':'不包含'} / 详情${detail?'包含':'不包含'}该 ID`}
        }catch(error){for(const row of targets){row.state='unknown';row.message=error.name==='AbortError'?'公开 API 核验超时；后台保存结果不受影响':error.message}}
        finally{clearTimeout(timer)}
      }}finally{this.publicationChecking=false;this.publicationCheckedAt=new Date().toLocaleString('zh-CN')}
    },
    confirm(message){if(this.confirmVisible)return Promise.resolve(false);return new Promise(resolve=>{this.confirmText=message;this.confirmHandler=resolve;this.confirmVisible=true})},
    resolveConfirm(value){this.confirmVisible=false;this.confirmHandler?.(value);this.confirmHandler=null},
    async changeDestSort(row,value){
      if(this.busy)return
      const next=(value==null||value==='')?null:Math.floor(Number(value))
      if((row.sort??null)===(next??null))return
      this.busy=true
      try{
        const payload=next==null?{sort:null}:{sort:next}
        await this.request('/admin/destinations/'+encodeURIComponent(row.id),{method:'PATCH',body:JSON.stringify(payload)})
        this.$set(row,'sort',next)
        const list=this.data.destinations
        list.sort((a,b)=>{const sa=Number.isFinite(Number(a.sort))?Number(a.sort):Number.MAX_SAFE_INTEGER;const sb=Number.isFinite(Number(b.sort))?Number(b.sort):Number.MAX_SAFE_INTEGER;return sa-sb||String(a.name||'').localeCompare(String(b.name||''),'zh-CN')})
        this.$message.success(next==null?'排序权重已清除':'排序权重已保存')
      }catch(e){this.$message.error(e.message);await this.loadAll()}finally{this.busy=false}
    },
    async deleteRow(row){if(!await this.confirm('确定删除这条内容吗？此操作不可撤销。'))return;try{await this.request('/admin/'+this.currentMenu.endpoint+'/'+encodeURIComponent(row.key||row.id),{method:'DELETE'});await this.loadAll();this.$message.success('已删除')}catch(e){this.$message.error(e.message)}},
    async copyGuide(row){if(!await this.confirm('将复制此导游的多语言文案、头像、资质、擅长方向与评价为新草稿，确认继续？'))return;const copy=JSON.parse(JSON.stringify(row));copy.id=(row.id||'guide')+'-copy-'+Date.now().toString(36);copy.name=(copy.name||'导游')+'（副本）';copy.enabled=false;copy.featured=false;this.openEditor(copy,true);this.$message.info('已复制为未发布草稿，请修改导游 ID 与姓名后保存')},
    async saveSettings(label='站点配置'){try{this.busy=true;await this.request('/admin/settings',{method:'PATCH',body:JSON.stringify(this.active==='settings'&&this.settingsTab==='serviceFlow'?{serviceFlowFees:this.settings.serviceFlowFees}:this.settings)});await this.loadAll();this.$message.success(`${label}已保存`)}catch(e){this.$message.error(e.message)}finally{this.busy=false}},
    async saveDetailPage(){try{this.busy=true;const payload=JSON.parse(JSON.stringify(this.detailPage));for(const key of ['route','online','expert']){if(payload.sections[key].visible===false)payload.sections[key].hidden=true;else delete payload.sections[key].hidden;delete payload.sections[key].visible}this.detailPage=await this.request('/admin/attraction-detail-page',{method:'PATCH',body:JSON.stringify(payload)});for(const key of ['route','online','expert'])this.$set(this.detailPage.sections[key],'visible',this.detailPage.sections[key].hidden!==true);this.$message.success('景点详情配置已保存')}catch(e){this.$message.error(e.message)}finally{this.busy=false}}
  }
}
</script>
<style>
@import './admin-element.css';
.el-dialog.admin-entry-guide{border-radius:12px;overflow:hidden}
.admin-entry-guide .el-dialog__header{padding:22px 26px 16px;border-bottom:1px solid #e2ebeb}
.admin-entry-guide .el-dialog__title{font-size:19px;font-weight:650;color:#21363a}
.admin-entry-guide .el-dialog__body{max-height:76vh;overflow:auto;padding:18px 26px 22px;background:#f7faf9}
.admin-entry-guide .el-dialog__footer{padding:12px 26px;border-top:1px solid #e2ebeb;background:#fff}
.entry-guide-intro{margin:0 0 18px;padding:13px 16px;border-left:3px solid #178c86;border-radius:0 7px 7px 0;background:#eef7f5;color:#53686b}
.entry-guide-intro .eyebrow{color:#14827e;font-size:10px;letter-spacing:.13em}
.entry-guide-intro p{margin:6px 0 0;line-height:1.65}
.entry-guide-groups{display:flex;flex-direction:column;gap:20px}
.entry-guide-group h3{margin:0 0 10px;color:#30474b;font-size:14px}
.entry-guide-group .entry-guide-card-row{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px;align-items:stretch}
.entry-guide-card{margin-bottom:0;padding:13px 14px;border:1px solid #e2eaea;border-radius:8px;background:#fff;box-shadow:0 2px 7px rgba(30,64,65,.035);display:flex;flex-direction:column}
.entry-guide-card .el-button{margin-top:auto;align-self:flex-start}
.entry-guide-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.entry-guide-card-head strong{color:#20383a;font-size:14px}
.entry-guide-card p{margin:9px 0 0;color:#607174;font-size:12px;line-height:1.6}
.entry-guide-card p b{margin-right:7px;color:#357270;font-weight:600}
.entry-guide-card .entry-guide-desc{margin-top:4px;color:#78878a}
.entry-guide-card .el-button{margin-top:10px}
@media(max-width:700px){.admin-entry-guide .el-dialog__header{padding:18px 18px 14px}.admin-entry-guide .el-dialog__body{padding:14px 14px 18px}.entry-guide-group .entry-guide-card-row{grid-template-columns:1fr;gap:10px}.entry-guide-card{padding:12px}}
.detail-locale-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.detail-locale-grid .el-form-item{margin-bottom:12px}
.el-admin .form-grid.form-grid-single{grid-template-columns:minmax(0,1fr)}
.el-admin .rich-text-control{width:100%;overflow:hidden;border:1px solid #d9e2e5;border-radius:8px;background:#fff;box-shadow:0 1px 2px rgba(25,50,58,.04);transition:border-color .18s ease,box-shadow .18s ease}
.el-admin .rich-text-control:focus-within{border-color:#168c88;box-shadow:0 0 0 3px rgba(22,140,136,.12)}
.el-admin .rich-text-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:8px 10px;border-bottom:1px solid #e8edef;background:linear-gradient(180deg,#fbfdfd,#f5f8f8)}
.el-admin .rich-text-toolbar button{min-width:34px;height:30px;padding:0 10px;border:1px solid transparent;border-radius:5px;background:transparent;color:#40545a;font:inherit;font-size:12px;cursor:pointer;transition:background .15s ease,color .15s ease,border-color .15s ease}
.el-admin .rich-text-toolbar button:hover{border-color:#dce9e9;background:#fff;color:#087f7a}
.el-admin .rich-text-toolbar button:focus-visible{outline:2px solid #168c88;outline-offset:1px}
.el-admin .rich-text-editable{min-height:150px;padding:14px 16px;outline:none;color:#34464b;font-size:14px;line-height:1.8;overflow-wrap:anywhere}
.el-admin .rich-text-editable:empty:before{content:'输入景点介绍… 可使用粗体、列表与安全链接';color:#a0adb1;pointer-events:none}
.el-admin .rich-text-editable p{margin:0 0 10px}
.el-admin .rich-text-editable ul,.el-admin .rich-text-editable ol{padding-left:24px}
.el-admin .rich-text-editable blockquote{margin:10px 0;padding:8px 12px;border-left:3px solid #168c88;border-radius:0 4px 4px 0;background:#f3f9f8;color:#53666b}
.el-admin .rich-text-editable a{color:#087f7a;text-decoration:underline;text-underline-offset:2px}
.el-admin .audio-translation-preview{margin:10px 0 20px;padding:14px 18px;border:1px solid #d9e9e7;border-radius:8px;background:#f5faf9;color:#34464b;overflow-wrap:anywhere}
.el-admin .audio-translation-preview p{margin:8px 0 0;line-height:1.6;white-space:pre-wrap}
.el-admin .audio-category-toolbar{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0 0 12px;padding:10px 12px;border:1px solid #e3eceb;border-radius:8px;background:#f8fbfa}
.el-admin .audio-category-heading{margin-right:4px;color:#617176;font-size:12px;font-weight:600;white-space:nowrap}
.el-admin .audio-category-toolbar button{display:inline-flex;align-items:center;gap:9px;min-height:36px;padding:0 12px;border:1px solid #dce7e6;border-radius:6px;background:#fff;color:#53666b;font:inherit;font-size:13px;cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease}
.el-admin .audio-category-toolbar button:hover{border-color:#85bcb6;color:#087f7a}
.el-admin .audio-category-toolbar button:focus-visible{outline:2px solid #168c88;outline-offset:2px}
.el-admin .audio-category-toolbar button.is-active{border-color:#07857e;background:#eaf6f4;color:#087f7a;font-weight:600}
.el-admin .audio-category-toolbar button b{display:inline-grid;min-width:20px;height:20px;place-items:center;border-radius:10px;background:#edf2f2;color:#657579;font-size:11px;font-weight:600}
.el-admin .audio-category-toolbar button.is-active b{background:#07857e;color:#fff}
.el-admin .audio-category-tag{border-color:#d7e9e6;color:#087f7a;background:#f0f8f7}
.el-admin .image-list-editor{display:grid;gap:10px;width:100%}
.el-admin .image-list-entry{display:grid;grid-template-columns:minmax(150px,220px) minmax(0,1fr);gap:10px;padding:10px;border:1px solid #e2eaea;border-radius:8px;background:#fbfdfd}
.el-admin .image-list-entry>.el-input{grid-column:1/-1}
.el-admin .image-list-entry .image-preview{height:120px;margin:0}
.el-admin .image-list-entry .image-preview img{height:100%;object-fit:cover}
.el-admin .image-list-actions{display:flex;align-content:center;align-items:center;flex-wrap:wrap;gap:6px}
.el-admin .image-list-actions>b{width:100%;color:#486064;font-size:12px}
@media(max-width:700px){.el-admin .image-list-entry{grid-template-columns:1fr}.el-admin .image-list-entry>.el-input{grid-column:auto}}
.el-admin .attachment-editor{width:100%;display:grid;gap:10px}
.el-admin .attachment-list{display:grid;gap:8px}
.el-admin .attachment-entry{display:grid;grid-template-columns:72px minmax(0,1fr) auto;align-items:center;gap:10px;padding:8px;border:1px solid #e2eaea;border-radius:8px;background:#fbfdfd}
.el-admin .attachment-entry img{width:72px;height:54px;object-fit:cover;border-radius:6px;border:1px solid #e2eaea;background:#fff}
.el-admin .attachment-doc-icon{display:grid;place-items:center;width:72px;height:54px;border-radius:6px;border:1px solid #e2eaea;background:#fff;color:#07857e;font-size:22px}
.el-admin .attachment-meta{display:grid;gap:2px;min-width:0}
.el-admin .attachment-meta a{color:#087f7a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.el-admin .attachment-meta small{color:#6b7d82;font-size:12px}
.el-admin .attachment-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.el-admin .attachment-hint{color:#6b7d82;font-size:12px}
.el-admin .attachment-empty{color:#8b9aa0;font-size:13px}
.mini-booking-detail-form .el-form-item{margin-bottom:14px}
.mini-booking-detail-form .el-form-item__content{color:#34464b;line-height:1.6;overflow-wrap:anywhere}
.mini-booking-requirements{min-height:46px;padding:10px 12px;border:1px solid #e2eaea;border-radius:7px;background:#f8fbfa;white-space:pre-wrap;overflow-wrap:anywhere}
@media(max-width:700px){.el-dialog.mini-booking-detail-dialog{margin-top:5vh!important}}
</style>
