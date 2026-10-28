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

- 两个 webpack TARGET：`itch`、`newgrounds`（2026-10-20 起多一个自家域名的 `site`，见 §8，以及带广告 SDK 的 `y8`，见 §10）。前三个共用 `src/entries/portal.ts` 与 `public/portal/index.html`；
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

`platform` 只分到构建；同一构建里再按招募渠道分，用 `?src=`（§8、ANALYTICS_DESIGN §3.6j）。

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

## 8. 自家域名访客入口 `site`（2026-10-20）

为 [`CORE_LOOP_VALIDATION.md`](CORE_LOOP_VALIDATION.md) 的招募实验而加：招募链接要带 `?src=<渠道>`，itch 的 iframe 收不到外层参数；
网页版（`nivara.gamestao.com`）先过年龄/同意墙、再到登录页，「单机试玩」不建账号，次留算不出来，跟门户受众的体验也不一样。

- 构建：TARGET `site`，与 itch 同一个入口、模板和 `PortalPlatform`（访客直进、入口只有告知条、免体力、无付费无广告、英文优先）。
  它也算离源：后端在 `api.gamestao.com`，生产构建烤绝对地址，不带付费页和法务页。`platform = site`，各层允许名单走 `WEB_PORTAL_PLATFORMS`（§3）。
- 托管：Cloudflare Worker `nivara-play`（`wrangler/play.jsonc`，纯静态资源），域名 `play.gamestao.com`。
- 部署（手动，不进 CI）：先部署 analyticsvc + metaserver（含新的允许名单与 `src` 字段），再
  `cd client && npm run build:site`，回仓库根 `npx wrangler deploy -c wrangler/play.jsonc`。
  `build:site` 和 `build:web` 写同一个 `client/dist`，部署前别混着跑。
- 链接：`https://play.gamestao.com/?src=<slug>`，各渠道的 slug 见 CORE_LOOP_VALIDATION §3.2。`utm_source` 等价于 `src`。
- 看数据：`boots_daily` / `funnel_anon_daily` 用 `platform = site`；按来源的 D1 / 会话时长用 `server/scripts/srcAttributionReport.mjs`。

## 9. 候选门户调研 2026-10

> 2026-10-20 调研，只读官方开发者文档 / 条款（每格的依据见 §9.4 链接），**没注册、没提交任何东西**。
> 要解决的问题：itch 每天约 0 次游玩、NG 已删、CG 只能当新游戏重投，需要**每天几百个陌生玩家**，
> 好让每次首局改动 1–2 天内就能对照 §1 自测线。收入不是目标。
> 「文档」= 官方页面原话；「传闻」= 第三方帖子 / 估算，只当量级参考。

### 9.1 我们这款游戏在门户眼里的几个硬点

- 包体：CG 那次 388 个文件 / 21.2 MB（`CRAZYGAMES_LAUNCH.md`），比多数门户的建议值大。
- 联网：访客静默建号、云存档、PvP 匹配都走 `https://api.gamestao.com`（HTTPS + WSS）。离线 PvE 能玩，但漏斗和留存数据也走这个域名。
- 账号：没有登录页，后台静默建设备号——有的门户把这算成「账号系统 / 收集玩家数据」。
- 社交：家族 / 宗门 / 世界聊天。已有总开关 `ui/chatPolicy.ts`（`IPlatform.watchChatDisabled` → `setChatDisabled`），门户构建可以直接关。
- 美术：卡牌 / 角色 / 图标是 AI 生成再手改，每家都要按它的规则披露。
- 外链：只有 Terms / Privacy 两个链接（`ConsentDialog.legalUrl`），全部经 `platform/externalLink.ts` 的 `openExternalUrl` 一个出口。

### 9.2 对比表

