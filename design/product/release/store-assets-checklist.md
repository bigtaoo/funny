# 应用商店素材 + 分级 + 健康忠告清单（四渠道）

> 创建：2026-06-23。Track 3 L3-3 产出。
> **本文是上架素材的单一清单**：逐项列出每个发布渠道所需的图标、截图、描述、分级问卷答案、隐私标签、健康忠告文案。
> ⚠️ 隐私标签/数据安全表的答案必须与 [`privacy-policy.zh.md §2`](../legal/privacy-policy.zh.md) 及 [`COMPLIANCE_GLOBAL.md §3.2`](../../game/COMPLIANCE_GLOBAL.md) 的数据清单**逐项一致**（三处口径不得打架）。
> 美术素材未就位的标 **「待美术」**；文案三语随附。
> 对外产品名：**Nivara**（开发代号 Notebook Wars）。⚠️ **商店标题**统一用 `Nivara: Notebook Wars`——纯 `Nivara` 已被他人在 App Store Connect 占用（名称全局唯一），iOS 起冲突；为跨渠道一致，四渠道商店标题都带副标题，游戏内 logo/品牌仍为 Nivara。

---

## 0. 通用素材池（各渠道复用）

### 0.1 产品文案（三语）

| 字段 | 中文 | English | Deutsch |
|---|---|---|---|
| 名称 | Nivara: Notebook Wars | Nivara: Notebook Wars | Nivara: Notebook Wars |
| 副标题/一句话 | 笔记本里的实时塔防对战 | Real-time tower defense | Tower Defense im Notizbuch |
| 简短描述 | 在手绘笔记本世界里实时排兵布阵，东西两本笔记的策略对决。战役 PvE + 实时联机 PvP + 大世界 SLG。 | Command armies in real time in a hand-drawn notebook world — an East-meets-West strategy duel. Campaign PvE + real-time PvP + open-world SLG. | Befehlige Armeen in Echtzeit in einer handgezeichneten Notizbuchwelt — ein Strategieduell zwischen Ost und West. Kampagne-PvE + Echtzeit-PvP + Open-World-SLG. |

> ⚠️ **类型口径（2026-09-08 修正，四渠道通用）：本作是实时车道推进（塔防式）对战，不是回合制。**
> 2026-06 起本节到 §0.1b 的三语文案通篇写着「回合制策略 / turn-based strategy / rundenbasiert」，
> 与代码和画面都不符：`server/engine/src/math/fixed.ts` 的 `TICK_RATE = 30`（30 Hz 定点 lockstep 模拟）、
> `CAMPAIGN_DESIGN.md §开头`「在现有**车道推进引擎**之上」、`i18n` 三语的 `lobby.subtitle` 都是「实时塔防」，
> 而 `art/store/en/battle__*.png` 每一张上都有 `0:30` 倒计时、自动回复的金币读数和 6 张带费用的手牌。
> 描述与截图互相打架正是 App Store 2.3.1（metadata 与实际不符）的正面撞法，而四个渠道共用同一份文案，
> 所以这是一处改一次、四处受益的修正。已改：本表副标题/简短描述、§0.1b 三语长描述、§0.2 关键词，
> 以及仓库内同源的错误说法（`client/public/web/home.html` 的 title/description/hero/PvP 卡片、`README.md` 首行）。
> **PvP 那一句尤其别写成「实时回合制」**——旧稿的 `real-time turn-based PvP` 是两个类型硬拼在一起，
> 它真正想说的是「同步的是操作而非结果」（lockstep），照那样写反而把矛盾搬进了同一个短语里。

> 长描述（每渠道字数上限不同）以简短描述为基底扩写，强调：手绘笔记本美术、实时车道对战的决策密度、战役剧情（涛 vs Anna 东西碰撞）、联机对战、养成（不破坏 PvP 公平）。**避免**「赌博/博彩」类措辞（盲盒措辞统一为「付费随机道具」并指向概率公示）。

### 0.1b 长描述（三语，2026-09-04 拟；App Store / Play 直接复制）

> 写作口径：**功能陈述，不吹**。Apple 审核对"最好/第一/免费"一类措辞和与实际功能不符的描述会退回；
> 抽卡一律写作「付费随机道具」并点明概率公示，绝不出现赌博/博彩类词汇（各渠道口径统一，见 §5）。
> 长度控制在 ~800 字符以内：Play 上限 4000、App Store 4000，但商店只展示前三行，长了没人读。
>
> **App Store 只用英文这一份，且以 ASC 线上那份为准（2026-09-24）。** ASC 的本地化里只有
> **English (U.S.)**（中文、德文都是 Not Localized），所以下面中文/德文两份只给 Play 等渠道用；
> App Store 那份是下方「English — App Store（线上原文）」，**逐字**照抄进 ASC → iOS App 1.0 → Description。
>
> **为什么多了订阅段和两个链接**：build 11 提审后被 Apple **3.1.2** 自动预检拒（"does not include a
> functional link to the Terms of Use (EULA) in the app metadata that appears on the app's App Store
> product page"）——原描述里没有任何条款链接。ASC → App Information → **License Agreement 是 Apple's
> Standard License Agreement**，按拒信口径「用标准 EULA 就在 Description 里放它的链接」，所以链接指向
> Apple 标准 EULA（`https://www.apple.com/legal/internet-services/itunes/dev/stdeula/`），**不是**我们自己的
> `terms.html`（那是 Terms of Service，另一回事）。订阅段写周期但不写价格（各商店区价格不同，价格由
> StoreKit 付款框和 App 内说明框给出）；两个订阅的周期已在 ASC 订阅组「Nivara Pass」核对：Monthly Card
> = 1 month、Year Card = 1 year。
>
> ⚠️ **App Store 会原样保留描述里的每一个换行**。下面中文/德文代码块里的折行是为了在 markdown 里好读，
> 旧英文稿就是照这种折行贴进 ASC 的，结果产品页上一句话从中间断开。英文线上稿已改成一段一行；往任何商店
> 贴之前，都先把段内的硬换行合并掉。
>
> 改 Description 不需要出新包；但 App 内购买前的订阅说明（3.1.2 对 App 内的要求）是代码改动，随 build 12 走，
> 见 [`IOS_RELEASE.md`](../../game/IOS_RELEASE.md) 的 2026-09-24 被拒条目。

**中文**（Play 等渠道用；App Store 不用）

```
一本笔记本，两种画法，一场持续到最后一页的战争。

Nivara 是一款画在方格纸上的实时策略对战游戏。金币自己回、手牌不断轮换、两座城堡始终在射程之内——
你决定这一枚金币花在哪条车道、什么时候推、什么时候守。

· 战役：跟随涛与 Anna 的东西方笔记之争，逐章推进，剧情与关卡交替
· 联机对战：实时 PvP，同步的是操作而非结果，双方看到的是同一场仗
· 大世界：占地、行军、结盟，与其他玩家共享一张会变化的地图
· 养成：卡牌、皮肤、装备可收集；战力成长不改变 PvP 的对局规则

内含付费随机道具，抽取概率在游戏内「概率」页公示。可完全免费游玩。
```

**English — App Store（线上原文，2026-09-24，1348 字符；段内无硬换行）**

```
One notebook, two ways of drawing, and a war that runs to the last page.

Nivara is a real-time strategy game drawn on graph paper. Gold refills on its own, your hand cycles, and both castles are always in reach — you decide what to spend, which lane to push, and when to hold.

· Campaign — follow Tao and Anna's duel of East and West notebooks, chapter by chapter
· Multiplayer — real-time PvP that syncs inputs, not outcomes: both sides see one battle
· Open world — claim ground, march, form alliances on a shared map that keeps changing
· Collection — cards, skins and gear to collect; progression never changes the rules of a PvP match

Contains paid random items; the draw rates are published in-game on the odds page. Free to play.

Subscriptions
Monthly Card (1 month) and Year Card (1 year) are optional auto-renewable subscriptions. Payment is charged to your Apple ID account at confirmation of purchase. The subscription renews automatically unless it is cancelled at least 24 hours before the end of the current period, and your account is charged for renewal within 24 hours prior to the end of the current period. You can manage or cancel your subscription in your App Store account settings.

Terms of Use (EULA): https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
Privacy Policy: https://nivara.gamestao.com/privacy
```

**Deutsch**（Play 等渠道用；App Store 不用）

```
Ein Notizbuch, zwei Zeichenstile, ein Krieg bis zur letzten Seite.

Nivara ist ein Echtzeit-Strategiespiel auf kariertem Papier. Gold füllt sich von selbst nach,
deine Handkarten rotieren, und beide Burgen sind immer in Reichweite — du entscheidest, wofür du
ausgibst, welche Bahn du drückst und wann du hältst.

· Kampagne — das Duell zwischen Taos und Annas Notizbüchern, Kapitel für Kapitel
· Mehrspieler — Echtzeit-PvP: synchronisiert werden Eingaben, nicht Ergebnisse
· Open World — Gebiete einnehmen, marschieren, Bündnisse schließen auf einer gemeinsamen Karte
· Sammeln — Karten, Skins und Ausrüstung; Fortschritt ändert nie die Regeln eines PvP-Matches

Enthält kostenpflichtige Zufallsgegenstände; die Wahrscheinlichkeiten stehen im Spiel auf der
Quoten-Seite. Kostenlos spielbar.
```

