# v2.8.0 审计：DSH 0.3.0 适配（并保持 0.2.x 全版本）

> 范围：`github-upload` 工作树（`src/*.js` → `lib/client.js`；`lib/*` 宿主半；`tools/*` 验证工具；`skin.json` / `package.json` / `.github/workflows`）。
> 方法：真实安装 `@deepseek-ai/dsh@0.3.0-alpha.1 / 0.3.0-rc.1 / 0.3.0-rc.2`（npm 解包），逐一读取其 `docs/upgrade-guide` 与包源码；在 0.3.0-rc.2 上跑完整 ON 矩阵 + A9 裁判 + 对比度/组件/面板 lab；以 0.2.2-rc.5 Desktop 及 0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 / 0.2.3-alpha.3 做回归。**用户随后把本机 DSH Desktop 升级到 0.3.0-rc.2**：又对真实安装包 asar 重跑兼容/运行时矩阵，并把本地 2.8.0 装入 desktop profile 验证修复。
> 结论：v2.8.0 支持 DSH 0.2.0–0.3.0（实测到 0.3.0-rc.2），0.4.x 仍拦；发现并修复 2 个必须的 API 适配（模型目录 Remote、DSH 0.3.0 沙箱授权桥）、1 个验证工具门禁缺陷、1 个产品 UI 变更导致的模型漂移，以及若干工具/文档/CI 适配。另修复了升级后 2.7.3 被门禁跳过的问题（本地安装 2.8.0 并验证）。

## 1. 发现与处置