| 门户 | 现在收不收 / 怎么审 | AI 美术 | SDK 与技术限制（对我们） | 独占 / 冲突 | 开发者能看的数据 | 新游戏流量证据 |
|---|---|---|---|---|---|---|
| **Poki** | 收，策展制：先填申请表（可给已发布的 itch 链接）。进了 P4D 后有**玩家适配测试**：500 个真实 Poki 玩家、约 5 小时出结果、免费、每天最多 2 次；正式上线另走 1–2 周审 + 2–3 个月 | 允许；建议披露，可能被要求说明工具与流程；纯 AI 拼凑有 IP 顾虑 | PokiSDK 必接（`gameplayStart/Stop`、`commercialBreak`）；建议首包 ≤ 5 MB、总量 ≤ 8 MB（我们 21 MB）；外部请求默认全拦，`api.gamestao.com` 要在 CSP 里申请放行，自建游戏服「审过就行」；**禁聊天**、禁 IAP、禁第三方统计；外链走 `openExternalLink`；用户名要脏词过滤 | 正式发行的首选合约是 **5 年网页独占**（和 itch / CG 冲突）；另有给已在别处上线游戏的非独占买断。文档没说「只做测试」有没有义务 | 会话录像、适配测试的游玩时长分布、网页适配测试的 CTR / 停留 / 开玩转化；**没有留存** | 没有新游戏的数字；适配测试本身就保证 500 人 / 次 |
| **Y8** | 收，自助上传（要先建 studio），发布前人工审；被拒后再交有 6 小时–5 天冷却；审核时长未公布 | 允许（要有版权、质量过关）；「批量生成」的游戏可能被拒；没写要不要披露 | 门户里列的 SDK 步骤必做（公开页没列全）；Y8 账号可选，**允许匿名玩**，自有服务器有后端 token 校验接口；禁外链、禁非授权广告；包体、WebSocket 未写 | **非独占**，别处已发布的可以上 | track.y8.com 的游玩次数和自定义事件，延迟约 2 小时；没有留存 | 传闻：2022-02 有开发者 3 天 1.5 万次游玩（论坛帖）；官方宣称月活 3000 万+ |
| **Yandex Games** | 收，审核队列 3–5 个工作日（文档写「目前临时延长」）；被拒后等待时间翻倍，最长 16 天；**要先签协议**，外国法人可直签，外国个人文档没写清 | **明确允许预生成的 AI 素材**，不用披露 | SDK 必接（`LoadingAPI.ready`、`GameplayAPI.start/stop`）；**必须开变现**（广告或内购），不能无广告；**解压后 ≤ 100 MB**；**`wss` 默认允许**，外部域名要在 CSP 页逐个申请；断线要有错误提示和重试按钮；要求访客能玩且进度能存，登录只能用 Yandex ID（静默访客号看起来符合）；禁外链；进 Popular 要有俄语 + 英语 | 无独占（只要求在 Yandex 目录内不重复） | **玩家数、时长、按国家 / 设备的 D1/D3/D7/D14 留存**，可接 Yandex Metrica | 文档：新游戏进「New」一周，由推荐算法给量（New 占量不到 30%，主要靠推荐），之后按时长 / 回访涨跌；平台 2025 年月活 5000 万。没有单款游戏的数字。受众以俄语区为主 |
| **Kongregate** | **2026 年重新开放**（2020 年关停的说法已过时）：先申请成为开发者（「小团队，可能要等一阵」），再逐款审；要求英语 | 允许；要在描述里写 AI 声明，漏写是新人被拒的常见原因 | 包体上限 1 GB；HTML5 / iframe 都收；**「新游戏不允许账号系统」**，要认证得用它的 API（可发邮件申请例外）；禁外链、第三方广告、Kreds 以外的支付 | 未见独占要求 | 后台有总用户、参与度、**留存**、评分 | 「New」标 30 天；进 Top 要 ≥ 15 个评分且均分 ≥ 3.3。没有流量数字 |
| **GameDistribution** | 收，自助上传后审，首轮「通常最多一周」 | 只要求披露 deepfake 类内容；普通 AI 美术没提，要能证明有版权 | SDK 必接，**前贴片 + 中插广告强制**；不许外部托管（「真·多人」除外，要联系）；**§7：「严禁从游戏里收集或存储任何数据」，登录要另签协议**；禁一切外链；默认语言必须英语 | 非独占；GD 上的版本要和别处最新版一致 | 收入报表；SDK 有统计，开发者能不能看到游玩次数 / 留存没查实 | 传闻：2022 年有人一个月收入 0.16 欧；能不能被分发站点选上，看参与度 |
| **Playgama** | 收，自助上传后审（落地页写 24 小时，FAQ 写 3–5 个工作日，伙伴门户最长 2 周） | 不禁，不用披露；拒的是低质量；各伙伴门户另有规矩（YouTube Playables 不收主要靠 AI 的） | Bridge SDK 必接，**中插广告强制**，存档必须走 Bridge Storage；包 ≤ 300 MB（MSN < 50 MB，YouTube / TikTok 30 MB 且不许外部请求）；禁外部统计、禁注册外部服务；自建服务器要发邮件；WebSocket / 多人没写 | 非独占，分发到哪些伙伴逐个勾 | 文档写有时长、留存、收入报表 | 宣称 4.5 亿触达（同一页面一会儿说游玩次数一会儿说月活）；没有单款数字 |
| **GamePix** | 收，自助：注册 → 接 SDK → 自测工具 → 提交；时长未公布 | 没提 | SDK 必接（`loaded()`、插屏 + 激励广告、`GamePix.localStorage`）；**「资源只能相对路径加载」「不要用其它外部资源」**，禁外链（包括隐私政策链接），禁第三方 SDK——照字面读，我们的后端过不了 | 非独占 | 收入 / RPM；游玩与留存没写 | 传闻：gamepix.com 自身约 57 万访问 / 月（Semrush 估算），量小 |
| **GameMonetize** | 收，上传 zip → Verify → 申请激活，人工批；时长未公布 | 没提 | SDK 必接（横幅 + 暂停事件）；**允许外链**；包体 / 多人 / 服务器未写 | 非独占，但条款写「**提交后的游戏不能下架**」，所谓「发布规则」又没公开 | 宣称「实时统计」+ 收入；没提留存 | 传闻：2022 年有人一个月收入约 0.13 欧；两个页面自称的发布方数量互相矛盾 |
| **Armor Games** | 策展：给 mygame@armorgames.com 发邮件，无时限 | **必须声明**是否用了生成式 AI、什么工具、用在哪 | 只收 HTML5；多人 / MMO 可 iframe 嵌入；包体、SDK、数据都没写 | 付费的「限时站点独占」是可选项 | 未写 | 第三方抓取：2018–2025 年 999 款中位数终身 4.3 万次游玩；年上新从 192 款降到 2025 上半年 35 款 |
| **CoolMathGames** | 策展：Google 表单（建议给 itch 链接），「我们会尽快联系」 | 没写 | 去掉广告和外链、接它的简易 SDK；AI / 多人 / 外部服务器 / 登录都没写 | 明确允许同时在别的站发布 | 未写 | 无；受众是儿童和学校，聊天 + PvP + 自有账号多半是减分项（推断） |

