# 架构（v2.2.0 现状）

本文件描述 **当前** 结构，不是版本流水账。按版本记的历史已整体挪到 [docs/HISTORY.md](docs/HISTORY.md)（内容未删改）。

`tools/structure.mjs --strict` 守住这份文档：`src/` 的每个片段、`lib/` 的每个模块、`lib/routes/` 的每个模块、每条路由路径，只要这里没写到就失败。改结构而忘了改这里，`npm run check` 会红。

## 1. 浏览器半：44 个片段拼成一个 ESM

DSH 的客户端插件加载约定是"一个插件只有一个 ESM 文件"（见 `tools/build.mjs` 开头），所以 `src/` 下的片段按固定顺序拼进 **同一个工厂闭包**，产物是 `lib/client.js`。片段之间没有 import，共享同一个作用域——这正是 [docs/DEPS.md](docs/DEPS.md) 记录、并由 `tools/deps.mjs --check` 机械守住的那份耦合（v2.1.6 起接入 `npm run check`）。

| # | 片段 | region | 字节 | 职责 |
| --- | --- | --- | --- | --- |
| 1 | `00-envelope.js` | （外壳） | 1330 | 拼装外壳：`window.__ModuleLoader__.load` + factory/module/exports |
| 2 | `10-constants.js` | constants | 5749 | 常量、`HOST_API` 契约、`TL_BUILD_VERSION`、诊断入口 `note`/`tl5Diag` |
| 3 | `11-platform.js` | platform | 24569 | 模块注册表、TL5 指标/诊断总线、平台环境探测 |
| 4 | `12-schema.js` | schema | 29827 | 设置 schema、默认外观、数据键与 repair 校验（存储/同步见 12b，工程面板见 12c） |
| 5 | `12b-schema-sync.js` | schema | 63735 | 设置镜像与宿主同步：迁移、冲突重放、备份/恢复、跨标签广播；v2.5.0 起运行期的 `tianlight:settings` 外部写入也会对齐模块控制器 |
| 6 | `12c-schema-eng.js` | schema | 14643 | 模块标签/描述与工程面板分区（含 tl5-eng 样式） |
| 7 | `13-i18n.js` | i18n | 16670 | 中英文字典与 `registerTl5Strings` |
| 8 | `20-stylesheet.js` | stylesheet | 19284 | 全部 CSS：玻璃、分区、字体、无障碍、开机动画 |
| 9 | `20b-stylesheet-shell.js` | stylesheet | 40848 | CSS 外壳层：产品 DOM 抬高、字体面板、覆盖层、取景、桥接面 |
| 10 | `20c-stylesheet-glass.js` | stylesheet | 40824 | CSS 桌宠/省电/液态玻璃（三档 + 实时透镜） |
| 11 | `20d-stylesheet-hub.js` | stylesheet | 44161 | CSS 中枢/新表面/开机动画 + installStyles 注入 |
| 12 | `30-wallpaper.js` | wallpaper | 96828 | 壁纸目录/变体/图层/播放设置（场景运行时见 30b） |
| 13 | `30b-wallpaper-scene.js` | wallpaper | 80385 | 壁纸场景运行时：video/image/scene 挂载、播放控制与释放（installScene） |
| 14 | `31-engine-extra.js` | wallpaper engine extras | 56604 | WebWallGL 场景引擎桥与预览 |
| 15 | `32-effects.js` | ambient effects | 41348 | 环境特效（光斑、雨雪、尘埃） |
| 16 | `35-context.js` | smart context | 99750 | 智能情境：时段、天气、专注联动 |
| 17 | `40-companion.js` | companion | 43684 | 桌宠外观、形象库、动作包与聊天记录存储；v2.5.0 起还注册面板「桌宠」分区（总开关）与关闭后的焦点归位（运行时见 40b，职责通道见 40c） |
| 18 | `40b-companion-install.js` | companion | 69310 | 桌宠运行时：拖拽、心情、互动菜单（installCompanion）；v2.5.0 菜单末项「收起桌宠」= 二段确认 → 关闭模块 |
| 19 | `40c-companion-duty.js` | companion | 8503 | 桌宠职责通道：role pack 动作归一化与派发 |
| 20 | `42-life.js` | life rhythm | 52555 | 生活节奏、预算、回忆与延后队列；桌宠关闭时 gate 直接返回 `companion-off` |
| 21 | `44-pet-brain.js` | pet brain | 26187 | 桌宠权限模型、能力分级与提示词常量 |
| 22 | `44b-pet-state.js` | pet brain | 49458 | 桌宠状态：存储、权限/暂停/配额、审计、本地回复；`petCompanionOff()` 是「模块是否关着」的唯一写法 |
| 23 | `44c-pet-llm.js` | pet brain | 29567 | 桌宠 LLM 通道：适配器、能力调用、聊天/历史/上下文；桌宠关闭时主动说话早退且不写审计 |
| 24 | `44d-pet-mind.js` | pet brain | 32409 | 桌宠私密思考引擎：预算、思考、tick 与 API；`companion-off` 作为可读跳过原因 |
| 25 | `48-pet-agent.js` | pet agent | 23685 | 桌宠接入 DSH Agent（受控） |
| 26 | `50-rheostat.js` | reasoning rheostat | 20501 | 推理滑杆（只影响本会话展示） |
| 27 | `55-lowpower.js` | low power | 10650 | 省电模式：三输入一决策，暂停壁纸与镜像 |
| 28 | `56-appearance.js` | appearance | — | 浅色/深色外观：DSH 主题偏好读写、随天光调度、揭开动效、右上角开关 |
| 28 | `57-glass.js` | glass opacity | 17730 | 液态玻璃三档与深度、v2.2.0 实时渲染开关 |
| 30 | `58-legibility.js` | legibility | 25156 | 可读性对比/字号/字距 |
| 31 | `59-splash.js` | splash | 25280 | 开机动画：`splashPlan` 单点决策 + 简洁 A 版 |
| 32 | `59b-splash-film.js` | （splash 长片） | 35573 | 18.5 秒长片（WebGL/WAAPI，自带硬停与释放） |
| 33 | `59c-splash-film-runtime.js` | splash | 67430 | 长片运行时：WebGL 场景 / Canvas 字形 / 时间线（createSplashFilmRuntime） |
| 34 | `59d-splash-film-install.js` | splash | 7975 | 长片安装与降级：挂载、跳过、清理（installSplashFilm） |
| 35 | `60-zones.js` | zone framing | 12967 | 分区取景（主图/轨道） |
| 36 | `65-bridge.js` | selector bridge | 17988 | 运行时选择器桥：slot → 产品 `data-*` → 类名后缀 |
| 37 | `70-sidebar.js` | wallpaper sidebar | 59630 | 壁纸面板 i18n、分享/导入导出编解码助手（组件见 70b） |
| 38 | `70b-wallpaper-sidebar-panel.js` | wallpaper sidebar | 152600 | 壁纸面板 React 组件 WallpaperPanel：来源/清单/图层/播放/库（约 3850 行） |
| 39 | `72-we-library.js` | we library | 60116 | Wallpaper Engine 库与场景选择 |
| 40 | `76-role-hub.js` | role hub | 74825 | 角色中枢 i18n 字典、常量与通用助手（运行时见 76b） |
| 41 | `76b-role-hub-install.js` | role hub | 181030 | 角色中枢运行时：全屏 overlay、各卡片与状态（installRoleHub，约 3800 行） |
| 42 | `90-font.js` | font panel | 32193 | 字体面板（内置字体清单/拖拽） |
| 43 | `95-a11y.js` | accessibility | 20675 | 无障碍（键盘、焦点、对比度） |
| 44 | `99-apply.js` | apply | 17203 | `apply(ctx)`：按固定顺序安装/注册每个模块，单例与热重载 |

