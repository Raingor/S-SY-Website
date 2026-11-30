# 20 城市古迹 / 必看亮点 / 讲解音频统计

- 取样：`2026-11-30T06:45:51Z`，只读 `GET https://sy-greece.com/api/content?country=greece`（HTTP 200，约 3.5MB）。未改生产库，未部署，未重启。
- 对照：`/Users/mac-2312-r/Downloads/希伴旅-古迹点位  必看亮点 1130.docx`。文档没有逐条名单，只有 20 个城市合计。解析合计是 **108 座古迹、437 条亮点**，不是 107。
- 逐条明细（景点 id、亮点数、音频数、秒数）在 `docs/city-content-stats-20261130.json`。本文不收录音频 URL。

## 口径

城市卡目标文案是 `{n}座古迹｜{h}条必看亮点｜{m}分钟讲解音频`。各城分开算。

| 数字 | 计入 | 不计入 |
| --- | --- | --- |
| 古迹 n | 该城 `status=published` 景点 | 未发布景点、别的城市、草稿城 |
| 必看亮点 h | 上述景点里有名称（简 / 繁 / 英任一）的亮点行 | 空名称；显式 `status` 不是 `published` 的亮点。本次快照里亮点没有独立状态字段 |
| 音频条数 | 景点 `audioGuides` 中 `route` / `online` / `expert`，按音轨 id 去重 | `heritage` 文史专辑、带 `albumId` 的轨道、下架展厅或下架路线上的轨道、试听秒数、讲解点文案里的「约 N 分钟」 |
| 分钟 m | 该城去重后的 `durationSeconds` 相加，再 `Math.round(秒 / 60)` | 缺时长的轨道只计入 `audioMissingDurationCount`，秒数不加、也不估 |

小程序景点页实际播放的就是这三类 `audioGuides`（`data/content.js` 的 `adaptAttractions`）。截图里的「精选讲解合集」是景点分享标题 `heritage.collectionTitle`，不是文史专辑。文史节目校验禁止绑定景点，3 个专辑 66 集、11585 秒都没有 `attractionId`，不能塞进任何城市。

景点内/展品音频没有另表。公开结果里 181 条全是 `online`，其中 1 条带展品 id：雅典卫城 `acropolis-parthenon`（帕特农神庙，54 秒），已算进雅典。另外 180 条是景点级线上讲解。游览攻略/人文视频 7 条不进分钟（其中雅典卫城 1 条 2375 秒，6 条人文视频没有景点 id）。

后台城市字段 `museumCount` / `guidePointCount` / `audioMinutes` 仍是手填展示数（雅典仍是 13 / 1303 / 2133）。新卡不要读它们。

缺时长、重复 id、无城市归属、在本次公开快照里都是 0。未发布或未传完文件的音轨不会出现在 `/api/content`，这里不能把它们列成 0 秒的完整清单，也没有拿缺数据凑时长。

## 合计

| | 古迹 | 亮点 | 音频 | 秒 | 展示分钟 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 文档 20 城 | 108 | 437 | — | — | — |
| 线上小程序可见 20 城 | 107 | 437 | 181 | 12424 | 各城四舍五入后相加 206 |
| 全站秒数一次四舍五入 | | | | 12424 | 207 |

分钟按城四舍五入。206 是各城分钟相加，207 是总秒数只舍入一次。接口返回每城自己的分钟，不把 207 写进每座城市。

草稿城「卡拉巴卡」`kalambaka` 仍在接口的非归档城市里，古迹/亮点/音频都是 0。小程序 `isActiveCity` 会隐藏草稿，不计入上面的 20 城。

## 20 城