没深入调研的：**Lagged**（有 SDK、AdSense 五五分、宣称 2000 万玩家，审核与独占没写）；**AddictingGames**（开发者页 403，看上去只做赞助合作）；**Miniclip**（已转手游，不再收网页游戏）；
**GamePush**（俄罗斯中间商，代投 Yandex / GD / GamePix / CG 等，抽 30–40%，审核约 1 个工作日）；**GameJolt** 没查。

### 9.3 排序与建议

**结论：先 Poki（拿测量工具），同时上 Y8（拿稳定的长尾流量）；Yandex 做第三选择，前提是用户先确认签约主体和合规。**

1. **Poki 玩家适配测试**——最贴合「每次改动 1–2 天内拿到结果」：每次 500 个陌生玩家、几小时出结果、免费、可重复。
   我们不需要 Poki 正式发行（那条路才有 5 年独占），只用测试环节。
   - **主要风险**：① 进 P4D 是策展的，申请可能没回音或被拒；② `api.gamestao.com` 要过 CSP 白名单审核，不放行的话**联网功能和我们自己的漏斗 / 留存数据都发不出去**，只剩 Poki 的时长分布图；③ 21 MB 远超 5 / 8 MB 建议值，适配测试会不会因此卡住，文档没说；④ 只做测试、不签发行合约算不算违约，文档没写，申请时要问清。
   - 第一步**不用写代码**：用 itch 链接填申请表，回音前先做 Y8。
2. **Y8**——自助上传、非独占、AI 美术可以、允许匿名玩，最可能**最快真的上线**，而且不用等谁批准。（已接入，见 §10。）
   它自己的数据弱（只有次数），但漏斗和留存本来就看我们自己的 `notebook_wars_analytics`。
   - **主要风险**：必做的 SDK 步骤要建好游戏草稿才看得到（公开文档不全）；流量数字只有 2022 年的一条传闻。
3. **Yandex Games**——文档上最好的一家：新游戏有推荐算法给的保底曝光、明确允许 `wss` 和预生成 AI 美术、自带 D1/D7 留存。
   但必须**由用户先拍板**：要和俄罗斯公司签协议（外国个人能不能签没写清，欧盟制裁合规要自己核），必须开广告变现，受众以俄语区为主（进 Popular 要俄语，现在只有 en / de / zh）。
4. **Kongregate**——2026 年刚重开，有 30 天「New」窗口，自带留存看板。但「新游戏不许有账号系统」直接撞上静默访客号，要先发邮件申请例外。
5. 其余不建议现在投：**GameDistribution**（「不许存数据 / 不许登录」要另签协议）、**GamePix**（不许外部资源）、**GameMonetize**（不能下架、条款不透明、流量证据接近 0）、**Armor Games / CoolMath**（策展邮件、慢、受众不对）。
   **Playgama** 原本也在这一档（各伙伴门户的限制正好卡我们这种依赖后端的游戏）；2026-10-28 改为做一个**纯离线版**试水，见 §11。