依赖表、跨片段引用清单和"新增引用就失败"的门禁见 [docs/DEPS.md](docs/DEPS.md)。

拆分边界（哪些能按顶层声明机械切、哪些是单一巨型安装器/组件只能阶段 2 重构）与逐文件切点见 [docs/SPLIT-PLAN.md](docs/SPLIT-PLAN.md)；切分工具 `tools/split-fragment.mjs` 强制同名 region、连续区间与顶层边界。

## 2. 宿主半：模块

| 模块 | 职责 |
| --- | --- |
| `lib/index.js` | 入口：两道同源围栏（`isSameOriginRequest`、`isSandboxedRead`）、DSH 0.3.0 授权桥接（`sandboxAuthPolicy` + 前置 `webserver/authorize` 监听，见 `lib/sandbox-auth.js`）、`HOST_API`/`BUILD`、持久化数据初始化、**唯一的派发表**、`bindRoutes`、`apply` |
| `lib/sandbox-auth.js` | v2.8.0：DSH 0.3.0+ webserver 授权适配——仅对不透明沙箱帧的只读 scene/web 资源（`_engine/webwallgl.js`、`_scene-frame`、`_scene-project/`、`_web-project/`、`/api/we-wallpaper/web/`）返回 `anonymous` 并前置放行；写路由与其余路径仍走 DSH 原生鉴权 |
| `lib/media-types.js` | 扩展名/媒体类型、`safeJoin`、`SAFE_NAME`、`ROUTE`、文件大小 |
| `lib/http-media.js` | `sendJson`/`sendText`/`servePath`/`serveTextFile`/`parseRange`（Range 与 SVG CSP 沙箱都在这里） |
| `lib/host-paths.js` | 持久化数据目录 `<profile.dir>/tianlight`、legacy 数据一次性复制 |
| `lib/upload.js` | 上传接收、目录、清单 |
| `lib/settings-store.js` | 设置持久化（GET/HEAD/PUT/DELETE） |
| `lib/bundle.js` | 设置包导出（GET/HEAD）与导入（POST） |
| `lib/media-cache.js` | 帧缓存（DELETE/GET/HEAD/POST） |
| `lib/transcode.js` | ffmpeg 转码与状态、`derived/` 产物 |
| `lib/scene-project.js` | WebWallGL 场景项目解析 |
| `lib/web-project.js` | Wallpaper Engine 网页项目 |
| `lib/weather-proxy.js` | 天气代理（只读） |
| `lib/pet-chat.js` | 桌宠 AI 对话（POST `_pet-chat`，固定系统提示词与预算）与只读模型目录（GET `_pet-models`）；v2.2.0 按 provider+model 解析 |
| `lib/fingerprint.js` | 安装指纹（版本、哈希、安装方式） |
| `lib/we-wallpaper/host.mjs` | 内置 Wallpaper Engine 桥（`WE_API_PREFIX`） |
| `lib/scene-frame.html` | 场景适配 iframe（CSP 沙箱） |

