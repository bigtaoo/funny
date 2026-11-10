# 服务端 — 覆盖率百分比工具与 CI 稳定性（2026-08-13 ~ 10-08）

> 从 [`server-testing.md`](server-testing.md) 拆出（2026-08-20，原文件 501 行，ADR-067）。姊妹分册：[`server-testing-coverage.md`](server-testing-coverage.md)（各服务逐个补测记录）、[`server-testing-typecheck.md`](server-testing-typecheck.md)（`test/**` 类型检查）。
> 本册是工具/流水线侧：怎么量出百分比、90% 门禁怎么加、CI 怎么并行拆分、以及「PR 绿了、合进 main 却红」那轮 flaky 治理。下文各处「见下方各自小节」指的是各包的补测记录，现在在 [`server-testing-coverage.md`](server-testing-coverage.md)；下文「前两节」指的是 hub 上保留的那两轮人工审计。

## 测试覆盖率百分比工具（2026-08-13）

不要与前两节"server 端测试**覆盖审计**（2026-08-05/08-10）"混淆——那两节是人工审计"哪些代码路径完全没测过"，这里是 CI 里自动量出**行/分支/函数覆盖率百分比**的工具接入，client 同一批改动见 `claudedocs/client-testing.md` 对应章节。

- **12 个 vitest workspace**（`shared`/`admin`/`analyticsvc`/`auctionsvc`/`botsvc`/`commercial`/`gameserver`/`gateway`/`matchsvc`/`metaserver`/`socialsvc`/`worldsvc`）：`vitest.config.ts` 加 `coverage: { provider: 'v8', reporter: ['text','lcov','html','json-summary'], exclude: [...coverageConfigDefaults.exclude, 'src/generated/**'] }`（proto/openapi 生成代码排除在外，不占分母）；`package.json` 加 `"test:coverage": "npm run pretest --if-present && vitest run --coverage"`（保留各自原有的 `pretest` codegen/proto:gen 步骤）。`@vitest/coverage-v8` 只在 `server/package.json` 根加一次 devDependency，靠 npm workspaces 的 node_modules 提升让 12 个子包都能解析到，不逐包重复声明。
- **`engine`**（唯一非 vitest workspace，走 `tsc -b` 编译到 `dist/` 后用 `node --test` 跑）：没有额外引入 c8/istanbul 依赖，直接用 Node 自带的 `--experimental-test-coverage`——`server/engine/scripts/runTests.mjs` 新增 `--coverage` 参数，命中时给 `node --test` 追加 `--experimental-test-coverage --test-coverage-exclude=**/__tests__/** --test-reporter=spec --test-reporter-destination=stdout --test-reporter=lcov --test-reporter-destination=coverage/lcov.info`（spec reporter 保留原有终端输出+文本覆盖率表，lcov reporter 额外落一份文件供 CI 汇总脚本读）。`package.json` 的 `test:coverage` 在既有 `test` 脚本末尾加 `--coverage` 转发给 runTests.mjs。
- **CI**（`.github/workflows/ci.yml`，`build-test` job）：`server unit + e2e tests` / `client unit tests` 两步从 `npm test` 换成 `npm run test:coverage`（`npm run test:coverage --workspaces --if-present` 在 server 根一次触发 12 个子包）；job 最后新增 `test coverage report` 步（`if: always()`），跑仓库根 `scripts/coverageSummary.mjs` 读每个包的 `coverage/coverage-summary.json`（vitest json-summary）或 `coverage/lcov.info`（engine），拼成一张 Markdown 表写进 `$GITHUB_STEP_SUMMARY`（GitHub Actions 跑完后运行摘要页可见），外加一行整体加权百分比。这一步本身**纯报告，不设硬性阈值门槛**——某个包这次没跑测试（文件缺失）显示 `—` 而不是让整个 job 变红，脚本本身永不 throw。
- **⚠️ 90% 硬性门槛（2026-08-15，14 个包全部拉到 ≥90% 之后加的）**：`coverageSummary.mjs` 原本读的 package 列表 + 两种解析器（`coverage-summary.json`/`lcov.info`）抽成 `scripts/coverageLib.mjs` 共享，新增 `scripts/checkCoverageThreshold.mjs`（同样从仓库根跑，读同一批 `coverage/` 产物）——只看**行覆盖率**（跟本仓库所有"补测"记录/记忆笔记一直沿用的口径一致，分支/函数只是参考不设门槛），任何一个包 <90%（或 `coverage/` 完全没产出，按"数据缺失=不达标"处理，不静默放过）就把这一步标红退出 1；阈值可用 `COVERAGE_THRESHOLD` 环境变量覆盖（默认 90）。`coverage-report` job 里紧跟 `test coverage report` 之后加了一步 `enforce >=90% line coverage per package`（同一个 `if: always() && github.event_name != 'pull_request'` job，PR 上不跑，只在 push-to-main / `workflow_dispatch` 那次跑），刻意拆成独立脚本/步骤而不是改 `coverageSummary.mjs` 本体——报告步骤按设计"永不失败"，门槛步骤按设计"低于阈值必须失败"，两者语义相反不能合并。**副作用（预期之内、正是要的效果）**：8 个 `*-deploy.yml` 都靠 `workflow_run.conclusion == 'success'` 门控，`coverage-report` job 一旦因这步变红，整个 `ci.yml` 的 workflow conclusion 变成 failure，所有部署自动被挡下——把"覆盖率是发布质量信号"从只读提示升级成了真正的发布闸门。**（2026-08-15 同日修订：`if: always() && github.event_name != 'pull_request'` 里的 PR 排除条件已删除，门禁在 PR 上同样生效；另加 `TESTS_OK` 判据——测试 job 已经挂了时不再把"缺 coverage 产物"报成第二条红。见下方"CI 稳定性"节。）**
- **`.gitignore`**：仓库根加了不带 `/` 前缀的 `coverage/`，一次性盖住 `client/coverage/`、每个 `server/*/coverage/` 和 `server/engine/coverage/`。
- **本地用法**：任意 workspace 目录下 `npm run test:coverage`；产物在该目录的 `coverage/`（`index.html` 可直接浏览器打开看逐行高亮，同 C#/coverlet 的体验）。

**2026-08-14 CI 并行拆分**（单 job 累计 10+ 分钟后的响应）：原单一 `build-test` job 里 server→client→tools 三段 `npm run test:coverage`/typecheck/build 全部挤在同一个 runner 上顺序跑；用实测数据定位瓶颈——`server unit + e2e tests` 这一步单独就要 ~11-12 分钟，其中 `metaserver`（~6.3 分钟）+ `worldsvc`（~3.3 分钟）两个包占了 ~85%（两者 `vitest.config.ts` 都设了 `fileParallelism: false`，注释写明是为了防止同进程内多个 e2e 文件抢同一个 mongodb-memory-server 实例产生数据竞争——**不是**意外遗留的慢速开关，不要不经排查直接打开）。拆分方案：
  - `build-test` 拆成 5 个独立 job：`server-checks`（codegen/filelength/typecheck，快，~40s，不含测试）、`server-test`（**matrix 三分片**：`metaserver` / `worldsvc` / 剩余 11 个包合成一组 `rest`，各自独立 runner + 各自的 mongodb-memory-server 实例，互不共享——分片跑在不同 runner 上，`fileParallelism:false` 那条"同进程内不许并发"的约束天然不适用，不用碰 vitest 配置）、`client-test`（typecheck/unit/UI smoke/build）、`tools-test`（5 个工具的 typecheck/test + 4 个的 build）、`coverage-report`（`needs: [server-test, client-test]`，聚合前四者上传的 coverage artifact 后跑同一份 `scripts/coverageSummary.mjs`）。GitHub Actions 里没有 `needs` 依赖的 job 默认并发跑在各自 runner 上，四个测试类 job 从"顺序执行"变成"并发执行"，服务端总耗时从 ~11-12 分钟降到受最慢分片（`metaserver`，~6.3 分钟）限制。
  - **coverage artifact 拼接细节**（容易踩坑的地方）：`actions/upload-artifact` 会把 artifact 内部路径"归一化"到所给 `path` 的最小公共祖先——单个目录当 `path` 时，产物会被拍平成该目录的**内容**（丢失目录本身这层前缀）；多个显式路径共享同一祖先时，则保留各自相对该祖先的子路径。`metaserver`/`worldsvc`/`client` 三个分片各自只上传一个包的 `coverage/` 目录（触发"拍平"），下载时对应地各自 `path:` 指到目标包自己的 `coverage/` 目录；`rest` 分片一次上传 11 个包的 `coverage/`（共同祖先是 `server/`），下载时整体 `path: server` 才能还原出 `server/<pkg>/coverage/...` 结构给 `coverageSummary.mjs` 读。四个下载步骤各自 `continue-on-error: true`——某个分片这次没跑起来（比如提前失败）就让对应包在报告里显示 `—`，不拖累整个聚合 job。
  - **⚠️ 同日续：拆分本身只是"摊平"，没消掉工作量——真正的退化源是 coverage，已把它挪出 PR 路径**。拆完之后 owner 拿出历史数据打脸：`main` 上 PR #93~#98 那批运行**一直是 ~7 分钟**（如 PR #98 的 `build-test` job 397s，`e2e` job 425s，wall clock = 425s），而 PR #99 未拆分时是 **27m50s**、拆分后仍有 **~16 分钟**。复盘发现最初的瓶颈定位起点就选错了——拿 PR #99 那次失败运行（13 分钟）当"现状基线"，从没去查 `main` 的历史运行，于是优化目标从一开始就偏了。逐步骤对照 PR #98 vs PR #99 才看清多出来的 ~20 分钟全部来自 `13.08.2026` 分支自己引入的两项（都不是拆分引入的）：①**`f8515745` 把 client 的 CI 命令从 `npm test` 换成 `npm run test:coverage`**——同一批测试文件（`test/difficulty/ch1-6` + `pvpSim` 那些 commit 早就在 `main` 里），**188s → 668s，v8 埋点让它慢了 3.6 倍（+480s）**；v8 instrumentation 的税恰好砸在最慢的那几个测试上（`difficulty/*` 和 `pvpSim` 跑的是完整无头战斗模拟，`ch6` 单个 331s，几千 tick 的引擎循环每一 tick 都在交这个税）。②`NW_REQUIRE_DB` 让 server 那 ~110 个 e2e 第一次真跑（+688s）——这条是真实质量提升，保留。**处理**：coverage 只在 **CD 前那次 CI** 跑（push 到 `main`——即 `workflow_run` 门控全部 8 个 `*-deploy.yml` 的那次——外加手动 `workflow_dispatch`），PR 上一律跑无 coverage 的 `npm test`。实现是 `server-test`/`client-test` 两个 job 各挂一个 job 级 `env: TEST_SCRIPT: ${{ github.event_name == 'pull_request' && 'test' || 'test:coverage' }}`，`run:` 里统一 `npm run "$TEST_SCRIPT"`；`upload coverage artifact` 两步和整个 `coverage-report` job 同步加 `github.event_name != 'pull_request'` 条件（PR 上没有 coverage 产物，否则报告整张表全是 `—`）。**为什么这么换是安全的**：14 个包（13 个 server workspace + client）**每一个**的 `test` 与 `test:coverage` 都验证过是同一条命令、只差一个 `--coverage` 标志（`engine` 是 `runTests.mjs --coverage`），且 14 个包两条 script **全都存在**——这点必须核对，否则 `--if-present` 会让缺 script 的包被静默跳过，正是本文档上面记过的那类"假绿"事故。`test:coverage` 里多出的 `npm run pretest --if-present` 只是补 npm 仅对 `test` 这一个名字自动触发 `pretest` hook 的差异，两者等价。所以 **PR 门禁强度零变化，只是不再产出报告**。**⚠️ 这条论证 2026-08-15 被推翻并回滚了**：`test` 与 `test:coverage` 确实是同一批文件、同一批断言，但**不是同一批失败**——v8 插桩把每个 await 窗口都拉长（同 commit 实测 worldsvc 184.53s→226.27s），时序敏感的 e2e 在 main 侧更容易挂，而 90% 门禁又只在 main 存在；结果是 main 上一天红两次、8 个 deploy 全被挡。现已改回两端一律 `test:coverage`，详见下方"CI 稳定性"节。理由本身也站得住：这份 coverage 按本节自己的定义就是"纯报告，不设硬性阈值门槛"、永远不会让 run 变红——在 PR 上它是拿三倍关键路径换一张 Markdown 表；而在 CD 前那次，这个数字确实被当作发布质量信号读，且没人卡在那儿等。预期 wall clock：client-test ≈ 916s−480s ≈ 436s、server 最慢分片 465s、e2e 408s 三者并行 ≈ **8.5 分钟**，比 7 分钟基线多出的 ~1.5 分钟就是"server e2e 从假绿变真跑"的必要成本。
  - ~~**有意不做的事**：没有进一步把 `metaserver`/`worldsvc` 各自内部再用 vitest 原生 `--shard` 切成更小分片——那样能把两者都压到 ~3 分钟左右，但每个分片各自产出的 `coverage-summary.json` 只反映它跑到的那部分测试文件，`coverageSummary.mjs` 现有的 `readLcov`/`readJsonSummary` 都是整包读一份文件、不做跨分片按文件去重合并，会导致覆盖率数字失真（尤其 lcov 按 SF: 块求和的写法，同一源文件被两个分片各自命中一部分会重复计入分母）——如果以后真需要再压这两个分片的时间，要先给 `coverageSummary.mjs` 补上按文件路径去重合并的逻辑，而不是简单再加一层 matrix。~~
  - **✅ 2026-10-08 已做（上一条的前提补上了）**：两包测试又长回 685 s / 553 s，各自成了 CI 长杆。`server-test` matrix 改成 `metaserver-1/2`、`worldsvc-1/2`、`rest` 五片，前四片带 `split: i/2` → `npm run test:coverage -w <pkg> -- --shard=i/2`。覆盖率合并**没有**改 `coverageSummary.mjs`，而是在它之前加一步：两包的 `vitest.config.ts` 多出 `json` reporter（`coverage-final.json`，逐语句/函数/分支的原始命中数），`coverage-report` 用 `download-artifact` 的 `pattern` 把四份分片产物放进 `coverage-shards/`，再由 `scripts/mergeCoverageShards.mjs` 用 istanbul 自己的 `CoverageMap.merge`（按源码位置对齐、命中数相加——上面担心的「同一文件被两片各算一次分母」正是它解决的）+ `json-summary` reporter 写回 `server/<pkg>/coverage/coverage-summary.json`。下游所有门禁读到的文件形状不变。istanbul 三个库不是直接依赖，取自 `server/` lockfile 里 `@vitest/coverage-v8` 的依赖，所以 `coverage-report` 多了一步 `npm ci --ignore-scripts`（有 npm 缓存约 10 s）。**缺一片就不写**（脚本 exit 0 + `::warning::`），交给门禁按「没产出覆盖率」报——半份合并会是一个看着合理的错数字。测试：`server/shared/test/mergeCoverageShards.test.ts`。**必过检查名没变**：main 的 ruleset（「Only PR」）要求 `server test (metaserver)` / `server test (worldsvc)` 两个检查，分片后这两个 job 名不复存在，PR 会永远等它们。所以加了 `server-test-gate`（matrix `pkg: [metaserver, worldsvc]`，名字就是旧名），用 `gh api …/runs/<id>/jobs?filter=latest` 读两片各自的结论、两片都 success 才绿——不用 `needs.server-test.result`，那是整个 matrix 的结果，`rest` 挂了也会把它染红。以后再改分片名或加片，先看 ruleset 的必过列表。
  - **本地实测（2026-10-08）**：metaserver 全量 152 文件 824 s；分片 76 + 76 文件，399 s / 411 s。worldsvc 分片 65 + 65 文件，280 s / 262 s。合并结果和全量对照：**行、语句、函数逐文件完全一致**（9218/10110 行）；**分支偏高一点**——全量 4512/4594（98.21%），合并 4555/4620（98.59%）。原因在 v8：vitest 是先在 raw v8 层合并区段再转换一次，分片则是各自先转成 istanbul 再按位置合并，会多保留几处块拆分。行门禁和新文件门禁（读的也是行）因此是精确的；分支数字会偏高零点几个百分点，所以本 PR 第一次跑时分支 Δ 会是一个小正数，这是预期的。
  - **✅ 2026-10-08 续：分片后的下一根长杆是 client 和 e2e，也拆了**（worktree `ci-client-split`）。
    - **改动**
      - `client-test`（570 s：单测 238 + UI smoke 189 串行）拆成两个并行 job：
        - `client-test`，显示名 `client unit tests + checks`：codegen / lint / typecheck / 单测 + 覆盖率 artifact。id 没改，`coverage-report` 的 `needs.client-test.result` 照旧。
        - `client-ui-build`：UI smoke + `build:web` + 体积 / 缓存门禁。
      - 必过检查名 `client test + build` 改由 `client-test-gate` 承担：`needs` 两个 job、`if: always()`、两者都 success 才绿。这里用 `needs.*.result` 就够，它不是 matrix，不会出现 server 那边「rest 挂了把整组染红」的问题。
      - `e2e` job：
        - compose 栈改在后台起（子 shell `set +e`，退出码写进 `$RUNNER_TEMP/compose-up.rc`），和 `client install`、`playwright install` 重叠；
        - 新加 `wait for server stack` 一步，等后台退出码再跑测试；
        - 浏览器冒烟在 CI 下改用 production 包，细节见 [`client-testing.md`](client-testing.md) 缺口 B 一节末尾。
    - **CI 实测**（run 37778595052 对比 37766693920，后者是分片前）：

      | 项目 | 改前 | 改后 |
      |---|---|---|
      | 整个 workflow | 796 s | 474 s |
      | client | 570 s | 201 / 196 s（两个 job） |
      | e2e | 458 s | 291 s |
      | 浏览器冒烟 | 192 s（含一次 60 s 超时 + 44 s 重试） | 81 s，零重试 |
      | 栈启动 | 68 s | 等待步骤只剩 39 s |

    - **现在的长杆**：metaserver-1（401 s）和 rest（395 s）。

