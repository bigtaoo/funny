# 网页门户自测（itch.io / Newgrounds / Y8）

> 2026-10-17 立项。背景：CrazyGames Basic Launch 10-17 以 5/15 被拒（见 `CRAZYGAMES_LAUNCH.md`），
> 被拒的游戏只能当新游戏重投。在把游戏打磨到「自己觉得能过」之前，先用免费门户拿小样本真玩家数据，
> 每天十几个人也够看方向。

## 1. 目标与自测线

拿和 CG 同口径的数据（同一套匿名漏斗、会话时长、次留），对照下面这条线判断「能不能重投 CG」：

| 指标 | 自测线 | CG 10-17 实测（参考） |
|---|---|---|
| 桌面 `alive_60s / open` | ≥ 65% | 远低于 |
| 会话时长 | 中位 ≥ 5 min、均值 ≥ 8 min | 约 2 min 中位 |
| 新手关通关 | 开始教程的人 ≥ 50% 打过 ch1_lv3 | 大多卡在 lv1–2 |
| D1 回访 | ≥ 5% | ≈ 0 |

## 2. 构建形态

和 CrazyGames 构建同一形态：**访客直进、无登录页、无付费、无广告**，只是不带任何门户 SDK。

- 两个 webpack TARGET：`itch`、`newgrounds`。共用 `src/entries/portal.ts` 与 `public/portal/index.html`；
  TARGET 的值本身就是渠道名，打进 `globalThis.TARGET`，所以分析与服务端按渠道分开计数。
- 离源（off-origin）：包跑在门户自己的域名（`html.itch.zone`、`uploads.ungrounded.net`）下，
  生产构建烤入绝对后端地址（`https://api.gamestao.com`），和 CG 一样排除 Paddle 与五个网页付费/法务页面。
- 版本号：生产构建未设 `NW_BUILD_VERSION` 时用短 commit hash（与 CG 同规则）。
- `PortalPlatform`（`platform/portal/PortalPlatform.ts`）继承 `WebPlatform`，只改：
  - `silentAccountOnly` / `entryNoticeOnly` / `freePveStamina` = true（与 CG 一致的进入路径与免体力）；
  - `iapKind()` = null（商店充值入口全部隐藏）；
  - 语言顺序英文优先（`en, de, zh`）。
  - 无广告：继承的 `hasRewardedAd()` 在浏览器里本来就是 false。
- 法务链接走托管站绝对地址（`ConsentDialog.legalUrl`，门户域名下 `/privacy.html` 是 404）。

已知限制：回放分享链接指向当前 iframe 的地址（itch 是 `html.itch.zone/...`），能打开但不是商店页。样本期可接受。

## 3. 渠道打标

| 层 | 值来源 | 改动 |
|---|---|---|
| 预加载 open tick（HTML 内联） | `?p=<TARGET>` | 模板按 TARGET 注入 |
| 客户端事件 / 漏斗 / anomaly | `clientPlatformName()` | 统一到 `platform/clientPlatform.ts` |
| `X-NW-Platform` 请求头 | 同上 | 无（自动跟随） |
| 服务端允许名单 | `shared/src/webPortals.ts` 的 `WEB_PORTAL_PLATFORMS` | 并入 `SIGNUP_PLATFORMS`（留存按渠道分群）、`FLAG_PLATFORMS`、analyticsvc `BOOT_PLATFORMS` |
| PvE 免体力 | `PVE_STAMINA_FREE_CLIENT_PLATFORMS` | 由单值改为列表：crazygames + 门户 |

不在允许名单里的值会被记成 `unknown` 或忽略——所以**必须先部署服务端（analyticsvc + metaserver + admin），再上传门户包**，否则头几天的数据全落 `unknown`。

钱包分桶（`spendChannelOf`）对未知平台默认 `web`，门户包没有充值入口，不需要改。

## 4. 上传与发布

