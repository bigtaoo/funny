# iOS 上架手册（iPhone + iPad 通用 App）

> 创建：2026-07-03。适用：`client/`（Capacitor iOS 壳）+ GitHub Actions 云构建。
> 关联：[`IAP_CREDENTIALS.md`](IAP_CREDENTIALS.md)（Apple 验单凭据）、[`../product/release/store-assets-checklist.md`](../product/release/store-assets-checklist.md)（上架素材）、[`COMMERCIAL_DESIGN.md`](COMMERCIAL_DESIGN.md)（IAP 客户端契约）。
> 构建流水线：[`.github/workflows/release-ios.yml`](../../.github/workflows/release-ios.yml)。

## 0. 不可变身份（永久锁定，改了 = 新 App / 现有用户全丢）

以下值一旦上架就**永久不能改**。App 的身份 = Bundle ID + Apple 账号（Team），与签名证书无关。

| 项 | 值 | 说明 |
|---|---|---|
| **Bundle ID** | `com.gamestao.nivara` | App 唯一身份。改它 = 全新 App，老用户/存档/内购全断 |
| **App Store 名** | `Nivara: Notebook Wars` | ⚠️ 纯 `Nivara` 已被他人在 App Store Connect 占用（名称全局唯一、先到先得、与商标/是否发布无关），故商店标题加副标题规避。游戏内品牌名仍为 Nivara（内部代号 Notebook Wars）。≤30 字符（本名 21 字符 OK）。注：display name 本身其实可后改，此处锁的是"用哪个名"这一决策 |
| **设备族** | 通用（iPhone+iPad，`TARGETED_DEVICE_FAMILY = "1,2"`） | |
| **IAP Product ID 前缀** | `com.gamestao.nivara.coins.<tier>` | 由 Bundle ID 派生，见 §4.1 |
| **Apple 账号 / Team ID** | 你的 Developer 账号 | App 归属主体，守住账号 + 2FA 即可 |

**心智模型（放宽心用）**：真正不可逆的只有"丢了 Apple 账号本身"。除此之外——
- **签名证书 `.p12` / 描述文件 / ASC API Key `.p8`** 全部可**吊销后重新签发**，重签**不影响任何已发布版本和用户**（证书只是签章，不是身份）。
- 重签后唯一要做的：更新对应 GitHub Secret，下次构建照常。已在商店里的旧包用旧证书签、Apple 已收下，永久有效，不用动。

即：出任何证书/密钥事故 → 按 §2 重导一份就好，游戏还是那款游戏，无需额外担心。

## 0.1 架构（先读）

**一套 web 包 = 原生 App。** `webpack --env TARGET=mobile` 产出 `client/dist`，Capacitor 把它塞进 WKWebView 打包成原生 App。区别于 web 构建：

- 后端地址烘焙成**绝对生产地址**（`api.gamestao.com`），因为原生没有同源后端（`webpack.config.js` 的 `isMobile` 分支，含 `__NW_SOCIAL_BASE__`）。
- 入口 `src/entries/mobile.ts`：不做 web 版那种 `/version.json` 前台轮询 + `location.reload()`（原生 WKWebView 不能整页远程重载）。**JS/资源级的自动更新改由 OTA 热更新负责**（Capgo，见 §11），与 App Store 二进制更新解耦。
- **支付走 Apple IAP**：原生壳在 WKWebView 注入 `window.NWBilling`（`ios/App/App/AppDelegate.swift` 的 `NWBridgeViewController`），客户端 `WebPlatform.iapKind()` 检测到后把充值路由到 Apple（而非 web 的 Paddle）。收据 → `POST /iap/verify` → `server/commercial` 的 `appleVerify`（2026-09-07 起走 **App Store Server API**，不再是 `verifyReceipt`；§6）。

**关键身份**：Bundle ID `com.gamestao.nivara`，App Store 名 `Nivara: Notebook Wars`（纯 `Nivara` 被占，见 §0），通用（iPhone+iPad，`TARGETED_DEVICE_FAMILY = "1,2"`）。

## 1. 前置准备（Apple Developer）