**首次实测基线（2026-08-13，行覆盖 %，本地跑出，用于对照未来回归）**：

| 包 | 行覆盖 | 分支 | 函数 |
|---|---|---|---|
| client（`src/game/**`） | 91.2% | 87.8% | 84.4% |
| engine | ~~86.5%~~ **92.98%**（2026-08-15 补测，见下） | 92.21% | 91.72% |
| shared | ~~82.3%~~ **98.96%**（2026-08-15 补测，见下） | 94.8% | 97.67% |
| worldsvc | ~~82.9%~~ **95.82%**（2026-08-15 补测，见下） | 87.57% | 97.93% |
| analyticsvc | ~~87.6%~~ **95.61%**（2026-08-15 补测，见下） | 97.56% | 98.64% |
| matchsvc | ~~88.3%~~ **93.99%**（2026-08-15 补测，见下） | 97.53% | 99.05% |
| commercial | ~~81.4%~~ **93.64%**（2026-08-14 补测，见下） | 76.9% | 91.8% |
| socialsvc | ~~78.4%~~ **94.71%**（2026-08-14 补测，见下） | 84.9% | 84.8% |
| botsvc | ~~70.0%~~ **92.74%**（2026-08-14 补测，见下） | 83.6% | 83.2% |
| auctionsvc | ~~72.3%~~ **92.0%**（2026-08-14 补测，见下） | 76.9% | 68.2% |
| gateway | ~~65.9%~~ **93.07%**（2026-08-14 补测，见下） | 70.3% | 76.8% |
| gameserver | ~~62.5%~~ **91.9%**（2026-08-14 补测，见下） | 91.4% | 95.9% |
| admin | ~~47.1%~~ **93.39%**（2026-08-14 两轮补测，见下） | 74.6% | 44.3% |
| metaserver | ~~35.1%~~ **90.84%**（2026-08-14 两轮补测，见下） | 78.4% | 32.3% |
| **加权总计** | **~70%** | **~82%** | **~71%** |

> 上表是 2026-08-13 的一次性基线快照，未逐行回填每次补测后的新值（metaserver→61.17%、admin→64.92% 均见下方各自小节）；gameserver 这行例外标了删除线，因为下一节紧接着就是它。

**metaserver 明显偏低**：`src/equipment/{craft,enhance,equip,reforge,salvage,trade}.ts`、`src/paddle/*`、`src/service/auth/{credential,helpers,oauthBind,profile,support}.ts`、`src/service/economy/*` 大片 0~10%——不是这轮改动引入的缺口，是这个包本身路由面最大（9 个 mixin/69 测试文件）但装备/Paddle/OAuth 这几块此前的 e2e 覆盖没跟上。**admin 47%**次低，同理。两者列为下一轮"server 端测试覆盖审计"（见上文 2026-08-05/08-10 两节）的优先输入，本轮不展开修——这次的目标只是把量出百分比的工具接上，不是把百分比刷高。

---

**里程碑（2026-08-15）**：至此 **14 个包（client + 13 个 server workspace）全部 ≥90% 行覆盖率**——本节工具接入以来跑的"修最低覆盖率"轮次到此告一段落，此后除非有改动引入回归，不必再按"哪个包最低"排队处理；各包仍标注的"未继续追"残余缺口（`levelSchema/*`、`mapTemplateService.ts`、`httpApi/*Routes.ts` 等）留作按需处理，不再是"最低优先级"驱动。

## CI 稳定性：让"PR 绿了、合进 main 却红、于是不部署"不再发生（2026-08-15，worktree `feat/ci-stability`）

**触发**：同一天 main 上 CI 红了两次（PR #101 run `31887181835`、PR #103 run `31902034760`），两次都在对应 PR 的 CI 已经绿了之后；8 个 `*-deploy.yml` 都靠 `workflow_run.conclusion == 'success'` 门控，于是"合并了但没上线"。事故面的记录见 `design/product/deploy-cloudflare.md` §6 同名小节（那里侧重部署侧），这里记测试/CI 侧。

**结论：根因是测试套件本身不确定，不是两条流水线检查内容不同。** 证据三条：

1. 三次 main 红各不相同——#101 metaserver `pvp-card-stats`（读抢在 fire-and-forget 写前面）、#103 worldsvc `httpApiActionSiegeMapGaps`（`PATH_BLOCKED`）、7-29 #76 full-link E2E。
2. **PR 也一样在 flake**：最近 100 次 CI 中 PR 失败 20 次，`31898655236`（PR，worldsvc shop TOCTOU）重跑后才绿。PR 是"重跑到绿"的**有筛选样本**，main 每次合并只跑一次——同样的 flake 率，只有 main 侧会被看见。这是观感的第一位成因。
3. #103 那次的直接原因可以证明与 coverage 无关：`POST /world/join` 自动选点走 `Math.random()`（`core/spawn.ts` `pickRandomEmptyTile`），首都落点每次不同，而该文件每个用例都以首都为原点取目标（`findCoord(…, baseX + 30, …)`）再行军过去——两点之间有没有路可走是**每次一掷**。

**放大器（真实存在的 PR/main 不对称，已全部消除）**：

- `TEST_SCRIPT` 让 PR 跑 `test`、main 跑 `test:coverage`。上一节 2026-08-14 那条改动的论证写的是"same test files, same assertions, same failures"——前两句成立，第三句不成立：v8 插桩把每个 await 窗口都拉长（同 commit 实测 worldsvc `184.53s → 226.27s`，collect `20.26s → 41.23s`；client 按当时自己的测量是 188s→668s），时序敏感用例在 main 侧概率更高。
- 90% 覆盖率门禁只在 main 跑 → 覆盖率回归在 PR 上原理上测不出来。
- shard 挂 → 无 coverage 产物 → 门禁再报一次 `no coverage/ output found`（#101 就是这样两条红），更响的假红盖住真因。

**本轮改动**：

- **确定性（治本）**：`httpApiActionSiegeMapGaps.e2e.test.ts` 的 `beforeAll` 改成显式坐标建都（`svc.joinWorld(W, 'acct-1', x, y)`，坐标由 `findCoord` 在固定锚点附近确定性地选出），整份文件从"每次一掷"变成"要么次次过、要么次次挂"；本地连跑 5 次全绿。`WorldServiceDeps` 新增可注入的 `rng?: () => number`（默认 `Math.random`，`SpawnService` 的选点与洗牌都走它），供必须验证自动选点路径的用例钉死随机源。
- **PR/main 同命令**：`ci.yml` 删掉 `TEST_SCRIPT`，两个 job 一律 `npm run test:coverage`；两处 `upload coverage artifact` 和 `coverage-report` job 去掉 `github.event_name != 'pull_request'` 条件，覆盖率门禁因此同时在 PR 生效。
- **client 那笔 3.6 倍的税直接买断，不是硬扛**：原先"PR 不跑 coverage"的唯一实质理由是 client 的 188s→668s。实测发现这笔税几乎全部来自 `test/difficulty/**` + `test/pvpSim.test.ts`（整场无头战斗模拟，几千 tick 每 tick 都在交插桩税），而**它们对覆盖率的贡献是 0.05 个百分点**（把它们排除后 client 行覆盖 91.20% → 91.15%——它们碰到的 `src/game/**` 早被单元测试覆盖了，它们本质是"第 6 章还打得过吗 / PvP 模拟还在区间内吗"的行为回归，不是覆盖率来源）。于是拆出 `client/vitest.sim.config.ts`：这批文件照跑（`test` 和 `test:coverage` 都在末尾链一条 `npm run test:sim`），只是**不插桩**。带 coverage 的那半从 668s 掉到 ~13s，两端全量 coverage 的总时长反而和过去 PR 上不带 coverage 的 188s 基本持平。**代价**只剩 server shard 的 ~+25%——等在 PR 上是便宜的，红在已合并的 commit 上是不能接受的。
- **retry + 可见性**：12 个 server workspace 的 `vitest.config.ts` 加 `retry: 1`（client 的 e2e/load 两个 config 同样加），并挂 `scripts/flakyReporter.mjs`——把"失败后重试才过"的用例输出成 GitHub `::warning::` 注解 + step summary 表 + `flaky-report.json`（CI 作为 artifact 上传，保留 7 天）。**retry 不是用来和 flaky 共存的**：它把 flaky 从"阻断部署"降级为"可见的待办"，全靠这个 reporter 保证它没被藏起来；一个需要 retry 才过的用例仍然是要修的 bug。client 的**单元测试没有加 retry**——那是纯逻辑套件，没有 DB/网络这类正当的重试理由，加了只会掩盖真实的不确定性。
- **级联假红**：`checkCoverageThreshold.mjs` 读 `TESTS_OK`（ci.yml 用 `needs.*.result` 传入）。测试 job 已挂时缺产物记为"跳过"、退出 0（run 反正已经红、也不会部署）；测试全绿时缺产物仍 fail-closed（那才是真的"覆盖率悄悄不产出了"）。
- **主动发现**：`.github/workflows/flake-hunt.yml`，每晚 02:00 UTC 把 metaserver/worldsvc/rest/client 各连跑 3 次（带 coverage，复现同样的时序），失败即报——树没变，所以任何一次挂都是不确定性；同时收集各 shard 的 `flaky-report.json`（保留 30 天）。可 `workflow_dispatch` 指定 `runs`/`shard` 手动追查。
- **兜底**：`.github/workflows/ci-rerun-once.yml`，main 上失败的 CI run 自动 `gh run rerun --failed` 一次（`run_attempt == 1` 卡住上限，只对 `push` 事件，PR 不自动重跑）。覆盖的是 vitest retry 够不到的那层——runner 抽风、docker pull 超时、mongod 下载中断。重跑成功会重新发一次 `workflow_run: completed`，deploy 照常触发，不需要在 8 个 deploy workflow 那边做任何改动。
- **结构性（本仓库暂时用不了，已确认）**：`ci.yml` 加了 `merge_group:` 触发器，但**GitHub merge queue 只对「组织（organization）名下的仓库」开放，个人账号名下的仓库无论公开与否都用不了**——`bigtaoo/funny` 属于个人账号，API 建 `merge_queue` 规则一律 422 `Invalid rule 'merge_queue'`（同一次调用里其它规则改动能成功，排除了权限问题；GraphQL `repository.mergeQueue` 恒为 null）。想要就得把仓库转到一个组织下（公开仓库转组织后免费可用）。触发器留着，转组织当天即生效，不用改 workflow。
- **替代品（已启用）**：ruleset `Only PR` 的必需检查里补上了 `test coverage report`（此前不在列表里，覆盖率门禁挡不住 PR），且该 ruleset 本来就开着 `strict_required_status_checks_policy: true`——**分支必须先与 main 同步才能合并**，等于强制 PR 的 CI 跑在「已经包含最新 main」的树上。在本仓库这种单人、日均 1~2 个 PR 的节奏下，这条已经覆盖了 merge queue 的绝大部分收益（差别只剩「CI 跑在真正的 merge commit 上」+ 串行排队）。

**写测试时的确定性规则（本轮沉淀，评审按这个看）**：

1. **不许依赖没注入的随机源**。业务代码里的 `Math.random()` 要么走注入（如本轮的 `WorldServiceDeps.rng`），要么测试绕开它（显式坐标/显式 id）。
2. **不许"写完立刻读" fire-and-forget**。正确姿势是 `vi.waitFor` 轮询（先例：`metaserver/test/pvp-card-stats.e2e.test.ts`、`gameserver/test/lifecycle.test.ts`）。
3. **并发用例不许断言具体的交错**。断言要对所有合法交错都成立（先例：`worldsvc/test/review-fixes-2026-08-03.e2e.test.ts` 的 coin conservation 写法）；确实要覆盖某条竞态分支时，注入钩子把那个交错**制造出来**（同文件的 `onSpend`），别指望调度器碰巧给你。
4. **fixture 播种不许是 O(N) 次往返**（2026-09-07 新增，见下）。用例的墙钟时间必须是常数，不能是 `N × 环境延迟`——那样它是过是挂取决于机器有多忙，而不是代码干了什么。批量播种一律一次 `bulkWrite`。
5. **超时不许拿真实时间去和真实工作量比**（2026-09-27 新增，见下）。要测「X 在 T 之内/之后超时」，就用 `vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })` 把被测对象的计时器钉住、只在测试里显式推进；一次性的冷启动成本（worker 拉起、整图地形索引）挪进 `beforeAll`（`hookTimeout` 120s），别让它落在某一例的 15s `testTimeout` 里。

> **规则 1 被违反过一次（2026-09-27 抓到）**：`worldsvc/test/city-siege.e2e.test.ts` 的两例（「首府经真实攻城被打下后结算能读到」「世界中心被打下后发世界频道 + 邮件」）在没改过的 main 上大约四跑一挂，报 `expected 'sect-b' to be 'sect-a'`。
>
> - **随机源藏得很深**：每场攻城战的种子是 `waveSeed(marchId, 波次)`，`marchId` 里带 `marchSeq`，而 `marchSeq` 由 `instance.ts` 的 `initialSeq()` **随机起步**。这是有意的：两个进程或一次重启不能铸出同一个 id。所以业务代码没有 `Math.random()` 字样，规则 1 的字面检查看不出来。
> - **为什么只有这两例挂**：每卡 300 兵对 L10 首府 / 世界中心的波次梯队本来就是险胜，每波存活兵又带进下一波，种子差一点就在某一波输掉。输了就没有伤害排队，城池还归 sect-b。打普通城池的其它用例余量够，所以种子不影响结果。
> - **`retry: 1` 把失败率压低了一半**：关掉重试（`--retry=0`）后 8 跑挂 4。
> - **修法**：在 `beforeEach` 里把 `core.marchSeq` 钉成 0，整份文件的战斗都能复现。加上修复后 `--retry=0` 连跑 12 次 41/41。没有去加兵：单位血量有上限，加兵加不出余量，只会把问题藏得更深。
> - **可复用的判据**：任何带「战斗 / 攻城结果」的 e2e，先查种子从哪来。只要链上有 `initialSeq` 这类随机起步的序号，就要在测试里钉住。
> - **同日第二个会话独立复核**：另一个会话在不含上述修复的树上也看到了同样的症状，`--retry=0` 5 跑挂 3，错误里还多一种 `expected undefined to be 'sect-a'`，也就是城没被打下来、没有主人，同样是输了一波。复核时把 worldsvc 里所有种子来源翻了一遍：`waveSeed` 只在 `baseSiege.ts`、`cityDefenders.ts`、`citySiege.ts` 三处被调用，种子全都取自 `marchId`；`siegeSeq` 虽然也是随机起步，但只用来铸 `siegeId`，不喂任何种子；`deps.rng`（`core/spawn.ts`）只管自动落点，而本文件的 `joinWorld` 给的是显式坐标，用不到它。所以钉住 `marchSeq` 一处就够了。在合进当日分支的树上 `--retry=0` 单独再连跑 12 次，全部 41/41。
> - **顺带一条教训**：跑多次循环时别用 `grep "Tests  41 passed"` 判断通过。vitest 的输出里有 ANSI 颜色码，这个字面串永远匹配不上，12 次全过也会被判成 12 次全挂。要么设 `NO_COLOR=1`，要么只 grep `41 passed`。