**接入工作量**（按现有 TARGET 机制，§2 / §3）。**不管接哪家，都要先改这几处**：
- `client/src/platform/clientPlatform.ts` 的 `WEB_PORTAL_TARGETS`，加 `'y8'` / `'poki'`；
- `server/shared/src/webPortals.ts` 的 `WEB_PORTAL_PLATFORMS`（会顺带进 `SIGNUP_PLATFORMS`、`FLAG_PLATFORMS`、analyticsvc `BOOT_PLATFORMS`、免体力名单）。**先部署服务端再上传包**，否则数据全记成 `unknown`；
- `client/webpack.config.js` 的 `isWebPortal` 列表，以及 `client/package.json` 的 `build:<p>`。

现在 `itch` / `newgrounds` 共用 `entries/portal.ts` + `public/portal/index.html`（webpack 里的 `sourceTarget = 'portal'`）。**要带 SDK 的门户得照 CG 的样子单独来一套**：
- `src/entries/<p>.ts`；
- `public/<p>/index.html`，在游戏包之前加载 SDK 的 `<script>`；
- `platform/<p>/<P>Platform.ts`，继承 `PortalPlatform`，覆写已有的钩子：`onLoadingComplete`（`app.ts:278`）、`onGameplayStart/Stop`（`app/nav` 各处，CG 已接通）、`showMidgameAd`（`app/nav/result.ts:307`）。
- 写法可以照抄 `CrazyGamesPlatform.ts`：SDK 初始化失败一律降级成无 SDK，广告要有超时。

| 门户 | 额外工作 | 估算 |
|---|---|---|
| Y8 | 上面的公共改动 + 新 Platform：加载完成 / 开始 / 停止接到 Y8 SDK（具体 API 以门户里显示的为准）；`openExternalUrl` 在 Y8 构建里不显示 Terms / Privacy 链接，或换成门户允许的方式 | 0.5–1 天（不含审核） |
| Poki | 公共改动 + `PokiPlatform`：`gameplayStart/Stop`、`commercialBreak` → `showMidgameAd`；`watchChatDisabled` 固定回调 `true`（关聊天）；`openExternalUrl` 走 `PokiSDK.openExternalLink`；改名入口要过脏词过滤（核一下现有过滤是否覆盖）；在 P4D 申请 CSP 放行 `api.gamestao.com`（REST + WSS）。包体：至少量一下首屏实际下载多少，超 5 MB 就要把首屏外的资源改成懒加载——这一项可能是几天的工作，**等 Poki 回音后再决定做不做** | 1–2 天 + 包体瘦身 |
| Yandex | 公共改动 + `YandexPlatform`（`LoadingAPI.ready`、`GameplayAPI`、全屏广告）；断线错误提示 + 重试（核现有断线 UI 是否满足）；在 CSP 页申请 `api.gamestao.com`；俄语本地化（进 Popular 才需要） | 1–2 天 + 俄语 |

### 9.4 依据（2026-10-20 读过的页面）

- Poki：`developers.poki.com/guide/` 下的 `share`、`how-testing-works`、`player-fit-test`、`content-player-safety`、`web-engine`、`external-resources-policy`、`requirements-quality`、`revenue-deal-types`、`working-with-poki`。
- Y8：`developer.y8.com/`、`docs.y8.com/best-practices/`、`docs.y8.com/sdk/intro/`、`docs.y8.com/sdk/analytics/`；传闻 `forum.y8.com/t/revenue-share/50785`。
- Yandex Games：`yandex.com/dev/games/doc/en/` 下的 `concepts/requirements`（2026-10-09 版）、`concepts/moderation`、`console/add-new-game`、`concepts/ranking-and-featuring`、`concepts/analytics`；规模 `wnhub.io/news/other/item-49945`。
- Kongregate：`blog.kongregate.com/hc/en-us/articles/` 下的 `44770578988429`（Welcome Back）、`44205164389005`（提交）、`44273865068557`（AI）、`44514810779661`（包体）、`45163064122381`（数据）、`46027037958285`（New / Top）。普通页面返回 403，是经 Zendesk API 读的。
- GameDistribution：`static.gamedistribution.com/terms/developer.html`（2025-06-19 版）、`static.gamedistribution.com/developer/developers-guidelines.html`、GitHub `GameDistribution/GD-HTML5` wiki 的 F.A.Q.；传闻 `forum.defold.com/t/gamedistribution-html5-sdk-in-2020/66341?page=2`。
- Playgama：`playgama.com/developers`；`wiki.playgama.com/playgama/` 下的 technical / other / platform-specific requirements、bridge-sdk/api、FAQ（general / moderation / submitting / payments-and-statistics）、articles/use-ai-right。
- GamePix：`partners.gamepix.com/`、`/developers`、`/guidelines/submission`、`/sdk/doc/javascript`；流量估算 `semrush.com/website/gamepix.com/overview`。
- GameMonetize：`gamemonetize.com/developers`、`/faq`、`/sdk`、`/termofuse.php`，GitHub `MonetizeGame/GameMonetize.com-SDK`。
- Armor Games：`developers.armorgames.com/docs/introduction/overview/`；第三方抓取 `sublevelgames.com/blogs/2025-05-24-armor-games-game-data-analysis/`。
- CoolMathGames：`developers.coolmathgames.com/`。
- GamePush：`docs.gamepush.com/docs/distribution/`。Lagged：`lagged.dev/`。

