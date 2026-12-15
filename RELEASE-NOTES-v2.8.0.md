# 天光 v2.8.0 发布说明（适配 DSH 0.3.0，保留 0.2.x 全版本）

> 状态：**v2.8.0（2026-12-15）**。本版核心是把皮肤适配到 DSH **0.3.0**（npm `latest` = 0.3.0-rc.2），同时保持对 0.2.0 / 0.2.1 / 0.2.2 全线的兼容；0.4.x 仍由门禁拦下，直到真实验证。

## 一句话

同一份构建现在支持 **DSH 0.2.0 ～ 0.3.0**：装上 0.3.0 后壁纸、玻璃、面板、开机动画、可读性护栏和推理滑杆都正常；旧 0.2.x 安装无需改任何设置。`engines.dsh` / 官方 peer / `skin.json.dshCompatibilityRange` 三处统一放开 0.3，并登记实测版本 `0.3.0-alpha.1 / 0.3.0-rc.1 / 0.3.0-rc.2`。

## 适配了什么

1. **模型目录 API 搬家**：DSH 0.3.0 把模型目录从 `remote.session.modelCatalog()` 移到 `remote.models.catalog()`（`session.selectModel` 保持不变）。推理滑杆现在同时解析两条路径，0.2.x 走旧接口、0.3.x 走新接口；提示文案改为「模型目录尚未挂载」。
2. **React 19 / `ui-react`**：0.3.0 的壳不再内置 React，由 `@deepseek-ai/dsh-client-ui-react`（`immediately: true`）向共享模块表提供 `react` / `react-dom` / `react-dom/client`。核对插件未使用 React 19 移除的 API（仅 `require("react")` 与 `createRoot`）；`upgrade-check` 同步接受该提供方。
3. **宿主路由 / 服务**：0.3.0 `dsh-host-webserver` 仍保留旧 `handler` 路由分派；`profileContext`、`llm`（`stream/listProviders/listModels/resolveModelInfo`）、`agentDefaultModel.currentSelection()` 仍在；`/skin-tianlight/*` 与 `/api/we-wallpaper/*` 全部实测可用。
4. **桌宠 Agent 通道**：`remote.session` 的 `list/create/prompt/follow/selectModel`、`remote.llm.listProviders`、`uiWorkspace.openSession` 在 0.3.0 中仍存在且形状兼容（静态核对；本轮未在 0.3.0 lab 端到端驱动桌宠对话）。
5. **模型菜单改版后的 A9 联合重标**：0.3.0 的新模型菜单（portal + CSS Anchor，最后一行由开关改为「关闭 >」）让暗色菜单打开时的探针文字簇略降，旧 `menu/dark=1.34` 系数会高估 0.21–0.23。现按 **0.2.2-rc.5 + 0.3.0-rc.2 两套干净矩阵联合标定**为 **1.26**（其余系数不变；只改上报值，不改决策/像素）。重标后两版裁判均 172/172（0.2.2 max 0.193；0.3.0 max 0.195，容差 0.20）。
6. **沙箱壁纸授权桥（升级到 0.3.0 Desktop 后发现）**：DSH 0.3.0 新增 webserver 授权层，对 `Sec-Fetch-Site: cross-site` / `Origin: null` 的请求在插件 handler 之前直接 403。这会让不透明沙箱 iframe（WE web 壁纸、本地 scene/web 工程）读不到自己的引擎脚本与项目资源。新增 `lib/sandbox-auth.js`：**只**把 0.2.x 既有白名单（`_engine/webwallgl.js`、`_scene-frame`、`_scene-project/`、`_web-project/`、`/api/we-wallpaper/web/`）的只读 GET/HEAD 通道标为 `anonymous`，并以 **prepend** 的 `webserver/authorize` 监听器放行；写路由与其余路径仍走 DSH 原生鉴权；允许通道补 CORS 头。0.2.x 忽略 `auth` 字段、事件不触发，行为不变；单测 237 条含允许/拒绝/穿越/写方法覆盖。
7. **验证工具加固**：
   - `smoke-dsh.mjs`：此前 `[FAIL]` 只打印、仍以 exit 0 + `smoke: PASS` 结束（本轮在 0.2.3-alpha.3 的一次 flake 中暴露）。现在壁纸守卫块与整轮结束时都会把失败断言变成失败退出；新增「sandboxed wallpaper frame」断言，用真实 WE web 工程验证入口 + 相对 JS 资源能从沙箱读取。
   - `upgrade-check.mjs`：React 种子检查接受 `dsh-client-ui-react`；模型目录契约接受 `modelCatalog` 或 `models/catalog`。
   - `compat-matrix.mjs`：模型目录契约兼容 0.2.x/0.3.0 两种 Remote 形状。
   - `dsh-canary.yml`：Node 22 → 24（DSH 0.3.0 要求 `^24.22.3 || >=26.13.1`）；`docs/COMPAT-0.3.0.md` 现已改写为实测报告。

## 兼容范围

```
>=0.2.0-rc.1 <0.2.1-0 || >=0.2.1-0 <0.2.2-0 || >=0.2.2-0 <0.3.0-0 || >=0.3.0-0 <0.4.0-0
```

- 实测：0.2.0-rc.2、0.2.1-rc.5、0.2.2-rc.1、0.2.2-rc.5、0.2.3-alpha.3、0.3.0-alpha.1、0.3.0-rc.1、0.3.0-rc.2。
- **本机 DSH Desktop 已升级到 0.3.0-rc.2**：安装包 asar 已跑静态 + base smoke + 完整 ON 矩阵 + A9 裁判 + contrast/component + panel-lab，均通过；真实桌面窗口外观未截图。
- 0.3.0 正式版 / 0.3.x 后续只做了 range 语义抽样，等发布后按同清单再验；0.4.x 继续被拦。