- 构建：`npm run build:itch` / `npm run build:newgrounds`（`client/`），把 `dist/` 整个打 zip。
  **zip 内路径必须是正斜杠**：Windows PowerShell 5.1 的 `Compress-Archive` 会写出 `static\xxx.png` 这种反斜杠路径，
  itch 解压后 `index.html` 能打开，但 `static/` 下全部 404，页面只剩一张空白纸（2026-10-17 首传时踩到）。
  用 Python `zipfile`（`arcname` 用 `/`）或 7-Zip 打包；上传前数一下包里的 `static\`，应为 0。
- itch 嵌入页里点 Run game 后游戏真正跑起来，才算上传完成。
- itch.io：Kind of project = HTML，勾 "This file will be played in the browser"，视口 1280×720，
  勾 Mobile friendly、Fullscreen button；定价 No payments。
- Newgrounds：Games 投稿上传 zip，尺寸同上，勾 Touchscreen friendly。编辑页自动保存（没有 Save 按钮），改完刷新一遍核对——
  宽度和 Commentary 第一次没存住，要真的在字段里打字再移走焦点才落盘；文件栏显示 "13B" 是显示问题，Preview 能跑就行。
  投稿协议要求：**用到 AI 必须在 Commentary 里写明用在哪、怎么用**（2026-10-17 已加 AI disclosure 段）；
  第三方追踪要开局告知并可退出（我们是自家分析，入口告知条 + 设置里可关）。发布后先进 "Under Judgment"，由玩家投票决定去留。
  2026-10-17 已发布：`https://www.newgrounds.com/portal/view/1057164`。
  **2026-10-18 被删（blammed）**：审核期不到一天跌到 1.82/5。4 条评价（全在 10-17）都在骂 AI 美术和缩略图
  （"slop"、"A LOT of things are AI ... the thumbnail too"），没有一条谈玩法。NG 社区按「是不是人做的」投票，不按画得好坏；
  AI 声明又是协议强制要写的，躲不开。通知要求不得原样重投——**AI 美术（至少封面与主立绘）换成人画之前不再投 NG**。
  同期 NG 漏斗（f4fd365a2，含约 3 次自测）：open 41 → tutorial_start 38 → beat_unit 33 → beat_building 15 → tutorial_complete 6，
  `alive_60s` 12/41 ≈ 29%——即使没有 AI 这层，留存也离自测线很远。
- 账号注册、上传、发帖由用户本人完成。上传包与商店页文案放在仓库根 `portal-uploads/`（`.git/info/exclude` 排除，不入库）。

## 5. 看数据

与 CG 同一套查询（`notebook_wars_analytics`）：`boots_daily` / `funnel_anon_daily` 按 `platform = itch | newgrounds` 过滤；
留存报表按 `signupPlatform` 分群。每周对一次 §1 的自测线。

- 生产只读查询：`ssh funny-vps`，`docker exec -w /app server-analyticsvc-1 node -e "<脚本>"`，脚本里用
  `process.env.NW_ANALYTICS_MONGO_URI` 连库（不要把连接串打印出来）。
- 2026-10-17 上线当天核对过：itch / newgrounds 两个渠道都正确落库（各 3 次 boot），另有 3 条 `unknown` 在 10:07–10:18 UTC，
  是渠道打标上线前的测试。itch 漏斗 `open 9 / loaded 2`，差值来自反斜杠 zip 那几次打开（资源 404，加载不起来）。
- **10-17 当天全部是自测流量**，对照自测线时从 2026-10-18 起算。
- **2026-10-18 itch 现状**：两天共 14 次 boot（10-17 的 11 次大多是自测和坏包），10-18 到 09:54 UTC 只有 3 次——
  已被收录（按全名可搜到），但 itch 不给新游戏推流，不自己引流一天只有个位数，对照自测线没有统计意义。

## 6. itch 引流

文档依据：itch「Getting indexed」与「Quality guidelines」（2026-10-18 读过）。要点：
- 收录只看：公开、有封面、可在浏览器玩、没开限制访问；新卖家才排人工审核，我们是免费游戏不涉及。
- 搜索**只按标题**匹配，正文和标签都不进搜索；站内另有 3 个同名 "Notebook Wars"，所以 itch 标题改成 `Nivara: Notebook Wars`。
- 标签只用于 Browse 页：优先选建议标签，不重复 metadata 已有的分类（多人用 Multiplayer 字段，不加 `multiplayer` 标签），乱加会被取消收录。
- 用了生成式 AI 必须勾编辑页的 **AI Disclosure**，勾了会进 "AI Assisted" 浏览页；没有投票删帖机制，最坏是少曝光。
- "Most Recent" 一天上百款，等于没曝光；排名靠真人访问与互动。自我推广只能发在论坛的 Release Announcements 版块。
- 推广顺序：页面设置（标题 / metadata / AI 披露）→ devlog（进邮件推送）→ Release Announcements → 隔天 Reddit
  （r/WebGames、r/playmygame、r/itchio，各版每周最多一帖）。各渠道错开发，第二天按 `boots_daily` 对比各自带来的量。
  文案草稿在 `portal-uploads/ITCH_PROMO.md`（不入库）。
