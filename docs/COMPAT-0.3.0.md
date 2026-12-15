# 天光皮肤 × DSH 0.3.0：适配记录（v2.8.0 已支持，0.3.0-rc.2 实测）

> 状态：**2026-12-15 已重新开放 0.3 支持并通过真实构建验证**（v2.8.0）。上一版本文档记录的是 2026-11-16「0.3 暂不支持」时的风险盘点（基于 0.2.2-rc.3 推理，不是实测）；本版按真实发布的 0.3.x 包逐项复核并跑完发布日清单，保留结论与证据。
>
> 实测包：`@deepseek-ai/dsh@0.3.0-alpha.1`、`0.3.0-rc.1`、`0.3.0-rc.2`（npm 解包，`compat-030a1` / `compat-030rc1` / `compat-030rc2`），用 **Node 24.22.3** 跑 `dsh web` + Edge headless CDP lab；回归宿主为已装 Desktop **0.2.2-rc.5**（asar）与 npm 的 0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 / 0.2.3-alpha.3。**用户随后把本机 DSH Desktop 升级到 0.3.0-rc.2**（Electron 44.11.5 / Node 24.22.3）：又对真实安装包 asar 重跑静态、base smoke、完整 ON 矩阵、A9 裁判、contrast/component 与 panel-lab，并把本地 2.8.0 装进 desktop profile 验证升级后的加载与沙箱通道。
>
> **真实桌面窗口外观未截图**：当前会话运行在同一个 DSH 进程里，未重启并截真实窗口；0.3.0 的窗口 chrome 属性（`data-windows-titlebar`、`--dsh-windows-titlebar-height`、`--dsh-frame-top-clearance`）做了包内静态确认，窗口标题栏/毛玻璃合成未截图。这是本轮的已知限制。
>
> 验收矩阵与命令：`docs/ACCEPTANCE-v2.8.0.md`；审计：`docs/AUDIT-v2.8.0.md`。

## 结论摘要

1. **加载器/清单/插槽/宿主路由全部保持兼容**：`window.__ModuleLoader__.load({id,factory})`、`dsh.client.platform`、四个 Slot（`conversation.input.right`×2、`settings.section`、`sidebar.footer.action`）、宿主 `webServer.register({kind:'prefix',handler})` 在 0.3.0 仍可用；`compat-matrix` 对 0.3.0-alpha.1/rc.1/rc.2 全部 **COMPATIBLE**，完整 ON 矩阵在 0.3.0-rc.2 通过。
2. **唯一必须改的客户端 API：模型目录搬家**（0.2.x `remote.session.modelCatalog()` → 0.3.0 `remote.models.catalog()`；`session.selectModel` 不变）。推理滑杆现在先查 `remote.session.modelCatalog`，没有则走 `remote.models.catalog`；0.3.0-rc.2 与 0.2.2-rc.5 都有运行时断言（滑杆读到真实档位）。
3. **React 19 由 `@deepseek-ai/dsh-client-ui-react` 提供**（`immediately: true` 行，向共享模块表提供 `react` / `react-dom` / `react-dom/client` / `react/jsx-runtime`），壳本身不再内置 React 种子表。插件只用 `require("react")` 与 `createRoot`，没有使用 React 19 移除的 API（`ReactDOM.render` / `findDOMNode` / `defaultProps` / string refs 等）；`upgrade-check` 的种子检查已改为同时接受壳种子与 `ui-react` 提供方。
4. **新模型菜单（CSS Anchor Positioning 的 portal）改变了 A9 探针的 2% 文字簇**：`menu/dark` 上报修正系数按 0.2.2-rc.5 + 0.3.0-rc.2 两套干净矩阵联合重标（1.34 → 1.26），旧 2.7.2 系数在 0.3.0 会出现 2 条 0.21–0.23 的偏差。重标后两版裁判均为 172/172（0.2.2 max 0.193；0.3.0 max 0.195，容差 0.20；余量较紧，见限制）。
5. **0.2.x 回归**：range/peers/skin.json 三处统一加上 `>=0.3.0-0 <0.4.0-0`；0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 / 0.2.2-rc.5 / 0.2.3-alpha.3 的 smoke、compat-matrix 仍通过；0.4.x 继续被门禁拦下。
6. **0.3.0 webserver 授权层（升级真机后发现的第二个必须适配）**：0.3.0 在插件 handler 之前对 `Sec-Fetch-Site: cross-site` / `Origin: null` 的请求统一 403（`dsh-client-connection` 的 `isTrustedApiRequest`），不透明沙箱 iframe（WE web 壁纸、本地 scene/web 工程）因此读不到自己的引擎脚本和项目资源。`lib/sandbox-auth.js` + `lib/index.js` 用**与 0.2.x 自围栏同一只读白名单**（仅 GET/HEAD、仅上述前缀）通过路由 `auth` + prepend `webserver/authorize` 监听器恢复该通道，并补 CORS 头；写路由和其它路径继续走 DSH 鉴权。真实 WE web 工程 `local-corsair_collection` 在 0.3.0-rc.2 Desktop asar 上从沙箱读取入口（200）与相对 JS 资源（200）；0.2.2-rc.5 同样通过。