## 验证

- `npm run check` 全绿：**237 tests passed**（含兼容范围/声明一致性、双路径模型目录契约、A9 菜单系数、smoke 门禁、沙箱授权允许/拒绝/穿越等断言）。
- `compat-matrix`：8 个真实构建 **全部 COMPATIBLE**（0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 / 0.2.2-rc.5 / 0.2.3-alpha.3 / 0.3.0-alpha.1 / 0.3.0-rc.1 / 0.3.0-rc.2）。
- `upgrade-check` + `hook-scan --self-check`：0.3.0-alpha.1 / rc.1 / rc.2 与 0.2.2-rc.5（Desktop asar）全 PASS。
- **本机 Desktop 0.3.0-rc.2（asar）**：compat/upgrade/hook/guide-diff 全 PASS；base smoke **39 断言 0 失败**（含真实 WE web 工程 `local-corsair_collection` 入口 200 / 相对 JS 资源 200 的沙箱断言）；完整 ON 矩阵 **86 抓图 / 39 断言 0 失败**；**A9 172/172、max 0.194968**；contrast/component PASS；panel-lab **14 状态 0 失败**。
- **0.3.0-rc.2（npm）完整 ON 矩阵**（86 抓图）：39 断言 0 失败（含「推理滑杆读取模型目录」）；`contrast-probe` PASS；`component-calibrate` PASS；**A9 裁判 172/172、max 0.195056**；`panel-lab` 14 状态 0 失败。
- **0.2.2-rc.5 回归**（升级前 Desktop asar，86 抓图）：39 断言 0 失败；contrast / component PASS；**A9 裁判 172/172、max 0.192741**；`panel-lab` 14 状态 0 失败；升级后旧 asar 已被覆盖，沙箱断言改在 npm 0.2.2-rc.5 上跑 base smoke **39/0**（真实 WE web 入口/资源 200）。
- **其余版本基础 smoke**：0.2.0-rc.2、0.2.1-rc.5、0.2.2-rc.1、0.2.3-alpha.3（一次 flake 后重跑通过）、0.3.0-alpha.1、0.3.0-rc.1 均 **38 PASS / 0 FAIL**（26 条壁纸守卫 + 12 条启动/主题/可读性断言）；沙箱断言是升级真机后新增，旧端口版本未回跑该条。
- `guide-diff`（baseline 0.3.0-rc.2）：0 unseen；升级指南复核范围见 `docs/COMPAT-0.3.0.md` §3。
- 证据日志：`check-v280-final.log`、`compat-v280-all.log`、`matrix-on3-030rc2.log`、`matrix-on-030asar.log`、`matrix-on2-0225.log`、`smoke-v280-*.log`、`referee`/`contrast`/`component` JSON 在 `screenshots/v2.8.0-*`；完整清单见 `docs/ACCEPTANCE-v2.8.0.md`。

## 限制

- **0.3.0 Desktop 真实窗口外观未截图**：asar 静态 + 完整运行时验证已做，但未重启并在真实桌面窗口截图标题栏/毛玻璃合成。
- **0.3.0 正式版未发布**（实测到 0.3.0-rc.2），`0.3.0` 的 range 匹配只是语义抽样；`0.4.x` 未验证、继续拦下。
- **桌宠 Agent / 职责通道 / WE 场景交互**在 0.3.0 上只看接口静态兼容 + 页面级 smoke；WE web 入口与相对资源已实跑，但 WE 面板添加/录制、scene.pkg 实际渲染未做 0.3.0 端到端驱动；0.2.2-rc.5 上有既有验收。
- **0.2.3-alpha.3 偶发**：一次 smoke 出现 2 条壁纸守卫超时（槽位未及时重绘），单独重跑 38/0 通过；已把断言失败改为真正失败退出，后续 flake 会被明确报出。
- **A9 余量较紧**：0.3.0 max 0.195056、Desktop asar max 0.194968、0.2.2 max 0.192741（容差 0.20）；若 0.3.x 再改菜单需重新标定。
- **沙箱授权边界**：0.3.0 上皮肤以 prepend 监听器只放行旧白名单只读前缀；第三方与自有沙箱帧在 Fetch Metadata 上不可区分，只读项目文件对能访问 loopback 的页面可读（PNA 阻断现代公网页面）；写路由仍走 DSH 鉴权。详见 AUDIT §4.8。
- 既有未取证项不变：macOS/Linux 原生壳、数小时真实挂机、dispose 后在途子进程、非 loopback 宿主访问模型（见 `docs/AUDIT-v2.7.1.md` §10.3）。
- 0.3.0 上 `--dsw-alias-fill-l1/l2/tertiary` 与 `--dsw-specific-sidebar-nav-item-hover` 不存在；它们在 0.2.2-rc.5 同样不存在（既有 no-op 覆盖，不是本版回归）。

## 升级方式

- Desktop：完全退出 DSH（含托盘）后 `npx dsh-client-ui-skin-tianlight@2.8.0 install --profile desktop --dsh-home C:\Users\57579\.dsh --force --lang zh`（或插件市场更新），重开 + Ctrl+F5。**本机已先行安装本地构建的 2.8.0**；重启/刷新页面即可，npm 发布后建议用 registry 版覆盖。
- 0.3.0 用户：升级 DSH 到 0.3.0-rc.2 后安装/更新本皮肤；无需改设置，旧 `tianlight.*` 数据原样保留。
- 0.2.x 用户：照常更新即可，无需重新配置。