### 0.2 关键词 / 标签（待各渠道适配）
策略, 塔防, 实时对战, 联机对战, 笔记本, 手绘 / strategy, tower defense, real-time, multiplayer, notebook, hand-drawn, tactics / Strategie, Tower Defense, Echtzeit, Mehrspieler, Notizbuch, Taktik

**App Store 关键词字段（≤100 字符，逗号分隔、不带空格；2026-09-08 拟）**——刻意不重复 App 名与副标题里已被索引的词
（`Nivara` / `Notebook` / `Wars` / `Real-time` / `tower defense` 已在 §0.1 那两个字段里）：

```
tactics,pvp,multiplayer,card battle,lane,army,castle,sketch,doodle,paper,rts
```

76 字符。Play / 微信 / CrazyGames 的标签字段各有自己的形态与上限，按上面那行中/英/德词表现取现填。

### 0.3 数据收集口径（隐私标签/数据安全表统一来源）
以 [`privacy-policy §2`](../legal/privacy-policy.zh.md) 为准，简表：

| 数据 | 是否收集 | 关联身份 | 是否用于跟踪 | 用途 |
|---|---|---|---|---|
| 设备 ID（deviceId） | 是 | 是 | 否 | 账号/防作弊 |
| 邮箱/登录 ID | 可选 | 是 | 否 | 账号/云存档 |
| 昵称 | 可选 | 是 | 否 | 社交展示 |
| 购买记录 | 是（充值时） | 是 | 否 | 内购履约 |
| 行为埋点 | 是（EU/UK 需同意） | 假名化 | 否 | 运营分析 |
| 私聊/通信 | 是（用社交时） | 是 | 否 | 通讯/治理 |
| 精确位置/通讯录/相机/麦克风 | **否** | — | — | — |
| 跨 App 广告跟踪标识 | **否**（不做 ATT 跟踪） | — | — | — |

### 0.4 游戏截图采集管线（2026-08-18 打通）

截图**不靠手机录屏**——客户端本身是响应式的，把浏览器视口设成商店要求的**确切像素**再渲染真实游戏，出来就是原生像素（不放大），还能覆盖没有实体设备的 iPad 12.9"。

- 脚本：[`art/scripts/capture-store-screenshots.mjs`](../../../art/scripts/capture-store-screenshots.mjs)（Playwright 驱动 `TARGET=web-e2e` 的 `window.__nwE2E`，脚本头部写了完整前置条件）+ [`art/scripts/seed-screenshot-account.cjs`](../../../art/scripts/seed-screenshot-account.cjs)（给账号灌进度/皮肤/段位，让画面不是空存档）。
- 后端：本地一套即可，**不需要 Docker**——`mongod --replSet rs0`（worldsvc 要事务，单节点副本集就够）+ metaserver + commercial + worldsvc，Redis 可缺省。
- 金币走 dev IAP 桩（`shopCb.recharge()`）真实发放，不手改存档（metaserver 会按 commercial 账本对账，手改的余额下次登录即被清零）。**尽力而为**：当前界面没有 `recharge` 钩子时只打日志 `coins: no recharge hook on <screen>` 跳过，不再中断整轮（余额就显示种子账号原值）。
- **2026-10-17 跟进启动流程改版**：开局已从 `intro` → `consent` 两道门改成一道 `entryGate`（年龄 + 同意一次答完，与 `client/test/browser/lib/nwE2E.ts` 的 `bootToLogin` 同一步）；进大厅会连环弹首日卡片（`firstRewardLoop`：抽卡赠礼 → 每日卡，后者会自己跳到 `daily` 屏），所以脚本的 `backToLobby()` 只在「没有待处理引导、且停在 `lobby` 不再跳走」时才算回到大厅。
- 已知仍过时：战斗段拖卡的手牌槽位算法（`(i + 4.5) / 6 * width`）和当前手牌布局对不上（1280×720 下六张牌中心约 x≈293/432/570/709/848/986、y≈660），拖不出去也不报错，只是战斗截图兵少。itch / Newgrounds 那批（[`WEB_PORTALS.md`](../../game/WEB_PORTALS.md)）的战斗图是另挑的帧。
- **图标 / 横幅（2026-08-18 同批打通，都不需要 AI 出图）**：
  - [`art/scripts/make-store-icons.mjs`](../../../art/scripts/make-store-icons.mjs) 从现有 `art/logo/logo-simple.png`（扁平简版，当年就是为小尺寸做的）派生 iOS 1024 + Play 512。**选简版不是随手**：把手绘版 `logo.png` 和简版一起缩到 60/120px 并排比过——手绘版的细墨线 + 横格纸纹在 60px 全塌，简版三支笔交叉仍清晰。深蓝底板 `#2E4055` + 压平去 alpha + 不带圆角（Apple 硬性要求，圆角由系统裁）。
  - [`art/scripts/render-store-banners.mjs`](../../../art/scripts/render-store-banners.mjs) 出 Play 特征图 1024×500 + 微信分享图 500×400。**在浏览器里用 HTML/CSS 渲染再截图**，因为这两个是唯一带文字的素材，而游戏 UI 本身就是 `monospace` + 纸面 + 横格/红边距（`sketchUi.ts`）——同一媒介出图才不会"外面做的图跟游戏不像一家"。刻意不用游戏截图：Play 官方口径是特征图放 logo + 极简文字（会被裁切并叠平台 UI），游戏画面的活由截图承担。
  - CrazyGames 横版缩略图直接取截图管线的 `battle__landscape_16x9`（那个位就是"游戏画面"位）。
- 首批产物（英文一套，2026-08-18）：`art/store/en/<场景>__<设备>.png`，7 个场景 × 5 尺寸 = 35 张 —— 场景 lobby / campaign（关卡选择）/ prep（出战准备）/ battle / gacha / shop / world；尺寸 1290×2796、1242×2688、2048×2732、1080×1920、**1280×720 横版**（后者供 CrazyGames，顺带实拍核对横屏布局分支）。首轮拍完发现的三处真 UI bug 已修（§0.5），当前 28 张是修复后重拍的版本。

### 0.5 首批截图暴露的问题（已全部处理，2026-08-18）

| 现象 | 结论 | 处置 |
|---|---|---|
| 大世界地图在 1290×2796 下只铺出屏幕中央一条窄竖带，四周留白 | **不是布局 bug，是采集脚本抢拍**：世界地图进场有一层"橡皮擦擦除"揭示动画（`WorldMapRenderer/loadingReveal.ts`），首轮只等了 6s，`loadingEraseT` 才 0.62——拍到的是半擦开的纸。等到 `=1`（t+26s）地图完整铺满视口 | 脚本 world 场景等待 6s → **18s**，并在注释里写明这个坑；无代码改动 |
| 大世界头部：返回键被 Home/Shop/Auction 压住，资源读数横跨按钮并冲出右边界 | **真 bug**（竖屏 `designWidth` 钉 1080、按钮尺寸却跟拉长的高度轴走） | 已修，见 [`UI_DESIGN_LOG_2026-08.md` §35①](../../game/UI_DESIGN_LOG_2026-08.md)：竖屏资源读数移到头部下方独立带子、三按钮改正方形图标键 |
| 兵力卡 `10000/10000` 压在右栏 Territory 上；栏间分隔线根本没画在卡里 | **真 bug**（两处，同一段代码） | 已修，§35② |
| 大厅 START MATCH 副标题 `Ranked · 5-10 min per game` 左右出血被裁 | **真 bug**（字号跟高度轴长、字符串定长） | 已修，§35③ |
| 战斗截图场上只有 4–6 个单位，读起来像空棋盘 | 采集问题 | 脚本改为等 AI 起势后**用真实指针拖拽出牌**（`GameSceneCallbacks` 没有出牌回调，只能拖 canvas），现在一屏约 20 个单位 + 己方英雄 |

三处代码修复由 `client/test/ui/worldMapPortraitHeaderFit.ui.ts`（9 例）护住；`art/store/en/` 的 28 张是修复后重拍的版本。

### 0.6 iPad 留白 → 做成"纸页摊在桌面上"（已实现，2026-08-18）

**量出来的留白**（实测 `art/store/en/*__ipad_12.9.png` 加公式复核，见 [`PortraitLayout.ts:84`](../../../client/src/layout/PortraitLayout.ts:84)）：只在**左右**，上下恒为 0（高度一格不浪费）。之所以第一眼像四边都有，是留白色正好是 App 自己的纸白 `#F5F0E8`。