## 3. 路由表（挂载在 `/skin-tianlight` 下）

所有路由先过同一道同源围栏 `isSameOriginRequest`；"沙箱读取豁免"只对 GET/HEAD 且只对下列四条路径生效（`SANDBOXED_READ_PATHS`）：`_engine/webwallgl.js`、`_scene-project/`、`_web-project/`、`_scene-frame`。

写入路由在通用 GET/HEAD 门禁 **之前** 求值（各自管方法与响应），读取路由在门禁 **之后**；前缀按表中顺序匹配；最后是包内资产回退。

| 路径 | 方法 | 模块 | 同源 / 沙箱 |
| --- | --- | --- | --- |
| `_we-roots` | GET / POST | `lib/routes/wallpaper.js` | 围栏；无豁免 |
| `_settings` | GET / HEAD / PUT / DELETE | `lib/routes/settings.js` | 围栏；无豁免 |
| `_bundle` | GET / HEAD / POST | `lib/routes/settings.js` | 围栏；无豁免 |
| `_import` | POST | `lib/routes/settings.js` | 围栏；无豁免 |
| `_frame-cache` | DELETE / GET / HEAD / POST | `lib/routes/frames.js` | 围栏；无豁免 |
| `_frame-cache/status` | GET / HEAD | `lib/routes/frames.js` | 围栏；无豁免 |
| `_transcode` | POST | `lib/routes/frames.js` | 围栏；无豁免 |
| `_transcode/status` | GET / HEAD | `lib/routes/frames.js` | 围栏；无豁免 |
| `_pet-chat` | POST | `lib/routes/pet.js` | 围栏；无豁免 |
| `_pet-models` | GET / HEAD | `lib/routes/pet.js` | 围栏；无豁免 |
| `_upload` | POST | `lib/routes/media.js` | 围栏；无豁免 |
| `_manifest` | GET / HEAD | `lib/routes/media.js` | 围栏；无豁免 |
| `_wallpapers` | GET / HEAD | `lib/routes/wallpaper.js` | 围栏；无豁免 |
| `_engines` | GET / HEAD | `lib/routes/engine.js` | 围栏；无豁免 |
| `_weather` | GET | `lib/routes/weather.js` | 围栏；无豁免 |
| `_fingerprint` | GET | `lib/routes/settings.js` | 围栏；无豁免 |
| `_engine/webwallgl.js` | GET / HEAD | `lib/routes/engine.js` | 围栏 + 沙箱读取豁免 |
| `_scene-frame` | GET / HEAD | `lib/routes/engine.js` | 围栏 + 沙箱读取豁免 |
| `_scene-project/<root>/<dir>/<file>` | GET / HEAD | `lib/routes/scene.js` | 围栏 + 沙箱读取豁免；CORS `*` |
| `_web-project/<root>/<page>` | GET / HEAD | `lib/routes/webproject.js` | 围栏 + 沙箱读取豁免 |
| `uploads/<file>` | GET / HEAD | `lib/routes/media.js` | 围栏；Range |
| `derived/<file>` | GET / HEAD | `lib/routes/frames.js` | 围栏；Range |
| `ext/<rootIndex>/<file>` | GET / HEAD | `lib/routes/wallpaper.js` | 围栏；Range |
| `<asset>`（回退） | GET / HEAD | `lib/routes/media.js` | 围栏；Range |