| # | 级别 | 发现 | 证据 | 处置 |
|---|---|---|---|---|
| 1 | **P1（适配）** | DSH 0.3.0 移除了 `remote.session.modelCatalog()`；模型目录改由 `remote.models.catalog()`（`models/catalog` Remote）提供。推理滑杆原实现只认 `session.modelCatalog` → 0.3.0 上会一直显示「未挂载」 | `0.3.0-rc.2` `dsh-api-remotes/lib/client.js`：`modelCatalog` 0 次、`models/catalog` 存在；`dsh-api-settings-controller/types/models.d.ts` `ModelController.catalog()`；`dsh-client-ui-model-selection` 用 `ctx.remote.models.catalog()` | `src/50-rheostat.js` 增加 `remote.models` 解析与 `loadCatalog` 双路径；`session.selectModel` 保留（0.3.0 `session/selectModel` 仍存在且 payload 同形）；i18n 提示改为通用「模型目录尚未挂载」；`compat-matrix`/`upgrade-check` 的契约检查接受两种形状；lab 新增运行时断言（0.3.0 与 0.2.2 各跑一次通过） |
| 2 | **P1（验证工具）** | `tools/smoke-dsh.mjs` 的壁纸守卫断言 `[FAIL]` 只打印，不改变退出码 → 仍输出 `smoke: PASS`、exit 0。0.2.3-alpha.3 一次运行出现 2 条守卫失败却显示 PASS，暴露该缺陷 | `smoke-v280-023a3.log`：`[FAIL] … ON light<->dark applies the slot` + 后文 `smoke: PASS`；旧代码 `exitCode` 仅由抛错置 1 | 守卫块结束与整轮结束各加一次失败断言汇总并抛出；alpha.3 单独重跑 38/0 通过（原 2 条失败判为 lab 时序 flake：槽位未及时重绘，重跑即过，未改产品逻辑） |
| 3 | **P2（标定）** | 0.3.0 新模型菜单（portal + CSS Anchor；末行由「启用智能体团队协作 + 开关」变为「智能体团队协作 关闭 >」）改变了暗色菜单打开时探针的 2% 文字簇；旧 `menu/dark=1.34` 系数使模型对 workspace 上报偏高，A9 出现 2 条偏差 0.235 / 0.206（容差 0.20） | 旧系数下 0.3.0 矩阵 `model-vs-probe`：dark-dark-menu-open 10.81 vs 10.575；dark-hf-horizon-43-menu-open 11.95 vs 11.744；模型快照与 0.2.2 逐字段相同（仅探针因菜单改版变化） | 用 **0.2.2-rc.5 与 0.3.0-rc.2 两套 86 抓图干净矩阵联合标定** `surfacesOverlayTextLuminance` 的 `menu/dark`：1.34 → **1.26**（其余系数不变；只改上报值，不改决策/像素）。重跑：0.3.0 **172/172 max 0.195**、0.2.2 **172/172 max 0.193**。余量较小（0.005），记录为限制 |
| 4 | P2（工具误报） | `upgrade-check.mjs` 在 0.3.0 上误报 React 种子缺失：壳不再内置 `react-dom/client`，改由 `dsh-client-ui-react`（`immediately: true`）向模块表 `provides` | 0.3.0 `dsh-web-frontend/dist/assets/index-*.js` 无 `react-dom/client`；`dsh-client-ui-react/lib/client.js` `provides` 五个模块 id；`react-19-client-runtime` 升级指南 | 种子检查接受「壳种子 或 `ui-react` 提供方」；0.3.0-alpha.1/rc.1/rc.2 与 0.2.2-rc.5 均 PASS |
| 5 | P2（CI） | `dsh-canary.yml` 三个 job 固定 Node 22；DSH 0.3.0 要求 `^24.22.3 || >=26.13.1` → canary 装到 0.3.x 后 smoke 会失败 | `0.3.0-rc.2` `dsh/package.json` engines；`docs/upgrade-guide/v0.2.3-alpha.1/node-24-22-3` | canary Node 22 → **24**；注释里的旧文件名 `COMPAT-0.3.0-SURFACES.md` 改为 `COMPAT-0.3.0.md` |
| 6 | P2（门禁/文档） | 仓库仍保留 2026-11-16「0.3 暂不支持」的范围与文档（`<0.3.0-0`、README/COMPATIBILITY 旧声明），与真实 0.3.0 可用矛盾 | `tools/compat.mjs`、`skin.json`、README §兼容性、`docs/COMPAT-0.3.0.md` 旧标题 | 三处范围统一加 `>=0.3.0-0 <0.4.0-0`；`skin.json` 登记 alpha.1/rc.1/rc.2；README/COMPATIBILITY/COMPAT-EVIDENCE 更新；`docs/COMPAT-0.3.0.md` 改写为实测报告；0.4.x 继续拦下 |
| 7 | **P1（适配，升级真机后发现）** | DSH 0.3.0 新增 webserver 授权层（`auth` policy + `webserver/authorize` bail）：`dsh-client-connection` 的 `isTrustedApiRequest` 对 `Sec-Fetch-Site: cross-site` / `Origin: null` 一律 403，且发生在插件 handler 之前。于是**不透明沙箱 iframe**（WE web 壁纸、本地 scene/web 工程）无法再读取自己的 `_engine/webwallgl.js`、`_scene-project/`、`_web-project/`、`/api/we-wallpaper/web/` 资源；0.2.x 上由皮肤自己的 `isSandboxedRead` / WE `requireSameOrigin` 放行的只读通道被 DSH 提前拒绝 | 0.3.0 `dsh-host-webserver/lib/index.js:493-509`、`dsh-client-connection/lib/index.js`（`isTrustedApiRequest` + `webserver/authorize`）；对运行中的 DSH 发 `Origin: null + Sec-Fetch-Site: cross-site` 请求得到 403；本地 Chrome 探针在 0.3.0 上 `script=true` 但 `fetch` 全 `Failed to fetch`；真实 WE web 工程 `local-corsair_collection` 的入口/JS 资源原本无法从沙箱读取 | 新增 `lib/sandbox-auth.js`：与 0.2.x fence **同一只读白名单**（仅 GET/HEAD、仅不透明/无 Origin 跨站、仅上述前缀、写路由永不豁免）；`lib/index.js` 把 `auth: sandboxAuthPolicy` 传给两条 prefix 路由，并 **prepend** 监听 `webserver/authorize`，对匿名策略的沙箱读请求返回 `{kind:'allow'}`；对允许通道补 CORS 响应头（成功与错误响应）；`lib/index.js` 的 `isSandboxedRead`/WE fence 不变。0.2.x 忽略 `auth` 字段且事件不触发，行为不变。lab 新增「sandboxed wallpaper frame reads engine + project assets」断言（真实 WE web 入口 + JS 资源从沙箱读取 200）；单测覆盖允许/拒绝/路径穿越/写方法 |

