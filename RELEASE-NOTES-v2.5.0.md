# 天光 v2.5.0 —— 桌宠总开关：收起后就真的不在了

一版只做一件事：给桌宠一个**用户可见、随时可逆**的开关。

之前关掉桌宠只有一条路——壁纸面板 →「⑦ 工程」→ 模块开关里那一行诊断条目，而且关掉之后
常驻层还在跑（60 秒思考循环、主动说话、职责提醒都可能继续），跨窗口也不同步（A 窗口收起，
B 窗口要刷新才跟着关）。这一版把开关做成正式功能：两个入口、关闭 = 卸载、关闭后完全安静、
数据一个字节都不清。

## 1. 用户看到什么

- **壁纸面板 →「高级」→ 新增「桌宠」分区**（`✦`，在 ①–⑥ 之后、⑦ 工程之前；不占用 ⑦/⑧ 的工程区编号；
  面板默认的「选壁纸」简易视图刻意只留壁纸库，所有调整分区都在高级里，本分区与 ⑦ 工程同一条规则）：
  - 开关按钮「显示桌宠 · 开/关」，双向可用，`aria-pressed` 跟着翻；
  - 分区标题右侧的状态值：**显示中 / 已收起**；
  - 文案随状态切换：显示中「点击桌宠打开互动菜单；右键打开角色中枢」；已收起「不占内存、不发消息、
    不提醒。位置、心情、对话与授权都保留」+「按 Alt+W 或点击屏幕边缘的「天光」手柄可回到这里」。
- **桌宠互动菜单最后一项「收起桌宠」**：**二段确认**——第一次点只是把按钮换成「确认收起？」并加
  `data-tl-armed`（3 秒内有效，`later()` 计时器，读屏会播报「确认收起？」）；3 秒内再点一次才真的收起，
  超时/关菜单/切语言都会自动复位，不会误关。
- **收起瞬间**：不做告别气泡（气泡会随 DOM 一起卸载，看不到），也不弹面板；若键盘焦点在那个按钮上，
  焦点交给屏幕边缘的「天光」手柄（Alt+W 入口，可见时）否则回到 `<body>`；同时通过常驻层的共享
  live region 播报「已收起桌宠，Alt+W 可以再打开」。
- **回来**：面板「桌宠」分区开一下就行；桌宠回来只有一个（不是两个）。

## 2. 设计决策（照做，未偏离）

| # | 决策 | 实现 |
| --- | --- | --- |
| D1 | 单一真相源 | 只走 `moduleController.set("companion", on)`（即 `tianlight.modules`）。**没有**第二个「是否显示」存储键、**没有** `display:none`、**没有** body 属性假关闭；schema 仍是 **v6**，本轮不新增设置键 |
| D2 | 关闭 = 卸载 | 走模块运行时的 `disable()` → 复用 `installCompanion()` 返回的 disposer：DOM、指针/缩放监听、idleTimer、nearTimer、气泡/职责气泡计时器、i18n 订阅、聊天与历史浮层、形象视频、`globalThis.tianlightPetActions` / `tianlightPetChats` 全部一起走 |
| D3 | 两个入口 | 面板「桌宠」分区（主控，双向，关掉后唯一可靠的回入口）+ 菜单末项「收起桌宠」（快捷，二段确认） |
| D4 | 关闭后完全安静 | `petMindSafety()` 增 `companion-off`（`petMindTick` 与 `petMindThink("manual")` 两条路径都被挡）；`petMindStatus()` 把它作为可读 `skipReason` 暴露；`petMaybeProactive()` 在**审计之前**直接 `return false`（不写 `proactive-check`）；`lifeGate()` 返回 `{ allow:false, reason:"companion-off" }` 且不排队、不消耗预算。用户存的「自主思考已启用」偏好**不动**，只是被闸门挡住 |
| D5 | 数据全留 | disposer 里不清 `dsh-tianlight:cat:v1` / `tianlight.petChats.v1` / `tianlight.petMind.v1` / 权限 / 形象 |
| D6 | 不动地基 | `MODULE_DEFS` 里 `companion` 的 `switchable` 与数组顺序未改；未新增 `src/` 片段（`FRAGMENTS`/`REGIONS` 未动）；未碰 2.4.0 的 `tianlight.surfaces` / `58-legibility.js` / `presets/` / `tools/fixtures/` |

跨窗口（A1）：`src/12b-schema-sync.js` 的 settings runtime 在 `tianlight:settings` 事件上补了一条
`reconcileSettingsConsumers(["tianlight.modules"])`，所以另一个窗口收起后本窗口数秒内也收起。此前只有
启动与宿主导入两条路径会 reconcile，运行期事件只写回 localStorage、没对齐运行时。监听器与
`storage` 监听挂在同一个节点（`document.body`，body 缺失退化为 `window`）、由同一个 always-on effect
持有，disposer 里成对移除；对齐写入走 `settingsSuppressMirror`，所以 B 窗口不会把刚收到的值回推宿主。

## 3. 关闭后的行为契约

