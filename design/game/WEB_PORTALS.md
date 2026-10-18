# 网页门户自测（itch.io / Newgrounds）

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
- itch.io：Kind of project = HTML，勾 "This file will be played in the browser"，视口 1280×720，
  勾 Mobile friendly、Fullscreen button；定价 No payments。
- Newgrounds：Games 投稿上传 zip，尺寸同上，勾 "Enable fullscreen"。
- 账号注册、上传、发帖由用户本人完成。上传包与商店页文案放在仓库根 `portal-uploads/`（`.git/info/exclude` 排除，不入库）。

## 5. 看数据

与 CG 同一套查询（`notebook_wars_analytics`）：`boots_daily` / `funnel_anon_daily` 按 `platform = itch | newgrounds` 过滤；
留存报表按 `signupPlatform` 分群。每周对一次 §1 的自测线。

## 6. 宣传片与 GIF 封面（itch 页面）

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