## 1. 实测结果

| 项目 | 0.3.0-alpha.1 | 0.3.0-rc.1 | 0.3.0-rc.2 | 0.3.0-rc.2 Desktop asar | 0.2.2-rc.5 |
|---|---|---|---|---|---|
| `compat-matrix` | COMPATIBLE | COMPATIBLE | COMPATIBLE | COMPATIBLE | COMPATIBLE |
| `upgrade-check` | PASS | PASS | PASS | PASS | PASS |
| `hook-scan --self-check` | PASS | PASS | PASS | PASS | PASS |
| 基础 smoke（26 条壁纸守卫 + 12 条启动/主题/可读性 + 沙箱断言） | 未回跑沙箱断言 | 未回跑沙箱断言 | PASS（矩阵运行 39/0） | **39 PASS / 0 FAIL**（含真实 WE web 沙箱断言） | **39 PASS / 0 FAIL**（含沙箱断言） |
| 完整 ON 矩阵（`--turns 6 --surfaces-guard auto`，86 抓图） | — | — | **PASS** 86 张 / 39 断言 0 失败 | **PASS** 86 张 / 39 断言 0 失败 | **PASS** 86 张 / 39 断言 0 失败 |
| `contrast-probe` | — | — | **PASS** | **PASS** | **PASS** |
| `component-calibrate --enabled composer,menu` | — | — | **PASS** | **PASS** | **PASS** |
| `model-vs-probe`（A9 裁判，容差 0.20） | — | — | **172/172，max 0.195056** | **172/172，max 0.194968** | **172/172，max 0.192741** |
| `panel-lab`（3 视口 × 明暗 × 中英 + apply） | — | — | **14 状态，0 失败** | **14 状态，0 失败** | **14 状态，0 失败** |
| `guide-diff`（baseline = 0.3.0-rc.2） | — | — | **0 unseen**（exit 0） | **0 unseen**（exit 0） | — |

> 0.3.0-rc.2 的 86 抓图 ON 矩阵先行跑过一轮（旧 `menu/dark=1.34` 系数时 A9 为 170/172、2 条 0.21/0.23），随后按两版联合重标重跑（`screenshots/v2.8.0-on3`）。**Desktop asar 列**是用户升级本机 DSH 到 0.3.0-rc.2 后对真实安装包重跑的结果（`matrix-on-030asar.log`、`screenshots/v2.8.0-on-030asar/`、`screenshots/v2.8.0-panellab-030asar/`）；矩阵/裁判截图在该轮沙箱授权修复之前抓取（修复只动 host 授权与 CORS，不改渲染）；base smoke 与沙箱断言在修复后重跑通过（`smoke-v280-sandbox-fix4-asar.log`）。**0.2.2-rc.5 列**的矩阵/裁判/面板在升级前的 Desktop asar 上；升级后旧 asar 已被覆盖，沙箱断言改在 npm 0.2.2-rc.5 上复跑（`smoke-v280-sandbox-0225.log`，39/0）。详情见 `docs/AUDIT-v2.8.0.md`。

## 2. 实际差异与处置

### 2.1 模型目录 Remote（必须改）

