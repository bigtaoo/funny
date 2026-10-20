# 决策日志（ADR）

> 状态：实现中 · 权威：本文 · 更新：2026-09-03

记录**会造成文档间漂移**的关键拍板：改数值口径、改命名、改架构、废弃旧方案。
每条 ADR 注明：日期、决策、影响的文档、为什么。新拍板追加在末尾，不改旧条目（要改就加一条新的 *Supersedes*）。

格式：`ADR-NNN 标题 — 状态(Accepted/Superseded) — 日期`（`Proposed` = 已登记、未拍板的候选提案，不代表当前实现，实施前需另开确认）
> **2026-08-17 拆分**：原文件 803 行，ADR 正文按编号搬进两个分册，本文保留索引。编号/标题/锚点全部未变。
> **新拍板追加到 [`DECISIONS_ADR-086-onward.md`](DECISIONS_ADR-086-onward.md) 末尾**，并在下表补一行。

---

## ADR 索引（共 88 条 = 87 个编号 + 一条字母子条 ADR-026b）

> **计数由脚本核对**（`grep -cE '^\| \[ADR-' DECISIONS.md`）。2026-09-03 审计时标题写着「共 69 条」而实际有 79 行，且 ADR-079 有正文没索引行——本文自己那条「新增条目要同时往这张表里加一行」的规矩失效了一次。