## 10. Y8（y8.com）

> 2026-10-20 立项。背景：itch 自然流量约 0，CrazyGames 10-17 被拒（D1 ≈ 0），Poki 未回复。
> Y8 是自助式工作室后台：只强制接广告 SDK（不强制账号/云存档/排行榜），广告分成 50%，**禁止任何外链**，允许 AI 工具。
> 目标：几百个真玩家的调参样本。

### 10.1 构建形态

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

### 10.2 广告位（按 Y8 规则）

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

### 10.3 服务端

- `y8` 并入 `WEB_PORTAL_PLATFORMS`（`server/shared/src/webPortals.ts`）→ 自动进 `SIGNUP_PLATFORMS`、`FLAG_PLATFORMS`、
  analyticsvc `BOOT_PLATFORMS`、PvE 免体力名单；OpenAPI 的 platform 枚举同步加 `y8` 并重新生成。
- 跨源：metaserver 的 CORS 是 `origin: true`，其余服务回 `access-control-allow-origin: *`，网关 `/gw` 与对局 `/ws` 的
  WebSocket 不校验 Origin——Y8 iframe 域名不需要单独放行。
- 同 §3：**先部署服务端（analyticsvc + metaserver + admin），再上传 Y8 包**，否则数据落 `unknown`。

### 10.4 打包与上传

1. Y8 后台建游戏草稿，拿到 App ID 与 Game ID。
2. `client/` 下：`NW_Y8_APP_ID=<appId> NW_Y8_GAME_ID=<gameId> npm run build:y8`。
3. 用 Python `zipfile` 把 `dist/` 打成 zip（正斜杠路径，见 §4），放 `portal-uploads/`。
4. 后台上传 zip，在 Y8 预览里点开确认：能开局、打完一局点「再来一局」会出测试插屏、商店 Ads 页签能看激励。
5. 账号、上传、提交审核全部由用户本人点。后台待填清单见 `portal-uploads/Y8_CHECKLIST.md`（不入库）。

## 11. Playgama 离线版（2026-10-28 立项、实现并上线）

> 背景：§9.3 原本不建议投 Playgama。同机两个兄弟项目在 Playgama sandbox 上的实测改变了判断：
> Holy Kicker（`D:\standing`，`docs/retention.md`）发现 **sandbox（Bridge 平台 `playgama_sandbox`）只放行 Playgama 自己的域名**，
> 自家后端一个请求都发不出去；它和 Potion Siege（`D:\fang`）都纯离线跑，照样拿到流量
> （Holy Kicker 一波广告流量 326 人开局，免费 boost 一小时内一波到齐）。
> 我们有现成的「单机试玩」（`ACCOUNT_DESIGN.md` §4.3：API 基址为 null → 不发任何请求），可以直接当 Playgama 版的底子。

### 11.1 目标与不做的事

- **要的**：一批免费的陌生玩家，看 PvE 前几分钟的漏斗——对应 §1 自测线的前三条（`alive_60s`、会话时长、新手关通关）。
- **不要指望**：PvP、世界地图、社交、付费都不在这个包里；D1 只能看 Playgama 后台自带的留存（文档说有，没实测）。
- **服务端不改**：包不发请求，`WEB_PORTAL_PLATFORMS` 不加 `playgama`。等进了 catalog（Bridge 平台 `playgama`），
  再实测它的页面放不放行 `api.gamestao.com`；放行的话另做联网版，那时才加允许名单（§3 的顺序照旧）。

### 11.2 构建形态

- 新 webpack TARGET `playgama`，**离源但不烤后端地址**——这是和 itch / Y8 的根本区别：
  - 走 `isOffOrigin`（相对资源路径、排除 Paddle 与五个付费 / 法务页、短 hash 版本号）；
  - 但 **不进 `bakesRemoteBases`**：`apiBase` / `worldBase` / `socialBase` / `auctionBase` / `analyticsBase` 全为空，
    HTML 模板的 `preconnect` 列表也必须为空（preconnect 本身就是一次对外连接）。
- 自己的入口与模板：`src/entries/playgama.ts`、`public/playgama/index.html`。模板在 bundle 之前**同步**加载
  `https://bridge.playgama.com/v2/stable/playgama-bridge.js`；`playgama-bridge-config.json` 放在 `index.html` 旁边
  （`advertisement.minimumDelayBetweenInterstitial` 取 180 s，与 Y8 频控一致）。