| 机型 | 面板 | 内容 | 每侧留白 | 死像素占比 |
|---|---|---|---|---|
| iPad Pro 12.9" | 2048×2732 | 1537×2732 | 256px | **25.0%** |
| iPad 10.2" | 1620×2160 | 1215×2160 | 203px | **25.0%** |
| iPad Pro 11" | 1668×2388 | 1343×2388 | 163px | 19.5% |
| iPad Air 10.9" | 1640×2360 | 1328×2360 | 156px | 19.0% |
| iPad mini | 1488×2266 | 1275×2266 | 107px | 14.3% |
| 任何 iPhone | — | 满幅 | 0 | 0% |

4:3 的两款最惨，越方越惨；iPhone 全 0（2026-07-21 动态设计高那次修掉的）。

**方案对比与拍板**：

| 方案 | 代价 | 结论 |
|---|---|---|
| A 照现状 | 0 | 不破裂但观感像未适配 |
| **B 把留白做成桌面**（已采用） | 1 文件 + 1 测试，**设计矩形内零改动** | ✅ 实现见下 |
| C 竖屏设计宽跟着方屏拉伸（镜像 `LandscapeLayout`） | 场景里 **281 处 `w * 0.x`** 全部变成疑点（正是已咬过两次的 bug 类：Develop 侧栏 `w*0.2`、§34 榜单列宽），另有 52 个测试文件写死 1080 | 留待 iPad 真占可观装机比例再评估 |
| C′ 直接降 1920 下限 | **算术上不通**：70(顶 HUD) + 1512(18 行 × 84) + 70 + 268(手牌) = 正好 1920，再低棋盘就压进手牌，必须让格子尺寸动态化 → 动到 grid↔screen 输入映射 + 一批战斗测试 | 否 |
| D 放弃 iPad（`TARGETED_DEVICE_FAMILY` 改 `"1"`） | 小 | 否——iPad 用户改跑 iPhone 兼容模式，留白**比现在更大** |

**B 的实现**：`ScalingManager` 新增 `deskLayer`（屏幕空间 `PIXI.Graphics`，位于最底层），把留白带画成"书页摊在桌面上"——kraft 色桌面 + 极淡斜纹 + 页边软阴影 + 一道墨线页缘（`drawDeskSurround()`，纯函数、已导出供测试）。必须是屏幕空间：它要框住 `gameLayer` **缩放后**的矩形，而 `bgLayer` 是 Cover、`gameLayer` 是 Contain，两者比例在有留白时天然不同，任何设计空间图层都对不齐。手机（`pageX < 2`）一个图元都不画、`visible=false`，常见路径零开销。这就是游戏自己的 diegetic 框架（`art-direction.md §〇`：整个游戏发生在这本笔记本上）。

回归测试 [`client/test/ui/deskSurround.ui.ts`](../../../client/test/ui/deskSurround.ui.ts)（5 例）：iPad 画且带只在左右、手机一个图元都不画、桌面覆盖整块面板不留未涂像素、重绘不累积图元、从 iPad 缩放回手机会清空而不是留在屏上。`art/store/en/*__ipad_12.9.png` 已重拍。

---

## 1. Apple App Store（iOS）

### 1.1 图标 / 截图规格
| 素材 | 规格 | 状态 |
|---|---|---|
| App 图标 | 1024×1024 PNG（无圆角、无 alpha） | ✅ `art/store/icons/ios_appicon_1024.png`（3 通道无 alpha，见 §0.4） |
| iPhone **6.9"** 槽位 | 1320×2868 **或 1290×2796**，最少 3 张、最多 10 张 | ✅ `art/store/en/*__iphone_6.7.png` = 1290×2796（7 场景）；**文件名里的 6.7 是拍图当时的槽位名** |
| iPhone **6.5"** 槽位 | 1242×2688 或 1284×2778 | ✅ `art/store/en/*__iphone_6.5.png` = 1242×2688 |
| iPad **13"** 槽位 | 2064×2752 或 **2048×2732** | ✅ `art/store/en/*__ipad_12.9.png` = 2048×2732（通用 App 必需，`TARGETED_DEVICE_FAMILY = "1,2"`） |
| Apple Watch | — | 无 watch app，槽位留空 |
| App 预览视频（可选） | 各设备分辨率，15–30s | 待美术（可选） |

> ⚠️ **文件名 ≠ 槽位名，这是 2026-09-08 实际上传时踩到的**：`__iphone_6.7.png` 那一组是 1290×2796，
> 属于现在叫 **6.9"** 的槽位；把它拖进 6.5" 框会被 ASC 直接拒（那个框只收 1242×2688 / 1284×2778）。
> 拒绝理由只说尺寸不符，不会告诉你「你拖错格子了」，很容易误判成「当初拍的图尺寸不对」。
> **实测复核过的三件事**（`art/store/en/` 全 35 张）：像素尺寸逐张精确、PNG `colortype 2`（RGB，**无 alpha**）、
> 无圆角无设备边框——ASC 最常见的三类拒绝理由都不成立。
>
> **Apple 现在只强制 iPhone 6.9" + iPad 13" 两组**，更小的 iPhone 尺寸留空即由 6.9" 自动缩放。
> 6.5" 那一组我们有现成文件，填不填都行；省事就只填两个必需槽位。
>
> **建议顺序**（商店搜索结果只露前 3 张）：`battle` → `campaign` → `world` → `prep` → `gacha` → `lobby`。
> `shop` 不上——纯付费界面占一个截图位不划算。

### 1.2 元数据
- 名称（≤30 字符）、副标题（≤30）、描述、关键词（≤100 字符逗号分隔）、推广文本——三语（见 §0.1）。
- 隐私政策 URL：`https://nivara.gamestao.com/privacy`（必填；`/privacy.html` 会 307 到无后缀形式，填无后缀的）。
- **支持 URL（必填）**：`https://nivara.gamestao.com/support` — `client/public/web/support.html`（2026-09-08 新建）。
- **营销 URL（可选，建议填）**：`https://nivara.gamestao.com/about` — `client/public/web/about.html`（2026-09-08 新建）。

> **这两页为什么是新建的，而不是复用 `home.html`**：`home.html` 是给 Paddle 审核看的落地页，
> 它**明码标价 USD 币包并直链 `/pricing` → Paddle 收银台**。而支持/营销 URL 是 Apple 会去抓的 metadata，
> 3.1.1 管到 metadata（同 §1.3 里 Age Suitability URL 不能填 `/home` `/pricing` 的那条），所以把 Apple
> 指向 `home.html` 等于把「原生包里清干净的网页支付通道」从 metadata 这扇门又请回来一次
> （原生包那轮清理见 [`IOS_RELEASE.md §10`](../../game/IOS_RELEASE.md)）。
> 在此之前唯一能填的候选是 `privacy.html`（它底部恰好有一个 `mailto:`）——用隐私政策充当支持页。
>
> 两页刻意**不链任何购买面**：无 `/pricing`、无 `/pay`、无 `/home`。
> `about.html` 连「在浏览器里玩」这个链接都没有——这是其中唯一不显然的一条：网页版自己的 Store 页
> 是走 Paddle 卖币的，所以一个 Play 按钮就是「Apple 读的 metadata → 两跳到站外支付」。
> 描述游戏、并如实披露「含付费随机道具、概率游戏内公示」不是购买号召；递给读者一扇通往网页收银台的门才是。
> `support.html` 唯一保留的商业相邻链接是 `/refunds`——「怎么退款」是真实支持问题，而那一页开头第一句
> 就是「App Store 买的找 Apple 退」，它是政策不是收银台。
>
> ⚠️ **核对这两个 URL 上线，必须看 `<title>`，不能看状态码。** `wrangler/client.jsonc` 里
> `not_found_handling: "single-page-application"`——任何不存在的路径都回 **200 + `index.html`**（游戏本体），
> 不会 404。也就是说 URL 拼错、或部署压根没跑，`curl -o /dev/null -w %{http_code}` 照样给 200，
> 而审核员点进去看到的是一块游戏画布而不是支持页面。判据：
> `curl -sS https://nivara.gamestao.com/support | grep -o "<title>[^<]*"` 要是 `Support — Nivara`
> （`/about` 是 `About Nivara — Notebook Wars`）；读到 `Nivara — Notebook Wars` 就是 SPA 兜底，没上线。

> 门禁：`client/test/nativePaymentIsolation.test.ts` 新增一例，**读这两个 HTML 的文本**逐个 `href` 断言
> 不含 `/pricing` `/pay` `/home` `paddle.com`——真正的风险是几个月后有人顺手加一个 `<a>`，
> 而那个人不会读到这段话。两页同时也不进 mobile/crazygames 产物（同一 CopyPlugin 分组，理由不同：
> 它们只是网站页，游戏里没有任何入口指向它们）。

### 1.2b 「1.0 Prepare for Submission」逐字段照抄（2026-09-08 整理）

版本页（App Store → iOS App → 1.0 Prepare for Submission）上的每一格。文案三语见 §0.1 / §0.1b。