九条 `lib/routes/*.js` 都只导出 `{ exact, prefix }`（外加少量共享纯函数）；`lib/index.js` 按原顺序把它们组装成派发表，这个顺序由 `tools/host-fuzz.mjs` 对 2.1.7 构建逐条比对（122 个场景的状态码、9 个契约响应头、归一化响应体）。

## 4. 开机动画：结构与全部结束方式

- **决策**：`splashPlan()` 是唯一决策点（v2.1.7 合并了原先三处重复守卫），输入 style（`long-once` / `long` / `simple` / `off`）、本会话是否已播、`prefers-reduced-motion` + 显式 `forceMotion` 覆盖、低电量、今日是否已播长片；输出 `{ mode: none|simple|long, reason, style }`。
- **简洁 A 版**（`59-splash.js`）：1.7s 时间线，3s 硬停。
- **长片**（`59b-splash-film.js`）：18.5s，23.5s 硬停；失败回退简洁版；自带 WebGL/AudioContext 释放与 `dispose`。
- **结束方式**：自然结束（1.7s / 18.5s）、硬停（3s / 23.5s）、用户跳过（pointerdown / keydown，含 Esc）、`reduced-motion`、低电量、每会话一次（sessionStorage）、每日一次（localStorage）、长片失败回退、异常清理（错误监听 + 幂等 cleanup）、插件卸载 `dispose`。
- **时长常量**：`SPLASH_DURATION_MS`/`SPLASH_HARD_STOP_MS`（简洁）、`SPLASH_FILM_DURATION_MS`/`SPLASH_FILM_HARD_STOP_MS`（长片，仍由 `tools/test.mjs` 断言）。

## 5. 安装器与用户数据