- itch 后台 Analytics 的「页面浏览 → Play」与 referrer 只有作者账号能看，需要用户提供。
- **2026-10-18 执行记录**（约 12:30 UTC）：
  - 页面改名 `Nivara: Notebook Wars`；贴 YouTube 预告片 `https://youtu.be/G0AFyzLaUnw`；封面换成 GIF；长描述末尾加 About AI 段；
    标签换成 10 个，`card-game` 被 itch 并进 Genre 显示。AI Disclosure 勾的是 Graphics / Code / Text。
  - 同日发出：devlog `https://tao-wang.itch.io/notebook-wars/devlog/1714406/...`，
    Release Announcements `https://itch.io/t/7157937/...`（版规要求帖内至少一张图或一段视频，嵌的是预告片）。
  - Reddit 定在 10-19 发。10-19 起按天对比 `boots_daily`（platform = itch）。
- 编辑页自动化备忘：封面按钮的 `<input type=file>` 是点击时临时创建、挂在 `<html>` 下，不在 body 里；
  描述走 Redactor，写进 `.redactor-in` 后要真按一次键才会同步回 textarea；标签是 selectize（`input.selectize.addItem`）。

## 7. 宣传片与 GIF 封面（itch 页面）

itch 建议页面放预告片 / 动图封面提高「进页 → 开玩」转化。素材必须是**真实对局录屏**（不用任何 AI 生成画面）。
产物放 `portal-uploads/images/`（不入库）：

- `trailer_1280x720.mp4`：1280×720、30 fps、H.264、无音轨，25 s 左右，可直接传 YouTube 后贴到 itch。
- `itch_cover_630x500.gif`：630×500、10 fps、64 色、< 3 MB，无闪烁（对局本身没有全屏闪白；剪辑只用硬切，不加转场）。

重新生成：

1. 起本地后端 + e2e 客户端（9096），步骤见 `art/scripts/capture-store-screenshots.mjs` 文件头（Mongo rs0 + metaserver/commercial/worldsvc，Redis 可不起）。不需要种账号。
2. `node art/scripts/capture-trailer.mjs <outDir>`：有头 Chrome（`channel: 'chrome'`，真 GPU，约 58 fps；无头 swiftshader 只有几帧，像幻灯片）注册新账号 → 练习赛打 AI，
   脚本按「先防最深入的敌人、否则集中一路推进、攒墨打贵卡」自动拖牌，CDP screencast 存 JPEG 帧 + `frames.txt`（ffmpeg concat 清单，含真实帧间隔）+ `events.json`（出牌 / 双方基地血量 / 结束时刻）。
   练习赛 AI 难度每局随机 1–6，输了脚本退出码 2，循环重跑到赢为止。录制期间别遮挡那个 Chrome 窗口。
3. 挑片段：开局拖牌 → 推进 → 敌方基地掉血 → 「You Win!」→ VICTORY 结算页。
   **以 `full.mp4` 的时间为准，别直接用 `events.json` 的时刻**：screencast 帧时间戳与墙钟不完全同步，转成恒定帧率后整段比墙钟长约 7%（rec7：墙钟 192 s → 视频 207 s，越往后偏得越多）。
   `events.json` 只用来大致定位，再对 `full.mp4` 出联系表（`ffmpeg -ss <s> -i full.mp4 -vf "fps=1,scale=320:-1,tile=5x5" -frames:v 1 sheet.png`）看画面上的对局时钟定准切点。
4. `node art/scripts/encode-trailer.mjs <recDir> portal-uploads/images "<mp4 段>" "<gif 段>"`：
   首次运行先把 `frames.txt` 转成恒定 30 fps 的 `<recDir>/full.mp4`，再按段 `trim`/`concat` 硬切出 MP4（crf 18）和 GIF
   （裁掉两侧涂鸦边 `crop=880:698:200:0` → 630×500、10 fps、64 色、不抖动——纸纹上抖动是逐帧噪点，白占约 25% 体积）。
   本次（rec7）用的是 `"27.5-34.5,91.5-96,189-205.5" "192.5-206"` → MP4 28 s / 3.8 MB，GIF 13.5 s / 2.5 MB，两者都收在胜利结算页。

## 8. Y8（y8.com）

> 2026-10-20 立项。背景：itch 自然流量约 0，CrazyGames 10-17 被拒（D1 ≈ 0），Poki 未回复。
> Y8 是自助式工作室后台：只强制接广告 SDK（不强制账号/云存档/排行榜），广告分成 50%，**禁止任何外链**，允许 AI 工具。
> 目标：几百个真玩家的调参样本。

### 8.1 构建形态

- 独立 webpack TARGET `y8`：在 `isWebPortal` 名单里（离源、绝对后端地址、排除 Paddle/法务页、短 hash 版本号，与 itch 同规则），
  但**不共用** portal 入口——用自己的 `src/entries/y8.ts` 与 `public/y8/index.html`（模板多一行 Y8 SDK 脚本
  `https://cdn.y8.com/minimal-sdk/2-0/y8.min.js`）。
