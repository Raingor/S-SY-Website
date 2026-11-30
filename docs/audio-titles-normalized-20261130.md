# 音频标题统一为「中文（English）」— 2026-11-30

生产内容数据修改，**只改 `sy_site_data.payload_json` 中 `data.audioTracks[].title` 一个字段**。

## 1. 概览

| 项目 | 数值 |
| --- | --- |
| 数据位置 | `sygreece_website.sy_site_data`，`data_key=main` |
| 范围 | `audioTracks` 中 `category=online` 且 `status=published` = **181 条** |
| 标题被修改 | **126 条** |
| 已符合格式未改动 | **55 条** |
| 其中：把原有英文移入全角括号 | 104 条 |
| 其中：新补英文 | **22 条** |
| 未纳入范围 | `heritage` 66 条、`online` 未发布 3 条（保持原样） |
| 目标格式 | 中文名 + `（` U+FF08 + English + `）` U+FF09，括号前无空格 |

## 2. 备份与校验值

- 备份目录：`/root/sy-greece-backups/audio-titles-20261130180120`（`chmod 700`，`main-before.json` 为改前 `payload_json` 原始字节）
  - `main-before.json` — 改前完整 payload（原始字节）
  - `audioTracks-before.json` — 改前 `audioTracks` 数组（缩进 1，便于比对）
  - `titles-mapping.json` — 本次 181 条 id/旧标题/新标题对照（含未改动项）
  - `meta.txt` / `sha256sums.txt` — 时间戳、字节数、哈希
- `payload_json` sha256 改前：`77f7e6a82783238a2882fc699956de0d8b315253531209cf7cb0fd2e43f38382`（990,541 bytes）
- `payload_json` sha256 改后：`e27dfda903d369315a356edaaebc7464609b9e26a71a5361004da786efae84a9`（991,852 bytes）
- 写入后回读数据库校验 sha256 与改后一致；`sy_site_data_audit` 已按 `saveData()` 同样口径补一条审计行。
- 写入前对改前/改后 JSON 做逐路径深度比对：**变更路径 126 条，全部为 `/audioTracks/<i>/title`，非 title 差异 0 条**。

## 3. 写入方式与重启说明

本次没有走 `PATCH /api/admin/audioTracks/<id>`。原因：该处理器保存时无条件执行
`payload.unlockMode = effectiveUnlockMode(payload)`（`effectiveUnlockMode()` 对任何存在的 track 恒返回 `membership`），
会把现存 `unlockMode=attraction` 的 94 条和 `unlockMode=locked` 的 2 条改写成 `membership`，
违反「不要改解锁方式」。因此改用服务端 Node + `mariadb` 驱动直接写入 `payload_json`，
按 `storage.mjs` 的 `saveData()` 同一口径（`JSON.stringify(data)` + UPSERT + audit 行）落库，
保证除 title 外所有字段（含 `unlockMode` 94/2/154 分布、`titleTw`、`titleEn`、`description`、`durationSeconds`、`previewSeconds`、`audioFile`、`previewFile`、`sort`、`category`、`attractionId`、`id`）字节级不变。

**执行了一次 `systemctl restart sy-greece.service`**：服务把 `data` 全量缓存在内存（`storage.mjs` 的 `dataCache`，仅启动时 `initStorage()` 读取），
没有重载接口；不重启则 `/api/content` 仍返回旧标题。重启后 `is-active=active`、`MainPID` cwd 仍为
`/www/wwwroot/sy-greece-releases/20261130-city-stats-16db905`，未改任何代码或部署物。

## 4. 需主人复核的条目

### 4.1 新补英文（22 条，原来完全没有英文）

| 旧标题 | 新标题 | 英文来源 |
| --- | --- | --- |
| 雅典卫城博物馆 | 雅典卫城博物馆（Acropolis Museum） | 景点数据 `attraction.en` |
| 吕卡维多斯山 | 吕卡维多斯山（Mount Lycabettus） | 景点数据 `attraction.en` |
| 哈德良拱门 | 哈德良拱门（Arch of Hadrian） | 景点数据 `attraction.en` |
| 奥林匹亚宙斯神庙 | 奥林匹亚宙斯神庙（Temple of Olympian Zeus） | 景点数据 `attraction.en` |
| 宪法广场 | 宪法广场（Syntagma Square） | 景点数据 `attraction.en` |
| 普拉卡老城 | 普拉卡老城（Plaka） | 景点数据 `attraction.en` |
| 泛雅典娜体育场 | 泛雅典娜体育场（Panathenaic Stadium） | 景点数据 `attraction.en` |
| 雅典国家考古博物馆 | 雅典国家考古博物馆（National Archaeological Museum） | 景点数据 `attraction.en` |
| 苏尼翁角波塞冬神庙 | 苏尼翁角波塞冬神庙（Temple of Poseidon, Sounion） | 景点数据 `attraction.en` |
| 雅典古市集 | 雅典古市集（Ancient Agora of Athens） | 景点数据 `attraction.en` |
| 德尔斐考古遗址 | 德尔斐考古遗址（Archaeological Site of Delphi） | 景点数据 `attraction.en` |
| 德尔斐考古博物馆 | 德尔斐考古博物馆（Archaeological Museum of Delphi） | 景点数据 `attraction.en` |
| 雅典人金库 | 雅典人金库（Treasury of the Athenians） | 景点数据 `attraction.en` |
| 德尔斐古剧场 | 德尔斐古剧场（Ancient Theatre of Delphi） | 景点数据 `attraction.en` |
| 德尔斐运动场 | 德尔斐运动场（Ancient Stadium of Delphi） | 景点数据 `attraction.en` |
| 神遇・孔子与苏格拉底雕像 | 神遇・孔子与苏格拉底雕像（Dialogue: Confucius & Socrates） | 景点数据 `attraction.en` |
| 阿拉霍瓦钟塔 | 阿拉霍瓦钟塔（Clock Tower） | 景点数据 `attraction.en` |
| 国旗观景台 | 国旗观景台（Acropolis Flag Viewpoint） | 人工判断（景点 `en` 是父级「Acropolis of Athens」，不适用） |
| 一层：底层主展厅（史前文物、古风 / 古典雕塑、青铜珍宝、罗马雕塑） | 一层：底层主展厅（史前文物、古风 / 古典雕塑、青铜珍宝、罗马雕塑）（Ground Floor） | 人工判断（国家考古博物馆楼层） |
| 二层：上层展厅（圣托里尼壁画、陶瓶长廊、塔纳格拉陶偶、珠宝玻璃器） | 二层：上层展厅（圣托里尼壁画、陶瓶长廊、塔纳格拉陶偶、珠宝玻璃器）（Upper Floor） | 人工判断（国家考古博物馆楼层） |
| 区域 5：南部片区（阿格里帕音乐厅、圣使徒教堂、南柱廊遗址） | 区域 5：南部片区（阿格里帕音乐厅、圣使徒教堂、南柱廊遗址）（South Side of the Ancient Agora） | 人工判断（古市集分区） |
| 【-1层】古代雅典街区考古遗址 | 【-1层】古代雅典街区考古遗址（Ancient Athenian Neighbourhood Excavation） | 人工判断（卫城博物馆地下发掘区） |