| 字段 | 填什么 |
|---|---|
| App Previews and Screenshots | 见 §1.1（**iPhone 6.9" 槽位放 `__iphone_6.7.png` 那组**；iPad 13" 放 `__ipad_12.9.png`；Apple Watch 留空） |
| Promotional Text（≤170，改它不用重审） | `Gold refills, your hand cycles, both castles are in reach. Campaign, real-time PvP and a shared world map. Free to play.` |
| Description（≤4000） | §0.1b 三语长描述，逐语言复制 |
| Keywords（≤100） | §0.2 那一行 76 字符的串 |
| Support URL（必填） | `https://nivara.gamestao.com/support` |
| Marketing URL（可选） | `https://nivara.gamestao.com/about` |
| Version | `1.0`（与 `client/ios/App/App.xcodeproj/project.pbxproj` 的 `MARKETING_VERSION = 1.0` 一致） |
| Copyright | `2026 Tao Wang`（运营主体见 `terms.html §1`：德国个体经营，非公司） |
| Routing App Coverage File | 留空（不是导航类 App） |
| Build | **19**（2026-10-04，build 12 被拒 3.1.1 + 1.2 后的返工包；此前 11 / 7 已停用） |
| Export Compliance | **不会问**：`client/ios/App/App/Info.plist` 已有 `ITSAppUsesNonExemptEncryption = false` |
| Version Release | Manually release this version（自己控制放出时机） |

#### 审核账号：**必须给，`Sign-in required` 要勾「是」**

**首启不是匿名进游戏，是登录页。** `client/src/app/nav/auth.ts` 的 `resolveEntry()`：
只有 `cred.kind === 'wx'`（微信）才走 `saveManager.bootstrap()`（那条路才用 `/auth/device`）自动进大厅；
iOS/web 拿不到 token 就 `goLogin()`，落在 `LoginScene` 的三个按钮上——**Log in / Sign up / Play offline**。
`auth.offlineHint` 写得很明白：`Offline: campaign & vs-AI only. Log in for online / shop.`
也就是说不给账号的审核员只能玩离线战役，**买不了内购、打不了 PvP、进不了大世界和社交**——
`3.1.1` 要求审核员能实测内购，这一条会直接撞上 2.1。

> ⚠️ 这条曾被误判过一次（2026-09-08 会话里先答成「Sign-in required: No，匿名设备登录」）。
> 误判的来源是 `IOS_RELEASE.md §9` 那句「匿名设备登录（`getAuthCredential` device）」——它**是真的**，
> 但那是 gateway/NetSession 用的设备凭据，不是账号入口；账号入口是 loginId + password
> （`server/metaserver/src/accounts/password.ts`）。**「有匿名凭据」和「首启能匿名进游戏」是两件事。**

**✅ 2026-09-08 已在生产建好并灌完。**

| 项 | 值 |
|---|---|
| loginId | `appstore.review@gamestao.com` |
| 密码 | **不写进仓库**——见本节末尾 |
| displayName | `AppReview` |
| accountId | `f100cdee-6663-4d41-8f58-94737ae7a920` |
| publicId | `104496720` |
| 环境 | 生产 `api.gamestao.com`（iOS 包烘的就是它）；走公开 `POST /api/auth/register` 注册，所以口令散列、`publicId`、starter 发卡全是正常路径产出的，没有手捏文档 |

灌了什么，以及**故意没灌**什么：

| 项 | 结果 |
|---|---|
| **通关第一章** | ✅ `save.progress.cleared` = `ch1_lv1..ch1_lv10`，`stars` 各 3 星。这是大世界的软门（`isFirstChapterCleared`，`client/src/game/campaign/progress.ts`；`LobbyScene/core.ts:215`、`mainContent.ts:169` 未过则 WORLD 入口置灰、提示 `lobby.world.locked`）——不灌的话审核员看不到长描述里承诺的「大世界」这一整块。写法是 `saves` 集合上一次 rev 守护的 `findOneAndUpdate`（`PUT /save` 那个通用回写端点早就删了，客户端只 GET，不会把旧存档推回来覆盖） |
| 英雄卡 | ✅ 3 张（`lichuang` / `chenshou` / `suyuan`），**注册时 `maybeGrantStarterCards` 自动给的，没有额外灌**——这就是新玩家的正常状态，审核员看到的和真实用户一样 |
| **PvP 卡组不用灌**（原先这张表写了「灌卡」，是误判） | `PVP_BASE_CARDS` 那 10 张（`client/src/game/meta/pvpLoadout.ts`）对所有人无条件开放，而 `PVP_DECK_SIZE` 正好 = 10，`PVP_UNLOCK_TIERS` 的门槛从 elo **1500** 才开始——新号 elo 1000 的卡组自动填满且合法。**战斗卡和 `cardInv` 里的英雄卡是两套东西**，前者不受收集进度影响 |
| **金币：故意 0** | 沙盒 Apple ID 走 StoreKit 沙盒真买即可，服务端照常验单发币；手改余额下次登录会被 metaserver 按 commercial 账本对账清零（同 §0.4 截图账号那条）。审核员买一笔正好也是 3.1.1 要的那次实测 |
| 体力 | 120（注册默认），够跑战役 |

**复核方式**（不碰数据库，走玩家路径）：`POST /api/auth/login` 拿 token → `GET /api/save`，
确认 `rev=3`、`progress.cleared` 十个齐、`wallet.coins=0`。

**密码要故意选得好打，不要选强。** 第一版我生成的是 `Review-` + 12 位混合随机串，被用户当场否掉——
**审核员是在 iPhone 软键盘上手输这个口令的**，大小写混排 + 连字符意味着一路切 shift 和数字面板，
输错一次就是一次「登录失败」的坏印象，而这个账号里**没有任何值得保护的东西**（0 金币、3 张新手卡、
没有真人数据）。行业惯例就是短、全小写、加两位数字。现用口令 14 字符、纯小写字母 + 末尾两位数字，
整段只需切一次数字面板；`MIN_PASSWORD_LEN` 是 6，所以还有很大余量。

抵御暴力猜测靠的不是口令强度，而是另外两件事：服务端的 `allowAuthAttempt` 认证限流（`429 RATE_LIMITED`），
账号本身**永久保留、不轮换不停用**（2026-10-04 订正）：以后每次更新提审，ASC「Sign-In」都得填一个能登录的账号，
停掉只会让下次提审重建一遍；账号里没有值钱的东西，被人登进去也只是个新手号。只有口令确实泄露才改，改完在下次提审前同步 ASC。
每次提审前在网页版登录一次确认它还能用。

**存放**：**不进 git**。2026-09-30 起存在加密凭证库 `D:\secrets`（`github.com/bigtaoo/secrets`）的
`secrets/infra/access.yaml`，键 `funny-appstore-review`，用 `sops -d secrets/infra/access.yaml` 查看。
`infra` 只有 admin 密钥能解；故意不放 `funny/prod.yaml`，因为那份会被 `sops exec-env` 注入服务容器的环境变量。
改了口令要同步这里和 ASC 两处。要改口令：`POST /auth/password/change` 需要 bearer token（先登进去，
知道旧口令时可用，2026-09-08 就是这么换的），彻底忘了则走 admin 的账号管理重设
（`server/admin/src/service/accounts.ts`）。

#### 第二审核账号 + 社交数据种子（2026-10-14，build 19 被 2.1(a) 打回后加）

**为什么**：2026-10-14 Apple 以 **2.1(a) Information Needed** 打回 build 19——审核员在 iPad 上点开
Friends（0 个好友）、Mail（无邮件）、World 聊天（空）、Sect（「先加入家族」），原话要求
「demo accounts must include pre-populated content … such as chat, friends」，并明说录屏不够。
一个只通了第一章、0 好友的账号**在社交页上什么都看不到**，举报 / 拉黑（1.2 的核心）也就没有对象可点。

**做法**：第二个账号 + 一份幂等种子脚本，让两个账号互为好友、同一家族、同一宗门，各频道都有对话。

| 项 | 值 |
|---|---|
| loginId | `appstore.review2@gamestao.com` |
| 密码 | **与主账号相同**（用户 2026-10-14 定：审核员只需记一个口令），即 `access.yaml` 键 `funny-appstore-review`；**不进 git** |
| displayName | `AppReview2`（注册时填；Notes 里按这个名字指路） |
| 注册方式 | 种子脚本首跑时登录失败（`INVALID_CREDENTIALS`）就走公开 `POST /api/auth/register`——与游戏内 Sign up 同一路径，口令散列 / `publicId` / 新手卡都是正常产出 |

**种子脚本**：[`server/scripts/seedAppReviewAccounts.mjs`](../../../server/scripts/seedAppReviewAccounts.mjs)，
纯 `fetch` 走公开玩家 API（和真客户端同一条路，不碰数据库）。每一步先读现状、缺什么补什么，可反复跑：