| 编号 | 决策 | 状态 | 日期 |
|---|---|---|---|
| [ADR-001](DECISIONS_ADR-001-040.md#adr-001-战斗数值单一可信源--configts--accepted--2026-06-21) | 战斗数值单一可信源 = `config.ts` | Accepted | 2026-06-21 |
| [ADR-002](DECISIONS_ADR-001-040.md#adr-002-局内货币重命名-coins--ink--accepted--2026-06-13) | 局内货币重命名 `coins → ink` | Accepted | 2026-06-13 |
| [ADR-003](DECISIONS_ADR-001-040.md#adr-003-阵营色--我蓝敌红v03--accepted--2026-06-14) | 阵营色 = 我蓝敌红（v0.3） | Accepted | 2026-06-14 |
| [ADR-004](DECISIONS_ADR-001-040.md#adr-004-服务端进程拆分gateway--matchsvc-独立--accepted--2026-06-14s1-m5) | 服务端进程拆分（gateway / matchsvc 独立） | Accepted | 2026-06-14 |
| [ADR-005](DECISIONS_ADR-001-040.md#adr-005-应用进程口径--8-个--superseded-by-adr-080--2026-06-21) | 应用进程口径 = 8 个 | Superseded by ADR-080 | 2026-06-21 |
| [ADR-006](DECISIONS_ADR-001-040.md#adr-006-pve-数据走服务器权威方案-b--accepted--2026-06-pve_integrity_plan-8) | PvE 数据走服务器权威（方案 B） | Accepted | 2026-06 |
| [ADR-007](DECISIONS_ADR-001-040.md#adr-007-slg-围攻--双方预布兵确定性自动战斗--accepted--2026-06-20g3) | SLG 围攻 = 双方预布兵确定性自动战斗 | Accepted | 2026-06-20 |
| [ADR-008](DECISIONS_ADR-001-040.md#adr-008-叙事铁律两本笔记本东西不混搭--accepted) | 叙事铁律：两本笔记本，东西不混搭 | Accepted | — |
| [ADR-009](DECISIONS_ADR-001-040.md#adr-009-经济养成体系体力--合成树--等值广告金币--accepted--2026-06-21) | 经济/养成体系：体力 + 合成树 + 等值广告金币 | Accepted | 2026-06-21 |
| [ADR-010](DECISIONS_ADR-001-040.md#adr-010-装备升级--概率强化取代5-件确定性合成升级--accepted--2026-06-21) | 装备升级 = 概率强化（取代"5 件确定性合成升级"） | Accepted | 2026-06-21 |
| [ADR-011](DECISIONS_ADR-001-040.md#adr-011-留存系统--不新增金币龙头--accepted--2026-06-21) | 留存系统 = 不新增金币龙头 | Accepted | 2026-06-21 |
| [ADR-012](DECISIONS_ADR-001-040.md#adr-012-装备生命周期有限回收--库存上限--3-槽确认--accepted--2026-06-21) | 装备生命周期：有限回收 + 库存上限 + 3 槽确认 | Accepted | 2026-06-21 |
| [ADR-013](DECISIONS_ADR-001-040.md#adr-013-合规拆分为-global--cn-两份海外先行--accepted--2026-06-21) | 合规拆分为 Global / CN 两份，海外先行 | Accepted | 2026-06-21 |
| [ADR-014](DECISIONS_ADR-001-040.md#adr-014-活动live-ops--叠加既有系统的受控容器不新增金币龙头--accepted--2026-06-21) | 活动/Live-ops = 叠加既有系统的受控容器，不新增金币龙头 | Accepted | 2026-06-21 |
| [ADR-015](DECISIONS_ADR-001-040.md#adr-015-文档缺口补全实现前收口--accepted--2026-06-21) | 文档缺口补全（实现前收口） | Accepted | 2026-06-21 |
| [ADR-016](DECISIONS_ADR-001-040.md#adr-016-角色卡--6-张涛3现有兵转具名锚点--anna3新画变体--accepted--2026-06-21) | 角色卡 = 6 张（涛3＝现有兵转具名·锚点 + Anna3＝新画变体） | Accepted | 2026-06-21 |
| [ADR-017](DECISIONS_ADR-001-040.md#adr-017-装备洗练--技能槽-02--2-条可锁定重洗抽卡与皮肤共池--accepted--2026-06-21) | 装备洗练 = 技能槽 0–2 + 2 条可锁定重洗；抽卡与皮肤共池 | Accepted | 2026-06-21 |
| [ADR-018](DECISIONS_ADR-001-040.md#adr-018-海外分级自定为-13不面向儿童--accepted--2026-06-21) | 海外分级自定为 13+（不面向儿童） | Accepted | 2026-06-21 |
| [ADR-019](DECISIONS_ADR-001-040.md#adr-019-多区域部署--meta-共享--对战层按区隔离--中国独立--accepted--2026-06-23) | 多区域部署 = Meta 共享 + 对战层按区隔离 + 中国独立 | Accepted | 2026-06-23 |
| [ADR-020](DECISIONS_ADR-001-040.md#adr-020-跨平台账号钱包隔离边界--accepted--2026-06-23) | 跨平台账号/钱包隔离边界 | Accepted | 2026-06-23 |
| [ADR-021](DECISIONS_ADR-001-040.md#adr-021-独立-socialsvc--第五公网面推翻-soc1--accepted--2026-06-28) | 独立 socialsvc = 第五公网面，推翻 SOC1 | Accepted | 2026-06-28 |
| [ADR-022](DECISIONS_ADR-001-040.md#adr-022-slg-主城建筑系统--仿三战书桌内政资源--4-地块--1-铜币建筑赛季清空--accepted--2026-06-30) | SLG 主城建筑系统 = 仿三战书桌内政；资源 = 4 地块 + 1 铜币；建筑赛季清空 | Accepted | 2026-06-30 |
| [ADR-023](DECISIONS_ADR-001-040.md#adr-023-服务端契约从运行时解析改为构建期代码生成--accepted--2026-06-30) | 服务端契约从「运行时解析」改为「构建期代码生成」 | Accepted | 2026-06-30 |
| [ADR-024](DECISIONS_ADR-001-040.md#adr-024-slg-世界地图配色--纸底地形--motif-载类型归属只用彩色描边wash--accepted--2026-07-01) | SLG 世界地图配色 = 纸底地形 + motif 载类型；归属只用彩色描边/wash | Accepted | 2026-07-01 |
| [ADR-025](DECISIONS_ADR-001-040.md#adr-025-slg-主城--真占-339-格实体封路--一体防守--计-9-格--accepted--2026-07-02) | SLG 主城 = 真占 3×3=9 格实体（封路 + 一体防守 + 计 9 格） | Accepted | 2026-07-02 |
| [ADR-026](DECISIONS_ADR-001-040.md#adr-026-slg-建筑攻防--血量--逐队守军波次--攻城值延迟结算--accepted--2026-07-02) | SLG 建筑攻防 = 血量 + 逐队守军波次 + 攻城值延迟结算 | Accepted | 2026-07-02 |
| [ADR-026b](DECISIONS_ADR-001-040.md#adr-026b-拍卖物品交割退回--escrow-out--系统邮件废弃溢出暂存区--accepted--2026-07-02) | 拍卖物品交割/退回 = escrow-out + 系统邮件（废弃"溢出暂存区"） | Accepted | 2026-07-02 |
| [ADR-027](DECISIONS_ADR-001-040.md#adr-027-品牌-logo--盾徽--文具三笔蓝主导--无字大小双版本--accepted--2026-07-02) | 品牌 Logo = 盾徽 + 文具三笔（蓝主导 / 无字）；大小双版本 | Accepted | 2026-07-02 |
| [ADR-028](DECISIONS_ADR-001-040.md#adr-028-盲盒进阶变现--软保底--限定池-5050-歪命运点--月卡新手包--accepted--2026-07-02) | 盲盒进阶变现 = 软保底 + 限定池 50/50 歪+命运点 + 月卡/新手包 | Accepted | 2026-07-02 |
| [ADR-029](DECISIONS_ADR-001-040.md#adr-029-slg-世界地图渲染从正交方格改为等距菱形投影--accepted--2026-07-02) | SLG 世界地图渲染从正交方格改为等距菱形投影 | Accepted | 2026-07-02 |
| [ADR-030](DECISIONS_ADR-001-040.md#adr-030-深化金币-sink洗练金币化--slg-便利--外观广度-pve-多人副本--slg-新手区毕业软过渡--accepted--2026-07-03) | 深化金币 sink（洗练金币化 / SLG 便利 / 外观广度）+ PvE 多人副本 + SLG 新手区毕业软过渡 | Accepted | 2026-07-03 |
| [ADR-031](DECISIONS_ADR-001-040.md#adr-031-订阅卡全局单卡门控--年卡九折-商店图标卡网格--accepted--2026-07-03) | 订阅卡全局单卡门控 + 年卡（九折）+ 商店图标卡网格 | Accepted | 2026-07-03 |
| [ADR-032](DECISIONS_ADR-001-040.md#adr-032-slg-大地图尺寸-500500--地块等级-1-10--取消无产出中立地--accepted--2026-07-04) | SLG 大地图尺寸 500×500 + 地块等级 1-10 + 取消无产出中立地 | Accepted | 2026-07-04 |
| [ADR-033](DECISIONS_ADR-001-040.md#adr-033-slg-国家版图三战式环带布局--等级险地与国家身份绑定--superseded-by-adr-034--2026-07-05) | SLG 国家版图三战式环带布局 + 等级/险地与「国家身份」绑定 | Superseded by ADR-034 | 2026-07-05 |
| [ADR-034](DECISIONS_ADR-001-040.md#adr-034-slg-国家版图改为环形分层结构6-出生州3-资源州1-核心州-地形隔离城池体系拍板--accepted--2026-07-05) | SLG 国家版图改为环形分层结构（6 出生州+3 资源州+1 核心州）+ 地形隔离/城池体系拍板 | Accepted | 2026-07-05 |
| [ADR-035](DECISIONS_ADR-001-040.md#adr-035-地图编辑器游戏渲染对齐河山可分--城池按级出图与占地--accepted--2026-07-06) | 地图编辑器/游戏渲染对齐：河/山可分 + 城池按级出图与占地 | Accepted | 2026-07-06 |
| [ADR-036](DECISIONS_ADR-001-040.md#adr-036-场景切换动画收窄到进出对局进出-slg四处--遮罩改纸色调--accepted--2026-07-12) | 场景切换动画收窄到「进出对局/进出 SLG」四处 + 遮罩改纸色调 | Accepted | 2026-07-12 |
| [ADR-037](DECISIONS_ADR-001-040.md#adr-037-占领行军接入-pve-战斗--占领倒计时延迟落地镜像-adr-026--accepted--2026-07-13) | 占领行军接入 PvE 战斗 + 占领倒计时（延迟落地，镜像 ADR-026） | Accepted | 2026-07-13 |
| [ADR-038](DECISIONS_ADR-001-040.md#adr-038-废弃-collectionscene皮肤装备关系从全局单槏位改为逐卡独立--accepted--2026-07-13) | 废弃 `CollectionScene`，皮肤装备关系从全局单槏位改为逐卡独立 | Accepted | 2026-07-13 |
| [ADR-039](DECISIONS_ADR-001-040.md#adr-039-slg-连地占领硬性规则宗门级判定含首府桥栈道-accepted--2026-07-14) | SLG 连地占领硬性规则（宗门级判定，含首府/桥栈道） | Accepted | 2026-07-14 |
| [ADR-040](DECISIONS_ADR-001-040.md#adr-040-metaserver-openapiyml-按域拆分为-fragment合并生成服务不拆-accepted--2026-07-14) | metaserver `openapi.yml` 按域拆分为 fragment，合并生成（服务不拆） | Accepted | 2026-07-14 |
| [ADR-041](DECISIONS_ADR-041-069.md#adr-041-主城点击直达-desk去掉城池菜单弹窗-清理主城手动防守配置残留--accepted--2026-07-18) | 主城点击直达 Desk（去掉城池菜单弹窗）+ 清理主城「手动防守配置」残留 | Accepted | 2026-07-18 |
| [ADR-042](DECISIONS_ADR-041-069.md#adr-042-家族加入改为需-leaderelder-审批解决-social_svc_design-8-o1-accepted--2026-07-18) | 家族加入改为需 leader/elder 审批（解决 SOCIAL_SVC_DESIGN §8 O1） | Accepted | 2026-07-18 |
| [ADR-043](DECISIONS_ADR-041-069.md#adr-043-角色卡升级从连续-xp-曲线改为离散五合一融合--背包-150500-扩容--accepted--2026-07-19) | 角色卡升级从连续 XP 曲线改为离散五合一融合 + 背包 150→500 扩容 | Accepted | 2026-07-19 |
| [ADR-044](DECISIONS_ADR-041-069.md#adr-044-cityscenehome-desk开关改为-scenemanager-覆盖层不再重建-worldmapscene--accepted--2026-07-20) | CityScene（Home Desk）开关改为 SceneManager 覆盖层，不再重建 WorldMapScene | Accepted | 2026-07-20 |
| [ADR-045](DECISIONS_ADR-041-069.md#adr-045-累计充值商城可见自主领取非静默邮件-退款扣计数器--不回填历史--accepted--2026-07-21) | 累计充值：商城可见自主领取（非静默邮件）+ 退款扣计数器 + 不回填历史 | Accepted | 2026-07-21 |
| [ADR-046](DECISIONS_ADR-041-069.md#adr-046-slg-覆盖层扩展到全部子界面从世界地图打开的任何界面返回时都不重建地图--accepted--2026-07-21) | SLG 覆盖层扩展到全部子界面：从世界地图打开的任何界面返回时都不重建地图 | Accepted | 2026-07-21 |
| [ADR-047](DECISIONS_ADR-041-069.md#adr-047-行军疲劳绑定行军实例非队伍-只做距离消耗不做静止回复--accepted--2026-07-21) | 行军疲劳：绑定行军实例（非队伍）+ 只做距离消耗，不做静止回复 | Accepted | 2026-07-21 |
| [ADR-048](DECISIONS_ADR-041-069.md#adr-048-slg-兵力池统一basetroopstock-并入-playerworldtroops补记-adr--accepted--2026-07-22) | SLG 兵力池统一：`baseTroopStock` 并入 `playerWorld.troops`（补记 ADR） | Accepted | 2026-07-22 |
| [ADR-049](DECISIONS_ADR-041-069.md#adr-049-slg-地图尺寸-500500--15001500对齐主流-slg-accepted--2026-07-22) | SLG 地图尺寸 500×500 → 1500×1500（对齐主流 SLG） | Accepted | 2026-07-22 |
| [ADR-050](DECISIONS_ADR-041-069.md#adr-050-装备分解新增稀有度门槛史诗-epic-永不可分解不论等级--accepted--2026-07-22) | 装备分解新增稀有度门槛：史诗 Epic 永不可分解，不论等级 | Accepted | 2026-07-22 |
| [ADR-051](DECISIONS_ADR-041-069.md#adr-051-slg-实时野战遭遇系统停留驻扎拆分--redis-逐格行军--玩家建筑层--accepted--2026-07-24) | SLG 实时野战遭遇系统：停留/驻扎拆分 + Redis 逐格行军 + 玩家建筑层 | Accepted | 2026-07-24 |
| [ADR-052](DECISIONS_ADR-041-069.md#adr-052-f2p-月度金币产出基线从-300-重定为-29008700补跑总产出核算--accepted--2026-07-27) | F2P 月度金币产出基线从 "~300" 重定为 "~2,900–8,700"（补跑总产出核算） | Accepted | 2026-07-27 |
| [ADR-053](DECISIONS_ADR-041-069.md#adr-053-行军疲劳预算改为地图比率制修复-adr-047-vs-adr-049-的漂移--accepted--2026-07-27) | 行军疲劳预算改为地图比率制，修复 ADR-047 vs ADR-049 的漂移 | Accepted | 2026-07-27 |
| [ADR-054](DECISIONS_ADR-041-069.md#adr-054-slg-险地持久材料掉率下调408级修复-adr-049-引入的经济稀释破线--accepted--2026-07-27) | SLG 险地持久材料掉率下调（4→0.8/级）修复 ADR-049 引入的经济稀释破线 | Accepted | 2026-07-27 |
| [ADR-055](DECISIONS_ADR-041-069.md#adr-055-工具协作方向改为-electron-桌面壳--本地-git取代-animator-云工作区同步桥--accepted--2026-07-28) | 工具协作方向改为 Electron 桌面壳 + 本地 git，取代 animator 云工作区同步桥 | Accepted | 2026-07-28 |
| [ADR-056](DECISIONS_ADR-041-069.md#adr-056-equippedflags-改全服务器权威put-save-整个下线--accepted--2026-07-28) | `equipped`/`flags` 改全服务器权威，`PUT /save` 整个下线 | Accepted | 2026-07-28 |
| [ADR-057](DECISIONS_ADR-041-069.md#adr-057-内容治理体系敏感词归一化--词库外部化--举报处理闭环--信誉分分级处罚--审核申诉后台--accepted--2026-07-29) | 内容治理体系（敏感词归一化 + 词库外部化 + 举报处理闭环 + 信誉分分级处罚 + 审核/申诉后台） | Accepted | 2026-07-29 |
| [ADR-058](DECISIONS_ADR-041-069.md#adr-058-客户端出站请求全局限速-5秒--补齐-metaserver-超时--三个-slg-社群场景补齐-busy-锁按钮置灰--accepted--2026-08-01) | 客户端出站请求全局限速 5/秒 + 补齐 metaserver 超时 + 三个 SLG 社群场景补齐 busy 锁/按钮置灰 | Accepted | 2026-08-01 |
| [ADR-059](DECISIONS_ADR-041-069.md#adr-059-物品唯一id溯源范围--装备角色卡补溯源字段材料皮肤称号维持数量计数去重集合--accepted--2026-08-04) | 物品唯一id/溯源范围 — 装备/角色卡补溯源字段，材料/皮肤/称号维持数量计数/去重集合 | Accepted | 2026-08-04 |
| [ADR-060](DECISIONS_ADR-041-069.md#adr-060-slg-世界地图新增两档归属色宗门成员紫-盟友宗门琥珀--accepted--2026-08-08) | SLG 世界地图新增两档归属色：宗门成员（紫）/ 盟友宗门（琥珀） | Accepted | 2026-08-08 |
| [ADR-061](DECISIONS_ADR-041-069.md#adr-061-皮肤实例化落地item_identity_designmd-任务1真实例--玩家主动出售拍卖挂单契约不变--accepted--2026-08-08) | 皮肤实例化落地（ITEM_IDENTITY_DESIGN.md 任务1）：真实例 + 玩家主动出售，拍卖挂单契约不变 | Accepted | 2026-08-08 |
| [ADR-062](DECISIONS_ADR-041-069.md#adr-062-pvp-攻打真人领地复用占领倒计时不再即时易主-修复已占领地块的资源类型不显示--accepted--2026-08-09) | PvP 攻打真人领地复用占领倒计时（不再即时易主）+ 修复已占领地块的资源类型不显示 | Accepted | 2026-08-09 |
| [ADR-063](DECISIONS_ADR-041-069.md#adr-063-装备强化主词条倍率改非线性递增表--78-引入掉级风险--accepted--2026-08-10) | 装备强化：主词条倍率改非线性递增表 + +7/+8 引入掉级风险 | Accepted | 2026-08-10 |
| [ADR-064](DECISIONS_ADR-041-069.md#adr-064-装备背包库存硬上限由-300-提升至-1000--accepted--2026-08-10) | 装备背包库存硬上限由 300 提升至 1000 | Accepted | 2026-08-10 |
| [ADR-065](DECISIONS_ADR-041-069.md#adr-065-引擎战斗数值全面定点化所有连续型战斗数值-fp_scale1000统一复用现有定点域--accepted--2026-08-12) | 引擎战斗数值全面定点化（所有连续型战斗数值 ×FP_SCALE=1000，统一复用现有定点域） | Accepted | 2026-08-12 |
| [ADR-066](DECISIONS_ADR-041-069.md#adr-066-8-个-cd-workflow-改为依赖-ciworkflow_run不再与-ciyml-并行竞速--accepted--2026-08-12) | 8 个 CD workflow 改为依赖 CI（`workflow_run`），不再与 `ci.yml` 并行竞速 | Accepted | 2026-08-12 |
| [ADR-067](DECISIONS_ADR-041-069.md#adr-067-设计文档单文件-500-行上限--hub-索引--分册结构--accepted--2026-08-17) | 设计文档单文件 500 行上限 + 「hub 索引 / 分册」结构 | Accepted | 2026-08-17 |
| [ADR-068](DECISIONS_ADR-041-069.md#adr-068-融合面板目标意图契约取代自动换目标--自动连续融合--accepted--2026-08-18) | 融合面板：目标意图契约取代自动换目标 / 自动连续融合 | Accepted | 2026-08-18 |
| [ADR-069](DECISIONS_ADR-041-069.md#adr-069-slg-攻城值随携带兵力缩放破城不再有12-卡硬顶-npcbasehp-重校准-4060--accepted--2026-08-19) | SLG 攻城值随携带兵力缩放（破城不再有「12 卡硬顶」）+ npcBaseHp 重校准 40→60 | Accepted | 2026-08-19 |
| [ADR-070](DECISIONS_ADR-070-085.md#adr-070-tools-覆盖率口径-scoped-include-与-reported-not-gated-过渡--accepted--2026-08-20) | `tools/` 覆盖率口径：scoped include + 「reported, not gated」过渡 | Accepted | 2026-08-20 |
| [ADR-071](DECISIONS_ADR-070-085.md#adr-071-门禁盲区收口--非-workspace-包接进-ci--desktop-shell-接进可达性--客户端覆盖率-scope-扩到已测模块--accepted--2026-08-21) | 门禁盲区收口：非 workspace 包接进 CI、`desktop-shell` 接进可达性、客户端覆盖率 scope 扩到已测模块 | Accepted | 2026-08-21 |
| [ADR-072](DECISIONS_ADR-070-085.md#adr-072-装备页改为卡背包之上的-overlay--adr-044-的模式下沉到成长组--accepted--2026-08-25) | 装备页改为卡背包之上的 overlay：卡背包不再重建，滚动位置与详情弹窗跨岔路留存 | Accepted | 2026-08-25 |
| [ADR-073](DECISIONS_ADR-070-085.md#adr-073-整页-bake-按上屏缩放定分辨率--横屏宽高比上限--纹理字节口径--accepted--2026-08-25) | 整页 bake 按上屏缩放定分辨率（修手机整页纹理 111 MB/张）+ 横屏 2.4:1 宽高比上限 + 纹理字节口径 | Accepted | 2026-08-25 |
| [ADR-074](DECISIONS_ADR-070-085.md#adr-074-野外城池从贴图升级为宗门级攻城实体--accepted--2026-08-25) | 野外城池从贴图升级为宗门级攻城实体（宗门门槛 + 耐久/回复封死单人 + `nations` 清空） | Accepted | 2026-08-25 |
| [ADR-075](DECISIONS_ADR-070-085.md#adr-075-slg-兵力上限曲线重调基数腰斩--每级加倍练兵场成长感-训练队列槽位去死值--accepted--2026-08-25) | SLG 兵力上限曲线重调：基数 10000→5000 / 每级 1000→1500（成长 2×→4×）+ 训练队列槽位 1/2/3 去死值 + troopCap 重算迁移 | Accepted | 2026-08-25 |
| [ADR-076](DECISIONS_ADR-070-085.md#adr-076-宗门驻防队加在-npc-波次前面而不是替代它--州府防御加成改按城池归属判定--accepted--2026-08-27) | 宗门驻防队**加在** NPC 波次前面而不是替代它（保住 P2 实测的兵耗闸门）+ `NATION_BONUS_DEFENSE` 改按 `CityDoc.ownerSectId` 判定 + `defenderLock` 未使用即退役 | Accepted | 2026-08-27 |
| [ADR-077](DECISIONS_ADR-070-085.md#adr-077-驻防队的练度花在阵地基地-hp上不是花在守军自己的-hp-上--accepted--2026-08-27) | 驻防队的练度折成一个因子，花在**阵地的象征性基地 HP** 上（实测：花在守军自己 HP 上等于零效果）；不动引擎/不抬 `ENGINE_VERSION`/不改回放 payload | Accepted | 2026-08-27 |
| [ADR-078](DECISIONS_ADR-070-085.md#adr-078-覆盖率运行摘要合成一张表门禁只出退出码报表加-headroom--δδ-不设门禁--accepted--2026-09-02) | 覆盖率运行摘要两张表合成一张（门禁脚本只留退出码、不再写摘要页）+ 新 `Headroom` 列并按它排序 + 对齐上一次绿 main 的 Δ（**只进报表、不设门禁**）+ 删恒等于 `Lines` 的 `Statements` 列 | Accepted | 2026-09-02 |
| [ADR-079](DECISIONS_ADR-070-085.md#adr-079-训练队列槽位改为并行练兵场的槽位第一次真的给吞吐--accepted--2026-09-02) | 训练队列槽位改为并行：练兵场的槽位第一次真的给吞吐 | Accepted | 2026-09-02 |
| [ADR-080](DECISIONS_ADR-070-085.md#adr-080-应用进程口径--11-个取代-adr-005-的8-个--accepted--2026-09-03) | 应用进程口径 = 11 个（取代 ADR-005 的「8 个」） | Accepted | 2026-09-03 |
| [ADR-081](DECISIONS_ADR-070-085.md#adr-081-apple-iap-走-app-store-server-api--notifications-v2弃用-verifyreceipt--accepted--2026-09-07) | Apple IAP 走 App Store Server API + Notifications V2，弃用 `verifyReceipt` | Accepted | 2026-09-07 |
| [ADR-082](DECISIONS_ADR-070-085.md#adr-082-客户端换-storekit-2部署目标抬到-ios-15finish-由服务端确认后触发appaccounttoken-随-bootstrap-下发--accepted--2026-09-07) | 客户端换 StoreKit 2：部署目标抬到 iOS 15、finish 由服务端确认后触发、`appAccountToken` 随 `/bootstrap` 下发 | Accepted | 2026-09-07 |
| [ADR-083](DECISIONS_ADR-070-085.md#adr-083-渲染循环三级节流dpr-上限-2maxfps-60菜单场景按需重绘含派生式变更检测--重绘地板--accepted--2026-09-08) | 渲染循环三级节流：dpr 上限 2、`maxFPS` 60、菜单场景按需重绘（派生式变更检测 + 500 ms 重绘地板）+ 大厅面板改走烘焙图集 + 世界地图墨线与 token 拆开 | Accepted | 2026-09-08 |
| [ADR-084](DECISIONS_ADR-070-085.md#adr-084-诊断开关统一走-platformstorage健康会话上报-render_profile真机帧数重绘率--accepted--2026-09-08) | 诊断开关统一走 platform.storage；健康会话上报 `render_profile`（真机帧数/重绘率） | Accepted | 2026-09-08 |
| [ADR-085](DECISIONS_ADR-070-085.md#adr-085-worldmapscene-也改按需重绘paint-reactive以及一次把-825-ms-打回-13-ms-的更正--accepted--2026-09-08) | `WorldMapScene` 也改按需重绘（`paint: 'reactive'`）——以及一次把 8.25 ms 打回 1.3 ms 的更正 | Accepted | 2026-09-08 |
| [ADR-086](DECISIONS_ADR-086-onward.md#adr-086-空闲功耗第二轮tick-率降到-20-hz装饰动画静默共用-ticker-也上限powerpreference-low-powerrategate-定时器改惰性--accepted--2026-09-09) | 空闲功耗第二轮：tick 率降到 20 Hz、装饰动画静默、共用 ticker 也上限、`powerPreference: 'low-power'`、rateGate 定时器改惰性 | Accepted | 2026-09-09 |
| [ADR-087](DECISIONS_ADR-086-onward.md#adr-087-equipmentts-也走深别名客户端那份手抄副本删掉不再三处同步--accepted--2026-09-09) | `equipment.ts` 也走深别名：客户端那份手抄副本删掉，不再「三处同步」 | Accepted | 2026-09-09 |
| [ADR-088](DECISIONS_ADR-086-onward.md#adr-088-安全区内缩只许有一套ioscontentinset-neverinset-变化改成事件驱动画布-re-fit-全局常驻设备上有可读的几何读数--accepted--2026-09-10) | 安全区内缩只许有一套（`ios.contentInset: 'never'`）；inset 变化改成事件驱动；画布 re-fit 全局常驻；设备上有可读的几何读数 | Accepted | 2026-09-10 |
| [ADR-089](DECISIONS_ADR-086-onward.md#adr-089-会话改滑动续期响应头-x-nw-tokentoken-真失效时强制退回登录页--accepted--2026-09-10) | 会话改滑动续期（响应头 `x-nw-token`），token 真失效时强制退回登录页 | Accepted | 2026-09-10 |
| [ADR-090](DECISIONS_ADR-086-onward.md#adr-090-金币库从约定隔离升级为凭据隔离每服务一个最小权限-mongo-用户--accepted--2026-09-12) | 金币库从「约定隔离」升级为「凭据隔离」：每服务一个最小权限 Mongo 用户 | Accepted | 2026-09-12 |
| [ADR-091](DECISIONS_ADR-086-onward.md#adr-091-文档里的代码路径也进门禁一次扫掉-164-处指向不存在文件的引用--accepted--2026-09-15) | 文档里的代码路径也进门禁：一次扫掉 164 处指向不存在文件的引用 | Accepted | 2026-09-15 |
| [ADR-092](DECISIONS_ADR-086-onward.md#adr-092-单大区容量目标改为-3000-人取代-adr-032-的-500代码常量等服务端扩容验证后再改--accepted--2026-09-26) | 单大区容量目标改为 3000 人（取代 ADR-032 的 500）；代码常量等服务端扩容验证后再改 | Accepted | 2026-09-26 |
| [ADR-093](DECISIONS_ADR-086-onward.md#adr-093-本城基础产量纸--石墨--金属各保底-50小时--accepted--2026-09-27) | 本城基础产量：纸 / 石墨 / 金属各保底 50/小时 | Accepted | 2026-09-27 |
| [ADR-094](DECISIONS_ADR-086-onward.md#adr-094-帧率上限改由-vsync-整数分频实现两个-ticker-共用一个节拍取代-pixi-maxfps--accepted--2026-09-28) | 帧率上限改由 vsync 整数分频实现，两个 ticker 共用一个节拍（取代 PIXI `maxFPS`） | Accepted | 2026-09-28 |
| [ADR-095](DECISIONS_ADR-086-onward.md#adr-095-帧率只统计满速段静止降频的时段不计入-fps另报-idlepct--accepted--2026-09-28) | 帧率只统计「满速段」：静止降频的时段不计入 fps，另报 `idlePct` | Accepted | 2026-09-28 |
| [ADR-096](DECISIONS_ADR-086-onward.md#adr-096-切屏卡顿兵种立绘分两档640-px-缩略图--抽卡揭示用原图图鉴贴图到齐不再整屏重建live-帧不再走签名--accepted--2026-09-28) | 切屏卡顿：兵种立绘分两档（640 px 缩略图 + 抽卡揭示用原图）、图鉴贴图到齐不再整屏重建、`live` 帧不再走签名 | Accepted | 2026-09-28 |
| [ADR-097](DECISIONS_ADR-086-onward.md#adr-097-世界地图--主城空闲不再满帧重绘行军小人-12-fps-步进被全屏覆盖层盖住的地图停摆战役图与每日页的脉动相位量化--accepted--2026-09-28) | 世界地图 / 主城空闲不再满帧重绘：行军小人 12 fps 步进、被覆盖的地图停摆、脉动相位量化 | Accepted | 2026-09-28 |
| [ADR-098](DECISIONS_ADR-086-onward.md#adr-098-手机首启卡顿render_profile-拆开最长那一帧边框图集挪到启动加载阶段地图小人改为跟护盾共用-30-hz-节拍--accepted--2026-09-28) | 手机首启卡顿：拆开最长那一帧、边框图集挪到启动加载；地图小人跟护盾共用 30 Hz 节拍 | Accepted | 2026-09-28 |
| [ADR-099](DECISIONS_ADR-086-onward.md#adr-099-首次进屏卡顿纸背景改用线条条带图集文字只光栅化一次世界图集在大厅空闲时上传烘焙纹理不再比请求的小--accepted--2026-09-28) | 首次进屏卡顿：纸背景线条条带图集、文字只光栅化一次、世界图集空闲上传；烘焙纹理不再比请求的小 | Accepted | 2026-09-28 |
| [ADR-100](DECISIONS_ADR-086-onward.md#adr-100-慢设备自动降分辨率对战撑不住-24-fps-时渲染分辨率-2--15--accepted--2026-09-28) | 慢设备自动降分辨率：对战撑不住 24 fps 时 2 → 1.5 | Accepted | 2026-09-28 |
| [ADR-101](DECISIONS_ADR-086-onward.md#adr-101-变化检测少走冤枉路被覆盖层盖住的场景不遍历画完后的基线能沿用就不重走--accepted--2026-09-29) | 变化检测少走冤枉路：覆盖层下的场景不遍历、画完后的基线能沿用就不重走 | Accepted | 2026-09-29 |
| [ADR-102](DECISIONS_ADR-086-onward.md#adr-102-世界地图格子池视口裁剪屏幕外的格子隐藏滚进来才画--accepted--2026-09-29) | 世界地图格子池视口裁剪：屏幕外的格子隐藏、滚进来才画 | Accepted | 2026-09-29 |
| [ADR-103](DECISIONS_ADR-086-onward.md#adr-103-世界地图城池层空的特效层隐藏不留在可见树上--accepted--2026-09-29) | 世界地图城池层：空的特效层隐藏，不留在可见树上 | Accepted | 2026-09-29 |
| [ADR-104](DECISIONS_ADR-086-onward.md#adr-104-纸背景横线并成网格每页约-80-个-sprite-变成-2-个-mesh--accepted--2026-09-29) | 纸背景横线并成网格：每页约 80 个 Sprite 变成 2 个 Mesh | Accepted | 2026-09-29 |
| [ADR-105](DECISIONS_ADR-086-onward.md#adr-105-竖屏设计宽度跟着屏宽走手机-720860平板及以上仍是-1080--accepted--2026-10-01) | 竖屏设计宽度跟着屏宽走：手机 720–860，平板及以上仍是 1080（同日补：横屏设计高同规则；2026-10-07 横屏改用自己的 0.62 目标、640 下限） | Accepted | 2026-10-01 |
| [ADR-106](DECISIONS_ADR-086-onward.md#adr-106-render_profile-隐藏时补发短会话里出现过慢帧也报一条--accepted--2026-10-01) | `render_profile` 隐藏时补发：短会话里出现过慢帧也报一条 | Accepted | 2026-10-01 |
| [ADR-107](DECISIONS_ADR-086-onward.md#adr-107-边框图集预烘焙挪到第一次上屏之后first_frame-只认上屏的那次-render--accepted--2026-10-01) | 边框图集预烘焙挪到第一次上屏之后，`first_frame` 只认上屏的那次 render | Accepted | 2026-10-01 |
| [ADR-108](DECISIONS_ADR-086-onward.md#adr-108-兑换码整体移除奖励改走邮件--accepted--2026-10-04) | 兑换码整体移除，奖励改走邮件 | Accepted | 2026-10-04 |
| [ADR-109](DECISIONS_ADR-086-onward.md#adr-109-战斗第一分钟可读性单位按格子定高中号-125-格阻断格改铅笔排线命中击杀改墨溅--accepted--2026-10-20) | 战斗第一分钟可读性：单位按格子定高（中号 1.25 格，取代 ADR-105 的 2026-10-08 封顶）、阻断格改铅笔排线、命中/击杀改墨溅 | Accepted | 2026-10-20 |

---

## 分册

| 范围 | 文件 |
|---|---|
| ADR-001 ~ ADR-040 | [`DECISIONS_ADR-001-040.md`](DECISIONS_ADR-001-040.md) |
| ADR-041 ~ ADR-069 | [`DECISIONS_ADR-041-069.md`](DECISIONS_ADR-041-069.md) |
| ADR-070 ~ ADR-085 | [`DECISIONS_ADR-070-085.md`](DECISIONS_ADR-070-085.md) |
| ADR-086 起（**新增写这里**） | [`DECISIONS_ADR-086-onward.md`](DECISIONS_ADR-086-onward.md) |

> 分册只在超过 ADR-067 的 500 行上限时才开新的一册，**编号与标题一律不变**——所以 `#adr-0NN-...` 这个锚点在哪一册里都是同一个，换册只换文件名。2026-08-17 拆出 ADR-001~040 / ADR-041 起两册；2026-08-25 把后者（533 行）再拆成 ADR-041~069 / ADR-070 起；2026-09-12 把 ADR-070 那册（625 行）再拆成 ADR-070~085 / ADR-086 起。