### 4.2 长描述型（4 条，括号内是中文说明，英文另起一个全角括号追加在末尾）

按规则 5 处理：不把英文塞进中文说明括号，改为「中文说明括号」之后**单独加英文括号**，读起来不改原意。

| 旧标题 | 新标题 |
| --- | --- |
| 一层：底层主展厅（史前文物、古风 / 古典雕塑、青铜珍宝、罗马雕塑） | 一层：底层主展厅（史前文物、古风 / 古典雕塑、青铜珍宝、罗马雕塑）（Ground Floor） |
| 二层：上层展厅（圣托里尼壁画、陶瓶长廊、塔纳格拉陶偶、珠宝玻璃器） | 二层：上层展厅（圣托里尼壁画、陶瓶长廊、塔纳格拉陶偶、珠宝玻璃器）（Upper Floor） |
| 区域 3：西侧行政宗教建筑群（皇家柱廊、宙斯自由柱廊、议事厅、圆厅 Tholos、米特隆神庙） | 区域 3：西侧行政宗教建筑群（皇家柱廊、宙斯自由柱廊、议事厅、圆厅 Tholos、米特隆神庙）（West Side of the Ancient Agora） |
| 区域 5：南部片区（阿格里帕音乐厅、圣使徒教堂、南柱廊遗址） | 区域 5：南部片区（阿格里帕音乐厅、圣使徒教堂、南柱廊遗址）（South Side of the Ancient Agora） |

如主人更希望改成「一层：底层主展厅 Ground Floor（史前文物、…）」这种英文紧跟名称、说明留在括号里的写法，可再调整这 4 条。

### 4.3 中文措辞微调（2 条，为符合「中文（English）」不得不动中文）

| 旧标题 | 新标题 | 说明 |
| --- | --- | --- |
| 伽勒里乌斯宫遗址与Rotunda | 伽勒里乌斯宫遗址与圆形神殿（Galerius Palace & Rotunda） | 原英文 `Rotunda` 夹在中文中间，无法直接移入括号；补中文「圆形神殿」，英文沿用景点 `en` |
|  Psaropetra日落观景台 | 普萨罗佩特拉日落观景台（Psaropetra Viewpoint） | 原标题以拉丁字母开头且有前导空格；补中文音译「普萨罗佩特拉」 |

### 4.4 原有英文一律保留（未按景点 `en` 重译）

按规则 3，已带英文的条目只做「移入全角括号」，不重译。以下条目与景点数据 `attraction.en` 用词不同，仍保留原标题里的英文，供主人决定是否统一：