- `clientPlatform.ts` 识别 `playgama`（事件里的 `platform` 字段），但**不放进** `WEB_PORTAL_TARGETS`——那个名单意味着「离源 + 有后端」。
- `PlaygamaPlatform`（`platform/playgama/`）继承 `PortalPlatform`（静默访客、免体力、无充值、英文优先），再加：
  - `interstitialOnTap = true`（插屏挂在结算页「再来一局 / 继续」上，复用 §10.2 的 Y8 路径）；
  - `watchChatDisabled` 回调 `true`；`canOpenExternalLinks()` 对 `playgama` 返回 false；
  - 启动：`PlaygamaPlatform.create()` 先等 Bridge 初始化（上限 5 s），再读存档（§11.3），然后 `startApp`；
    大厅出来时发 `game_ready`，对局前后发 gameplay 开始 / 结束；
  - Bridge 的 `pause_state_changed` 当作切后台处理（走 `appLifecycle` 的隐藏路径 + 静音）。
- Bridge 接线可以照搬 `D:\standing\client\src\platform\playgama\bridge.ts`（类型 shim、`settle` 超时、广告状态机）。

### 11.3 存档：Bridge Storage

Playgama 要求存档走 Bridge Storage。我们的 `IStorage` 是同步的，Bridge 是异步的。
Holy Kicker 的做法是启动时按固定键名表一次读完；我们有约 34 个固定 `nw_*` 键外加动态键，维护键名表容易漏，所以改成：

- Bridge 里只存**一个键** `nw_store`，值是所有键值的 JSON 对象；启动时读一次放进内存；
- `setItem` / `removeItem` 只改内存并标脏，约 1 s 去抖写回，切后台 / Bridge 暂停 / `pagehide` 时立即写；
- 没有 Bridge（本地开发、脚本没加载到）时退回 localStorage，游戏照常能玩。
- **待核**：一份打过几关的存档有多大（本地录像是否也在 storage 里）；Bridge Storage 有没有单值上限，文档没写。

### 11.4 离线大厅在这个包里的样子

现状：单机模式把商店 / 统计 / 社交置灰、世界地图柱不画；点置灰入口会提示「单机模式，登录后可联机」并给「去登录」按钮。
Playgama 包里**没有登录、也永远连不上服务器**，这些提示是死路。新加一个平台开关（暂定 `IPlatform.offlineOnly`）：

- **藏掉（不是置灰）**：PvP / 排位 / 房间、商店、社交、统计、世界地图、邮件 / 每日 / 排行榜、账号 chip、改名、删号、申诉、回放分享、设置页的账号段；
- **保留**：战役、练习赛打 AI、卡牌 / 收藏（只读）、本地录像、设置；
- 入口告知条（`entryNoticeOnly`）说的是我们自己的数据收集——这个包不收，换成不显示；同意弹窗由 Playgama 自己出。
- 全文搜一遍提到「登录 / 联网 / online」的引导文案。

**第一版实际落地的（2026-10-28）**——`IPlatform.offlineOnly` 加了，但没有逐个入口去藏，而是复用现成的两条路：
- 单机模式下大厅本来就不画 PvP / 世界地图；底栏原来把商店 / 社交 / 统计画成置灰按钮，
  现在 `offline && !onLogin`（没有登录页可去）时直接**滤掉置灰的槽位**（`LobbyScene/bottomNav.ts`），底栏只剩「养成」「主页」。
- 设置页：`offline && !onLogin` 时不画账号段（`SettingsScene/panels.ts`）；`offlineOnly` 时不传分析开关（`app/nav/auth.ts`）——
  那个开关承诺「关掉就什么都不上报」，而 Bridge 那份镜像不受它管（同意由 Playgama 自己出），留着就是一句假话。
- 入口告知条：`offlineOnly` 时不出（`createAppCore.ts`）。
- 真 Chrome 核过：大厅只有「VS AI」+「战役」两张卡，设置页只剩语言、省流量、帮助。
- **没改**：VS AI 卡副标题「5-10 min per game」（`lobby.match.subSolo`）是给 PvP 写的，人机实际 1–2 分钟；
  这条串所有构建共用，要改另说。

**最大的风险在这里**：离线时卡牌升级、装备、融合这些都是服务端权威的（`campaignRoster.ts` 里的 `roster.err.offline`），
单机模式实际只剩「打关 → 解锁下一关」。sandbox 的门槛是游玩次数 + **平均时长约 5 分钟**（两个兄弟项目都是 100 次 / 5:00），
而 CG 实测中位只有约 2 分钟。第一版先**不补本地养成**，用数据看玩家停在哪；要补就另立一节。

### 11.5 广告