> **规则 3 又被违反过一次（2026-08-27 抓到）**：`auctionsvc/test/journal-atomicity.e2e.test.ts` 的「同一竞拍者同一金额两次出价」那例写的是 `Promise.allSettled([placeBid, placeBid])` + `expect(fulfilled).toHaveLength(1)`——**这个文件自己的头注释就写着「并发一律在读写窗口内注入，绝不用顺序调两次代替」，而这一例恰好是被禁的那种写法**。
>
> 两种交错都合法：输家在 `journal.begin` 撞上一行还在 `CLAIM_GRACE_MS` 内的 `pending` 行 → `REV_CONFLICT`（被拒）；但若输家先取完快照、赢家整条跑到 `done`，输家再进 `begin` 拿到的是 `state:'replay'` → **它也 fulfil**（无害，replay 什么都不动）。于是那条 `toHaveLength(1)` 大约二十跑一挂，被 `retry: 1` 糊了过去。**钱的不变量（只扣一次 / 零退款 / 余额 990）在两种交错下一直都成立**——不确定的只有那个计数，所以它一分钱都没多守住，只产出噪声。
>
> 修法：拆成两例，两个交错**各自注入**。①第二次出价注入进第一次的「领账本行 → topBid CAS」窗口（`svcWithHook`），必然被 `begin` 拦下——这才是修复前真会出钱的那条分支。②另一例钉 replay 那个顺序，而它**写不成顺序调用**：第一笔落完 `topBid` 就是 10，同额重提会死在**最小加价检查**（`BID_TOO_LOW`）、永远到不了 `begin`；replay 分支只对「取快照时 `topBid` 还是 null」的调用方可达，所以注入点是输家**自己的快照读**——`svcWithHook` 表达不了（它的 hook 永远跑在真调用**之前**，而这里要读先发生），用了一个局部 proxy。两例都做了变异验证（拆掉 `begin` 的 in-flight 守卫 / 把 `done` 当成可重开的 `aborted`），全量套件 `--retry=0` 连跑 5 次 255/255。
>
> **两条可复用的判据**：①**一份把规则写在头注释里的文件，不等于它每一例都遵守**——审查并发用例要看代码，不要看文件声称的纪律。②看到 flakyReporter 报「重试才过」时，先问的不是「哪里有竞态」，而是「**这条断言对所有合法交错都成立吗**」；本例里产品代码一点问题都没有，红的是断言。

> **规则 2 的变体：固定 sleep 等一个带退避的重试链（2026-09-27 抓到）**：`matchsvc/test/gatewayClient.test.ts` 的「match_found still gives up at error」等 400ms 看 `internal POST failed`。但 `postInternal` 的 `retries=2` 两次退避是 `150·2^attempt + jitter(0..149)`，合计 **450–748ms**——400ms **永远等不到**，`--retry=0` 下是 100% 红，不是偶发。它能「重试才过」是因为**第一次尝试留下的那条 push 还在跑**，在重试那次重新装好的 `console.error` spy 里写进了错误。所以 flakyReporter 连着几晚报它（2026-09-24 ~ 27 四次 flake-hunt 里三次），CI 却一直绿。
>
> 修法：`vi.useFakeTimers()` + `advanceTimersByTimeAsync`。并且把退避窗口的两端都钉住：推进 449ms（最短合计退避之下）时应当只有 2 次 fetch、没有 ERROR；再推进到 749ms 时 3 次 fetch + 一条 ERROR。`--retry=0` 连跑 12 次 9/9，全包 260/260。
>
> **可复用的判据**：①一条「重试才过」的用例，先用 `--retry=0` 跑三遍——**次次红的不是 flaky，是等待时长算错了**，而通过全靠上一次尝试泄漏过来的异步尾巴。②等一条已知时长的定时器链，用假时钟推进，不要用真 sleep 去猜一个「够长」的数：带 jitter 的退避，只有把上下界都算出来才知道「够长」是多少。
---

## 规则 4 的来源：`economy.e2e.test.ts` 的三个 equipment 用例卡在 15s 线上（2026-09-07，worktree `cranky-bhaskara-50e749`）

**现象**：`metaserver/test/economy.e2e.test.ts` 的「gacha inventory-full overflow → mail」组，三个 equipment 用例在 CI 命令（`npm run test:coverage`）下测出 **15.25s / 15.23s / 15.57s**，而 `testTimeout` 正是 **15000ms**。同组的 `mailed attachments` 那例 21.9s，靠一个 2026-08-13 加的 `, 30000` 单例超时活着。全量套件跑一次会有两例被 flakyReporter 记成 FLAKY——`retry: 1` 正在遮住它。

**根因不是"越往后越慢"**（这是当时的第一直觉，实测不成立）。`--retry=0` 单跑该文件的逐例耗时：前 61 例平在 ~510ms、无任何趋势；overflow 组的耗时与**播种的文档数严格成正比**，与它在文件里的位置无关：

| 用例 | 播种文档数 | 耗时（无 coverage） |
|---|---|---|
| roster ×3 | 500 | 1393 / 1375 / 1607 ms |
| equipment ×3 | **1000** | 2762 / 2772 / 2353 ms |
| mailed attachments | 500 + 1000 | 3149 ms |
| fresh account | 0 | 511 ms |

139 个文件的全量套件里再测一次，同样是 2.88–2.92s——**跨文件不累积**，同一个 mongod 被反复 `dropDatabase` 也没有把它拖慢。

真因在 `test/helpers/{equipment,cards}.ts`：`seedEquipmentBatch` / `seedCardBatch` 写的是 `for (const inst of instances) await seedXxx(...)`，**每个实例一次 `updateOne` 往返**。于是用例墙钟 = `cap × 环境延迟`。而 `EQUIPMENT_INV_CAP` 在 **2026-08-10 从 300 提到 1000**——那次容量提升把这三个用例的播种成本一次性乘了 3.3 倍，把它们推到 15s 线上；`CARD_INV_CAP` 还是 500，所以 card 那三个（8.2s）只是排在后面等着。这就是为什么"最近的改动没碰过它"却突然开始挂：改的是常量，不是测试。

**修法**（治本，不动 `testTimeout`）：两个 helper 各改成**一次 `bulkWrite(..., { ordered: false })`**，1000 次往返变 1 次；顺手把 `$set` 的文档形状抽成 `equipmentDoc()` / `cardDoc()`，单条与批量共用一份定义。`mailed attachments` 那例的 `, 30000` 一并删掉——它是同一个根因的补丁。

**效果**（同一台机器，`npm run test:coverage` 口径，两个文件 119 例全绿）：

- 改前：equipment 三例 15.25 / 15.23 / 15.57s，`mailed attachments` 21.9s。
- 改后：`economy.e2e` + `equipment.e2e` **全部 119 例中位数 1047ms、最大 1519ms**，最慢的那例还不是播种用例。距 15s 有 ~10 倍余量。
- 无 coverage 口径：equipment 三例 2762ms → 1099ms；扣掉该文件 ~510ms 的每例底噪后，播种部分 2251ms → 93ms（**24×**）。

**两条可复用的判据**：①**"越往后越慢"要先用逐例耗时证伪**——本例里 61 个前置用例的耗时是一条水平线，把注意力引向"共享状态累积"会完全走错方向；耗时与**用例自己的输入规模**对齐才是真信号。②**改一个容量常量，等于改了每一个把该常量当循环上界的测试的运行时长**。`EQUIPMENT_INV_CAP` 那次 300→1000 的 PR 在测试侧是零 diff，代价却全落在这里——播种成本写成 O(1) 往返，这类改动就再也波及不到时间维度。

**顺带**：该文件每个 `beforeEach` 都 `dropDatabase()` + `ensureIndexes()`（约 40 个 `createIndex`），这就是那条 ~510ms 的底噪，70 例合计 ~35s，是文件时长的大头。它是常数、不制造不确定性，本轮没动。

---

## 规则 5 的来源：worldsvc 两个只在机器忙时挂的用例（2026-09-27，worktree `nifty-chebyshev-0f8e6b`）

**现象**：2026-09-27 worldsvc 全量 `--retry=0` 连跑 6 次，第 5 次挂了两例，另外 5 次都没挂。第 5 次跑的时候，另一个 worktree 正在 `npm install` 和构建：

- `computePool.test.ts` 的 dispatch-time arming regression：前 5 个本该 resolve 的任务里有一个 `timed out after 400ms`。
- `httpApi.e2e.test.ts` 的 `POST /world/march → occupy march`：`Test timed out in 15000ms`。

**复现**：机器没法真正空下来（同时有其它会话在跑，采样 CPU 占用 9–85%，33 个 node 进程），就在这种常态负载下逐文件各跑 12 次 `--retry=0`：`computePool` **1/12 挂**，错误与第 5 次完全一样；`httpApi.e2e` 12/12 过，但 march 那一例的耗时是 **4.0–7.8s**，离 15s 线只有约 2 倍余量，第 5 次那种负载足够把它推过线。两例的问题都在测试本身，不是偶发。

**根因 1（computePool）**：fixture 每个消息回复前固定等 150ms，超时设成 400ms，看起来留了 250ms 余量。但第一个任务的 400ms 是从 `dispatch()`（也就是 `postMessage`）开始算的，而这时 worker 线程可能还没起来：拉起线程、用 tsx loader 转译 fixture 都算在这 400ms 里。于是余量不再是一个常数，而是减去了机器此刻有多忙。
**修法**：只把主线程的 `setTimeout`/`clearTimeout` 换成假的（worker 线程和它的消息仍然是真的），fixture 改成立即回复，并改名为 `answerThenHangWorker.ts`。测试对前 5 个任务各推进 0.9T 的假时间，第 6 个任务因此排队 4.5T；它被派发后，推进 T−1 不应超时，再推进 1 就必须超时。**推进必须用同步版 `advanceTimersByTime`**：第一版用了 `advanceTimersByTimeAsync`，它在推进途中会让出事件循环，worker 的真实回复就会插进来，下一个任务提前被派发，吃到两段推进，结果 3 跑挂 1。同步推进期间不会处理任何消息，所以每次推进时在飞的都是确定的那一个任务。**变异验证**：把计时器改回在 `submit()` 时武装，这例立刻失败（第 2 个任务在飞行中超时），不是空转通过的假回归。

**根因 2（httpApi march）**：这是整份文件里第一次寻路。它在自己的 15s 里先懒加载整个 compute 池（N 个 worker 冷启动），再构建 1500×1500 地形索引（约 2.5s 纯 CPU）。生产环境这笔钱由 `index.ts` 在启动时的 `warmWorld` 付掉；`march-dispatch-concurrency.e2e` 早就在 `beforeAll` 里这么做了，这份文件漏了。
**修法**：`beforeAll` 里调一次 `getComputeBackend().warmWorld(W, …)`（`hookTimeout` 120s），`afterAll` 里 `shutdownComputeBackend()`。改完后 march 这一例低于 300ms 的慢用例阈值（原来 4–8s）。

**改后验证**（仍是同样的常态负载）：`computePool` 12/12、`httpApi.e2e` 12/12，其中一次 `httpApi.e2e` 因为其它会话的负载整份跑了 44s（平常约 9s），依然全绿。

**可复用的判据**：一个超时断言的余量如果是「超时 − 真实工作耗时」，那它其实测的是机器有多忙。审查时先看超时从哪一刻开始计时，再看这段时间里包不包含冷启动。

---

## 守卫脚本自己接入测试 + 两条 canary（2026-08-20，worktree `feat/guard-script-tests`）

`server/scripts/checkWorkspaceCoverage.mjs`、根 `scripts/checkFileLength.mjs` 和根 `scripts/checkDocLinks.mjs` 是三道 CI 门禁，此前**零测试**。这不是"顺手补个覆盖率"——这两个脚本的失效方式是**变绿**：

- `checkWorkspaceCoverage.mjs` 的每一个检查都在遍历 `package.json#workspaces`。列表为空时所有循环都是空转，它会打印 `OK — all 0 workspaces` 并退 0，看上去像一次干净的运行。
- `checkFileLength.mjs` 在 `collectSourceFiles` 返回空数组时打印 `scanned 0 source files, 0 over 500 lines` 并退 0 —— 跟"仓库很健康"的输出无法区分。`--root` 写错、`EXCLUDE_DIRS` 被放宽、某个 `--exclude-prefix` 打错字，门禁就此静默退休。

也就是说，**这两道门禁一旦坏掉，症状是 CI 一直绿，没有任何东西会察觉**。`scripts/checkDocLinks.mjs` 早就为这件事写了 canary（"if this ever hits zero the scan silently stopped working … every check below would pass vacuously"），这两个没有。

**做法**

- 各补一条 canary：workspaces 为空 → 失败；扫到 0 个源文件 → 失败。两条的报错都明说"这次运行什么也没验证"，而不是报告成功。
- `checkWorkspaceCoverage.mjs` 加 `--root=<dir>`（默认仍是脚本自身所在的 `server/`，CI 不变），拼写与兄弟脚本 `checkFileLength.mjs` 早已有的那个一致。这是让它能对着 fixture 目录树跑的唯一改动，**没有**为了可测性去重构内部结构。
- 新增 `shared/test/guardScripts.test.ts`（28 例）：**spawn 真正的 CLI 入口，断言退出码 + stdout**，不 import 内部函数。理由是退出码才是 CI 真正消费的契约；fixture 是 `mkdtemp` 出来的临时目录树，`afterEach` 清掉。
  - `checkWorkspaceCoverage` 11 例：happy path、canary、workspace 漏在 `tsconfig.build.json#references` 外、references 里有已删服务的残留条目、缺 `tsconfig.test.json`、缺 `typecheck:test` 脚本、**exclude 被 fulllink 程序接管（通过）**、无人接管（失败）、接管程序文件整个不存在（失败，而不是当成"没什么要查的"）、glob exclude 被拒、两类问题同时出现时都报出来。
  - `checkFileLength` 10 例：happy、canary、新超限文件不在 baseline、baseline 内不超、超过 baseline 记录值、reason 太短（G3 形状规则）、超过 hard cap、baseline 条目已缩回限内（非阻塞提示且退 0）、`generated/`+`test/`+`.d.ts` 确实被跳过、用法错误退 2。
  - `checkDocLinks` 7 例：happy、目标文件不存在、`#anchor` 无对应标题（含一条 **CRLF + 中文标题** 的通过方向——脚本头部专门记了这两个曾导致「匹配不到任何东西却全绿」的坑）、**孤儿文档**、只靠自链蒙不过去、`README.md`（任意层级）与 `CLAUDE.md` 的入口豁免、以及它自带的 canary（扫到 0 条相对链接就失败）。它**不需要** `--root`：靠 `git ls-files` 发现文件、对 `process.cwd()` 解析路径，所以 fixture 就是「换个 cwd」——顺带把它跟 git 的接线一起测了，而不是塞一个假文件列表进去。
- 最值得钉的是那条**通过**方向的用例：ownership 检查两边的路径拼写故意不同（`exclude` 相对 `server/<ws>/`，`include` 相对 `client/`），只有归一成同一种 repo 相对 POSIX 形式才对得上。归一写坏了会 fail-closed（吵闹但安全），所以真正需要证明的是"它确实能对上"，而不是"它会报错"。