1. **Apple Developer Program**（$99/年）已加入。
2. **App ID**：在 [developer.apple.com](https://developer.apple.com) → Certificates, IDs & Profiles → Identifiers 新建 App ID `com.gamestao.nivara`，勾选 **In-App Purchase** 能力。
3. **App Store Connect 记录**：[appstoreconnect.apple.com](https://appstoreconnect.apple.com) → Apps → 新建 App，选上面的 Bundle ID，平台 iOS，可用性含 iPhone + iPad。

> 无 Mac 也能全程走完：证书/描述文件在 Apple 后台在线生成，构建在 GitHub Actions 的 macOS runner 上跑。**只有本地调试才需要 Mac**（§8）。

## 2. 签名材料（三样，转 base64 进 GitHub Secrets）

| 材料 | 从哪来 | 说明 |
|---|---|---|
| **Distribution 证书 `.p12`** | Developer 后台 → Certificates → **Apple Distribution**（或 iOS Distribution）；导出为 `.p12` 时设密码 | CI 用它签名 |
| **App Store 描述文件 `.mobileprovision`** | Developer 后台 → Profiles → **App Store** 类型，绑定 `com.gamestao.nivara` + 上面的证书 | 记住它的 **Name** |
| **App Store Connect API Key `.p8`** | ASC → Users and Access → Integrations → App Store Connect API → 新建 Key（角色 App Manager 即可） | 用于 `altool` 上传，记住 Key ID + Issuer ID |

> `.p12` 无法直接在线导出：需在一台 Mac（或借用）用「钥匙串」导出一次，或用 Apple 后台生成 CSR 流程。这是唯一可能需要 Mac 摸一下的点；证书三年有效，做一次即可。若完全没有 Mac，可用在线 CSR 工具生成密钥对后在后台签发，再打包成 `.p12`。

转 base64（在任意机器）：
```bash
base64 -i dist_cert.p12 -o cert.b64
base64 -i nivara_appstore.mobileprovision -o profile.b64
base64 -i AuthKey_XXXX.p8 -o asckey.b64
```

## 3. GitHub Secrets 清单

仓库 → Settings → Secrets and variables → Actions → New repository secret：

| Secret | 值 |
|---|---|
| `BUILD_CERTIFICATE_BASE64` | `cert.b64` 内容 |
| `P12_PASSWORD` | 导出 `.p12` 时设的密码 |
| `KEYCHAIN_PASSWORD` | 任意字符串（runner 临时钥匙串口令） |
| `BUILD_PROVISION_PROFILE_BASE64` | `profile.b64` 内容 |
| `PROVISIONING_PROFILE_NAME` | 描述文件的 Name（后台所示） |
| `APPLE_TEAM_ID` | 10 位 Team ID |
| `ASC_API_KEY_ID` | API Key 的 Key ID |
| `ASC_API_ISSUER_ID` | API 的 Issuer ID |
| `ASC_API_KEY_CONTENT_BASE64` | `asckey.b64` 内容 |

## 4. IAP 商品配置（充值发币的前提）

### 4.0 操作步骤（ASC 侧，照做即可）

下面这一节是**你在 App Store Connect 里的点击顺序**；4.1/4.1b 是这些商品的权威清单与设计依据。
在 ASC 里选中 App `Nivara: Notebook Wars`（Bundle ID `com.gamestao.nivara`）后：

1. **先看协议**：「协议、税务和银行业务」里 **Paid Apps 协议必须是 Active**（含税务表与银行账号）。
   不是 Active 的话，商品会永远停在「缺少元数据」，**沙盒也拿不到商品**——这是最常见的"我明明建了却买不到"。
2. **5 个消耗型**：App 内购买项目 → ＋ → 消耗型，产品 ID 照 §4.1 逐字填。每个要：参考名称、
   至少一种本地化的显示名 + 描述、价格档、**审核用截图**（用 `art/store/en/shop__iphone_6.7.png`）、审核备注。
   金币数不填进 ASC——服务端 `IAP_TIERS` 是唯一权威。
3. **订阅群组**：订阅 → 创建群组 `Nivara Pass` → 在群组内建 `…sub.monthly`（1 个月）与 `…sub.year`（1 年）。
   两档**必须同群组**（理由见 §4.1b）。订阅额外要填本地化显示名 + 描述、时长、价格、群组内等级排序。
   等级建议**两档放同一级**：两张卡权益完全相同（都是立得 600 + 每天 120，只有时长差），同级 = crossgrade，
   切换在下个续期生效；分级会变成即时升级，Apple 按比例退掉月卡剩余时间，而服务端是 `max(now, 当前 expiry)`
   往后叠加（`service/base.ts`），玩家白拿一段已退款的时长。
   **别开免费试用 / 促销价**：续期同步（§4.1b）按周期逐条补发，不认这些特殊周期类型。
4. **2 个非消耗型**：`…starter.draw`（$0.99）、`…starter.growth`（$4.99）。
5. **In-App Purchase Key（不是共享密钥了）**：用户和访问 → 集成 → **App 内购买项目** → 生成 key，
   记下 Key ID 与 Issuer ID，下载 `.p8`（**只有这一次机会**）。再到「App 信息」抄下 App 的**数字 id**。
   四样填进 VPS commercial（§4.2）。**2026-09-07 起共享密钥不再使用**，`verifyReceipt` 整条链路已删除。
5b. **配置 App Store Server Notifications V2**：同在「App 信息」页，把生产与沙盒的通知 URL 都指向
   `https://api.gamestao.com/api/iap/apple/notifications`（同一个地址即可，负载里带 `environment` 区分）。
   **`/api` 前缀不能省**——Caddy 只把 `/api/*` 转给 metaserver（`handle_path`，转发时剥掉前缀）；
   裸 `/iap/*` 命中兜底 `respond "Notebook Wars server" 200`，Apple 收到 200 就不再重投。
   填完自测：`curl -X POST <URL> -d '{}'` 应回 **400 `missing signedPayload`**；
   `-d '{"signedPayload":"not.a.jws"}'` 应回 **200 `unverified`**（`unprocessed` = 凭据没进容器）。
   **不配这个，自动续订就永远不会到账**——续期发生在 Apple 内部，没有 URL 我们收不到任何通知。

5c. **用真通知验一遍**（curl 那两条只证明路由活着，不证明验签对）。ASC 页面上**没有**「发送测试通知」
   按钮，只有 API：`POST /inApps/v1/notifications/test`，要拿 `.p8` 签一个 ES256 JWT
   （`aud: appstoreconnect-v1`，`bid` = bundle id，`exp` ≤ iat+1h；Node 用
   `sign({ key, dsaEncoding: 'ieee-p1363' })`，默认的 DER 编码 JOSE 不认）。
   拿到 `testNotificationToken` 后再 `GET /inApps/v1/notifications/test/{token}` 看 Apple 自己的结论。
   **App 没上架过时生产环境会回 401**，用 sandbox 主机 `api.storekit-sandbox.itunes.apple.com`。

   三个都要对上，缺一个都不算通过：

   | 看哪里 | 期望 |
   |---|---|
   | Apple 的 `GET .../test/{token}` | `firstSendAttemptResult: SUCCESS` |
   | 我们的响应体（把同一 `signedPayload` 重放一次） | `ignored`（**不是 `unverified`**） |
   | `appleNotifications` 集合 | 多一行 `{_id: notificationUUID, notificationType: TEST, outcome: ignored}` |

   > ⚠️ **`SUCCESS` + 200 完全不代表成功。** 2026-09-07 第一次跑就是这样：Apple 记 SUCCESS、我们回 200，
   > 而验签其实全败、库里 0 行、日志一片干净。两个缺陷叠在一起（见 §4.2b），第二个把第一个藏住了。
   > 所以判断标准是**库里那一行**，不是 Apple 的投递结果，也不是 HTTP 状态码。

6. **沙盒测试员**：用户和访问 → 沙盒 → 测试员，建一个（用没绑过 Apple ID 的邮箱别名）；
   真机上 设置 → App Store → 沙盒账户 登录它，再按 §12 走充值对账与续订演练。

> ⚠️ **产品 ID 建完不能改、不能删**，写错只能弃用再建一个新 ID。Swift 侧映射表与服务端 `resolveNonCoinProduct`
> 已由跨语言测试钉死（§10.4/§10.5），ID 必须与 §4.1/§4.1b 逐字一致。

### 4.1 App Store Connect 建商品：9 个，付费点与 Paddle 逐一对齐

**总原则（2026-09-03 定）：iOS 的付费点与 web(Paddle) 完全一致**，一个不多一个不少。Paddle 沙箱现有 9 个
Price（见 `IAP_CREDENTIALS.md §1.1` 与那次事故记录），ASC 就建对应的 9 个。

**5 个消耗型（Consumable）**，Product ID 用 `<bundle>.coins.<tier>`：

| Product ID | 金币 | 美元价 |
|---|---|---|
| `com.gamestao.nivara.coins.t099`  | 100   | $0.99 |
| `com.gamestao.nivara.coins.t199`  | 210   | $1.99 |
| `com.gamestao.nivara.coins.t499`  | 550   | $4.99 |
| `com.gamestao.nivara.coins.t999`  | 1150  | $9.99 |
| `com.gamestao.nivara.coins.t1999` | 2400  | $19.99 |
| `com.gamestao.nivara.coins.t4999` | 6500  | $49.99 |
| `com.gamestao.nivara.coins.t9999` | 13500 | $99.99 |

金币数以 `server/shared/src/economy/iapTiers.ts` 的 `IAP_TIERS` 为唯一权威（此表随之为准）。

> **⚠️ 更正（2026-09-23）：这是 7 个，不是 5 个。** 此前这里写着"为什么不是 7 个"，说 `t099`/`t199`
> 在 App 内没有入口——**那条推理是错的，把 web(Paddle) 的限制错当成了全平台限制**。真实原因只是 Paddle
> 按笔收取的固定手续费在 $0.99/$1.99 这个量级不划算（`IapTierDef.mobileOnly`，
> [`server/shared/src/economy/iapTiers.ts`](../../server/shared/src/economy/iapTiers.ts) 那句注释一直
> 写着"iOS/Android: t099 / t199 also available"），iOS/Android 走的是店内固定抽成、跟档位大小无关，
> 这两档在原生端完全划算。客户端过去把这个 Paddle-only 的限制错误地实现成了全平台共用的硬编码列表
> （`ShopScene/coins.ts` 的 `WEB_COIN_TIERS`），**已修复**：现在从 `IAP_TIERS_LIST` 派生，
> 原生（`includeMobileOnlyCoinTiers`，由 `platform.iapKind() === 'apple' | 'google'` 决定）显示全部 7 档，
> web/Paddle 仍只显示 5 档。**ASC 侧需要新建 `com.gamestao.nivara.coins.t099`（$0.99）与
> `.coins.t199`（$1.99）两个消耗型商品**——建法同其余 5 档（§4.0 第 2 步），建之前这两个 Product ID
> 在 Apple 那边不存在，点击会立即失败（`invalid_product`，不会拉起支付面板），这正是 2026-09-23
> 测试时看到的现象——那次测的是 `starter_draw`，跟这次修复无关，但同一症状。

> **未决（不阻塞提审）**：`WEB_COIN_TIERS` 把价格写死成 `$4.99` 字样，而 App Store 按 storefront 本地化定价
> （德区是含税欧元）。正解是从 `SKProduct.priceLocale` 回读真实价再显示，要动原生桥，等首版跑通再做。

### 4.1b 四个非币商品：月卡/年卡是**自动续订订阅**

| 商品键（客户端传给桥） | App Store Product ID | ASC 类型 | 价格 |
|---|---|---|---|
| `monthly_card` | `com.gamestao.nivara.sub.monthly` | **自动续订订阅**（1 个月） | $4.99 |
| `year_card` | `com.gamestao.nivara.sub.year` | **自动续订订阅**（1 年） | $49.99 |
| `starter_draw` | `com.gamestao.nivara.starter.draw` | 非消耗型 | $0.99 |
| `starter_growth` | `com.gamestao.nivara.starter.growth` | 非消耗型 | $4.99 |

商品 ID 约定由服务端 `resolveNonCoinProduct`（`server/commercial/src/iap/productResolve.ts`）定义，
Swift 侧有对应映射表，两边由测试钉死（§10.4/§10.5）。**四个已于 2026-09-04 在 ASC 建齐**（此前不建就是四个
点了必失败的按钮，审核员一定会点，2.1）。

**ASC 建法**：两个订阅放**同一个订阅群组**（Subscription Group，例如 `Nivara Pass`），月/年是同群组的两档。
同群组是 Apple 期望的形态，用户能在月↔年之间升降级而不产生两份并行订阅；服务端只有一个
`subscription.expiry`，任何一档到账都是往后延，天然兼容。

#### 自动续订怎么到账（2026-09-07 重写）

自动续订的钱在 **Apple 那边**扣，不经过 App。旧做法是让客户端每次冷启动重读整份收据交给服务端；
现在改成 **Apple 主动推**（App Store Server Notifications V2），冷启动同步退居为兜底的对账网。

```
续期发生（玩家无感，App 可能根本没开）
  └─ Apple → POST /iap/apple/notifications { signedPayload }   ← metaserver，无玩家鉴权
       └─ 原样转发 → commercial /internal/apple/notification
            ├─ SignedDataVerifier 验签（根证书内联在 iap/appleRootCAs.ts）
            ├─ originalTransactionId → appleTransactionLinks 查出 accountId
            └─ SUBSCRIBED / DID_RENEW → subscriptionCardBuy({ orderId: `apple:<transactionId>`, alreadyCharged: true })
```

**为什么需要 `appleTransactionLinks` 这张表**：通知里只有 Apple 自己的 id，**没有任何属于我们的东西**
（没有账号、没有 session、没有我们控制的 header）。唯一能把两边对上的瞬间是**首次购买**——那是一次带登录
态的请求。所以 `verifyNonCoinReceipt` 成功时就把 `originalTransactionId → accountId` 写下来，之后每一次续期
都靠它寻址。写入用 upsert 而非 insert：恢复购买 / 重装 / 卡过期后再买都会重新断言同一行，链接能自愈。

三个设计点，每个都是踩过的坑的反面：

1. **幂等键是 Apple 的 `transactionId`。** `subscriptionCardBuy` 本来就按 `orderId` 幂等，
   `apple:<transactionId>` 直接复用了这套机制——所以 **webhook 和冷启动对账可以完全重叠**，
   同一个周期两边都到也只发一次。Apple 自己也是 at-least-once 投递。
2. **`alreadyCharged: true` 绕过单卡门（且只绕过它）。**（2026-09-12 从 `renewal` 改名：语义是「钱已经收了」，Paddle webhook 是第二个调用方，见 `COMMERCIAL_DESIGN_IAP.md` §10.7b）Apple 会在当前周期**结束前约一天**扣款，正是为了让订阅不断档；
   于是每一次续期到达时卡都还在生效中，原来的 `ALREADY_ACTIVE` 门会把它**全部拒掉**——钱扣了，什么都不给，
   而玩家看不到任何失败可以投诉。普通购买（玩家手点 Buy）的单卡门原样保留，有测试钉住。
3. **路由不到账号的通知要落盘，不能丢。** 没有 link 行 = Apple 扣了一个我们叫不出名字的人的钱。
   这种行以 `outcome: 'unlinked'` 写进 `appleNotifications`，是任何人事后能发现它的唯一途径（查询用
   `{ accountId: { $exists: false } }`）。玩家下次开 App 时冷启动对账会把余额补上，同时把缺的 link 写上。

**退款**：`REFUND` / `REVOKE` 只记录，**已发出去的天数不回收**——与现有 web/Paddle 通道的口径一致。
`EXPIRED` / `DID_FAIL_TO_RENEW` / `GRACE_PERIOD_EXPIRED` 同样只记录（订阅自己会到期，不需要动作）。

**退款防滥用（CONSUMPTION_REQUEST）**：玩家向 Apple 申请退款时，Apple 给我们 **12 小时**回报消耗数据，
不回答等于弃权。服务端从 ledger 算消耗比例（`service/appleConsumption.ts`），**2026-09-07 起真的会发**——
同意 UI 已随 B 批落地（ADR-082）：大厅的两按钮卡片，只对**付过钱的** iOS 玩家问一次
（`platform/appleConsumptionConsent.ts`；没付过钱的人看到退款数据授权只是噪音），答案存
`appleConsumptionConsents`，`POST /iap/apple/consumption-consent` 落库。
两种答案都记：**「拒绝」和「没问过」不是一回事**，拒绝了就别再问。
没有同意（拒绝了、或还没问）时**一个字都不发**：Apple 直接拒收 `customerConsented: false` 的提交，
官方指引也是「没同意就不要响应」——`outcome: 'consumption_no_consent'` 记一行，仅此而已。
卡片**没有 dismiss 区**，只有两个按钮：Apple 只接受 `true`，把「随便点了一下」当同意是替玩家撒谎。

**冷启动对账仍在**（`POST /iap/apple/sync`），只是底下从「解析收据」换成「问 Apple 要权威历史」
（`getTransactionHistory`）。它是 webhook 漏投、服务宕机窗口、URL 配错这三类情况的兜底。
B 批上了 StoreKit 2 + `appAccountToken` 之后**依然保留**，而且多了一个身份：`pending()` 里订阅类交易的
上报口就是它（§6 的路由表）。另外它现在**会补写 link 行**——2026-09-07 第一版文档承诺过这件事而代码没做，
同日 B 批补上（ADR-082）。

**真机仍未验证**（本机无 Xcode/沙盒）。逻辑侧覆盖：
`server/commercial/test/appleNotifications.e2e.test.ts`（26 例，含 token 路由、并发首问收敛、同意两态，**用真的 `SignedDataVerifier`** 跑
`Environment.LOCAL_TESTING`，含各 notificationType 分派、重投只发一次、未关联降级、购买→link→续期全链）
+ `server/commercial/test/appleSubscriptionSync.e2e.test.ts`（16 例，含 link 补写与 upsert 不重复）
+ 客户端侧 `client/test/appleUnfinishedTransactions.test.ts`（12 例，路由/不提前 finish/上限）、
`client/test/appleConsumptionConsent.test.ts`（6 例）、`client/test/iosStoreKit2.test.ts`（8 例文本门禁）
+ `server/metaserver/test/appleWebhookRoute.test.ts`（12 例，路由层的状态码契约）
+ `server/metaserver/test/iapAppleSync.test.ts`（9 例）。

> ⚠️ **验签本身没有测试保护**：`LOCAL_TESTING` 恰恰跳过的就是签名校验，Apple 也没发布可用的证书夹具。
> 那部分是 Apple 自己的代码（有它自己的测试），我们盖的是解码之后的全部逻辑。
>
> **想补的话，路是通的**（2026-09-07 读过库的实现，尚未做）：`SignedDataVerifier` 的根证书是调用方给的，
> 所以可以自签一套夹具链来验**我们这边的接线**（根证书列表 / `enableOnlineChecks=false` / environment /
> bundleId）真的能拒掉伪造负载。要求：① 三段 `x5c`（leaf、intermediate、root），链长不等于 3 直接
> `INVALID_CHAIN_LENGTH`；② intermediate 必须 `CA:true` 且带扩展 OID `1.2.840.113635.100.6.2.1`，
> leaf 必须带 `1.2.840.113635.100.6.11.1`（Apple 私有 OID，库里硬校验）；③ `enableOnlineChecks=false`
> 才不会去打 OCSP；④ 用 `Environment.SANDBOX`（`appAppleId` 可省）。openssl 能生成，夹具提交进仓库即可。
> 三个用例：夹具链通过、换一个不受信根被拒、负载被篡改被拒。

### 4.2 服务端环境变量（VPS commercial）
- `NW_IAP_BUNDLE=com.gamestao.nivara` —— **必须改**（默认 `com.nw` 会匹配不到商品，fail closed 发失败）。
- **App Store Server API 凭据四件套**（2026-09-07 取代共享密钥）：
  `NW_APPLE_IAP_KEY_ID` / `NW_APPLE_IAP_ISSUER_ID` / `NW_APPLE_IAP_PRIVATE_KEY_BASE64`（`.p8` 的 base64）/
  `NW_APPLE_APP_ID`（App 的数字 id）。缺一个就全链路 fail closed。取值与理由见
  [`IAP_CREDENTIALS.md §1`](IAP_CREDENTIALS.md)。
- ~~`NW_APPLE_PASSWORD`~~ —— **已删除**。旧的 `verifyReceipt` 链路不再存在，这个变量留着也没人读。
- 生产必须 `NODE_ENV=production` 且 **不设** `NW_IAP_DEV`（详见 [`IAP_CREDENTIALS.md`](IAP_CREDENTIALS.md) §0）。

> ⚠️ **只写 `.env` 不生效**（2026-09-04 踩到并已修）。compose 不把 `server/.env` 读进容器，只做 `${...}` 插值；
> `docker-compose.cloud.yml` 的 `commercial` 块此前**没列任何支付凭据**，所以 `NW_APPLE_PASSWORD` 一直没进过进程，
> Apple 验单在生产上从来是 fail closed。已在 `8ef2dac07` 补齐透传（四家凭据 + 三个映射变量），细节与第二个坑
> （空串会盖掉代码里的 `?? 默认值`）见 [`IAP_CREDENTIALS.md`](IAP_CREDENTIALS.md)「产品 ID / 金额 → 档位映射」。
> 改完 `.env` 后重新加载：`docker compose -f docker-compose.cloud.yml --env-file .env up -d commercial`（不用重建镜像）。
> **2026-09-05 补**：同一批变量在 `docker-compose.prod.yml` 和 `ecosystem.config.cjs` 里当时仍然缺席，`NW_IAP_NONCOIN_AMOUNT_MAP`
> 三处全缺；已补齐，并由 `matchsvc/test/deploy-config.test.ts` 从 `commercial/src` 的 `process.env` 读取处反推覆盖，
> 新凭据自动纳入。见 [`IAP_CREDENTIALS.md`](IAP_CREDENTIALS.md)。

**当前进度（2026-09-07）**：ASC 里 9 个商品已建齐（5 消耗型 + 2 非消耗型 + 2 自动续订订阅），状态均为
「准备提交」；VPS 已设 `NW_IAP_BUNDLE=com.gamestao.nivara` 并透传到容器（`printenv` 已确认）。
⚠️ **2026-09-23 这个数变成 11**：客户端修复了 t099/t199 在原生端的 UI 入口（见 §4.1 的更正），
两个新消耗型商品已在 ASC 补建，与其余 9 个一起随 App Version 1.0（CFBundleVersion=11）一次性
**提交审核（13 items，2026-09-23，状态 Waiting for Review）**，不再是「准备提交」。
**两项外部动作都已完成（2026-09-07 当天）**：① In-App Purchase Key 已生成、四个变量已推到 VPS 并在容器里
实测过（§12）；② ASC 的通知 URL 已配成 `https://api.gamestao.com/api/iap/apple/notifications`
——**注意那个 `/api` 前缀**，Caddy 只经 `handle_path /api/*` 暴露 metaserver，裸路径会被兜底规则接走回 200，
而 200 对 Apple 就是「投递成功」，通知从此静默丢失。共享密钥 `NW_APPLE_PASSWORD` 已作废并删除（§4.2）。
**剩下的是真机沙盒**：充值对账 + 自动续订演练（§12）。

⚠️ **2026-09-23 沙盒首单实测发现并修复**：`invalid_product`/发币失败那个长期未确认的假说被证实是**另一件事**——真正原因是 Apple App Store Server API 的 Production host 在 App **从未发布过正式版本前会对所有请求返回裸 401**（Apple 开发者论坛证实是故意行为，不是我们的配置问题；Paid Apps 协议/银行/税表当时已全部 Active，排除了那个方向）。`appleServerApi.ts` 的环境回退逻辑原本只在"查无此单"时才重试 Sandbox，401 会直接抛错、从不触达 Sandbox——所以哪怕沙盒测试者的密钥/凭据完全正确，验证请求也在第一跳就失败，从未发过币。
修法：新增 `NW_APPLE_PRE_RELEASE=true` 这个**临时性**运维开关（`fix/apple-prerelease-401-fallback` 分支），只在开着的时候把 Production 401 也纳入重试 Sandbox 的条件；默认关闭以保持"401 必须响亮失败"这条安全设计不变（真实密钥失效不能被静默读成"没这笔单"）。**App 首个版本 Ready for Sale 后必须删掉这个变量**（VPS `.env` + 下方 §12 清单项），否则会掩盖上线后的真实鉴权故障。

> 客户端请求的 Product ID 由 `AppDelegate.swift` 自动派生自 App 的 Bundle ID（`<bundleId>.coins.<tierId>`），与上表一致，无需额外配置。

> **钱包渠道隔离（ADR-020，已实现，无需额外配置）**：iOS IAP 充值的金币落在钱包的 `recharged.apple` 桶，只有
> 声明 `X-NW-Platform: ios`（原生壳自动发送，见 `client/src/net/ApiClient/core.ts`）的请求才可见/可花，不会与
> web(Paddle) 充值的余额混用（反之亦然）。机制细节见 [`COMMERCIAL_DESIGN.md §11`](COMMERCIAL_DESIGN_IAP.md#11-钱包按支付渠道隔离adr-0202026-07-27)。

### 4.2b 两个静默失败（2026-09-07 用真通知发现并修复）

配好凭据、`/api` 路径也对之后，Apple 的真 TEST 通知**看起来**是成功的：Apple 记
`firstSendAttemptResult: SUCCESS`，我们回 200。实际上验签全败、`appleNotifications` 集合 0 行、
日志一个字都没有。两个独立缺陷，第二个把第一个藏住了。

**① sandbox 回退分支是死代码**（`iap/appleServerApi.ts`）

`verifyNotification` / `decodeTransaction` 都是「先用 production verifier，报错是"环境不对"才回退 sandbox」。
判据写的是 `VerificationStatus.INVALID_ENVIRONMENT`（= 4），但 production verifier 对 sandbox 载荷抛的是
**`INVALID_APP_IDENTIFIER`（= 3）**：production verifier 必须带 `appAppleId` 构造，而 sandbox 载荷里
**根本没有 `appAppleId` 字段**，身份检查先失败，环境检查压根没跑到。于是 sandbox 的一切
（沙盒测试员、TestFlight 购买、所有测试通知）全部 `unverified`。

放宽到也重试 status 3 不损失安全性：`bundleId` 在两个环境都校验，别的 App 的合法载荷两边都过不去；
production 载荷丢给 sandbox verifier 则会改在环境上被拒。

**② 路由的日志出口是空操作**（`metaserver/src/apple/webhookRoute.ts`）

路由用 `app.log.warn` / `app.log.error` 报告「验不过 / 认不到账号」，但 metaserver 的
`index.ts` 明确 `logger: false`（请求日志走 `@nw/shared` 的 onResponse 钩子），
**所以 metaserver 历史日志里 `app.log.*` 出现次数是 0**。已改用 `createLogger('meta:apple')`。

> ✅ **同一个坑的其余实例已清完（2026-09-07）**：`metaserver/src/paddle/webhookRoute.ts`（8 处，
> 包括注释写着「for CS/refund lookup」、报告月卡/年卡/新手礼包发货失败的那几条）和
> `paddle/checkoutRoute.ts`（1 处，唯一记录 Paddle 建单 502 真实原因的地方）都改成了
> `createLogger('meta:paddle')`。`metaserver/src` 里现在 `app.log` 出现次数为 0。
>
> **并且把坑本身封了**：`server/eslint.config.mjs` 新增一条只对 `metaserver/src/**` 生效的
> `no-restricted-syntax`，选择器 `MemberExpression[object.name='app'][property.name='log']`，
> 报错文案直接给出正确写法。理由是这个陷阱在调用点没有任何标记——类型能过、运行不报错、
> 日志里什么都没有，只有读过 `index.ts` 的人才知道。只限 metaserver 是因为它是唯一关掉 Fastify
> logger 的服务；测试文件本来就不在 lint 范围内（见 config 头注释），那里 `logger: true` 的
> 构造仍可正常用 `app.log`。

**为什么测试没抓到**：现有 Apple 测试全部注入假的 `AppleServerApi`，而这个假体位于
「判断载荷属于哪个环境」**之上**。回归测试因此打在 `makeAppleServerApi` 这一层
（`commercial/test/appleEnvFallback.test.ts`）：两个可重试状态都覆盖，并钉住「签名失败仍然 fail closed、
不给第二次机会」。

> ✅ **整条接缝补齐（2026-09-09，worktree `feat/apple-iap-test-gaps`）**：上面那份回归测试只覆盖了
> **通知**验签这一半。同一个模块里 `verifyTransaction` / `transactionHistory`（冷启动同步补 period 走的
> 就是它）、以及 API client 侧的 production→sandbox 回退（`isNotFound`，跟 ① 是同一类判断、
> 同样静默——沙盒交易在 production 查不到，误判成"Apple 不认识这笔交易"就是付了钱什么都没有）
> 全部一行未跑过，`appleServerApi.ts` 行覆盖 63.7%。现已补 `commercial/test/appleServerApi.test.ts`
> （48 例，真 `SignedDataVerifier` + 真 `APIException`/`VerificationException`，12 处变异验证），
> 该文件 63.7% → 100%。**顺带**：`appleServerApi.ts:51` 的文档注释一直指向这个当时并不存在的文件。
>
> 同一轮还补了：`appleRootCAs.ts`（三张根证书，此前**任何测试都没调用过** `appleRootCAs()`，
> 抄错一个字符 = 所有通知 `INVALID_CERTIFICATE`，而 webhook 按设计回 200，全链路静默；
> 现按注释里记的 SHA-256 指纹逐张机器校验）、Apple 自己"Request a Test Notification"发的
> **TEST 通知**（不带 transaction，走 `!tx` 分支，此前没测过——而它正是验证 webhook 通不通的唯一手段）、
> `consumptionPercentage` 的真实测算（退款争议里发给 Apple 的那个数字，此前只测到"没有对应 recharge 行
> → undefined"这一条早退）、以及 `metaserver/test/appleWebhookRoute.test.ts` 从 `../dist/` 改成
> `../src/` 导入（9 例对 `src/apple/webhookRoute.ts` 贡献 0%，该文件因此读作 25%）。

## 5. 构建与发布

**自动**：推一个 tag 触发。
```bash
git tag ios-v1.0.0 && git push origin ios-v1.0.0
```
**手动**：Actions → “iOS - Build & Release” → Run workflow（可选 testflight / appstore）。

流水线做的事（`release-ios.yml`）：`npm ci` → `build:mobile` → `cap sync ios`（回填 `dist`→`ios/.../public` + `pod install`）→ `agvtool` 用 run number 写 build 号 → 导入证书/描述文件 → `xcodebuild archive` + `-exportArchive` → `altool --upload-app` 传到 App Store Connect。产物 `.ipa` 也作为 artifact 留档。

上传后进入 ASC 的 TestFlight（处理约 5–15 分钟），再在 ASC 提交审核发布。

### 5.1 只能靠重新出包的改动（OTA 不生效）

`client/capacitor.config.ts` 是**编进原生壳**的，`npx cap sync ios` 时才被读；OTA 只换 web 层（§11.0），
改这个文件的任何一行都要走本节重新出包。目前有一条是「改了就必须出包，不出包等于没改」的：

- **`ios.contentInset` 必须保持 `'never'`**（2026-09-10 从 `'always'` 改过来）。`'always'` 会让 WKWebView
  自己按 safeArea 缩小布局视口（iPhone 13 竖屏 `innerHeight` 844 → 763）**并把 `env(safe-area-inset-*)` 归零**，
  于是游戏自己那套安全区内缩（`ScalingManager` 按 `env()` 平移 `gameLayer`）拿到全 0、什么都不做；
  而原生那套又滚不动（`mobile/index.html` 的 `overflow: hidden`），画布照旧从物理 y=0 画起 ——
  症状是「顶部标题栏盖住状态栏 + 底部空出 ~81pt 死区」。完整复盘见 `UI_DESIGN_LOG_2026-08.md` §47。
  **验收方式**（不需要接 DevTools）：新包里进设置页，看底部那两行读数 —— 判定词应为 `env-reported`、
  `inner` 应等于屏幕点数（iPhone 13 = 390x844）、`env` 应读到 47/0/34/0。若仍是 `inset-eaten`，
  说明装的还是旧壳（或 `cap sync` 没跑）。

## 6. StoreKit 桥（实现说明）

> **两批都已落地**：A 批服务端（2026-09-07，ADR-081），B 批客户端 StoreKit 2（同日，ADR-082）。
> 拆两批的理由是**能验证的不该被不能验证的卡住**——服务端在本机全可测，Swift 在本机完全编译不了。

**当前形态（StoreKit 2）**

- JS 契约：`client/src/platform/iap.ts` 的 `NwBillingBridge`。
  `purchase(tierId, appAccountToken?) → { receipt }`（`receipt` 里现在装的是**裸 transaction id**，
  字段名沿用是为了向下兼容：OTA 会把新 JS 塞进旧壳、也会把旧 JS 留在新壳上，两个方向都得能跑），
  另加 `pending()` / `finish(transactionId)` / `receipt()`，三个都**特性探测**后再用。
- 原生实现：`ios/App/App/AppDelegate.swift` 的 `NWBridgeViewController`。
  `Product.products(for:)` → `product.purchase(options:)`（挂 `appAccountToken`）→ `VerificationResult`
  解包 → 回传 `transaction.id`。**收据解析在客户端彻底没有了**。
- 服务端不变：仍是 `POST /iap/verify { platform:'apple', receipt }`，A 批起就能吃裸 id
  （`transactionIdFromReceipt` 拆不出来就当 id 用）。

**三条规则，每条都是踩过的坑的反面**

1. **原生层一个 `finish()` 都不主动调。** 只有 JS 在**服务端确认发放之后**调 `finish(transactionId)`。
   没 finish 的代价是 StoreKit 每次启动再送一次（幂等，噪音）；提前 finish 的代价是**钱收了、内容没发、
   而且没有任何地方还记得这笔交易**。门禁：`client/test/iosStoreKit2.test.ts` 断言全文件只有一处 `.finish()`。
   唯一例外是 `ALREADY_PURCHASED`（礼包已拥有）——那是真交付过了，不 finish 会永远重报。
2. **`Transaction.updates` 和 `Transaction.unfinished` 两条流都要消费。** 前者是运行期到达的
   （Ask-to-Buy 批准、别的设备恢复、续期），后者是**上一次安装欠下的**。只听 `updates` 会静默丢掉积压。
   ⚠️ 这两条流会**吐出大量历史交易**：原生侧按 transactionId 去重 + 队列上限 50，JS 侧
   （`platform/appleUnfinishedTransactions.ts`）每次最多报 20 笔、每会话一次，其余留给下次启动。
3. **`.unverified` 一律不当购买、也不 finish。** 验不过的交易留在 StoreKit 队列里，而不是被悄悄消费掉。

**上报路由**（`platform/appleUnfinishedTransactions.ts`，按原生给的 `productKey` 分派）

| productKey | 报给谁 | 为什么不是 `/iap/verify` |
|---|---|---|
| `monthly_card` / `year_card` | `POST /iap/apple/sync` | 它会把这笔交易背后**所有**周期都补齐，且绕过单卡门 |
| `starter_draw` / `starter_growth` | `POST /starter/buy` | 非消耗型，按 `apple:<txid>` 幂等 |
| 其它（金币档） | `POST /iap/verify` | 同上 |

**`appAccountToken`（ADR-082）**

服务端预分配 UUID → 存 `token → accountId`（`appleAccountTokens` 集合，`accountId` 唯一索引）→ 随
`/bootstrap` 下发（只给**已登录且带 `X-NW-Platform: ios`** 的请求，metaserver 侧按 accountId 进程内缓存，
因为 token 一次分配终身不变）→ 客户端购买时挂上 → Apple 在之后每条通知里回带。
它补的是 `appleTransactionLinks` 那个**补不回的洞**：扣款成功但客户端没上报 → 从来没有 link 行 →
该订阅之后所有通知永久无主。`resolveAccount` 先问 token，再问 link 表；两张网都留着（StoreKit 1 买的没 token）。

**还没做的（不阻塞，且都记了原因）**

- 契约里 `receipt` 字段没改名成 `transactionId`：改名要动 `/iap/verify` / `/starter/buy` /
  月卡年卡四条端点、三个平台的客户端与微信/Google 分支，收益只是命名诚实度。等哪次顺路改。
- 收据式 `/iap/apple/sync` 保留：它现在是 webhook 漏投的兜底网，也是 `pending()` 里订阅类的上报口。
- `SKProduct.priceLocale` 回读真实本地价（§4.1 未决那条）仍未做。

## 7. 上架素材（素材清单见 store-assets-checklist）

- **App 图标**：已生成 `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`（1024²，无 alpha，笔记本三笔纹章）。
- **启动图**：已生成 Splash（2732²，纸面 + logo）。
- **截图**（仍待美术，规格）：iPhone 6.7"（1290×2796）、iPhone 6.5"（1242×2688）、**iPad 12.9"（2048×2732，通用 App 必需）**，各 ≥3 张。
- 隐私标签（Privacy Nutrition Label）：按 [`store-assets-checklist.md`](../product/release/store-assets-checklist.md) §0.3 与隐私政策一致填写（设备 ID / 账号 / 埋点 / 支付）。
- 出口合规：`Info.plist` 已设 `ITSAppUsesNonExemptEncryption=false`，免每次填问卷。

## 8. 本地开发者路径（有 Mac 时可选）

```bash
cd client
npm ci
npm run deploy:ios     # build:mobile + cap sync ios
npm run cap:open:ios   # 打开 Xcode（真机调试 / 手动 Archive）
```
Windows 上可做的验证仅限 `tsc --noEmit` + `webpack --env TARGET=mobile`；原生编译与 IAP 沙盒联调在 CI 或 Mac 上完成。

## 9. 审核注意（避免拒审）

- **4.2 最低功能**：本 App 是完整可玩游戏（非套壳网站），有本地战役/联机/养成，满足。
- **3.1.1 数字商品必须走 IAP**：已实现（原生检测 `window.NWBilling` 走 Apple）。**这条以前只做到「路由正确」，不等于「原生包里没有 Paddle」——2026-09-03 的审计发现四处泄漏，已修，见 §10。** 切勿在原生内出现引导站外支付的文案/链接。
- **登录**：无强制第三方登录 → **无需 Sign in with Apple**（这一半一直是对的）。
  ⚠️ **但「匿名设备登录」这半句在 2026-09-08 被纠正**：`getAuthCredential()` 返回的 device 凭据是
  **gateway / NetSession 用的**，账号入口不是它。`app/nav/auth.ts` 的 `resolveEntry()` 里只有
  `cred.kind === 'wx'` 会走 `bootstrap()`（`/auth/device`）自动进大厅；**iOS 首启没有 token 就 `goLogin()`**，
  落在 `LoginScene` 的 Log in / Sign up / **Play offline** 三个按钮上，账号靠 loginId + password
  （`metaserver/src/accounts/password.ts`）。后果：ASC 的 `Sign-in required` 必须勾**是**，并提供生产
  demo 账号——否则审核员只能玩离线战役（`auth.offlineHint`：`campaign & vs-AI only`），**测不了内购**，
  正对 2.1。要灌什么见
  [`store-assets-checklist §1.2b`](../product/release/store-assets-checklist.md)。
- **iPad 必测**：通用 App 审核会在 iPad 上跑，务必补 iPad 截图且 iPad 上无布局破裂。
- **3.3.1 热更新边界**：若启用 OTA（§11），热更只能改 JS/资源、不得改变主要用途或新增站外支付，否则违规可下架。原生改动一律走二进制发布。
- **3.1.2 自动续订订阅**（2026-09-24 被拒一次后补齐，两半都要有）：
  1. **Metadata**：App Description 里必须有可点的 **Terms of Use (EULA)** 链接。ASC → App Information →
     License Agreement 是 **Apple's Standard License Agreement**，所以链接指向 Apple 标准 EULA
     `https://www.apple.com/legal/internet-services/itunes/dev/stdeula/`，另附 Privacy Policy 与一段订阅说明。
     线上原文见 [`store-assets-checklist §0.1b`](../product/release/store-assets-checklist.md)（**ASC 只有英文一份本地化**）。
  2. **App 内购买前**：订阅名、周期、价格、「自动续订」说明、EULA 与隐私政策两个可点链接，必须在唤起 StoreKit
     付款框**之前**给到。见下方 §9.1。
  build 11 那次是**自动预检**（"This is an automated message"），只查了第 1 条就退回了——人工审核会再查第 2 条，
  所以两条是一起修、随 build 12 一起提交的。

### 9.1 购买前的订阅说明框（3.1.2，2026-09-24）

- **在哪一步弹**：`app/nav/shop/iap.ts` 的 `doBuySubscription`，**仅 `iapKind() === 'apple'`**，在
  `platform.nativeIapPurchase()` 之前 `await requestSubscriptionDisclosure(...)`；点取消返回
  `shop.rechargeCancelled`，StoreKit 不会被唤起、服务端不会被调。放在 nav 层而不是 ShopScene，是因为它必须紧贴
  真正的付款调用——任何以后新加的购买入口只要走 `doBuySubscription` 就自动带上它。
- **怎么挂**：`ui/dialogs/subscriptionDisclosure.ts` 是 sink（与 Feedback/Appeal 同一模式），`app.ts` 注册，
  把 `SubscriptionDisclosureDialog` 挂到 `app.stage`（zIndex 9000）并 `input.holdForModal(true)`；
  **没有 sink 时答「否」**——显示不了条款的购买不该继续。门禁 `client/test/appDialogInputGate.test.ts`。
- **价格从哪来**：原生桥新增 `NWBilling.products(keys)` → StoreKit `Product.displayPrice`（本地化，如
  `4,99 €`），`platform/iap.ts nativeDisplayPrices()` 做特性检测 + 4 秒超时。旧包（build ≤ 11）没有这个方法，
  OTA 下发的新 JS 在旧包上回退显示 `server/shared/src/economy/subscriptions.ts` 里的 USD 价（`$4.99`/`$49.99`）；
  付款框本身永远是 StoreKit 的真实价格。Swift 这半只有 CI 能编译，文本门禁见 `client/test/iosStoreKit2.test.ts`。
- **EULA 链接**指向 Apple 标准 EULA（与 ASC 的 License Agreement 一致），隐私政策走 `legalUrl('/privacy')`
  （原生壳下是绝对 https）。
- **排版**：三种布局按顺序尝试——单栏按钮竖排 → （竖屏）单栏按钮并排 → （横屏）左右两栏；字号有可读性下限，
  光靠整体缩小救不了 iPhone SE 竖屏和手机横屏。中英混排用本地的 `wrapMixed`（中文逐字断、英文整词不拆、
  `。，` 不上行首；`Apple ID` / `App Store` 用不断行空格绑定）——PIXI 自带 wordWrap 只在空格处断，
  会把「金币」或半句话甩到单独一行，加 `breakWords` 又会把 `Apple I|D` 劈开。
  **headless UI 测试量不出这类问题**（每字符固定 7px），四种尺寸 × 三语是用 Playwright 在 dpr 3 下实拍核过的。

### 9.2 兑换码在 iOS 上下线（3.1.1，2026-09-29）

- **拒审原文要点**：build 12 人工审核（iPad Air 11" M3）判定「用 promo code 解锁付费内容」违反 3.1.1。
  此前（2026-09-24）的判断是「码只由运营免费发、只换免费池金币，被问到再解释」——Apple 不接受这个区分：
  **金币就是 IAP 卖的东西，任何非 IAP 途径拿到它都算。**
- **客户端**：`app/nav/shop/nav.ts` 在 `iapKind() === 'apple'` 时不注入 `redeemPromo`，`ShopScene` 的兑换行随之不画
  （`coins.ts` 的 `promoH` 为 0）。Web / 微信 / CrazyGames / Android 不变。
- **服务端**：`/promo/redeem` 收到 `x-nw-platform: ios` 直接 403 `PROMO_UNAVAILABLE_ON_PLATFORM`——堵住 build ≤ 12
  这些还画着兑换行的旧包。header 是客户端自报的，这只是纵深防御，不是安全边界。
- **以后要给 iOS 玩家发福利**：用 ASC 的 **Offer Codes**（挂在 IAP 商品上），或者走邮件附件 / 活动奖励这类游戏内机制；
  **不要**再做任何「输入一串字符 → 拿到可购买货币」的入口。
- **后续（2026-10-04，ADR-108）**：兑换码在**所有平台**整体移除，`/promo/redeem` 路由已不存在（旧包点兑换会拿到 404，
  客户端按通用失败 toast 处理）。上面客户端 / 服务端两条只剩历史意义。

### 9.3 UGC 审核要求（1.2，2026-09-29）

- **拒审原文要点**：同一次审核（build 12）按 1.2 要求 UGC 应用具备：登录前同意 EULA 且写明零容忍、内容过滤、
  举报、屏蔽（通知开发者 + 立即从 feed 消失）、24 小时内处置。我们在隐私标签里自报了 User Content、年龄分级填了
  「用户互动」，聊天/昵称/家族公告/邮件都算 UGC——**不是录像引起的**。
- **实现**：见 `CONTENT_MODERATION_DESIGN.md §9.6`。大部分是 JS + 服务端，但**必须出新包（build 13）**：
  审核看的是二进制本身，OTA 改不了已提交的 build。
- **提审前**：服务端先部署并在 VPS 配好 socialsvc 的 `NW_ALERT_WEBHOOK_URL`；真机录一段屏：首启 EULA 闸 →
  登录页 EULA 行 → 私聊/世界聊天举报（选分类）→ 屏蔽（消息立刻消失）→ Blocked players 列表；
  录屏链接写进 ASC「App Review Information → Notes」，以后每次提审都保留。
- **运营承诺**：告警进群后 24h 内在 ops 举报页处理（删消息 / 清该用户消息 / 封号）。
- **回复草稿**：[`APP_REVIEW_REPLY_BUILD13.md`](APP_REVIEW_REPLY_BUILD13.md)（含发送前检查与录屏脚本），核对后再发。

## 10. 支付渠道隔离（2026-09-03 审计 + 修复）

> 起因：提审前复查「网页支付有没有混进 iOS 包」。客户端的**路由**一直是对的（`WebPlatform.iapKind()` 探到 `window.NWBilling` 就走 Apple），
> 但「路由正确」和「原生包里没有网页支付」是两件事。审计查出四处，全部已修（分支 `feat/ios-payment-isolation`）。
> 四处的共同点：**失败是静默的**——不报错、不崩、玩起来一切正常，只是这个 App 悄悄变成了一个套着原生壳的网页电商 App。

### 10.1 桥没注入时不再回落 Paddle

`window.NWBilling` 由 `AppDelegate.swift` 的 `NWBridgeViewController` 注入，而这个类是靠 `Main.storyboard` 的 `customClass` 挂上去的。
一次 `cap sync` 或 Capacitor 大版本升级重新生成 storyboard，桥就没了——App 照常启动、照常能玩，但：

- `iapKind()` 旧实现 `getNativeBilling()?.kind ?? 'paddle'` → **App Store 版本在 WKWebView 里开 Paddle 收银台**（3.1.1，可下架）；
- `requestPlatformHeader()` 同样的兜底 → 声明 `X-NW-Platform: web`，去花 **web(Paddle) 桶**的金币（ADR-020 渠道隔离被绕过）。

修法：新增 [`client/src/platform/nativeShell.ts`](../../client/src/platform/nativeShell.ts)，问 **Capacitor 自己**（`Capacitor.getPlatform()`）而不是问我们注入的全局。
桥只用来决定「哪个商店」，「是不是原生壳」由 Capacitor 回答——后者不依赖我们的任何接线是否正确。

| 情形 | 旧行为 | 新行为 |
|---|---|---|
| 浏览器，无桥 | `paddle` | `paddle`（不变） |
| 原生壳 + 好桥 | `apple` | `apple`（不变） |
| **原生壳，桥丢失/畸形** | **`paddle`** | **`null`**（充值入口整体消失，`iapKind() !== null` 是 shop nav 的统一门） |
| **原生壳，桥丢失** → `X-NW-Platform` | **`web`** | **`ios` / `android`** |

「能卖但卖错渠道」比「暂时不能卖」严重得多：前者会被下架，后者只是个待修的 bug。

### 10.2 Paddle 结账模块整体不进原生包

光有运行时门还不够——`pay.html` 是**一个能用的 Paddle 收银台**，而 `WebPlatform` 里的 `loadPaddle()` 会从 `cdn.paddle.com` 拉 SDK。
这些东西根本不该出现在一个用 StoreKit 计费的 App 的二进制里。两处都堵上了：

1. **静态页**：`webpack.config.js` 的 CopyPlugin 条件从 `!isWechat` 收紧到 `!isWechat && !isMobile`。
   `home/pricing/refunds/pay/terms/privacy.html` 六个页面以前**全部进了 iOS 包和每一个 OTA 包**，其中 `terms.html → refunds.html`
   还能从应用内同意弹窗点进去，页面上写着「拿 Paddle transaction ID 发邮件申请退款」——iOS 退款归 Apple，这是审核灰区加客服灾难。
   图标/manifest 拆到第二个 CopyPlugin，仍旧四个目标都发。
2. **代码**：Paddle 的全部实现从 `WebPlatform.ts` 抽到 [`platform/web/paddleCheckout.ts`](../../client/src/platform/web/paddleCheckout.ts)，
   mobile 构建用 `NormalModuleReplacementPlugin` 换成 [`platform/stubs/paddleCheckout.ts`](../../client/src/platform/stubs/paddleCheckout.ts)（抛异常的桩）。
   跟既有的 Capacitor 桩表是**镜像**关系：那两条把原生代码挡在网页包外（为了体积），这一条把网页支付挡在原生包外（为了合规）。
   验证：`build:mobile` 产物里 `cdn.paddle.com` 已 grep 不到；只剩 `paddleCheckout()` 这个**打我们自己后端**的 REST 方法名（无害）。

### 10.3 同意弹窗的法务链接在 iOS 上本来就是死的

`ConsentDialog` 用 `window.open('/privacy.html', '_blank')`。在 WKWebView 里这会走到 Capacitor 的 `createWebViewWith`，
它对 URL 调 `UIApplication.shared.open(...)`——而 URL 是 `capacitor://localhost/privacy.html`，**没有任何 App 注册这个 scheme，iOS 静默丢弃**。
即：隐私政策和用户协议两个链接在原生包里点了没反应，而审核员一定会点。

修法：原生壳下改指向线上绝对地址 `https://nivara.gamestao.com/privacy` / `/terms`（实测 200；`/privacy.html` 会 307 到无后缀形式，所以直接用无后缀）。
网页端行为不变，仍是相对路径。

**第二层（2026-09-30，build 13 真机发现）：换成 https 绝对地址后，链接照样没反应。**
`window.open` 在 WKWebView 里只有被 WebKit 认作用户手势触发时，才会走到 `createWebViewWith`。
我们的点击全是 PIXI 在 `pointerup` 里派发的 `pointertap` 或命中表回调，iOS 的 WebKit 不把它当作允许弹窗的手势，调用被静默吞掉。
桌面 Chrome 和设备模拟都放行，所以只有真机能看到。

修法：[`client/src/platform/externalLink.ts`](../../client/src/platform/externalLink.ts) 的 `openExternalUrl()`，在原生壳里改为 `window.location.href = url`，顶层导航不需要手势。
Capacitor 6 的 `decidePolicyFor` 看到主框架导航到的地址既不是 `capacitor://localhost`、也不在 `server.allowNavigation` 里，就会调 `UIApplication.open` 交给 Safari，并**取消**这次导航，游戏页面原地不动。
**因此绝不能把 `nivara.gamestao.com` 加进 `allowNavigation`**，否则 WebView 会把游戏本身导航走，回不来。
网页端仍用 `window.open` 开新标签。全部 5 处外链（EULA 门、同意弹窗、登录页、设置页 Help、订阅披露）都走这个函数。

这是纯 JS 改动，可以走 OTA。但 OTA 包要到**下次冷启动**才生效，审核员第一次打开跑的是内置包，所以提审必须出新二进制（build 14）。

### 10.4 四个非币商品的 product ID 两边对不上（会导致 2.1 拒审）

月卡 / 年卡 / 两个新手包走的是**同一个** `window.NWBilling.purchase()`，只是传的是商品键而不是档位 ID
（`client/src/app/nav/shop/iap.ts` 的 `doBuySubscription` / `doBuyStarter`）。但：

- Swift 侧 `productId(for:)` 无条件拼 `<bundle>.coins.<key>` → 会去问 App Store 要 `com.gamestao.nivara.coins.monthly_card`；
- 服务端 `resolveNonCoinProduct`（`server/commercial/src/iap/productResolve.ts`）认的是 `<bundle>.sub.monthly` / `.sub.year` / `.starter.draw` / `.starter.growth`。

结果：iOS 上这四个按钮点了必然 `invalid_product`；就算按错名字在 ASC 建了商品，收据也会在**扣款之后**解析不出商品。
已在 `AppDelegate.swift` 加映射表对齐服务端约定。**这四个商品 ASC 还没建**（§4.1 原先只列了 7 个消耗型），见 §12。

### 10.5 回归测试

[`client/test/nativePaymentIsolation.test.ts`](../../client/test/nativePaymentIsolation.test.ts)（18 例），按上面四条一一对应：

- 假的是 `@capacitor/core` 边界（不是 `nativeShell` 本身），所以 `nativeShell.ts` 自己也被覆盖；
- 读**真的** `webpack.config.js` 断言 mobile 的 CopyPlugin 不含那六个页面、web 六个都在、图标两边都在、mobile 有 paddleCheckout 桩替换；
- 跨语言钉死 Swift 表和服务端表（正则各自抠出字典字面量后比对）——这是 §10.4 那种「两张表、两种语言、没有编译器管」的唯一防线。

`client/test/nativeBridges.test.ts`（桥的形状检查）留在原处只管「选哪个商店」，头注释已改指向本文件。

另有两项同源的钉子（2026-09-03 补）：`legalUrl` 已导出并**按返回值**测（原先只拿正则匹配源码——而「链接点了没反应」正是它要防的失败，
不该只测文本长相）；Paddle 桩与真类的方法面对钉（webpack 换的桩，tsc 只看得见真类，一边加方法另一边不加会编译全绿、
iOS 上玩家点购买时才 `not a function`）。

**广告/隐私口径的门禁**：[`client/test/adsPrivacyPosture.test.ts`](../../client/test/adsPrivacyPosture.test.ts)（7 例）把
`Info.plist`、`AppDelegate.swift` 的广告路径、`store-assets-checklist.md §1.4`、三语隐私政策钉成同一个故事。
ATT 那处矛盾能活六周，正是因为四处分别正确、没人一眼看全，而且**任何运行时测试都看不见**（App 两种情况都跑得好好的）。
产品口径若改回个性化广告，这个文件就是要同步翻转的清单。

### 10.6 键盘收起后页面没滚回来，大厅「所有按钮点了没反应」（2026-10-03）

> **⚠️ 同日晚更正**：本节修的滚动偏移是真问题，但不是「大厅点不动」的根因——build 15/16 修好它之后症状照旧。真正的根因见 §10.7。

**现象**：TestFlight build 14 新装，手动输入账号密码登录后进大厅，点什么都没反应；切后台再回来（WKWebView 重新加载）就好了。
桌面网页、无痕窗口都正常。

**证据**（analyticsvc `events`，UA 不带 `Safari/` = App 内 WKWebView，同一 `device_id`）：
登录那次会话 17:06:28 进 `LobbyScene`，到 17:07:04 切后台，**36 秒零条 `ui_click`**，`render_profile` 显示 `tickPerSec` 58——主线程没卡；
下一次会话是 token 自动登录（没弹过键盘），2 秒内 `lobby.campaign` 就点进去了。

**根因**：两件事叠在一起。
1. 隐藏的文本 `<input>`（[`domTextInput.ts`](../../client/src/platform/web/domTextInput.ts)）钉在页面底边。iOS 弹键盘时把**整页往上滚**，让它露在键盘上方；
   键盘收起后 WKWebView **不一定滚回来**（`html, body { overflow: hidden }` 挡不住这次滚动）。画布于是整体上移，底下露出一条和纸张同色的空带，肉眼几乎看不出来。
2. [`WebAdapter`](../../client/src/inputSystem/WebAdapter.ts) 直接用 `clientX/Y`（相对视口）换算设计坐标，假设画布左上角永远在视口原点。
   页面一滚，每次点击都偏离玩家看到的按钮整整一个滚动距离，落进空白处。

**修法**：
- `WebAdapter` 改成按画布自己的 `getBoundingClientRect()` 取局部坐标——画布在哪，点击就跟到哪（兜底，与滚动原因无关）；
- `domTextInput` 关闭时 `scrollTo(0, 0)`，键盘动画结束后（400 ms）再复位一次；若这时焦点已经移到另一个输入框（账号框→密码框）则跳过第二次，免得和新输入框需要的滚动打架。

**回归**：[`client/test/webAdapter.test.ts`](../../client/test/webAdapter.test.ts)——画布 `top:-336` 时点击仍落在画布上的正确位置（旧代码在这条上失败）。
桌面 Chrome 里给画布加 `top:-150px` 复现了手机上的画面（顶部被截、底部空带），修复后点画面上的「战役」能正常进入。
**真机复核没做**：要出 build 15 才能验——这是 web 层改动，但 iOS 包实际上收不到 OTA（见 §11.7）。

> **为什么只在新装后出现**：只有走登录页手动输入的那一次会弹键盘。老测试机一直是 token 自动登录，所以审核前没撞上——不是这周的改动引入的。

### 10.7 新装后首次登录，大厅约 80 秒点不动（2026-10-03，已修）

**现象**：build 14/15/16 新装后手动登录，进大厅后所有按钮没反应，等十几秒到一分半自己好了，不用重启。
同一安装第二次登录起再也复现不了。画面一直正常（`render_profile` 60 fps）。

**怎么查到的**：临时在 build 17 里埋了逐层探针（window 捕获 → `InputManager` → 大厅路由，事件 `input_probe`，查完已删）。
卡死窗口里每一次点击都完整走到了大厅的 `handleDown`，而且都带着 `consentLayer != null`——
**Apple 退款消耗数据同意卡（§4.1b）的状态还在，画面上却没有这张卡**。

**根因**：[`LobbySceneCore.rebuild()`](../../client/src/scenes/LobbyScene/core.ts) 用 `tearDownChildren` 拆掉整个容器重画，
同意卡 / 功能引导 / 赛季结算这三个弹层也一起被销毁，但 `consentLayer` / `guideLayer` 字段没清（`settlementLayer` 清了，等于把结算弹层悄悄丢了）。
同意卡的规则是「只有两个按钮能关，其它点击一律吞掉」，于是玩家面对一个看不见的弹层，点哪都没反应，
直到恰好点中某个看不见的按钮——这就是时长每次都不一样的原因（这一次也就等于替玩家随手作答了）。

**为什么只在新装后的首次登录出现**：同意卡只问付过钱的 iOS 玩家一次，「问过了」记在本地存储里，删 App 就清掉；
而进大厅后马上会有一次 `rebuild()`（标签页图标贴图加载完、从服务器采用存档都会触发），正好把刚弹出的卡拆掉。
web 和新号都不弹这张卡，所以一直只有这台测试机能复现。

**修法**：`rebuild()` 拆之前先把三个弹层从容器里摘下来，重画完再按原顺序加回最上层，字段保持不变。
回归：[`client/test/render/lobbyRebuildTeardown.test.ts`](../../client/test/render/lobbyRebuildTeardown.test.ts)（旧代码会把三个弹层一起销毁，这条在旧代码上失败）。

**排查中顺带的发现**：
- §10.6 的滚动偏移和这里无关（见上面的更正）；「顶号」和通知权限弹框也都排除了。
- `ota.gamestao.com`（R2）此前**没配 CORS**，WKWebView（源 `capacitor://localhost`）读 manifest 被拦，`ota.ts` 静默吞掉——OTA 从上线起就没在真机上生效过。
  2026-10-03 给 R2 加了 CORS 规则（允许 `capacitor://localhost` 的 GET/HEAD）后立刻生效，详见 §11.7。

### 10.8 §10.7 修复后的真机复核 + 同意卡中文不换行（2026-10-04）

**复核**（新装、手动登录，analyticsvc `events` + metaserver 访问日志对时间线）：
进大厅 09:41:50.3 → 同意卡回答（`POST /iap/apple/consumption-consent`）09:42:01.6 → 第一次 `ui_click`（`lobby.cards`，即「养成」）09:42:02.5，
之后十几次点击全部即时生效。**大厅没有再卡死**：那约 11 秒是同意卡在屏上的时间——卡是模态的，卡外的点击按设计吞掉（§10.7 的回归测试钉着这一点），
所以「先点了养成、卡了几秒」其实是点在了卡外。唯一的真卡顿是进大厅时一帧 391 ms（`rndMaxSh` 336 = Metal 着色器冷编译），不到半秒。

**同意卡中文正文不换行**：Pixi 的 `wordWrap` 只在空格处断行，中文整段被当成一个「词」，画成一行横穿卡片。
只加 `breakWords` 不够——Pixi 碰到放不下的「词」会先把当前行冲掉再断字，`向 Apple 申请退款，Apple 会…` 这种中英混排就成了参差不齐的半空行；
另外卡片高度是写死的，竖屏手机上正文一折行就压到按钮上，德语标题和「Nicht erlauben」也溢出。
**修法**：起初在 `pixiText.ts` 写了专用断行函数；同日改为全局方案——替换 Pixi 的分词器，所有 `wordWrap` 文本一起修好，见 [UI_DESIGN_LOG_2026-10 §74](UI_DESIGN_LOG_2026-10.md)。
大厅的同意卡和功能引导卡改成「卡片高度随正文增长」，标题与按钮文字用 `txtFit` 收进宽度。
回归：[`lobbyConsentCard.ui.ts`](../../client/test/ui/lobbyConsentCard.ui.ts) 按去掉空白后的文字找正文。真浏览器里中/英/德 × 竖屏 390×844 + 横屏都看过。

## 11. OTA 热更新（Capgo 自托管，路线 B）

> 目标：改 JS / web 资源（战斗逻辑、UI、数值、美术）后，玩家**下次冷启动即自动拿到新版**，无需过 App Store 审核；同时保留本地包做离线兜底。**只能热更 web 层**——任何原生改动（新增 Capacitor 插件、`Info.plist`、`AppDelegate.swift` 的 IAP 桥、图标/启动图、**`capacitor.config.ts` 里的 `ios.*`**，逐条见 §5.1）仍必须走 §5 的二进制发布。

### 11.0 合规边界（先读，别踩线）

- 依据 **App Review Guideline 3.3.1**：解释型代码（JS）可远程更新，但**不得改变 App 的主要用途、不得新增需重新审核的功能**。热更只用于修 bug / 调平衡 / 换资源 / 迭代已审核过的玩法，OK。
- **严禁**通过 OTA 引入站外支付入口或绕过 Apple IAP 的充值路径（违反 3.1.1，可下架）。充值必须始终走 `window.NWBilling` → Apple（§6）。
- OTA 包 = `build:mobile` 产物（mobile 入口，Apple IAP、无 Paddle/web-only 逻辑），**不是** `a.gamestao.com` 上的 web 包。两者后端都烘焙到 `api.gamestao.com`，但入口与支付分支不同，别混用。

### 11.1 架构

```
玩家冷启动
  └─ WKWebView 加载「当前生效 bundle」(首装=App 内置本地包；之后=Capgo 下载的最新包)
       └─ mobile.ts 启动后 void checkOtaUpdate() (src/platform/ota.ts):
            1) CapacitorUpdater.notifyAppReady()   ← 必须, 否则 Capgo 判本包启动失败, 自动回滚上一版
            2) 拉 https://ota.gamestao.com/manifest.json
            3) 比对 manifest.version 与「当前运行 JS 里烘焙的 __NW_BUILD_VERSION__」
               (不是 Capgo 的 current().bundle.version——那对内置包返回 'builtin', 丢失真实版本;
                运行中的 JS 无论内置还是 OTA 包都带自己的 __NW_BUILD_VERSION__, 是最准的当前版本)
               且 manifest.minNativeVersion ≤ 本壳原生版本 current().native
            4) 若有更新 → 后台 download({url, version, checksum}) → next({id}) 排到下次冷启动生效
```

- **兜底与回滚**：Capgo 内置。下载校验失败、或新包启动后没调 `notifyAppReady()` → 自动回滚，不会把用户卡在坏版本。
- **生效时机**：用 `next()` 而非 `set()`——排到下次冷启动生效，**不当场重载**（不打断对局）。
- **健壮性**：`checkOtaUpdate()` 全程 try/catch + 8s 超时，dev 包（`__NW_BUILD_VERSION__==='0.0.0'`）与非原生环境（无插件）直接 no-op；任何失败静默留在当前包，网络差也不白屏。

### 11.2 客户端接入（已实现）

1. 依赖：`client/package.json` 已加 `@capgo/capacitor-updater ^6.0.0`（配 Capacitor 6）。装后需 `cap sync ios`（CI 的 `release-ios.yml` 已含 `cap sync`，会自动装原生插件）。
2. `capacitor.config.ts`：保持 `webDir: 'dist'`（本地包仍是首装兜底），**不设** `server.url`（那是路线 A）；已加手动模式插件配置：
   ```ts
   plugins: {
     CapacitorUpdater: { autoUpdate: false, resetWhenUpdate: true, autoDeletePrevious: true, autoDeleteFailed: true },
   },
   ```
   `autoDeletePrevious`/`autoDeleteFailed` 本是插件 v6 自身默认值（均为 `true`），2026-07-29 客户端资源管理审计核实后**显式**写出，防止未来 `@capgo/capacitor-updater` 大版本升级悄悄改默认值、导致旧 OTA 包在设备本地无限累积（审计初稿曾误读插件 README 示例配置块里的 `false` 为默认值，已用 `node_modules/@capgo/capacitor-updater` 的 `definitions.d.ts`/README 默认值表核实更正）。
3. OTA 逻辑在 [`src/platform/ota.ts`](../../client/src/platform/ota.ts) 的 `checkOtaUpdate()`，由 [`src/entries/mobile.ts`](../../client/src/entries/mobile.ts) 在 `startApp` 后 `void checkOtaUpdate()` 触发：`notifyAppReady()` → 拉 manifest → 版本 + `minNativeVersion` 比对 → `download()` → `next({id})`。
4. **首个带插件的壳必须先走一次 App Store 发布**（§5）——OTA 无法给自己引导安装。此后纯 JS 改动才能走 OTA。

### 11.3 版本号与产物

- 沿用 `NW_BUILD_VERSION`（`webpack.config.js` 注入 `__NW_BUILD_VERSION__`）。`ota.ts` 拿 manifest 的 `version` 和**正在跑的包**烘进去的这个值比（`isNewer`，逐段数字比较，缺的段当 0）；值为 `0.0.0` 时视为 dev 包，整个 OTA 检查跳过。
- **壳和 OTA 共用一条版本线**（2026-10-03 定，见 §11.7）：

  | 产物 | 版本 | 由谁烘 | 例 |
  |---|---|---|---|
  | 壳内置包 | `<MARKETING_VERSION>.<build>` | `release-ios.yml`；`<build>` = `github.run_number`，也就是 `agvtool` 写进 `CFBundleVersion` 的那个号 | build 15 → `1.0.15` |
  | OTA 包 | `<最新壳版本>.<n>` | `ota-publish.yml`，tag `ota-v<version>` 或手动输入 | `1.0.15.1`、`1.0.15.2` |

  由此：OTA 一定比它所基于的壳（以及更老的壳）新，会被拉；而**下一个壳**（`1.0.16`）一定比任何为旧壳出的 OTA（`1.0.15.x`）新，不会被「更新」回更旧的 web 层。
  Capgo 6.50 的 `resetWhenUpdate` 按 `CFBundleVersion` 判断原生升级（每个新 build 都会丢掉已下载的 OTA、回到内置包），再配合这条版本线，就不会出现新壳又去下旧包的情况。
- **两条流水线各自的护栏**：
  - `release-ios.yml` 的「Resolve builtin bundle version」步骤要求 `MARKETING_VERSION` 在 pbxproj 里只有**一个 `X.Y`** 值；如果线上 manifest 版本 ≥ 本次内置版本，就直接失败，否则新壳首启会降级。
  - `ota-publish.yml` 的「Resolve version」步骤要求：
    - 版本必须是**四段数字**；
    - 前三段**恰好等于**最新一次成功的 `release-ios.yml`（`gh run list` 查 run number）对应的壳版本；
    - 版本必须**严格大于**线上 manifest。
  - 单测 [`client/test/iosBuildVersion.test.ts`](../../client/test/iosBuildVersion.test.ts) 读两份 workflow 文本，断言两边都设了 `NW_BUILD_VERSION`、版本方案和这些护栏都还在，同时用 `isNewer` 验证排序假设。
- `MARKETING_VERSION`（`CFBundleShortVersionString`，目前 `1.0`）只在 App Store 换大版本时改，**保持两段**。改成 `1.1` 后，新壳 `1.1.N` 自然高于一切 `1.0.*`。`minNativeVersion` 比的是这个两段值（`isNewer('1.0.0','1.0')` 为 false，所以 `MIN_NATIVE: 1.0.0` 放行 `1.0` 壳）。
- OTA bundle = `build:mobile` 的 `client/dist` 整目录打成 zip。
- `checksum`：manifest 里可选字段。**首版先不带**——Capgo 各大版本校验算法不同（v5 CRC32、v6 起 sha256），填错会让所有下载被拒、更新彻底卡死。上线跑通后，确认当前插件版本的算法再补，属硬化项而非阻塞项。

### 11.4 托管（Cloudflare R2，自定义域 `ota.gamestao.com`）

zip 包适合走 CDN 边缘缓存分发，而 Workers 静态资源不适合堆积多版本 zip，故用 **R2 桶 + 自定义域**（单层子域，被免费 `*.gamestao.com` 通配证书覆盖）：

| URL | 内容 |
|---|---|
| `https://ota.gamestao.com/manifest.json` | `{ "version": "1.0.15.1", "url": "https://ota.gamestao.com/1.0.15.1.zip", "minNativeVersion": "1.0.0" }`；**no-cache**（上传时 `--cache-control`） |
| `https://ota.gamestao.com/<version>.zip` | 对应版本 `dist` 打包；版本化文件名，**可长缓存** |

一次性设置（Cloudflare 后台）：建 R2 桶（默认名 `nivara-ota`）→ 桶 Settings 绑定自定义域 `ota.gamestao.com`（自动建 DNS + 边缘证书）→ 建一个有该桶写权限的 API Token。

> `minNativeVersion` 是关键闸门：当某次 web 改动依赖了新的原生能力时，把它抬到「含该能力的壳版本」（改 `ota-publish.yml` 的 `MIN_NATIVE`），老壳就不会误拉到跑不起来的包，直到用户从 App Store 升级原生壳。

### 11.5 发布流程（两条独立管线）

| 场景 | 触发 | 管线 | 是否过审 |
|---|---|---|---|
| **原生二进制**（新插件 / Info.plist / IAP 桥 / 图标 / 首个 OTA 壳） | tag `ios-v*` | `release-ios.yml`（§5，macOS runner） | 是 |
| **OTA 热更**（纯 JS/资源迭代） | tag `ota-v*`（或手动 workflow_dispatch 填版本） | [`ota-publish.yml`](../../.github/workflows/ota-publish.yml)：`build:mobile`（烘焙版本）→ zip → `wrangler r2 object put` 传 zip，再传 manifest（**顺序：先 zip 后 manifest**，避免 manifest 指向尚未上传的包） | **否** |

OTA 管线**不需要 macOS runner**（无原生编译），`ubuntu-latest` 即可，几十秒完成。需 repo secrets `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`。发 OTA 前务必确认改动**不含**任何原生依赖，否则老壳会拿到跑不起来的包（靠 `minNativeVersion` 兜底，但仍应人工确认）。

### 11.6 落地待办

**已完成（本分支代码）**
- [x] `client/package.json` 加 `@capgo/capacitor-updater ^6.0.0`
- [x] `capacitor.config.ts` 加 `plugins.CapacitorUpdater`（手动模式）
- [x] 新建 `src/platform/ota.ts`（`notifyAppReady` / 拉 manifest / 版本 + `minNativeVersion` 比对 / `download` / `next`）+ `mobile.ts` 接入
- [x] 新建 `.github/workflows/ota-publish.yml`（tag `ota-v*` → build:mobile → zip → R2）

**待你操作（基础设施 / 发布）**
- [x] Cloudflare 建 R2 桶 `nivara-ota` + 绑自定义域 `ota.gamestao.com` + 建写权限 API Token（**2026-07-21 确认**：`ota-publish.yml` 跑通，实际发布 1.0.1，manifest + zip 均可公网访问；bucket 已加 180 天对象过期规则）
- [x] repo secrets 加 `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`
- [ ] 合并本分支后，`cap sync ios` 确认插件进原生工程；首个带插件的壳走一次 §5 二进制发布（`ios-v*`）
- [ ] 真机验证 `notifyAppReady` 生效、无回滚误触
- [ ] 端到端演练：发一个 `ota-v` 小改动 → 真机冷启动两次 → 确认自动更新到新版；断网启动 → 确认落回当前包不白屏
- [ ] （硬化）确认插件 checksum 算法后，给 `ota-publish.yml` 的 manifest 补 `checksum` 字段

> **⚠️ Apple 在本次上传里给了一条带期限的警告（编号 90068）**：
> `MinimumOSVersion too low. This app has a MinimumOSVersion of 13.0. Starting in Spring 2027, all iOS
> apps must have a MinimumOSVersion of 15.0 or later in order to be uploaded to App Store Connect or
> submitted for distribution.`
>
> 即：把部署目标抬到 **iOS 15 不再只是 StoreKit 2 的前提（§6 B 批），而是 2027 年春季起的**
> **硬性上传要求**。两件事合成一件做，且有了截止日期。

### 11.7 build 11–14 收不到 OTA（2026-10-03 发现并修复）

**现象**：`release-ios.yml` 的 `build:mobile` 步骤当时**没有设 `NW_BUILD_VERSION`**，所以 App 内置包里的 `__NW_BUILD_VERSION__` 是 `'0.0.0'`。analyticsvc 里 build 14 的事件 `game_version=0.0.0` 可以证明。
`checkOtaUpdate()` 第一行就把 `0.0.0` 当 dev 包直接 return，连 `notifyAppReady()` 都不调。也就是说 **build 11–14 都不会去拉 manifest**。

**修复**：采用 §11.3 的版本线，`release-ios.yml` 现在烘 `<MARKETING_VERSION>.<run_number>`，并加了单测门禁。

**这些老壳收不到修复**：它们的内置包里写死了 `0.0.0`，只能靠用户装新 build。**从 build 15 起**，OTA 才真正生效。

**附带影响**：
- `crashSentinel` 同样跳过 `0.0.0`，所以 iOS 崩溃上报从 build 15 起才会出现；
- analytics 的 `game_version` 从 build 15 起才有意义。

**R2 上的旧 manifest 不用动**：它还停在 2026-08-02 的 `1.0.2`（八月的老包）。版本线里 `1.0.2 < 1.0.15`，build 15 不会被它降级。
下次真要发 OTA 时，按 §11.3 用 `1.0.<最新 build>.1`，它会自然把旧 manifest 盖掉。

**首次真机演练**（§11.6 那三项未勾的验证）要等 build 15 上了 TestFlight 再做。

**第二道坎：R2 没配 CORS（2026-10-03 晚发现并修复）**。版本修好后 build 15/16 仍然收不到 OTA：WKWebView 的页面源是 `capacitor://localhost`，
读 `ota.gamestao.com/manifest.json` 是跨域请求，而 R2 桶没有 CORS 规则，请求被拦，`ota.ts` 的 catch 把它当「这次不更新」静默吞掉。
在 Cloudflare R2 的桶设置里加了 CORS 规则：`AllowedOrigins: ["capacitor://localhost"]`，`AllowedMethods: ["GET","HEAD"]`。
验证：`curl -sI -H 'Origin: capacitor://localhost' https://ota.gamestao.com/manifest.json` 要带 `access-control-allow-origin`。
加上后 OTA `1.0.16.1` 当场在真机上下载、下次冷启动生效。**换桶或换域名时这条规则要跟着带过去**，否则 OTA 会再次静默失效。

## 12. 待办 checklist

- [x] **build 12 拒审（3.1.1 兑换码 + 1.2 UGC）的返工**（2026-09-29，§9.2 / §9.3）：**2026-10-04 以 build 19 重新提交，
      Waiting for Review**。录屏 `https://nivara.gamestao.com/review/app-review-build19.mp4`（随官网部署，
      `/review/*` 走 Worker 支持 Range，Safari 才能播），回复见 [`APP_REVIEW_REPLY_BUILD13.md`](APP_REVIEW_REPLY_BUILD13.md)
- [ ] **build 19 拒审（2.1(a) Information Needed，2026-10-14）**：审核员在 iPad 上看到的好友 / 邮件 / 世界聊天 / 宗门全是空的，
      要求演示账号预置聊天与好友内容。**数据问题，不换包**：加第二审核账号 `appstore.review2@gamestao.com` +
      幂等种子脚本 `server/scripts/seedAppReviewAccounts.mjs`（好友、私聊、家族 + 公告 + 群聊、宗门 + 群聊、世界聊天、邮件），
      Notes 加 `DEMO ACCOUNTS` 段，见 `store-assets-checklist.md §1.2b`「第二审核账号 + 社交数据种子」。
      顺手修了截图里看到的 Sect 页底栏少了 Sect 自己那格（`socialTabRail.ts`，SOCIAL_DESIGN.md 已记）。
      review2 与主号同口令，脚本首跑自动注册。**2026-10-18 数据已灌完、Notes 已改、build 19 已重新提交（不换包），等审核**。聊天/邮件 TTL 同日起统一 30 天（PR #187），种子数据约 11-17 过期，审核拖过那天就先重跑脚本。
      重新提交的坑：被拒版本保存 Notes 后「Resubmit to App Review」仍是灰的——要先到版本页点 **Update Review** 把 Rejected 版本放回提交，再回提交页 Resubmit；Resubmit 后旧消息线程关闭、没有回复入口，所以要对审核员说的话一律写进 Notes

- [x] Apple Developer：建 App ID（勾 IAP）+ ASC App 记录
- [x] 生成 Distribution 证书 `.p12` / App Store 描述文件 / ASC API Key `.p8`
- [x] 配齐 §3 的 9 个 GitHub Secrets（走仓库 CI 流水线推 `ios-v*` tag 构建，已验证可用）
- [x] 推 `ios-v1.0.0` 类似构建 → TestFlight 已发布，人工测试通过（**注**：此时 IAP 商品尚未建，充值→发币对账未覆盖，见下）
- [x] 支付渠道隔离审计 + 修复（§10，2026-09-03）
- [x] 定下付费点：**与 Paddle 逐一对齐，共 9 个**（§4.1 / §4.1b，2026-09-03）
- [x] 定下月卡/年卡形态：**自动续订订阅，同一订阅群组**，续期到账链路已实装（§4.1b）
- [x] ASC 建 9 个商品（5 消耗型 + 2 自动续订订阅 + 2 非消耗型）——**2026-09-04 建齐，状态「准备提交」**。
      **点击顺序见 §4.0**；先确认 Paid Apps 协议是 Active，否则商品与沙盒都不可用
- [x] ~~填 App 专用共享密钥~~ —— **作废（2026-09-07）**。`verifyReceipt` 已弃用，整条链路换成
      App Store Server API，共享密钥在新链路里没有任何用途。改成下面两项
- [x] **生成 In-App Purchase Key 并填进 VPS**（§4.0 第 5 步）—— **2026-09-07 完成**。key `5JQRWMNU2U`
      （ASC → 用户和访问 → **集成** → 左栏 **Keys** → **In-App Purchase**；Issuer ID 在该页顶部）。
      四个变量已进 `secrets/funny/prod.yaml` 并推到 VPS，`NW_APPLE_PASSWORD` 一并删除。
      容器内实测：base64 解出的 PEM 与源 `.p8` sha256 一致，Node `createPrivateKey` 认它是 EC 私钥
- [x] **在 ASC 配 App Store Server Notifications V2 的 URL**（§4.0 第 5b 步）—— **2026-09-07 完成**，
      生产与沙盒都指向 `https://api.gamestao.com/api/iap/apple/notifications`。
      期间踩过一次：先填的是**漏掉 `/api` 的裸路径**，被 Caddy 兜底规则接走回 200，Apple 会当成投递成功
      并且不再重投 —— 通知全部静默丢失，且没有任何报错可看。已改正并 curl 复验：
      `{}` → 400 `missing signedPayload`，`{"signedPayload":"not.a.jws"}` → 200 `unverified`
- [x] VPS commercial 设 `NW_IAP_BUNDLE=com.gamestao.nivara`（2026-09-04，且已补上 compose 透传——
      在那之前 `.env` 里的凭据根本进不了容器，见 §4.2 的告警）
- [x] 美术：iPhone 6.7"/6.5" + iPad 12.9" 截图（2026-08-18 出齐，`art/store/en/`，英文一套；德/中文换 locale 重跑即可）
- [x] **ATT 与隐私标签的矛盾已解**（2026-09-03，选「不跟踪」）：AdMob 改为只请求非个性化广告（`npa=1`），
      删掉 ATT 请求与 `NSUserTrackingUsageDescription`；`SKAdNetworkItems` 保留（按 Apple 自己的口径不算 tracking）。
      隐私标签照 `store-assets-checklist.md §1.4` 原样填「Data Used to Track You：无」
- [x] **隐私政策/条款/退款政策补 Apple 支付口径**（2026-09-03）：`privacy.html §3` 分列 web(Paddle) 与 iOS(Apple)、
      §4 加 AdMob 非个性化一行；`terms.html §3` 点明两个渠道的销售主体；`refunds.html` 新增 §0
      「App Store 买的找 Apple 退」。三语 `design/product/legal/privacy-policy.*.md` 的 §6.3 与广告 SDK 行同步改
- [x] **设置页补法律条款入口**（2026-09-04）：`SettingsScene` 右列新增「法律条款」两条链接（隐私政策 / 用户协议），
      走 `legalUrl()` 与同意弹窗同源。此前 App 内唯一的入口在首启同意弹窗，**只出现一次**——
      审核员的设备上早已同意过，等于点不到隐私政策（5.1.1(i)）。门禁 `client/test/ui/settingsLegalLinks.ui.ts`（9 例）
- [ ] **出一个带 `ios.contentInset:'never'` 的新包，并在 iPhone 13 上验收安全区**（2026-09-10 起挂着）。
      代码已合，但这条烧在原生配置里 —— 旧 TestFlight 包里仍是 `'always'`，竖屏顶部标题栏压状态栏、
      底部空 ~81pt 的问题在旧包上不会变。
      **构建那半边已做完（2026-09-10）**：run `34483601869`（手动 dispatch，head `be8ec4ea8`，4分22秒,
      `UPLOAD SUCCEEDED`，**CFBundleVersion=9**，IPA 36.5 MB；pod 仍是 `Google-Mobile-Ads-SDK 13.9.0` +
      `CapgoCapacitorUpdater 6.50.1`，与 committed lock 一致）。**剩下的是真机验收**：等 ASC 处理完进
      TestFlight，装 build 9，按 §5.1 看设置页底部两行读数（判定词 `env-reported`、`inner` = 390x844、
      `env` = 47/0/34/0）。没在设备上看过就不算完，`'never'` 本身在本机无法验证
- [ ] 填 App 描述（三语）——文案已备齐（`store-assets-checklist §0.1` 短描述 + §0.1b 长描述），
      直接复制进 ASC 即可。⚠️ **英文副标题用 `Turn-based notebook strategy`**（§0.1 原稿
      `Turn-based strategy in a notebook` 是 33 字符，超 30 上限）
      ⚠️ **2026-09-24 更正**：ASC 只有 **English (U.S.)** 一份本地化，App Store 只用英文。build 11 被 3.1.2 拒
      后，英文 Description 已在 ASC 改好并保存（加订阅段 + Apple 标准 EULA 链接 + 隐私政策，去掉段内硬换行），
      线上原文见 `store-assets-checklist §0.1b`。本条剩下的只是中文/德文本地化要不要加（非必需）
- [x] **隐私标签** —— 2026-09-08 首发 6 个数据类型，**2026-09-23 补齐 `Purchases → Purchase History`
      与 `User Content → Other User Content` 两个真实收集项**，现共 8 项全部发布（代码依据与用途见
      [`store-assets-checklist §1.4b`](../product/release/store-assets-checklist.md)）。
      Privacy Policy URL 当天补填（发布时是空的，而它是必填项）
- [x] **填年龄分级问卷**（Apple 自有问卷）—— **2026-09-08 填完，算出 13+**，Override 留
      `Not Applicable`、Age Suitability URL 留空（理由见 store-assets §1.3）。答案已定在
      [`store-assets-checklist §1.3`](../product/release/store-assets-checklist.md)：模拟赌博/随机付费道具
      （gacha）=是、用户互动+不受限网络访问=是，预期落 **12+**。
      **本条此前在这张 checklist 里没有行**，只记在 store-assets §6 的汇总表里（2026-09-08 补）
- [x] **原生层拿 Xcode 编译一次** —— **2026-09-07 完成**（run #4，6分10秒，从 `main` 手动触发）。
      自 2026-07-21 以来第一次成功构建：**那两个从未验证过的原生件都真的编译了**
      （`Google-Mobile-Ads-SDK` 与 `CapgoCapacitorUpdater` 均出现在 Xcode 的编译产物里），AdMob 桥那些
      照新命名盲写的 Swift API 没有对不上。IPA 39 MB 已 `UPLOAD SUCCEEDED` 传到 ASC，CFBundleVersion=4。
      **这也解开了 §6 B 批的前置门槛**：现在有一个已知能编译的基线了。
- [x] **从 `main` 出一个带 StoreKit 2 的上传型构建** —— **2026-09-08 完成**
      （run `34201608554`，head `e2e307e45`，6分00秒，`UPLOAD SUCCEEDED`，**CFBundleVersion=7**，IPA 36.5 MB；
      pod 解析为 `Google-Mobile-Ads-SDK 13.9.0` + `CapgoCapacitorUpdater 6.50.1`，与 committed lock 一致）。
      **顺带确认了 iOS 15 那次抬升的效果**：本次上传**没有再出现警告 90068**，Apple 的 2027 春季死线已解除。**为什么这是独立一条**：`release-ios.yml` 的三次 2026-09-07 成功构建里，
      两次上传的都是 B 批**之前**的代码（CFBundleVersion=4），唯一带 StoreKit 2 的那次是
      `destination: none` 的编译检查、没有上传——而 B 批直到 2026-09-08 的 PR #129 才进 `main`。
      所以在这次构建处理完之前，TestFlight 上不存在任何可用于沙盒验证的二进制。
      顺带满足 §11.6 的「首个带 Capgo 插件的壳走一次二进制发布」。
      ⚠️ 历史上从没打过 `ios-v*` tag（`git tag -l 'ios-v*'` 为空），一直是手动 dispatch
- [x] **在 ASC 补建 `com.gamestao.nivara.coins.t099`（$0.99）与 `.coins.t199`（$1.99）两个消耗型商品**
      （2026-09-23 完成，见 §4.1 的更正）——两个商品随同其余 7 个 IAP/订阅一起随 App Version 1.0
      提交审核（13 items，2026-09-23，见下方「提交审核」条）
- [x] **部署 `NW_APPLE_PRE_RELEASE=true`（VPS `.env` + 重启 `server-commercial-1`）**——解除首发前
      App Store Server API Production host 恒定 401 挡住沙盒发币的问题（见上方 2026-09-23 更正段）。
      **2026-09-24 才真正上线**：PR #148 合并后变量一直没进 `.env`，build 12 测试 $4.99 付款成功不到账
      （commercial 空消息 `internal request failed url=/internal/recharge/verify:`、meta `POST /iap/verify -> 400`）。
      已写进凭据库 `secrets/funny/prod.yaml` → `push-env.py` 推上 VPS → 重建 commercial，容器内 `printenv` 核过；
      未 finish 的那笔交易重开 App 后由 `Transaction.unfinished` 补发成功。
      **App 首次 Ready for Sale 后必须删掉这个变量**并重启，否则会掩盖上线后的真实鉴权故障
- [ ] TestFlight 沙盒账号走通一次充值→发币对账（2026-09-24 build 12：充值已走通、到账正常；逐档全买一遍待补；依赖上面的构建 + IAP 商品 + 上面这个 401 回退修复），
      七个币档 + 四个非币商品各买一次。
      **这也是 §4.2b 那个 sandbox 验签回退修复（`13ba7b325`）的第一次真交易验证**——它此前只用
      Apple 的 TEST 通知验过，没有任何一笔真沙盒购买走过那条分支
- [ ] **沙盒验一次自动续订**（§4.1b）：沙盒订阅按加速时钟续期（1 个月 ≈ 5 分钟），买月卡 → 杀进程 →
      等一次续期 → 冷启动 → 确认 `subscriptionExpiry` 又往后 30 天且金币 +600；再冷启动一次确认**不重复发**。
      这是整条链路里唯一没法在本机验的部分
- [x] **发版前把当日分支合进 `main`**：支付隔离、自动续订、非个性化广告、设置页法律入口已随
      `04.09.2026` 分支经 PR #126 合入 `main`（2026-09-07 核：`git merge-base --is-ancestor` 确认）。
      下一个 `ios-v*` tag 打在 `main` 上即可带上这些提交
- [x] **§6 B 批：客户端换 StoreKit 2** —— **2026-09-07 完成**（ADR-082）：部署目标 13.0 → **15.0**
      （两处，`client/test/iosStoreKit2.test.ts` 钉住；顺带关掉 Apple 的 2027 春季死线），
      `NWBridgeViewController` 换 StoreKit 2，`Transaction.updates` + `Transaction.unfinished` 两条流
      都消费并**先报服务端再 finish**，`appAccountToken` 随 `/bootstrap` 下发并成为通知的首选路由键，
      消耗数据同意做成大厅两按钮卡片（退款防御从此真的会发）。
      ⚠️ **Swift 只有 CI 能判定**：`release-ios.yml` 手动跑、`destination: none`（只编译不上传）——**2026-09-07 run #6 全绿**（`Build IPA` success、`Upload to App Store Connect` skipped），即 StoreKit 2 的 Swift 真的能编译，iOS 15 也过了 `pod install` 的一致性断言
- [x] **`Podfile.lock` 已随 iOS 15 的平台改动刷新** —— 2026-09-07：改 `platform :ios` 会让 committed
      lock 的 `PODFILE CHECKSUM` 失效（本机 Windows 解不了 pod，算不出新值）。从那次编译检查构建的
      artifact 取回（`gh run download <id> -n Podfile.lock`）后**只有 checksum 一行变**，pod 版本一个没动
- [x] **在生产建审核用 demo 账号并灌进度**（2026-09-08 完成）——`appstore.review@gamestao.com`
      （`accountId f100cdee-…a920`、`publicId 104496720`）：走公开 `/api/auth/register` 注册，
      `save.progress.cleared` 灌成 `ch1_lv1..lv10` + 各 3 星（大世界的软门），**金币故意留 0**
      （沙盒真买才是 3.1.1 要的那次实测；手改余额会被 commercial 账本对账清零）。
      **PvP 卡组不用灌**——`PVP_BASE_CARDS` 那 10 张对所有 elo 开放且正好等于 `PVP_DECK_SIZE`，
      解锁档从 elo 1500 才开始；战斗卡和 `cardInv` 的英雄卡是两套东西。
      口令不进仓库。账号信息、灌了什么、怎么复核见
      [`store-assets-checklist §1.2b`](../product/release/store-assets-checklist.md)
- [x] **支持 URL / 营销 URL 各建一页**（2026-09-08）——`/support` + `/about`（`client/public/web/`），
      零购买面，门禁 `client/test/nativePaymentIsolation.test.ts`。此前支持 URL 只能拿隐私政策页顶着
- [x] **提交审核**（**2026-09-23 完成**）——App Version 1.0（build CFBundleVersion=11，run `35864608992`，
      head `2fd328b47`）+ 全部 12 个 IAP/订阅商品，共 13 items 一次性提交，状态 Waiting for Review
- [ ] **2026-09-24 被拒（3.1.2，自动预检）**：Year Card / Monthly Card 订阅，App Description 里没有 EULA 链接。
      修了两半（§9 的 3.1.2 条）：① ASC 英文 Description 已改（Apple 标准 EULA + 隐私政策 + 订阅说明）；
      ② App 内购买前的订阅说明框（§9.1，含 Swift `products()` 取本地化价格）——**原生改动，要出 build 12**。
      剩：跑 `release-ios.yml` 出 build 12 → ASC 版本页换成 build 12 → **Update Review** 重新提交

> **2026-09-07 第二轮（B 批）新增的验证缺口**，别当成已保障：
> ① **Swift 在本机既不能编译也没有单元测试**。`client/test/iosStoreKit2.test.ts` 是**读文本的门禁**
> （部署目标两处一致、没有 StoreKit 1 调用残留、两条流都消费、`.finish()` 全文件只有一处、
> JS 桥暴露 `pending`/`finish`），它能挡住命名漂移和「改了一处忘了另一处」，**挡不住编译错误**。
> ② `appAccountToken` 与 `finish()` 的真实行为**只有真机沙盒能验**：本机没有 StoreKit 环境，
> `Transaction.updates` 到底吐多少条历史交易也只能在真机上量。
> ③ 大厅同意卡片的**布局只在桌面浏览器视口下看过**（iOS 壳里跑不到，因为它要 `NWBilling` 桥在场）。

> **2026-09-04 复核**：以上未打勾项逐条用代码/CI 核过。三项曾经挂着的合规硬门其实早已实现，已在
> [`store-assets-checklist.md §1.5`](../product/release/store-assets-checklist.md) 划掉（删除账号入口、
> 抽卡概率公示页、隐私政策 Apple 口径）；第四项「隐私政策 URL 可点」当天补上了**设置页**的法律条款入口
> ——在此之前 App 内唯一的隐私政策链接在首启同意弹窗里，**而它一辈子只出现一次**，审核员的设备上早已同意过。
> iOS CI 最后一次成功构建是 **2026-07-21 09:59Z**（`gh run list --workflow=release-ios.yml`），
> 而 AdMob 桥是同日 10:30 合入的——**「原生层没编译过」这条不是猜测，是两个时间戳的差**。