- Bridge 插屏是强制的：`showMidgameAd` → `bridge.advertisement.showInterstitial()`，按 `interstitial_state_changed` 判状态，
  `opened` 时静音、`closed` / `failed` 时恢复；8 s 没开播放行、开播后上限 90 s（与 Y8 同样的兜底）。
- 不请求前贴片；没有激励广告（商店整个藏掉了）。

### 11.6 数据

- 我们自己的 analytics / anomaly / 日志 sink 在 API 基址为 null 时本来就不发；新增一个 Bridge sink，
  把现有漏斗事件（`open`、`loaded`、`tutorial_start`、`beat_unit`、`beat_building`、`tutorial_complete`、`alive_60s`、对局开始 / 结束）
  经 `bridge.analytics.send` 发出，每条带 `device` / `touch` 字段（照 Holy Kicker 的 `telemetry.ts`）。
- 在 Playgama 后台或 MCP 的 `get_game_telemetry_event_analytics` 看；遥测约晚 2 小时。Bridge 自己统计会话、时长、广告，不重复发。
- 后台有两套数字：Game Performance 实时；Sandbox targets 一天重算一次，只算它认定的「有效会话」，看后者要隔天。

**实现**：没有另写 sink，而是在 `analytics/index.ts` 加了一个镜像钩子 `setEventMirror`——它在同意 / 基址门之前看到每次 `track()`
和每个漏斗步骤（每次启动一回）。`PlaygamaPlatform` 把它交给 `playgama/telemetry.ts`，由后者翻译成 Playgama 推荐的事件族
（2026-10-28 第二轮，照 Holy Kicker / Potion Siege 的经验补齐）：

| 发什么 | 何时 | 主要字段 |
|---|---|---|
| 漏斗步骤原名（`ANONYMOUS_FUNNEL_STEPS` **全部**，不再手写白名单） | 每次启动每步一次 | — |
| `progression_started` | 每局开始：教程、每一关、人机 | `step_id`（`tutorial` / `ch1_lv3` / `pve_ai`）、`step_index`（章×100+关，教程 0，人机 900）、`mode`、`run`（本次启动第几局）、`assist` |
| `progression_completed` / `progression_failed` | 每局结束 | 同上 + `duration_sec`、`battle_sec`、`kills`、`base_hp_pct`、`stars`；失败带 `reason`：`lost` / `draw` / `gave_up` / `skipped` / `left`；本局帧率 `run_fps_avg`、`run_frame_count`、`run_frame_max_ms`、`run_frames_over_{100,250,500,1000}ms` |
| `progression_failed reason:left` | 局中**第一次**页面隐藏或 pagehide（哪个先到算哪个，`via` 记是哪个），每局一次 | `wall_sec`、`battle_sec`；之后玩家回来打完，结束事件照发并带 `after_leave:true` |
| `tutorial_step` | 教程每个 beat | `step_id`（beat 名）、`step_index`、`seconds`（距教程开始）、`wall_sec` |
| `tutorial_completed` | 教程打完或跳过 | `skipped`、`at_step` |
| `first_input` | 第一次按下 / 触摸 / 按键 | `load_sec`（到 `game_ready`）、`wall_sec` |
| `session_left` | 局外第一次隐藏页面，每次启动一次 | `scene`、`wall_sec`、`active_sec`、`runs_started`、`runs_done` |
| `performance_sample` | 局中前台每 30 秒一条 | Playgama 规范字段：`target_fps`、`window_ms`、`active_ms`、`frame_count`、`fps_avg`、`fps_p10`、`frame_time_p50/p95/p99/max_ms`、`frames_over_{50,100,250,500,1000}ms`、`memory_*` |
| `active_60s` … `active_900s` | 见下 | — |

每条都带公共字段：`device`（ios / android / desktop / other，iPad 靠触点数认）、`form`（Bridge 的 device.type）、`touch`、
`session`（第几次启动）、`day`（距首次启动的天数）、`build_version`、`focus`（页面此刻有无焦点）、`input`（本次启动是否已有过输入）。
控制台只能单字段整段聚合、不能交叉，所以「跟什么相关」都直接挂在同一条事件上，而不是事后拼。
旧的 `game_start` / `game_end` / `level_complete` / `level_abandon` 不再原样发，被 `progression_*` 取代；`screen_view` 只在本地记当前场景给 `session_left` 用。
Bridge 自己会记的（`gameplay_30s/60s`、`core_session_end`、广告）不重复发。

**暂停**：Bridge 的 `pause_state_changed` 现在真的冻结战斗（`platform/gameplayHold.ts`，`GameRenderer` 的 tick 和投降框一样看它），
不只是静音和存档——Potion Siege 的 QA 就因为这一条被打回过。

