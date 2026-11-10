# Notebook Wars — 新手引导 / FTUE 设计

> 状态：设计中 · 权威：本文（首次体验**编排流程 + 专属教学关 + 首次功能引导**的单一入口）· 更新：2026-10-10
>
> **2026-10-10：`ch1_lv1` 加了「先造建筑」提示**，见 [§12](#12-战役第一关的先造建筑提示2026-10-10)。
>
> **2026-10-07：第一分钟重做已实现**（CrazyGames 以「整体质量」拒稿，审核员 57 秒就在教学关第二拍关页）。§3 已改写成新版教学关；为什么这样改、当时的取舍见 [§11](#11-v2第一分钟重做2026-10-07已实现)。
>
> **权威边界**：本文拥有 **① 专属教学关 `ch0_tutorial` 的编排/卡点/脚本特效**、**② 首次功能引导（per-feature first-use guide）机制**、**③ 功能开放策略（哪些首启即开、哪些设门槛）**。本文**不**拥有——故事文案（归 [`CAMPAIGN_STORY.md`](CAMPAIGN_STORY.md) / [`../product/world.md`](../product/world.md)）、引擎/波次数据结构（归 `@nw/engine` `campaign/`，见 [`SLG_DESIGN_LOG.md`](SLG_DESIGN_LOG.md) §16.7）、合规弹窗（归 [`COMPLIANCE_GLOBAL.md`](COMPLIANCE_GLOBAL.md) / [`COMPLIANCE_CN.md`](COMPLIANCE_CN.md)，**合规是开机第一步、不属于新手引导**，见 §6）、漏斗埋点字段（归 [`ANALYTICS_DESIGN.md`](ANALYTICS_DESIGN.md)）。

---

## 1. 设计目标

把"陌生玩家第一次打开 → 学会三类卡的操作 → 完成第一场必胜的教学 → 进大厅后该玩什么玩什么"压进一条**短、印象深、永不卡死、永不失败**的动线。北极星 = **教学完成率** 与 **D1 回访**。

**两条铁律**：

1. **教学关永不失败**。教学关 `ch0_tutorial` 用**固定种子 + 全脚本波次**（敌方不是 AI，是 `WaveDirector` 逐 tick 生成，见 §3.4），所有玩家流程完全一致，可设计专门的脚本特效强化印象。永不失败按构造保证（§3.5）。
2. **基调温和、不锁玩家**。教学可跳过、可重看；进大厅后功能不靠里程碑硬锁（仅 SLG 一道软门槛，§4），其余首次使用时弹**可关**的引导，页面常驻"?"再看。和 ADR-009/011「装备失败不碎、断签不惩罚」同一克制风格。

---

## 2. 首启序列（boot → FTUE flow）

```
冷启动
 └─ 【开机·合规层，非新手引导，§6】
 │    ① 年龄声明门（仅首启，neutral age gate）
 │    ② EU/UK 采集同意弹窗（按地区粗判，在任何埋点采集之前）
 │       —— 权威归 COMPLIANCE_GLOBAL，本文只约束「先合规 → 才埋点」的顺序
 │
 └─ 【FTUE 层，本文权威】
      ③ （已撤）首启故事 IntroScene —— 2026-10-07 移出首启，见 §11.7
      ④ 登录门控 resolveEntry（含「单机试玩」入口）          [已有 SA-3]
      ⑤ ★ 教学关 ch0_tutorial（首次必经，可跳过，§3）       [2026-10-07 重做]
      ⑥ 毕业卡 → 直接进 ch1_lv1（首胜 = 作者信 1000 金币）   [§3.6]
      ⑦ 回战役地图（2026-10-14 起不再出故事卡，§16）
      ⑧ 进大厅：功能首启即开 / 首次使用引导（§4）
```

- **④已实现**：SA-3 登录门控。**故事不再放在首启**：所有平台冷启动直接到合规层 + 登录门控，故事压成战役地图首开时的一张卡，完整 7 行版在设置「重看开场故事」里（§11.7）；2026-10-14 起这张卡也删了，故事只剩设置里的重看入口（§16）。
- **⑤**：不复用 `ch1_lv1`，用**专属教学关**（`ch1_lv1` 是正常 survive 关、会失败、波次为平衡服务，承载不了「卡点教学 + 必胜 + 脚本特效」）。完成/跳过后写 `flags.tutorial_done`，再进不弹；设置/帮助里「重看教学」可再进一次。
- **⑥**：新账号毕业后一键进 `ch1_lv1`，不经大厅（大厅主按钮是天梯，新号首局约 50 秒输掉）。重看教学 / 已通关过的账号毕业后回大厅。
- **教学关不计入战役章节进度**：它是独立 id `ch0_tutorial`，不占 ch1 的关卡序号，不影响 `progress`、星数、SLG 解锁判定（§4）。

---

## 3. 专属教学关 `ch0_tutorial`

> **2026-10-07 重做后的版本**。旧版（O1–O7 七张讲解卡 + 动手三拍 + 自由发挥）的问题和数据见 §11.1；本节只写现行设计。
>
> **设计前提**：假定玩家没玩过 lane defense，也**不读字**。所以能用画面说的不用字，任一时刻屏幕上最多一条指令，全程没有「下一步」按钮（验收标准见 §11.2）。

### 3.1 流程

战斗从第 0 tick 就是活的。三拍都是「先动后停」：引擎跑到这一拍的 `setupTick`（这一拍的敌人已经出生、走了一小段），冻结，出一行指令，等玩家把引导卡拖到目标上；放行后引擎接着跑，下一拍的敌人在这一拍的反应还没演完时就到场，拍与拍之间没有空等。

| 引擎 tick（≈秒） | 阶段 | 画面 | 文字（en） |
|---|---|---|---|
| 0 → 45（0–1.5 s） | 开场 | 第 4 道一个红兵朝我方走；两边基地上浮 `YOU`（蓝）/ `ENEMY`（红），2.6 s 起淡出 | — |
| 45 冻结 | Beat 1 | 第 4 道整道高亮；步兵卡外框呼吸，其它手牌压暗；幽灵卡立刻开始示范（§19） | **Stop it!** Drag this card onto the glowing lane. |
| 放兵后 | 反应 | 两个蓝兵迎上去，约 tick 125 打掉红兵 | *Troops march forward.*（2 s 淡出） |
| 140 冻结 | Beat 2 | 第 7 道 3 个红兵压下来；第 7 道建筑格高亮；箭塔卡呼吸 | **More coming!** Drop the tower on the glowing spot. |
| 放塔后 | 反应 | 箭塔一箭一个 | *Towers hold a lane.* |
| 268 冻结 | Beat 3 | 第 2、3 道 4 个红兵挤成 2×2；敌团上脉冲圈；陨石卡呼吸 | **Meteor!** Drop it on the crowd. |
| 放陨石后 | 反应 | 陨石特效 + 0.35 s 震屏，4 个全倒 | — |
| 场上清空 +0.5 s | 毕业 | HUD 的 WIN 印章 + 胜利音效，0.5 s 后毕业卡弹出（§3.6） | **You win!** Protect your notebook. Break theirs. |

熟练玩家整段引擎时间约 9 s（浏览器实测：进关到 WIN，关内计时器显示 0:09）。

**原 O1–O7 讲的东西去哪了**：O1–O3 我方/敌方/基地/颜色 → `YOU`/`ENEMY` 标签 + 单位本身的颜色；O4 行进方向 → 直接看红兵走过来、蓝兵走出去；O5 车道 → 亮起的那条道；O6 胜负 → 毕业卡那一句；O7 墨与手牌 → 教学关墨给得足、碰不到，不在教学里讲（实战里第一次墨不够时的情境提示是待办，见 §9）。

### 3.2 玩家不动或做错时：分级示范，不代打

| 情况 | 反应 |
|---|---|
| 冻结的第 0 s | 引导卡外框呼吸 + 目标高亮 + 一行指令；其它手牌压暗（§19） |
| Beat 1 第 0 s（§19，原 2 s）、Beat 2 第 2 s、Beat 3 第 4 s 仍没碰牌 | **幽灵卡**：引导卡的拖拽残影（放大 1.4 倍）带一个蓝色指尖，从手牌槽滑到目标（1.2 s），停 0.6 s，循环；玩家一按住任意手牌就停 |
| 拖错卡、或放到离目标太远的地方 | 卡弹回（无效音效），**立刻**开始播幽灵卡，不等计时 |
| 放到目标附近 | 吸附到目标：兵/塔把引导卡放在棋盘任意位置都算对，吸到目标道（塔 §17.9，兵 §19）；Beat 1 里没选牌直接点亮起的那条道，也等于放了引导卡（§19）；陨石在最佳 2×2 落点 ±2 格内算对，落点改成那个最佳 2×2 |

判断「对的卡」按**卡牌 id**，不按卡牌类型——兵营也是建筑、加速也是法术，按类型会把它们放过去（旧版就有这个 bug，浏览器里拖兵营能过第二拍）。

**不在空闲时替玩家出牌**：教学要教的就是「拖」；替他放了，下一拍他还是不会。挂机的人看到的是游戏自己在打，像宣传片。审核员的数据也说明问题不是不会操作（Beat 1 不到 3 s 就放下了），是不想读字。

### 3.3 关卡数据

`server/engine/src/campaign/levels/ch0_tutorial.json`，与其它关卡同 schema：

```jsonc
{
  "startInk": 60, "inkRegenMult": 2,          // 墨给足，三张引导卡都出得起
  "enemyScale": { "hp": 0.065, "damage": 1 }, // 红兵（max，190 HP + 2 甲）缩到约 12 HP：一次步兵交锋、一支箭就倒
  "board": { "laneLength": { "2": 8, "3": 8, "4": 10, "7": 13 } }, // 这几道的敌人从棋盘中段出生
  "waves": { "entries": [
    { "atTick": 2,   "unitType": "max", "col": 4, "count": 1 },
    { "atTick": 100, "unitType": "max", "col": 7, "count": 3, "spacingTicks": 20 },
    { "atTick": 230, "unitType": "max", "col": 2, "count": 2, "spacingTicks": 30 },
    { "atTick": 230, "unitType": "max", "col": 3, "count": 2, "spacingTicks": 30 }
  ] }
}
```

这几组数是用无头引擎逐 tick 跑出来定的：

- **敌人每秒只走约 1 格**，满长车道 16 格要走 15 s。旧版红兵在第 16 行出生，第一拍的反应要 7 s 以上，箭塔要等敌人走到第 2 行才够得着。`laneLength` 让这几条道的敌人从中段出生；被截掉的格子画一层很淡的铅笔灰。
- **红兵太硬**：`max` 是 190 HP + 2 甲的坦克兵，箭塔 15 伤 / 1.5 s，打完旧版那 3 个要将近一分钟——旧版全靠基地夹血撑着，玩家看到的是「放了塔也挡不住」。`enemyScale.hp` 0.065 后，一支箭一个。
- **陨石只打 2×2**（`SpellSystem.castMeteor`）：旧版 5 个红兵排成一列，最多砸中 2 个，文案却说「漂亮」。现在 4 个分两道、各 2 个，冻结时正好挤在一个 2×2 里，导演再把落点吸附到覆盖最多敌人的那个 2×2。

`TutorialDrawPolicy` 不变：前三抽确定地给 `infantry_1 → tower_1 → meteor_1`，之后只从其余卡里抽。旧版阶段 C 用的 `enterFreePlay()` 已删除（没有调用方了）。

### 3.4 教学导演（`TutorialDirector`）

- **位置**：`client/src/render/TutorialDirector.ts`（状态机）+ `TutorialDirector/`（`beats.ts` 三拍数据与计时常量、`geometry.ts` 目标点与陨石落点、`panels.ts` 指令条/基地标签/Skip/毕业卡、`types.ts`）。纯表现层：读同步态、控引擎时钟、画 UI，不改战斗状态（唯一例外是 §3.5 的基地夹血）。对出牌只做一件事：把引导卡的落点吸附到目标上，然后照常发 `play_card`，回放与裁判不受影响。
- **接线**：`goTutorial`（`campaignRoster.ts`）把 `TutorialConfig`（毕业按钮文案、奖励预告、`onStep`/`onBeatDone` 埋点回调）经 `GameSceneOptions.tutorial` → `GameRenderer` → `GameRendererCore` 交给导演。`GameRenderer/input.ts` 在落牌时问 `allowCardPlay(cardId, col, row)`，按住/拖动手牌时报 `setHoldingCard`，拖拽结束清掉棋盘高亮时报 `markHighlightDirty`（导演下一帧把目标重新点亮——拖拽和导演的高亮画在同一层）。
- **版面**（§11.5）：指令条在「棋盘顶部」和「手牌正上方」两个位置里，选压住目标、引导卡、Skip 最少的那个。字号按实际显示 ≥ 14 CSS px 算（标题 ≥ 18 px），用 `bake.currentDesignScale()` 反推设计像素——FS 表的地板有上限，在手机上托不到 14 px。Skip 按文字大小画在右上角、贴边；教学关里 HUD 自己的「退出关卡」按钮隐藏（两个退出原本叠在同一个角）。不再用全屏暗化。

### 3.5 永不失败（never-fail）

1. **按构造**：每拍的敌人都弱到一碰就倒，而且走向玩家刚布防的那条道；冻结期间零威胁。
2. **兜底**：导演每帧把 `bottomPlayer.baseHp` 夹在 ≥ 1；毕业前 `GameRenderer` 吞掉引擎的 `game_over/game_draw`，终局只由导演决定。

### 3.6 毕业

- 陨石放行后，等场上敌人清空（最多 2 s）再停 0.5 s → `forceVictory()`：HUD 的 WIN 印章 + 结算音效，**不**自动退场。
- 再 0.5 s 毕业卡以「盖章」的弹性动画弹出：一句目标（*Protect your notebook. Break theirs.*）、一行奖励预告、一个按钮。按钮之外的点击都吃掉，避免误触跳过这一刻。
- **CG 包、非 EU 地区、还没告知过统计的玩家**：按钮下面多一行 ≥14 CSS px 的小字「我们会收集游玩数据用于改进游戏，可随时在设置里关闭」。卡弹出那一刻才放行同意前缓冲里的埋点——「先告知再上传」（COMPLIANCE_GLOBAL §3.3b）。EU 玩家不加这行：他们在大厅被问。
- **新账号**（没写过 `tutorial_done`、`progress.cleared` 为空）：预告「First win: +1,000 coins」，按钮 **Next battle »**，一键进 `ch1_lv1`（记 `level_attempt`、扣入场体力，体力不够就退回准备页）。这 1000 金币就是服务器在首次通关时寄出的作者信（§5.1），数值读同一个常量 `@nw/shared/onboarding` 的 `WELCOME_MAIL_COINS`，不新开金币口子。**2026-10-12 起**按钮底部有一条进度条，4 s（卡上带统计说明小字时 6 s）后自己按下（§13.2）。
- **重看教学 / 已通关的账号**：不预告，按钮 **Continue**，回大厅；不自动继续。
- Skip（写 `tutorial_done`）：新账号**直接进 `ch1_lv1`**（2026-10-12 起，§13.2 C），其它情况回大厅。

---

## 4. 大厅功能开放策略（取代旧「里程碑灰显解锁」）

**总原则：默认全开放 + 首次使用引导，仅 SLG 一道软门槛。** 不再有"通 X 关解锁社交/排位"的灰显格子。

| 功能 | 开放时机 | 首次引导 |
|---|---|---|
| 战役关卡 | **首启即开** | 教学关本身即引导 |
| PvP 匹配 | **首启即开**（新号可直接匹配开打） | 首次进匹配弹引导 |
| 商店 / 盲盒 | **首启即开** | 首次进店弹引导 |
| 社交（好友/私聊/邮件） | **首启即开** | 首次进社交弹引导 |
| 拍卖行 / 养成 / 装备 / 战令 / 赛季 / 成就 | **首启即开** | 各自首次进入弹引导 |
| **SLG 大世界** | **通关第一章（ch1 全清）后解锁** | 解锁后首次进入弹引导 |

- **唯一门槛 = SLG**：理由——SLG 是最重、最吃理解的系统，新号直接进会迷路/被劝退；先让玩家在战役里建立基础认知。门槛判定 = `progress` 中 ch1 是否全清（与教学关 `ch0_tutorial` 无关，教学不计进度）。
- **未解锁的 SLG 入口**：灰显 + 「通关第一章解锁」气泡（全局唯一一处这种气泡）。
- **门控数据单一来源**：解锁阈值集中一处常量（建议客户端 `onboarding.ts`），客户端据 `progress` 判定 SLG 灰显/点亮。
- 与 SA-4「offline 模式社交/联机入口路由到登录」**叠加**：先过登录门，再谈功能引导。

### 4.1 首次功能引导（per-feature first-use guide）

- **触发**：每个功能页首次打开时，弹一段**可关**的引导覆盖层（1–N 步，简短）。
- **持久化**：`SaveData.flags.featSeen.<featureId>`（如 `featSeen.match`、`featSeen.shop`、`featSeen.social`、`featSeen.auction`、`featSeen.slg`…）。看过/关掉后不再自动弹。
- **再看入口**：**每个功能页自己挂一个「?」按钮**（不做集中列表），点击重开该页引导。
- **形式**：与教学关一致的轻提示风格（聚光灯/卡片），可随时关闭；不阻断玩家用功能。
- **i18n**：`guide.<featureId>.*` 全语种。

### 4.2 SLG 开局多步引导链

大世界的 §4.1 首次引导（大厅入口那张 `guide.world` 说明卡）只覆盖"点开大世界前"这一刻——2026-08-12 用户反馈：新玩家进了大世界，连自己的主城在哪、要点哪里都不知道。§4.1 的机制（一次性整屏卡片，无地图内高亮）解决不了"在地图上找不到具体点哪"这类空间性问题，因此在其基础上加一条**进图之后**的多步引导链，专门覆盖开局前几步操作：找到主城 → 建造 → 返回 → 占地。

| 步骤 | 触发条件 | 高亮目标 | 完成条件 | 持久化 key |
|---|---|---|---|---|
| step1 | 进入大世界、`me.mainBaseTile` 已知且未见过 | 主城 3×3 footprint（随镜头 pan/zoom 跟随） | 点击主城，或点气泡的跳过 | `guide.world.step1` |
| step2 | 进入 CityScene、step1 已完成且未见过 | 建筑格子网格第一张卡 | 点击任意建筑格/训练格，或跳过 | `guide.world.step2` |
| step3 | step2 已完成且未见过 | 页面头部"返回"按钮 | 点击返回，或跳过 | `guide.world.step3` |
| step4 | 回到大世界、step3 已完成且未见过 | 无固定目标（占地目标因人而异）→ 底部纯文字提示卡，"知道了"按钮 | 点"知道了" | `guide.world.step4` |

- **形式**：呼吸描边高亮环 + 小气泡（自动上/下避让，带跳过角标），画法参考战斗教学关 `TutorialDirector` 的卡片/呼吸环技巧，但重写成独立轻量组件 `client/src/render/GuideOverlay.ts`（不复用 `TutorialDirector` 本体——那是战斗专属，且会拦截全部输入）。**不拦截输入**：高亮只是视觉提示，玩家仍可随时点地图上任何东西，完全符合 §4.1 "轻提示…不阻断玩家用功能" 的既定原则；每步也都能跳过。
- **持久化**：四个 key 都是普通 `SaveData.flags` 布尔值（`guide.world.step{1..4}`），复用 `SaveManager.getFlag/setFlag` 现有通道，**未改 `SaveData` schema、未改服务端**。
- **与 §4.1 的关系**：两层独立生效——大厅入口卡片（`guide.world.title/body`，文案已改为提到"点击你的主城"）先给一句话预期，进图后这条链再给具体的空间指引；互不依赖，任一层被跳过不影响另一层。
- **接线要点**：WorldMapScene 侧（step1/step4）状态挂在 `WorldMapContext.guideStep` + 每帧在 `WorldMapRendererLifecycle.update()` 里现算主城屏幕坐标；CityScene 侧（step2/step3）因为 `render()` 每次全量 `tearDownChildren` 重建，引导层挂在一个从不被清空的独立 sibling container（`CityScene.ts` 构造函数里 `guide.root` 单独 addChild，不进 `core.container`）。

---

## 5. 首胜 / 回访钩子（与 RETENTION 对齐）

教学关毕业即首胜，要埋下"明天回来"的理由，但**不新增金币龙头**（ADR-011）：

- 教学关首胜即时奖励（一次性，软通货为主）。
- 首胜后**引出每日签到 / 每日任务入口**（机制权威归 [`RETENTION_DESIGN.md`](RETENTION_DESIGN.md)），让玩家看到"明天有东西拿"。
- D0 结束温和提示「去打第一章 / 明日签到」，不强推。

### 5.1 作者欢迎邮件（打破第四面墙，一次性）

- **触发**：玩家生涯**首次真正通关一关**（`progress.cleared` 从空到非空，即 `pveClear` 结算前 `cur.progress.cleared.length === 0`）。教学关 `ch0_tutorial` 不计入 `progress`（§2），所以对正常 FTUE 路径而言，这封信会在**教学关之后、通关 `ch1_lv1` 时**首次触发，不是教学关本身。
- **内容与身份**：以真实作者「涛」的第一人称写一封短信——感谢玩家体验《Notebook Wars》、探索这个故事，欢迎任何反馈与交流，可回邮箱 `tao@gamestao.com`，也可以在大厅「反馈」页面留言（两条渠道并列给出，方便玩家挑顺手的用）。这封信是**打破第四面墙**的手法（呼应世界观：叙事里「涛」本身也是这个游戏的作者，见 [`../product/world.md`](../product/world.md) 尾声），不与战役剧情文案（[`CAMPAIGN_STORY.md`](CAMPAIGN_STORY.md)）混同——邮件文案权威在本节，不进 CAMPAIGN_STORY。
- **机制**：复用现有系统邮件通道（[`SOCIAL_SVC_DESIGN.md`](SOCIAL_SVC_DESIGN.md) §3.3），走 metaserver 内部 `insertSystemMail` 直调（同进程，不经 HTTP），dispatchKey 固定 `welcome.author`（`${dispatchKey}:${accountId}` 幂等，客户端重试/多端不会重复发信）。**最佳努力（best-effort）**：发信失败只记日志，不阻塞关卡结算响应，也不影响材料/卡牌/成就等正常发奖。
- **附件**：金币 ×1000（一次性 faucet，数字见 [`ECONOMY_BALANCE.md`](ECONOMY_BALANCE.md) §2.4 同级别一次性奖励口径），`expireDays: 30`（超时未领与其它系统邮件一致过期）。
- **与反馈入口解耦**：这封信与「游戏内反馈入口」（[`UI_DESIGN.md`](UI_DESIGN.md) 大厅入口一节）在**触发机制**上是两件独立的事——反馈入口常驻可用，不依赖玩家是否读过/领取过这封信；但信的**文案**里会顺带指路到反馈页面，作为邮箱之外的备选联系渠道。
- **i18n key**：`mail.welcome.author.subject` / `mail.welcome.author.body`，全语种（zh/en/de）。
- **测试覆盖**（用户要求"全部加测试"后追加，2026-08-05）：`test/pve.e2e.test.ts` 原有首触发+幂等去重+`mail_new` 推送一例；新增一例覆盖 best-effort 路径本身——`socialsvc.insertSystemMail` 抛异常（`ThrowingSocialsvc`）时结算仍正常返回材料奖励+写入 `progress.cleared`，不被邮件失败连坐（断言时特意让 `gateway.available=false`，避免撞上 L1 spot-check 对"生涯首次通关"必定触发复核的既有规则，见 `PVE_INTEGRITY_PLAN.md`/`pveRewards.ts shouldSpotCheck`）。

---

## 6. 合规挂钩（开机第一步，**不属于新手引导**）

> 关键修订：年龄门 / 采集同意是**冷启动后、进入任何 FTUE 之前**的强制开机步骤，权威归 [`COMPLIANCE_GLOBAL.md`](COMPLIANCE_GLOBAL.md) / [`COMPLIANCE_CN.md`](COMPLIANCE_CN.md)。本文只约束它与 FTUE 的**先后顺序**，不拥有其内容。

1. **年龄声明门**：首启、neutral age gate（不诱导），结果影响分级/COPPA。
2. **EU/UK 采集同意**：按地区粗判，**在任何埋点采集之前**弹。
3. 年龄门 + 同意状态持久化进 `flags`，不重复弹。

> 顺序铁律：**合规（年龄/同意）→ 才开始埋点采集 → 才进教学关**。否则首启漏斗事件本身就违规。教学可跳过、合规不可跳过——两类门要明确区分。
>
> **CrazyGames 例外（2026-10-07）**：门户要求「进来就玩，最多点一下」，并建议隐私/条款做成不挡人的通知。所以 CG 包**开机不设门**：年龄门不弹（门户本身限 13+，与我们的 `MIN_AGE_YEARS` 相同），条款改成大厅里的一条通知，分析同意在需要选择的地区改成不挡人的询问，回答之前事件只留在内存里。顺序铁律仍然成立——没同意之前没有任何带身份的事件离开设备。权威见 [`COMPLIANCE_GLOBAL.md` §3.3a](COMPLIANCE_GLOBAL.md)。

---

## 7. 漏斗埋点（字段权威归 ANALYTICS）

每个关键节点打点，用于诊断流失。**事件字段定义归 [`ANALYTICS_DESIGN.md`](ANALYTICS_DESIGN.md)**，本文只列**该埋哪些节点**：

`首启 → 合规通过（年龄/同意）→ intro 完成/跳过 → 登录方式（试玩/匿名/正式）→ 教学关开始 → 教学各 beat 完成/卡住时长/跳过 → 教学毕业（首胜）→ 首胜领奖 → 各功能首次引导 弹出/关闭/再看 → 次日回访`。

> 采集受 §6 同意门控；EU/UK 未同意则不采上述行为事件。教学**逐 beat 的完成率与卡住时长**是迭代脚本的核心数据。

> **逐节点核实（design-doc-audit-2026-07，对照代码）**：
> - ✅ **首启/合规通过**：`session_start`（标准）、`gdpr_consent`（`createAppCore.ts`）。
> - ❌（2026-10-14 随故事卡删除，§16）~~**intro 完成/跳过**~~：`intro_complete`/`intro_skip`（`app/nav/auth.ts` `goIntro()` 的 `onFinish(skipped)`），100% 采样，已纳入 `ANALYTICS_DESIGN.md` §9.6 `ONBOARDING_STEPS` 的 `intro_seen` 步骤——**本行此前记「`IntroScene.ts` 无埋点」已补齐（同一批次修复）**。
> - ❌ **登录方式（试玩/匿名/正式）**：未找到区分登录方式的专属事件；`login_gate_hit` 只在已登录会话触发游客态跳转时打点（`nav/social.ts`/`nav/world.ts`），不是登录方式选择本身。优先级较低，暂不强制。
> - ✅ **教学关开始/教学各 beat/教学毕业**：`tutorial_start`/`tutorial_step`（`step_key`=`beat_unit`/`beat_building`/`beat_spell`/`graduate`，2026-10-07 前还有 `orientation_1..7`/`freeplay`）/`tutorial_beat_done`（每拍的空闲时长、是否放过幽灵卡、拖错次数）/`tutorial_complete`/`tutorial_skip` 全部已接（A9-9，`TutorialDirector.ts`→`GameRenderer`→`game.ts#goTutorial()`），100% 采样，`GET /internal/query?type=tutorial_funnel` 可查——**此前 §8/§9 把这条记成"待补"是过期记录，已订正**。
> - 🟡 **首胜领奖**：无独立事件，靠 `tutorial_complete`（毕业=首胜）代打，够用但没有单独区分"完成教学"与"实际领到奖励"两个时刻。
> - 🟡 **各功能首次引导 弹出/关闭/再看**：`feature_guide_shown`/`feature_guide_closed{feature}` 已接（`LobbyScene/overlays.ts`+`app/nav/lobby.ts` 的 `withGuide`），100% 采样，`GET /internal/query?type=feature_guide_funnel` 可查。**「再看」`feature_guide_replay` 事件名/采样已预留，但客户端尚无调用点**——见 §8/§10「各子页内「?」按钮未逐页接」，仍是独立待办。
> - ✅ **次日回访**：`session_start` 时间序列做 D1 cohort（`ANALYTICS_DESIGN.md` §9.5），不需要专属事件。
>
> intro 完成/跳过 + 功能首次引导弹出/关闭两处事件已补齐（design-doc-audit-2026-07 后续跟进，见 `ANALYTICS_DESIGN.md` §12.5）；「再看」事件与登录方式节点仍待后续接入（登录方式优先级较低，暂不强制）。

---

## 8. 实现挂钩与缺口

| 项 | 现状 |
|---|---|
| 开场故事 | ✅ 2026-10-07 移出首启（§11.7）；2026-10-14 起战役地图首开的故事卡也删除，只留设置「重看开场故事」（§16） |
| 登录门控 + 单机试玩 | ✅ 已有（SA-3） |
| 关卡数据结构 / WaveDirector（脚本波次、固定种子） | ✅ 已有（`@nw/engine campaign/`），教学关复用，无需改 schema |
| **教学关 `ch0_tutorial` JSON**（满 loadout） | ✅ 已建。`server/engine/src/campaign/levels/ch0_tutorial.json`（2026-09-26 前在 `client/src/game/campaign/levels/`），仅入 `CAMPAIGN_LEVELS` 不入 `CAMPAIGN_LEVEL_ORDER`（不计进度） |
| **TutorialDirector（三拍先动后停 + 幽灵卡示范 + 拖错反馈 + 落点吸附 + 毕业卡）** | ✅ 2026-10-07 重做（§3.4）。`client/src/render/TutorialDirector.ts` + `TutorialDirector/` |
| **TutorialDrawPolicy（保证引导卡按拍到手，确定性纯引擎）** | ✅ 已建。`@nw/engine Card.ts`，`GameEngine` 据 `id===ch0_tutorial` 注入（`enterFreePlay()` 随阶段 C 一起删了） |
| `flags.tutorial_done` + 「重看教学」 | ✅ 已加。`tutorial_done` 门控；设置「帮助 → 重看新手教学」重跑。**`SaveData.flags.tutorial_step` 精确到拍的断点续教未做**（三拍做完后离开的已有两档续教 `tutorial_beats_done`，见 §17.7；另见 §10——⚠️ 与下面「FTUE 漏斗埋点」行提到的 `tutorial_step` **同名不同物**：这里指存档断点续教字段，未建；那里指 analyticsvc 的 `tutorial_step` 埋点事件，已建，两者互不影响，勿混淆） |
| 教学关永不失败兜底（基地不可破） | ✅ 已建。导演每 tick 夹 `baseHp≥1` + GameRenderer 未毕业时吞 `game_over/game_draw`（导演独占终局） |
| SLG 软门槛（通 ch1 解锁）+ 灰显气泡 | ✅ 已接。`progress.isFirstChapterCleared` + 大厅 `worldLocked` 灰显 + `showInfoToast`「通关第一章解锁」 |
| **首次功能引导机制（`flags.featSeen.*`）** | ✅ 机制已建。`SaveManager.featSeen/markFeatSeen` + 大厅 `showFeatureGuide` + `withGuide`（match/shop/social/cards/daily/world）+ `guide.*` 全语种 + `feature_guide_shown/closed` 埋点（design-doc-audit-2026-07 补齐，见 §7）。**各子页内「?」按钮未逐页接**（见 §10），因此 `feature_guide_replay` 事件暂无调用点 |
| **SLG 开局多步引导链（§4.2，2026-08-12）** | ✅ 已建。新组件 `client/src/render/GuideOverlay.ts`（呼吸高亮环+气泡，不拦截输入）+ `guide.world.step{1..4}` flags + WorldMapScene/CityScene 接线；无独立埋点（复用已有 `feature_guide_*`/`screen_view` 口径即可回答"引导链有没有被看到"，未单独加 per-step 埋点，若后续要看逐步流失率再补） |
| 首胜奖励 + 签到入口引出 | ✅ 毕业卡预告「首胜 +1000」并一键进 `ch1_lv1`（§3.6），金币是既有作者信；签到由大厅红点承载 |
| 年龄门 + EU/UK 同意弹窗 | ✅ 已建（合规，归 COMPLIANCE，开机层）：年龄 + 同意 + 使用条款合成一屏 `EntryGateDialog`，`createAppCore.ts` `gateConsent` 驱动。第一屏的体验问题见 §11.8 |
| **作者欢迎邮件**（首次真正通关+1000金币，§5.1） | ✅ 已建（`server/metaserver/src/service/pve.ts` `pveClear`，e2e `test/pve.e2e.test.ts`） |
| FTUE 漏斗埋点 | ✅ 已接（design-doc-audit-2026-07 核实：本行与 §9 待办条目此前是过期记录——A9-9 早已落地逐 beat 埋点 `tutorial_step`，`step_key` 覆盖 `tutorial_start→beat_unit→beat_building→beat_spell→graduate→tutorial_complete`（2026-10-07 起；`orientation_*`/`freeplay` 退役），`TutorialDirector.ts`→`GameRenderer`→`game.ts#goTutorial()`→`analytics.track()`；100% 采样，`GET /internal/query?type=tutorial_funnel` 可查逐步转化率，字段权威见 `ANALYTICS_DESIGN.md` §9.9/§9.6。仅剩 §7 提到的「登录方式/首次功能引导 弹出关闭再看/次日回访」几个漏斗节点是否全部接齐未逐项复核，非本次审计范围） |

---

## 9. 待办（开发顺序）

1. ✅ **教学关 `ch0_tutorial.json`** + **TutorialDirector** + **TutorialDrawPolicy** + `flags.tutorial_done` + 跳过/重看。2026-10-07 按 §11 重做成三拍先动后停 + 幽灵卡 + 毕业卡（§3）。
2. ✅ **首次功能引导机制**：`flags.featSeen.*` + `guide.*` i18n（各子页内「?」按钮待逐页接，§10）。
3. ✅ **SLG 软门槛**：解锁阈值（`isFirstChapterCleared`）+ 大厅 SLG 入口灰显气泡（通 ch1 点亮）。
4. **首胜钩子**：
   - ✅ **结算页「明天回来」预览**（2026-09-23，RETENTION_LAUNCH_PLAN.md §3.3）：`ResultScene` 在「赢 + 本月签到还一天没领」时画一行签到奖励预览（图标+数量+「Day N 签到」文案），复用既有 `CHECKIN_REWARDS`/`RetentionView`，不新增经济。**范围收窄**：不是字面意义的「教学毕业」——`goTutorial` 的胜利分支直接进大厅、从不经过 `ResultScene`（见 `campaignRoster.ts` `onGameEnd`），真正的「首个真实结算页」是新手打完 `ch1_lv1` 之后。用「本月还没签到过」这个更宽松、更健壮的信号代替「字面上的第一场胜利」，覆盖新手无论先玩哪个模式赢下第一局的情况，也避免为了精确定位"首胜"去改教学关的导航（风险更大、收益不明显）。
   - ✅ 教学毕业本身（2026-10-07）：毕业卡预告首胜作者信 1000 金币，一键进 `ch1_lv1`（§3.6）。
5. **合规开机层**（年龄门 + EU/UK 同意，与 COMPLIANCE 联动，海外测试前必须）。
6. ~~FTUE 漏斗埋点接入~~ ✅ 已完成（`tutorial_start/complete/skip` + 逐 beat `tutorial_step` 全部已埋，见 §8「FTUE 漏斗埋点」行——design-doc-audit-2026-07 核实此条目此前是过期记录）。
7. 依教学完成率与 D1 数据迭代 beat 脚本与提示文案。数据：`tutorial_step` 逐拍漏斗 + `tutorial_beat_done`（空闲时长/幽灵卡/拖错）+ 未同意玩家的匿名逐拍计数（ANALYTICS_DESIGN §3.6d）。
9. ✅ **墨不够的情境提示**（原 O7 的内容，§3.1；2026-10-07 实现）。实战里玩家第一次按到墨不够的牌（拖或点选都算）时，在手牌上方弹一个深色气泡「Not enough ink yet — it refills over time.」，停 3 秒、最后 0.5 秒淡出，不暂停战斗。只弹一次：存档 flag `hint.ink`（`appConstants.ts` 的 `inkHintGate` 第一次 `claim()` 时写入并放行，之后一律拒绝）。PvE（vs AI、战役）和联机对局都接了，教学关里不弹，因为教学关有自己的引导。实现见 `render/GameRenderer/inkHint.ts`、`GameRenderer/input.ts` `rejectPlay`，测试见 `test/ui/reviewAuditFixes.ui.ts`。
8. ✅ **SLG 开局多步引导链**（§4.2，2026-08-12，用户反馈"进大世界不知道点主城"后新增）：主城→建造→返回→占地四步高亮，`GuideOverlay` 组件 + `guide.world.step{1..4}` flags。

---

## 10. 实现记录（2026-06-27）

> 下面是 v1 教学关的实现记录。导演时钟模型、阶段 A/C、`enterFreePlay()` 已被 2026-10-07 的重做取代（§3、§11），保留作历史。

落地 §9 第 1–3 项 + 部分 4/6。关键实现决策与对设计的偏离：

- **引擎注入方式**：不改 level JSON schema。`GameEngine` 据 `config.level.id === TUTORIAL_LEVEL_ID('ch0_tutorial')` 注入 `TutorialDrawPolicy`；常量在 `@nw/engine campaign/tutorial.ts`（引擎/客户端单一来源）。
- **TutorialDrawPolicy**：前 3 抽确定性返回 `infantry_1→tower_1→meteor_1`（开局手牌即含三张引导卡），其后从 loadout 去掉三张引导卡的 filler 池抽（打出引导卡不会补成另一张引导卡）；`enterFreePlay()` 阶段 C 切回整副 loadout 随机。纯种子化、不调 `Math.random`。
- **导演时钟模型**（`TutorialDirector`）：开局先喂 1 tick 发牌（`emitInitialEvents` 在 `firstStep` 内）再冻结进导览；place 拍（兵/塔）= 冻结→玩家放→放行→反应波（关卡 atTick 20/140）→到 gate 冻结下一拍；clear 拍（法术）= 先放行刷铺垫敌团（atTick 300）到 setupTick 再冻结→玩家清场。判定走 `commitCardPlay` 钩子（allowCardPlay 否决误打）+ 读手牌槽差分高亮，不铺新引擎事件管线。
- **永不失败**：导演每 tick 夹 `bottomPlayer.baseHp≥1` + GameRenderer 在 `tutorial && !finished` 时吞掉 `game_over/game_draw`，导演经 `forceTutorialVictory()` 独占终局。
- **认知导览简化**：O1–O7 当前为「全屏暗化 + 居中指令卡 + 下一步」，**未做聚光灯挖洞/反向箭头**（设计原意），靠文案讲透。后续可加 spotlight cutout。
- **`tutorial_step` 未持久化**：`SaveData.flags` 是 `Record<string,boolean>`，存不了数字步进；教学短且永不失败，未毕业（`tutorial_done=false`）下次启动从头重跑，不做断点续教。如需，另开 `SaveData` 字段。
- **首次功能引导**：`featSeen.<id>` 用扁平 flag 键（不改 schema）。首启引导在**大厅**弹（`LobbyScene.showFeatureGuide` + core `withGuide` 包 match/shop/social/cards/daily/world），关闭后续接导航。**各子页内常驻「?」重看按钮未逐页接**——当前重看入口=设置「重看新手教学」(重跑教学关) + 各功能首次 `withGuide`；逐页「?」复用同一 `guide.*` i18n，后续在各 Scene 加按钮即可。拍卖在大世界内，未单独接首启引导。design-doc-audit-2026-07 后续跟进已给 `withGuide` 接上 `feature_guide_shown/closed` 埋点（§7）；`feature_guide_replay` 已预留但要等这里的「?」按钮落地才有调用点。
- **FTUE 注入点**：`createAppCore.goLobby` 一次性闸门——本会话首次将进大厅且 `!tutorial_done` → 改走 `goTutorial()`（步骤 ⑤，在登录/试玩之后、大厅之前）。
- **验证**：engine `tsc -b` + 18 项引擎测试通过；client `tsc --noEmit` + 生产 webpack 构建通过。

---

## 11. v2：第一分钟重做（2026-10-07，已实现）

> 状态：**已实现**（分支 `feat/onboarding-first-minute`）。现行设计已并回 §2/§3；本节保留当时的依据、验收标准和拍板记录。

### 11.1 为什么重做：审核员的 57 秒

CrazyGames 2026-10-07 以「overall quality does not yet meet the expectations of our platform」拒稿。后台（analyticsvc `events` + metaserver `accounts`）查到拒稿前**唯一的外部访客**是门户 QA 号，完整轨迹见 [`CRAZYGAMES_LAUNCH.md` §7](CRAZYGAMES_LAUNCH.md)：

| 相对时间 | 事件 |
|---|---|
| 0 s | `session_start`，0.3 s 后 `tutorial_start`（CG 包跳过开场故事，过完同意页直接进教学关） |
| 0 → 44.5 s | 停在 O1「This is your side」 |
| 44.8 → 46.0 s | **O2–O7 六张卡 1.2 秒内连点过去**，每张约 0.2 s |
| 46.0 s | 进 Beat 1 放兵，约 2.7 s 就放下了 |
| 52.7 s | 进 Beat 2「Build a defense」。中间约 4 s 是在等引擎跑到 `gateTick 120` |
| 55.6 s | 关页（`churn_signal explicit_exit`） |

读出来的东西：

- **讲解型文字卡没人读。**加「5 秒自动前进」只会让人多等：他点完六张只用了 1.2 s，自动前进反而要 30 s。web 首启的 `IntroScene` 本来就是「每行 5 秒自动前进」（7 行），说明自动前进解决不了「不想读字」。
- **拖卡这个操作不难。**第一拍不到 3 s 就完成了，所以问题不在操作，在节奏和信息密度。
- **拍与拍之间有空等。**放行后要等到 `gateTick` 才出下一拍，玩家只能干看着。
- CrazyGames 给 Basic 的参考指标里有一条「玩满 1 分钟的转化 80% 以上」（CRAZYGAMES_LAUNCH §6 末尾），而审核员恰好没撑过第 60 秒。

### 11.2 验收标准

1. 教学开始后 **≤ 1.5 s** 画面上就有东西在动，**≤ 3 s** 出现第一个要玩家做的操作。
2. **全程 0 个「Next」**，没有任何要点掉才能继续的文字卡。
3. 任一时刻屏幕上**最多一条指令**：标题 ≤ 4 个词，正文 ≤ 10 个词（按英文算）。
4. **能用画面表达的就不用字。**
5. 引擎只在「等玩家出这张牌」的那一刻冻结，而且冻结前先让敌人动起来（**先动后停**）。
6. **拍与拍之间不空等**：上一拍的反应结束后 ≤ 1.5 s 出下一拍。
7. **不替玩家操作**：玩家不动只会看到越来越明显的示范，最后那一下必须玩家自己拖（§11.4）。
8. **有收尾**：最后一下（陨石）要爽，紧接着胜利 + 奖励的时刻，然后才离开教学。
9. 熟练玩家 30 s 内能打完，纯新手 ≤ 75 s。

### 11.3–11.6 流程、空闲示范、版面、毕业

已按提案实现，现行设计并回 §3：流程 §3.1，空闲示范与拖错 §3.2，版面规则 §3.4，毕业 §3.6。实现时和提案不一样的地方：

- **时间轴是跑出来的，不是估的。** 提案假设「红兵走到 1/3 处」只要 1.5 s，实际敌人每秒只走 1 格、满长车道要 15 s；而且红兵（`max`）190 HP + 2 甲，箭塔要将近一分钟才打完旧版那 3 个，陨石的 2×2 范围也盖不住一列 5 个。所以关卡改了 `laneLength`、`enemyScale.hp` 和波次站位（§3.3），提案里「本拍反应波全灭才进下一拍」的门也换成了「下一拍的敌人在这一拍的反应还没演完时就到场」——拍间空档实测 ≤ 0.5 s。
- **Beat 3 是 4 个敌人**，不是 5 个：同一条道里单位按碰撞体积排队，一列最多 2 个落在 2×2 里，所以两道各 2 个。
- **落点吸附**：提案没写。兵/塔差 1 道、陨石差 2 格以内，都吸到目标上，避免「差一格就被判错」。
- **按卡牌 id 判对错**：浏览器实测发现兵营（也是建筑）能过第二拍——旧代码就按类型判，一起修了。
- **毕业页**做成战斗场景里的一张卡（WIN 印章下方），没有新开场景，也没复用 `ResultScene`。
- **Skip** 按文字大小画、贴右上角；教学关隐藏 HUD 自己的「退出关卡」（两个退出叠在一起）。

### 11.7 故事放在哪

**现状：**

- web 和微信首启时，`IntroScene` 排在**同意页之前**：7 行字，每行 5 秒自动前进，最后一行要点一下才走。玩家要先看大约 35 秒文字才见到同意页，之后才是教学关。
- CG 包已经用 `skipStoryIntro` 跳过了这一段。
- `ch1_lv1` 的准备页有一大段叙事散文，开打前还有一层黑屏剧情（`level.story.introKey`）。

**三种做法：**

| 做法 | 评价 |
|---|---|
| 删掉 | 世界观和作者那封邮件（§5.1）都靠故事撑着，删掉可惜 |
| 压到 3 秒、放在首启 | 仍然是「玩之前先看」，只是看得短一些 |
| **往后放 + 压缩（推荐）** | 首启所有平台都像 CG 一样不播 `IntroScene`；故事挪到**第一次打开战役地图**时，压成 1 张插画 + 1 行字，≤ 3 s，点一下就过；完整的 7 行版放进「重看故事」入口 |

另外，`ch1_lv1` 准备页去掉大段叙事，只留关卡名和「开始」；开打前的黑屏 intro 改到赢之后再放（并进 outro）——**2026-10-13 起整段删除**，见 §14.1。文案本身的权威仍在 [`CAMPAIGN_STORY.md`](CAMPAIGN_STORY.md)，本文只管放在哪、放多长。

**已实现（2026-10-07）：**

- **首启**：`createAppCore.start()` 不再分支，所有平台直接 `gateConsent(() => resolveEntry())`。`IPlatform.skipStoryIntro` 随之删除。
- **压缩版**：第一次打开战役地图时，`CampaignMapScene` 在地图上盖一张卡（`scenes/CampaignMapScene/storyCard.ts`）：插画复用 `assets/story/intro_notebook.png`，文字一行 `story.card`（zh/en/de）。0.35 s 淡入，2.65 s 起自动淡出，3.0 s 消失；点任意处立即淡出，这一下点击被卡吃掉，不会穿透去选关。是否出卡由 `goCampaignMap` 的 `getStoryCard()` 按 `flags.seen_intro`（`SEEN_INTRO_FLAG`）决定，在场景构造时问，所以关掉之后 resize 重建不会再出。旗子沿用旧的 `seen_intro`：看过旧版首启故事的老存档不会再看到卡。新玩家多半是打完 `ch1_lv1` 回地图时才第一次看到，所以文案写成「你在打的是谁画的世界」，不写成「故事开始了」。
- **埋点**：`intro_complete`（自动消失）/ `intro_skip`（点掉）改由这张卡发出，「重看开场故事」不发。analyticsvc `ONBOARDING_STEPS` 的 `intro_seen` 从第 2 步挪到最后一步（`first_clear` 之后），否则它会在漏斗第 2 步造成一个假的断崖。
- **2026-10-14 更新**：上面的故事卡和它的两个埋点已整体删除，见 §16；「重看」与 `ch1_lv1` 两条仍有效。
- **重看**：设置 → 帮助 →「重看开场故事」（`settings.replayStory`）播完整 7 行 `IntroScene`，结束或跳过后回到设置页。`nav.goIntro(onDone)` 只剩这一个调用方。
- **`ch1_lv1`**：只改关卡 JSON，代码不针对关卡 id 做特判。删 `briefKey`，准备页就没有那段散文；`story.introKey: campaign.ch1.intro` 改成 `story.outroKey`，开战前不再有黑屏，赢了之后在结算页的 outro 里播（2026-10-13 起连 outro 也删了，§14.1）。`LevelPrepScene` 的通用 brief 和 intro 逻辑原样保留，其它关卡的简报不受影响。`client/test/levelSchema.test.ts` 把这两条例外写死。

### 11.8 同意页（权威不在本文，列为同一批）

CG 包第一屏原来是年龄 + 同意 + 使用条款合成的一屏 `EntryGateDialog`。审计记录它是「一整页法律文字 + 出生年份步进器」。

**核实结果（2026-10-07，CrazyGames 官方开发文档）**：

- 门户**没有**替游戏收我们自己的分析同意：它的 CMP 只管它自己的广告和 cookie，SDK 也不暴露任何同意/年龄状态（`user` / `systemInfo` 里只有国家、语言、设备）。
- 但门户明确要求「新玩家直接进游戏，做不到的话最多点一下」，并建议隐私/条款做成**简单通知**而不是挡人的弹窗；门户受众限 13 岁以上，等于我们的 `MIN_AGE_YEARS`。

**已实现**：CG 包开机不设门（年龄门跳过、条款改大厅通知条、需要选择的地区改成不挡人的分析询问，回答前事件只在内存里，另有不带任何标识的逐拍匿名计数）；其它平台保留合成一屏，但文字压短、出生年份改成两下点选（先选年代再选年份）。依据、地区逻辑和取舍见 [`COMPLIANCE_GLOBAL.md` §3.3a](COMPLIANCE_GLOBAL.md)。

### 11.9 埋点

全部已实现：

- **新的 `step_key` 序列**：`tutorial_start → beat_unit → beat_building → beat_spell → graduate → tutorial_complete`。`orientation_*` 和 `freeplay` 退役（analyticsvc `TUTORIAL_ORDERED_KEYS` 已改，旧事件不再匹配任何一步）。
- **每拍完成时**发 `tutorial_beat_done { beat, idle_ms, ghost_shown, wrong_drops }`（100% 采样）。2026-10-16 起多 `wrong_card` / `wrong_spot`（§17.9）。
- **未同意玩家的匿名逐拍计数**：同一组 step，只带平台和步骤名，不带任何标识（ANALYTICS_DESIGN §3.6d）。下一位审核员如果在欧盟没点同意，也能看到他走到哪一拍。
- **同意停留时长**：`gdpr_consent` 加 `dwell_ms` 和 `mode`（`gate` / `notice` / `prompt`），只在「同意」这条路上带。
- **补洞（根因已查明）**：和 SSO 无关。`analytics.init()` 先建好事件队列，再去拉采样配置；配置回来之前 `shouldTrack()` 用的是「禁用」兜底，于是这段时间里的事件——包括同意那一刻重放的 `boot`/`first_frame`/`load_time` 和紧接着的 `gdpr_consent`——全被丢掉。QA 一秒内就点了同意，正好落在这个窗口里；配置回来后 `init()` 才发 `session_start`，所以会话从 `session_start` 开始。存档里的同意标记走的是另一条路（flag 同步），所以是 true。修法：配置回来之前不开放队列，事件一律缓冲（`client/test/analyticsConfigRace.test.ts` 复现了旧行为）。

### 11.10 改动面（实际）

| 位置 | 改了什么 |
|---|---|
| `client/src/render/TutorialDirector.ts` + `TutorialDirector/{beats,geometry,panels,types}.ts` | 重写（§3.4） |
| `client/src/render/GameRenderer/{core,input}.ts`、`GameRenderer.ts`、`scenes/GameScene.ts`、`ReplayScene.ts` | `tutorial` 选项从 boolean 换成 `TutorialConfig`；落牌吸附、按住手牌/清高亮回报；毕业拆成「WIN」和「离开」两步；教学关隐藏 HUD 退出按钮 |
| `client/src/render/bake.ts` | `currentDesignScale()`，给教学字号反推设计像素 |
| `client/src/app/nav/game/campaignRoster.ts` | `goTutorial`：毕业文案/预告、埋点回调、毕业直进 `ch1_lv1` |
| `server/engine/src/campaign/levels/ch0_tutorial.json` | 波次、`laneLength`、`enemyScale`（§3.3） |
| `server/engine/src/Card.ts` | 删 `TutorialDrawPolicy.enterFreePlay()` |
| `server/shared/src/onboarding.ts`（新）+ 客户端别名 `@nw/shared/onboarding` | `WELCOME_MAIL_COINS`，metaserver 发信与毕业卡预告共用 |
| i18n `en/de/zh` | 删 `tutorial.o1–o7`/`next`/`complete`/`free.*`/`beat1–3.*`，加 `tutorial.you/enemy/b1–b3/grad.*` |
| analyticsvc `defs.ts` / `eventConfig.ts`，ops `analytics.ts` | 新 step 序列、`tutorial_beat_done`、步骤标签 |
| 故事（§11.7）、同意页（§11.8）、埋点补洞（§11.9） | 见各节 |

`@nw/engine` 的模拟逻辑没动；`enterFreePlay()` 删除前后，不调用它时行为完全一样。

### 11.11 拍板记录（2026-10-07，用户：「都按你的建议来」）

1. 毕业后去哪 → **直接进 `ch1_lv1`**（新账号）；重看/已通关回大厅。
2. 毕业奖励 → **不开新的金币口子**，预告首次通关本来就会寄出的作者信 1000 金币（§3.6）。
3. 故事 → **往后放 + 压缩**（§11.7）。
4. 阶段 C 自由发挥 → **取消**。
5. CG 同意弹窗 → 核实门户不替我们收分析同意，但要求进门即玩 → **CG 包开机不设门**（§11.8）。

---

## 12. 战役第一关的「先造建筑」提示（2026-10-10）

### 12.1 为什么加

CrazyGames 第一天外部流量（2026-10-09）里，30 个第一次打 `ch1_lv1` 的人，第一把只有 11 个赢，最后通关的是 16 个。拿 `match_badges` 把赢家和输家并排比，差别全在建筑上：

| | 赢家（16 局） | 输家（8 局） |
|---|---|---|
| `build_ticks`（建筑存活 tick 总和） | 7,000–17,000 | 460–6,500 |
| 击杀 | 16–22（全关 22 个敌人） | 2–9 |
| 基地受伤 | 大多为 0 | 全部 108（被推穿） |

教学关在它前面一关，把敌人血量压到了 6.5%（`enemyScale.hp 0.065`），任何一张牌都能清掉一路。毕业后直接进 `ch1_lv1`，那里血量是 102.7%（Max 190 血），中间没有过渡。所以教学没让人看到建筑有什么用，玩家只是把兵往外丢。

难度模拟器给这一关测出的新号胜率是 80–100%，但模拟器的 AI 会主动造建筑，测不出这类玩家。

### 12.2 做法

- **触发**：只在导航层登记过的关卡上触发（`appConstants.BUILD_HINT_TICKS`，目前只有 `ch1_lv1: 180`，即开局 6 s、第一波出生后 2 s），并且只在该关从没通关过时。到点时玩家还没有任何建筑、手里有付得起的建筑卡，提示就出现；手里没有就一直等。
- **画面**：沿用教学关的那套东西，不做新的视觉语言：
  - 教学关同款的说明条，写着「先造一座建筑 / 把高亮的建筑拖到己方一侧——它会替你守住这一路」；
  - 建筑卡外框呼吸闪动，优先挑箭塔；
  - 幽灵卡从手牌滑到压力最大的那一路的建筑格，循环播放。压力最大 = 最近的敌人离我方建筑行最近；场上没敌人时取靠中间的路。每一轮滑动之间才重新选路，滑到一半不会拐弯。
- **规矩**：不暂停、不挡点击、不替玩家出牌。玩家按住或拖着卡时幽灵让开；投降对话框打开时整块隐藏。第一座建筑落下立刻结束，没人理就 20 s 后结束，结束后这一局不再出现。
- **代码**：
  - `render/GameRenderer/buildHint.ts`：`BuildHint`，加上纯函数 `pressureLane`。
  - 幽灵和外框的绘制从 `TutorialDirector` 抽到 `render/TutorialDirector/ghostDemo.ts`，两边共用。
  - 说明条直接复用 `panels.drawStrip`（参数收窄成只要 `layout`/`strip`）。
  - 接线在 `GameRenderer.setBuildHint`，配置从 `GameSceneOptions.buildHint` 传入。

### 12.3 埋点与评估

- `build_hint{level_id, outcome, tick}`：先发一次 `shown`，之后 `built` 和 `expired` 二选一。玩家在提示出现前就造了建筑，则什么都不发（[`ANALYTICS_DESIGN.md` §5.6d](ANALYTICS_DESIGN.md) 那张表里有）。
- 中途离开的局现在会带 `battle` 快照，含 `first_build_tick`（同上 §5.6d）。
- **评估**：比较上线前后 `funnel_anon_daily` 里 `lv1_clear/lv1_start` 的比值（10-09 是 21/41 ≈ 51%）；用 `build_hint` 的 `built` 占 `shown` 的比例，看提示有没有被听进去；用 `battle.first_build_tick` 看中途走的人是不是仍然没造建筑。
- **没做的**：断崖本身（`ch1_lv1` 前半段降血量）留着，等这一版有数据、并给难度模拟器加上「只出兵」策略之后再定。

## 13. 会话不在停顿处断掉：自动继续（2026-10-12）

### 13.1 为什么做

CrazyGames 首周（10-09..10-11）后台：平均单次游玩 2 分 53 秒（2 分要到桌面 6 分 26 秒、手机 5 分 05 秒）。CG 的「游玩时长」按单次游玩算、不含离开游戏的时间，所以要拉长的是**一次坐下来连续玩多久**。把 435 个已同意会话按「最后到达的里程碑」分组，会话结束的位置：

| 停在哪里 | 会话数 | 说明 |
|---|---|---|
| `ch1_lv1` 进行中 / 输了 / 中途退出 | 151 | §12 的建筑提示管这一块 |
| **胜利后的结算页** | 约 100 | 其中 54 个是 `ch1_lv1` 赢了之后。主按钮是「回地图」，下一场要点三下（地图 → 关卡 → 开打） |
| **教学毕业卡** | 50 | 卡上空等 5–20 s 后关页；继续的人中位 1.8 s 就点了（p90 4.2 s） |
| 跳过教学后的大厅 | 28 | Skip 回大厅，大厅里没有一个明确的「下一步」 |
| 教学之前 | 20 | |

共同点：**每一个停顿都要玩家主动点一下才有下一场**，而在网页门户上，停下来的人很大一部分就关页了。教学本身只有 32 s（中位数），缩短它够不到时长指标；要做的是把停顿处接上。

### 13.2 做法

- **A：胜利后「下一关」做主按钮 + 倒计时**（`app/nav/game/nextLevel.ts` `nextLevelAfterWin`，`campaignRoster.ts` 胜利分支）。
  - 赢了且拿到星（通关）、该关没有章末插画（插画按设计回地图）、后面还有关卡时：主按钮改成 **NEXT LEVEL**（进下一关的准备页），「回地图」降为次按钮。
  - **第一次通关**时主按钮底部出一条进度条，5 s（`NEXT_LEVEL_AUTO_SEC`）后自己按下；重刷老关卡不自动（来重刷的人可能就是要回地图）。
  - 倒计时期间**任何触摸**都停止倒计时（包括点空白处），进度条消失，之后全靠玩家自己点。实现上是结算页最底层一块全屏透明捕获层（`ResultScene` 的 `autoContinue`）；不能把场景容器本身设成 `static`——那会让 PIXI 把每个子节点都当可交互来测，按钮上叠的文字会吃掉按钮的点击。
- **A'：通关剧情（outro）自动翻页**（`ResultScene.buildOutroOverlay`）：每页停留 `min(10, 2.5 + 字数 × 0.045)` 秒后自己翻，点一下仍然立刻翻。全屏文字页「等点击」在门户上读起来像游戏结束了。
- **B：毕业卡自动继续**（`TutorialConfig.autoContinueSec`，`TutorialDirector.tickAutoContinue`）：只在按钮通往 `ch1_lv1` 时（新账号）。卡弹完后按钮底部进度条 4 s 填满即进第一关；卡上带统计说明小字（COMPLIANCE §3.3b）时放宽到 6 s，保证那行字有时间读。按钮仍可提前点。
- **C：新账号 Skip 进 `ch1_lv1`**（`app/nav/game/tutorial.ts` 的 `onExitToLobby`）：和毕业按钮去同一个地方（同样记 `level_attempt`、扣体力）。重看教学 / 已通关账号的 Skip 仍回大厅。

### 13.3 埋点与评估

- 不加新事件：`level_attempt` / `level_complete` / `tutorial_skip` 已经够用；加载流失另见 [`ANALYTICS_DESIGN.md` §3.6f](ANALYTICS_DESIGN.md)（同一批上线）。
- **评估**（CG 新包上线后一周对比首周）：
  - CG 后台的平均游玩时长、D1；
  - `funnel_anon_daily` 里 `lv2_start / lv1_clear`（A 的直接效果；首周 lv1_clear 161 个启动里只有少数进了第二关）、`lv1_start / graduate`（B）、`tutorial_skip` 之后的 `lv1_start`（C）；
  - 按「最后到达的里程碑」重做一次 §13.1 那张表，看结算页和毕业卡两行是否明显变小。
- **覆盖**：`client/test/nextLevelAfterWin.test.ts`、`client/test/ui/resultAutoContinue.ui.ts`（真实 `EventBoundary` hit-test：空白处能命中捕获层、按钮仍命中按钮；去掉捕获层时该用例失败）、`campaign-real-layer-interlude-nav.test.ts`（普通胜利：主按钮进准备页、次按钮回地图）、`entryNoticeOnly.test.ts`（无头 harness 跳过教学后再离开 `ch1_lv1` 才回大厅）。


## 14. 第一局缩短 + 首次会话奖励闭环（2026-10-13）

起因：CG 首周数据里过场动画成了最大的停顿点——`ch1_lv1` 赢了之后先播 4 行 outro，再进 §13 的 5 s 倒计时，很多玩家在 outro 上就关页了；第一局本身也偏长。另一头，外围系统（邮件、抽卡、签到）在首次会话里一个都没被碰到。用户拍板：「直接把前两版做了……过场动画先尽量后置，或者第一章先去掉都行。」

### 14.1 第一版：`ch1_lv1` 节奏

- **删掉第一章开场**：`ch1_lv1` 不再有 `story`（§11.7 里挪到 outro 的 `campaign.ch1.intro` 整条删除，三种语言的文案一并删）。第一章现在没有开场过场，只保留章末 `campaign.ch1.outro`。
- **缩短**：波次时间压到 120 / 264 / 444 / 624 tick，Lena 首领 840 tick（原 1320，且删掉第二个 Lena 和末尾两个杂兵）；`enemyScale` 从 1.027 / 1.017 降到 0.8 / 0.8。实机手打约 1:16–1:20 游戏时间赢；难度模拟器基线 `ch1_lv1` 仍 100% 胜率。
- **星级阈值** `starThresholds` 改为 `[1, 60, 82]`（基线里一档从 3★ 变 2★，`client/test/difficulty/baseline.json` 同步）。
- **「墨水满了」提示**（`InputPanel.checkInkFull` → `InkHintBubble.tickFull`，计时在气泡里）：手里有法术、墨水停在上限 2 s 后，墨水提示气泡改说「墨满了，把陨石之类的法术拖到敌人身上」，显示 4.5 s；每账号一次（`flags["hint.inkFull"]`）。教学局、暂停、对局结束时不出。
- **CG 包版本号**：CG 包手工构建上传，10-12 那次版本是 `0.0.0`，`crashSentinel` 静音、埋点全部记 0.0.0。现在 `production` + `crazygames` 且没有 `NW_BUILD_VERSION` 时用短 commit hash（`webpack.config.js` `buildVersion`）。移动端 / OTA 仍要求数字版本，不走这条。
- `pve-judge.test.ts` 的样例关改用 `ch1_lv2`（`ch1_lv1` 现在太容易，原用例的「输」构造不出来）。

### 14.2 第二版：首次会话奖励闭环（`app/nav/firstRewardLoop.ts`）

> **2026-10-14 已改**：第 1 步的「首通 `ch1_lv2` 改道回大厅」造成第 3 关断崖，已撤掉，见 §15.2。下面保留原设计作记录。

每账号只走一次，三步：

1. **第一次通关 `ch1_lv2`**：结算页主按钮改为「领取礼物」（`result.claimGift`）回大厅，「下一关」降为次按钮，§13 的 5 s 倒计时挂在主按钮上。只在在线（有 `api`）且尚未走过第 2 步时改道（`rewardLoopDetour`）。
2. **随后进大厅**：替玩家领取作者欢迎邮件（1000 金币，`mail.welcome.author.subject`），弹引导卡「作者送你的礼物」，点「知道了」直接进抽卡页。记 `featSeen["onboard.firstGacha"]`，同时把 `shop` 记为已看（这张卡顶替商店按钮自己的首访引导）。
3. **下一次进大厅**：弹「明天再来」卡，点了进每月签到页（日历上已高亮明天）。记 `featSeen["onboard.firstDaily"]` 和 `daily`。

注意：
- **静默消耗**：第 2 步一开始就记 featSeen。邮件拉取失败、玩家已离开大厅、或金币 < 150（一抽的价格）时，这一步什么都不显示，**也不会再补**。这是有意的——宁可漏一次也不在别的场景上弹卡。
- **依赖 socialsvc**：邮件走 metaserver `/mail` → socialsvc。没配 `NW_SOCIALSVC_INTERNAL_URL` 时 `/mail` 返回 503，第 2 步只剩金币检查。正式服（`docker-compose.prod.yml`）已配；本地验证要把 socialsvc 也起起来。
- 埋点复用 `feature_guide_shown`：`feature` 为 `onboard.welcomeMailClaimed` / `onboard.firstGacha` / `onboard.firstDaily`。
  这些只有同意了统计的玩家才发；不靠同意的匿名计数见 §14.3。
- 覆盖：`client/test/firstRewardLoop.test.ts`（5 例：只在首通改道、未通关不动、两步依次走完后不再触发、离开大厅 / 没钱时不弹、拉邮件失败仍按金币判断）。

### 14.3 评估

CG 新包上线后对比 10-12 版。所有数都能按版本拆（匿名计数带 `v`，见 ANALYTICS_DESIGN §3.6g）：

| 问题 | 看什么 |
|---|---|
| outro 删除后有没有更多人进第二关 | 匿名漏斗 `lv2_start / lv1_clear` |
| `ch1_lv1` 还有多少人中途走 | `lv1_start` 对 `lv1_clear`；`ink_full_hint` 弹出数 |
| 礼物卡有没有把人带进抽卡 | `gift_shown → gift_gacha → gacha_pull` |
| 「明天再来」卡有没有用 | `daily_shown → daily_open → daily_claim` |
| 第二天回没回来 | 匿名 `return_launch`（所有人，按启动）；服务端留存表选 `crazygames` 看 D1（按人，10-13 之后注册的） |

## 15. 第二轮首次会话修补：第 3 关断崖、手机端转化（2026-10-14）

起因：CG 后台 Basic Launch 评分出来后，用户提出两件事——「第 3 关断崖肯定要修」，以及「移动端转化率只有桌面的一半（27% 对 55%），但移动端点击率反而更高」。CG 的「转化」= 进游戏一分钟后还在玩的人占比，所以问题在进游戏后的头一两分钟。我们的匿名漏斗加载之后不分设备，定位不到。用户拍板「按长期规划全部都做了」，于是一次做完下面七项。

### 15.1 埋点：每一步都按设备拆

- 匿名计数（`/analytics/config?t=`）每一跳都带 `c=m|d`（与 `open_*` / `loaded_*` 同一个 `(pointer: coarse)` 判断，`analytics/index.ts` `isCoarsePointer`）；服务端 `_id` 变为 `date|platform|step[|version][|device]`，运维后台在原漏斗行下多两行「Touch / Desktop」。字段权威见 [`ANALYTICS_DESIGN.md` §3.6h](ANALYTICS_DESIGN.md)。
- 新增步：`alive_60s`（加载后 60 s 页面还开着——我们这边对得上 CG「gameplay conversion」的那一刀）、`lv1_first_play`（第一关第一次出牌）、`lv1_play_hint`（第一关空闲提示弹出）、`lv4_start/clear`、`lv5_start/clear`（跟踪范围从前 3 关扩到前 5 关）。
- `session_start` 加 `platform_locale`（平台给的原始语言标签，截 35 字符）：UI 语言只认 en/de/zh，其余回落 en，原来看不出 CG 玩家实际是哪国语言。
- **`loaded → tutorial_start` 的落差不是流失**：`loaded_*` 每次启动都发，`tutorial_start` 只在没有 `tutorial_done` 时发，差的那部分是回访玩家。

### 15.2 奖励闭环不再打断战役 + 开场故事卡不重复

- **问题**：§14.2 把第一次通关 `ch1_lv2` 改道回大厅领礼物。CG 数据：`lv3_start / lv2_clear` 从改道前的 72% 掉到 19%——这就是「第 3 关断崖」，断在第 2 关结算页，不是第 3 关难度。
- **改**：`REWARD_LOOP_LEVEL` 改为 `ch1_lv1`（首通时发欢迎邮件），**不再改道**：玩家哪天自己回大厅，才走「领礼物 → 抽一次」；抽卡页的返回改去战役地图（`lobby.ts`），闭环是途经站不是终点。`rewardLoopDetour` 与 `result.claimGift` 删除。
- **故事卡**：原来在淡出动画结束（约 3 s）的 `onDone` 里才记 `seen_intro`，这期间离开 / 重建地图就会下次再弹；云存档对账还可能整份覆盖掉排队中的写入。现在交出卡片的那一刻就记，并在本机 `platform.storage` 另存一份 `nw_seen_intro`。（同日稍后整张卡删除，这条修补随之作废，见 §16。）

### 15.3 第一关空闲提示（ghost hand）

- CG 上 `ch1_lv1` 中途离开的人，中位数在约 22 s 时离开、一张牌都没出。
- `BuildHint` 加空闲模式（`IDLE_NUDGE_SEC = 4`，第一波 4 s 出兵）：手里有买得起的牌、且从开局或上一次出牌起 4 s 没出牌 → 圈住该牌 + 幽灵卡滑向压力最大的车道；优先建筑，否则任一单位牌（法术不选，目标不是建造格）。拿起牌即让开，出牌即结束；每局最多 4 次。§12 的「先造建筑」提示条出现时空闲提示让位。
- 只在 `BUILD_HINT_TICKS` 里的关（现为 `ch1_lv1`）且未通关时；埋点 `lv1_play_hint` / `lv1_first_play`。

### 15.4 前 5 关首胜：紧凑结算 + 「下一关」预告

- 前 5 关（`EARLY_LEVEL_COUNT`）**第一次通关**时，结算页不显示统计徽章（medallion），只留胜利标题和一枚主徽章，下面加一行绿色「下一关：{关名}」（`result.upNext`），配合 §13 的 5 s 自动继续。数字密集的结算页对新玩家只是一道要读的墙。
- 实现：`ResultSceneCallbacks.firstWin`，经 `goResult` 新增的 `extras` 参数传入（`appCtx.ResultExtras`）。

### 15.5 前 5 关不放插屏广告

- `goResult` 的 `extras.skipAd`：前 5 关的胜负结算都不调 `platform.showMidgameAd()`。CG 的插屏在头几分钟出现，等于在转化窗口里把玩家送出游戏。

### 15.6 D1 钩子：结算页显示「明天的签到」

- 原来结算页的签到预告在今天已签时消失。现在今天签了第 1 天（本月第一次签）时，改为预告**明天**那格（`retention.tomorrowCheckinDay`：月末最后一天返回 1，否则 `已签天数 + 1`，上限 30）。已签多于一天的老玩家不显示。

### 15.7 教学节奏：建造拍更早示范、更宽吸附、毕业更短

- 建造拍空闲示范 4 s → **2 s**（`IDLE_GHOST_SEC = [2, 2, 4]`）：CG 上三拍里它掉人最多。
- 建造拍吸附 `BUILDING_SNAP_COLS = 2`：偏两列以内放下也落在目标格（手机上手指挡住格子，偏一列很常见）。**2026-10-16 起建造拍和陨石拍改为放在哪都吸到目标，此常量删除，见 §17.9。**
- 毕业卡自动继续 4 s → **2.5 s**（带统计说明小字时 6 s → 4 s）。

### 15.8 没做的 / 验证

- **`ch1_lv1` 波次没动**：关卡 JSON 与服务端回放校验共用，改了要两边同步部署；先看 15.1–15.3 的数据。
- 竖屏 390×844 实机走查（Chrome，localhost）：教学三拍、建造吸附、毕业、第一关「先造建筑」提示、失败页（无广告）、首胜紧凑结算 +「Up next」均正常，无需改布局。
- **评估**（新包上线一周后，按 `v` 与 `c` 拆）：`alive_60s / loaded_*`（手机 vs 桌面，对照 CG 的 27% / 55%）；`lv1_first_play / lv1_start`、`lv1_play_hint` 后有没有出牌；`lv3_start / lv2_clear` 回到 70% 上下；`lv4_*`、`lv5_*` 是否接得住。

## 16. 去掉第一章开场故事卡（2026-10-14）

起因：用户判断 CG 玩家并不在意故事情节，第一章的开场先去掉。§11.7 之后第一章开场只剩「第一次打开战役地图时的一行字故事卡」（`ch1_lv1` 的开战前黑屏 intro 已在 §14.1 删除），本次把它整体删掉。

- **删除**：`scenes/CampaignMapScene/storyCard.ts` 及其 UI 测试；`CampaignMapScene` 的 `getStoryCard` 回调、构造 / 更新 / 销毁 / 点击吞噬；`goCampaignMap` 里出卡判断；i18n `story.card`（zh/en/de）；`SEEN_INTRO_FLAG` / `SEEN_INTRO_LOCAL_KEY` 常量；`LocalSaveStore` 收编旧 `nw_seen_intro` 键的逻辑（§15.2 的本机副本随之作废）。老存档里残留的 `flags.seen_intro` 不再有人读，无害，不迁移。
- **埋点**：`intro_complete` / `intro_skip` 不再发出，从 analyticsvc `DEFAULT_CONFIG` 删除；`ONBOARDING_STEPS` 去掉 `intro_seen` 一步，运维后台 `ONBOARDING_LABELS` 同步删除。**analyticsvc 要和新客户端包一起部署**，否则旧服务端的漏斗会多出一个恒 0 的末步。
- **保留**：设置 → 帮助 →「重看开场故事」仍播完整 7 行 `IntroScene`（`nav.goIntro` 唯一调用方，插画 `intro_notebook.png` 仍被它引用）；各章结尾的插画过场（`IllustratedInterludeScene`）不动。
- **验证**：Chrome 新 origin 走一遍 年龄/同意 → 单机试玩 → 跳过教学进 `ch1_lv1` → 退出 → 大厅 → 战役地图，地图上无卡片。

## 17. CG 前十分钟重做（2026-10-15）

起因：CG 首周数据（记忆 `crazygames-first-live-day-2026-10-09`）。会话时长几乎完全由「打过几关」决定——0 关 p50 75 s、1 关 140 s、2–3 关 ~250 s、4–5 关 ~8 min、6+ 关 ~20 min；而单局胜率是 lv1 62% → lv2 99% → lv3 87% → lv4 89% → lv5 64%，第一关反而是最难的一关，打完 lv4 的会话只有 ~6%。§13–16 的小修补救不回来，本节是整体重排。

**目标**：`alive_60s / loaded` 桌面 ≥ 65%、手机 ≥ 85%；打到 lv4+ 的会话 ≥ 40%。日程：10-15..20 开发（④→①→②→③→⑤），10-21 难度模拟 + 真浏览器全流程，10-22 上传 CG（赶 10-23..29 的评分窗口）。⑤ 时间不够可砍。

### 17.1 ① 教学与第一战合一

`ch0_tutorial` 不再是「三拍 + 毕业卡 + 切场景进 `ch1_lv1`」，而是一场连续的 ~2 分钟战斗：

- 三拍（出兵 / 建塔 / 陨石）照旧，engine 冻结与 ghost hand 不变。
- 陨石拍之后**不出毕业卡**、不强制胜利：导演进入 `free` 阶段，放开出牌限制，后续波次逐渐加码。
- 中途来一张新卡（弓手）：关卡 JSON 新字段 `cardUnlocks: [{atTick, cardId}]`（引擎层、确定性：到点把卡加入抽牌池并让下一次抽牌必出它），导演在它进手牌时弹一句「新卡！」。
- **必胜**：基地血量下限钳制保留到战斗结束；波次放完、场上清空即胜利（`survive` 目标照常走引擎的 `game_over`）。
- 结束后不进结算页：设 `tutorial_done` → 走 §17.3 的关间横幅 → 直接开 `ch1_lv1`。
- 跳过按钮保留（直接进 `ch1_lv1`）。
- 教学关仍不上报 `/pve/clear`、不走回放校验（它从来不在 `PVE_LEVELS` 里）。
- 埋点：`graduate` 一步改义为「三拍完成、进入自由战斗」，`tutorial_complete` = 整场打完。

### 17.2 ② 第一章前 8 关：单调难度 + 每关一张新卡

- **卡组逐关解锁**（关卡 JSON 的 `loadout`，服务端回放共用同一份）：教学 = 步兵 / 塔 / 陨石 + 中途弓手；lv1 + 兵营；lv2 + 盾兵；lv3 + 加速；lv4 + 步兵 II；lv5 + 塔 II（外加 §17.5 的英雄试用卡）；lv6 + 弓手 II；lv7 + 盾兵 II；lv8 + 兵营 II = 全 12 张。本关新增的卡在手牌上标「NEW」（客户端对比上一关 loadout 得出，无需新字段）。
- **难度单调**：新 lv1 明显比旧 lv1 软（`enemyScale` 往下压、波次减少）；旧 lv1 那个强度挪到 lv4–5。用 `client/test/difficulty` 的模拟器逐关调，`baseline.json` 重新钉住；卡组变少本身会让关卡变难，lv6–8 也要复测。
- **失败一键「降低难度重试」**（lv1–3）：引擎 `applyAssist(level)` 是一个确定性变换（敌人血量 / 伤害 ×0.7、开局墨水 +20）。客户端以 assist 模式重开；`/pve/clear` 带 `assist: true`，服务端只接受 lv1–3 的 assist，并把星数封顶为 1；抽查记录里存 assist，judge 请求带 assist，判官用同一变换复算——回放校验照样成立。
- **关卡内容版本门**（新增，防误判）：现在 peer judge 不看客户端版本，iOS / 微信的老包会拿旧关卡 JSON 复算新关卡，误判后给新玩家发「疑似作弊」邮件。所以：
  - `@nw/engine`（`campaign/contentRev.ts`）新增 `CAMPAIGN_CONTENT_REV` 和 `LEVEL_CONTENT_REV`（关卡 id → 最后一次改内容的版本）。
  - 客户端在 `ClientCaps` 里报自己的版本（新字段 `level_rev`；老包没有这个字段，按 1 处理）。
  - gateway 给关卡 L 选判官时只选版本 ≥ `LEVEL_CONTENT_REV[L]` 的连接；没有合格判官 → 按现有规则算「未校验、放行」。
  - `/pve/clear` 带 `levelRev`；提交方版本低于该关的内容版本时不抽查（老包玩的是旧内容，谁也判不了它），只对改过的关卡放行，其它关卡的抽查不受影响。

### 17.3 ③ 关间不停顿

- 赢了（非章末、非插画过场）：在战斗场景里显示 1.5 s 横幅（星数 + 下一关的新卡），然后直接 `goCampaign(next)`——不经 `ResultScene`、不经地图、不经出战准备页。
- 每 5 关（lv5、lv10…）照旧走结算页 → 地图；横幅上有「地图」小按钮，点了也回地图。
- 输了仍走结算页（重试 / 降低难度重试 / 回地图）。
- 关间不放插屏广告（插屏只留在每 5 关的结算页）。CG SDK 的 `gameplayStop` / `gameplayStart` 照旧成对调用。
- 兜底方案（场内横幅做不成时）：保留切场景，但跳过结算页。

### 17.4 ⑤ D1 钩子：lv5 英雄试用、明天归你

> **2026-10-16 起挪到 lv3**（`HERO_GIFT_LEVEL_ID = 'ch1_lv3'`），提醒行改在关间横幅上，见 §17.9。下面的 lv5 按当时写法保留。

- lv5 用 `cardUnlocks` 在开局不久塞进英雄战斗卡 `max_1`，导演 / HUD 弹「英雄 Max 加入！明天正式归你」。
- 服务端：`ch1_lv5` 首通时写一条待领英雄（`max`，可领时间 = 下一个 UTC 日 0 点）；到点后在大厅领取，走 `grantCards`。
- 提醒：lv5 结算页一行「明天来领 Max」；大厅「战役」入口上一张倒计时贴纸（2026-10-15 补上，见 §17.7），到点后进大厅（或贴纸在大厅里走到 0）自动领取并弹说明。
- 已知局限：拥有 `max` 在第一章不会把 Max 放进手牌（卡牌只加属性，手牌由关卡 `loadout` 决定）；它在第二章（loadout 含 `max_1/2`）和 PvP 里才起作用。

### 17.5 ④ CG 上去掉体力

- 服务端 `pveEnterHandler`：`x-nw-platform === PVE_STAMINA_FREE_CLIENT_PLATFORM`（`crazygames`）时不扣体力，直接返回当前体力快照；关卡解锁 / 封禁校验不变。
- 客户端 `IPlatform.freePveStamina`（只有 `CrazyGamesPlatform` 设为 true）→ `levelStaminaCost()` 返回 0；出战准备页在消耗为 0 时不显示体力行，补体力 / 看广告按钮本来就只在不够时出现。
- 信任模型与体力广告相同：平台头由客户端声明，可以伪造；体力只是软门槛，不是货币，接受这个风险。

### 17.6 部署与评估

- **服务端、gateway、客户端必须一起发**：关卡 JSON、judge 协议字段、`/pve/clear` 新字段都是两侧共用的。analyticsvc 跟着改漏斗标签。
- 建议同时问 CG 支持：Basic Launch 能否重跑一轮。
- 评估（上线后一周，按设备拆）：`alive_60s / loaded`；`tutorial_complete / tutorial_start`；`lvN_clear / lvN_start` 是否单调下降且 lv1–3 ≥ 90%；打到 lv4+、lv6+ 的会话占比；assist 使用率；lv5 首通 → 次日回访领 Max 的比例。

### 17.7 实现记录（2026-10-15，分支 `feat/cg-first-ten`）

与上面方案不一致或方案没写到的地方，以本节为准。

**① 教学合一**
- `ch0_tutorial` 卡组 = 步兵 I/II、塔 I/II、陨石（三拍要用），`cardUnlocks: [{atTick: 420, cardId: 'archer_1'}]`；18 波 59 个敌人，`enemyScale` 0.065 / 1（血量极低，靠数量撑时长）。**2026-10-16 砍到 10 波 26 个**，见 §17.8。
- 导演新增 `free` 阶段：陨石拍后 `onStep('graduate')`，放开所有出牌；弓手进手牌时弹「新卡！」4 s（`NEW_CARD_CALLOUT_SEC`）并框住卡位。引擎判胜后 WIN 章停 `WIN_HOLD_SEC = 1.4` s 再离开；若最后一个脚本刷怪后 `FREE_SETTLE_TICKS = 900` tick 仍未结束（漏网的兵不死），导演强制收尾。
  - **挂机冻结提示（2026-10-15，分支 `feat/tutorial-idle-prompt`）**：原先完全挂机的玩家会在敌兵围着基地、红心已空时被这条兜底判胜——基地没血还赢了，困惑大于保底。现改为：`free` 阶段里玩家 `FREE_IDLE_PROMPT_SEC = 5` s 没出牌、场上有敌兵、手里有付得起的牌时，**冻结战斗**并停在提示上，直到玩家出牌为止，不会自己放弃，也不会替玩家判胜。
    - 提示内容：指令条「基地需要你！/ 把一张卡拖到战场上，挡住他们。」（`tutorial.idle.*`），点亮离基地最近（行号最小）那个敌兵所在的列，`FREE_IDLE_GHOST_SEC = 1` s 后幽灵手循环演示拖牌。选牌顺序：兵 → 建筑 → 法术里第一张付得起的（`TutorialDirector/idleHint.ts`）。
    - 出任何一张牌即解冻，重新计 5 s。冻结时引擎不走 tick，`FREE_SETTLE_TICKS` 兜底也不走，所以兜底胜只会落到「一直在出牌但没清干净」的玩家头上。
    - 手里没有付得起的牌时不冻结，战斗照常推进到墨水回上来，再弹提示。
  - **断点续教（2026-10-15，分支 `feat/first-ten-polish`）**：进入 `free` 阶段（`onStep('graduate')`）时写 `tutorial_beats_done` 旗标。新账号（未通任何关）下次启动若已有这个旗标而没有 `tutorial_done`，不再重放教学，直接写 `tutorial_done` 并进 `ch1_lv1`（埋点 `tutorial_skip { step: 'resume' }`）。只做到「三拍做完 / 没做完」两档：自由战斗本身是一场确定性战斗，中途存档续打不值得。§10 的 `SaveData.flags.tutorial_step` 精确到拍的续教仍不做——三拍合计不到 1 分钟，没做完就从头来。
- **毕业卡只在要挂统计告知（`entryNotice.stats` 脚注）时出现**；其余情况 WIN 章 → §17.3 的横幅（无星数）→ `ch1_lv1`。

**② 前 8 关**
- 实际卡组（关卡 JSON `loadout`）：lv1 步兵/塔/陨石/弓手/兵营 → lv2 +盾兵 → lv3 +加速 → lv4 +步兵 II → lv5 +塔 II（+开局 150 tick 解锁 `max_1`）→ lv6 +弓手 II → lv7 +盾兵 II → lv8 +兵营 II。
- `enemyScale`（hp=damage，lv6 除外；**lv4/lv6–8 在 2026-10-16 下调，见 §17.9**）：lv1 0.6、lv2 0.714、lv3 0.72、lv4 0.95、lv5 0.88、lv6 1.15/1.08、lv7 0.95、lv8 0.82。数值本身不单调，因为卡组每关在变强、波次在变——单调的是模拟器里的结果，以 `client/test/difficulty/baseline.json` 为准（已重钉）。
- 出战准备页：本关新卡在一行「NEW」面板里列出（与上一关 loadout 求差）。
- 难度模拟（2026-10-15 复核，`client/test/difficulty`，与重钉的 `baseline.json` 一致）：零养成（fresh）下 lv1–5 胜率全部 100%（星数 2/2/3/1/2），lv6 60%、lv7 80%、lv8 80%；lv9 起零养成过不去（T2 才 80%）。注意 lv4 零养成只拿 1 星、比 lv5 难，lv6 是前 8 关里最难的一关——上线后看 `lv4/lv6_clear / start` 是否掉到 90% 以下再决定要不要回调。
- 降低难度重试：`assistOnLoss: true` 的关（lv1–3，与 `ASSIST_LEVEL_IDS` 由客户端测试保持一致）输了，结算页多一个「降低难度重试」按钮 → `applyAssist`（敌人 ×0.7、开局墨水 +20）直接重开，不经出战准备页；客户端和服务端都把星数封顶为 `ASSIST_MAX_STARS = 1`；埋点 `game_start` / `level_attempt` 带 `assist: true`。

**③ 关间不停顿**
- 只在**首通且 ≥1 星**、非章末插画、存在下一关时触发；第 5、10… 关（`CHAIN_RESULT_EVERY = 5`）照旧结算页。横幅 `CHAIN_AUTO_SEC = 1.5` s，点任意处立刻开下一关，点「地图」回地图。
- 链式进入跳过关卡简报和出战准备页；`level_attempt` 带 `chained: true`。
- 每次横幅前先 `platform.onGameplayStop()`，由 `goCampaign` 发配对的 `onGameplayStart()`。
- 教学结束的横幅只在不需要毕业卡（即没有统计告知）时出现。

**⑤ 英雄礼物**
- 存档字段 `SaveData.heroGift = { defId, claimableAt, claimedAt? }`；常量在 `@nw/shared/onboarding`（`HERO_GIFT_LEVEL_ID = 'ch1_lv5'`、`HERO_GIFT_DEF_ID = 'max'`、`heroGiftClaimableAt(ts)` = 下一个 UTC 0 点）。
- `/pve/clear` 在 `ch1_lv5` 通关时（普通路径和抽查路径都算）写入，已有则不动——重打不会推迟领取时间。
- `POST /pve/hero-gift/claim`：没有礼物 404、未到点 400；**先在 `mutateSave` 里标 `claimedAt`，再 `grantCards(..., 'hero_gift')`**，所以并发 / 重放只发一次；已领过的再调用直接返回存档（幂等）。背包满走金币补偿（reason `hero_gift_inv_full`）。
- 客户端：战斗里 `max_1` 进手牌时弹「英雄 麦克斯 加入战斗！明天起正式归你」（`render/GameRenderer/unlockCallout.ts`，其它关的 `cardUnlocks` 用通用「新卡」文案；只对未通关的关卡弹）；lv5 首通结算页加一行；大厅进入时 `runHeroGift` 优先于首奖励环——到点且未领就领，领到后若仍在大厅弹说明，按钮去卡牌名册。失败静默，下次进大厅重试。
- **大厅倒计时贴纸（2026-10-15，分支 `feat/first-ten-polish`）**：有已获得未领取的礼物且未到点时，大厅「战役」入口顶边右侧贴一张纸签「英雄麦克斯：h:mm:ss 后归你」（`scenes/LobbyScene/heroGiftSticker.ts`，摆法同 PvP 按钮上的保护局贴纸），每帧刷新、文字一秒变一次；点它等于点战役入口。走到 0 时贴纸隐藏并当场调 `runHeroGift` 领取。倒计时和到点判断都用 `serverNow()`（`claimableAt` 是服务端时间，本机时钟快了会提前领、吃 400）。只在在线时显示（领取要服务端）。

### 17.8 第一轮数据后的修订（2026-10-16，分支 `feat/tutorial-free-trim`）

起因：c741bef15 上线 ~18 h 的早期数据（记忆 `cg-first-ten-redesign-2026-10-15`）。桌面教学变差（`graduate / tutorial_start` 69% → 62%，匿名 `graduate → tutorial_complete` 93% → 66%），lv2 看着像新的墙（`lv2_clear / lv2_start` 93% → 46%）。诊断：

- **教学流失在 `graduate` 之后的自由战斗**：`graduate` 改义后，到 `tutorial_complete` 的间隔从 2 s 变成 p50 55 s；能看到的流失者都在 `graduate` 后 47–64 s 离开。敌人血量 0.065、波次拖到 tick ~1285，**无聊**；另一种可能是卡在挂机冻结提示上——原来没有埋点，分不清。
- **lv2「墙」是口径假象**：1.5 s 横幅自动开 lv2，本来就要走的人也被算成 `lv2_start`。lv2 没赢的 14 个会话里 9 个在 `game_start` 后 10 s 内离开、一张牌没出，零个输局；敌人强度没改。改用 `lv2_clear / lv1_clear` 看：桌面 55% → 46%，手机 50% → 62%。

**A. 自由战斗缩短**：`ch0_tutorial` 删掉 tick > 760 的波次（原 900 / 1060 / 1240 三批），剩 10 波 26 个敌人，最后一个刷怪在 tick 800；`graduate`（~tick 270）到判胜约 18 s（原 ~40 s+，加上兜底最长 ~70 s）。弓手 tick 420 解锁不变，玩家仍有 ~13 s 用它。教学关从不进 judge，不动 `CAMPAIGN_CONTENT_REV`。

**B. 自由战斗埋点**：
- 匿名步骤 `free_idle_prompt`（挂机冻结提示弹出，每次都计）/ `free_idle_resume`（提示后出牌解冻）/ `free_won`（引擎判胜或兜底收尾，WIN 章之前）。读法：`free_won / graduate` = 自由战斗打完率；`free_idle_prompt / graduate` 高、`free_idle_resume / free_idle_prompt` 低 = 卡在提示上；`free_won` 高而 `tutorial_complete` 低 = 丢在 WIN 章到 `ch1_lv1` 的过场。
- 事件 `tutorial_idle_prompt { level_id, outcome: 'shown'|'resumed', n, tick?, wait_ms? }`（采样 1.0）：`n` = 本局第几次提示，`tick` = 弹出时的引擎 tick，`wait_ms` = 提示挂了多久（真实时间，冻结期间引擎不走）。导演回调 `TutorialConfig.onIdlePrompt`。

**C. 链式自动开局与主动开局分开**：
- 横幅回调带 `auto`：倒计时走完 = `true`，点了 = `false`。`level_attempt` 在链式进入时带 `chained: true, auto`。
- 匿名步骤 `lvN_auto`（N = 1–5，该关未通过、由横幅倒计时自动开的那次；教学结束进 `ch1_lv1` 也算）。`lvN_start` 照旧计所有开局，所以「主动开局」= `lvN_start − lvN_auto`。
- `lvN_first_play`（原来只有 lv1）扩到 lv1–5：该关未通过时本局第一次出牌。`buildHintFor` 对没有建造提示的关也返回只带 `onFirstPlay` 的配置（`BuildHintConfig.atTick` 改为可选）。
- **以后读 lv2+**：用 `lvN_clear / lvN_first_play`（真打了的人里有多少过关）和 `lvN_clear / lv(N−1)_clear`（链路保留率），不要用 `lvN_clear / lvN_start`。
- 上线顺序同 ANALYTICS §3.6g：analyticsvc 先部署，再传 CG 新包。

### 17.9 第二轮：英雄礼物提前、lv4–8 曲线抹平、教学两拍放宽（2026-10-16，分支 `feat/ch1-curve-gift`）

起因：同一份 c741bef15 早期数据（§17.8）里还有三处能马上动的：

- **英雄礼物几乎没人拿到**：lv5 只有 1 胜 6 负、4 个会话打到；D1 钩子挂在多数人到不了的地方。
- **lv4 比 lv5 难**（零养成模拟 1 星，lv5 2 星），lv6 是前 8 关最难（零养成 60%）。
- **教学建造拍、陨石拍错放仍高**：`tutorial_beat_done.wrong_drops > 0` 的占比建造拍 64%、陨石拍 59%，§15.7 把吸附放到两列之后没降下来。分不清是拖错了卡还是放错了地方。
- 顺带查了「CG 会话 locale 全是 en」：CG SDK 和 `navigator.language` 都没给过 zh / de，**不是 bug**，不改。

**A. 英雄礼物挪到 lv3**
- `@nw/shared/onboarding` `HERO_GIFT_LEVEL_ID = 'ch1_lv5'` → `'ch1_lv3'`。服务端 `/pve/clear` 写礼物、客户端战斗内英雄文案、大厅贴纸都跟着这个常量走，不用另改。
- `ch1_lv3.json` 加 `cardUnlocks: [{ atTick: 150, cardId: 'max_1' }]`（和 lv5 一样，开局不久英雄进手牌）；lv5 的 `max_1` 解锁保留——英雄在 lv5 再出一次没坏处，文案走通用「新卡」只在未通关时弹，而 lv3 已经弹过英雄文案。
- lv3 首通走的是关间横幅（第 3 关不是 5 的倍数），原来的「明天来领 Max」只写在结算页上，到不了玩家眼前。现在 `ChainBannerSpec.giftLine`：横幅在新卡行下面多一行金色字（`heroGift.result`，超宽按比例缩），倒计时从 `CHAIN_AUTO_SEC = 1.5` s 延到 `CHAIN_GIFT_AUTO_SEC = 4` s，让人读得完。结算页那条路径照旧（非首通 / 0 星不会有这行）。
- 已经在 lv5 之前、但通过 lv3 的老玩家：他们的 lv3 首通早过了，拿不到——接受，CG 上线才一天。

**B. lv4–8 曲线**（关卡 JSON，`enemyScale` hp / damage）

| 关 | 原 | 新 | 其它 |
|---|---|---|---|
| lv4 | 0.95 / 0.95 | 0.85 / 0.85 | |
| lv6 | 1.15 / 1.08 | 0.9 / 0.85 | tick 1170 两侧 `lena` 2→1、tick 1440 两侧 `max` 2→1 |
| lv7 | 0.95 | 0.88 | |
| lv8 | 0.82 | 0.7 | |

零养成（fresh）模拟，5 个种子：

| 关 | 改前 | 改后 |
|---|---|---|
| lv1–2 | 2★ 100% | 2★ 100% |
| lv3 | 3★ 100% | 2★ 100%（英雄进场后战斗变长，星数含时间分） |
| lv4 | 1★ 100% | 2★ 100% |
| lv5 | 2★ 100% | 2★ 100% |
| lv6 | 60% | 1★ 80% |
| lv7 | 80% | 1★ 100% |
| lv8 | 80% | 1★ 80% |

lv6 种子 65537 怎么调都输（tick ~1695 场上 ~30 个敌人，模拟 AI 出牌顺序的问题）；lv8 种子 65537 是僵持超时（`reachedGameOver: false`，基地满血），都算模拟器假象，不再往下压。`client/test/difficulty/baseline.json` 已重钉。

内容版本：`CAMPAIGN_CONTENT_REV` 2 → 3，`ch1_lv3/4/6/7/8` 标 3（§17.2 机制：旧包 judge 不抽这几关，旧包提交跳过抽查）。

**C. 教学两拍放宽 + 错放拆分**
- 建造拍、陨石拍：引导的那张卡**放在哪都算**，吸到目标（塔吸到目标列，陨石吸到 `meteorAnchor`）；拖的不是那张卡照旧拒绝并放幽灵手。`BUILDING_SNAP_COLS` / `METEOR_SNAP_CELLS` 删除。
- 出兵拍不变（`LANE_SNAP_COLS = 1`）：这一拍教的就是「放在哪条路就走哪条路」。
- `tutorial_beat_done` 多两个字段：`wrong_card`（拖了别的卡）、`wrong_spot`（对的卡放错地方，改后只会出现在出兵拍）；`wrong_drops = wrong_card + wrong_spot` 保留，旧口径能接着比。事件属性不走白名单，analyticsvc 不用改。
- 读法：改后建造 / 陨石拍的 `wrong_drops` 全是 `wrong_card`；若仍高，说明问题是「认不出要拖哪张」，下一步该在手牌上做文章（高亮 / 只留那一张可拖），而不是继续放宽落点。

**没做**：结算页插屏广告的门控（§15 记过，Basic Launch 期间无害）留到 Full Launch 前。

### 17.10 评估结论（2026-10-20，CG 已于 10-17 关闭）

数据：prod `funnel_anon_daily`（`platform:'crazygames'`，按 `version|device` 拆），新号回访用 metaserver `accounts.activeDays`（相对注册日的天数偏移，`[0,3]` = 第 3 天回来过）。三个版本各跑了约 1.5 天，每格 n≈150（桌面）/ 40–90（手机），只能看大方向。

| 每 100 个 `tutorial_start` | 73847e183（§15） | c741bef15（§17） | 7aeaf1d60（§17.8/17.9） |
|---|---|---|---|
| 桌面 `alive_60s / open` | 53% | 55% | 60% |
| 桌面 graduate | 69 | 63 | 67 |
| 桌面 lv1_clear | 31 | 28 | 36 |
| 桌面 lv3_clear | 11 | 7 | 11 |
| 桌面 lv5_clear | 4 | 2 | 4 |
| 手机 `alive_60s / open` | 57% | 62% | 63% |
| 手机 lv1_clear | 26 | 46 | 49 |
| 手机 lv3_clear | 5 | 14 | 26 |
| 手机 lv5_clear | 3 | 6 | 9 |

- **§17 对手机有效，对桌面基本没用。** 手机打到 lv3 的比例 5% → 26%，桌面持平（11%）。§17.8 去掉教学里冗长的自由战，抵消了 c741bef15 在桌面上的退步，但没有超过 §15。
- **教学本身还在丢三分之一。** 最新版桌面 149 个 `tutorial_start` 里只有 100 个到 graduate、75 个在 lv1 打出了第一张牌。出兵拍 → 建造拍那一步约丢 18%，和 Newgrounds 看到的位置一样。
- **`alive_60s / open` 两端都在 60% 上下**，没到 WEB_PORTALS §1 的 65%。
- **次日回访是 0，改版前后都一样。** 10-09..10-16 的 CG 新号约 1,600 个，注册后任何一天回来过的不到 10 个；10-15 注册的 193 个（第二天游戏还在线）一个都没回来；`return_launch` 每个版本 1 次。CG 自己报的 D1 也只有 0.12% / 0.79%，所以不是统计口径的问题。lv3 英雄礼物和 lv5 Max 两个「明天来拿」的钩子触达的人太少，没起作用。
- **奖励闭环几乎没人走到**：最新版 `gift_shown` 合计 10、`gacha_pull` 5。

**结论**：前十分钟的重做把留下来的人往深处带了（尤其手机），但没解决两件事：① 第一分钟就走的人仍有约 40%；② 留下来的人没有理由第二天再来。门户评分里 ② 是硬伤（D1 两端都只拿 2 分，3 分要 2.3–3.8%，我们差一个数量级），继续磨教学的边际收益很小。下一步该讨论「玩家第二天回来的理由是什么」（PvP、赛季、每日目标、离线收益……），而不是接着压 lv1–3 的难度。


## 18. 第一关不能输：手牌非单位上限（2026-10-20，分支 `claude/lv1-unlosable-656ac7`）

背景：CORE_LOOP_VALIDATION §3.1 要求「只会放兵、不造建筑」的玩家也能在约 60 秒内打赢 `ch1_lv1`。CG 上 lv1 的 981 次尝试里有 190 次输、约 290 次中途关页面；输的人大多一座建筑都没造。

### 18.1 根因：手牌被非单位卡堵死

- `ch1_lv1` 的 loadout 是 步兵 / 弓手 / 箭塔 / 陨石 / 兵营，5 张里 3 张不是单位。
- 发牌是 `UniformCardDrawPolicy` 均匀抽。只放兵的玩家打出去的永远是单位，补进来的有 3/5 概率是非单位。
- 结果：开局约 9 s 后 6 格手牌基本都是箭塔 / 陨石 / 兵营，玩家没有兵可放，墨水攒满也没用。
- 难度模拟器的 AI 会先造塔、会放陨石，所以以前的 sim 测不出这一点（它在 lv1 一直 100% 3★）。

### 18.2 改动（最小改动，关卡 JSON 一处开关 + 一处星级门槛）

- 新关卡字段 `maxNonUnitCardsInHand?: number`（`LevelDefinition` / `levelSchema` 校验 ≥ 0）。补牌时其余 5 格里非单位卡已达上限，这一张就只从 loadout 里的单位卡里抽。
  - 只有设了这个字段的关才走新逻辑；没设的关 PRNG 消耗与以前逐字节相同（金色回放全过）。
  - 实现：`UniformCardDrawPolicy.draw(heldNonUnits)` + `Hand.countNonUnits(exceptIndex)`，调用点是补牌（`hand.ts`）和开局发牌（`step.ts`）两处。
- `ch1_lv1.json`：`"maxNonUnitCardsInHand": 2`；`starThresholds` `[1,60,82]` → `[1,50,82]`。
  - 后者的原因：守住满血（hp 分 50）但打得不快的通关原来只有 1★，现在是 2★；3★ 仍然要打得快。
  - 波次、`enemyScale`、`startInk`、`inkRegenMult`、loadout 一律不动。
- `CAMPAIGN_CONTENT_REV` 3 → 4，`ch1_lv1: 4`。**服务端、网关、客户端要一起部署**（同 §17.6）。
- 比较过、没采用的：上限 1（结果差不多，但更像「不给你发塔」）；`enemyScale.hp` 0.5（随机车道 4 s 间隔仍输 2/5，且正常玩家通关压到 45 s 以下）。

### 18.3 验证：headless 引擎 + 脚本玩家

`client/test/scriptedPlayers.ts` 用真实引擎逐 tick 跑几种「新手」打法，`gapSec` 是两次出牌的最短间隔（人第一次玩大约 2–4 s 拖一张）：

- `idle`：一张牌都不出。
- `units-react`：只放兵，放到离我方基地最近的敌人所在车道。
- `units-random`：只放兵，车道随机。
- `units-one-lane`：只放兵，全放一条车道。
- `build-then-units`：先在最危险的车道造一座箭塔，之后只放兵。

5 个评估种子（`EVAL_SEEDS`），每格写「胜/负 用时」：

| 打法 | 改前 1.5 s | 改前 2.5 s | 改后 1.5 s | 改后 2.5 s | 改后 4 s |
|---|---|---|---|---|---|
| idle | — | 负 33 s ×5 | — | **负 33 s ×5** | — |
| units-react | 负 ×5（35–46 s） | 负 ×5 | **胜 ×5，39–47 s，满血** | **胜 ×5，42–49 s，满血，2★** | 胜 ×5，55–68 s（剩 26–76 血） |
| units-random | 负 ×5 | 负 ×5 | 胜 ×5，39–44 s | 胜 ×5，49–58 s（剩 52–88 血） | 胜 1 / 负 4 |
| units-one-lane | 负 ×5 | 负 ×5 | 负 ×5 | 负 ×5 | 负 ×5 |
| build-then-units | 胜 2 / 负 3 | 负 ×5 | 胜 ×5，42–55 s，满血 | **胜 ×5，42–56 s，满血，2★** | 胜 ×5，53–70 s |
| 难度模拟器 AI | 胜 ×5，33–47 s | | 胜 ×5，33–36 s，2–3★ | | |

- 只放兵、跟着敌人放的玩家现在每个种子都赢，用时 40–50 s；正常玩家（先造塔）42–56 s，在 45–75 s 目标附近。
- 不出牌照样输（33 s），这一关没变成白送。
- 全放一条车道仍然输：另外几条车道等于没人守，和 idle 一样。这是「完全没看敌人从哪来」的玩法，不在这次的目标里。
- 回归测试：`client/test/difficulty/ch1Lv1Floor.test.ts`（idle 输、units-react 1.5/2.5 s 全胜、units-random 2.5 s 全胜、build-then-units 35–75 s 全胜）；引擎侧 `hand-nonunit-cap.test.ts`。

**真机核对（本机 Chrome，CrazyGames 构建 `start:crazygames`，新访客）**：教学 → 链式横幅 → `ch1_lv1`。开局手牌 4 兵 + 箭塔 + 陨石；全程只拖兵（35 张，步兵 / 弓手），**游戏内 40.3 s 满血通关、2★**，整局手里非单位卡最多 2 张。把这局的录像命令拿到 headless 引擎重放，结果一致（胜、tick 1209、血 100）。

### 18.4 打开游戏 → 第一场 `ch1_lv1`：约 40 s，不用砍

CG / 门户构建（`entryNoticeOnly`）上新访客的路径：

1. 加载完直接进教学战斗。没有年龄门槛、没有同意墙（`gateConsent` 直接 `next()`）。
2. 教学三拍：拖步兵 → 箭塔放到发光格 → 陨石砸人群，然后一小段自由战。§13.1 的中位数是 32 s；这次真机跑下来游戏时钟 0:28。
3. 教学赢了以后接 `ch1_lv1`，分两种情况：
   - 非 EEA：毕业卡带统计说明脚注，4 s 自动继续（没有脚注时 2.5 s）。
   - EEA：链式横幅「Next: …」，1.5 s 自动继续（这次真机走的是这条）。
4. 进 `ch1_lv1`。

合计约 35–45 s（加载 + 约 32 s 教学 + 1.5–4 s 过场），远低于 2 分钟，所以这次不砍流程。

真机墙钟测不准：自动化的 Chrome 标签页里 `requestAnimationFrame` 只有约 1.5 fps，游戏时间比墙钟慢约 8 倍。上面的数字是游戏时钟加固定的 UI 停留时间算出来的。

**`gdpr_consent` 之后约 11% 的会话结束，不是同意弹窗挡人**：

- 非 EEA 玩家的 `gdpr_consent` 是毕业卡脚注被看到时记的：`onFootnoteShown` → `acknowledgeStatsNotice` → `recordConsent(true, {mode:'notice'})`。
- 所以这个事件正好落在「教学赢了 → lv1 开打」的接缝上。在它之后结束的会话，是教学打完就走的人。
- 这张卡不拦人：4 s 自动继续，也没有按钮要点。
- EEA 的同意条是第一次到大厅时的非阻塞横条。CG 上新访客从教学直接进 lv1，lv1 之前根本不经过大厅。
- 合规文案和记录一律不动。

### 18.5 这次没解决的

- §15.3 的数据：lv1 中途离开的人一张牌都没出。手牌上限救的是「放了兵还输」的那 190 人，救不了「一张不出」的那批。后者靠的是 §15.3 的空闲提示（ghost hand）。
- `units-random` 在 4 s 间隔下仍然 4/5 输：牌出得又慢又不看车道，就守不住。要不要再放宽，等真人数据。

## 19. Playgama 第 1 拍流失：补埋点 + 第 1 拍必过（2026-11-10，分支 `feat/tutorial-beat1`）

### 19.1 数据

Playgama 遥测（`get_game_telemetry_session_facts`，抽 100 个到过 `beat_unit` 的会话；原始返回存在 [`data/playgama-telemetry-2026-11-10/`](data/playgama-telemetry-2026-11-10/README.md)）：

- 61 个到了 `beat_building`，1 个跳过，**38 个停在第 1 拍**。
- 这 38 个里 23 个**一次输入都没有**（没有 `first_input`），15 个碰过屏幕但没放成。只有 4 个是手机。
- 38 个里 30 个所有事件都在同一批上报里，也就是 30 s 内就走了；看到提示时的墙钟中位数 6 s。

在 Playgama QA 工具的 iframe 里用全新存档实测：拖步兵到车道、点选后点棋盘放塔都正常——**不是输入坏了**，是行为问题：多数人根本没碰，碰了的人有一部分没放对地方。

### 19.2 改动

**A. 埋点**（这次之前分不清「碰了没放成」是哪一种）：

- 新匿名漏斗步 `beat_unit_press`：第 1 拍提示在时，第一次按下手牌或点棋盘。
- 新匿名漏斗步 `beat_unit_reject`：第 1 拍里一次出牌被拒（B 之后只剩拖错卡这一种；拖出棋盘外是取消，不算）。
- 两步每会话各记一次，白名单同步到客户端 `ANONYMOUS_FUNNEL_STEPS`、analyticsvc `ANON_FUNNEL_STEPS`、openapi 两处枚举、生成的路由、ops 标签。
- Playgama 遥测转发 `tutorial_beat_done`（`beat`、`idle_ms`、`ghost_shown`、`wrong_card`、`wrong_spot`），漏斗步照旧按名字自动转发。

**B. 碰了的人必过**：

- 第 1 拍的引导卡（步兵）放在棋盘任意位置都算对，吸到第 4 道——和第 2、3 拍（§17.9）一致。原来是「左右差 1 道以内」。拖错卡仍然弹回。
- 第 1 拍提示在、手上没选牌时，直接点亮起的第 4 道就等于放了步兵。给只会点、不会拖的人一条路。

**C. 给不碰的人**：

- 第 1 拍的幽灵卡示范**立刻**开始（`IDLE_GHOST_SEC = [0, 2, 4]`），不再等 2 s——不碰的人看到提示 6 s 内就走了。
- 每一拍提示在时，引导卡之外的手牌压暗，只剩引导卡亮着、呼吸。

仍然**不代打**（§3.2）：示范只是演示，牌要玩家自己放。

### 19.3 怎么看结果

- `beat_unit` → `beat_unit_press`：碰的比例。C 改得有没有用看这里。
- `beat_unit_press` → `beat_building`：碰了就过的比例，B 之后应接近 100%。
- `beat_unit_reject` 还很多：说明还有拖错卡的，再看 `tutorial_beat_done.wrong_card`。
- 提醒（§17.10）：大头是 D1 留存，教学再磨边际有限；这次只修第 1 拍这一个断崖。