- **安装器**：`bin/cli.mjs`（install / uninstall / doctor）→ `bin/installer.mjs`。把发布包文件复制到 `<DSH_HOME>/profiles/<profile>/node_modules/dsh-client-ui-skin-tianlight`，在 profile 的 `package.json` 登记 `dsh.profile.bundles`，备份到 profile 的 `.tianlight-installer/`。卸载只移走插件文件，用户数据保留。
- **用户数据**：`<profile.dir>/tianlight`（由 `lib/host-paths.js` 决定）：设置、`uploads/`、`derived/`、`state/`、`we-roots.json`、`migration.json`。legacy 的"插件目录内数据"只复制一次、不删除。
- **运行时资产**：`assets/` 与 `vendor/` 由宿主半经 `/skin-tianlight/<file>`（Range）与 WE 前缀提供；`assets/bg-4k.mp4`、`assets/cat.png` 是发布包内置的两个演示媒体。

## 5.1 液态玻璃 v2.2.9：宿主不许滤镜，伪元素负责玻璃

- **宿主（`[data-tl-sidebar-col]` / `[data-tl-wall]` / `[data-tl-settings]` / `[data-tl-hub-panel]` / `[data-tl-menu]` / `[data-tl-composer]`）**：只允许低 alpha `background-color`、`isolation: isolate`、`box-shadow`；禁止 `filter` / `backdrop-filter` / `transform` / `will-change`。这些属性会让宿主成为产品自己的 `position: fixed` 子元素（侧栏开关、tooltip）的包含块，即 v2.2.5 的「开关跑到品牌图标上」回归。
- **`::before`**：唯一的模糊层。`position:absolute; inset:0; border-radius:inherit; z-index:-1; pointer-events:none`，大面板可以带 `backdrop-filter`；它不是 fixed 子元素的祖先。整窗 frame、`[data-tl-liquid-fallback]`、scrim、`[data-tl-scene]` 以及这些节点的伪元素永远禁止 blur。
- **`::after`**：只画渐变边缘光：1px `padding` + `mask-composite: exclude`，左上亮、右下回光，不是均匀白线；不使用 `border` 或 1px 阴影环。
- **深度/实时**：soft/real/frosted 只改 blur、saturate、tint；实时关闭、低电量、15fps 一律 `backdrop-filter: none` 并加深 tint。深度非 `off` 且用户没有显式关过实时时，实时默认开启。
- **场景与遮罩**：`[data-tl-scene]::after` 只属于时段暗化，不画玻璃；壁纸面板 scrim 透明，hub 遮罩 0.18，抽屉 ≤0.12，模态 ≤0.20，全屏遮罩无 blur。
- **透镜**：仅 composer。按元素实际像素生成圆角边缘带位移图（中心 128/128 零位移），ResizeObserver + rAF 更新；关闭实时或卸载时销毁 filter。
- **回归门禁**：`tools/check-css.mjs` 断言宿主无 filter、frame/场景/遮罩无 blur、scene 无玻璃表面；`tools/test.mjs` 断言 bridge 不再把 `data-sidebar-collapsed` 映射到绘制目标，以及 lens 图按尺寸生成。

## 5.2 v2.3.0 外观模式：唯一真相是 DSH 的主题偏好

- **为什么不另起炉灶**：DSH 自己的菜单、对话框、代码高亮、hovercard 全部读它自己的 `--dsw-*` 两套色板，只有 `body[data-ds-dark-theme]` 翻转它们才会跟着翻。皮肤若自建一个 `data-tl-mode`，必然出现「皮肤是浅的、控件是深的」；因此天光**只写 DSH 的偏好**（`ctx.theme.setTheme("light"|"dark")`），从不直接设置/移除 `body[data-ds-dark-theme]`。
- **三个入口，各管一件事**（都在 `11-platform.js`）：
  - `tl5Scheme()`：读**当前**是浅还是深（每次实时读 `body[data-ds-dark-theme]`，不缓存快照）；
  - `tl5OnScheme(fn)`：模式翻转时重算（一个共享 MutationObserver、rAF 合并、只在值真的变了才回调）；`58-legibility` / `70b` / `90-font` / `32-effects` 都挂在这里重算颜色，删掉了各自的私有监听；
  - `tl5ThemeService()` / `tl5OnThemeChange(fn)`：主题服务与 `theme/change` 事件的唯一访问器（服务由产品插件在本插件之后挂载，所以 `apply()` 时用 `ctx.inject(["theme"])` 等它，而不是 `ctx.get`）。