| 步骤 | 内容 | 花费 |
|---|---|---|
| 好友 | 主号发请求，review2 接受 | 0 |
| 私聊 | 两人来回 4 条（会话已存在则跳过） | 0 |
| 家族 | 主号建 `Ink Squad` / `[APRV]`，review2 申请、主号批准；设家族公告 | 0 |
| 家族聊天 | 双方共 3 条 | 0 |
| 宗门 | 主号（族长）在当前赛季分片建 `Paper Pact` / `[APRV]` | **5000 金币，只一次** |
| 宗门聊天 | 双方共 2 条 | 0 |
| 世界聊天 | 主号 2 条 | 每条 50 金币 |
| 邮件 | 双方各寄一封 | 0 |

赛季分片在家族建好**之后**才解析（分片选择是「宗门 > 家族 > 独行」，先同族才能保证两人落在同一分片），
两个号解析出的 `worldId` 不一致时脚本会打警告。

**金币按平台分桶（ADR-020）**：2026-10-14 首跑在建宗门那步报 `INSUFFICIENT_FUNDS`，第二跑打印余额 0。
查生产 commercial 库：主号 `wallets.coins`（通用免费池）= 0，`recharged.apple` = 26,955——审核员 10-14 在沙盒买的
`coins.t9999`（27,000）进的是 **Apple 桶**，只有声明 `X-NW-Platform: ios` 的请求能花、能看到。脚本最初不带这个头，
被当成 web 会话，所以看到 0。现在脚本默认带 `x-nw-platform: ios`（`NW_REVIEW_PLATFORM` 可改），
用审核员自己买的币建宗门、发世界聊天，不需要补币。万一 Apple 桶也不够，再走 admin 补偿工单
（单张上限 `COMP_COINS_CAP_PER_TICKET` = 2500，进通用池），脚本会自动领取主号未领的系统金币邮件；
钱不够的付费步骤只警告跳过、退出码 3，其余步骤照常完成。首跑结果：注册 review2（`publicId 719346582`）、好友、私聊、家族 `fam:APRV`
+ 公告 + 群聊均已完成，分片 `s1-2`。

**✅ 2026-10-18 已在生产灌完**：review2 `publicId 719346582`；家族 `fam:APRV`、宗门 `s:s1-2:APRV`（分片 `s1-2`，
花的是 Apple 桶 5000）；私聊 4 条、家族群聊 3 条、宗门群聊 2 条、世界聊天 2 条、双向邮件各 1 封。

**每次提审前重跑一次**：所有聊天和邮件都是 30 天过期（群聊 2026-10-18 前是 7 天，已延长，覆盖约两周的审核排队）；已有内容不会重复发。

```bash
NW_REVIEW_PASSWORD='<funny-appstore-review 的口令>' node D:/funny/server/scripts/seedAppReviewAccounts.mjs
```

（`NW_REVIEW2_PASSWORD` 不设就沿用 `NW_REVIEW_PASSWORD`。口令用 `sops -d secrets/infra/access.yaml` 查。）

**ASC 两处要改**：「Sign-In Information」仍填主账号；第二账号写进 Notes 的 `DEMO ACCOUNTS` 段（下面那块）。

#### App Review Information → Notes（直接贴；2026-10-14 版，加了 DEMO ACCOUNTS 段）

```
DEMO ACCOUNTS
Account 1 (use in "Sign-In Information"): appstore.review@gamestao.com
Account 2: appstore.review2@gamestao.com (same password as account 1)
Both are regular player accounts (there is only one account type). They are friends,
members of the same family ("Ink Squad") and sect ("Paper Pact"), and already have
private messages, family/sect/world chat, a family announcement and mail.
To test chat and moderation live, sign in with account 1 on one device and account 2
on another: Social tab -> Friends -> AppReview2 -> Chat; Family / Sect / World tabs for
group chat; Mail tab for mail. Report and Block are on every message and player name.

SCREEN RECORDING (physical device, build 19)
https://nivara.gamestao.com/review/app-review-build19.mp4
It shows the Terms of Use (EULA) before login, reporting a message, and blocking a user.

ACCOUNT / SIGN-IN
The first screen is a login screen (Log in / Sign up / Play offline). Please use the demo
account above. "Play offline" reaches only the single-player campaign and cannot test
in-app purchases, PvP, the open world, or chat.

FIRST LAUNCH - gates before the lobby
1. A neutral age-declaration screen (self-declared, no identity verification). Enter any
   adult age to continue.
2. A Terms of Use (EULA) / privacy consent screen. The terms state zero tolerance for
   objectionable content and abusive users. Both links open in Safari.
The login form also states that logging in means agreeing to the Terms of Use.
Then you land on the lobby; the bottom tab bar reaches everything.

USER-GENERATED CONTENT (Guideline 1.2)
- Chat, announcements, mail and friend-request messages are filtered for objectionable
  content.
- Report: tap any chat message, or any player name to open their profile popup ->
  Report -> choose a reason category -> Submit. Also available from mail.
- Block: same popup -> Block -> confirm. The blocked user's messages disappear
  immediately. Unblock from Settings -> "Help" -> Blocked players.
- Every report and block alerts our moderation team in real time. We act within 24 hours
  by removing the content and ejecting the offending user.

IN-APP PURCHASES (Guideline 3.1.1)
- Store tab -> Coins / Packs. All purchases go through StoreKit 2. The native build
  contains no web checkout and no link that steers to one.
- Promo-code redemption has been removed on every platform and the server endpoint no
  longer exists. Future iOS promotions will use App Store Offer Codes.
- Paid random items (loot box) odds: Store tab -> Gacha -> the (i) button at the top
  right of the banner -> full per-rarity draw rates and pity guarantees.

WHERE TO FIND WHAT YOU USUALLY CHECK
- Privacy Policy / Terms of Use (EULA): tap your name at the top of the lobby to open
  Settings -> "Help". Also at https://nivara.gamestao.com/privacy and /terms
- Account deletion (5.1.1(v)): Profile -> Account -> "Delete Account" (red), with a second
  confirmation. 7-day grace period, then permanent.

CONTENT
- Real-time lane-pushing battles (tower defense), a single-player campaign, and a shared
  open-world map. Matches are server-authoritative.
- Player-chosen nicknames are visible to other players. There is 1:1 friend chat and group
  chat inside families/sects. No feed, no sharing or amplification, no discovery.
- Rewarded video ads via AdMob, non-personalized only (npa=1). No ATT prompt, no IDFA
  read.

CONTACT: support@gamestao.com
```

Contact 三格填 Tao Wang / `support@gamestao.com` / 本人电话。

---

### 1.3 年龄分级（Apple 自有问卷）

> **2026-09-08 重写**：Apple 换了问卷与尺度，旧记录的两条勾选与「12+」落点都已失效。
> **全球尺度现在是 4+ / 9+ / 13+ / 16+ / 18+，没有 12+**；新版问卷自 **2026-01-31** 起强制，
> 不填会卡住所有版本提交。下面是逐行答案与依据（每一条都用代码核过，别照旧稿抄）。

**Step 1 — In-App Controls / Capabilities**

| 行 | 答 | 依据 |
|---|---|---|
| Parental Controls | 否 | 包里没有家长监护/消费限额功能（中国区分龄限额仍在 §3.2 未做项里） |
| Age Assurance | **是** | 首启中性年龄声明门，`client/src/ui/dialogs/AgeGateDialog.ts`（2026-09-08 实装，见 [`COMPLIANCE_GLOBAL §3.4`](../../game/COMPLIANCE_GLOBAL.md)）。⚠️ 它是**自我声明**，不是身份核验——若问卷有核验方式的追问，照实答自我声明 |
| Unrestricted Web Access | 否 | 没有内嵌浏览器（无 `@capacitor/browser`），只有隐私政策/用户协议两个**固定** URL 跳系统浏览器（`SettingsScene/panels.ts`、`ConsentDialog.ts`） |
| User-Generated Content | 是 | 玩家自选昵称出现在排行榜/世界地图/对战界面；家族/宗门聊天对成员群发。**少报是危险方向** |
| Social Media | 否 | 没有信息流、没有转发/放大、没有发现机制——只有私聊与组织内群聊 |
| Social Media Disabled for Users Under 13 | 否 | 这是给上一行答「是」的 App 用的减档项，要求调用 Declared Age Range API；我们两者都没有（该行若被自动灰掉就跳过） |
| Messaging and Chat | 是 | 好友私聊 + 家族聊天（`socialsvc/src/family/chat.ts`）+ 宗门聊天（`worldsvc/src/sect/chat.ts`） |
| Advertising | 是 | AdMob 激励视频（`NWBridgeViewController.swift`）；与是否个性化无关 |

**内容类问题**：暴力/性/药物/恐怖等一律**无**。**模拟赌博答「无」**——这一问指赌场式玩法
（老虎机/扑克），答「频繁」会把分级顶到 18+；抽卡走**随机付费道具（loot box）**那一问。

**随机付费道具答「是」**（必答，概率公示页 `GachaScene/odds.ts` 就是 3.1.1 要的那个）。**后果要接受**：
巴西商店被强制 **18+**、澳大利亚 **16+**（15+ 已于 2026-06-18 取消）。

