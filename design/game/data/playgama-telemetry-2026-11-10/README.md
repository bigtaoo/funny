# Playgama 遥测快照（2026-11-10）

Notebook Wars 在 Playgama 沙盒上的遥测原始返回，取自 Playgama Developer Console MCP（游戏 id `cmvsh0a0x0afgfx0h5r76n6wa`）。
[ONBOARDING_DESIGN.md §19](../../ONBOARDING_DESIGN.md) 的分析就是基于这批数据。

- **范围**：游戏 2026-10-28 才接入遥测，所以 10-11 / 10-15 起始的查询实际也只覆盖 10-28 → 11-10。
- **构建**：全部是 `feat/tutorial-beat1` 之前的版本（`build_version` 只有一个值）。§19 的改动和新增的 `tutorial_beat_done` 转发不在这批数据里，可以作为对照的基线。
- **流量**：集中在 11-01（258 个会话）和 11-10（216 个），其余每天个位数，见 `timeseries__core_initialization_started…`。`get_sandbox_traffic.json` 里两次已完成的投放是 10-28 和 10-29 创建的，和这两个峰对不上，峰值来源未核实。
- **隐私**：`session_ref` / `user_ref` 是 Playgama 给的应用内假名，不含任何个人信息。

## 文件

每个文件都是 `{ request, response }`：`request` 是查询参数（省略 applicationId），`response` 是 MCP 原样返回。

| 文件 | 内容 |
|---|---|
| `analytics__…` | 总览：事件清单（58 种）、会话数、时长分布 |
| `timeseries__core_initialization_started__1d__…` | 每日启动数 |
| `event_analytics__<事件>__…` | 某事件全部字段的类型 / 覆盖率 / 数值分布 |
| `event_analytics__<事件>__<字段>__…` | 某字段的取值分布（step_id、reason、scene、device） |
| `session_facts__beat_unit__limit100__…` | 100 个到达第 1 拍的会话的有序事件（§19.1 统计用） |
| `session_facts__tutorial_step__limit30__…` | 30 个会话的教程步骤序列 |
| `get_sandbox_traffic.json` | 沙盒买量的状态和历次投放 |

两份 session facts 都只是第一页（`next_cursor` 非空），并非全量。

## 主要数字（10-28 → 11-10）

- 529 次启动，356 名用户；平均会话 226 s，p50 为 0 s，p95 为 591 s。
- 教程漏斗（会话数）：`tutorial_start` 392 → `beat_unit` 282 → `beat_building` 131 → `beat_spell` 123 → `graduate` 111 → `free_won` 86。
- 设备：desktop 占 94%（tutorial_step 中 690 / 733）。
- `progression_failed` 的原因：lost 84、left 51、skipped 9、superseded 9、gave_up 3；关卡里 `ch1_lv1` 最多（58 次）。

## 重新拉取

在 Claude Code 里用 `playgama-developer-console` MCP：先 `get_game_telemetry_analytics`（日期区间最长 31 天），再按需调 `get_game_telemetry_event_analytics` 和 `get_game_telemetry_session_facts`。新快照放到同级的新目录 `playgama-telemetry-<日期>/`，这一份不要覆盖。