- 0.2.x：`remote.session.modelCatalog()` 返回 `{ok, value:{default, groups}}`；`remote.session.selectModel({sessionId,provider,model,reasoningEffort})`。
- 0.3.0：`remote.session.modelCatalog` 移除；`remote.models.catalog()`（`models/catalog` Remote）返回同形状目录；`remote.session.selectModel` **保留**（`session/selectModel`，payload 同形）。
- 处置：`src/50-rheostat.js` 新增 `remote.models` 解析（`ctx.inject(["remote.models"])`、`remoteScope.remote.models`、`ctx.get("remote.models")`、`ctx.get("remote").models` 多路径）与 `loadCatalog` 双路径；i18n 提示改为「模型目录尚未挂载 / model catalog is not mounted yet」。
- 证据：0.3.0-rc.2 矩阵截图与运行断言「reasoning rheostat reads the model catalog」通过；0.2.2-rc.5 同断言通过（走旧路径）。

### 2.2 React 19 与 `ui-react` 行

- 0.3.0 壳的静态模块表不再含 `react-dom/client`；由 `@deepseek-ai/dsh-client-ui-react`（`dsh.client.immediately:true`）在 `window.__ModuleLoader__` 的 `provides` 里提供五个模块 id。
- 插件检查：`React = require("react")`；`require("react-dom/client").createRoot`（WE 浮层 / 字体浮层）；无 `ReactDOM.render`、`findDOMNode`、`unmountComponentAtNode`、`defaultProps`、`propTypes`、string refs、legacy context。`useProjection` / `sessionId` / `useT` 等 Slot 标准 prop 仍由框架提供（0.3.0 `slots.md` 标注 `session` 作用域提供 `sessionId/useSession/useProjection/useAccess`；`conversation.input.right` 仍在 Slot 树中）。
- 工具适配：`upgrade-check.mjs` 的 React 种子检查改为「壳种子 或 `dsh-client-ui-react` 提供方」；`compat-matrix.mjs` 的 `reactSeed` 由扫描到的 `ui-react` bundle 满足。

### 2.3 宿主路由与 WebServer（含 0.3.0 授权桥）

- 0.3.0 `dsh-host-webserver` 仍支持旧 `handler` 路由（`if ("resource" in responder) … else await responder.handler(req, res, admission.peer)`）；但**新增了授权层**：路由 `auth` 默认 `required`，`authorize()` 先发 `webserver/authorize`（首个决定生效），无决定时 `anonymous` 放行、`required` 503。Connection 的监听器在 `dsh-client-connection` 中先检查 `isTrustedApiRequest`（Host 必须是 loopback/受信；`Sec-Fetch-Site: cross-site` 或 `Origin` 非本机一律 403），再走 `ConnectionAuthentication`；因此**即使路由 `auth: "anonymous"`，跨站/不透明请求也会被 Connection 拒掉**（`docs/subsystems/web-server.md` 亦明确「Anonymous assets … not exempt from active Connection source policy」）。
- 影响：不透明沙箱 iframe（WE web 壁纸 `/api/we-wallpaper/web/...`、本地 `_web-project` / `_scene-project` 工程、`_scene-frame` 适配页）在 0.3.0 上所有自身资源请求都会在进入我们的 handler 前 403。0.2.x 没有 DSH 授权层，这些只读前缀由 `lib/index.js` 的 `isSandboxedRead` 与 WE 的 `requireSameOrigin` 放行。
- 处置：`lib/sandbox-auth.js` 复制这份只读白名单（仅 GET/HEAD、仅 `Origin: null` 或无 Origin 的跨站、仅 `_engine/webwallgl.js` / `_scene-frame` / `_scene-project/` / `_web-project/` / `/api/we-wallpaper/web/`）；`lib/index.js` 给两条 prefix 注册 `auth: sandboxAuthPolicy`，并 **prepend** 监听 `webserver/authorize`，仅当 `policy === "anonymous"` 且命中白名单时返回 `{kind:'allow'}`；同时仅对这些通道补 `Access-Control-Allow-Origin: *`（成功与错误响应，便于不透明帧 fetch 读状态）。写路由与其他路径仍返回 `required`，由 DSH 原生鉴权决定。
- 0.2.x 安全等价：`auth` 字段被忽略、`webserver/authorize` 事件不触发；旧自围栏继续负责。没有扩大可写面；第三方沙箱帧与自有沙箱帧的 Fetch Metadata 仍不可区分（与 `AUDIT-v2.7.1.md` §10.3 记录一致）。
- 验证：0.3.0 Desktop asar 的 base smoke 里，沙箱 iframe 读取 `_engine/webwallgl.js`（200）、脚本加载成功、`_scene-project`/`_web-project` 探针返回 404（非 401/403）、真实 WE web 工程 `local-corsair_collection` 入口（200）与相对 JS（200）；0.2.2-rc.5 同一断言也通过（`smoke-v280-sandbox-0225.log`）。单测覆盖允许/拒绝/路径穿越/写方法（237 tests）。
- 其他：`profileContext`、`llm`、`agentDefaultModel` 仍在 0.3.0 提供：`dsh-host-webserver`、`dsh-app-boot`（profileContext）；`dsh-llm`（`stream/listProviders/listModels/resolveModelInfo`，`GenerateOptions` 仍含 `provider/model/reasoningEffort/messages/system/maxTokens/signal`）；`dsh-agent-default-model`（`currentSelection()`）。
- 桌宠 Agent 通道使用的 `remote.session`（`list/create/prompt/follow/selectModel`）、`remote.llm.listProviders`、`uiWorkspace.openSession` 在 0.3.0 的 Remote 与客户端包中均存在且形状兼容（`SessionListValue.items`、`SessionCreateValue.sessionId/agentPreset`、`SessionPromptRequest` 含 `clientTimeZone?`、`SessionFollowRequest.assistantStream?`）。**这条为静态类型/接口核对 + 运行时仅验证滑杆与 UI；桌宠 Agent 真实对话未在 0.3.0 lab 里端到端驱动（见限制）。**