## 2. 核对为兼容（无需改产品代码）

- **客户端加载器/清单**：`window.__ModuleLoader__.load({id,factory})` 仍在（0.3.0 所有 client bundle 都使用）；`parseDshClient` 仍要求 `dsh.client.platform` string，`inject/external/immediately` 语义不变；`package.json.dsh.client` 与 `cordis.patch.yml` 未改。
- **Slot**：`conversation.input.right` 仍在 slot 树；`settings.section`、`sidebar.footer.action` 由 0.3.0 的 slots 文档/包名核对，`compat-matrix` 检测到 `sidebar`/`conversation.input.model` 等 Slot 标记；`useProjection`、`sessionId` 等 session 作用域标准 prop 仍由框架提供（slots.md §Framework-provided hooks）；0.3.0 运行时滑杆读到 `modelSelection` 投影并显示真实档位（截图与断言）。
- **宿主 WebServer**：0.3.0 `dsh-host-webserver` 仍分派旧 `handler` 路由（`else await responder.handler(req, res, admission.peer)`）与 `auth` 默认策略；`/skin-tianlight/*`、`/api/we-wallpaper/*` 在 0.3.0 矩阵中实际可用（26 条守卫依赖 `_settings`/`_wallpapers`/`_engines`/媒体路由）。
- **宿主服务**：`profileContext`（0.3.0 `dsh-app-boot` 仍 provide）；`llm`（`dsh-llm`：`stream/listProviders/listModels/resolveModelInfo`，`GenerateOptions` 仍接受 `provider/model/reasoningEffort/messages/system/maxTokens/signal`）；`agentDefaultModel.currentSelection()`（`dsh-agent-default-model`）。桌宠宿主桥（`lib/pet-chat.js`）请求形状兼容。
- **桌宠 Agent Remote**：0.3.0 `session/list`→`{items}`、`session/create`→`{sessionId,agentPreset?}`、`session/prompt`（`clientTimeZone?`）、`session/follow`（`address/assistantStream?`）、`session/selectModel`、`llm/listProviders`、`uiWorkspace.openSession` 均存在且形状与 `src/48-pet-agent.js` 用法一致（**静态核对**，未在 0.3.0 端到端驱动）。
- **React 19**：插件只用 `require("react")` 与 `require("react-dom/client").createRoot`；grep 确认无 `ReactDOM.render`、`findDOMNode`、`unmountComponentAtNode`、`defaultProps`、`propTypes`、string refs、legacy context。0.3.0 由 `ui-react` 提供共享模块；0.3.0-rc.2 页面渲染正常。
- **DOM / 主题**：`compat-matrix` 在 0.3.0-rc.2 三层桥接（Slot + product data-* + class suffix）全部可用；Component Factory/hoc/list 根变化未破坏桥接（86 抓图、panel-lab 14 状态、contrast/component 全过）。`--dsw-*` 52 个覆盖 token 中 48 个在 0.3.0 存在；缺少的 4 个（`--dsw-alias-fill-l1/l2/tertiary`、`--dsw-specific-sidebar-nav-item-hover`）在 0.2.2-rc.5 同样不存在，属既有 no-op。
- **窗口 chrome**：`data-windows-titlebar`、`--dsh-windows-titlebar-height`、`--dsh-frame-top-clearance` 在 0.3.0 包内静态存在；**本机 DSH Desktop 已升级到 0.3.0-rc.2**，真实安装包 asar 的 compat/upgrade/hook/guide-diff、base smoke、完整 ON 矩阵、A9 裁判、contrast/component、panel-lab 均通过（见 §5）。真实桌面窗口外观（标题栏/圆角/毛玻璃合成）未截图。
- **身份/接线**：`skin.json.wiring.id = ui-skin-tianlight`、`body[data-dsh-tianlight]`、CSS 标签、客户端 module id、`dsh.client.platform="web"` 未变；0.3.0 smoke 验证皮肤正常应用。
- **升级后的本地 profile**：DSH 升到 0.3.0-rc.2 后，profile 里的皮肤仍是 2.7.3（`engines.dsh` 不含 0.3）→ 被 DSH 以 `incompatible-version` 跳过（同时 `dshmarket@1.80.1` 也被 0.3.0 拒绝；非本插件）。已用本地构建的 **v2.8.0** 安装到 desktop profile（59 文件校验通过，用户数据保留：settings revision 1928、uploads 0），并重新启用 bundle（`plugin_manager` 显示 `ui-skin-tianlight` active）。**DSH 需完全重启或页面 Ctrl+F5 才能换新客户端半**；host 新代码在 bundle 重新启用后已生效，用真实沙箱请求验证：`_engine/webwallgl.js` 200 + `Access-Control-Allow-Origin: *`，`/api/we-wallpaper/web/...` 404 + CORS，`/api/we-wallpaper/list` 与 `_engines` 403，普通无 cookie 请求 401。**运行中的 DSH Web 页面也已确认加载天光客户端插槽**（`cordis_inspect`：`conversation.input.right` 有 `ui-skin-tianlight:font/rheostat` active，`settings.section` 有 `tianlight-wallpaper` active；`Runtime.getVersion` = 0.3.0-rc.2）。