**✅ 2026-09-08 实际填完，问卷算出 13+**（与预期一致）。**Override 选 `Not Applicable`，Age Suitability URL 留空**：
override 到更高档会让商店页面与三处已定口径（§3.4 自我定级 / 三语政策 §9 / 年龄门的 13 岁门槛）互相打架——
商店写 16+ 而门仍放 13 岁进来，等于自己声明的东西自己不执行；而分区的更高分级（巴西 18+、澳大利亚 16+）
是 loot box 声明**自动**带来的，不需要 override。Age Suitability URL 那个字段**尤其不能填 `/home` 或
`/pricing`**——两页都通向 Paddle 网页结账，而 3.1.1 管到 metadata（同 §1.2 营销 URL 那条）。

- 预期落点：全球 **13+**（Messaging and Chat 决定的下限，与 §3.4 的 13+ 自我定级一致），
  巴西 18+、澳大利亚 16+；**EU 侧按 PEGI 16 预期**（[`COMPLIANCE_GLOBAL §6.1`](../../game/COMPLIANCE_GLOBAL.md) 已写明
  含付费随机道具默认 PEGI 16）。不得勾成全年龄/儿童档，见 [`COMPLIANCE_GLOBAL §3.4`](../../game/COMPLIANCE_GLOBAL.md)。

### 1.4 隐私营养标签（Privacy Nutrition Label）

> ✅ **口径已定（2026-09-03）：不跟踪，按下面照填。** 曾经有过一处自相矛盾——本节写着「不做跟踪、免 ATT」，
> 而客户端因为接了 AdMob 激励视频，`Info.plist` 带 `NSUserTrackingUsageDescription`、`AppDelegate.swift`
> 播广告前真的会弹 ATT。已按「不跟踪」这一侧统一：AdMob 改为**只请求非个性化广告**（`npa=1`，
> `nonPersonalizedRequest()`），ATT 请求与 `NSUserTrackingUsageDescription` 双双删除，不再读取 IDFA。
>
> `SKAdNetworkItems`（47 条）**保留**：Apple 自己的 App Privacy 口径把 SKAdNetwork 排除在 tracking 之外
> （聚合层面的安装归因，无用户级标识符，不需要 ATT），AdMob 发布方侧的归因要用它。
> 代价是 eCPM 会低一些，换到的是「标签写的和二进制干的是同一件事」。
> 详见 [`IOS_RELEASE.md §12`](../../game/IOS_RELEASE.md) 与三语隐私政策 §6.3。

> **✅ 2026-09-08 已在 ASC 填写并发布，2026-09-23 补齐两项真实收集项后共 8 个数据类型**（下面「已发布状态」一节）。

按 §0.3 填写：
- **Data Used to Track You**：无（声明不做跨 App 跟踪 → 免 ATT 弹窗）。
- **Data Linked to You**：标识符（设备 ID）、联系信息（邮箱，可选）、用户内容（昵称/私聊）、购买、使用数据（埋点）。
- **Data Not Linked to You**：诊断（如崩溃日志，假名化）。
- 是否加密传输：是；是否可请求删除：是（应用内删除账号）。

#### 1.4b 已发布状态（2026-09-08 首发 6 项，2026-09-23 补齐至 8 项）

**8 项数据类型全部已填并发布**：Email Address（App 功能/关联）、User ID（App 功能/关联）、
Device ID（App 功能 **+ 第三方广告** /关联）、Product Interaction（分析/不关联）、
Crash Data、Performance Data（分析/不关联）、**Purchase History**（App 功能/关联，
代码依据：`commercial/src/db.ts` 的 `orders` `recharges` `ledger` `appleTransactionLinks`
四个集合都以 accountId 为键）、**Other User Content**（App 功能/关联，代码依据：聊天存在服务端，
`socialsvc/src/family/chat.ts:68` 往 `familyMessages` `insertOne`，好友会话走
`friendSvc.getMessages(accountId, convId, before, limit)`，客户端「加载更早的消息」就是它）。
跟踪那一问全部答「否」。
**Privacy Policy URL** `https://nivara.gamestao.com/privacy`；User Privacy Choices URL 可选，留空。

「Data Linked to You」摘要：Identifiers / Contact Info / **Purchases** / **User Content**。

**两处可选加强（AdMob 口径，同日延后）**：`Usage Data → Advertising Data`（第三方广告/不关联/不跟踪）；
给 `Product Interaction` 再加一个 `Third-Party Advertising` 用途——Google 的披露指引写明
「user product interactions … may be used to improve advertising performance」，即使 `npa=1`
曝光与频次控制仍会记录。不加也说得过去（都不涉及跟踪判定），加了更贴近官方口径。

---

### 1.5 合规硬门（上架前必过，见 COMPLIANCE_GLOBAL §8 iOS 专属）
- [x] **生产环境的审核用 demo 账号**（2026-09-08 建好并灌完）—— `appstore.review@gamestao.com`，
      通关第一章已灌、金币故意留 0、PvP 卡组无需灌（那 10 张对所有 elo 开放）。
      `Sign-in required` 必须勾「是」。账号信息与复核方式见 §1.2b「审核账号」
- [x] **支持 URL / 营销 URL 有了专门的页面**（2026-09-08）—— `client/public/web/support.html` → `/support`、
      `about.html` → `/about`，两页零购买面，门禁在 `nativePaymentIsolation.test.ts`。理由见 §1.2
- [ ] 平台 IAP 接入（替换 dev 桩）+ 服务端票据校验 —— **代码侧已完成**（StoreKit 2 桥 + App Store Server API
      验单，fail closed，2026-09-07 A/B 两批，ADR-081/082）；ASC 建 9 个商品已完成。
      **凭据与通知 URL 也已完成（2026-09-07）**：In-App Purchase Key 的四个 `NW_APPLE_IAP_*` / `NW_APPLE_APP_ID`
      已进 VPS，通知 V2 的 URL 生产与沙盒都指向 `https://api.gamestao.com/api/iap/apple/notifications`
      （见 [`IOS_RELEASE.md §12`](../../game/IOS_RELEASE.md)，步骤在 §4.0）。
      **本条唯一还开着的是真机沙盒对账**：5 个币档 + 4 个非币商品各买一次、自动续订演练一次，
      依赖一个带 StoreKit 2 的 TestFlight 构建（见 `IOS_RELEASE.md §12`）
- [x] **原生包内不含网页支付通道**（2026-09-03 审计 + 修复，详见 [`IOS_RELEASE.md §10`](../../game/IOS_RELEASE.md)）：
      `home/pricing/refunds/pay/terms/privacy.html` 六个静态页曾随 `mobile` 构建进入 iOS 包与每个 OTA 包，
      Paddle 结账模块曾编进原生 bundle，桥丢失时 `iapKind()` 曾回落 `paddle`——均已堵上，`nativePaymentIsolation.test.ts` 护住
- [x] **隐私政策补 Apple 支付口径**（2026-09-03）：`privacy.html §3` 已分列 web(Paddle) 与 iOS(Apple)，
      `terms.html §3` 点明两个渠道的销售主体，`refunds.html §0` 写明「App Store 买的找 Apple 退」，三语 `.md` 同步
- [x] 应用内删除账号入口（5.1.1(v)）—— `SettingsScene/panels.ts` 的 `drawAccount()` 在退出登录下方给出红色入口，
      二次确认在 `overlays.ts` 的 `drawDeleteConfirm()`（Track 1 L1-2，登录态可见）
- [x] 抽卡概率公示页（3.1.1）—— `GachaScene/page.ts` 卡池横幅右上角的 ⓘ 入口 → `GachaScene/odds.ts` 概率详情
- [x] 隐私政策 URL 可点（2026-09-04）—— 首启同意弹窗 (`ConsentDialog`) **以及设置页**「法律条款」区两条链接，
      均走 `legalUrl()`：网页相对路径、原生壳绝对 https（`capacitor://` 会被 iOS 静默丢弃）。
      **补设置页入口的原因**：同意弹窗一辈子只出现一次，审核员的设备上早已同意过——在此之前 App 内根本找不到隐私政策。
      门禁 `client/test/ui/settingsLegalLinks.ui.ts`（9 例，含四种视口的几何核对与两种壳下的真实 URL）

---

## 2. Google Play（Android）

### 2.1 图标 / 截图 / 图形
| 素材 | 规格 | 状态 |
|---|---|---|
| 应用图标 | 512×512 PNG（32-bit, alpha） | ✅ `art/store/icons/play_icon_512.png`（与 iOS 同源同底，见 §0.4） |
| 特征图（Feature Graphic） | 1024×500 | ✅ `art/store/icons/play_feature_1024x500.png`（见 §0.4） |
| 手机截图 | 16:9 或 9:16，最少 2 张（建议 4–8），1080p+ | 🟡 初版已出（`art/store/en/*__android_9x16.png`，1080×1920，7 场景） |
| 平板截图（如支持） | 7"/10" 各一组 | 待美术 / 视支持 |
| 宣传视频（可选） | YouTube 链接 | 可选 |