**顺带发现（不在本次范围内修）**：跑真仓库时 `check:filelength` 在当日分支上**本来就是红的**，两处都来自别的会话的合并——`server/shared/src/slg/core.ts` 687 行且不在 baseline（2026-08-19 那批 `isCityGroundTile`/`tileFeatureBuilding` 上移导致），`client/src/net/WorldApiClient.ts` 544 行 vs baseline 542。canary 只在"扫到 0 个"时才触发，跟这两条无关；主检出上未带任何本次改动复现同样结果。拆还是进 baseline、以及 +2 的理由，都该由改动它们的人定。

**验证**：新用例 28/28 绿（两条 off-by-one 期望值在首跑时就被自己咬出来了，说明它们真的在读输出而不是只看退出码）；`shared` 全量 52 文件 1028 例绿；`shared` `typecheck:test` 干净；两个脚本对真仓库跑的结果与改动前一致（`checkWorkspaceCoverage` 绿；`checkFileLength` 红在上面那两条既有问题上）。

**后续（2026-09-16）**：`checkDocLinks` 那 7 例现在是 8 例，且 `docTree()` 的 fixture 默认多带一处「真实存在的源码路径」——ADR-091 给脚本加的第 4 项检查同时给 canary 加了 `pathsChecked === 0` 这一半，而这些 fixture 树只有三五个文件、一处路径都不提，于是 6 例集体踩中。教训是这一节自己就该预料到的：**给门禁加一条「扫到 0 就判红」的判据，等于给所有小 fixture 加了一条新前提**，改 canary 时要连着这套测试一起跑。

## 第四道守卫：`tools/` 可达性闸门（2026-08-20）

家族里的第四个脚本，跟上面三个同形（根 `scripts/checkUnreachableModules.mjs`，带 `--root=` seam、带 canary、由 spawn 真 CLI 的测试钉住）：**判红条件是某个 `src/` 下的源文件从任何根都到不了**。根有三类——bundler entry、`--extra-root` 声明的兄弟产物目录、`test/**`。

起因不是理论洁癖：`tools/animator/src/` 里躺着 1424 行重构前的死模块（13 文件），**同时躲过了行数闸门和覆盖率闸门，而且是构造性的**——每个文件都不到 500 行，又全在 coverage `include` 之外。它是有人恰好手跑一次 import 遍历才发现的。这条闸门就是把那次遍历固化下来。

- **最容易写错、也最要紧的一处**：`./x` 的候选顺序必须 `x.ts` 先于 `x/index.ts`。animator 那张死图正是靠这一点自闭合（死的 `renderer.ts` 里 `from './skeleton'` 命中死的 `src/skeleton.ts`，不是活的 `src/skeleton/Skeleton.ts`），顺序反了整张死图会被判成活的。这条做过 red-then-green 实测。
- **测试**：`server/shared/test/reachabilityGuard.test.ts`（15 例），末例是真仓库集成（跑 `tools/` 封装、断言 5 个包全 OK）——封装里包名写错或漏了 animator 的 `--extra-root`，前 14 例全绿也守不住任何东西。另一条 red-then-green：把 import 正则从 `[^;]*?` 改成 `.*?`（不跨行）→ 跨行那例红，**并且真仓库集成例也跟着红了，因为 `ops` 里真有一处跨行 import**。
- 口径与范围细节（为什么测试文件也算根、为什么 `client`/`server`/`desktop-shell` 不在范围内）见 [`tools-testing.md`](tools-testing.md)「可达性闸门」。

## `tools/` 接入覆盖率报表：reported, not gated（2026-08-20，worktree `feat/tools-coverage-gate`，ADR-070）

上面那条「14 个包全部 ≥90%」的里程碑从来没覆盖工具链——`tools/` 完全在门禁之外，且**不是**"缺数据 fail closed"，而是根本不在 `coverageLib.mjs` 的清单里：五个工具包都没有 `test:coverage` 脚本、都没装 `@vitest/coverage-v8`，`tools-test` job 不产 coverage 产物，`coverage-report` job 连 `needs` 都不含它。现在补上，细节与各包台账见 [`tools-testing.md`](tools-testing.md)，这里只记工具/流水线侧的三点：

- **`coverageLib.mjs` 多了第二类行**：`NOT_GATED_JSON_SUMMARY_PACKAGES`（5 个 `tools/*`），`collectRows` 给每行打 `gated` 标记与 `srcFiles` 计数。`gated: false` = 进报表、**必须产出 coverage**、但百分比暂不比 90%。产出缺失照样 fail-closed——「tools/ops 悄悄不产 coverage 了」是断掉的流水线，跟它在哪个清单上无关；这条也是这一阶段唯一能替 tools 守住的东西（百分比走 ADR-070 的 Phase 4 逐个 ratchet）。
- **两处既有缺陷顺带修掉**：①门禁把「完全没产出」报成「低于 90% 门槛」——对 not-gated 包这话直接是错的（它豁免于门槛却仍然失败），对 gated 包也会把人引去找缺失的测试而真正要修的是缺失的 CI 步骤；现已分成两条消息。②补上兄弟守卫早有的 canary：待检包数为 0 时判红，而不是印「all 0 packages >= 90%」退出 0。
- **两条反刷分护栏**：报表每行新增 `Scope (files)` 列（measured / `src` 源文件数；2026-09-02 改名 `Scope (measured/src)`，并把除法先做掉、占比 <60% 打 ⚠️——见本册末节）——`client`（只圈 `src/game/**`）和四个 scoped 的 tools 包都刻意只测全树的一部分，这是合理且有记录的选择，但也是**唯一能不加测试就抬高百分比的旋钮**，把 scope 大小印在它所修饰的数字旁边，缩窄在同一张表里就现形；`checkCoverageThreshold.mjs` 则每次运行都复述 not-gated 包的当前值与目标（绿跑也印），只写在设计文档里的「临时豁免」会无声变成永久。`Overall` 仍只统计 gated 包——把 tools 折进去会悄悄重定义一个自 2026-08-15 起就意为"发布门禁实际强制的覆盖率"的数字。
- **CI**：`tools-test` 改跑 `npm run test:coverage`（这些套件都是纯逻辑、各约 1s，不存在 client 那种 v8 插桩税），上传一个以 `tools/` 为根的 artifact（同 server `rest` 分片那个 rooting 技巧），`coverage-report` 增加 `needs: tools-test` + 下载回 `tools/`，并把 `tools-test.result` 并入 `TESTS_OK`（否则一次 tools 测试挂会自报两次红，正是上面 `TESTS_OK` 那条要打断的级联）。
- **测试**：新增 `server/shared/test/coverageScripts.test.ts`（18 例）——与 `guardScripts.test.ts` 同一手法（spawn 真实 CLI 打 fixture 树，退出码才是 CI 消费的契约）。**注意一个坑**：vitest **无法加载项目 root 之外的 `.mjs`**（整文件报 SyntaxError、位置指在 import 说明符上），所以包清单和 `countSrcFiles` 是通过子进程（`libEval`）读的，不是直接 import。三条关键断言都做过红检（把行为改坏确认变红再还原）。

## 第五道守卫：非 workspace 包必须被 ci.yml 点名（2026-08-21，ADR-071）

`server/tools/econ-sim`（SLG 经济模拟器，3509 行 + 18 例测试）不是 workspace。后果不是「少一个包」，而是**所有按 workspace 扇出的东西同时够不着它**：`tsc -b tsconfig.build.json` 的 solution 文件、`npm run <x> --workspaces --if-present` 的每一次扇出、`coverageLib.mjs` 的包清单——于是它的 typecheck 和测试**从来没有在 CI 里跑过一次**，而它 import `@nw/shared`/`@nw/engine` 的数值常量，最后一次改动是 ADR-069（2026-08-19）。这类失效同样是安静的：引擎改个数值把它变砖，要等到有人真去跑模拟才知道。

- **修法不是「加两个 CI 步骤」**，而是给 `checkWorkspaceCoverage.mjs` 加第五道检查：从磁盘枚举 `server/` 下所有**非** workspace 的 `package.json`，凡有 `test` 脚本的，必须能在 `.github/workflows/ci.yml` 里找到一个 `working-directory:` 指着它、且 `run:` 真的跑那个脚本的步骤（有 `typecheck` 的同样要）。**从磁盘枚举**是重点——这个脚本当初存在的理由就是手写清单漏了 `socialsvc`/`botsvc`，用手写清单补手写清单的洞没有意义。
- **近似名字刻意判否**：`npm run test:coverage` 不算跑了 `test`，`typecheck:test` 不算跑了 `typecheck`（正则用 `(?![\w:-])` 收边）。一个名字差一点的步骤能让检查过而脚本不跑，那这道守卫就白加了。
- **解析方式是文本，不是 YAML parse**：按 `- name:` 切步骤、各自取 `working-directory:` 与 `run:` 正文。这些脚本刻意零依赖，而 ci.yml 里的 `working-directory` 全是单行值。
- **econ-sim 不进 90% 名单**：3509 行里大半是 `*Run.ts` 入口脚本，设百分比门槛只会买到「为百分比写的测试」。**跑它的 18 例**才是要的——它们锁的是强化保护成本、据点战斗这类平衡数值。CI 里它挂在 `rest` shard（不需要 Mongo/Redis，5s；单开一个 runner 会花 30s 装环境跑 5s 测试），typecheck 挂在 `server-checks` 的 `tsc -b` 之后（要靠那步产出的 `dist/` 解析 `@nw/*`）。**不需要安装步骤**：它自己没有 `node_modules`，`tsc`/`vitest`/`@nw/*` 全靠向上走解析到 `server/` 的 hoist 树。
- **测试**：`guardScripts.test.ts` 28 → **32** 例（+4：两个脚本都有步骤时通过——这条是承重的，它证明 `working-directory` 的匹配真的对得上而不是全都判红；没有步骤时失败并同时点名 `test` 与 `typecheck`；`test:coverage` 这种近似名字不算；没有 `test` 脚本的包不管）。fixture 侧新增两个旋钮：`extraPackages`（造非 workspace 包）与 `ciSteps`（造 ci.yml）。三向反验都在真仓库上跑过一遍（无步骤→红、两步都在→绿、只有 test→红且只报 typecheck）。

## 运行摘要读不下去：两张表合成一张，加 Headroom / Δ（2026-09-02，worktree `feat/coverage-summary-readability`）

起因是 owner 看 CI 运行摘要页的一句话：「标题全是一样的，大部分也都是 93%」。拿 run 33611845069 的五个 coverage artifact 在本地把两个脚本各跑一遍复现，问题有六条，且**每一条都不是渲染细节，而是这张表答不上人真正带来的问题**：

1. **两张表，一张是另一张的子集**。`coverageSummary.mjs` 的 `## Test coverage` 19 行，`checkCoverageThreshold.mjs` 紧跟着又追加一个 `## Coverage threshold check (>= 90% lines per package)` 标题 + 同样 19 行，`Lines` 列逐字节相同，只多一个绿跑时 19 个一模一样 ✅ 的 `Status` 列。约 40 行表格传达一个 bit。
2. **`Statements` 列恒等于 `Lines`**：v8 provider 下两者本就等价，而 `readLcov` 里 `statements` 是直接赋成 `lines` 的——一整列**不可能**跟旁边那列不同。
3. **结论在最下面**：`**PASSED**` 是第二张表末尾的那行。
4. **行序是包清单顺序**，`server/engine` 排最后只因为它是走 lcov 解析器的那个。没有任何风险排序，于是 `90.7%` 和 `100.0%` 在视觉上一样重。
5. **离红线还有多远，根本没打出来**。metaserver 90.7% / 8670 行 = 只剩 65 行余量；gameserver 92.1% / 924 行 = 只剩 19 行。后者才是最脆的那个，但在按百分比读的表里根本排不到前面。
6. **没有 Δ**。绿跑时人唯一真想知道的是"动了没有"，而这张表一年来答不上。

改法：

- **一张表，一个标题，结论进标题**：`## Coverage — ✅ 19/19 packages ≥ 90% lines · overall 94.8%`。失败/回退/`not enforced` 这类要动手的东西留在**折叠外**，19 行明细收进 `<details>`（step summary 支持这个 HTML 子集）——绿跑默认视图三行。
- **谁写摘要页**：只有 `coverageSummary.mjs`。`checkCoverageThreshold.mjs` **不再写 `$GITHUB_STEP_SUMMARY`**，只往自己的 step 日志打失败行 + 决定退出码——那本来也是它唯一独有的东西。两个脚本的结论来自**同一次 `evaluate` 调用**，所以只需要一个去渲染，也不可能互相矛盾。**副作用：`TESTS_OK` 现在要传给两个 step**（报表那步需要它才能印出 `⏭️ not enforced` 那个标题，以前只有门禁认这个变量）。
- **脚本分层**（三个文件，两个是薄壳）：`coverageLib.mjs` = 包清单 + 两个后端解析器 + `evaluate`（判定：谁过、以哪种方式没过、加权 overall、一个 `verdict`）+ baseline 读写；`coverageReport.mjs`（新）= `renderSection`，纯表现，不读文件不做判断；两个入口脚本各 50–80 行。**为什么拆**：渲染直接堆在 lib 里会让它到 496 行——离全仓库遵守的 500 行只差一点，而且那时它已经不止一个职责；两半之间唯一的共享物就是 evaluate 出来的那个对象，放一起也没有省下任何东西。
- **删 `Statements` 列**；新增 **`Headroom`**（`gateHeadroom`：当前已覆盖的行还能丢多少才破线，也约等于"还能加多少未测新代码"），并**按它升序排，最脆的在最上面**。排完立刻看出之前被 93% 淹掉的事：gameserver / botsvc / gateway 只剩 19 / 27 / 40 行余量，随手加个未测文件就红；而最显眼的 metaserver 90.7% 其实排第五。
- **`Scope (files)` → `Scope (measured/src)`**，把除法先做掉并在占比 <60% 时打 ⚠️。ADR-070 加这列是为了防「缩 include 抬 %」，但没人会在扫 19 行表格时去心算 108÷502——于是全仓库 scope 最窄的那行（client，22%）反而是页面上最不显眼的。护栏本身没变，只是终于看得见了。
- **Δ 列（对齐"上一次绿的 main"）**：`ci.yml` 用 `actions/cache` 把一份 `coverage-baseline.json` 在 run 之间带着走——`actions/cache/restore` 每次都恢复（`restore-keys: coverage-baseline-main-` 前缀取最新），`actions/cache/save` **只在 `success() && push && ref == main` 时**存。三个条件各有用处：`success()` 防"刚破线的那次成为后来人的对照基准"，push-to-main 防一个 PR 把参照物从旁边其它 PR 脚下挪走，key 带 run id 是因为 cache 条目不可覆盖（同 key 就是永久陈旧）。默认分支的 cache 对所有分支可读、反之不可读——这正好是"PR 跟 main 比、PR 之间互不干扰"想要的语义。基线缺失/损坏是**安静路径**：Δ 印 `—`，并明说一句为什么，不是失败（首次落地、cache 过期、本地跑都是这个状态）。
- **回退单独提到折叠外**：`⚠️ Line coverage dropped in N package(s) since the last green main: ...`。仍在 90% 之上却掉了一个点，正是"最后变成 90.1% 而没人注意到"的那个状态——门禁看不见它，所以报表必须看见。
- **顺带修掉一个旧算错**：`measured` 原本是"总数 − skipped"，而 `skipped` 只算「测试 job 挂了所以不追究」那一类；于是**测试全绿、某个分片却没产出 coverage** 时，标题会印「19/19 measured」，正好压在下面那句「1 package produced no coverage output at all」上面。现在 `measured` 只数真出了数字的行（红检过）。