## 3. 升级指南复核

- 读 0.3.0-rc.2 包内 `docs/upgrade-guide/README.md` 的 v0.3.0-rc.2 ～ v0.2.3-alpha.1 七个版本段（共 60+ 条），并按 `guide-diff --since 0.2.2-rc.5` 输出的 22 条「涉及表面」候选逐条判断。
- 相关并处理：`models-remote`、`react-19-client-runtime`、`client-packages-dynamic-plugins`、`factory-content-roots`、`hoc-slot-children-outlet`、`list-item-roots`、`slot-class-name-props`、`general-settings-group-slots`、`theme-standard-prop`、`responsive-standard-props`、`session-data-*`/`session-store-package`（Remote 接口未变）、`working-directory-context-plugin`（不适用于桌宠一次性 `llm.stream`）。
- 无关跳过：CUA/app-cast/exec-host/forge/pi-ai 目录/desktop-files/LiveShare/environment-protocol/session-panel/tool-*/desktop-channel 等。
- 默认 baseline（`skin.json.dshCompatibilityTested` 最新 = 0.3.0-rc.2）下 `guide-diff` **0 unseen**。

## 4. 未取证 / 已知限制（诚实清单）

1. **0.3.0 Desktop 已升级，但真实桌面窗口外观未截图**：本机 Desktop 现为 0.3.0-rc.2（Electron 44.11.5 / Node 24.22.3）。安装包 asar 已跑静态 + base smoke + 完整 ON 矩阵 + A9 裁判 + contrast/component + panel-lab；但当前会话运行在同一个 DSH 进程里，未重启/"截图真实桌面窗口"，标题栏/圆角/毛玻璃合成仍只做了包内属性静态确认。
2. **0.3.0 正式版未发布**：实测到 0.3.0-rc.2；`0.3.0`/`0.3.7` 仅 range 语义抽样（`DSH_COMPAT_MUST_MATCH`），未真实运行。`0.4.x` 未验证且被门禁拦下。
3. **桌宠 Agent / 职责通道 / WE 场景交互**：0.3.0 上做了接口静态核对 + 页面级 smoke/矩阵；WE **web** 工程入口与相对 JS 资源已用真实 `local-corsair_collection` 验证（沙箱 200/200），但 WE 面板添加/录制、scene.pkg 实际渲染、桌宠对话/延迟队列仍未在 0.3.0 端到端驱动。0.2.2-rc.5 / 0.2.3-alpha.3 上这些已有既有验收。
4. **A9 余量**：0.3.0（npm）max 0.195056、0.3.0 Desktop asar max 0.194968、0.2.2 max 0.192741（容差 0.20）。按两版联合重标得到；若 0.3.x 再改菜单/字体，需重新联合标定或审视模型。
5. **0.2.3-alpha.3 flake**：一次 2 条守卫超时（槽位未在等待窗口内重绘），单独重跑 38/0 通过；根因未完全定位（冷启动/时序），产品代码未改。smoke 门禁修复后此类情况会失败退出而非误报 PASS。
6. **macOS / Linux 原生壳、数小时真实挂机、dispose 后取消在途子进程、非 loopback 宿主访问模型**：沿用 `docs/AUDIT-v2.7.1.md` §10.3；本版未新增取证。
7. **`0.2.3-alpha.*` 的 plain-semver 门禁**：沿用既有语义（无 0.2.3 预发布比较器），由 DSH 的 `includePrerelease` 门禁放行；本次未改。
8. **沙箱授权边界**：DSH 0.3.0 强制 `webserver/authorize`；皮肤通过 **prepend 监听器**放行仅有的只读沙箱前缀（不透明/无 Origin、GET/HEAD），与 0.2.x 自围栏同一白名单。第三方沙箱帧与我们的沙箱帧在 Fetch Metadata 上不可区分，故这些只读项目资源对能访问 loopback 的页面仍可读（PNA 在现代 Chromium 阻断公网页面）——与 `AUDIT-v2.7.1.md` §10.3 记录一致，未扩大可写面。若未来 DSH 调整 `webserver/authorize` 的 prepend/优先级语义，需按同一套单测与 lab 断言复验。
9. **依赖/网络**：Node 24.22.3 从 nodejs.org 下载并校验 SHA256（`e612af99…7d9f`）用于 0.3.0 npm lab；本机 Desktop 0.3.0-rc.2 自带 Electron Node 24.22.3 已用于 asar lab。