### 2.2 元数据
- 应用名称（≤30）、简短描述（≤80）、完整描述（≤4000）——三语（见 §0.1）。
- 隐私政策 URL：`https://nivara.gamestao.com/privacy`（必填；`/privacy.html` 会 307 到无后缀形式，填无后缀的）。

### 2.3 年龄分级（IARC 问卷）
- 含**随机付费道具（gacha）/ 模拟赌博**：如实勾。
- 含**用户互动 / 可分享内容 / 用户间通信**：是。
- 预期：**Teen / PEGI 12** 档（以问卷为准）。

### 2.4 数据安全表（Data Safety）
按 §0.3 声明：收集项、是否加密传输（是）、是否可请求删除（是）、是否与第三方共享（IAP/分析/广告 SDK，见隐私政策 §5）、是否用于跟踪（否）。

### 2.5 合规硬门（COMPLIANCE_GLOBAL §8 Google Play 专属）
- [ ] Play Billing 接入 + 校验
- [ ] 数据安全表填写（对齐 §0.3）
- [ ] IARC 分级问卷
- [ ] 删除账号入口（Apple 已要求，Play 跟进）

---

## 3. 微信小游戏（中国大陆）

> ⚠️ 中国区受版号/实名/防沉迷约束，**跟版号流程走**，海外测试期不阻断（见 [`COMPLIANCE_CN.md`](../../game/COMPLIANCE_CN.md)）。本节列素材需求；版号相关合规项另由 Track 2 L2-4 实现。

### 3.1 素材规格
| 素材 | 规格 | 状态 |
|---|---|---|
| 小游戏图标 | 192×192 + 圆形版本 | ✅ 素材就绪 `art/logo/derived/logo-512.png`（ADR-027）；**无代码接入点 → 须在微信公众平台后台手动上传** |
| 分享图 | 5:4（建议 500×400） | ✅ `art/store/icons/wechat_share_500x400.png`（中文文案，见 §0.4） |
| 截图 | 按微信后台要求 | 🟡 可从 `art/store/en/` 那批改中文再出（脚本换 locale 即可，见 §0.4） |
| 小游戏名称/简介 | 中文 | 见 §0.1 中文 |

### 3.2 资质 / 合规（中国区硬门，依版号流程）
- [ ] **网络游戏版号（ISBN）**——前置一切（Track 2 L2-4 / 发行方）。
- [ ] 实名认证接入。
- [ ] 未成年人防沉迷限时（时段+时长）。
- [ ] 分龄充值限额（<8 拒付 / 8–16 / 16–18 上限）。
- [ ] 抽卡概率公示页。
- [ ] **健康游戏忠告 + 适龄提示标识**（见 §5）。
- [ ] 微信支付接入（非 Apple/Google IAP）。
- [ ] 隐私政策（中国区版本，含 PIPL 条款）。

### 3.3 分级 / 适龄提示
- 适龄提示标识（8+/12+/16+，依《网络游戏适龄提示》团标，落点待评估，预期 **12+**）。

---

## 4. CrazyGames（Web 聚合平台）

### 4.1 素材规格
| 素材 | 规格 | 状态 |
|---|---|---|
| 封面 · 横版 | **1920×1080**（16:9） | ✅ `art/store/crazygames/cover_landscape_1920x1080.jpg`（2026-09-28，AI 出图，prompt 见 [`crazygames-cover-art-prompts.md`](../crazygames-cover-art-prompts.md)；原图在 `src/`）。旧的 `art/store/icons/crazygames_thumb_1280x720.png` 是战斗截图，不再用于 CG |
| 封面 · 竖版 | **800×1200**（2:3） | ✅ `art/store/crazygames/cover_portrait_800x1200.jpg`（同上） |
| 封面 · 方形 | **800×800**（1:1） | ✅ `art/store/crazygames/cover_square_800x800.jpg`（同上） |
| 预览视频 · 横版 | 1080p 16:9，**15–20 s**，≤ 50 MB | ✅ `art/store/video/crazygames_preview_landscape_1920x1080.mp4`（2026-10-05，1920×1080 60fps，20 s，7.3 MB，无音轨；第 0–1 s 横版封面静帧，后 19 s 为一局 PvP 收尾到「You Win!」） |
| 预览视频 · 竖版 | 1080p 2:3，15–20 s，≤ 50 MB | ✅ `art/store/video/crazygames_preview_portrait_1080x1620.mp4`（2026-10-05，1080×1620 60fps，19.9 s，4.5 MB，无音轨；首帧竖版封面，截止在「You Win!」、不含结算页） |
| 游戏标题/描述 | 英文（见 §0.1 EN） | — |
| 操作说明 | 鼠标/触屏操作说明 | ✅ 见 §4.1b（2026-09-09 拟，逐条对着代码核过） |