测试：`server/shared/test/coverageScripts.test.ts` 从 15 例扩到 26 例。既有断言里有 5 条随文案迁移（`NOT ENFORCED` 大写段落搬去了摘要页、门禁日志是小写那行；below-bar 消息多了 headroom；scope 列改名带百分比；全缺产物那例的落脚文案换成 `produced no coverage output at all`）。新增三组：`run-summary section`（**只有一个 `##` 标题**、门禁跑完那份文件逐字节不变、三种标题各自的措辞、`measured` 只数真有数字的行、headroom 数值与排序、`Statements` 不存在、⚠️ 只在窄 scope 出现）、`coverage baseline (Δ column)`（自己写的基线能读回来 → `±0`；仍过门禁但掉一个点 → 回退行出现**且在 `<details>` 之前**；基线里没有的包 → `new`；缺失/损坏 → 印那句说明且退出 0）、`gateHeadroom`（三个数值 + 跟着 `COVERAGE_THRESHOLD` 走 + missing 行返回 null）。**四条关键断言做过红检**（门禁重新写摘要页 / 改成按包名排序 / 回退行挪到折叠内 / `measured` 换回旧算法，各自确认变红再还原）。

**排序那条断言第一版是假的**，值得记一笔：原来选的两个包是 `server/admin`(91%) 和 `server/shared`(99%)，可它们的**字母序恰好跟 headroom 序一致**——把实现换成 `sort by pkg name` 照样全绿。改成 `server/worldsvc`(91%) 与 `server/admin`(99%) 才让两个序相反，红检这才真的红。跟 `coverageScope.test.ts` 那批"断言的是符号引用、值对不对都能过"是同一类陷阱。

**没做的**：没把 `Δ` 变成门禁。回退是**报表**的事——一个"不许掉超过 0.5 点"的硬门槛会在正常重构（删掉一坨覆盖好的死代码）时误红，而 90% 那条线已经是硬约束了。

## 第二条门禁线：分支覆盖率也卡 90%（2026-09-03）

上一节末尾"没做的"那条说过不把 Δ 变成门禁，理由是回退属于报表的事、90% 那条线已经是硬约束——**但那条硬约束只量行覆盖率**。这一节补的就是这个：`checkCoverageThreshold.mjs` 从 2026-08-15 落地起就只看 `lines.pct`，脚本头注释也写明了"分支/函数只是参考不设门槛"，理由是本仓库所有"补测"记录和记忆笔记一直拿行 % 当**那个**数字。

**为什么现在补**：把没人卡的那一列量了一遍（19 个进门禁的包全量 `test:coverage`），结果是**行覆盖率全部 ≥90%，13 个 server 包里 7 个分支低于 90%**——`server/admin` 是 93.81% 行 / 82.09% 分支。基线表和逐包缺口在 [`server-testing-coverage.md`](server-testing-coverage.md) 的"全仓分支覆盖率横向核实"一节。这不是四舍五入的差别：没被覆盖的分支系统性地集中在**缺字段兜底、拒绝路径、输掉的 CAS 竞态**上，也就是只在出错时才走的那些代码——恰恰是最值得有测试的部分。函数覆盖率**仍然不设门槛**：它是最容易靠"把函数调一次、什么都不断言"满足的指标。

改动（三个脚本 + ci.yml，共约 90 行）：

- **`coverageLib.mjs`**：新增 `DEFAULT_BRANCH_THRESHOLD = 90`（**独立常量**，不跟 `DEFAULT_THRESHOLD` 共用一个数——两条线是对两个指标的两个独立决定，合成一个数意味着以后动其中一条会静悄悄把另一条也动了）；`readGateEnv` 多读一个 `COVERAGE_BRANCH_THRESHOLD`；`gateHeadroom(row, threshold, metric = 'lines')` 泛化成能算任一指标（默认值让所有既有调用点原样可读）；`evaluate` 给每行结果加 `below: ['lines'|'branches']` 数组 + `branchPct`/`branchHeadroom`，返回值多一个 `belowBranchBar` 列表。
- **为什么是 `below` 数组而不是继续 `!reason` 推导**：`belowBar` 原来是 `failures.filter((f) => !f.reason)`——在只有一条线的时候这是对的，但第二条线一落地，它会把每一个分支失败都归类成行失败。三个下游报告点现在过滤一个显式事实。
- **一个包同时破两条线，就在两条消息里各出现一次**，不是只报一次：`给未测的行补测试` 和 `把你已经在跑的条件走另一边` 是两件不同的活，砍掉第二条就是砍掉一半指令。
- **`coverageReport.mjs`**：标题两条线都点名（绿跑印 `≥ 90% lines / 90% branches`——**只印 `≥ 90% lines` 的标题正是让分支漂了一年还看着一切正常的那句话**）；折叠外多一条分支失败行；表格加 `Δ br` 和 `Br. headroom` 两列；**排序改成按两个 headroom 里更紧的那个**（"最脆的在最上面"在只有一条线时等于行 headroom，有两条线之后，一个还剩 400 行余量、只剩 3 条分支余量的包才是最脆的，按行 headroom 排会把它扔到表格最底下）；`Branch coverage dropped in N package(s)` 回退行——baseline 文件从写下来那天就存着分支数字，只是没人读。
- **`ci.yml`**：步骤名 `enforce >=90% line coverage per package` → `enforce >=90% line and branch coverage per package`。
- **没有做的：per-package 豁免名单**。ADR-070 Phase 4e 刻意把那套机制退役了（理由：留一条能豁免的活路，就是在邀请人去走它而不是去干活），所以这里**只有一个全局旋钮** `COVERAGE_BRANCH_THRESHOLD`。整仓降线是一个显眼的、明显临时的、一行的动作；一份被免除的包清单两样都不是。

**⚠️ 落地即红**：6 个包（commercial 81.3% / metaserver 85.9% / worldsvc 87.0% / auctionsvc 88.2% / socialsvc 89.2% / ~~botsvc 89.4%~~ → 98.17%，同日补完）当场破线，合计缺 362 条分支；因为 8 个 `*-deploy.yml` 都靠 `workflow_run.conclusion == 'success'` 门控，**这段时间所有部署被挡**。这是知情选择（先立线、再逐包补，让门禁去驱动补测），不是意外。真要在补完之前发一次版：`COVERAGE_BRANCH_THRESHOLD=80` 临时降线。排序后的表格顺带露出了行 headroom 从来看不见的东西——**gameserver 和 gateway 只剩 +5 条分支余量**，随手加个 `if` 就红。

测试：`coverageScripts.test.ts` 从 29 例扩到 36 例。夹具的 `coverageTree` 拆出 `pct`（行）和 `branchPct`（分支）两个独立旋钮——**这是这次最关键的夹具改动**：原来 `metric(p)` 把四个指标一起设成同一个数，那样既表达不出"一个指标过、另一个不过"这个门禁存在的理由，又会让每一条既有的行覆盖率用例意外变成分支用例（`honours COVERAGE_THRESHOLD` 那例会直接假红）。新增 7 例：100% 行 / 62% 分支必须红（**这条就是门禁存在的那个用例**，而且行覆盖率故意钉在线上方——万一以后分支检查被拿掉，不能让行那一半顺手接住、把失败伪装成别的东西）、两条线各自点名、同时破两条线两边都点名、`COVERAGE_BRANCH_THRESHOLD` 双向且与行线互不影响、绿日志两条线都点名、`Br. headroom` 数值 + 更紧者优先的排序、分支回退行、`gateHeadroom` 的 `metric` 参数、以及两条线各读自己的 env。

**红检（本仓库"门禁脚本自己要能被看着失败"的惯例）做了两个变异**：①删掉 `below.push('branches')` 那一行 → 6 例变红；②`DEFAULT_BRANCH_THRESHOLD` 改成 `0`（"看起来配好了、实际放过一切"这个最像样的失效模式）→ 9 例变红。两次都还原后 36 例全绿。

**排序那条断言又差点写成假的**（跟上一节记的同一类陷阱，第三次了）：`prints gate headroom in lines and sorts the most-fragile package first` 这条既有用例在新排序下会红——因为夹具里 admin 的分支 headroom 跟其它所有包**打平**，排序落到字母序 tiebreak，`server/admin` 反而排到最前面。修法是把 admin 的 `branchPct` 一起抬高让它的 fragility 无争议，而不是去改断言迁就实现。

## 两个让包级门禁看不见缺口的盲点（2026-09-14，worktree `feat/weekly-test-gaps`）

上一节末尾那句「gameserver 和 gateway 只剩 +5 条分支余量」在 09-14 又被撞到一次，而且是从一个没人预料
的方向。两条都不是脚本的 bug，是**「包级百分比」这个粒度本身量不到的东西**，记在这里免得下次重新发现。

### 盲点一：新文件整个 0%，在一个 99% 的包里是隐形的

`client/src/scenes/worldmap/logic/siegeHold.ts` 是 09-12 新建的 7 行纯函数，因为 `vitest.config.ts` 的
`include` 用的是目录级条目（`src/scenes/worldmap/logic/**`），它一落地就在门禁范围内——这一半按设计工作。
但 client 当时行覆盖 99.66%，七行全未覆盖只让这个数掉 0.02pp，离 90% 的线还有十个百分点，于是
**一个全新的、一条测试都没有的文件，在门禁里躺了两天**。同一轮的
`commercial/src/iap.ts` 的 `createAppleSubscriptionReader`（函数级 0 调用）是同一个形状。

一条「本次 diff 新增的源文件覆盖率不得为 0」的检查能当天拦住两处。**同日下午做掉了**——见下一节
「第三道覆盖率门禁」。

### 盲点二：**第一次执行一个函数，会让 v8 数出它自己的分支**——补一半会让包级分支百分比下降

给 `gateway/src/gateway/connRegistry.ts` 补 `sweepRejectWindows` 的测试之后实测：
包**行覆盖涨了（92.84 → 93.44）、分支覆盖反而掉了 0.06pp（89.92 → 89.86）**，而 `connRegistry.ts`
自己的分支百分比是**涨的**（81.81 → 82.14），全包别的文件一个数都没动。

原因是 v8 provider 对**从没被调用过的函数**少数它内部的分支点。`sweep()`（心跳）此前调用次数为 0；
`sweepRejectWindows` 只在它末尾被调用，所以新测试第一次让 `sweep()` 跑起来，于是它自己那四条分支
（`!conn.alive`、两个 try/catch、`presenceStore?.`）第一次进分母——而那一半当时没测。

**为什么这值得记而不是忽略**：当天 CI 上 gateway 的分支余量正好是 **+1 条**（`92.8% | 90.3% | +1`）。
处置是把 `sweep()` 的另一半也补掉（它本来就该有测试），补完 94.41 / 90.00 / 98.11，三个指标全部高于
补之前。**推论**：给一个零调用的函数补测时，先确认是不是整个函数都没跑过——是的话要么一次补完，
要么先看包的分支余量再动手；只补一半很可能让包级分支百分比往下走，在余量个位数的包上就是当场破线。

## 第三道覆盖率门禁：新增的源文件不得零覆盖（2026-09-14，worktree `feat/new-file-coverage-gate`）

上一节「盲点一」的收尾。`scripts/checkNewFileCoverage.mjs`，跑在 `coverage-report` job 里、
`checkCoverageThreshold.mjs` 后面一步，读的是同一批下载下来的 `coverage/` 产物和同一份包清单。

**为什么是第三个脚本而不是往第二个里加一条**：跟 09-02 把报表和门禁分开的理由一样——「这个包的百分比
低于线」和「这个新文件一条测试都没有」是两种失败、两种修法，一条能同时表示两者的消息是没人会照着动手的
消息。三个脚本各自只有一件事：`coverageSummary.mjs` 只报表、永不失败；`checkCoverageThreshold.mjs` 只
管百分比；这个只管新增文件。

### 规则

**`lines.covered === 0` 且 `lines.total > 0` 的新增文件 → 红。**

- **不是百分比**：跑到一行就算过。这个门禁只主张「有人写了一条能够到它的测试」，再严就是百分比那条线的
  活，等于在一个文件子集上再立第二条形状不同的线。
- **`lines.total === 0` 直接跳过**：纯类型模块（`worldsvc/src/combatMarch/arrivalCtx.ts`、
  `metaserver/src/commercialClient/views.ts`）报 0/0，它们不是缺口；卡它们只会教人写「import 一个
  interface 然后什么都不断言」的测试。
- **只看这个包已经在量的文件**——也就是说，文件出现在它自己那份 `coverage-summary.json` / `lcov.info`
  里才被检查。这既是判定口径，**也是这道门禁唯一的豁免出口**：一个真的不该测的新文件，应该被排除在它所属
  包的 `coverage.include` 之外，那是 vitest 配置里一行看得见、要过 review 的决定。**这里没有豁免名单，
  也不会有**——ADR-070 Phase 4e 退役上一套豁免机制的理由原样适用：留一条能豁免的活路，就是在邀请人去走它。
- **改名不算新增**：`--diff-filter=A` 配 git 默认的重命名检测把移动报成 R。移动真的丢了覆盖率的话那是
  百分比下降，归 `checkCoverageThreshold` 管。

### 两个不显眼但必须做对的地方

**① 路径对不上，整道门禁就静默变绿。** 两种产物给的路径都不是我们要的仓库相对路径：json-summary 的 key 是
**绝对路径、带本机分隔符**（本地 `D:\funny\client\src\...`，CI 上 `/home/runner/work/funny/funny/...`），
而且**不能**拿仓库根去解——覆盖率产物是在**另一台机器**上生成的（各 shard 上传、report job 下载），那个
绝对前缀指向的文件系统已经不存在了。稳定的只有「包目录一定出现在路径里」，所以按**最后一个** `/<pkg>/`
锚定取尾巴。

`server/engine` 更特殊：它的 lcov `SF:` 写的是**编译产物**（`dist/balance/equipment.js`），因为那个包量的
就是 build 输出（这条事实本来就记在 `server-testing-coverage.md` 里，「engine 的 lcov 行号是 dist 行号」）。
不做 `dist/**.js` → `src/**.ts` 的映射，engine 就会**永久且无声地**免疫这道门禁——那是唯一大到能让整件事
变成装饰品的洞。`coverageEntryToRepoPath` 做这个映射，四种真实 key 形状各有一条用例钉住。

**② 「什么都没量到」绝不能读成「没有超标」。** 解析不出任何 base ref（试过 `NEW_FILE_BASE_REF`、
`origin/main`、`main`）就 **exit 1**，不是绿。现实成因是 CI 的浅克隆——所以 `coverage-report` 这个 job 的
`actions/checkout` 加了 `fetch-depth: 0`（全文件里只有这一个 job 加，别的 job 不需要历史）。
另一半是**「全部落进 out-of-scope」这个 rot 形态**：它跟一次干净的绿从外面看一模一样，所以出口那行永远
打印「有几个新增 .ts 落在所有测量范围之外」，并且在**一个都没落进范围**时额外打一句提醒去看
`coverageEntryToRepoPath`。测试文件被排除在那行之外——不是为了好看，是那行一旦被噪声淹没就不再是信号。

`NEW_FILE_BASE_REF` 在 ci.yml 里取 `pull_request` 的 `base.sha` / push 的 `github.event.before`；后者在
一条分支的**第一次 push** 上是全 0，脚本把空串和全 0 都当作「没给」，回落到 `origin/main`。

### 验证：拿真事故复跑了一遍

不是靠 fixture 说它能工作——**把 09-12 的真实状态复现了**：在 worktree 里删掉
`client/test/worldMapSiegeHold.test.ts`、重跑 client 的 `test:coverage`（siegeHold.ts 于是回到
`{total:7, covered:0}`），再用 `NEW_FILE_BASE_REF=3169332f3^`（siegeHold.ts 进仓库那个提交的父）跑门禁：

```
checkNewFileCoverage: FAILED — 1 newly added source file(s) have ZERO covered lines,
inside a scope their package already measures:
  • client/src/scenes/worldmap/logic/siegeHold.ts  (7 executable lines, 0 covered)
```

把测试放回去、重跑覆盖率，同一条命令变绿。**这道门禁当天就能拦住它是为之而写的那个真实缺口**，不是推测。

### 测试与变异验证

`server/shared/test/coverageScripts.test.ts` 从 36 例扩到 53 例（+17）。跟既有两个脚本同样的手法——走真
CLI、断言退出码——但夹具多了一层**真的 git 仓库**：base commit 建在 `main` 上，**新增文件提交在一条
`work` 分支上**（不这么做的话回落链解析到的 ref 就是 HEAD 本身、diff 为空，那条回落用例会因为错误的理由
变绿）。`withFileRows` 往某个包的 summary 里写**逐文件**条目，路径用 `join()` 生成，好让本机真实分隔符
参与测试而不是手写。