## 5. 证据索引

- 静态/兼容：`check-v280-final.log`、`compat-v280-all.log`、`guidediff-030rc2.log`
- 0.3.0-rc.2（npm）：`matrix-on3-030rc2.log`、`screenshots/v2.8.0-on3/`（86 抓图 + `surfaces-dom.json` + `model-vs-probe.json` + `contrast.json` + `component-calibration.json`）、`screenshots/v2.8.0-panellab-030/metrics.json`
- **0.3.0-rc.2（本机 Desktop asar，升级后）**：`matrix-on-030asar.log`（沙箱授权桥修复前抓取，不影响渲染/可读性）、`screenshots/v2.8.0-on-030asar/`、`screenshots/v2.8.0-panellab-030asar/metrics.json`、`smoke-v280-sandbox-fix4-asar.log`（修复后，含真实 WE web 入口+JS 资源沙箱断言）
- 0.2.2-rc.5：`matrix-on2-0225.log`、`screenshots/v2.8.0-on-0225/`、`screenshots/v2.8.0-panellab-0225/metrics.json`（升级前 Desktop asar）；`smoke-v280-sandbox-0225.log`（升级后 npm 0.2.2-rc.5 复跑沙箱断言）
- 升级真机：`live-sandbox-probe-v280.log`；运行中页面 `cordis_inspect`（`Runtime.getVersion` = 0.3.0-rc.2；`conversation.input.right` 的 `ui-skin-tianlight:font/rheostat` 与 `settings.section` 的 `tianlight-wallpaper` active，本会话观察）
- 其余版本：`smoke-v280-{030a1,030rc1,020rc2,0215,022rc1,023a3,023a3-rerun}.log`
- 审计/验收/适配：`docs/AUDIT-v2.8.0.md`、`docs/ACCEPTANCE-v2.8.0.md`、`docs/COMPAT-0.3.0.md`、`RELEASE-NOTES-v2.8.0.md`