| 城市 | id | 古迹 | 亮点 | 音频 | 秒 | 分钟 | 文档古迹/亮点 | 差 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| 雅典 | athens | 22 | 82 | 75 | 5244 | 87 | 22 / 83 | 亮点 −1 |
| 圣托里尼 | santorini | 8 | 32 | 9 | 433 | 7 | 9 / 32 | 古迹 −1 |
| 德尔斐 | delphi | 7 | 28 | 19 | 1618 | 27 | 7 / 28 | 0 |
| 梅黛奥拉 | meteora | 7 | 24 | 7 | 435 | 7 | 7 / 24 | 0 |
| 克里特 | crete | 6 | 33 | 6 | 386 | 6 | 6 / 33 | 0 |
| 纳夫普利翁 | nafplio | 5 | 17 | 5 | 583 | 10 | 5 / 17 | 0 |
| 米克诺斯 | mykonos | 4 | 13 | 4 | 234 | 4 | 4 / 13 | 0 |
| 扎金索斯 | zakynthos | 3 | 12 | 3 | 190 | 3 | 3 / 12 | 0 |
| 奥林匹亚 | olympia | 5 | 24 | 13 | 972 | 16 | 5 / 24 | 0 |
| 塞萨洛尼基 | thessaloniki | 5 | 20 | 5 | 285 | 5 | 5 / 20 | 0 |
| 斯巴达 | sparta | 1 | 5 | 1 | 104 | 2 | 1 / 5 | 0 |
| 莫奈姆瓦夏 | monemvasia | 4 | 16 | 4 | 237 | 4 | 4 / 16 | 0 |
| 帕特雷 | patras | 3 | 12 | 3 | 175 | 3 | 3 / 12 | 0 |
| 埃皮达鲁斯 | epidaurus | 3 | 15 | 3 | 188 | 3 | 3 / 15 | 0 |
| 迈锡尼 | mycenae | 3 | 13 | 3 | 201 | 3 | 3 / 13 | 0 |
| 科林斯 | corinth | 3 | 16 | 3 | 181 | 3 | 3 / 16 | 0 |
| 阿拉霍瓦 | Arachova | 4 | 15 | 4 | 213 | 4 | 4 / 15 | 0 |
| 埃伊纳 | Aegina | 5 | 20 | 5 | 252 | 4 | 5 / 20 | 0 |
| 科孚岛 | Corfu | 6 | 25 | 6 | 289 | 5 | 6 / 24 | 亮点 +1 |
| 维尔吉纳 | Vergina | 3 | 15 | 3 | 204 | 3 | 3 / 15 | 0 |

文档与线上亮点净差为 0：雅典少 1 条，科孚岛多 1 条。古迹净差 −1，全部来自圣托里尼。文档没有条目名称，不能指出少的是哪一座、哪一条。没有改线上内容去凑 108/437。

线上圣托里尼 8 座：伊亚小镇、费拉小镇、阿克罗蒂里考古遗址、红沙滩与黑沙滩、三钟教堂、风车观景台、伊莫洛维里小镇、大都会圣母报喜主教堂。科孚岛 6 座亮点分别为 5、4、5、4、4、3（合计 25）。雅典 22 座亮点合计 82。名称和 id 见 JSON 的 `differences`。

本次可见音频都有正整数 `durationSeconds`，`audioMissingDurationCount` 为 0。这不代表未公开草稿也有时长。

## 接口

`GET /api/content?country=greece` 在现有响应上增加（一次返回，无 N+1）：

- `cities[].stats`：`attractionCount`、`highlightCount`、`audioTrackCount`、`audioDurationSeconds`、`audioMinutes`、`audioMissingDurationCount`、`audioByCategory.{route,online,expert}`
- `cityStats[]`：同上，并带 `cityId`、`name`、`status`
- `cityStatsMeta`：`audioCategories`、`heritageExcluded`、`minutesRounding=round-city-seconds-div-60`、`dedupe=audio-track-id`、`heritageEpisodeCount`、`unassignedPublishedAttractionCount`、`duplicateAudioTrackRows`、`albumLinkedAudioSkipped`

统计在 `publicContent()` 里用已经组装好的公开景点算，不另做缓存。`readData()` 每次请求读内存数据，`saveData()` 会先换掉这块内存。发布、下架或时长保存后的下一次 GET 就是新数字。响应仍是 `Cache-Control: no-store`。手填的 `museumCount` / `guidePointCount` / `audioMinutes` 原样保留。统计对象不含 `fullUrl`、`previewUrl`、音频文件名。

小程序应读 `city.stats`，不要读手填三字段。简体说明句保持现有正文，不要改接口去下发这句文案。草稿城可以出现在 `cities` 里，是否展示仍由小程序原来的城市状态过滤决定。

`server.mjs` 变更要部署并重启 `sy-greece.service` 后，线上才会出现 `cityStats`。本次只提交代码，不部署。