红检做了 **7 个变异**，两个关键的都在里面：

| 变异 | 红 |
|---|---|
| 命中时不再 `process.exit(1)` | 4 |
| **规则失效**：`row.covered === 0` 改成 `< 0`（永远不成立） | 4 |
| **rot 形态**：`coverageEntryToRepoPath` 恒返回 null（什么都放不进范围） | 10 |
| 去掉 engine 的 `dist` → `src` 映射 | 2 |
| 去掉 base ref 的 fail-closed（改成默认 `HEAD`，检查空集后报成功） | 1 |
| 去掉 `total === 0` 跳过（纯类型文件开始被卡） | 1 |
| 不再把测试文件排除出 out-of-scope 那行 | 1 |

全部还原后 53 例全绿。

### 没做的

**没有给它一个本地入口**（`npm run check:newfilecoverage` 之类）。它要的是「这次改动新增了哪些文件」，
本地没有对应语义——工作树里的「新增」取决于你拿谁当 base，而随手选一个 base 的本地绿是**比没有更坏**的
信号。想本地跑就显式给：`NEW_FILE_BASE_REF=<sha> node scripts/checkNewFileCoverage.mjs`（前提是那些包的
`coverage/` 是新的）。

## worldsvc 全量跑的退出码非确定性：teardown 里 mongod 关不掉（2026-09-09）

**症状**：同一份代码全量跑 `worldsvc` 的 `test:coverage`，退出码在 0/1 之间跳，三次都报「116 文件 / 1410 例全绿」，三次都印
`An Process didnt exit with signal "SIGINT" within 10 seconds, using "SIGKILL"!`。

**第一件要纠正的事：那句警告不是 vitest 的**，是 mongodb-memory-server 的 `killProcess`（`lib/util/utils.js`），
结构是**两级 10 秒**——第一级超时打这句警告并升级 `SIGKILL`，第二级（SIGKILL 之后再 10 秒没收到 `exit`）才 `reject`。
所以它**恒定出现、不是判据**；拿它当线索会一路跑偏。

**实测（开 `DEBUG=MongoMS:*` 的全量跑）**：

| 时刻 | 事件 |
|---|---|
| `+0.000s` | `stop: called` |
| `+1.019s` | `killProcess: mongodProcess: sending "SIGINT"` |
| `+11.033s` | `timeout triggered, trying SIGKILL` ← 就是那句警告 |
| `+16.163s` | `mongodProcess: got exit signal, Signal: SIGINT` |
| `+16.165s` | `cleanup: removing tmpDir ...`（成功） |

mongod 从被要求关闭到真的消失要 **15.1 秒**，而硬期限是 10+10 = **20 秒**——**余量只有 4.87 秒**。
对照组：全新 replset 隔离 `create()` + `stop()` 只要 **1.1 秒**；vitest 只跑一个文件也完全不卡（mongod 走
`given childProcess's PID was not alive anymore` 早退分支）。**所以这 15 秒不是 MMS 固有的，是「同一个 replset 被
116 个 e2e 文件用了 700 秒」的函数**（脏 WiredTiger 状态），机器再忙一点或 DB 再肥一点就越线。

**⚠️ 越线之后 MMS 的行为是不自洽的，这才是真正的坑**：

- **mongod 熬过 20 秒** → `killProcess` reject → `MongoMemoryServer.stop()` 不 catch → 传到
  `MongoMemoryReplSet.stop()` 的 `.catch` → **返回 `false` 并跳过自己的 `cleanup()`** → **退出码仍是 0**，
  代价是漏一个活 mongod + 一整个 dbPath。**取证**：`%TEMP%` 里躺着 **21 个 `mongo-mem-*`，455,295 个文件、11.12 GB**
  （日期跨 09-07 ~ 09-09），已清。
- **`cleanup()` 删 dbPath 失败** → `removeDir()` → `fs.promises.rm({recursive, force})`，**`maxRetries` 是默认 0**，
  Windows 上 WiredTiger 文件没释放就 EPERM/EBUSY，而这条 throw **一路没人 catch**（`cleanup` 的 doc 自己写
  `@throws If an fs error occured`）→ **测试全绿、退 1**。

**没证实的部分（如实记账）**：上面第二条只是唯一自洽的候选路径，**没能定向复现**——喂胖 replset 再 SIGKILL，
kill→exit 只要 ~150ms、随即 `rm` 三次全过（因为真实场景里那 15 秒是**优雅**关闭，退出时文件已经干净释放）。
当天 4 次全量跑也全是 0。**Linux 侧目前没有证据**：09-08 / 09-09 两次 nightly flake-hunt 的 worldsvc 分片各 3 次迭代全绿，**合计 6 次干净迭代**。
同日另派过一次手动 `workflow_dispatch`（`shard=worldsvc, runs=5`，run 34398634299），跑到约第 3 轮时**由用户叫停**，结果未记录——**所以样本是 6 次，不是 11 次**。顺带量到一个数：flake-hunt 里 worldsvc 每次迭代约 **8.7 分钟**（ci.yml 注释里那个「~3.3 分钟 / 带 coverage ~226s」是 08-14 的数字，这套 e2e 从那以后长了不少）。本机是 Windows + Node v26.5.0，
CI 是 ubuntu + Node 22，**这个红很可能是 Windows-only**。

**落地的改动只有一处**：`worldsvc/test/globalSetup.ts` 的 `teardown()`。原来是 `if (replset) await replset.stop();` 一行裸等，
于是这个故障的外观就是「退 1，一个字都不打」——**这才是只能靠猜的原因**。现在：

1. 先 `rmSync(URI_FILE)`（原来 `stop()` 抛了就永远不删，留下指向死 mongod 的握手文件）；
2. `stop()` 的**布尔返回值和 catch 一样重要**——静默那条路径是 `return false`，不是抛；两条都打 `::warning::`
   （跟 `scripts/flakyReporter.mjs` 同一个通道）；
3. 失败时接管 MMS 跳过的清理：对 `instanceInfo.tmpDir` 做 `rmSync(..., { maxRetries: 10, retryDelay: 200 })`，
   重试正好覆盖「mongod 刚过期限才死、文件还没释放」；**只删 `tmpDir`**（即 MMS 自己的 `cleanup()` 会删的东西），
   外部指定的 `dbPath` 不是我们的。

**立场（刻意的）**：teardown 跑在所有测试都已上报之后，关不掉 mongod **不能**否定任何一条断言，所以它不该把 run 弄红——
但必须叫得足够响，让**下一次**发生时自己报出名字，而不是又从一个退出码倒推一遍。

**没做的**：
- **其余 7 个包（`admin`/`analyticsvc`/`auctionsvc`/`commercial`/`metaserver`/`shared`/`socialsvc`）的 `globalSetup.ts`
  是同一份裸写法**，同一个雷还在，尤其 `metaserver`（CI 上最慢的分片）暴露面和 worldsvc 同级。
- **根因本身没动**：那 15 秒来自累积的脏 WiredTiger 状态。候选是给 mongod 限 `--wiredTigerCacheSizeGB`，
  或每个测试文件结束后 drop 自己的 DB——**两条都得先测再改**，别猜。顺带记一笔：那 10 秒是**每轮白烧**的墙钟。

> **两条都在下一节（2026-09-10）做完了**：7 个包收进一份共享 harness；两个候选都实测过，
> **一个是零效果、一个是净亏，都没落地**，而那 15 秒被定位到 `Closing WiredTiger`（占 98%）。
> 那 10 秒的白烧也一并消失——现在 teardown 根本不进 MMS 那个期限。

## 八份 `globalSetup.ts` 收成一份共享 harness + teardown 不再和 MMS 的 20 秒期限赛跑（2026-09-10，worktree `feat/mongo-teardown`）

接着上一节。上一节只修了 `worldsvc` 一份，并明确记下「其余 7 个包是同一份裸写法」和「根因没动」。这一节把前者做完，
并把后者从「限 cache / 每文件 drop DB」这两个候选，换成一个**不需要知道那 15 秒花在哪**也能成立的修法。

### 1. 一份 harness，八个包共用

新增两个文件：

- **`server/scripts/testMongoHarness.ts`** —— `createMongoHarness({ pkg, replSet })`，返回 vitest `globalSetup` 要的
  `{ setup, teardown }`。`replSet: true` 起单节点 rs0（要多文档事务的 `worldsvc` / `metaserver`），`false` 起 standalone
  mongod（其余六个）。
- **`server/scripts/testMongoUri.ts`** —— `bridgeMongoUri(pkg)` + `mongoUriHandshakePath(pkg)`，即每个包
  `test/setupEnv.ts` 的全部内容。

**为什么是两个文件而不是一个**：`setupEnv.ts` 是 `setupFiles`，**每个 worker、每个测试文件都会加载一次**。
harness 那半边 import 了 `mongodb-memory-server`（连下载/解压那套一起），让它被上百次地 import 进只想从文件里读一个 URI
的进程，纯属白烧。所以 worker 侧那半边保持零依赖（只有 `node:fs`/`path`/`os`）。

八个包的 `globalSetup.ts` 各剩 7 行、`setupEnv.ts` 各剩 5 行（`metaserver` 多一段 `NW_REPLAY_ARCHIVE_DIR`，是它自己的东西）。
握手文件名从 `pkg` 派生（`nw-<pkg>-mongo-uri`），写的人和读的人**不可能再对不上**——原来这是两个文件里的两个字面量。

顺手修掉的三件事：

- **`shared/test/setupEnv.ts` 原来没有 `NW_REQUIRE_DB` 那道断言**（另外七个都有）。CI 就是带着
  `NW_REQUIRE_DB=1` 跑的，唯一目的是「mongod 起不来时别静默 skip」——`shared` 一直缺这道保险。
- **`metaserver/package.json` 既没声明 `mongodb` 也没声明 `mongodb-memory-server`**，却在 `globalSetup.ts` 里 import
  MMS、在 4 个测试文件里 import `mongodb`；靠 npm 从别的 workspace 提升上来才能跑。别的包哪天不用 MMS 了，
  metaserver 的测试就会以一个和它自己毫无关系的理由挂掉。已按其余七个包的写法补上。
- **`ci.yml` 里那句「mongodb-memory-server（used by …）」漏了 `shared`**，且现在该指向 harness 而不是八份 globalSetup。

### 2. `tsconfig.test.json` 的 `rootDir` 是个纯地雷

`test/globalSetup.ts` 一 import `../../scripts/testMongoHarness` 就红：

```
test/globalSetup.ts(5,36): error TS6059: File '.../server/scripts/testMongoHarness.ts' is not under
  'rootDir' '.../server/worldsvc'. 'rootDir' is expected to contain all source files.
```

**`noEmit` 并不让 TS 跳过 rootDir 检查**（当时的猜测是会跳过，实测不会）。而这些 `tsconfig.test.json` 全是
`noEmit: true` + `composite/declaration: false`，**rootDir 在这里唯一还有的作用就是用 TS6059 拒掉外面的文件**——
它塑造不了任何输出。也不能简单删掉：删了就从 `extends` 的 `tsconfig.json` 继承到 `rootDir: "src"`，
于是连 `test/**` 自己都在 rootDir 外面（另一串 TS6059）。所以是**改成 `".."`（server 根）**，12 份 `tsconfig.test.json`
一起改（`engine` 那份形状不同，没动），注释写清楚它为什么必须宽到这里。

### 3. teardown 不再进那场 20 秒的赛跑

上一节的修法是「关不掉就大声说出来 + 接管 MMS 跳过的清理」——**症状不再静默，但赛跑还在**。这一节把赛跑本身去掉。

先把 MMS 的 `stop()` 拆开看（`lib/util/MongoInstance.js`）：

1. **只有 replSet** 才会先连上去发 `{shutdown:1, force:true, timeoutSecs:1}`；standalone **直接进 SIGINT**。
   （MMS 自己的注释：在 Windows 上 node 对 SIGINT/SIGTERM/SIGKILL 一视同仁 = 立刻杀。）
   —— 所以那六个 standalone 包的 mongod 在 Windows 上一直是被**硬杀**的，而「dbPath 里留下没人释放的 WiredTiger 文件」
   正是硬杀的典型后果。
2. 然后 `killProcess`：`const timeoutTime = 1000 * 10;`，**两级都写死在源码里**，没有任何配置入口。

上一节实测：mongod 被要求关闭到真的消失要 **15.1 秒**，硬期限 10+10 = 20 秒，余量 4.87 秒。

**修法**：teardown 自己发 `shutdown`，然后自己 `await` 子进程的 `exit` 事件，**期限是我们的**（`SHUTDOWN_WAIT_MS = 120s`，
超了只打 `::warning::` 并退回 MMS 那条老路，严格不比现状差）。等 MMS 的 `stop()` 跑到时 pid 已经没了，
它的 `killProcess` 走 `given childProcess's PID was not alive anymore` 早退分支——**10+10 那个期限彻底不参与了**。
六个 standalone 包顺带白拿一次优雅关闭。

**这里有个必须踩到才知道的坑**：这么改之后 **不能再调 `mongo.stop()` 的默认清理**。
`MongoMemoryServer.cleanup()` 第一行就是
`assertion(isNullOrUndefined(this._instanceInfo.instance.mongodProcess), 'Cannot cleanup because "instance.mongodProcess" is still defined')`，
而 `mongodProcess` **只在 MMS 自己动手杀的那条路径上**才会被置成 `undefined`；我们先把 mongod 关掉之后，
MMS 走的是「nothing to shutdown, skipping」分支，句柄留着不动，于是它的 `cleanup()` 会在这条断言上抛——
**照抄上一节的写法会把一个绿 run 变红，方向还正好反过来**。所以现在是 `stop({ doCleanup: false })`
（这一步仍有用：MMS 的 `killerProcess` 看门狗在里面被回收），dbPath 的删除由我们自己做，
`maxRetries: 10, retryDelay: 200`——MMS 自己的 `removeDir()` 一次重试都没有，那就是上一节「测试全绿、退 1」的那条路。

另外 teardown 现在会在关闭超过 `SHUTDOWN_WARN_MS = 8s` 时打一条 `::warning::` 报出实际秒数：
**这笔墙钟每轮都在烧，让它可见比让它隐形好**。

### 4. 根因实测：不是 cache，是 `Closing WiredTiger`

**先给上一节留下的两个候选一个答案，两个都测了。**

**实测 A：真实全量跑的关闭阶段拆解**（`worldsvc`，116 文件 / 1410 例全绿 / 806s，新增开关
`NW_TEST_MONGO_SHUTDOWN_LOG=<file>` 把 mongod **自己的**关闭日志落盘——mongod 每一步都自报时刻，
比再用 `DEBUG=MongoMS:*` 跑一遍全量便宜得多：后者会把 mongod 整轮的每一行都记下来，实测整轮慢约 4 倍，
跑了 14 分钟才到第 28 个文件）：

| 阶段 | 耗时 |
|---|---|
| `Terminating via shutdown command` → `Closing WiredTiger`（几十个子系统依次关闭） | **66 ms** |
| `Closing WiredTiger` → `WiredTiger closed`（日志里的 `durationMillis`） | **3812 ms** |
| 之后到 `mongod shutdown complete` | 2 ms |

**98% 在 `Closing WiredTiger` 里面**。注意这次总共只有 **3.88 秒**，不是上一节那 15.1 秒——单样本，见下面的
**实测 D**，那大概能解释差在哪。

**实测 B/C：两个候选，合成探针**（`DBS=63 × COLLS=20 × IDX=2`，即真实 63 个测试 DB 的形状，约 400 MB；
探针自己发 `shutdown` 再自己等 `exit`，中间没有任何期限）：