| 标题 | 保留的英文 | 景点数据里的英文 |
| --- | --- | --- |
| 圣斯彼利当教堂（Church of Agios Spyridon） | Church of Agios Spyridon | Church of Agios Spyridonas |
| 帕拉米蒂城堡（Palamidi Castle） | Palamidi Castle | Palamidi Fortress |
| 大梅黛奥拉修道院（Great Meteoron Monastery） | Great Meteoron Monastery | Holy Monastery of Great Meteoron |
| 卢萨诺斯修道院（Roussanou Monastery） | Roussanou Monastery | Holy Monastery of Roussanou |
| 卡兰巴卡小镇（Kalambaka） | Kalambaka | Kalambaka Town |
| 圣斯蒂芬修道院（Monastery of Saint Stephen） | Monastery of Saint Stephen | Holy Monastery of St. Stephen |
| 瓦尔纳姆修道院（Varlaam Monastery） | Varlaam Monastery | Holy Monastery of Varlaam |
| 奥林匹亚古遗址（Ancient Olympia） | Ancient Olympia | Archaeological Site of Olympia |
| 古体育场（Ancient Stadium） | Ancient Stadium | Ancient Stadium of Olympia |
| 赫拉神庙（Temple of Hera） | Temple of Hera | Temple of Hera at Olympia |
| 宙斯神庙（Temple of Zeus） | Temple of Zeus | Temple of Zeus at Olympia |
| 阿斯克勒庇俄斯圣地（Sanctuary of Asklepios） | Sanctuary of Asklepios | Sanctuary of Asclepius |
| 加莱里乌斯拱门（Arch of Galerius） | Arch of Galerius | Arch of Galerius (Kamara) |
| 塞萨洛尼基老城区阿诺波利斯（Ano Poli） | Ano Poli | Upper Old Town (Ano Poli) |
| 马尔瓦西亚酒庄（Malvasia Winery） | Malvasia Winery | Malvasia Wine Cellar |
| 莫奈姆瓦夏古城堡（Monemvasia Castle） | Monemvasia Castle | Monemvasia Fortress Town |
| 莫奈姆瓦夏下城区（Lower Town） | Lower Town | Lower Town (Kato Chora) |
| 圣安德烈亚大教堂（Cathedral of Saint Andrew） | Cathedral of Saint Andrew | Church of Saint Andrew |
| 克诺索斯王宫（Palace of Knossos） | Palace of Knossos | Knossos Palace |
| 阿克罗蒂里考古遗址（Akrotiri） | Akrotiri | Akrotiri Archaeological Site |
| 费拉小镇（Fira） | Fira | Fira Town |
| 伊亚小镇（Oia） | Oia | Oia Village |
| 红沙滩（Red Beach） | Red Beach | Red Beach & Black Beach |
| 黑沙滩（Perissa Black Sand Beach） | Perissa Black Sand Beach | Red Beach & Black Beach |
| 米克诺斯小巷迷宫（Mykonos Town Labyrinth Alley） | Mykonos Town Labyrinth Alley | Mykonos Town (Chora) |
| 小威尼斯（Little Venice） | Little Venice | Little Venice (Mikri Venetia) |
| 沉船湾（Navagio Beach） | Navagio Beach | Navagio Beach (Shipwreck) |
| 帕特农神庙（Parthenon） | Parthenon | Acropolis of Athens |
| 比雷埃夫斯港（Piraeus Port） | Piraeus Port | Port of Piraeus |
| 沃立歌美尼湖（Vouliagmeni Lake） | Vouliagmeni Lake | Lake Vouliagmeni |
| 阿拉霍瓦老城（Arachova） | Arachova | Arachova Old Town |
| 阿拉霍瓦圣乔治教堂（Agios Georgios） | Agios Georgios | Church of Saint George |
| 阿特柔斯宝库（Treasury of Atreus） | Treasury of Atreus | Treasury of Atreus (Tomb of Agamemnon) |
| 斯巴达考古遗址（Ancient Sparta Archaeological Site） | Ancient Sparta Archaeological Site | Archaeological Site of Sparta |
| 维尔吉纳皇家陵墓（Royal Tombs of Vergina） | Royal Tombs of Vergina | Royal Tombs of Aegae |
| 腓力普二世宫（Palace of Philip II） | Palace of Philip II | Palace of Aegae |
| 埃盖古城剧场（Ancient Theatre of Aigai） | Ancient Theatre of Aigai | Ancient Theatre of Aegae |
| 大都会圣母报喜主教堂（Cathedral of the Annunciation） | Cathedral of the Annunciation | Orthodox Metropolitan Cathedral (Ypapanti) |
| 伊莫洛维里小镇（Imerovigli） | Imerovigli | Imerovigli Village |
| 阿吉纳渔港（Aegina Fishing Port） | Aegina Fishing Port | Aegina Fishing Harbour |
| 埃伊纳有机开心果园（Organic Pistachio Orchard） | Organic Pistachio Orchard | Organic Pistachio Orchards |
| 阿格里帕纪念碑（Monument of Agrippa） | Monument of Agrippa | Acropolis of Athens |
| 贝勒门（Beule Gate） | Beule Gate | Acropolis of Athens |
| 厄瑞克提翁神庙（Erechtheion） | Erechtheion | Acropolis of Athens |
| 酒神剧场（Theatre of Dionysus） | Theatre of Dionysus | Acropolis of Athens |
| 卫城山门（Propylaea） | Propylaea | Acropolis of Athens |
| 希罗多・阿提库斯剧场（Odeon of Herodes Atticus） | Odeon of Herodes Atticus | Acropolis of Athens |
| 雅典娜圣橄榄树（Sacred Olive Tree of Athena） | Sacred Olive Tree of Athena | Acropolis of Athens |
| 雅典娜胜利神庙（Temple of Athena Nike） | Temple of Athena Nike | Acropolis of Athens |
| 区域 1：阿塔罗斯柱廊 & 古市集博物馆（Stoa of Attalos / Ancient Agora Museum） | Stoa of Attalos / Ancient Agora Museum | Ancient Agora of Athens |
| 区域 2：中央广场 & 泛雅典娜大道（Central Agora & Panathenaic Way） | Central Agora & Panathenaic Way | Ancient Agora of Athens |
| 区域 3：西侧行政宗教建筑群（皇家柱廊、宙斯自由柱廊、议事厅、圆厅 Tholos、米特隆神庙）（West Side of the Ancient Agora） | West Side of the Ancient Agora | Ancient Agora of Athens |
| 区域 4：赫菲斯托斯神庙（Temple of Hephaestus） | Temple of Hephaestus | Ancient Agora of Athens |
| 【底层4号展厅】阿伽门农黄金面具（Mask of Agamemnon） | Mask of Agamemnon | National Archaeological Museum |

## 5. 完整对照表（按城市分组，181 条）

标记：`—` 未改动（原已符合格式）；`移` 原有英文移入全角括号；`补` 新补英文。