- `Y8Platform`（`platform/y8/Y8Platform.ts`）继承 `PortalPlatform`（访客直进、免体力、无充值），只多出：
  - 广告：插屏 `showMidgameAd` 与激励 `showRewardedAd` 走 `y8.sdk().showAd()`；
  - 聊天：`watchChatDisabled` 直接回调 `true`（`ui/chatPolicy.ts` 的总开关，聊天入口全部隐藏）；
  - 外链：`platform/externalLink.ts` 的 `canOpenExternalLinks()` 对 `y8`（以及 `wechat`）返回 false，
    `openExternalUrl` 直接不动作；入口告知条、同意弹窗、进入门、登录页条款、设置页法务链接都不画链接。
- 不接 Y8 账号、云存档、排行榜：`autoLogin: false`，游戏仍走自家匿名访客账号。
- App ID / Game ID 在 Y8 后台建草稿后才有，构建时从环境变量烤入：
  `NW_Y8_APP_ID`、`NW_Y8_GAME_ID` → `globalThis.__NW_Y8_APP_ID__` / `__NW_Y8_GAME_ID__`。
  **`NW_Y8_GAME_ID` 没设就不初始化 SDK，所有广告调用直接空转（插屏立刻返回、激励入口不出现）**——本地开发和无 ID 的包都照常能玩。
- SDK 初始化：监听 `y8sdk.ready`（`once`），脚本若已先到则调 `y8.emitReadyEvent()` 补发；加载页最多等 5 s，
  SDK 加载失败（广告拦截、离线）不挡开局，之后才到的 ready 事件照样初始化。

### 8.2 广告位（按 Y8 规则）

Y8 规则要点（官方 SDK 文档，2026-10-20 读过）：
- 只能由 Y8 SDK 出广告；前贴片（preroll）由平台自己放，**游戏不要再请求**。
- 单人游戏的插屏必须由玩家点按钮触发（Play / Next / Retry / Continue），**不允许死亡或通关后自动弹**；
  多人游戏可在自然断点自动弹，但要有短延迟。
- 激励广告必须可选、由玩家主动点。奖励只在 `adViewed` 回调里发。
- 插屏频控约 180 s；`breakStatus` 为 `frequencyCapped` / `noAdPreloaded` / `notReady` 等都算正常空转。
- 草稿与审核中的包自动出测试广告，不需要测试开关。

落到我们这里：
- **插屏**：`IPlatform.interstitialOnTap = true`。`goResult` 不再在结算页出现前自动调 `showMidgameAd`，
  改为在玩家点「再来一局 / 继续」时先放插屏再跳转；自动续关（教程毕业的 `autoContinueSec`）和 `skipAd` 的场景不放。
  CG / 其它平台行为不变。
- **激励**：复用商店「Ads」页签（`hasRewardedAd()` 为真时出现），看完走 `POST /ads/reward`（`platform: 'dev'`，与 CG 相同的无签名路径）。
  体力激励广告不需要：门户包本来免 PvE 体力。
- 播放期间：`beforeAd` 时静音（`setAudioSuspended`），`afterAd` 时恢复；被跳过的广告两者都不回调，所以调用前不预先静音。
  插屏 8 s 内没开播（没触发 `beforeAd`）就放行；开播后与激励一样上限 90 s，超时按「没看完」处理。

### 8.3 服务端

- `y8` 并入 `WEB_PORTAL_PLATFORMS`（`server/shared/src/webPortals.ts`）→ 自动进 `SIGNUP_PLATFORMS`、`FLAG_PLATFORMS`、
  analyticsvc `BOOT_PLATFORMS`、PvE 免体力名单；OpenAPI 的 platform 枚举同步加 `y8` 并重新生成。
- 跨源：metaserver 的 CORS 是 `origin: true`，其余服务回 `access-control-allow-origin: *`，网关 `/gw` 与对局 `/ws` 的
  WebSocket 不校验 Origin——Y8 iframe 域名不需要单独放行。
- 同 §3：**先部署服务端（analyticsvc + metaserver + admin），再上传 Y8 包**，否则数据落 `unknown`。

### 8.4 打包与上传

1. Y8 后台建游戏草稿，拿到 App ID 与 Game ID。
2. `client/` 下：`NW_Y8_APP_ID=<appId> NW_Y8_GAME_ID=<gameId> npm run build:y8`。
3. 用 Python `zipfile` 把 `dist/` 打成 zip（正斜杠路径，见 §4），放 `portal-uploads/`。
4. 后台上传 zip，在 Y8 预览里点开确认：能开局、打完一局点「再来一局」会出测试插屏、商店 Ads 页签能看激励。
5. 账号、上传、提交审核全部由用户本人点。后台待填清单见 `portal-uploads/Y8_CHECKLIST.md`（不入库）。