- **偏好模型**：`tianlight.appearance = { v, mode: follow|light|dark|sky, sky:{source,lightAt,darkAt}, transition, wallpapers }`，走现有 localStorage + 12b 宿主同步；`follow`（默认）**不写** `setTheme`，所以老用户升级后观感完全不变。启动时也**不写**（DSH 的 boot-theme 已保证首帧正确）；`sky` 若跨过边界，在启动帧之后再对齐。
- **冲突规则**：天光自己的写入记 `selfWrite = {target, at}`；`theme/change` 到来时若目标不同或距自写 >1.5s，判定为用户在 DSH 设置里手动改了 → 天光切回 `follow` 并提示一次，绝不把用户的选择写回去。
- **随天光**：日出/日落来自天气模块的同一次 Open-Meteo 请求（`daily=sunrise,sunset`，不新开网络链路；失败/无定位回落手动时间）；只在边界时刻用一个 `setTimeout` 调度，`visibilitychange` 回前台重算，**不轮询**。
- **可读性双向护栏**：`tl5SampleWallpaperLuma()` 取壁纸中间阅读区（x 25–75%、y 12–88%）的 WCAG 相对亮度 `L`；浅色写 `--tl-day-lift`（`clamp((0.42-L)/0.32,0,1)`，采样不到取 0.55）驱动晨雾，深色写 `--tl-night-lift`（`clamp((L-0.38)/0.30,0,1)`）驱动夜雾。深色 `L ≤ 0.38` 时 lift=0，**mid/暗壁纸与 v2.2.x 像素一致**（发版基准对比的通过条件）。采样只在换壁纸（600ms/1.5s 各一次）、模式切换、回到前台时跑，**不轮询视频帧**。
- **不迁移 `overrideTokens`**：现有 `!important` token 覆盖在 0.2.0–0.2.2 全系验证过，迁移风险大于收益；将来若产品移除内联 token 覆盖再迁移（备忘，不在 v2.3.0 做）。
- **可读性表面（v2.4.0）**：壁纸雾解决的是「正文压在壁纸上」，但**侧栏与对话区不在** `[data-tl-wall]` / `[data-tl-font-panel]` 的护栏作用域内，深色 × 亮壁纸时侧栏只有 **2.47:1**（issue #2）。2.4.0 在同一套采样/阈值/滞回上扩出每区域底色，不新开体系：
  - 状态只有一个键：`tianlight.surfaces = { v:1, guard: auto|strong|off, sidebar:{alpha:null|0..1}, workspace:{alpha:null|0..1} }`；`alpha:null` = 沿用公式（浅色侧栏 `0.80+0.20*day-lift`，其余 0），所以默认观感与 2.3.1 逐像素一致。schema v6 负责坏值修复，进宿主同步，**不进** `TL5_DATA_KEYS`。
  - 渲染契约：两个 CSS 变量 `--tl-surf-sidebar` / `--tl-surf-workspace`（0–1）+ 两个派生填充色 `--tl-surf-sidebar-fill` / `--tl-surf-workspace-fill`（只在 token 块里声明，组件规则只吃 `var()`）；属性 `body[data-tl-surf-guard="auto|strong|off"]` 与 `body[data-tl-surf-boost~="sidebar"]` / `~="workspace"`（空格列表，便于将来加区域）。**只改 alpha 与既有 `--tl-legibility-shadow`**：没有新增 `backdrop-filter` / `filter` / `transform` / `will-change`。
  - 硬上限：侧栏 0.62、对话区 0.58、面板维持 `LEGIBILITY_FILL_ALPHA` 0.40；`strong` 每区域 +0.08，绝对天花板 0.72。上限抬的是**护栏能写到多深**，不是把出厂公式压下去（浅色侧栏公式本来就在 0.80–1.00）。
  - 算法：每个区域取该区域背后的矩形（`getBoundingClientRect`，画布按视口比例映射）做亮度聚类，取最亮/最暗 8% 簇（与 `tools/contrast-probe.mjs` 同口径）；深色主题用亮簇、浅色用暗簇算最不利对比度；低于目标（`auto` = 阈值，`strong` = 阈值 + 1.5）就二分求最小 alpha，`off` 完全不介入。滞回沿用既有 0.25 带：只有明确高过阈值才退出。区域衬底生效时把 `--tl-night-lift` 的全页贡献压到 0.5×（`--tl-surf-fog-scale`），优先解决文字底下那一层。
  - 对话区宿主：`src/65-bridge.js` 按 Slot 名打 `data-tl-conversation`（`conversation.view` → `conversation.session` → `conversation.content` → `main.conversation`），拒绝包含侧栏的节点（那就是 frame）；找不到就 fail-soft，面板写明「此版本 DSH 未提供对话区宿主」并置灰滑杆，绝不做成「看起来能调、实际没效果」。
  - 现场自检：分区里的「检查当前画面」手动全量采样三处（不等 1.5 s 节流）并给出真实比值；「按结果加深」把两个区域写到刚好达标 + 0.1 余量。没有壁纸帧 / 视频 `readyState < 2` / 采样失败 → 显示「暂不可测」及原因，**不给假数字**。