### 雅典（75 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 雅典卫城Acropolis of Athens | 雅典卫城（Acropolis of Athens） | 移 |
| 2 | 雅典卫城博物馆 | 雅典卫城博物馆（Acropolis Museum） | 补 |
| 3 | 吕卡维多斯山 | 吕卡维多斯山（Mount Lycabettus） | 补 |
| 4 | 哈德良拱门 | 哈德良拱门（Arch of Hadrian） | 补 |
| 5 | 奥林匹亚宙斯神庙 | 奥林匹亚宙斯神庙（Temple of Olympian Zeus） | 补 |
| 6 | 宪法广场 | 宪法广场（Syntagma Square） | 补 |
| 7 | 普拉卡老城 | 普拉卡老城（Plaka） | 补 |
| 8 | 泛雅典娜体育场 | 泛雅典娜体育场（Panathenaic Stadium） | 补 |
| 9 | 雅典国家考古博物馆 | 雅典国家考古博物馆（National Archaeological Museum） | 补 |
| 10 | 苏尼翁角波塞冬神庙 | 苏尼翁角波塞冬神庙（Temple of Poseidon, Sounion） | 补 |
| 11 | 雅典古市集 | 雅典古市集（Ancient Agora of Athens） | 补 |
| 12 | 帕特农神庙Parthenon | 帕特农神庙（Parthenon） | 移 |
| 13 | 贝纳基博物馆Benaki Museum | 贝纳基博物馆（Benaki Museum） | 移 |
| 14 | 扎皮翁宫Zappeion Megaron | 扎皮翁宫（Zappeion Megaron） | 移 |
| 15 | 哈德良图书馆Hadrian's Library | 哈德良图书馆（Hadrian's Library） | 移 |
| 16 | 雅典国家科学院Academy of Athens | 雅典国家科学院（Academy of Athens） | 移 |
| 17 | 神遇・孔子与苏格拉底雕像 | 神遇・孔子与苏格拉底雕像（Dialogue: Confucius & Socrates） | 补 |
| 18 | 比雷埃夫斯港Piraeus Port | 比雷埃夫斯港（Piraeus Port） | 移 |
| 19 | 沃立歌美尼湖Vouliagmeni Lake | 沃立歌美尼湖（Vouliagmeni Lake） | 移 |
| 20 | 希腊总理府Maximos Mansion | 希腊总理府（Maximos Mansion） | 移 |
| 21 | 希腊总统府Presidential Mansion | 希腊总统府（Presidential Mansion） | 移 |
| 22 | 阿纳菲奥提卡街区Anafiotika | 阿纳菲奥提卡街区（Anafiotika） | 移 |
| 23 | 国家花园National Garden | 国家花园（National Garden） | 移 |
| 24 | 阿格里帕纪念碑Monument of Agrippa | 阿格里帕纪念碑（Monument of Agrippa） | 移 |
| 25 | 贝勒门Beule Gate | 贝勒门（Beule Gate） | 移 |
| 26 | 厄瑞克提翁神庙Erechtheion | 厄瑞克提翁神庙（Erechtheion） | 移 |
| 27 | 国旗观景台 | 国旗观景台（Acropolis Flag Viewpoint） | 补 |
| 28 | 酒神剧场Theatre of Dionysus | 酒神剧场（Theatre of Dionysus） | 移 |
| 29 | 卫城山门Propylaea | 卫城山门（Propylaea） | 移 |
| 30 | 希罗多・阿提库斯剧场Odeon of Herodes Atticus | 希罗多・阿提库斯剧场（Odeon of Herodes Atticus） | 移 |
| 31 | 雅典娜圣橄榄树Sacred Olive Tree of Athena | 雅典娜圣橄榄树（Sacred Olive Tree of Athena） | 移 |
| 32 | 雅典娜胜利神庙Temple of Athena Nike | 雅典娜胜利神庙（Temple of Athena Nike） | 移 |
| 33 | 一层：底层主展厅（史前文物、古风 / 古典雕塑、青铜珍宝、罗马雕塑） | 一层：底层主展厅（史前文物、古风 / 古典雕塑、青铜珍宝、罗马雕塑）（Ground Floor） | 补 |
| 34 | 二层：上层展厅（圣托里尼壁画、陶瓶长廊、塔纳格拉陶偶、珠宝玻璃器） | 二层：上层展厅（圣托里尼壁画、陶瓶长廊、塔纳格拉陶偶、珠宝玻璃器）（Upper Floor） | 补 |
| 35 | 区域 1：阿塔罗斯柱廊 & 古市集博物馆 Stoa of Attalos / Ancient Agora Museum | 区域 1：阿塔罗斯柱廊 & 古市集博物馆（Stoa of Attalos / Ancient Agora Museum） | 移 |
| 36 | 区域 2：中央广场 & 泛雅典娜大道 Central Agora & Panathenaic Way | 区域 2：中央广场 & 泛雅典娜大道（Central Agora & Panathenaic Way） | 移 |
| 37 | 区域 3：西侧行政宗教建筑群（皇家柱廊、宙斯自由柱廊、议事厅、圆厅 Tholos、米特隆神庙） | 区域 3：西侧行政宗教建筑群（皇家柱廊、宙斯自由柱廊、议事厅、圆厅 Tholos、米特隆神庙）（West Side of the Ancient Agora） | 移 |
| 38 | 区域 4：赫菲斯托斯神庙 Temple of Hephaestus | 区域 4：赫菲斯托斯神庙（Temple of Hephaestus） | 移 |
| 39 | 区域 5：南部片区（阿格里帕音乐厅、圣使徒教堂、南柱廊遗址） | 区域 5：南部片区（阿格里帕音乐厅、圣使徒教堂、南柱廊遗址）（South Side of the Ancient Agora） | 补 |
| 40 | 【底层4号展厅】阿伽门农黄金面具Mask of Agamemnon | 【底层4号展厅】阿伽门农黄金面具（Mask of Agamemnon） | 移 |
| 41 | 【底层15号展厅】阿尔忒弥西翁青铜神像（Artemision Bronze） | 【底层15号展厅】阿尔忒弥西翁青铜神像（Artemision Bronze） | — |
| 42 | 【底层38号展厅】安提基特拉机械（Antikythera Mechanism） | 【底层38号展厅】安提基特拉机械（Antikythera Mechanism） | — |
| 43 | 【底层4号展厅】瓦菲奥黄金杯（Vapheio Cups） | 【底层4号展厅】瓦菲奥黄金杯（Vapheio Cups） | — |
| 44 | 【底层4号展厅】迈锡尼黄金葬墓饰品（Mycenaean Gold Ornaments） | 【底层4号展厅】迈锡尼黄金葬墓饰品（Mycenaean Gold Ornaments） | — |
| 45 | 【底层34号展厅】青铜骑马少年像（Jockey of Artemision） | 【底层34号展厅】青铜骑马少年像（Jockey of Artemision） | — |
| 46 | 【底层49—56号展厅】古希腊陶器与彩绘瓶（Ancient Greek Vases） | 【底层49—56号展厅】古希腊陶器与彩绘瓶（Ancient Greek Vases） | — |
| 47 | 【二层48号展厅】拳击少年壁画（Boxing Children Fresco） | 【二层48号展厅】拳击少年壁画（Boxing Children Fresco） | — |
| 48 | 【二层48号展厅】春天壁画（Spring Fresco） | 【二层48号展厅】春天壁画（Spring Fresco） | — |
| 49 | 【二层48号展厅】羚羊壁画（Antelopes Fresco） | 【二层48号展厅】羚羊壁画（Antelopes Fresco） | — |
| 50 | 【二层48号展厅】锡拉岛古代床榻（Ancient Bed from Akrotiri） | 【二层48号展厅】锡拉岛古代床榻（Ancient Bed from Akrotiri） | — |
| 51 | 【底层28号展厅】奥林匹亚拳击手青铜头像（Bronze Head of a Boxer） | 【底层28号展厅】奥林匹亚拳击手青铜头像（Bronze Head of a Boxer） | — |
| 52 | 【底层21号展厅】叙拉古式阿佛洛狄忒（Aphrodite of Syracuse） | 【底层21号展厅】叙拉古式阿佛洛狄忒（Aphrodite of Syracuse） | — |
| 53 | 【-1层】古代雅典街区考古遗址 | 【-1层】古代雅典街区考古遗址（Ancient Athenian Neighbourhood Excavation） | 补 |
| 54 | 【-1层·考古博物馆展区】E建筑圆形塔厅（Circular Tower-Hall in Building E） | 【-1层·考古博物馆展区】E建筑圆形塔厅（Circular Tower-Hall in Building E） | — |
| 55 | 【-1层·考古博物馆展区】儿童头像陶瓶（Vessel in the Form of a Child’s Head） | 【-1层·考古博物馆展区】儿童头像陶瓶（Vessel in the Form of a Child’s Head） | — |
| 56 | 【底层·卫城山坡展厅】黑绘式婚礼沐浴瓶（Black-figure Loutrophoros） | 【底层·卫城山坡展厅】黑绘式婚礼沐浴瓶（Black-figure Loutrophoros） | — |
| 57 | 【底层·卫城山坡展厅】献给医神阿斯克勒庇俄斯的石柱（Pillar with a Dedication to Asklepios） | 【底层·卫城山坡展厅】献给医神阿斯克勒庇俄斯的石柱（Pillar with a Dedication to Asklepios） | — |
| 58 | 【底层·卫城山坡展厅】帕波西勒诺斯像（Papposilenos） | 【底层·卫城山坡展厅】帕波西勒诺斯像（Papposilenos） | — |
| 59 | 【1层·卫城早期历史展区】戈尔贡青铜圆盘（Bronze Disk with Gorgon） | 【1层·卫城早期历史展区】戈尔贡青铜圆盘（Bronze Disk with Gorgon） | — |
| 60 | 【1层·古风卫城展厅】赫卡通佩冬神庙山墙（Hekatompedon Pediment） | 【1层·古风卫城展厅】赫卡通佩冬神庙山墙（Hekatompedon Pediment） | — |
| 61 | 【1层·古风卫城展厅】持小牛者（Calf-Bearer） | 【1层·古风卫城展厅】持小牛者（Calf-Bearer） | — |
| 62 | 【1层·古风卫城展厅】佩普洛斯少女像（Peplos Kore） | 【1层·古风卫城展厅】佩普洛斯少女像（Peplos Kore） | — |
| 63 | 【1层·古风卫城展厅】兰平骑士像（Rampin Rider） | 【1层·古风卫城展厅】兰平骑士像（Rampin Rider） | — |
| 64 | 【1层·古风卫城展厅】安忒诺尔少女像（Antenor Kore） | 【1层·古风卫城展厅】安忒诺尔少女像（Antenor Kore） | — |
| 65 | 【1层·古风卫城展厅】巨人之战山墙雕塑（Gigantomachy Pediment） | 【1层·古风卫城展厅】巨人之战山墙雕塑（Gigantomachy Pediment） | — |
| 66 | 【1层·古风卫城展厅】克里提奥斯少年像（Kritios Boy） | 【1层·古风卫城展厅】克里提奥斯少年像（Kritios Boy） | — |
| 67 | 【2层·厄瑞克忒翁神庙展区】女像柱（Caryatids） | 【2层·厄瑞克忒翁神庙展区】女像柱（Caryatids） | — |
| 68 | 【2层·雅典娜胜利女神神庙展区】有翼胜利女神（Winged Goddess Nike） | 【2层·雅典娜胜利女神神庙展区】有翼胜利女神（Winged Goddess Nike） | — |
| 69 | 【2层·古典至晚期历史展区】萨摩斯人荣誉法令（Decrees Honouring the Samians） | 【2层·古典至晚期历史展区】萨摩斯人荣誉法令（Decrees Honouring the Samians） | — |
| 70 | 【2层·古典至晚期历史展区】亚历山大大帝肖像（Portrait of Alexander the Great） | 【2层·古典至晚期历史展区】亚历山大大帝肖像（Portrait of Alexander the Great） | — |
| 71 | 【3层·帕特农神庙展厅】帕特农神庙东山墙雕塑（East Pediment） | 【3层·帕特农神庙展厅】帕特农神庙东山墙雕塑（East Pediment） | — |
| 72 | 【3层·帕特农神庙展厅】东浮雕带第六块（East Frieze, Block VI） | 【3层·帕特农神庙展厅】东浮雕带第六块（East Frieze, Block VI） | — |
| 73 | 【3层·帕特农神庙展厅】西浮雕带第八块（West Frieze, Block VIII） | 【3层·帕特农神庙展厅】西浮雕带第八块（West Frieze, Block VIII） | — |
| 74 | 【3层·帕特农神庙展厅】帕特农神庙西山墙雕塑（West Pediment） | 【3层·帕特农神庙展厅】帕特农神庙西山墙雕塑（West Pediment） | — |
| 75 | 【3层·帕特农神庙展厅】南侧第一块浮雕（South Metope 1） | 【3层·帕特农神庙展厅】南侧第一块浮雕（South Metope 1） | — |