| 变体 | drop | 关闭 | 合计 |
|---|---|---|---|
| 基线（跑两次） | — | 6788 / 6259 ms | 6.3–6.8 s |
| **`--wiredTigerCacheSizeGB=0.25`** | — | 6528 ms | **6.5 s ——落在基线噪声里，无效果** |
| **每个 DB 用完就 drop**（≈「每个测试文件结束后 drop 自己的 DB」） | — | 2866 ms | **2.9 s ——降 55%** |
| 全部 DB 在 teardown 时一起 drop | 7873 ms | 1710 ms | **9.6 s ——反而更慢** |

- **`--wiredTigerCacheSizeGB` 这条候选可以关掉了**。它测出来是零效果，而且机制上本来就不该有效果：
  本机 31.4 GB 内存 → WT 默认 cache ≈ 15 GB，而整个 dbPath 才 0.4–0.5 GB，**上限从来不是约束**；
  `close(leak_memory=false)` 的代价跟**实际分配了多少** cache 成正比，不跟配置的上限成正比。
- **「每文件 drop DB」这条候选确实有效，但只在「边跑边 drop」这个形态下有效**——而那要改 60+ 个测试文件，
  且**不安全**：全局 drop 依赖 `fileParallelism: false`，还会打死
  [`server-testing-coverage.md`](server-testing-coverage.md) 里那套「多个并行 agent 共享一个 mongod、各用自己的 DB 名」的做法。
  唯一安全（harness 自己就能做、不碰任何测试文件）的形态是「teardown 时一起 drop」，**实测是净亏**：
  drop 本身 7.9 秒，省下来的关闭时间只有 4.5 秒。
- **所以两条都不落地**，理由是数字而不是猜测。剩下那 3.9 秒是 `Closing WiredTiger` 里的真实工作量，
  而它现在**只是墙钟、不再是正确性问题**：占 806 秒套件的 0.5%，且不再有任何期限在旁边等着被越过。

**实测 D：MMS 那记 SIGINT 本身就是问题**。MMS 对 replSet 的顺序是「发 `shutdown` → 1 秒后再补一记 SIGINT」，
而那 1 秒后 mongod 正关到一半。把这个顺序照搬进探针（`MODE=mms`），在真实规模下 **3 次全部拿不到 `exit` 事件**：
node 的事件循环直接跑空、top-level await 永远不 settle，**三次各留下一个 `mongo-mem-*` dbPath 没人清**。
（数据量小到 mongod 在那 1 秒内就关完时没事——SIGINT 落在一个已经退出的进程上，`kill` 返回 `false`。）
这正好对上上一节的取证：`%TEMP%` 里 **21 个** `mongo-mem-*`、455,295 个文件、11.12 GB。
MMS 的 `killProcess` 就是 `await childprocess.once('exit')`——**这个事件不来，它就只能等到第二级 10 秒超时然后 reject**，
于是 `stop()` 返回 `false`、跳过自己的 cleanup、退出码仍是 0。**没有定向复现过的那一环，这里补上了。**

**没有解释的部分（如实记账）**：为什么 SIGINT 落在「正在关闭的 mongod」上会让 node 收不到 `exit`，没有查到底
（Windows 上 libuv 把 SIGINT/SIGTERM/SIGKILL 一律映射成 `TerminateProcess`）。上一节那次测到的是 15.1 秒**之后**
`exit` 确实来了，所以这条路径也不是每次都吃掉事件——**「有时慢、有时干脆不来」两种表现共用同一个触发点**。
既然修法是根本不发那记 SIGINT，就没有继续挖下去。

### 5. 验证

- **`worldsvc`**：116 文件 / 1410 例全绿，806s，**退 0**，teardown 一条 `::warning::` 都没打；
  跑完 `%TEMP%` 里零残留（对照：同日一次被手动掐掉的 `DEBUG` 跑留下一个 16,625 文件的 dbPath）。
- **其余七个包一次跑完**：`shared` 1174 例、`admin` 406、`analyticsvc` 109、`auctionsvc` 371、
  `commercial` 545、`socialsvc` 332、**`metaserver` 140 文件 / 2341 例**，全绿。
  七个 mongod 的关闭日志全部是 `Terminating via shutdown command` → `WiredTiger closed`
  （63 / 144 / 162 / 434 / 2827 / 4509 / 5980 ms）→ `mongod shutdown complete`，**没有一个走信号**。
  跑完同样零残留：没有 mongod 进程、没有 `mongo-mem-*`、没有 `nw-*-mongo-uri`
  （连一个此前遗留的 `nw-commercial-mongo-uri` 都被 commercial 自己的 teardown 收走了）。
- **`shared` 有 2 个文件红，与本次改动无关**：`dailyCounter.test.ts` / `rateLimiter.test.ts`
  报 `0 test`（模块加载期就死），原因是 `ECONNREFUSED 127.0.0.1:6379` —— **本机没起 Redis**。
  这两个文件一行 Mongo 都不碰，CI 有 redis service。整轮聚合退出码 1 就是它们造成的。
- **harness 自带 16 例自测**（`shared/test/testMongoHarness.test.ts`，仿 `coverageScripts.test.ts` 的先例）：
  `bridgeMongoUri` 七例（含「截断的握手文件不许把 `NW_MONGO_URI` 设成空串」和 `NW_REQUIRE_DB` 两向）、
  `waitForExit` 三例（含「超时后不留监听器」）、`teardownMongo` 六例。
  **红检两次**：`doCleanup: false` → `true` 红 1 例；删掉 dbPath 删除循环红 4 例。两次都还原后 16 例全绿。
  **没覆盖的（刻意）**：优雅关闭那次真实往返（连库 → 发 `shutdown` → 等 `exit`），它要一个真 mongod，
  而八个包的 e2e 每轮都在提供；关得慢现在也会自己带秒数报出来。
- `tsc -b`、13 个包的 `typecheck:test`、`eslint .`（`server/scripts/**/*.ts` 本次纳入 lint 范围——
  它此前是 server 里唯一没人 lint 的手写 `.ts`）、`check:filelength` / `check:absolutewrites` /
  `check:workspacecoverage` 全过。

**没做的**：
- **「每文件 drop DB」那 55%**（见上一节的表）。要改 60+ 个测试文件、且与共享 mongod 的并行做法冲突；
  收益是 806 秒里的 3 秒。**要做的话，做法是每个测试文件 drop 自己那一个 DB，不是全局 drop。**
  —— **这条已在下一节结案：前提就是错的（58/63 个文件本来就在 drop），且结论反向**。
- **为什么 SIGINT 会让 node 收不到 `exit`**，没查到底（见上一节末）。
- **Linux 侧仍未复现过原故障**（09-09 的 6 次 nightly 迭代全绿），所以这次也谈不上「在 Linux 上验证修复」——
  但改动本身跟平台无关，且移除的是一条恒定存在的赛跑。

## 结案：「每个测试文件结束后 drop 自己的 DB」不做，两个理由都是数字（2026-09-10 第二轮）

上一节把这条挂在「没做的」里，理由是「要改 60+ 个文件换 806 秒里的 3 秒」。重新评估之后，**这条不是「先欠着」，
是「已经结案」**——前提错了一半，账也算反了。

### 1. 前提错了：这事早就在做，而且做了 92%

按 hook 分类扫了八个包里每一个自带 DB 名的测试文件（drop 落在 `afterAll` 里才叫「跑完就还回去」，
落在 `beforeAll`/`beforeEach` 里的只是「开跑前先清干净」，DB 在关闭时仍然活着）：

| 包 | 有自己 DB 的文件 | `afterAll` 里 drop | 只在 `before*` drop | 完全不 drop |
|---|---|---|---|---|
| `worldsvc` | 63 | **58** | 2 | 3 |
| `metaserver` | 54 | 30 | 24 | 0 |
| `commercial` | 11 | 9 | 2 | 0 |
| `admin` | 9 | 7 | 2 | 0 |
| `auctionsvc` | 8 | 0 | 0 | 8 |
| `socialsvc` | 8 | 0 | 0 | 8 |
| `analyticsvc` | 2 | 2 | 0 | 0 |
| `shared` | 1 | 0 | 0 | 1 |

**`worldsvc` 58/63 个文件已经在 `afterAll` 里 `dropDatabase()`。** 所以上一节那个「−55%」是拿
**「63 个 DB 全留到最后」的合成基线**算出来的，而 `worldsvc` 真实那 **3.88 秒本身就是优化之后的数**——
能省的部分早就省了，剩下的 5 个文件占 63 的 8%。「要改 60+ 个文件」这句同样不成立：真正还没改的是
`metaserver` 24 + `auctionsvc` 8 + `socialsvc` 8 + `worldsvc` 5 + `admin`/`commercial`/`shared` 各两三个。

顺带说明 `auctionsvc`/`socialsvc` 那 16 个「完全不 drop」：它们不是漏了，是改用逐集合 `deleteMany({})`
（见 `auctionsvc/test/auction.e2e.test.ts:145`、`socialsvc/test/familyHttp.e2e.test.ts:67`）——数据清了，
集合和索引留着。

### 2. 账算反了：真实八个包里，drop 政策和关闭耗时零相关

把 09-10 那次七个包连跑的关闭日志（`NW_TEST_MONGO_SHUTDOWN_LOG`）按时间戳和各包的 vitest `Duration`
一一对上，再并上 `worldsvc` 那次：

| 包 | `WiredTiger closed` | 该包的 drop 政策 | 那一轮 tests 阶段 |
|---|---|---|---|
| `shared` | 63 ms | 从不 drop | 49.2 s（几乎不碰 Mongo） |
| `analyticsvc` | 144 ms | 全部 drop | 3.5 s |
| `auctionsvc` | **162 ms** | **从不 drop** | 9.0 s |
| `socialsvc` | 434 ms | 从不 drop | 6.3 s |
| `admin` | 2827 ms | 9 个里 7 个 drop | 33.0 s |
| `worldsvc` | 3880 ms | 63 个里 58 个 drop | ~800 s |
| `metaserver` | 4509 ms | 54 个里 30 个 drop | 964 s |
| `commercial` | **5980 ms** | **11 个里 9 个 drop** | 43.5 s |

**最慢的 `commercial` 大部分文件都 drop，最快的 `auctionsvc` 一个都不 drop。** 关闭耗时跟「结束时还剩几个 DB」
没有关系，跟「这一轮往 mongod 里写了多少」倒是像——这跟上一节的机制解释一致：
`close(leak_memory=false)` 的代价跟**实际分配了多少 cache** 成正比。

### 3. drop 自己的开销比整个 shutdown 还大

上一节的探针只报了 `stopMs`，drop 的开销藏在 `fillMs` 里没单独计时，于是「边跑边 drop = 2866 ms」
看着像纯赚。这轮把 drop 单独计时、baseline/drop 交替跑三对（同一台机器、同一个形状 `DBS=63 × COLLS=20 × IDX=2 × DOCS=300`）：

| 对 | 变体 | 写入(净) | **drop** | shutdown | 合计 |
|---|---|---|---|---|---|
| 1 | baseline | 30.1 s | — | 3227 ms | 33.3 s |
| 1 | 边跑边 drop | 24.9 s | **6498 ms** | 2838 ms | 34.2 s |
| 2 | baseline | 25.4 s | — | 3086 ms | 28.5 s |
| 2 | 边跑边 drop | 46.0 s | **6626 ms** | 6863 ms | 59.5 s |
| 3 | baseline | 63.1 s | — | 4538 ms | 67.6 s |
| 3 | 边跑边 drop | 66.0 s | **7959 ms** | 2873 ms | 76.9 s |

**这台机器的噪声大到写入阶段能在 25 s 和 66 s 之间晃**（上一节那批 56–58 s 的绝对值同样只能当单样本看），
所以别读「合计」那一列。**能读的是两个跨噪声都稳的量**：

- **drop 63 个 DB 自己要花 6.5–8.0 秒**，三次一致，且跟上一节「teardown 时一起 drop」测到的 7873 ms 是同一个量级
  ——**drop 的开销跟什么时候 drop 无关**。
- **baseline 的整个 shutdown 只有 3.1–4.5 秒。**

于是不需要把噪声压下去就能结账：**省的那一项的上限（整个 shutdown，3–4 秒）比付的那一项（drop，6.5–8 秒）还小**。
就算 drop 能让关闭变成零，这笔账也是净亏。上一节「teardown 时一起 drop 是净亏（7.9 换 4.5）」的结论，
**对「边跑边 drop」同样成立**——当时只是没量到付出的那一半。

### 4. 结论

- **不做**。不是「收益太小、以后再说」，是**方向就是反的**；而且真正能省的部分 `worldsvc` 早就在省了。
- 反过来也**不要为了提速去掉那 58 个 `afterAll` 里的 drop**：它们在的理由是把整轮的磁盘占用摁住
  （上一节那 21 个 `mongo-mem-*` / 11.12 GB 就是没摁住的样子），不是为了关得快。
- **`--wiredTigerCacheSizeGB` 那条也早已关掉**（上一节实测零效果）。**根因这条线到此为止**：那 3.9 秒是
  `Closing WiredTiger` 里的真实工作量，占 806 秒套件的 0.5%，且旁边已经没有任何期限在等着被越过。

**这轮顺带发现、但没改的一件事**：`metaserver` 有 **5 个文件共用同一个 DB 名** `nw_meta_grpC_branch_test`
（`economy-branch-{delivery,orders,shop-gacha,starter-ads,subscriptions}.test.ts`），每个都在 `beforeAll` 和
`afterAll` 各 drop 一次。`fileParallelism: false` 下它们串行跑，安全；但
[`server-testing-coverage.md`](server-testing-coverage.md) 里那套「多个并行 agent 共享一个 mongod、各用自己 DB 名」
的做法**对这五个文件不成立**——两个 agent 同时跑其中两个，先跑完的那个 `afterAll` 会把另一个的活数据 drop 掉。
现在没人这么跑，所以只记在这里，没动。

## 被打断的跑留下整个 dbPath：setup 时清孤儿（2026-10-01，worktree `feat/mongo-orphan-sweep`）

**现象**：09-10 那一轮修完 teardown 之后，`%TEMP%` 里照样又攒了 **47 个 `mongo-mem-*`、21.5 GB，只用了三天**
（09-29 ~ 10-01），一条 `::warning:: … test teardown` 都没有。

**根因（实测复现）**：teardown 本身没问题——**它根本没跑**。删 dbPath 这件事全仓只有
`teardownMongo` 在做；vitest 进程只要在 teardown 之前死掉，目录就整个留下。MMS 自带的看门狗
`mongo_killer.js` 只管杀 mongod（`process.kill(childPid)`），**从来不删目录**。

| 怎么跑的 | 留下目录？ |
|---|---|
| 完整 `npm test`（全部包） | 否 |
| `cd socialsvc && npx vitest run 2>&1 \| grep …` | 否 |
| `npx vitest run 2>&1 \| head -3` | **是**——`head` 拿够行就退出，管道断了，vitest 下一次写 stdout 时 EPIPE 死掉 |
| 直接杀掉 vitest 的 node 进程（TaskStop、会话结束带走后台任务） | **是** |

会话记录里 `npx vitest run 2>&1 | grep … | head` 这种写法很常见，这是最主要的来源。

**排除过的两个猜想**（别再查一遍）：

- 不是 vitest 的 `teardownTimeout`（默认 10 s）把 teardown 砍断——单独造一个 15 s 的 globalSetup teardown，
  `vitest run` 会老老实实等完（`done after 15007ms`）。那个计时器只在 `exit()` 路径上，且 `unref` 过。
- 不是 teardown 里删目录失败——那条路径会打 `could not remove`，会话记录里一条都没有。

**修法**：`createMongoHarness().setup()` 开头调 `sweepOrphanedDbPaths()`（`server/scripts/testMongoHarness.ts`），
清掉以前的跑留下的孤儿。不管是哪种方式被打断的，下一次跑测试时都会被顺手清掉。判据交给文件系统，不去猜进程：

- **Windows 上，目录里只要还有句柄开着，目录就改不了名**（`EPERM`）。活的 mongod 开着 dbPath 里的所有文件
  ——拿真 mongod 实测过，改名失败。所以**改名成功本身就证明没人在用**，而且改名是原子的，两个包同时
  sweep 不会把同一个目录删一半。改名后仍带 `mongo-mem-` 前缀，这次删不掉下次还会再试。