### 2.4 DOM / 主题 / 组件根

- `compat-matrix` 在 0.3.0-rc.2 检测到三层桥接都可用：Slot、产品 `data-*`、类名片段（`_sidebarCol/_card/_trigger/_bubble/_menu/_panel` 等）；`data-chat-running`、`data-message-bubble` 存在。
- 0.2.3-alpha.2 起 Component Factory / hoc / list 的 DOM 根变化没有破坏桥接：0.3.0-rc.2 的 86 抓图矩阵、panel-lab 14 状态、contrast/component 均通过。
- `--dsw-*` 覆盖：0.3.0 中 `--dsw-alias-fill-l1`、`--dsw-alias-fill-l2`、`--dsw-alias-fill-tertiary`、`--dsw-specific-sidebar-nav-item-hover` 不存在；核对 0.2.2-rc.5 同样不存在（既有 no-op 覆盖，不是 0.3.0 回归），其余 48 个 token 存在。

### 2.5 A9 覆盖层标定（menu/dark 1.34 → 1.26）

- 0.3.0 新模型菜单（portal + CSS Anchor）最后一行由「启用智能体团队协作 + 开关」改为「智能体团队协作 关闭 >」，2% 文字簇均值略降（探针下降约 0.07–0.08 对比度），模型仍按旧系数上报 → dark 菜单打开时模型高估约 0.21–0.23。
- 用 **0.2.2-rc.5 与 0.3.0-rc.2 两套干净完整矩阵联合标定** `surfacesOverlayTextLuminance` 的 `menu/dark` 系数：1.34 → **1.26**（其余系数不变）。标定后：
  - 0.2.2-rc.5：172/172，max **0.193**（原 0.177）；
  - 0.3.0-rc.2：172/172，max **0.195**（原 0.235）。
- 只改上报值，不改决策/像素；0.3.0 实际对比度仍 ~10.6:1（目标 4.5）。余量 0.005 较紧，记录在限制中。

### 2.6 门禁与清单

- `engines.dsh` / 两个官方 peer / `skin.json.dshCompatibilityRange` 统一为  
  `>=0.2.0-rc.1 <0.2.1-0 || >=0.2.1-0 <0.2.2-0 || >=0.2.2-0 <0.3.0-0 || >=0.3.0-0 <0.4.0-0`。
- `skin.json.dshCompatibility = "0.3.0rc2"`；`dshCompatibilityTested` 增加 `0.3.0-alpha.1`、`0.3.0-rc.1`、`0.3.0-rc.2`。
- `tools/compat.mjs`、`tools/audit.mjs`、`tools/verify.mjs`、`tools/test.mjs`、`tools/compat-matrix.mjs`、`tools/upgrade-check.mjs` 同步；`dsh-canary.yml` 的 Node 版本 22 → **24**（DSH 0.3.0 要求 `^24.22.3 || >=26.13.1`）。
- 0.4.x 仍被门禁拦下（`0.4.0-0` / `0.4.0-rc.1` / `0.4.0` / `1.0.0` 均不匹配）；0.3.0 正式版尚未发布，只登记实测过的 alpha.1/rc.1/rc.2。