- **门禁**：`check-css` 断言明暗 token 块对称、组件规则不出现新裸色（存量基线在 `tools/css-color-baseline.json`）、`::view-transition-*` 只出现在外观片段；`test.mjs` 覆盖模式校验/日落边界/跨午夜/冲突规则/晨雾与夜雾公式，以及 v2.4.0 的护栏决策表（auto/strong/off、方向、上限、滞回、空采样、`null` 回退）与配方 v3 的 `surfaces` 段校验。

## 5.3 v2.5.0 桌宠总开关：一个模块开关，两个入口

- **唯一真相**：桌宠的显隐就是 `MODULE_DEFS` 里 `companion` 这个模块开关，即 `tianlight.modules`（`moduleController.set("companion", on)`）。**没有**第二个「是否显示」存储键、**没有** `display:none`、**没有** body 属性假关闭；关掉 = 走模块运行时的 `disable()` → 复用 `installCompanion()` 返回的 disposer（DOM、指针/缩放监听、idleTimer、nearTimer、气泡、i18n 订阅、聊天/历史浮层、duty 气泡、视频、`globalThis.tianlightPetActions`/`PetChats` 全部一起走）。schema 仍是 v6，本轮不新增设置键。
- **两个入口**：壁纸面板新增「桌宠」分区（`registerTl5PanelSection({ id:"pet", order:640 })`，`✦` 不占用 ⑦/⑧ 的工程区编号）——开关是双向的，也是桌宠收起后唯一可靠的回来路径；桌宠互动菜单末项「收起桌宠」是快捷入口，**二段确认**（第一次只是把标签换成「确认收起？」并起 3s `later()` 计时器，第二次才真的关）。
- **关闭后完全安静**：`petCompanionOff()`（`44b-pet-state.js`）是「模块是否关着」的唯一写法；`petMindSafety()` 增 `companion-off`（60s `petMindTick` 与 `petMindThink` 两条路径都被挡，`petMindStatus()` 把它作为可读 `skipReason` 暴露），`petMaybeProactive()` 关闭时**在审计之前**直接返回 false，`lifeGate()` 返回 `{ allow:false, reason:"companion-off" }` 且**不排队、不消耗预算**。用户存的「自主思考已启用」偏好不动，只是被闸门挡住，开回来即恢复。
- **数据全留**：disposer 不清 `dsh-tianlight:cat:v1` / `tianlight.petChats.v1` / `tianlight.petMind.v1` / 权限 / 形象。
- **焦点与提示**：关闭瞬间若焦点在被移除的按钮上，移到 `[data-tl-wall-handle]`（存在且在屏内）否则回 `<body>`；瞬时提示走常驻层的共享 live region（`tl5Announce`，`role="status"`），不挂在桌宠自己的 DOM 上（气泡会随 DOM 一起卸载）。
- **跨窗口**：`12b-schema-sync.js` 的 settings runtime 在 `tianlight:settings` 事件上补了一条 `reconcileSettingsConsumers(["tianlight.modules"])`，所以 A 窗口收起后 B 窗口数秒内也收起（此前只有启动与宿主导入两条路径会 reconcile，运行期只有 localStorage 被写回、运行时没对齐）。监听器由同一个 always-on effect 持有，disposer 里成对移除；对齐写入用 `settingsSuppressMirror`，B 窗口不会把刚收到的值回推宿主。