**本地怎么看发了什么**：本地开发时 Bridge 初始化成 `mock` 平台，这时 `bridge.ts` 把每条 message / event 用 `console.info('[bridge] …')` 打出来；
真平台上不打。已核：`game_ready`、`loaded_desktop`、进大厅时的 `gameplay_stopped`。

### 11.7 零请求门禁

- 构建后扫 `dist/`：除 `bridge.playgama.com` 外不得出现任何绝对主机（`gamestao.com`、`localhost`、CDN 等），作为 `build:playgama` 的一部分，失败即退出。
  实现在 `client/scripts/checkPlaygamaNoRequests.mjs`，同时核 `index.html` 里有 Bridge 脚本、没有 preconnect / dns-prefetch、旁边有 config。
  白名单里另有几个**从不请求**的字符串，每个写了理由：`www.w3.org`（XML 命名空间）、`pixijs.com`（控制台横幅）、`github.com`（pixi shader 里的许可证注释）、
  `www.apple.com`（iOS 同意框的 EULA 链接，门户包不会弹）、`nivara.gamestao.com`（`legalUrl()` 给原生壳的绝对分支，playgama 上走相对路径）。
  **`api.gamestao.com` 不在白名单里**——那正是这道门要拦的。
- 发包前在真 Chrome 里打开本地包跑一局（教程 → 一关战役 → 一局 AI），网络面板里只能有相对路径和 Bridge 的请求。

### 11.8 打包与上传

1. `client/` 下 `npm run build:playgama`。
2. 用 Python `zipfile` 打包：`index.html` 在 zip 根、只有文件条目、正斜杠路径（PowerShell 打的 zip 过不了 Bridge 检查，两个兄弟项目都踩过；另见 §4）。
3. 包约 21 MB，远低于 300 MB 上限。**不勾 partner distribution**：MSN < 50 MB、YouTube / TikTok 30 MB 且不收主要靠 AI 的游戏。
4. 注册 Playgama 开发者账号、填商店页、传封面（方形 / 竖版 / 横版）、提交审核——**用户本人做**。
   上传可以走 Playgama MCP（`playgama-developer-console`），和 Potion Siege 一样：`start_archive_upload` → `curl -T` → `confirm_archive_upload` → 等 `get_archive_status` 为 PASSED；
   MCP 要先在 `~/.claude.json` 里为 `D:/funny` 配上。
5. **2026-10-28 已发布**：<https://playgama.ai/play/bzopgfpub7dpmz>（开发者后台游戏 id `cmvsh0a0x0afgfx0h5r76n6wa`，账号 gamestao.com）。
   商店页：语言英 / 中 / 德；设备三端、横竖屏；三张封面 + Other Assets 里 6 张截图（campaign / battle / prep × 横 16:9、竖 9:16）和横版预告。
   截图只用离线包里有的画面——抽卡、商店、世界地图、联网大厅都不放。
   - **偏离第 3 条**：「Playgama may distribute on partner platforms」那个勾默认是勾上的，发布时没去掉，现在是开着分发的。
     若某个伙伴门户拒收（如 YouTube Playables 不收主要靠 AI 的游戏），只影响那一个伙伴，不影响 Playgama 本站；要关就去编辑页取消勾选。
   - 后台表单的坑：封面三个槽位要一张一张传、传完截图核对（一次传会错槽）；Other Assets 上传完立刻落库，Save Changes 只管文字字段；
     22 MB 的游戏 zip 和视频只能用户自己拖进去，拖完要等页面显示文件名再保存，否则刷新后是空的。

### 11.9 人机对战能不能替代关卡撑时长

2026-10-28 用无头模拟跑过练习赛 AI（`AISystem` 对 `AISystem`、各难度）：一局大约 **1–2 分钟**，和一关战役差不多长，
换成人机并不能把单局拉到 5 分钟。时长只能靠「连着玩几局」堆出来，所以第一版：

- 主路径不变：新手教程 → 战役（60 关，一关 1–1.5 分钟，第一关跳出率最高）；
- 人机已经是大厅第一张卡（「VS AI」），单机下走 1.8 s 假匹配 + 2.5 s VS 画面 → 按 elo 挑难度开打，不用再改；
- 用 §11.6 的 `active_*s` 看结果，再决定要不要补本地养成或做连战奖励。

### 11.10 工作量与顺序

1. TARGET + 模板 + Bridge 接线 + `PlaygamaPlatform`（照搬 standing，改成我们的 `IPlatform`）；
2. Bridge Storage 单键存档 + 测试；
3. `offlineOnly` 大厅 / 设置 / 文案收口——不确定性最大的一块；
4. 插屏、Bridge 遥测 sink；
5. 零请求门禁 + 真 Chrome 跑一局；
6. 打包，交给用户上传。

大约一到两个工作会话。`tsc --noEmit` + `npm run build:playgama` 都要过，现有 TARGET 的构建不受影响。