### 纳夫普利翁（5 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 圣斯彼利当教堂 Church of Agios Spyridon | 圣斯彼利当教堂（Church of Agios Spyridon） | 移 |
| 2 | 帕拉米蒂城堡 Palamidi Castle | 帕拉米蒂城堡（Palamidi Castle） | 移 |
| 3 | 布尔齐城堡 Bourtzi Castle | 布尔齐城堡（Bourtzi Castle） | 移 |
| 4 | 纳夫普利翁老城 Nafplio Old Town | 纳夫普利翁老城（Nafplio Old Town） | 移 |
| 5 | 阿尔瓦尼提亚海滨长廊 Arvanitia Promenade | 阿尔瓦尼提亚海滨长廊（Arvanitia Promenade） | 移 |

### 德尔斐（19 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 德尔斐考古遗址 | 德尔斐考古遗址（Archaeological Site of Delphi） | 补 |
| 2 | 德尔斐考古博物馆 | 德尔斐考古博物馆（Archaeological Museum of Delphi） | 补 |
| 3 | 雅典人金库 | 雅典人金库（Treasury of the Athenians） | 补 |
| 4 | 德尔斐古剧场 | 德尔斐古剧场（Ancient Theatre of Delphi） | 补 |
| 5 | 德尔斐运动场 | 德尔斐运动场（Ancient Stadium of Delphi） | 补 |
| 6 | 阿波罗神庙Temple of Apollo | 阿波罗神庙（Temple of Apollo） | 移 |
| 7 | 【展厅1 Hall 1】戴达罗斯风格阿波罗小雕像（Daedalic Figurine of Apollo） | 【展厅1 Hall 1】戴达罗斯风格阿波罗小雕像（Daedalic Figurine of Apollo） | — |
| 8 | 【展厅2 Hall 2】青铜三足鼎与大锅（Bronze Cauldron and Tripod） | 【展厅2 Hall 2】青铜三足鼎与大锅（Bronze Cauldron and Tripod） | — |
| 9 | 【展厅3 Hall 3】克勒俄比斯与比同像（Kleobis and Biton） | 【展厅3 Hall 3】克勒俄比斯与比同像（Kleobis and Biton） | — |
| 10 | 【展厅5 Hall 5】纳克索斯岛狮身人面像（Sphinx of the Naxians） | 【展厅5 Hall 5】纳克索斯岛狮身人面像（Sphinx of the Naxians） | — |
| 11 | 【展厅5 Hall 5】锡弗诺斯宝库浮雕（Frieze of the Treasury of the Siphnians） | 【展厅5 Hall 5】锡弗诺斯宝库浮雕（Frieze of the Treasury of the Siphnians） | — |
| 12 | 【展厅6 Hall 6】阿波罗神庙山墙雕塑（Pedimental Sculptures of the Temple of Apollo） | 【展厅6 Hall 6】阿波罗神庙山墙雕塑（Pedimental Sculptures of the Temple of Apollo） | — |
| 13 | 【展厅7 Hall 7】雅典人宝库浮雕（Metopes of the Treasury of the Athenians） | 【展厅7 Hall 7】雅典人宝库浮雕（Metopes of the Treasury of the Athenians） | — |
| 14 | 【展厅8 Hall 8】阿波罗白底基里克斯杯（White-ground Kylix of Apollo） | 【展厅8 Hall 8】阿波罗白底基里克斯杯（White-ground Kylix of Apollo） | — |
| 15 | 【展厅9 Hall 9】女像形青铜香炉（Incense Burner in the Form of a Peplophoros） | 【展厅9 Hall 9】女像形青铜香炉（Incense Burner in the Form of a Peplophoros） | — |
| 16 | 【展厅10 Hall 10】亚马逊女战士躯干（Torso of an Amazon） | 【展厅10 Hall 10】亚马逊女战士躯干（Torso of an Amazon） | — |
| 17 | 【展厅11 Hall 11】德尔斐舞女（Dancers of Delphi） | 【展厅11 Hall 11】德尔斐舞女（Dancers of Delphi） | — |
| 18 | 【展厅12 Hall 12】安提诺乌斯雕像（Statue of Antinous） | 【展厅12 Hall 12】安提诺乌斯雕像（Statue of Antinous） | — |
| 19 | 【展厅13 Hall 13】德尔斐战车御者（The Charioteer of Delphi / The Charioteer） | 【展厅13 Hall 13】德尔斐战车御者（The Charioteer of Delphi / The Charioteer） | — |