## 6. 兼容策略与每日巡检

- 三处声明必须一致（`package.json` 的 `engines.dsh` + 官方包 peer、`skin.json.dshCompatibilityRange`），由 `tools/test.mjs` / `tools/audit.mjs` / `tools/verify.mjs` 守住；DSH 只读 `engines.dsh`/peer，不读 `dshCompatibilityRange`。
- 支持范围：DSH **0.2.0 / 0.2.1 / 0.2.2 / 0.3.0**（含 rc/alpha）**已实测**：最新实测到 **0.3.0-rc.2**（v2.8.0，主验收）与 0.2.2-rc.5（回归）；0.3.0-alpha.1/rc.1、0.2.0-rc.2、0.2.1-rc.5、0.2.2-rc.1、0.2.3-alpha.3 均有运行时记录。**0.4.x 暂不支持**（未验证前上限 `<0.4.0-0`，门禁拦下）。0.3 的差异/处置/清单见 [docs/COMPAT-0.3.0.md](docs/COMPAT-0.3.0.md)，验收见 [docs/ACCEPTANCE-v2.8.0.md](docs/ACCEPTANCE-v2.8.0.md)，审计见 [docs/AUDIT-v2.8.0.md](docs/AUDIT-v2.8.0.md)。
- 发布侧：tag 必须**一个一个推**；单次 push 超过 3 个 tag 时 GitHub 不产生 push 事件，`release.yml` 不会启动。推完用 `node tools/verify-tag-run.mjs <tag>` 确认 run 存在（`tools/release.mjs` 的收尾提示与 `PUBLISH.md` 都写了这条）；补发走 `workflow_dispatch` 的 `tag` 输入，不动 tag。
- 每日巡检：`.github/workflows/dsh-canary.yml`（npm `next`、`alpha`、最新已测版本对照；三个工具 + 范围判断；越界开 issue）；策略细节见 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) §10。
- 升级前本地复验：`node tools/compat-matrix.mjs --dsh …`、`node tools/hook-scan.mjs --self-check`、`node tools/upgrade-check.mjs`、`node tools/smoke-dsh.mjs --dsh …`。

## 7. 发布流程

`dev`（开发）→ CI 全绿（`.github/workflows/check.yml` 的 Node 20/22 × Linux/Windows 静态矩阵，外加每日 `dsh-canary`）→ `ff` 合并到 `main` → `node tools/release.mjs`（bump 版本、写 RELEASE-NOTES、CHANGELOG、快照、提交、annotated tag、本地打包）→ 推 tag → `release.yml` 发布 GitHub Release → npm 发布 → `tools/verify-install.mjs` 用 SHA256SUMS 对照（v2.1.5 为 48/48；v2.1.8 因 9 个路由模块变为 57）。

## 8. 测试与门禁速查

| 命令 | 作用 |
| --- | --- |
| `npm run check` | build → test → structure → deps → audit → css → verify → i18n（CI 同款） |
| `npm run upgrade` | upgrade-check + hook-scan 自检 |
| `npm run compat` | 多版本静态兼容矩阵 |
| `node tools/smoke-dsh.mjs --dsh …` | 真实 DSH + headless Chrome 运行时冒烟（4 条断言） |
| `node tools/host-fuzz.mjs --old …` | 两个构建的宿主路由等价验证（状态码/9 个响应头/归一化响应体） |
| `node tools/canary-matrix.mjs` | 巡检矩阵解析（npm next/alpha + 最新已测） |
| `node tools/deps.mjs [--check]` | 片段依赖清单与跨片段引用门禁 |
| `node tools/agent-check.mjs` | 单分片快速检查（构建到 diag/tmp） |