| 观察点 | 期望 | 断言位置 |
| --- | --- | --- |
| DOM | `[data-tl-cat]` = 0；`[data-tl-say]` / `[data-tl-catchat]` / `[data-tl-cathist]` / `[data-tl-catmenu]` / `[data-tl-duty]` = 0 | `screenshots/v2.5.0/pet-switch.json` |
| 模块 | `__dshTianlightInstance.modules().active` 不含 `companion`；`localStorage["tianlight.modules"].companion === false`；`body[data-tl-modules]` 不含 `companion` | 同上 |
| 全局 | `globalThis.tianlightPetActions` / `tianlightPetChats` 为 `undefined` | 同上（`globals`） |
| 思考 | `tianlightPetMind.status().skipReason === "companion-off"`；`thoughts().length` 不增长 | `tools/test.mjs` v2.5.0 用例 + lab |
| 审计 | `petMaybeProactive()` 关闭时早退，`audit() 里 proactive-check` 条数不增长 | `tools/test.mjs` v2.5.0 用例（`a refused proactive check writes no audit entry`） |
| 职责提醒 | 不弹气泡、不抛错、不消耗预算 | `tools/test.mjs`（`lifeGate` → `{allow:false,reason:"companion-off"}`） |
| 重开 | `[data-tl-cat]` = 1（不是 2）；位置/心情/对话/权限/形象与关闭前一致 | lab `pet-switch.json` 的 `pet-restored` |
| 刷新/重启 | 仍然关着（`tianlight.modules` 持久化） | lab 重载后仍为关 |

## 4. 验收（同一 lab，DSH 0.2.2-rc.5）

- 静态链：`npm run check` 全绿（build --check 44 片段 / test **189** / structure --strict / deps --check / audit / check-css / verify / i18n-audit）。
  i18n 新增 11 个键，zh=en=**1508**（基线 1497，zh/en 仍成对，en 无中文）。
- 回归：`node tools/dark-parity.mjs` 深色 token 零回归；2.4.0 的 12 张零差异抓图复跑仍然是 **0 差异**
  ——其中 9 张逐像素一致，3 张（`*‑mid-session` / `dark-dark-session`）的全部差异都落在右下角桌宠的随机
  台词气泡与 idle 动画上，排除该矩形后同样是 0 差异。**新增分区不改变任何既有画面**（它在高级视图里、默认折叠）。
- 控制台断言（关闭瞬间，浅/深/菜单三条路径各验一次）：`[data-tl-cat]`=0、5 个 `data-tl-*` 浮层合计 0、
  `modules().active` 不含 `companion`、`localStorage['tianlight.modules'].companion===false`、
  `body[data-tl-modules]` 不含 `companion`、`tianlightPetActions`/`tianlightPetChats` 为 `undefined`。
- 刷新后仍关：`pet-hidden-after-reload` —— 猫与浮层 0 个、模块与身体属性都不含 `companion`、0 插件错误。
  （`tianlightPetActions` / `tianlightPetChats` 在**刷新后**会由 40-companion.js 的工厂作用域重新发布：
  这两个 API 本来就在工厂作用域装好给角色中枢用、与桌宠模块无关；关闭瞬间它们是被 disposer 还原成
  undefined 的。）
- 二段确认：第一次点击 text=「确认收起？」、`data-tl-armed` 在、猫还在；3.6 s 后自己复位成「收起桌宠」；
  两次 3 s 内点击才真的收起。
- 中/英实测：EN 下分区值 Shown/Hidden、按钮 On/Off、两条英文提示齐全。
- 抓图 7 张（`screenshots/v2.5.0/`，1280×900，全部交互走 `Input.dispatchMouseEvent` 真实坐标并按
  `document.elementFromPoint` 校验命中）：`light-pet-panel-on` / `light-pet-panel-off` /
  `dark-pet-panel-on` / `dark-pet-panel-off` / `dark-pet-menu-open` / `dark-pet-menu-confirm` /
  `dark-pet-hidden-hint`；机器可读事实在同目录 `pet-switch.json`。
- 完整逐条证据、lab 限制与未原样取证的两项（3 分钟长观察、真两窗口）见 [docs/ACCEPTANCE-v2.5.0.md](docs/ACCEPTANCE-v2.5.0.md)。

## 5. 已知边界（不藏）

- **分区在面板的「高级」视图里**：面板默认的「选壁纸」简易视图按设计只渲染壁纸库，⑦ 工程与所有扩展分区
  都在高级里；新分区遵循同一条规则，没有为它破例改简易视图。
- **关闭后刷新**：`tianlightPetActions` / `tianlightPetChats` 这两个**工厂作用域**的 API 会随页面重新发布
  （它们本来就是给角色中枢读的、与 desk 模块开关无关）；桌宠 DOM、模块开关、思考/主动说话/职责闸门在刷新后
  仍是关的。**关闭那一瞬间**它们是 `undefined`（disposer 还原）。
- **没有做「告别气泡再关」**：气泡会随 DOM 一起卸载，延迟卸载只会造出「点掉了但还活着」的中间态。
- 3 分钟静默长观察与「两个真实浏览器窗口」这两项没有在 lab 里原样跑，等价证据在 `tools/test.mjs`
  的 v2.5.0 用例（tick/manual 共用 safety 闸门、审计早退、外部事件对齐）与 `docs/ACCEPTANCE-v2.5.0.md` §5。