### 梅黛奥拉（7 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 大梅黛奥拉修道院Great Meteoron Monastery | 大梅黛奥拉修道院（Great Meteoron Monastery） | 移 |
| 2 | 卢萨诺斯修道院Roussanou Monastery | 卢萨诺斯修道院（Roussanou Monastery） | 移 |
| 3 | 圣三位一体修道院Holy Trinity Monastery | 圣三位一体修道院（Holy Trinity Monastery） | 移 |
| 4 | 卡兰巴卡小镇Kalambaka | 卡兰巴卡小镇（Kalambaka） | 移 |
| 5 | 圣斯蒂芬修道院Monastery of Saint Stephen | 圣斯蒂芬修道院（Monastery of Saint Stephen） | 移 |
| 6 | 瓦尔纳姆修道院Varlaam Monastery | 瓦尔纳姆修道院（Varlaam Monastery） | 移 |
| 7 |  Psaropetra日落观景台 | 普萨罗佩特拉日落观景台（Psaropetra Viewpoint） | 移 |

### 奥林匹亚（13 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 奥林匹亚古遗址Ancient Olympia | 奥林匹亚古遗址（Ancient Olympia） | 移 |
| 2 | 奥林匹亚考古博物馆Archaeological Museum of Olympia | 奥林匹亚考古博物馆（Archaeological Museum of Olympia） | 移 |
| 3 | 古体育场Ancient Stadium | 古体育场（Ancient Stadium） | 移 |
| 4 | 赫拉神庙Temple of Hera | 赫拉神庙（Temple of Hera） | 移 |
| 5 | 宙斯神庙Temple of Zeus | 宙斯神庙（Temple of Zeus） | 移 |
| 6 | 【展厅4】宙斯与伽倪墨得斯陶塑像（Zeus and Ganymede） | 【展厅4】宙斯与伽倪墨得斯陶塑像（Zeus and Ganymede） | — |
| 7 | 【展厅4】米尔提亚德斯青铜头盔（Helmet of Miltiades） | 【展厅4】米尔提亚德斯青铜头盔（Helmet of Miltiades） | — |
| 8 | 【展厅5】宙斯神庙东西山墙雕塑（East and West Pediments of the Temple of Zeus） | 【展厅5】宙斯神庙东西山墙雕塑（East and West Pediments of the Temple of Zeus） | — |
| 9 | 【展厅5】赫拉克勒斯十二项功绩浮雕（Metopes of the Twelve Labours of Heracles） | 【展厅5】赫拉克勒斯十二项功绩浮雕（Metopes of the Twelve Labours of Heracles） | — |
| 10 | 【展厅6】帕奥尼奥斯胜利女神像（Nike of Paionios） | 【展厅6】帕奥尼奥斯胜利女神像（Nike of Paionios） | — |
| 11 | 【展厅7】菲迪亚斯工作室遗物（Finds from the Workshop of Pheidias） | 【展厅7】菲迪亚斯工作室遗物（Finds from the Workshop of Pheidias） | — |
| 12 | 【展厅8】赫尔墨斯与幼年狄俄尼索斯像（Hermes and the Infant Dionysus） | 【展厅8】赫尔墨斯与幼年狄俄尼索斯像（Hermes and the Infant Dionysus） | — |
| 13 | 【展厅10】希律·阿提库斯宁芙神泉雕塑群（Sculptures from the Nymphaeum of Herodes Atticus） | 【展厅10】希律·阿提库斯宁芙神泉雕塑群（Sculptures from the Nymphaeum of Herodes Atticus） | — |