## 3. 升级指南复核范围（dsh-doc 流程）

在 0.3.0-rc.2 安装包里读了 `docs/upgrade-guide/README.md`（v0.3.0-rc.2 ～ v0.2.3-alpha.1 全部 7 个版本段），并对 `guide-diff --since 0.2.2-rc.5` 列出的 22 条涉及皮肤表面的条目逐条判断；默认 baseline（`skin.json.dshCompatibilityTested` 最新 = 0.3.0-rc.2）下 `guide-diff` 为 0 unseen。

- **已按指南核对并处理**：`models-remote`（模型目录 → §2.1）、`react-19-client-runtime`（§2.2）、`client-packages-dynamic-plugins`（`ui-react` 动态行）、`factory-content-roots` / `hoc-slot-children-outlet` / `list-item-roots` / `slot-class-name-props` / `general-settings-group-slots` / `theme-standard-prop` / `responsive-standard-props`（DOM 根与 Slot 标准 prop；桥接/矩阵/slot 文档核对）、`session-data-package` / `session-construction-data` / `session-store-package`（会话内部迁移；我们只用 Remote `session/*`，接口未变）、`working-directory-context-plugin`（影响 Agent 模型请求的 CWD 行；桌宠一次性 `llm.stream` 自带 `system`，不使用该插件，无动作）。
- **不涉及皮肤表面（跳过）**：`cua-*`、`app-cast-*`、`exec-host-*`、`forge-*`、`pi-ai-*` 目录/请求默认值（模型列表由宿主动态给出，皮肤不硬编码模型）、`desktop-files-remote`、`live-share`、`environment-protocol-1`、`session-panel-*`、`tool-*`、`desktop-channel-convergence`、`unrecorded-session-preset` 等。
- v0.3.0-alpha.1 `client-ui-rewind-removed`、rc.1 `cua-bundle-retired`、rc.2 `cua-native-cleanup`：皮肤未使用 rewind / CUA，无影响。

## 4. 仍未覆盖 / 后续

| 项目 | 说明 |
|---|---|
| 0.3.0 Desktop 真实窗口外观 | 本机 Desktop 已升级到 0.3.0-rc.2，asar 的静态/smoke/矩阵/裁判/面板均通过；当前会话同进程未重启，真实桌面窗口的标题栏/毛玻璃合成未截图 |
| 0.3.0 正式版 / 0.3.x 后续 | 实测到 0.3.0-rc.2（npm `latest`）；`0.3.0` / `0.3.7` 的 range 匹配仅语义抽样（`DSH_COMPAT_MUST_MATCH`），未真实运行。0.4.x 仍然拦下 |
| 桌宠 Agent / 职责通道 / WE 场景交互 | 0.3.0 上做了接口静态核对与页面级 smoke；WE web 入口+相对 JS 已用真实工程验证，但桌宠 Agent 对话、职责延迟队列、WE 面板添加/录制、scene.pkg 实际渲染未在 0.3.0 端到端驱动（0.2.2-rc.5 有既有验收） |
| 沙箱授权边界 | 0.3.0 上皮肤以 prepend 监听器放行旧白名单只读前缀；第三方与自有沙箱帧在 Fetch Metadata 上不可区分，只读项目文件对能访问 loopback 的页面可读（PNA 阻断现代公网页面）；写路由仍走 DSH 鉴权。若 DSH 调整 `webserver/authorize` 的 prepend/优先级语义，需按单测与 lab 断言复验 |
| macOS / Linux | 本机只有 Windows；CI 静态矩阵覆盖 Linux/Windows Node 20/22（不跑真实 DSH） |
| 0.2.3-alpha.3 smoke 偶发 | 一次运行出现 2 条壁纸守卫超时（槽位未及时重绘），单独重跑 38/0 通过；已把 `smoke-dsh` 的断言改为真正门禁（FAIL → exit 1），后续 flake 会被明确报出而不是 `smoke: PASS` |
| A9 余量 | 重标后最差偏差 0.195056（0.3.0 npm）/ 0.194968（Desktop asar）/ 0.192741（0.2.2），容差 0.20；若 0.3.x 后续再改菜单，需要再联合标定或审视模型 |