> **封面规则**（[docs.crazygames.com/requirements/game-covers](https://docs.crazygames.com/requirements/game-covers/)，2026-09-27 核）：
> 画面上**只许有游戏名**（不写 New / Updated / Play now 之类）；不加边框；不放商店 logo/图标；
> 不用没授权的素材；不糊、不像素化；**不要直接用游戏截图**，要做成风格化的主视觉，游戏名用贴合画风的字体。
> 手机上要一眼看得清，别堆元素。
>
> **视频规则**：无音频；无黑屏、logo、转场、黑边；**看不到鼠标指针**；不写 Play Now、宣传语、App 图标；
> **第一帧就是静态封面**；不要快进（门户自己调速）。内容挑最精彩的对战瞬间、卡牌/兵种、大地图。
> 录制时注意：我们的游戏在桌面浏览器里有系统指针，录屏工具要关掉指针采集，或者用触屏模拟录。
>
> **实际录法（2026-10-05，可复用）**：不用手机录屏，在桌面 Chrome 里对游戏 canvas 直接
> `canvas.captureStream(60)` + `MediaRecorder`（vp9 webm，16 Mbps）。录的是画布本身的分辨率，天然没有指针、
> 状态栏、浏览器边框和音轨。横版：F11 全屏（1280×800 逻辑 × DPR 1.5 → 画布 1920×1200），ffmpeg 上下各裁 60 px。
> 竖版：DevTools 设备工具栏 Responsive 800×1200 + DPR 1.5 → 画布 1200×1800，缩到 1080×1620。
> 后期：封面静帧 1 s 硬切接对战片段，`-an`、x264 CRF 20、`+faststart`。
> 坑：录制中改窗口/视口尺寸会让 webm 中途换分辨率，ffmpeg 的 `tile` 之类滤镜会因此吐不出帧——先按分辨率切段再处理；
> 结尾要截在「You Win!」上，别带进结算页（有玩家昵称和 FIGHT AGAIN 按钮）。原始 webm 不进仓库。

### 4.1b 操作说明文案（2026-09-09）

> **写作口径：只写代码里真有的东西。** 这一条是 2026-09-08 那次教训的直接应用——三语商店文案通篇写着
> 「回合制」写了三个月（见 §0.1 的类型口径修正框），根因是照着印象写、没人对着代码核。所以下面每一条
> 都标了出处，改玩法时**先看这张表还成不成立**。
>
> **本作没有任何键盘操作**（`inputSystem/WebAdapter.ts` 只监听 pointer 与 wheel；全库唯一的 `keydown`
> 在 `platform/web/domTextInput.ts`，那是聊天/改名的隐藏输入框，不是游戏操作）。CrazyGames 的表单里
> 如果有「支持键盘」一栏，**答否**。

**English（提交用）**

```
Mouse or touch — no keyboard needed.

BATTLE
- Drag a card from your hand onto a lane to deploy it, or tap the card to select it and then tap the lane.
- Tap the upgrade button to spend ink on your base.
- Tap the refresh button to discard your hand and draw a new one (costs ink).

WORLD MAP
- Drag to pan. The zoom button cycles through three zoom levels.
- Tap a tile to open its actions.

MENUS
- Tap to select. Drag a list to scroll it; the mouse wheel scrolls too.
```

**逐条出处**（核这份文案时按这张表走，别按印象）

| 文案里的一句 | 代码依据 |
|---|---|
| 拖拽出牌 / 点选再点格两种都行 | `render/GameRenderer/input.ts` 头注释：drag-to-place + tap-select-then-tap-to-place，`DRAG_THRESHOLD = 8`（设计空间像素）区分两者 |
| 升级按钮是**点一下**，不是拖到基地上 | 同上 L131 注释原文：「tap to upgrade immediately, no drag-onto-base needed」 |
| 刷新手牌花墨水 | 同上 L141「spend ink, redraw all cards」；代价 `HAND_REFRESH_COST = 10`（`server/engine/src/config.ts`） |
| 大地图拖动平移 | `scenes/worldmap/WorldMapInput.ts::handleMove` 的 `ctx.dragging` 分支 |
| 缩放是**按钮循环三档**，不是滚轮/双指 | `WorldMapInput/headerButtons.ts:25` — `setZoom(((ctx.zoom % 3) + 1))`；worldmap 下没有任何 wheel 或多指处理 |
| 滚轮能滚列表，但仅浏览器 | `inputSystem/InputManager.ts:94` 注释：「browser only — no WeChat equivalent」 |
| 没有键盘操作 | 全库 `keydown` 只有 `platform/web/domTextInput.ts:44`（隐藏文本输入框） |

⚠️ **这段文案只对 Web/门户成立**：微信包走 `WechatAdapter`（无 wheel），原生壳是纯触屏。别把同一段贴到别的渠道。

### 4.2 合规 / 平台要求（COMPLIANCE_GLOBAL §8 Web 专属）
- [x] **隐私政策 URL 可访问 + 客户端可点**（2026-09-04 修，真机核对过）：同意弹层的两个链接此前是根相对 `/privacy.html`，在门户域名下必然 404；`legalUrl()` 现按「是否跑在自家源上」分叉，CrazyGames 与原生壳一样给绝对 https（`ConsentDialog.ts`）。**这条修的时候顺带挖出一个更大的洞**：分叉依据 `clientPlatformName()` 读的是 `globalThis.TARGET`，而 DefinePlugin 那一行 key 是裸的 `TARGET`，**根本没替换成员表达式**——所以这个函数在任何真实构建里都返回 `'web'`（影响面不止本条，见 [`ANALYTICS_DESIGN §3.3`](../../game/ANALYTICS_DESIGN.md)）。补 key + 真编译探针后，在 crazygames dev 构建里实测：两个链接确实 `window.open('https://nivara.gamestao.com/privacy' | '/terms')`，`GET /bootstrap?platform=crazygames` 也终于报对了平台。⚠️ 仍只有**首启同意弹层**一处入口，设置页没有常驻链接（与 iOS §1.5 同一条欠账）。
- [x] cookie/同意条（若用分析 cookie）+ EU/UK 同意弹层（Track 1 L1-1）：`ConsentDialog` 首启阻塞，**全区玩家都弹**（不按地区分叉），所以门户玩家一定见得到上面那两个链接。⚠️ 门户自己也有一套 GDPR 流程，是否重复需按开发者后台口径确认。
- [x] **支付渠道合规**（2026-09-04 修）：`iapKind()` 早已返回 `null`（金币页/月卡年卡按钮不出现），但**构建产物**里还带着整套 Paddle 网页支付面（`pay/pricing/refunds/home/terms/privacy.html`）+ 编进 bundle 的 Paddle 结账模块——那是要整包上传给门户的东西。现按 iOS 同一套办法堵上：copy 规则与 `paddleCheckout` stub 替换都扩到 `crazygames`。虚拟道具条款见用户协议 §5/§6。
- [x] **广告 SDK 接线**（2026-09-04 修）：①`adStarted` → 广告播放期间整机静音（门户 QA 明确检查这条），四条退出路径（finish/error/throw/超时）都恢复；②`sdkGameLoadingStart()` 此前从未调用（只调了 Stop），现与 `init()` 一起放进构造函数，与 `onLoadingComplete()` 的 Stop 配成一对；③激励视频补上与插屏同款的超时兜底（有了静音之后，卡住的 SDK 会让整个会话哑掉，不只是转圈）。
- [ ] CrazyGames 内容政策逐条核对（外链限制、账号系统、加载时长要求）——需对着开发者后台逐条过。**2026-09-27**：官方公开要求已逐条核过并按 Basic Launch 改完代码（访客直接进游戏、CG 包无账号密码登录、英文回退、SDK v3 加载事件、Basic 无广告自动识别、禁文字选中等），对照表见 [`CRAZYGAMES_LAUNCH.md`](../../game/CRAZYGAMES_LAUNCH.md)；剩下的是后台里的非公开条目。
- [ ] 抽卡概率公示页可达（代码侧已有，`GachaScene/odds.ts`，待冒烟实测）。
- [ ] **四平台冒烟的 CrazyGames 那一列**（[`acceptance-smoke.md §1`](../../game/release/acceptance-smoke.md)）——9 行全空，这条路从没在门户环境里真跑过。

### 4.3 构建与上传配方（2026-09-04 补）

门户**托管我们上传的整包**，因此这个 target 和原生壳属于同一类：包不跑在自家源上。两条推论都已固化进 `webpack.config.js`（`isOffOrigin` / `bakesRemoteBases` 两个谓词，回归测试 [`client/test/crazyGamesPortalIsolation.test.ts`](../../../client/test/crazyGamesPortalIsolation.test.ts) 20 例）：

1. **后端地址必须烘死**。此前 `build:crazygames` 走的是「生产 = 空串 = 同源」这一档，而同源在门户上是 crazygames.com → `net/config.ts` 拿到 null → **整包退化成纯离线**（登录/云存档/PvP/大世界全没了，而且不报错）。现在生产构建默认烘 `https://api.gamestao.com`（五个服务全烘，含 social/auction，绕过 2026-08-02 那条派生端口守卫）。
2. **网页支付面不进包**（见 §4.2 第三条）。

```bash
# 门户上传包（默认已烘生产地址，env 仅在打 staging 包时才需要覆盖）
cd client && NW_BUILD_VERSION=$(git rev-parse --short HEAD) npm run build:crazygames
# → client/dist/ 整个目录打 zip 上传；index.html 里已带门户 SDK 的 <script>
```

- **本地开发照旧**：`npm run start:crazygames` 是 webpack-dev-server，仍指 localhost 那套（`bakesRemoteBases` 只在生产模式对这个 target 生效）。
- **CI 里没有这条流水线**：`.github/workflows/` 只有 `client-deploy.yml`（Cloudflare 的 web 包）。门户是手动上传，暂不建 job；真要建时照 §4.3 这条命令即可。
- 体积参考（2026-09-04 实测）：`dist/` 约 25 MB，主包 2.1 MiB JS。
- **首包实测（2026-09-27）**：生产构建 + 本地静态服务器 + 真 Chrome、全新访客，按 Resource Timing 的解压后字节数算——
  **首帧（同意弹窗）前 5.4 MB，进到新手关 5.6 MB**。门户硬上限 50 MB、进手机首页要求 ≤ 20 MB、Basic 指南建议 20 MB 以内，
  都远没到，不需要为 CG 调整预加载清单。测法注意：浏览器默认只记 250 条资源，要先 `performance.setResourceTimingBufferSize(10000)`，
  否则数字会被截断在约 4 MB（本次第一遍就是这样）。

---

## 5. 健康游戏忠告 / 适龄提示 文案

### 5.1 中国区「健康游戏忠告」（标准文案，启动页/设置页展示）
> 抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。
> 适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。

- 配套展示：实名/防沉迷规则说明、适龄提示标识（预期 12+）、抽卡概率入口。

### 5.2 全球版「健康提示」（轻量，设置页/首启可选展示）

| 语言 | 文案 |
|---|---|
| 中文 | 温馨提示：适度游戏，合理安排时间，注意休息。本游戏含付费随机道具，概率详情见游戏内公示。 |
| English | A friendly reminder: play in moderation, take breaks, and manage your time. This game includes paid random items; see in-game odds disclosure for details. |
| Deutsch | Freundlicher Hinweis: Spielen Sie in Maßen, machen Sie Pausen und teilen Sie Ihre Zeit gut ein. Dieses Spiel enthält kostenpflichtige Zufallsgegenstände; Einzelheiten zur Wahrscheinlichkeit finden Sie in der In-Game-Offenlegung. |

---

## 6. 上架前总核对（汇总）

| 渠道 | 素材就绪 | 分级问卷 | 隐私标签/数据表 | 合规硬门 | 健康忠告 |
|---|---|---|---|---|---|
| iOS | ✅ 图标 + 截图齐（预览视频可选，未做） | ✅ §1.3（13+） | ✅ §1.4（8/8 项，2026-09-23 补齐） | §1.5 | 全球版 §5.2 |
| Google Play | ✅ 图标 + 特征图 + 截图齐 | §2.3 待填 | §2.4 待填 | §2.5 | 全球版 §5.2 |
| 微信小游戏 | ✅ 图标（既有 logo-512）+ 分享图齐；截图仍是英文版，中文版待跑 | §3.3 待评估 | 隐私政策(CN) | §3.2（依版号） | 中国区 §5.1 |
| CrazyGames | ✅ 横版缩略图齐；操作说明文案已拟（§4.1b，2026-09-09） | 平台要求 | 隐私政策 | §4.2 四条已修，剩内容政策核对 + 冒烟 | 全球版 §5.2 |

> **依赖提醒**：图标 / 横幅 / 截图**全部已出且可一键复跑**（§0.4 三个脚本）。剩余美术类缺口只有可选的 App 预览视频；剩余非美术缺口是中文/德文截图（脚本换 locale 即可）与 iPad 横版适配（见 §0.6）。隐私标签答案依赖 §0.3 定稿（已与隐私政策对齐）；中国区整块依赖版号流程（Track 2 L2-4）。