### 埃皮达鲁斯（3 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 阿斯克勒庇俄斯圣地Sanctuary of Asklepios | 阿斯克勒庇俄斯圣地（Sanctuary of Asklepios） | 移 |
| 2 | 埃皮达鲁斯古剧场Ancient Theatre of Epidaurus | 埃皮达鲁斯古剧场（Ancient Theatre of Epidaurus） | 移 |
| 3 | 埃皮达鲁斯考古博物馆Archaeological Museum of Epidaurus | 埃皮达鲁斯考古博物馆（Archaeological Museum of Epidaurus） | 移 |

### 塞萨洛尼基（5 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 白塔White Tower of Thessaloniki | 白塔（White Tower of Thessaloniki） | 移 |
| 2 | 伽勒里乌斯宫遗址与Rotunda | 伽勒里乌斯宫遗址与圆形神殿（Galerius Palace & Rotunda） | 移 |
| 3 | 加莱里乌斯拱门Arch of Galerius | 加莱里乌斯拱门（Arch of Galerius） | 移 |
| 4 | 塞萨洛尼基考古博物馆Archaeological Museum of Thessaloniki | 塞萨洛尼基考古博物馆（Archaeological Museum of Thessaloniki） | 移 |
| 5 | 塞萨洛尼基老城区阿诺波利斯Ano Poli | 塞萨洛尼基老城区阿诺波利斯（Ano Poli） | 移 |

### 科林斯（3 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 古科林斯遗址Ancient Corinth | 古科林斯遗址（Ancient Corinth） | 移 |
| 2 | 科林斯卫城Acrocorinth | 科林斯卫城（Acrocorinth） | 移 |
| 3 | 科林斯运河Corinth Canal | 科林斯运河（Corinth Canal） | 移 |

### 莫奈姆瓦夏（4 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 阿伊亚索菲亚教堂Church of Agia Sophia | 阿伊亚索菲亚教堂（Church of Agia Sophia） | 移 |
| 2 | 马尔瓦西亚酒庄Malvasia Winery | 马尔瓦西亚酒庄（Malvasia Winery） | 移 |
| 3 | 莫奈姆瓦夏古城堡Monemvasia Castle | 莫奈姆瓦夏古城堡（Monemvasia Castle） | 移 |
| 4 | 莫奈姆瓦夏下城区Lower Town | 莫奈姆瓦夏下城区（Lower Town） | 移 |

### 帕特雷（3 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 古罗马剧场Roman Odeon of Patras | 古罗马剧场（Roman Odeon of Patras） | 移 |
| 2 | 帕特雷城堡Patras Castle | 帕特雷城堡（Patras Castle） | 移 |
| 3 | 圣安德烈亚大教堂Cathedral of Saint Andrew | 圣安德烈亚大教堂（Cathedral of Saint Andrew） | 移 |

### 克里特（6 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 哈尼亚老城Chania Old Town | 哈尼亚老城（Chania Old Town） | 移 |
| 2 | 克诺索斯王宫Palace of Knossos | 克诺索斯王宫（Palace of Knossos） | 移 |
| 3 | 伊拉克利翁考古博物馆Archaeological Museum of Heraklion | 伊拉克利翁考古博物馆（Archaeological Museum of Heraklion） | 移 |
| 4 | 伊拉克利翁老城Heraklion Old Town | 伊拉克利翁老城（Heraklion Old Town） | 移 |
| 5 | 巴洛斯海滩与泻湖Balos Beach & Lagoon | 巴洛斯海滩与泻湖（Balos Beach & Lagoon） | 移 |
| 6 | 雷西姆农老城Rethymno Old Town | 雷西姆农老城（Rethymno Old Town） | 移 |