- **10 分钟宽限**：MMS 先 `mkdtemp` 再起 mongod，中间那一小段目录是空的、没人持有，可能属于另一个
  worktree 正在启动的跑。比这新的目录一律不动。
- **只在 Windows 做**：POSIX 上活的 mongod 底下改名照样成功，同样的判据会删掉正在跑的套件。CI 是一次性的
  Linux runner，漏了也随 VM 一起没。
- 清掉时打一行 `<pkg> test setup: removed N orphaned mongo-mem-* dbPath(s) left by interrupted runs`。

**验证**：

- 单测 6 条（`shared/test/testMongoHarness.test.ts` 的 `sweepOrphanedDbPaths`），指向私有目录，碰不到真实的 dbPath。
  三个变异各自只让对应那一条变红：去掉年龄判断 → 「young dir」红；不改名直接删 → 「open file」红；
  去掉平台判断 → 「off Windows」红。「open file」那条只在 Windows 上跑（`it.runIf`）。
- 端到端：用 `| head` 真造一个孤儿、把 mtime 往回拨 11 分钟，再正常跑 socialsvc → 打出 `removed 1`，379 条全绿，
  `%TEMP%` 清空。
- 并发：auctionsvc 在跑时把它**活的** dbPath mtime 拨回 30 分钟，同时跑 socialsvc → 活目录没被动，auctionsvc 383 条全绿，
  跑完自己清干净。

**规矩**（已写进 `CLAUDE.md`）：服务端测试的输出别接 `| head`，要截断就先写进文件再看。sweep 只是兜底，
被打断的那一次跑还是白跑了，mongod 也被硬杀。

## flake-hunt：metaserver 共用的 mongod 跑到约 5 分钟时死掉（2026-10-03，worktree `feat/flake-hunt-mongod-log`）

**现象**（nightly run 37106811592）：metaserver 分片 **3 轮全挂**，每轮 38 个文件失败。三轮经过一模一样：
跑到某个测试（三轮都是 `cards-fuse-unit.test.ts` 的 `duplicate material ids`，一个纯参数校验用例）时卡住约 17.5 秒，
日志里是 MMS 的 `Server selection timed out after 5000 ms` → `didnt exit with signal SIGINT within 10 seconds, using SIGKILL`，
之后每个测试都是 `ECONNREFUSED`。

**不是那个测试的问题**：
- 同一个 commit（`116370b40`）、同一个 runner 镜像，前一天（run 36981192797）3 轮全绿；
- 这个文件本地单跑 19/19 全过；
- **mongod 死的时间点跟测试无关，跟墙钟有关**：三轮分别在开跑后 4:57、4:47、4:46 死掉；09-26 那次（run 36225635515，3 轮里挂 1 轮）
  也是 5:04，当时撞上的是 `economy-branch-subscriptions.test.ts`。17.5 秒 = MMS 的 `instanceError` → `stop()`
  （5 秒连不上 + 10 秒等 SIGINT）。所以是 mongod 先出事、MMS 再去杀它，正好轮到哪个测试就算在谁头上。
- 本地（Windows）开着 `DEBUG=MongoMS:MongoInstance` 跑全量，过了 10 分钟也没复现。

**缺的是证据**：CI 里看不到 mongod 自己的输出，没法区分是 mongod 内部断言（`***aborting after …`，MMS 的 stdout 正则会
抓到并杀进程）、自己崩了，还是被内核 OOM 杀了。所以这次**只加观测，不改行为**：

- `server/scripts/testMongoHarness.ts` 新增 `watchMongodForRun`，从 setup 到 teardown 盯着每个 mongod：
  - **常开**：teardown 之前 mongod 就退出了，打一条 `::warning::<pkg> test run: mongod pid … exited before teardown, Ns into the run — code=… signal=…`。
    以后不用再从一堆 ECONNREFUSED 倒推。
  - **开关 `NW_TEST_MONGO_LOG_DIR=<dir>`**：把 mongod 整轮的 stdout/stderr 追加到 `<dir>/<pkg>-<port>.log`，
    再加上 MMS 的 `instanceError`（MMS 就是因为它才杀进程，原因平时只在 `DEBUG=MongoMS:*` 下才打印）。
    体量约 3 MB / 20 秒，比 `DEBUG=MongoMS:*` 便宜（后者每行都走 debug 格式化，实测整轮慢约 4 倍）。
  - 和 `NW_TEST_MONGO_SHUTDOWN_LOG` 互补：那个只覆盖关闭阶段，这个覆盖关闭之前的整轮。
- `flake-hunt.yml` 的 server 分片每轮都设 `NW_TEST_MONGO_LOG_DIR=$RUNNER_TEMP/mongod-logs/iter<i>`，
  这一轮过了就删，挂了就 gzip 保留；job 失败时上传成 artifact `flake-hunt-mongod-<shard>`（保留 14 天），
  并打印 `dmesg` 里 OOM / segfault 相关的行。

**下次再挂时怎么看**：先找 `::warning::… exited before teardown` 那行的 code/signal；然后下载 artifact，
看死前最后几十行和 `[harness …] mongodb-memory-server instanceError` 那行；如果 mongod 日志什么都没留就断了，
再看 `dmesg` 那一步有没有 OOM。拿到证据再决定修法（调 mongod 参数，或者让 harness 在 mongod 死后重启它）。

**同日复跑（run 37139205923，`workflow_dispatch` 到 `03.10.2026`，metaserver × 5）**：5 轮全绿，每轮 11–13 分钟，
没出现 `exited before teardown`，没复现。结合 09-26 / 09-30 / 10-03 挂、10-02 绿，这是隔几天才出一次的问题，
更像 runner 侧（内存压力等）而不是代码。上面的观测只有合进 `main` 后才会跟着 nightly 跑，等下一次挂了再看证据。

## 本机复现 CI 的 `e2e` job：宿主端口可覆盖（2026-10-08，worktree `ci/e2e-port-overrides`）

**问题**：`ci.yml` 的 `e2e` job 把整栈（`docker-compose.prod.yml` + `docker-compose.ci.yml`）的端口发布到宿主
18080 / 8086 / 8081 / 18084 / 18085。本机 18080 长期被别的项目的 Keycloak 容器占着（不归我们管，别停它），
所以这个 job 在本地一直跑不起来，E2E 每次都被跳过。

**改法**：`server/docker-compose.ci.yml` 里所有宿主端口 + 两个写死的容器名改成带默认值的变量，**不设变量时
`docker compose config` 的输出与改前逐字节相同**（已 diff 验证），CI 行为不变：

| 变量 | 默认（= CI） | 用在哪 |
|---|---|---|
| `NW_E2E_META_PORT` | 18080 | metaserver REST |
| `NW_E2E_GATEWAY_PORT` | 8086 | gateway 公网 WS；**同时**拼进 meta 下发的 `NW_GATEWAY_PUBLIC_WS_URL` |
| `NW_E2E_GAME_PORT` | 8081 | gameserver 数据面 WS；**同时**拼进 matchsvc/gameserver 的 `NW_GAME_PUBLIC_WS_URL`（ticket 里的地址） |
| `NW_E2E_WORLD_PORT` | 18084 | worldsvc 公网 REST（health smoke + 浏览器包的 `NW_WORLD_BASE`） |
| `NW_E2E_ANALYTICS_PORT` | 18085 | analyticsvc（health smoke） |
| `NW_E2E_PROXY_PORT` | 18088 | caddy（2026-10-08 加，见下节）：浏览器冒烟走的**单一入口**；`client/playwright.config.ts` 也读它 |
| `NW_E2E_CONTAINER_PREFIX` | `nw` | redis/mongo/caddy 的 `container_name`（prod 写死 `nw-redis`/`nw-mongo`/`nw-caddy`，容器名在 Docker 主机上全局唯一，换 `-p` 也照撞；本机就有一对 5 周前退出的旧 `nw-redis`/`nw-mongo`） |

消费方：`full-link.e2e.ts` / `ranked.load.ts` 本来就读 `NW_API_BASE` / `NW_EXPECT_GATEWAY`；唯一写死端口的断言
（`gwA.includes(':18080')`，「gateway 地址不能是 meta 地址」）改成比 `host:port`。浏览器冒烟的 web-e2e 包
（2026-10-08 起）由 `client/playwright.config.ts` 的 `webServer.env` 烘焙成 caddy 单一入口
`http://localhost:${NW_E2E_PROXY_PORT:-18088}`（`/api`、`/gw`、world/social/auction 同源），ci.yml 和脚本都不再
给这一步传 `NW_*`；脚本只需导出 `NW_E2E_PROXY_PORT=28088`。CORS 无需改：metaserver 是 `origin: true`（反射任意
origin），analyticsvc 回 `access-control-allow-origin: *`。

**一条命令**（Git Bash，仓库任意位置）：

```bash
scripts/e2e-local.sh                  # 默认端口 28080/28086/28081/28084/28085/28088，compose 项目 nw-e2e-local
scripts/e2e-local.sh --skip-install   # client/node_modules 已就绪时跳过 npm ci
scripts/e2e-local.sh --keep           # 跑完不拆栈
```

脚本逐步照抄 `ci.yml` 的 `e2e` job（同 compose 文件、同服务列表、同 job 级 env、`CI=true`），每步输出写进日志目录
（默认新建临时目录，可用 `NW_E2E_LOG_DIR` 指定，**不往终端灌**）；先用 node 试绑全部端口 + Playwright 的 9096，
有被占的直接退出；`trap EXIT` 保证 `down -v` 只拆自己的 `-p nw-e2e-local` 项目。浏览器冒烟和 CI 一样是**硬步骤**
（2026-10-08 起；此前照 CI 的 `continue-on-error` 只报告不改退出码）。`ci.yml` 的 job 头注释已指向这个脚本，
**改 job 步骤时两边一起改**。

**⚠️ `npm ci` 会先删 `client/node_modules`**：worktree 里如果那是 junction 到主检出的，删掉的是**主检出的**包 —— 这种
worktree 一律加 `--skip-install`。

### 与本机其它栈的端口关系

- `docker/local-up.ps1`（`docker/docker-compose.local.yml`，项目名 `funny`）：nginx 8088、admin 18083、工具 9091–9093，
  **另外把 worldsvc 直接发布在 18084**（写死，不可覆盖）——它开着时 CI 默认端口的 18084 会撞，用脚本的 28084 不撞。
  容器名是 `nw-local-*`，与本栈不冲突。
- Windows `excludedportrange` 本机目前只保留 80 和 8082（`netsh interface ipv4 show excludedportrange protocol=tcp`），
  28xxx 都可绑；脚本的预检会把 EACCES 一并拦下。
- 镜像 tag：prod compose 让所有服务进程共用 `nw-server:latest`，两套 CI 式的栈同时 `--build` 会互相覆盖这个 tag；
  本地栈用的是 `nw-server:local`，不受影响。

### 首次实跑结果（2026-10-08，本机，端口 28xxx）

| 步骤 | 结果 |
|---|---|
| bring up（`--build --wait`，9 个服务 + socialsvc 依赖） | 全部 healthy |
| worldsvc / analyticsvc health smoke | ok |
| `test:e2e` | 6 passed / 1 skipped（auction 块：栈里没有 auctionsvc，CI 同样跳过） |
| `test:load`（20 clients） | 1 passed，registered 20/20，matched 20/20 |
| `test:browser` | 5 passed / 6 skipped / **18 failed** |

浏览器那 18 个失败**与同日 CI（run 37750227427，PR `08.10.2026`）完全同一批**，是既有问题，不是换端口带来的，只因
`continue-on-error` 一直没显红：

1. `smoke.spec.ts` ×2、`shareReplay.spec.ts` ×1：控制台 `501 (Not Implemented)`。来源是
   `GET <meta>/analytics/config`——客户端 `analyticsBaseUrl()` 把 API base 去掉 `/api` 后缀当 analytics 地址
   （prod 由 Caddy 把 `/analytics*` 路由给 analyticsvc），CI 栈没有 Caddy、`NW_API_BASE` 也没有 `/api` 后缀，
   请求落到 metaserver 那个恒返 501 的占位路由上。
2. `portraitLayout.spec.ts` ×14、`rotateLayout.spec.ts` ×1：`test/browser/lib/seed.ts` 用
   `docker exec nw-local-mongo …` 种数据，只认**本地栈**（`docker/local-up.ps1`）的容器；CI 栈里没有这个容器。

### 修复后（2026-10-08，同日，分支 `ci/browser-smoke-gate`）

上面两类加 6 个 skip 的处理（细节见 [`client-testing.md`](client-testing.md) 缺口 B）：CI 栈加 caddy（prod
`Caddyfile` 原样，`NW_E2E_PROXY_PORT` 默认 18088），浏览器包走 caddy 单一入口；本地栈专用的 5 个 spec 用
`playwright.portrait.config.ts` 导出的 `LOCAL_STACK_SPECS` 从冒烟配置里排除；`audioSession` 的「负载下 skip」
改成带自动播放旗标的硬断言；ci.yml 与本脚本都去掉了 `continue-on-error`。没有删 spec。

| 轮次 | bring up（11 服务 + caddy） | `test:e2e` | `test:load` | `test:browser` |
|---|---|---|---|---|
| 1 | healthy | 6 passed / 1 skipped | 20/20 matched | 9 passed，其中 **3 flaky**（首轮全部超时、重试即过） |
| 2（`workers: 2`） | healthy | 6 passed / 1 skipped | 20/20 matched | **9 passed，0 flaky，0 skipped** |
| 3（`workers: 2`） | healthy | 6 passed / 1 skipped | 20/20 matched | **9 passed，0 flaky，0 skipped** |

第 1 轮那 3 个 flaky 不是用例问题：`CI=true` 下 Playwright 默认 worker 数 = 半数核心，本机 22 核 → 11 个 worker，
6 个 spec 同时冷启动 dev bundle（每页约 265 个请求，全走软件 WebGL 渲染），dev server 被饿住——trace 里
`page.goto('/')` 用了 61 s。当时 GitHub 的 ubuntu-latest 是 4 vCPU（公开仓库），默认本来就是 2；`playwright.config.ts` 在 `CI` 下
钉成 2，让本脚本复现 runner 而不是开发机。

**2026-11-10 起 CI 下改成 1 个 worker、单测超时 120 s。** 仓库是 private，GitHub 给私有仓库的标准 runner
只有 2 vCPU（公开仓库 4 vCPU；caddy 日志里 `GOMAXPROCS=2` 可证），还要同时扛整套后端栈。2026-11-03 那次还是
4 vCPU 的时长；到 11-10，每个浏览器 spec 都慢约一倍（textMetrics 8 s → 15 s、audioSession 15 s → 38 s），
`smoke.spec` 两条（原本 30 s / 51 s）和 `audioDucking`（开机等 `bgm.lobby` 的 10 s，现放到 30 s）全部超时；
main 上重跑同一 job 也一样挂，不是代码回归。中间试过把 runner 钉到 `ubuntu-24.04`：照样慢，**和镜像无关**，已撤回。
artifact 存储配额（`Artifact storage quota has been hit`）也是私有仓库才有的，同一个来源。

**同日起 `e2e` job 只在手动触发时跑**（`if: github.event_name == 'workflow_dispatch'`）：仓库改私有是因为项目
转入低投入维护，Actions 分钟数要省。PR 和 push 到 main 都跳过它；job 被跳过不算失败，所以挂在 CI 结论上的
8 个 `*-deploy.yml` 照常触发。代价是 main 上不再有全链路回归兜底——风险大的改动合并前，到
Actions → CI → Run workflow 手动跑一次（选对应分支），或本机跑 `scripts/e2e-local.sh`。iOS 构建
（`release-ios.yml`）本来就只在推 `ios-v*` tag 或手动触发时跑，没改。

`test:e2e` 的 1 skipped 仍是 auction 块：它探 `NW_AUCTION_BASE`（默认 `127.0.0.1:18086`）的 `/health`，而栈里的
auctionsvc 现在虽然起着，却只经 caddy 的 `/auction*` 暴露、没有宿主端口。要把它也收进 CI，候选做法是给这一步传
`NW_AUCTION_BASE=http://localhost:18088`——但 caddy 的 `/health` 路由的是 worldsvc，探针要随之改，**未做**。