### 圣托里尼（9 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 阿克罗蒂里考古遗址Akrotiri | 阿克罗蒂里考古遗址（Akrotiri） | 移 |
| 2 | 费拉小镇Fira | 费拉小镇（Fira） | 移 |
| 3 | 伊亚小镇Oia | 伊亚小镇（Oia） | 移 |
| 4 | 红沙滩 Red Beach  | 红沙滩（Red Beach） | 移 |
| 5 | 黑沙滩 Perissa Black Sand Beach  | 黑沙滩（Perissa Black Sand Beach） | 移 |
| 6 | 三钟教堂Three Bells of Fira | 三钟教堂（Three Bells of Fira） | 移 |
| 7 | 大都会圣母报喜主教堂Cathedral of the Annunciation | 大都会圣母报喜主教堂（Cathedral of the Annunciation） | 移 |
| 8 | 风车观景台Windmill Viewpoint | 风车观景台（Windmill Viewpoint） | 移 |
| 9 | 伊莫洛维里小镇Imerovigli | 伊莫洛维里小镇（Imerovigli） | 移 |

### 米克诺斯（4 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 米克诺斯风车群Kato Mili Windmills | 米克诺斯风车群（Kato Mili Windmills） | 移 |
| 2 | 米克诺斯小巷迷宫Mykonos Town Labyrinth Alley | 米克诺斯小巷迷宫（Mykonos Town Labyrinth Alley） | 移 |
| 3 | 帕拉波尔蒂阿尼教堂Church of Panagia Paraportiani | 帕拉波尔蒂阿尼教堂（Church of Panagia Paraportiani） | 移 |
| 4 | 小威尼斯Little Venice | 小威尼斯（Little Venice） | 移 |

### 扎金索斯（3 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 沉船湾Navagio Beach | 沉船湾（Navagio Beach） | 移 |
| 2 | 蓝洞Blue Caves | 蓝洞（Blue Caves） | 移 |
| 3 | 扎金索斯镇Zakynthos Town | 扎金索斯镇（Zakynthos Town） | 移 |

### 阿拉霍瓦（4 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 阿拉霍瓦老城Arachova | 阿拉霍瓦老城（Arachova） | 移 |
| 2 | 阿拉霍瓦圣乔治教堂Agios Georgios | 阿拉霍瓦圣乔治教堂（Agios Georgios） | 移 |
| 3 | 阿拉霍瓦钟塔 | 阿拉霍瓦钟塔（Clock Tower） | 补 |
| 4 | 帕纳索斯滑雪中心Parnassos Ski Centre | 帕纳索斯滑雪中心（Parnassos Ski Centre） | 移 |

### 迈锡尼（3 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 迈锡尼考古遗址Archaeological Site of Mycenae | 迈锡尼考古遗址（Archaeological Site of Mycenae） | 移 |
| 2 | 阿特柔斯宝库Treasury of Atreus | 阿特柔斯宝库（Treasury of Atreus） | 移 |
| 3 | 狮子门Lion Gate | 狮子门（Lion Gate） | 移 |

### 斯巴达（1 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 斯巴达考古遗址Ancient Sparta Archaeological Site | 斯巴达考古遗址（Ancient Sparta Archaeological Site） | 移 |

### 维尔吉纳（3 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 维尔吉纳皇家陵墓Royal Tombs of Vergina | 维尔吉纳皇家陵墓（Royal Tombs of Vergina） | 移 |
| 2 | 腓力普二世宫Palace of Philip II | 腓力普二世宫（Palace of Philip II） | 移 |
| 3 | 埃盖古城剧场Ancient Theatre of Aigai | 埃盖古城剧场（Ancient Theatre of Aigai） | 移 |

### 埃伊纳（5 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 | 阿法亚神庙Temple of Aphaia | 阿法亚神庙（Temple of Aphaia） | 移 |
| 2 | 阿吉纳渔港Aegina Fishing Port | 阿吉纳渔港（Aegina Fishing Port） | 移 |
| 3 | 埃伊纳岛Aegina Island | 埃伊纳岛（Aegina Island） | 移 |
| 4 | 圣三位一体修道院Monastery of Holy Trinity | 圣三位一体修道院（Monastery of Holy Trinity） | 移 |
| 5 | 埃伊纳有机开心果园Organic Pistachio Orchard | 埃伊纳有机开心果园（Organic Pistachio Orchard） | 移 |

### 科孚岛（6 条）

| # | 旧标题 | 新标题 | 处理 |
| --- | --- | --- | --- |
| 1 |  阿喀琉斯宫，Achilleion Palace | 阿喀琉斯宫（Achilleion Palace） | 移 |
| 2 | 科孚岛Corfu Island | 科孚岛（Corfu Island） | 移 |
| 3 | 科孚古镇Corfu Old Town | 科孚古镇（Corfu Old Town） | 移 |
| 4 | 老城堡Old Fortress | 老城堡（Old Fortress） | 移 |
| 5 | 利斯顿拱廊Liston | 利斯顿拱廊（Liston） | 移 |
| 6 | 斯皮亚纳达广场Spianada Square | 斯皮亚纳达广场（Spianada Square） | 移 |

## 6. 线上只读复核

`GET https://sy-greece.com/api/content?country=greece`（只读，无鉴权写入）：

- `attractionDetails[*].audioGuides` 共 **181** 条，与数据库 181 条 id 一一对应，**无缺失**。
- 181 条 `title` 与本次对照表逐条比对：**不一致 0 条**。
- 格式检查（必须以 `（` + 含拉丁字母 + `）` 结尾）：**不符合 0 条**。
- 标题中 ASCII 半角括号：**0 条**。
- 改前/改后两次公开快照逐字段比对这 181 条：**只有 `title` 变化（126 条），`description`、`durationSeconds`、`previewSeconds`、`id`、`attractionId`、`sort`、`unlockMode` 等全部相同**。
- 数据库侧：`audioTracks` 总数仍 250（online published 181 / heritage published 66 / online unpublished 3）；`unlockMode` 分布仍为 membership 154 / attraction 94 / locked 2；`audioAlbums` 仍 3。

## 7. 未做 / 边界

- 未改 `titleTw`、`titleEn`、`description*`、时长、音频文件、排序、分类、解锁方式、`attractionId`、`id`。
- 未改 `heritage` 分类 66 条与 `online` 未发布 3 条标题（不在 181 条范围内）。
- 未部署代码、未改部署目录、未 `rsync`；只重启了一次服务以重载内存缓存。
- 本文件未提交 Git。
