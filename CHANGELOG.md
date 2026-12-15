# 更新日志

本文件由 `node tools/release.mjs --note "…"` 维护；条目按版本倒序，格式参考 Keep a Changelog。

## [2.8.0] - 2026-12-15

### 发布说明

- **适配 DSH 0.3.0**：模型目录 `remote.session.modelCatalog` → `remote.models.catalog`（推理滑杆双路径）；React 19 由 `@deepseek-ai/dsh-client-ui-react` 提供（插件仅用 `require("react")` / `createRoot`）；宿主路由、`llm`/`agentDefaultModel`/`profileContext` 服务与 `session/*` Remote 核对兼容。
- **0.3.0 webserver 授权桥**：升级真机后发现 0.3.0 对不透明沙箱帧的跨站只读请求在插件 handler 前 403；新增 `lib/sandbox-auth.js`，仅以 prepend `webserver/authorize` 监听器放行 0.2.x 既有白名单（`_engine/webwallgl.js` / `_scene-frame` / `_scene-project/` / `_web-project/` / `/api/we-wallpaper/web/`，仅 GET/HEAD、仅不透明/无 Origin），并补 CORS 头；写路由与其它路径仍走 DSH 鉴权，0.2.x 行为不变。
- **兼容范围**：`engines.dsh` / 官方 peer / `skin.json.dshCompatibilityRange` 统一加 `>=0.3.0-0 <0.4.0-0`；`dshCompatibility="0.3.0rc2"`；`dshCompatibilityTested` 增加 0.3.0-alpha.1 / rc.1 / rc.2；0.4.x 继续拦下。原 2.7.3 的 `engines` 不含 0.3，升级后的本机 DSH 会跳过它，2.8.0 已修复。
- **A9 双版联合标定**：0.3.0 新模型菜单改变暗色 2% 文字簇；`menu/dark` 上报系数 1.34 → 1.26（0.2.2-rc.5 + 0.3.0-rc.2 两套干净矩阵联合标定）。重标后 0.3.0 172/172 max 0.195056（Desktop asar 0.194968）、0.2.2 172/172 max 0.192741。只改上报值，不改决策/像素。
- **验证工具**：`smoke-dsh` 断言失败现在真正失败退出（此前 `[FAIL]` 仍可能 `smoke: PASS`）；新增真实 WE web 工程沙箱断言；`upgrade-check` 接受 `ui-react` 的 React 提供方；`compat-matrix`/`upgrade-check` 模型目录契约接受 0.2.x/0.3.0 两种 Remote；`dsh-canary.yml` Node 22 → 24；`guide-diff` 文档路径修正。
- **验证**：`npm run check` 237 tests；compat-matrix 8 构建全 COMPATIBLE；本机 Desktop 0.3.0-rc.2 asar 与 0.2.2-rc.5 完整 ON 矩阵 / A9 裁判 / contrast / component / panel-lab（14 状态）全 PASS；base smoke 39/0（含真实 WE web 入口+JS 资源沙箱断言）；0.3.0-alpha.1/rc.1、0.2.0-rc.2、0.2.1-rc.5、0.2.2-rc.1、0.2.3-alpha.3（一次 flake 后重跑）基础 smoke 38/0；`guide-diff` 0 unseen。
- **限制**：真实桌面窗口外观未截图；0.3.0 正式版未发布；桌宠 Agent/WE 场景交互在 0.3.0 仅静态核对 + 页面 smoke（WE web 入口+资源已实跑）；alpha.3 一次守卫超时 flake 重跑通过；A9 余量 0.005；沙箱只读边界见审计。详见 `RELEASE-NOTES-v2.8.0.md`、`docs/ACCEPTANCE-v2.8.0.md`、`docs/AUDIT-v2.8.0.md`、`docs/COMPAT-0.3.0.md`。

## [2.7.3] - 2026-12-07

### 发布说明

- 热修：v2.7.1 从 Wallpaper Engine 库手选时会把分模式壁纸槽位写成裸数字 id，而目录 id 为 `we:<id>`；v2.7.3 让解析器只读兼容这种历史写法（不迁移、不重写、不删槽位），新选择仍写规范 id。`npm run check` 234 tests 全绿。详见 `RELEASE-NOTES-v2.7.3.md` 与 `docs/ACCEPTANCE-v2.7.3.md`。

## [2.7.2] - 2026-12-07

### 发布说明

- 修复「切换浅色/深色时壁纸被旧的『分模式壁纸』槽位还原」：`tianlight.appearance.wallpapers` 增加 opt-in `enabled`（默认 false，旧数据按 false 读取），槽位只在显式开启后参与主题切换；手动选壁纸会同步/清除当前模式的槽位；壁纸面板高级与角色中枢新增「主题壁纸」开关（合并未发布的 v2.7.1 热修）。
- 审计补强：瞬时目录失败不再被误判为壁纸已删除而清空槽位；功能关闭时手动选择绝不写槽位；异步槽位应用加单调令牌，晚到结果不覆盖新选择；配方/分享链接应用不再清空当前模式槽位；多窗口/多标签采纳外部 `tianlight.appearance` 变更而不是写回旧模型。
- 详见 `RELEASE-NOTES-v2.7.2.md`；审计 `docs/AUDIT-v2.7.1.md`；验收 `docs/ACCEPTANCE-v2.7.2.md`；`npm run check` 234 tests 全绿；lab 运行时 26 条主题壁纸守卫断言（38 PASS / 0 FAIL）；可读性 ON 矩阵 A9 裁判 172/172、contrast/component PASS；`panel-lab` 12 状态 0 失败；`compat-matrix` 与运行时 smoke 覆盖 0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 / 0.2.2-rc.5 / 0.2.3-alpha.3；`upgrade-check` / `hook-scan` 在 0.2.2-rc.5 全 PASS。

## [2.7.1] - 2026-12-07（未单独发布，已合并进 v2.7.2）

### 发布说明

- 修复「切换浅色/深色时壁纸被旧的『分模式壁纸』槽位还原」：`tianlight.appearance.wallpapers` 增加 opt-in `enabled`（默认 false，旧数据按 false 读取），槽位只在显式开启后参与主题切换；手动选壁纸会同步/清除当前模式的槽位；壁纸面板高级与角色中枢新增「主题壁纸」开关。详见 `RELEASE-NOTES-v2.7.1.md`。

## [2.7.0] - 2026-12-06

### 发布说明

- 天光 v2.7.0「安静的默认」：可读性/自动护栏默认关闭（新装、缺键、恢复默认外观均为 `off`；显式 auto/strong/off 原样保留，无迁移、无新设置键、阈值不变），功能仍可在 壁纸 → 高级 → 可读性 手动开启；同时完成壁纸面板 UX/性能/可访问性小步优化（首屏当前壁纸+画质、管理按钮收进高级、长列表一次 48 张 + 显示更多、缩略图 lazy/async、请求可取消、关闭后不再异步切壁纸、上传/导入键盘可达、来源 chips aria-pressed、1024×700/900×650 无横向溢出）。发布说明见 `RELEASE-NOTES-v2.7.0.md`，验收见 `docs/ACCEPTANCE-v2.7.0.md`，审计见 `docs/AUDIT-v2.7.0.md` 与 `docs/AUDIT-WALLPAPER-UI-v2.7.0.md`。




























## [2.6.0] - 2026-12-05

### 发布说明

- 天光 v2.6.0「可读性下限」发布说明（发布说明见 RELEASE-NOTES-v2.6.0.md）

### 发布说明

- 天光 v2.6.0 —— 可读性下限（阶段 A）：自动档拆掉「深色 + 极亮壁纸」资格闸门，采样几何 / 雾 / 文字色三处测量链重做，新增像素探针裁判 `tools/model-vs-probe.mjs`（模型自报 vs 探针偏差 ≤ 0.2），面板数字改为真实合成并去掉 0.40 反向着色路径（发布说明见 RELEASE-NOTES-v2.6.0.md；验收见 docs/ACCEPTANCE-v2.6.0.md）

- **阶段 B：玻璃组件**（输入框 / 菜单 / 气泡 / 模型胶囊）：按用户授权的**决策区间闸门**（探针 <6:1 样本 max ≤0.5、中位 ≤0.2、无假/漏触发）开启；B2 标定用「2× 超采样字形掩码 + 逐文字矩形背景 + 祖先层 + 产品材质子层」把决策区间压到 max 0.19 / 中位 0.10，`SURFACES_COMPONENT_READY` 放行输入框与菜单（composer 经用户明确指示开启，实测 0 应用；model/bubble 保持 false）。开/关 89 张矩阵组件矩形内仅 19 px 变化，出厂矩阵 31/32 张 0 差异（**此数已被 C1 出厂复核订正**：那一轮 composer 采样为 `noText`，最终构建在 15 张深色首屏 hero 输入框上按设计加深）、阶段 A 的 7 张 0 差异保持；开启时组件求解 p50 0.8 ms、评估 p50 3.6 ms。菜单值文字与输入框 placeholder 不可达/未建模，如实列在 `docs/ACCEPTANCE-v2.6.0.md` §8。B3 再把字形掩码回到 1×（全覆盖像素数与屏幕一致）并加 γ=0.75 覆盖率尾部校正、空输入框改采产品 `[data-composer-placeholder]` 节点：决策区间 max 0.56 / 中位 0.03（菜单 0.16/0.14、模型 0.16/0.03、输入框一例 0.56），输入框仍未过闸门；并证明浅色占位纯白上限 4.58 属结构性不可达。新增 `tools/component-calibrate.mjs`、`tools/component-diff.mjs`、`tianlightSurfaces.componentDebug()`。**B4（阶段 B 最后一个 bug）**：composer 0.56 的根因是 `[data-tl-composer]::before` 的 `backdrop-filter: blur(14px)`（浅 12px）邻域没有进模型——旧的 `backdropRgb [60,52,40]` 正是 `0.58×[6,12,22] + 0.42×[135,106,66]`，面板合成一直生效；B4 读元素/`::before` 的 computed blur、对 320×180 网格做可分离高斯，再取探针同口径的 55% 背景簇（气泡的均值偏差同源修复），composer 决策区间变为 **0.17 / 0.07**（0 假触发/0 漏触发）、模型 0.08/0.04、菜单 0.16/0.14，全量 max 2.76→1.96；开/关 86 张矩阵 57 px 全是 `applied:0` 光标噪声、0 求解写入，组件 p50 1.3 ms / 评估 p50 4.6 ms。证据 `screenshots/v2.6.0-b4off|b4on`。**C1 质量轮**再把 live 档（`soft/frosted/real + glassLive`）的 `saturate/brightness/contrast` 纳入组件背景模型：live 完整 86 张 / 324 组重标定 composer **0.52→0.33/0.10**、menu **0.40/0.21→0.35/0.17**、model 0.43/0.04（未启用），默认 off 档 324 组不变；live 轮 0 应用；lab 新增 `--glass-depth` / `--glass-live`，`npm run check` 218 tests 全绿。**C1 出厂首屏复核**（no-stub 32 张，`c1factory` vs `v2.6.0`）：15/32 一致；15 张深色场景的 hero 输入框按设计加深（model 4.08→5.03、探针区域 5.79→6.85），2 张 `light-bright-*` 仅产品模型标签 356 px；B4 的「31/32 0 差异」因那轮 composer 采样为 `noText`，在此订正。**C2 复核**：C1 构建在 0.2.3-alpha.3 上复跑 342 组组件对表（composer 0.16/0.07、menu 0.16/0.03、model 0.13/0.04、区域差 ≤0.20）；C1 最终构建六轮主题切换矩阵全部 0 条 >50 ms（6 轮会话 25/26/17，历史 95/96/68 复跑未再现），`tools/smoke-dsh.mjs` 记录长任务相对起点与 settle 前后归类。`npm run check` 218 tests 全绿。

- **最终复测（2026-12-06）**：A9.3 加入「壁纸自己的 2% 极端簇」、A9.4 加入覆盖层（composer typed / menu open）文字簇的只读修正，A9 表 **100/100、max 0.18**，full 86 **172/172、max 0.18**（final7/final8；旧 30 条 typed/menu 偏差收口）。单次评估把区域像素统计与组件兜底采样移进预热，连续两轮完整 ON 矩阵 **86/86 ≤8 ms**（final7 p50 1.8 / max 6.3，final8 p50 1.4 / max 3.9）；主题切换 final7 **28/25/17 ms**、final8 **27/27/18 ms**、alpha.3d **38/30/20 ms**，全部 **0 条 >50ms**，`tianlightAppearance.timing()` 拆解证明皮肤 persist/notify ~0.1ms、长任务只来自宿主 `setTheme`。`tools/contrast-probe.mjs` 按真实对话画面判定区域适用性，full 86 矩阵从 6 FAILURE(S) 收到 **exit 0**（六条真实验收区域仍全部测量通过）；`tools/component-calibrate.mjs` 新增 `--enabled composer,menu`，启用集合内整体 **PASS**，bubble n=0 如实记 **not-applicable**（不是 PASS，阈值未降）；`tools/smoke-dsh.mjs` 清理 Lexical composer 草稿、对 alpha.3 第 1 轮 dialog 做重试 + reload 兜底、typed/menu 抓图前触发一次正常评估，alpha.3d 复跑 **6/6 轮、342 组、switch 0 条**。新增 `tools/probe-noise.mjs`、`tools/a9-table.mjs`；`npm run check` **221 tests 全绿**。未发版、未打 tag、main 仍为 v2.5.1。

## [2.5.1] - 2026-12-05

### 发布说明

- 天光 v2.5.1 —— 文档补丁：把 v2.5.0 的发布事实写进 README（发布说明见 RELEASE-NOTES-v2.5.1.md）

## [2.5.0] - 2026-12-04

### 发布说明

- 天光 v2.5.0 —— 桌宠总开关：收起后就真的不在了（发布说明见 RELEASE-NOTES-v2.5.0.md）

## [2.4.0] - 2026-12-04

### 发布说明

- 天光 v2.4.0 —— 可读性表面：侧栏与对话区可分别调底色厚度，深色 × 亮壁纸侧栏 2.47:1 → 6.33:1（发布说明见 RELEASE-NOTES-v2.4.0.md）

## [2.3.2] - 2026-12-04

### 发布说明

- 天光 v2.3.2 —— DSH 0.2.3-alpha.3 兼容实测（纯补丁，不改功能）（发布说明见 RELEASE-NOTES-v2.3.2.md）

## [2.3.1] - 2026-11-25

### 发布说明

- 天光 v2.3.1 —— 场景录制不再产出坏视频（结构校验 + 4K 录制）（发布说明见 RELEASE-NOTES-v2.3.1.md）

## [2.3.0] - 2026-11-20

### 发布说明

- 天光 v2.3.0 · 浅色/深色可切换 + DSH 0.2.2-rc.5 适配（发布说明见 RELEASE-NOTES-v2.3.0.md）

### 新增

- **四模式外观**：唯一真相是 DSH 自己的主题偏好（`ctx.theme.setTheme()`），天光不直接设置 `body[data-ds-dark-theme]`；「跟随 DSH」（默认）不写任何偏好，升级后观感不变。
- **随天光**：复用天气模块同一次 Open-Meteo 请求的 `daily=sunrise,sunset`，只在边界时刻用一个 `setTimeout` 调度（不轮询）；无定位/失败回落手动时间（默认 06:30/18:30）。
- **三个入口**：右上角 30px 玻璃开关（单击浅↔深、右键/长按 450ms 四模式菜单、太阳↔月亮形变）、角色中枢「外观」卡片（模式/来源/时间/动效/分模式壁纸）、快捷键 Alt+L（读屏播报）。
- **揭开动效**：以点击点为圆心的圆形揭开（View Transitions，620ms）；支持「柔和」（320ms 过渡）与「关闭」；减少动态/省电/15fps 直切。
- **分模式壁纸**：浅色/深色各一个库条目槽位，模式翻转时沿壁纸库同一条应用路径切换；默认关闭时零影响。
- **双向可读性护栏**：浅色「晨雾」按壁纸亮度 `--tl-day-lift` 叠加（中央最多约 0.44，亮壁纸几乎为零）；深色「夜雾」`--tl-night-lift` 仅在 L>0.38 时生效（中/暗壁纸像素与 v2.2.x 一致）。
- **浅色「晴空」重做**：白玻璃 tint 0.40（随 dayLift 到 0.60）、饱和度 1.8→1.15、更深的发丝线、正午天空底、DSH 半透明白面 0.18–0.30→0.40–0.60、浅色侧栏在所有玻璃档位都有磨砂白底（`--tl-sidebar-fill`）。
- **rc.5 适配**：skin.json 声明 `0.2.2rc5` 并把 `0.2.2-rc.5` 加入实测列表；`CONTENT_REFUSED` 映射为 `refused`（HTTP 422、丢弃半截回答、桌宠提示「这个话题模型不方便回答」）。

### 修复

- **字号同步从 0.2.1 起静默失效**：`theme.setFontSize` 在 0.2.1+ 是 `(role, px)`，旧代码传单参被当成 role 后抛错被吞；现在按 `Function.length` 选签名、尺寸取整并夹在 10–22、种子读 `getTheme().fontSizes.text`，且只在用户显式保存过字号时写回 DSH。
- **主题服务接入**：`ctx.inject(["theme"])` 在 0.2.2-rc.5 的客户端运行器里不触发；改为单一访问器：保留插件 ctx（不进 globalThis）按需读 `ctx.theme`、`ctx.on("theme/change")` 收事件，inject 仅作补充路径。
- **渲染侧重算**：壁纸面板底色/强调色、字体面板取色、可读性护栏、分区镜像 letterbox、雨雪粒子颜色全部挂到共享 `tl5OnScheme()`，切换后不再残留上一模式颜色。
- **并入 v2.2.13**：DSH 自带页面（插件管理/自动化任务/设置面板/开始使用卡片/菜单/弹出层）不再是透明洞（深色约 0.67，菜单约 0.73，卡片约 0.71）。

### 工具与门禁

- 新增 `tools/png-probe.mjs`（零依赖 PNG 解码 + WCAG 对比度）、`tools/contrast-probe.mjs`（截图数值验收）、`tools/dark-parity.mjs`（深色 token 零变化）、`tools/smoke-dsh.mjs --matrix`（rc.5 运行时截图矩阵 + 4 条外观断言）。
- `check-css` 新增：明暗 token 块对称、组件规则禁止新增裸色（存量基线 `tools/css-color-baseline.json`）、`::view-transition-*` 只允许出现在外观片段。

## [2.2.12] - 2026-11-17

### 发布说明

- 天光 v2.2.12 —— 天气刷新修复（单飞、并发、代理、过期标记）（发布说明见 RELEASE-NOTES-v2.2.12.md）

### 修复

- **刷新失败的主因**：`fetchWeatherDirect` 与城市解析共用一个 `weatherRequestToken`，任何新请求都会把在跑的请求在返回时变成 `aborted`，而 `aborted` 直接 `return false`（不写错误、不重试、不走宿主兜底）。改为单飞（inflight Promise）+ 城市解析独立 token，只有 dispose 才算 aborted。
- **手动刷新只有「等待中」**：`refresh()` 只返回布尔值。改为 `{ ok, error, transport, ms }`，中枢说清「来源 + 耗时」或具体失败原因（超时 / 不可达 / 宿主忙 / 上游状态码）。
- **失败会把下一次补刷推迟一整轮**：`lastWeatherFetchAt` 在请求开始时写入，失败也算。改为只在成功时写 `lastWeatherSuccessAt`。
- **隐藏/被遮挡时重试被吃掉**：退避定时器到点在隐藏状态下直接 return，级数已消耗且不补。改为挂起（retryPending），变可见后立即执行。
- **Windows 遮挡导致长期不刷新**：轮询 tick 在 `document.hidden` 时永远跳过。补齐 visible / online / focus / 睡眠唤醒（60 s 时钟跳变 > 3 min）四条追平路径。
- **慢网络一次刷新最长 18.5 秒**：直连 8 s → 宿主 https 2.5 s → 宿主 http 8 s 串行。改为直连与宿主并发、宿主内 https/http 并发，总预算 10 s，并记住上次成功路线。
- **宿主兜底不走系统代理**：裸 `node:https/http` 不读代理。补齐 `HTTPS_PROXY/HTTP_PROXY/ALL_PROXY`（大小写）与 Windows 注册表 `ProxyEnable/ProxyServer`，https 走 CONNECT 隧道，响应带 `via`。
- **旧数据没有过期标记**：胶囊只按「有 last 且无 error」显示 ready。新增 `summary().stale`（2×间隔与 3 小时取小）与胶囊灰显 + 小失败标记；中枢分开展示「观测时间」与「最近成功请求」。
- **读数进了宿主设置同步**：配置与读数同住 `tianlight.weather`，宿主 revision 更高就整体采纳，可能把别的窗口的旧读数/旧报错盖回来，手动刷新还抬 revision。拆成 `tianlight.weather`（配置，同步）+ `tianlight.weather.cache`（读数，本机 DATA key，不同步），带一次性迁移。
- **上游非 200 一律报 network**：改成 `upstream-<状态码>`；`payload.error === true` 时把 `reason` 记进诊断。
- **插件更新后宿主还是旧路由**：客户端带 `api=2`、宿主回 `apiVersion`；旧宿主答不了时返回 `host-stale`，中枢提示「请完全退出 DSH 后重开」。

## [2.2.11] - 2026-11-16

### 发布说明

- 天光 v2.2.11（发布说明见 RELEASE-NOTES-v2.2.11.md）

### 修复

- **天气「更新于」不前进**：自动轮询成功但 code/温度/isDay 都没变时，旧逻辑只更新内存 `weatherFreshAt` 就返回，没有通知订阅者，也没有写存储；胶囊和中枢因此一直显示上一次数值变化的时间。新增 `weatherController.touch()`，只通知界面、不落盘，保持“不因天气冗余写抬高宿主 revision”的约束。
- 天气数据本身仍按 15/30/60/120 分钟轮询；Open-Meteo 的 current 约 15 分钟一档，数值不变是正常的，但“最近成功更新时间”现在会照实前进。

## [2.2.10] - 2026-11-16

### 发布说明

- 天光 v2.2.10（发布说明见 RELEASE-NOTES-v2.2.10.md）

### 为什么有 2.2.10

- npm 的 2.2.9 在发布处理期间被 registry 固定为旧构建，且当前 npm 账户没有可用的 2FA 接收器，无法 unpublish/覆盖 2.2.9。
- 2.2.10 是 **同一份最终代码** 的 npm 补发版：功能、截图、回归与 2.2.9 的 GitHub Release 相同，仅版本号/构建元数据更新。
- 与 npm 2.2.9 旧 tarball 的实际差异：浅色 `#root` 的白色文字光晕已改为深色淡阴影（以及无视觉影响的清理）。

## [2.2.9] - 2026-11-16

### 发布说明

- 天光 v2.2.9（发布说明见 RELEASE-NOTES-v2.2.9.md）

### 修复

- **P0 开侧栏整窗发暗**：`data-sidebar-collapsed` 属于产品整个 frame，不再映射为 `data-tl-sidebar`；侧栏只标真正的 `[data-slot="sidebar"]` / `_sidebarCol` 列，并加宽度 > 50vw 保险。`body[data-tl-sidebar-state]` 只作状态。
- **整窗发糊**：删除侧栏全屏颗粒/暗角内阴影、`[data-tl-scene]::after` 玻璃雾面、壁纸面板 scrim 的 0.18 暗层；中枢遮罩 0.42 → 0.18；产品遮罩 token 压到 0.12/0.20，任何遮罩不带 blur。
- **玻璃不通透**：大面板改为低 alpha tint + `::before backdrop-filter` + `::after` 渐变边缘光；宿主本体禁止 filter/backdrop-filter/transform/will-change。壁纸面板取色不再写 `max(0.96, ...)`，玻璃滑杆生效。
- **可读性护栏**：从 0.97 实色改为 alpha ≤0.40 的 tint + 更强 blur。
- **透镜**：按 composer 实际像素生成圆角边缘带位移图，中心零位移；用像素尺寸和 userSpaceOnUse，ResizeObserver + rAF 更新，首屏挂载竞态重试；只用于 composer。
- **实时默认**：深度非 `off` 且无显式关闭时默认开实时；低电量/15fps 移除全部 backdrop-filter 并加深 tint。
- 修复 57-glass 注释乱码；清理 20c 中多属性 `!important` 互相覆盖和旧全屏玻璃层。

### 回归

- check-css / test / audit 新增宿主零滤镜、frame/场景/遮罩零 blur、scene 无玻璃表面、bridge 不映射 frame、lens 按尺寸生成等断言；`npm run check` 全绿。

## [2.2.8] - 2026-11-16

### 发布说明

- 天光 v2.2.8（发布说明见 RELEASE-NOTES-v2.2.8.md）

## [2.2.7] - 2026-11-16

### 发布说明

- 天光 v2.2.7（发布说明见 RELEASE-NOTES-v2.2.7.md）

## [2.2.6] - 2026-11-16

### 发布说明

- 天光 v2.2.6（发布说明见 RELEASE-NOTES-v2.2.6.md）

## [2.2.5] - 2026-11-16

### 发布说明

- 天光 v2.2.5（发布说明见 RELEASE-NOTES-v2.2.5.md）

## [2.2.4] - 2026-11-16

### 发布说明

- 天光 v2.2.4（发布说明见 RELEASE-NOTES-v2.2.4.md）

## [2.2.3] - 2026-11-15

### 发布说明

- 天光 v2.2.3（发布说明见 RELEASE-NOTES-v2.2.3.md）

## [2.2.2] - 2026-11-15

### 发布说明

- 天光 v2.2.2（发布说明见 RELEASE-NOTES-v2.2.2.md）

## [2.2.1] - 2026-11-15

### 发布说明

- 天光 v2.2.1（发布说明见 RELEASE-NOTES-v2.2.1.md）

## [2.2.0] - 2026-11-15

### 发布说明

- 天光 v2.2.0（发布说明见 RELEASE-NOTES-v2.2.0.md）

## [2.1.10] - 2026-11-15

### 发布说明

- 天光 v2.1.10（发布说明见 RELEASE-NOTES-v2.1.10.md）

## [2.1.9] - 2026-11-15

### 发布说明

- 天光 v2.1.9（发布说明见 RELEASE-NOTES-v2.1.9.md）

## [2.1.8] - 2026-11-15

### 发布说明

- 天光 v2.1.8（发布说明见 RELEASE-NOTES-v2.1.8.md）

## [2.1.7] - 2026-11-15

### 发布说明

- 天光 v2.1.7（发布说明见 RELEASE-NOTES-v2.1.7.md）

## [2.1.6] - 2026-11-15

### 发布说明

- 天光 v2.1.6（发布说明见 RELEASE-NOTES-v2.1.6.md）

## [2.1.5] - 2026-11-15

### 发布说明

- 天光 v2.1.5（发布说明见 RELEASE-NOTES-v2.1.5.md）

## [2.1.4] - 2026-11-15

### 发布说明

- 天光 v2.1.4（发布说明见 RELEASE-NOTES-v2.1.4.md）

## [2.1.3] - 2026-11-15

### 发布说明

- 天光 v2.1.3 · 长片不再过早降级（发布说明见 RELEASE-NOTES-v2.1.3.md）

## [2.1.2] - 2026-11-15

### 发布说明

- 天光 v2.1.2 · 跳过不再误触（发布说明见 RELEASE-NOTES-v2.1.2.md）

## [2.1.1] - 2026-11-15

### 发布说明

- 天光 v2.1.1 · 减少动态效果覆盖（发布说明见 RELEASE-NOTES-v2.1.1.md）

## [2.1.0] - 2026-11-15

### 发布说明

- 天光 v2.1.0 · 长片开机动画（发布说明见 RELEASE-NOTES-v2.1.0.md）

## [2.0.6] - 2026-11-14

### 发布说明

- v2.0.6 · 天气保鲜版：修 2.0.5 之后「天气还在，但看起来停在几小时前」的两处问题。
- 宿主兜底超时调整：HTTPS 2.5 秒、明文 HTTP 8 秒（原来同为 3.5 秒，冷 DNS 时 HTTP 也被掐掉，偶发 502）。
- 宿主记住上一次成功的通道（`preferredTransport`），下一次先用它；另一条永远保留兜底，网络恢复后自动切回。
- 界面「更新于」改用只在内存里的「本页最近一次成功轮询时间」：数值没变也会前进；持久化快照仍然只在数值变化时写，不抬高 settings revision。
- 上游整段不可用时保留上一次读数：状态行改成「上次 晴 22.9°C · 17:36 · 正在重试（请求超时）」，不再只剩一行「获取失败」。
- 失败后退避阶梯 1 分钟 → 3 分钟 → 10 分钟（成功即归零），不再只重试一次就等满 30 分钟轮询。
- 刷新间隔仍是 15/30/60/120 分钟（默认 30），页面隐藏时不发请求——这是既有设计，未改。
- `HOST_API` 仍为 `2`；`BUILD` → `2.0.6`，`skin.json` / `package.json` 同步。
- 测试与静态链：build 26/26、test 全绿、structure/audit/check-css/verify/i18n-audit 全绿。

## [2.0.5] - 2026-11-14

### 发布说明

- v2.0.5 · 天气兜底版：新增宿主只读路由 `GET /skin-tianlight/_weather?latitude=..&longitude=..`，浏览器半直连 Open-Meteo 失败时改由宿主代取（宿主先试 HTTPS，失败才用同一域名明文 HTTP）；拿到 JSON 后仍走原来的 `normalizeWeatherForecast` 与同一份天气状态，不改模型、文案、权限与配额。
- 触发条件：部分网络会丢弃 Chromium/OpenSSL 到 `api.open-meteo.com` 的 TLS 握手，而明文 HTTP 与系统 TLS 栈正常；桌面端是 `dsh-app://` 安全源，渲染层不能自行降级（mixed content）。修复前表现为天气卡一直 `获取失败：请求超时（静默重试）`。
- 直连优先：只有直连真的失败、且宿主真的取到数据之后，才把「直连不可用」记在**本页会话**里；宿主再次失败会回头重试直连。网络正常时不会产生额外请求。
- `HOST_API` 仍为 `2`（纯新增路由，旧宿主没有这条路由时客户端拿到 404，行为与 2.0.4 一致）；`BUILD` → `2.0.5`，`skin.json` / `package.json` 同步。
- 测试与静态链：build 26/26、test 全绿、structure/audit/check-css/verify/i18n-audit 全绿。

## [2.0.4] - 2026-11-13

### 发布说明

- v2.0.4 · 安全修复版：修复 v2.0.3 验收报告中的 2 个高危、3 个中危和 2 个低危问题（发布说明见 RELEASE-NOTES-v2.0.4.md）。**2.0.2 与 2.0.3 都受高-1 影响，建议所有用户升级。**
- 高-1：`/api/we-wallpaper/web/` 返回的 HTML/XML 文档一律带 `sandbox allow-scripts` 的 CSP 和 `frame-ancestors`，直接打开或被其他网站嵌入时都是不透明源，拿不到 DSH 源的存储和接口。
- 高-2：两个 DSH peer 依赖标为 optional，`npx` 不再顺带安装整套 DSH（90 个包 → 1 个包）。
- 中-1：SVG 过滤改为引号感知，并加全文扫描，`alt=">" onload=…` 这类绕过被拒绝。
- 中-2：网页/场景项目、WE /web 路由和 `safeJoin` 都改为按真实路径（解析 junction/符号链接后）判断是否越界。
- 中-3：`_pet-chat` 增加宿主端配额（每分钟 8 次、每天 140 次，超出返回 429 `rate-limit`）。
- 低-1：安装失败不再遗留暂存副本，下次安装会清理旧的暂存目录；`--dsh-home` 拒绝 UNC 网络路径。
- 低-2：`docs/THIRD-PARTY.md` 随包分发，补上 RePKG MIT 全文和两个二进制/压缩文件的 SHA-256（由测试校验）。
- 测试 134 → 140。

## [2.0.3] - 2026-11-12

### 发布说明

- v2.0.3 · 一条命令安装：`npx dsh-client-ui-skin-tianlight@latest`（发布说明见 RELEASE-NOTES-v2.0.3.md）
- 新增 `bin/cli.mjs` + `bin/installer.mjs`：install（默认）/ doctor / uninstall；自动定位 `$DSH_HOME` 与 profile，备份清单、精确版本登记、注销旧包名、暂存后替换并逐字节校验；不写 `cordis.patch.yml`、不碰用户数据；DSH 运行时默认拒绝（避免 Windows EPERM）。
- `package.json` 增加 `bin`，`files` 与 `tools/pack.mjs` 增加 `bin/`；`tools/test.mjs` 新增 9 个安装器测试。插件本体（`lib/`、`src/`、资源）与 2.0.2 相同。

## [2.0.2] - 2026-11-12

### 发布说明

- v2.0.2 · 正式版 · npm 发布 · 包名迁移为 dsh-client-ui-skin-tianlight（发布说明见 RELEASE-NOTES-v2.0.2.md）

## [2.0.1] - 2026-11-11

### 发布说明

- v2.0.1 · 正式版 · 发布产物化 · 多版本兼容护栏 · 用户数据持久化 · 版本指纹（发布说明见 RELEASE-NOTES-v2.0.1.md）
- 发布前验收修复：页面冷启动的第一次设置 GET 可能早于宿主半绑定路由（拿到 SPA HTML/404），现在会做最多 4 次、300/600/900ms 退避的重试，避免首启默认外观只留在本地、不进入宿主镜像（DSH 0.2.2 + git 源码安装首启矩阵复现）。

## [2.0.0] - 2026-11-11

### 发布说明

- v2.0.0：桌宠 AI 对话接入 DSH 自带 LLM（宿主路由；需重启 DSH 一次），并并入 v1.6.8 之后完成的体检修复批次（20 个提交）；自本版起仓库/DSH/GitHub 发布版本统一为 2.0.0。
- **桌宠 AI 对话接入 DSH 自带 LLM（新，宿主半路由）**：新增 `POST /skin-tianlight/_pet-chat`（`lib/pet-chat.js`），经宿主 `ctx.llm.stream()` 调用用户在 DSH 里已配置的模型。路由约束：loopback Host（localhost/127.0.0.1/[::1]）、POST+JSON、请求体 ≤16KB、文本 ≤4000 字、**系统提示固定在服务端**、默认 `agentDefaultModel.currentSelection()`（请求可覆盖 provider/model，provider 必须在 `llm.listProviders()`）、`resolveModelInfo().reasoning.efforts[0]` 最低推理档（取不到不传）、`maxTokens = 600`、20s 截止（含 body 读取/元数据解析/流迭代）、同一时刻 1 个请求、客户端断开 abort；不传 `purpose`/`sessionId`/`tools`，不创建会话、不调用工具、不下发凭据；响应仅 `{ok,text,finish,model}` 或 `{ok:false,code}`。
- **`_engines.capabilities.petLlm`**：`{ available, reason, provider, model }`（原因含 `no-llm-service` / `no-default-model` / `no-providers` / `unconfigured-model`）；`HOST_API` 1 → 2，旧宿主会提示重启。
- **浏览器半内置 dsh 适配器**：宿主可用时自动注册 `{id:"dsh"}`，**仍需用户在角色中枢两步确认授权 `llm`**（提示消耗模型额度）；不覆盖用户适配器，显式 `clearLLM()` 后本页不再自动重注册；配额/长度/超时/审计沿用（60/日、6/分、1200 字、20s）。
- **来源标注与错误提示**：对话气泡与角色中枢显示「AI 回复 / 本地回复」；失败按稳定错误码给中文提示（未配置模型、缺少凭据、余额不足、限流、超时、宿主不可用）；角色中枢新增 provider 下拉（默认跟随 DSH 默认模型，选项来自 `remote.llm.listProviders()`，模型 id 跟随默认）。自主思考保持独立 12 次/天预算、不占聊天配额、payload 无聊天记录。
- **并入体检修复批次（v1.6.8 之后 20 个提交）**：`HOST_API` 握手与 `BUILD` 解耦；设置 PUT 合并 + revision CAS（409 不丢在途编辑）；桌宠授权闭包化/会话内存/一次性 consent/导出导入剥离；宿主 WE 路由与转码生命周期加固（loopback Host 白名单、repkgPath 仅 env/config、并发/断开/防覆盖）；统一浮层栈 Esc/Tab、中枢草稿恢复、破坏性操作两次确认；视频解码释放与迟到回调守卫、fps 判定证据化、镜像 scale 解耦；导出导入包一致性（内置演示媒体不计入）；SVG 解析式安全过滤 + CSP sandbox；可读性护栏滞回与低电量边沿化；重复代码合并/死代码清理；test/verify 环境确定性。
- **版本与发布**：`BUILD`/`package.json`/`skin.json` = **2.0.0**，`HOST_API` = **2**（feedback 模板示例同步）；新增 [docs/RELEASE-2.0.0.md](docs/RELEASE-2.0.0.md)、`lib/pet-chat.js`；i18n 新增 9 个 `pet.chat.*` 键（zh=en **1369**）；tag 统一为 `v2.0.0`（内部/公开同号）。**本版改动了宿主半：升级后必须重启 DSH 一次 + Ctrl+F5。**
- **验证（本地）**：`npm run check` 全绿（build --check 26/26、**test 113/113**、structure --strict、audit（新增 v2.0.0 守卫 6 条，无阻断）、check-css、verify、i18n-audit zh=en 1369）；`npm run compat` 三版本（0.2.0-rc.2 72 / 0.2.1-rc.5 77 / 0.2.2-rc.1 86 bundles）全 **COMPATIBLE**，`upgrade-check` 全过；本机 Desktop 0.2.2-rc.1 实机重启后 `_engines?api=2` 返回 `petLlm.available=true`（deepseek-account / deepseek-flash）；独立只读复核 PASS-WITH-NITS 且 findings 全部修复。

## [1.6.8] - 2026-11-10

### 发布说明

- **桌宠「自主思考」智能体（新）**：新增 `globalThis.tianlightPetMind` v1 与 `localStorage["tianlight.petMind.v1"]`（enabled / intervalMin 5·10·15·30 / autonomousSpeech / thoughts ≤30 / lastThinkAt，损坏静默重置）。60s tick 仅在启用、页面可见、非 15fps、非低电量、大脑未暂停且到达间隔时思考；`thinkNow()` 可手动触发。思考上下文含本地时段、life memory、v1.6.7 对话历史最近 6 条、最近 5 条想法；优先复用既有 `tianlightPet.chat()`（LLM 适配器存在时走既有 gated LLM 路径，沿用暂停/配额/审计），否则本地模板组合；强制 60–160 字。自主开口为 opt-in，经 `maybeProactive` + `tianlightLife.gate`（静音/免打扰/睡眠/每日主动预算）；无 life 引擎只记录不开口。dispose 恢复 global、清定时器与订阅。
- **聊天更像人**：本地 fallback 融合最近话题/时段/记忆/当前想法并做防复读轮换；有 LLM 适配器时 prompt 注入有界上下文摘要（近 6 条聊天 + 记忆 + 当前想法 + 时段，≤700 字，无 DSH 数据）。权限/配额/审计语义不变，与 v1.6.7「☰」对话历史互通。
- **角色中枢「自主思考」卡片**：启用/暂停、间隔选择、自主开口开关、「现在想一下」、最近 5 条想法（时间/来源/文本）、清空、状态行；API 缺失时禁用并本地化提示；气泡新增 `data-tl-thought` 标记。
- **版本与发布**：`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.6.8**（feedback 模板同步）；新增 [docs/RELEASE-1.6.8.md](docs/RELEASE-1.6.8.md)；i18n 新增 53 键（6 `pet.chat.ctx.*` + 17 `pet.mind.*` + 30 `hub.mind.*`，1266 → **1319**）；内部 tag `v1.6.8`，公开命名 **v1.0.7（正式版）**。
- **验证（本地）**：静态链全绿；Node 冒烟 **715/715 PASS**（v1.6.7 的 706 条回归 + P-M1..P-M7 + S99/S100），构建 sha `1188519c…`（`lib/client.js` 1,464,313 B）；证据见 `diag/skinlab/runs/*-v168-v168-node-smoke/`。

## [1.6.7] - 2026-11-10

### 发布说明

- **壁纸「URL 地址」「ShaderToy 代码」正式化（用户要求）**：壁纸面板默认（pick）视图新增 `[data-tl-quick-source]` 快捷来源行（`url` / `shader` 两个按钮，i18n `lib.quick.*`），点击切到高级视图、打开对应编辑器并滚动到输入区；「高级 → ① 来源」原卡片保留。URL 链路：http(s) 校验、HTTPS 页面 http 拦截提示、扩展名/实际探测图片或视频、应用后 `pick → wallpaperController.apply → saveWallpaperChoice` 持久化 `{kind,url}`；ShaderToy 链路：预设/源码（≤12000，编译与链接校验）/速度/强度/色相、持久化 `tianlight.shader` 与 `kind="shader"`、恢复默认。自检发现并修复 3 个真实 bug：壁纸模块关闭时 URL「假成功」、URL 应用抛错后按钮卡在「检查中…」、Shader 在保存前就提示「已应用着色器」。
- **桌宠 AI 对话回复即收面板（用户要求）**：成功收到回复后清空输入 → 记录本轮 → **立即关闭输入面板**，只保留气泡回复（`data-tl-chat` 加宽）；拒绝类回复同样关闭并记录；空输入/AI 未就绪/失败/处理中保持面板并显示状态。
- **对话历史（用户要求）**：桌宠菜单在「AI 对话」之后新增「☰」（9 项菜单，按钮显示三个横线、aria-label 走 i18n）。数据 `localStorage["tianlight.petChats.v1"]`（version 1，20 会话 / 120 条/会话 / 用户 500 字 / 回复 1200 字，损坏或异版本静默重置），共享 API `globalThis.tianlightPetChats`（list/get/create/remove/active/setActive/append/editUserMessage/subscribe，dispose 恢复先前 global）。面板 `[data-tl-cathist]`：会话列表（当前高亮）、「新对话」「删除对话」「×」、消息按角色分行、用户消息可内联编辑（首条编辑同步标题）、空态引导；关闭路径与输入面板一致（× / 全局 Esc / 点空白 / 点桌宠），两个面板互斥。
- **版本与发布**：`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.6.7**（feedback 模板示例同步）；新增 [docs/RELEASE-1.6.7.md](docs/RELEASE-1.6.7.md)；i18n 新增 20 键（14 `pet.history.*` + `pet.action.history` + 5 `lib.quick.*`，1246 → **1266**）；内部 tag `v1.6.7`，公开命名 **v1.0.6（正式版）**。
- **验证**：静态链 build/build --check 26/26、test 67/67、structure --strict、audit（含 v1.6.7 新守卫 3 条，无阻断）、check-css、verify、i18n-audit（zh=en 1266，referenced 958）全绿；Node 冒烟 **706/706 PASS**（v1.6.6 的 698 条回归 + 新增 8 条：T29–T33 自动关闭/历史面板/编辑/删除/关闭路径，S96 快捷来源、S97 历史静态契约、S98 新 audit 守卫；S 95→98、T 28→33），构建 sha `a6b6ffb0…`（`lib/client.js` 1,406,164 B / 1,362,843 字符）；证据见 `diag/skinlab/runs/*-v167-v167-node-smoke/`。

## [1.6.6] - 2026-11-10

### 发布说明

- **修复「×」关闭按钮被视口裁掉（复审发现，v1.6.5 的补丁版）**：桌宠默认靠右（左边缘距屏右 182px），278px 对话面板以桌宠为中心时右缘超出视口约 32px；v1.6.5 新增的「×」在最右，默认位置几乎完全看不见（发送按钮同样被裁，v1.6.4 起就存在）。新增 `clampChat()`：打开对话 / 窗口 resize / 拖拽桌宠后，按面板实测宽度把左缘夹取到 `[8, innerWidth-width-8]`——桌宠居中时保持居中，靠边时自动平移，「×」与发送按钮始终完整可见可点。顶部翻转阈值由固定 `y<96` 改为面板实测高度 +18（新增按钮行后约 120px），不再裁到顶部；`×` 点击区域加大到最小 24×24px。**仅浏览器半逻辑改动，无新增权限/网络通道/宿主路由**；因 `BUILD`/`HOST_BUILD` = 1.6.6，升级请 **Ctrl+F5 + 重启 DSH 一次**。
- **版本与发布**：`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.6.6**（feedback 模板示例同步）；新增 [docs/RELEASE-1.6.6.md](docs/RELEASE-1.6.6.md)；i18n 键数不变（1246）；内部 tag `v1.6.6`，公开命名 **v1.0.5（正式版）**。
- **验证**：静态链全绿；Node 冒烟 **698/698 PASS**（v1.6.5 的 695 条回归 + 新增 3 条：T27 水平夹取行为、T28 自适应翻转、S95 五处版本标记；S 段 94→95、T 段 26→28），构建 sha `fc7a6670…`（`lib/client.js` 1,361,720 B / 1,318,601 字符）；证据见 `diag/skinlab/runs/*-v166-v166-node-smoke/`。

## [1.6.5] - 2026-11-10

### 发布说明

- **修复桌宠「AI 对话」关不掉（用户反馈）**：面板新增状态行 +「×」关闭按钮（`[data-tl-catchat-head]`、`[data-tl-catchat-close]`、新增 i18n 键 `pet.chat.close`，zh/en）；`document` 级 capture `pointerdown` 点空白关闭（点桌宠/输入框/按钮不误关）；`document` 级 capture `keydown` 全局 Esc 关闭（不再要求焦点在面板内）；桌宠靠近屏幕底部、菜单被裁到视口外时，**点桌宠本身**即关闭对话且不打开菜单；修复 `[data-tl-catchat]` 的 `display:flex` 覆盖 UA `[hidden]`、`chat.hidden` 无效的问题（新增 `[data-tl-catchat][hidden]{display:none!important}`）；关闭时同步收起 tabIndex 并 blur，避免 Enter 继续发送/焦点留在隐藏控件。**仅浏览器半逻辑改动，无新增权限/网络通道/宿主路由**；因 `BUILD`/`HOST_BUILD` = 1.6.5，升级请 **Ctrl+F5 + 重启 DSH 一次**。
- **版本与发布**：`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.6.5**（`.github/ISSUE_TEMPLATE/feedback.yml` 示例同步）；新增 [docs/RELEASE-1.6.5.md](docs/RELEASE-1.6.5.md)；i18n 新增 1 键（`pet.chat.close`，1245 → **1246**）；内部 tag `v1.6.5`，公开命名 **v1.0.4（正式版）**。
- **验证**：静态链 build/build --check 26/26、test 67/67、structure --strict、audit（无阻断）、check-css、verify、i18n-audit（zh=en 1246，referenced 941）全绿；Node 冒烟 **695/695 PASS**（v1.6.4 的 688 条回归 + 新增 7 条：T21–T26 关闭路径 + S94 hidden/close CSS；S 段 93→94、T 段 20→26），构建 sha `9d23f5a0…`（`lib/client.js` 1,359,807 B / 1,316,692 字符）；证据见 `diag/skinlab/runs/*-v165-v165-node-smoke/`。

## [1.6.4] - 2026-11-10

### 发布说明

- **桌宠「AI 对话」（新）**：互动菜单首位新增「AI 对话」——点击弹出输入条（`div[data-tl-catchat]`，root 加 `data-tl-chat-open`），Enter 发送 / Escape 关闭；调用既有 `globalThis.tianlightPet.chat(text)`（权限、暂停、配额、审计与失败回退语义不变，**不新增权限与网络通道**），回复显示在桌宠气泡（`data-tl-chat` 标记加宽）；识别当前图片/视频形象，视频形象悬浮在视频上方，顶部空间不足（`y < 96`）自动加 `data-tl-chat-flip` 翻到下方；失败按 reason 映射友好提示。
- **每个形象一套「动作包」（新）**：`globalThis.tianlightPetActions`（`version/defaults/get/set/clear/current`，`localStorage["tianlight.petActions.v1"]`，按 `mediaId` 存 pet/feed/play 的 `label`+`lines`）；动作名 ≤24 字符、每条回复 ≤120 字符/≤8 条；桌宠菜单按当前形象 `mediaId` 生效并随 `tianlight:pet-media` 重读；支持**部分提交**（未提交动作保留原自定义），保存后派发 `tianlight:pet-actions` 即时刷新；语言切换后未自定义动作继续跟随默认文案。
- **角色中枢（新）**：形象卡新增**文件名常显列表**（`[data-tl-hub-media-list]`，每行文件名/类型/大小，点击切换，当前行高亮）；修复下拉 `option` 白字白底不可见；新增**动作包编辑器**（`[data-tl-hub-media-pack]`：三种动作的 label+lines、保存/恢复默认/状态提示），保存只提交与默认显示值不同的动作（H1 语义），桌宠动作 API 缺失时禁用并提示。
- **全代码审查修复**：H1 动作包默认文案冻结（中枢差异提交 + 桌宠部分提交/空动作删除 override）、H2 WE 宿主裸 pipe 在文件缺失/客户端 abort 时可崩宿主或泄漏句柄（新增 `pipeFileSafe`）、M1 低电量异步泄漏（`disposed` 标志）、M2 选择器桥 stamped 节点清理（`isConnected`）、M3 聊天输入条视口翻转（CSS + root 属性）、M4 转码 kill 后 5s 兜底 settle、M5 宿主同源栅栏收紧（`lib/index.js` + WE 宿主）+ `tools/test.mjs` 契约测试、**复审发现并修复 M5 沙箱回归**（沙箱 iframe 的 WebWallGL 场景/网页壁纸只读资源经 `SANDBOXED_READ_PATHS` 放行，且路径归一化防 `..` 绕过，写入与其它跨站读取仍 403）。审查报告 [docs/REVIEW-1.6.4.md](docs/REVIEW-1.6.4.md)；剩余已知限制（M6 WE 清单同步扫描、M7 场景录制 teardown ~18s、bridge 全量扫描 CPU）不阻塞发布。
- **版本与发布**：`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.6.4**；新增 [docs/RELEASE-1.6.4.md](docs/RELEASE-1.6.4.md)；i18n 新增 29 键（`pet.*` 16 + `hub.media.*` 13，1216 → 1245）；内部 tag `v1.6.4`、公开命名 **v1.0.3（正式版）**；含宿主半/内核改动，升级需 **Ctrl+F5 + 重启 DSH 一次**。
- **验证**：静态链 build/build --check 26/26、test 67/67（含沙箱只读 + dot-dot 回归断言）、structure --strict、audit（v1.6.4 新守卫 3 条：AI 对话菜单/动作包、形象文件名列表/动作包编辑、聊天状态双语；无阻断）、check-css、verify、i18n-audit（zh=en 1245 键）全绿；Node 冒烟 **688/688 PASS**（v1.6.3 的 631 条回归 + 57 条新增：T 20 / B 16 / U 扩 10 / S 扩 11，含 **S90–S93 M5 沙箱回归与 pathname 归一化断言**），构建 sha `2bd062c1…`（`lib/client.js` 1,354,877 B；仅宿主半修复，client 未变），证据 `diag/skinlab/runs/20261110-204923-v164-v164-node-smoke/`；同一 build sha 复跑同样 688/688（`runs/20261110-204911-v164-v164-node-smoke/`）。v1.6.4 构建实跑 DSH 0.2.0/0.2.1/0.2.2 兼容矩阵：三行 COMPATIBLE（bundles 72/77/86）、hookscan 与 upgrade-check 全绿（证据 `diag/skinlab/evidence/compat-v164/`）。

## [1.6.3] - 2026-11-10

### 发布说明

- **显示名统一为「天光」**：`skin.json` 的 `name` 改为「天光」（`nameEn` 保持 `TIANLIGHT`），README 标题改为「天光（TIANLIGHT）— DSH Web 皮肤插件」（去掉旧显示名里的修饰前缀）。**仅显示文本变化**：skin id / `package` 包名 / `bodyAttr`（`data-dsh-tianlight`）/ `wiring.id` / 全部设置键与 `state/` 数据均不变，旧用户无迁移成本；反馈模板的版本示例同步 1.6.3。
- **DSH 三线兼容性实证（2026-11-10）**：0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 三份真实安装——bundles 72/77/86，钩子层同为 slot+product-data+class-segments；`slot` / `data-composer-card` / `data-sidebar-collapsed` / `data-trigger-menu` / `data-slot` / `_sidebarCol` / `_card` / `_trigger*` / `_bubble` / `_menu` / `_panel`+`_mask` / `[data-chat-running]` 三线全在，11 项客户端契约全 true、`missing` 全空，verdict 三行全 **COMPATIBLE**；`data-message-bubble` advisory 仅 0.2.2 有（0.2.0/0.2.1 由 `_bubble` 兜底）。hook-scan 三份均 `all bridge hooks present`、upgrade-check 三份均 `all upgrade assumptions hold`；证据 `diag/skinlab/evidence/compat-v163/`（`matrix.json` + 6 份日志），详见 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) §6.1。
- **版本与文档**：`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.6.3**；新增 [docs/RELEASE-1.6.3.md](docs/RELEASE-1.6.3.md)；公开上传物/发布说明命名 **v1.0.2**（内部构建 1.6.3）。
- **验证**：静态链 build/build --check 26/26、test 67/67、structure --strict、audit（v1.6.3 新守卫 2 条：显示名不含旧前缀 + DSH 三版本兼容声明）、check-css、verify、i18n-audit（zh=en 1216 键）全绿；Node 冒烟 **631/631 PASS**（v1.6.2 的 626 条回归 + 新增 5 条 S78–S82：名称 / 兼容元数据 / 兼容证据），构建 sha `926f6f17…`（`lib/client.js` 1,300,780 B），证据 `diag/skinlab/runs/20261110-194055-v163-v163-node-smoke/`；同一 build sha 复跑同样 631/631。

## [1.6.2] - 2026-11-10

### 发布说明

- **移除壁纸左上角固定晨光装饰（用户反馈）**：根因是 `src/30-wallpaper.js` 的 `CREST_SVG`（内联「dawn burst」SVG）在每张壁纸重建场景层时都会创建 crest 节点并 `append` 到场景层，固定 `top:-120px; left:-140px; opacity:.42`（深色主题 `.30`），看起来像常驻小太阳。现删除 SVG 常量、crest 创建代码与 `[data-tl-scene] > [data-tl-crest]` 两条 CSS；场景层顺序（video/photo/shader/sceneFrame/webFrame/overlay×2/dim/veil）与 **veil 天空光渐变保持不变**，切换壁纸不再出现任何固定角标。
- **影响面**：纯视觉修复；液态玻璃 v2、侧栏「新会话」按钮、主界面天气胶囊、桌宠/角色中枢、AI 权限与限额、宿主路由均不变。所有壁纸类型与所有玻璃档（含 `off`）生效，升级后无需重新配置。
- **版本与文档**：`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.6.2**；新增 [docs/RELEASE-1.6.2.md](docs/RELEASE-1.6.2.md)；公开上传物/发布说明命名 **v1.0.1**（内部构建 1.6.2）。
- **验证**：静态链 build/build --check 26/26、test 67/67、structure --strict、audit（v1.6.2 新守卫 2 条：无 `CREST_SVG`/`[data-tl-crest]` 残留 + veil 天空光保留）、check-css、verify、i18n-audit（zh=en 1216 键）全绿；Node 冒烟 **626/626 PASS**（v1.6.1 的 622 条回归 + 新增 4 条 S74–S77：crest 移除 / 场景层顺序 / veil 保留 / `installScene` 无 crest），构建 sha `e39657bb…`（`lib/client.js` 1,300,780 B），证据 `diag/skinlab/runs/20261110-191809-v162-v162-node-smoke/`；同一 build sha 复跑同样 626/626。

## [1.6.1] - 2026-11-10

### 发布说明

- **侧栏「新会话」深色块修复**：根因是 DSH 产品按钮 token（`--dsw-alias-button-elevated-fill` / hover `--dsw-alias-button-floating-hover` / 边框 `--dsw-alias-border-l3`）皮肤此前未接管。selector bridge 现识别 `newSession` 分段按钮并打 `data-tl-new-chat`，**所有深度档**皮肤化（透明/玻璃填充 + 0.5px 描边 + 主题文字色 + hover accent-soft + focus-visible）——**off 档也不再是深色块**；`depth-on` 套完整液态玻璃 v2；产品 token 覆盖块（`--dsw-alias-*`）同步接管同类产品按钮。
- **液态玻璃 v2（OriginOS 7 风）**：三档 blur/sat 整体上调（soft **11px**/1.30、real **19px**/1.50、frosted **26px**/0.95）；多层 specular（左上径向 + 对角 sheen + 右下冷色 tint）、1px 亮/暗边（新增 `--tl-liquid-rim`）、外柔光（`--tl-liquid-glow-shadow`）、细噪点（新增 `--tl-liquid-grain`，feTurbulence SVG data URI）、hover/active 柔和回弹；v1.6 的全部分组 A/B、场景兜底层与中枢预览条同步升级，新增表面：新会话按钮 `[data-tl-new-chat]`、天气胶囊 `[data-tl-weather-chip]`；性能预算不变（每视口最多一层大 blur、气泡不逐项 blur），`[data-tl-lowpower]` 压平 blur≤3px、`prefers-reduced-motion` 关过渡、`off` 零变化（新会话修复除外）。
- **DSH 主界面天气胶囊**：主界面右上常驻浮动玻璃胶囊（fixed、不占布局；`top` 叠加 Desktop 标题栏安全区、`right:14px`、`z-index:96`），状态 `off/no-location/waiting/error/ready` 与 zh/en 文案（`weather.chip.*`）；优先订阅 `globalThis.tianlightWeather`，无订阅能力时 60s 轮询 `summary()`；点击/Enter/Space 打开角色中枢天气卡；**不自动 enable、不新增网络请求与权限**；lifecycle-owned，dispose 移除/退订/清定时器，由 `src/99-apply.js` 常驻安装。
- **版本与文档**：`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.6.1**；新增 [docs/RELEASE-1.6.1.md](docs/RELEASE-1.6.1.md)；公开上传物/发布说明命名 **v1.0.0**（内部构建 1.6.1）。
- **验证**：静态链 build/build --check 26/26、test 67/67、structure --strict、audit（v1.6.1 新守卫 4 条：新会话全档玻璃 / 玻璃 v2 配方 / 天气胶囊挂载 / 五状态+本地化）、check-css、verify、i18n-audit（zh=en 1216 键）全绿；Node 冒烟 **622/622 PASS**（v1.6.0 的 586 条回归 + 36 条新增：N 11 / C 16 / G 扩展 9），构建 sha `54b425d4…`（`lib/client.js` 1,301,872 B），证据 `diag/skinlab/runs/20261110-184557-v161-v161-node-smoke/`；同一 build sha 复跑同样 622/622。

## [1.6.0] - 2026-11-10

### 发布说明

- **安全上限整体上调（权限模型不变）**：主动开口预算 6/20 → **12/50**；本地 chat 8/分、300/天 → **20/分、1200/天**，输入 280 → **1000** 字；LLM 日配额 20/50 → **60/120**、分钟 3 → **6**、输入 280 → **1000**、输出 600 → **1200** 字、超时 12s → **20s**；AI Agent 日 10/30 → **30/100**、输入 500 → **1000** 字、超时 60s → **120s**；中枢生活预算 0..20 → **0..50**；审计环 60/30 不变。默认关闭、显式授权、可撤销、全程审计、`agent`（驱动 DSH）永久禁止全部不变，旧持久化值按新区间 clamp。文档 [docs/RELEASE-1.6.0.md](docs/RELEASE-1.6.0.md)、[docs/AI-PET-PERMISSIONS.md](docs/AI-PET-PERMISSIONS.md) 已同步。
- **液态玻璃全覆盖**：depth != off 时统一应用到侧栏/设置/壁纸库/中枢/对话框/菜单/列表框/输入区/气泡/胶囊/提示等表面（分组 A 重：填充/specular/描边/轻阴影；分组 B 轻：气泡/胶囊/提示只加高光与描边；每视口只留一层模糊——大面板与气泡不叠实时 blur；输入控件只加描边/微高光、不加 blur）；无壁纸场景时自动插入 `[data-tl-liquid-fallback]` 玻璃兜底（scene 出现/消失同步、dispose 删除、低电量禁用）；off 档零变化、低电量/15fps 自动压平、`prefers-reduced-motion` 关动画；中枢预览条保留。
- **静态链全绿**：build 26/26、test 67/67、structure --strict、audit（v1.6 新守卫 10 条：全界面分组 / 场景缺失 fallback / 上限新值）、check-css、verify、i18n-audit（zh=en 1203 键）；`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.6.0**。
- **Node 冒烟**：**586/586 PASS**（v1.5 的 534 条回归按新上限更新 + 52 条新增，含 G（GLASS-ALL）23 条 / Q（LIMITS）27 条），构建 sha `d9533358…`（`lib/client.js` 1,272,497 B），证据 `diag/skinlab/runs/20261110-174704-v160-v160-node-smoke/`；同 build sha 复跑同样 586/586。
- **发布物**：`github-upload/` 镜像同步 v1.6.0（commit + tag）；**仅本地、未 push**（本会话无凭据）。

## [1.5.0] - 2026-11-10

### 发布说明

- **液态玻璃可见性修复**：默认档由 off 改为 **soft**；强度提升；除壁纸场景层外，也作用于皮肤自身玻璃胶囊/表面；中枢玻璃卡新增**预览条**（切换即见）与「默认柔和」说明；低电量/15fps 仍自动降级。
- **天气上桌**：`src/35-context.js` 暴露 `globalThis.tianlightWeather`（含 `summary()/isReady()/enable()/disable()`）；角色中枢新增天气卡（当前天气描述/温度/更新时间/错误、启用开关、城市解析、坐标、定位、刷新、七态反馈），复用原有 Open-Meteo 天气（默认关闭、显式启用才联网、免 key）。
- **恢复默认形象**：中枢新增「恢复默认形象」→ `tianlightLife.setMedia(null)`。
- **一键自检**：中枢「自检」逐项检查 life/pet/glass/media/weather/agent/hub 并给出 PASS/FAIL、可复制结果。
- **反馈渠道**：GitHub Issues 已开放；新增 `.github/ISSUE_TEMPLATE/feedback.yml`、`docs/FEEDBACK.md`、中枢「反馈」面板（复制/预填 Issue/下载 JSON，不读取会话正文与凭据）。
- 静态链 26/26、test 67/67、audit v1.5 新守卫、CSS/verify/i18n 全绿；Node 冒烟 = v1.4 465 条回归 + WEATHER/UX 段。

## [1.4.0] - 2026-11-10

### 发布说明

- **权限模型调整（用户要求）**：`agent`（驱动 DSH 任务/工具）**保持强烈永久禁止**；`network/files/shell/approve/message/install` 六项从 hard-denied 改为 **high risk、默认关闭、可显式授权/撤销**（`grant(cap,{consent:"user-explicit"})`；中枢两步确认 + 高风险警告），不再硬性否决。
- **能力适配器**：新增 `setCapabilityAdapter(cap,{id,run})` / `clearCapabilityAdapter(cap)` / `invokeCapability(cap,input)`——皮肤不内置危险实现；high 权限只有在“已授权 + 未暂停 + 适配器存在”时才会调用你注册的适配器，异常返回 `adapter-error`，全程审计 `action:"capability"`（不记录输入原文）。
- 权限总览 UI 按 safe/medium/high/forbidden 分组着色；6 个 high 行可两步确认授权/撤销；`agent` 行只读“永久禁止（驱动 DSH）”。
- 文档：更新 [docs/AI-PET-PERMISSIONS.md](docs/AI-PET-PERMISSIONS.md)（新矩阵/适配器契约/风险）、新增 [docs/RELEASE-1.4.0.md](docs/RELEASE-1.4.0.md)；`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = 1.4.0。
- 静态链：build 26/26、test 67/67、structure/audit（高风险可授权适配器 / 仅 agent 硬禁）/check-css/verify/i18n 全绿；Node 冒烟 = v1.3 410 条回归更新 + 高风险授权/适配器段。

## [1.3.0] - 2026-11-10

### 发布说明

- **角色入口收进桌宠**：删除设置页「角色 / 生活」独立页（移除 `src/74-life-settings.js`，26 片段）与侧栏 footer「角色」按钮（`sidebar.footer.action` 注册移除）；唯一入口是桌宠——右键桌宠直接打开角色中枢，或点桌宠 → 菜单新增第 7 项「角色中枢」。
- **功能不丢**：原设置页内容并入中枢新增「生活节奏设置」卡片（静默开关/起止、每日主动额度、起床/睡觉、虚拟时钟偏移、记忆统计），玻璃/形象/上传/AI/Agent/权限/审计全部保留。
- 文档：新增 [docs/RELEASE-1.3.0.md](docs/RELEASE-1.3.0.md)，更新 AI-PET-PERMISSIONS 控制面说明；`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = 1.3.0。
- 静态链：build 26/26、test 67/67、structure/audit/check-css/verify/i18n 全绿；Node 冒烟 = v1.2 378/378 回归（入口断言更新）+ v1.3 入口段。

## [1.2.0] - 2026-11-10

### 发布说明

- **右键桌宠 → 角色中枢**：`contextmenu` 直接打开（preventDefault，不干扰左键菜单/拖拽），中枢不可用时回退原菜单。
- **接入真实 DSH Agent（受控）**：新增第 27 片段 `src/48-pet-agent.js`（region `pet agent`），走客户端 `remote.session`（list/create/prompt/follow）。大脑新增 medium 权限 `agentChat`（默认关；`grant` 需 `{consent:"user-explicit"}`，可 revoke；`status()`/`permissions()` 同步为 15 行）。中枢新增「AI Agent（实验）」卡片：授权两步确认、新建桌宠会话/选现有会话、连接/断开/打开会话、预算与状态、风险提示；聊天在已连接时走 Agent（回复解析失败→“已发送，打开会话查看”），未连接/未授权回落本地大脑/LLM。
- **严格规范**：仅用户手动触发（无定时器/生活/职责钩子）；每日 ≤10（1..30）、单次 ≤500 字、回复 ≤60s、同时 1 条；只调用 list/create/prompt/follow，**绝不** cancel/approve/attachment；固定“只回答”引导语；发送/失败/连接写审计并镜像 `tianlightPet.audit`；断开/撤销立即回落。`agent`（自主驱动任务/工具）仍永久禁止，7 项 forbidden 不变。
- **文档**：更新 [docs/AI-PET-PERMISSIONS.md](docs/AI-PET-PERMISSIONS.md)（agentChat 规范与风险）、新增 [docs/RELEASE-1.2.0.md](docs/RELEASE-1.2.0.md)；`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = 1.2.0。
- 静态链：build 27/27、test 67/67、structure/audit/check-css/verify/i18n 全绿；Node 冒烟 = v1.1 283/283 回归 + AGENT 段。

## [1.1.0] - 2026-11-10

### 发布说明

- **角色中枢**：侧栏 footer「角色」按钮 + 全屏面板，一屏管生活状态、专注/静音、液态玻璃、形象、AI 对话、权限、审计；×/Esc/遮罩关闭、焦点还原；`globalThis.tianlightRoleHub`；实例诊断 `hub()`。
- **AI 桌宠（严格权限）**：新增第 25 片段 `src/44-pet-brain.js`（region `pet brain`）。本地大脑（12 类意图、中英双语、短句安静语气）+ 可选 `window.tianlightPetLLM` 适配器；能力白名单：safe 六项默认授予、`llm` 需用户显式 `{consent:"user-explicit"}`、**7 项永久禁止**（`agent/network/files/shell/approve/message/install`，代码层不可授予）；LLM 硬上限（日 20≤50、分钟 3、输入 280、输出 600 字、12s 超时、固定安全系统提示、只发当前一句、无 DSH 会话/文件/凭据）；HTML 清理；失败回退本地；审计环形 60；暂停/击杀开关；`globalThis.tianlightPet`；实例诊断 `pet()`。
- **形象替换补完**：角色中枢支持本机直接上传图片/视频（≤32MiB，客户端前置校验 + host `_upload` 服务端校验），上传后即时切换。
- **文档**：新增 [docs/AI-PET-PERMISSIONS.md](docs/AI-PET-PERMISSIONS.md)（权限矩阵/硬上限/适配器契约/审计）、[docs/RELEASE-1.1.0.md](docs/RELEASE-1.1.0.md)。
- 第 26 片段 `src/76-role-hub.js`（region `role hub`）；`src/99-apply.js` 安装 pet brain / role hub；`src/20-stylesheet.js` 中枢样式；`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = 1.1.0。
- 静态链：build 26/26、test 67/67、structure/audit/check-css/verify/i18n 全绿；Node 冒烟在 v1.0 169/169 基础上新增 BRAIN/HUB 段；真浏览器级仍受本会话沙箱限制。

### 新增

- 角色中枢 overlay + 侧栏入口；玻璃实时切换；专注/静音快捷键；形象列表 + 上传；AI 对话；权限表（含永久禁止只读行）；审计列表。
- `globalThis.tianlightPet` v1 API：`status/permissions/grant/revoke/chat/say/setLLM/clearLLM/pause/resume/audit/maybeProactive`。
- `globalThis.tianlightRoleHub` v1 API：`open/close/status`。

### 变更

- `src/99-apply.js`：新增 pet brain / role hub 安装与诊断；`src/20-stylesheet.js`：中枢样式；`tools/build.mjs`/`structure.mjs`：26 片段 + 两个新 region；`tools/audit.mjs`：v1.1 权限/中枢/上传守卫。

## [1.0.0] - 2026-11-10

### 发布说明

- **正式版 v1.0.0**：桌宠从单一装饰升级为**多功能角色智能体**（虚拟时钟、每日作息、主动开口预算、跨会话记忆、职责提醒闸门/延迟/回放）；形象可替换为**图片或 ≤32 MiB 视频**；新增可选**液态玻璃**（真实/柔和/磨砂三档，低电量自动降级）；新增「角色 / 生活」设置页、专注计时与互动记忆；一轮节能与稳定性优化。**无宿主路由改动**，升级后 Ctrl+F5 即可（若面板提示宿主半需重启，重启一次即消除）。
- 新增对外 API：`globalThis.tianlightLife`（生活节奏/媒体/专注/记忆）、`__dshTianlightInstance.life()/glass()`；职责通道升级到 v1.1（生活闸门、`deferred` 出站、`replay` 回放、媒体 `tianlight:pet-media` 事件）。
- 文档：[docs/RELEASE-1.0.0.md](docs/RELEASE-1.0.0.md)、[docs/DUTY-CHANNEL.md](docs/DUTY-CHANNEL.md)。

### 新增

- 第 23 片段 `src/42-life.js`（region `life rhythm`）：生活节奏引擎 + 可替换形象解析（图片/视频≤32MiB、`_wallpapers` 素材筛选、`setMedia`/`tianlight:pet-media`）。
- 第 24 片段 `src/74-life-settings.js`（region `life settings`）：DSH 设置页「角色 / 生活」（slots `settings.section` id `tianlight-role`，order 110）。
- 液态玻璃三档（`src/57-glass.js` + stylesheet）：`off/frosted/soft/real`，持久化 `tianlight.glassDepth`，body `data-tl-glass-depth` / `data-tl-glass-effective`，低电量/15fps 自动降级，`prefers-reduced-motion` 关闭动画。
- 桌宠菜单「静音 1 小时」「专注 25 分钟」；互动记忆（摸摸/喂食/逗猫棒/交谈/连续天数）。
- 职责通道 v1.1：lifeGate 闸门、延迟队列（≤8、去重、优先级、持久化）、`tianlightDuty.replay()` 回放、出站 `{type:"deferred"|"interrupt"(replayed)}`。

### 变更

- `src/40-companion.js`：图片/视频双渲染、媒体实时切换、6 项菜单换行、idle 自适应节能、职责通道 v1.1。
- `src/99-apply.js`：安装 life rhythm / glass depth / life settings；实例诊断 `life()`/`glass()`。
- `src/20-stylesheet.js`：视频形象、菜单换行、液态玻璃三档、角色设置页样式。
- 浏览器片段 22 → **24**；`BUILD`/`HOST_BUILD`/`package.json`/`skin.json` = **1.0.0**；静态链 build 24/24、test 67/67、structure/audit/check-css/verify/i18n-audit 全绿。

### 节能/稳定

- 生活定时器 30s、hidden 跳过；idle 低档降频；液态玻璃 off 时零合成层、低电量压平；状态写盘仅变化时；延迟队列有上限；新增监听器全部成对清理。

### 兼容性

- 支持范围不变：`>=0.2.0-rc.1 <0.3.0`（DSH 0.2.0 / 0.2.1 / 0.2.2 同一构建）；旧数据缺省兼容；无宿主协议变更。
- 已知边界：职责通道真实浏览器级验收受本会话沙箱限制（Edge Mojo 管道），harness 待非沙箱环境补跑；真实信号源采集仍属角色包/适配器后续工作。

## [0.7.0] - 2026-11-10

### 发布说明

- **职责通道（Duty Channel）**：新增浏览器半跨插件接口 `globalThis.tianlightDuty`（`send` / `subscribe` / `status` / `clear`，`version:1`）与 `document` 事件 `tianlight:duty`（入站）/ `tianlight:duty-action`（出站）。外部角色包/职责引擎可以在桌宠旁显示带选项按钮的职责气泡（`interrupt`）、普通短句（`speak`）或清理气泡（`clear`），并把用户选择（等会儿/静音 1 小时/休息时再说/额度）与 TTL 超时（`timeout`）回传。fail-closed 校验（类型/长度/数量）、`companion-off` 降级、气泡与普通台词 DOM 隔离、键盘可达、卸载还原上一实例 API。
- **只改浏览器半**：`lib/index.js` 宿主半与 `BUILD` 不变（仍 0.6.0），`HOST_BUILD` 保持 0.6.0 以通过握手；**升级后不需要重启 DSH Desktop**，Ctrl+F5 刷新页面即可。职责通道随「薄荷桌宠」模块启用/关闭而降级/恢复。
- 文档：[docs/DUTY-CHANNEL.md](docs/DUTY-CHANNEL.md)。角色包侧桥接与场景证明见 `rolepack/quiet-writing-companion/`（`docs/ROLEPACK-DUTY.md`、`docs/ADAPTERS.md` §3.5）。

### 变更

- `src/40-companion.js`：新增职责气泡 DOM/生命周期与 `installDutyChannel()` / `normalizeDutyAction()` / `dutyChannelStatus()`；`companionDutyBridge` 作为可切换模块的桥接持有者。
- `src/20-stylesheet.js`：职责气泡与选项按钮样式（`[data-tl-duty]`），复用现有 `--tl-*` 变量。
- 台词键（`duty.choice.*` / `duty.aria`，zh/en 成对）加在 `src/40-companion.js` 的 `registerTl5Strings` 内。
- `src/99-apply.js`：安装 `ui-skin-tianlight: duty channel`（在模块运行时之后），实例诊断新增 `duty()`。
- 版本：`package.json` / `skin.json` = **0.7.0**；静态链 build 22/22、test 67/67、structure/audit/check-css/verify/i18n-audit 全绿（i18n zh/en 860 键）。

### 兼容性

- 支持范围不变：`>=0.2.0-rc.1 <0.3.0`（同一份构建继续支持 DSH 0.2.0 / 0.2.1 / 0.2.2）。
- 旧客户端 × 新宿主、新客户端 × 旧宿主均不受影响（本版无宿主改动）。
- 已知边界：真实信号源采集（DSH session/审批 → 职责层事件）仍属职责层/适配器侧，不在本皮肤内；职责气泡目前由外部代码主动调用。

## [0.6.0] - 2026-11-10

### 发布说明

- v0.6.0: Wallpaper Engine library integration (new feature). (1) Host half vendors the MIT dsh-we-wallpaper 0.4.0 bridge: Steam/WE auto-detection (registry -> libraryfolders.vdf -> default paths, workshop 431960 + projects), pure-JS scene.pkg/TEX 4K static extraction, and the /api/we-wallpaper route family (list, preview, media with Range, pkg, web, diagnostics, optional scene-video; dsh-app origin allowed, cross-site rejected, id resolution via scan map + per-segment containment). _wallpapers now appends the auto-detected library items (we:<id>, kind/weType/weSource/title/url/preview/source) and _engines adds weLibrary{found,count,root} + capabilities.weLibrary; on this machine 38 items = 3 local + 35 Wallpaper Engine, 8/8 workshop scene.pkg decoded to 4K PNG/JPEG. (2) New 22nd client fragment src/72-we-library.js: DSH settings page '壁纸 / Wallpaper' (settings.section tianlight-wallpaper), a sidebar Settings function button (sidebar.footer.action), and a full-screen library overlay (z-index 2600) - auto-scanned preview grid with search, type filters, refresh, in-use highlight and click-to-apply for video/web/image and scene HD stills (pkg/ diagnostics->preview fallback), plus optional scene animated-cache generation (readable 503 when unsupported). The quick picker now shows engine items automatically (壁纸引擎 chip, previews, badges, scene static hint) and advanced Sources replaces the folder-path flow with an auto-detect row + 'Open library' button (manual path collapsed). (3) Licenses: dsh-we-wallpaper MIT + wcap Unlicense attribution in lib/we-wallpaper and docs/THIRD-PARTY.md. Verified: 4 runtimes 387/387 assertions (web 96/96 x3, Desktop 99/99), 0 console errors; Wallpaper Engine W self-check 23/23 on web and 23/23 on Desktop (slots registration, sidebar button, real host previews, real-mouse click-to-apply, overlay open/close, console clean); host real-machine routes 38/35 items and 4K scene extraction; static chain incl. 67 host tests and i18n audit green.

> 交付状态：代码已定稿——git `acb17a6`；`lib/client.js` **896,889 字符 / 930,994 字节 / 22 片段**；
> `BUILD`/`HOST_BUILD` = 0.6.0；静态链 build --check **22/22**、**test 67/67**、
> structure/audit/check-css/verify/i18n-audit 全绿。W 自检 v0.2.2 web **23/23**、v0.2.2 Desktop **23/23**；
> 4-runtime 全量矩阵见 `diag/skinlab/V060-VERDICT.md`（发布前以该文件为准）。tag 未切。

### 新增

- **Wallpaper Engine 库集成**：宿主半新增 `lib/we-wallpaper/host.mjs`（内嵌 MIT 的 dsh-we-wallpaper v0.4.0
  @ `61ccaa2`）——自动发现 Steam/WE 安装、扫描 `steamapps/workshop/content/431960` 与
  `projects/{myprojects,defaultprojects}`、纯 JS 解码 `scene.pkg`/TEX 出 4K 静态图；本机真实结果
  `_wallpapers` **38 = 本地 3 + WE 35**（workshop 16 / project 19；scene 22 / video 7 / web 3 / other 3；
  11 条中文标题），`_engines.weLibrary={found:true,count:35,root}` + `capabilities.weLibrary`，
  8/8 workshop 场景解出 4K（33MB `.pkg` → 4.4MB PNG，首次 78–1449ms/缓存 23ms）。
- **新路由前缀 `/api/we-wallpaper/*`**：`list`、`state`、`preview`、`media`（Range 206）、`pkg`、
  `web/<id>/<path>`、`diagnostics`、`scene-video/{generate,status,media}`；`dsh-app` 与本机 origin 放行、
  跨站 403、id 经扫描映射 + 逐段 containment。
- **客户端第 22 片段 `src/72-we-library.js`**：设置导航「壁纸 / Wallpaper」页（`settings.section`
  id `tianlight-wallpaper`）+ 侧栏 Settings 旁按钮（`sidebar.footer.action`）+ 全屏浮层
  （`z-index:2600`、×/Esc/mask、`tianlight:open-wallpaper-library` 事件入口）；预览网格/搜索/类型筛选/
  刷新/使用中/toast；点卡应用 video→media、image→media、web→网页、scene→pkg（无 pkg →
  diagnostics → preview 回退）；可选「生成动态」（真实 `{ok,status:{phase,progress,error}}` 轮询，503 可读）。
- **快捷选择器**：WE 卡片自动出现（「壁纸引擎 35」chip、预览优先、video/scene/web 徽标、场景「静态高清」提示）；
  高级 ① 新增自动检测行（总数 + Steam/project 拆分）+「打开壁纸库」，旧手动目录折叠为兜底。

### 变更

- 浏览器半 21 → **22 个片段**（新增 `72-we-library`）；宿主半新增 `lib/we-wallpaper/`（路由表 + 扫描/解码）；
  `build.mjs`/`structure`/`verify`/`pack`/`snapshot` 工具链同步。
- 纯逻辑回归测试 61 → **67 条**（+6 WE fixture；测试用 `TIANLIGHT_WE_DISABLE_SCENE_VIDEO=1` 跳过真实捕获）。
- `_wallpapers` 只在末尾追加、旧条目顺序/id 不变；`_engines` 只加字段；`capabilities.weLibrary` 是入口依据
  （**全部 additive**）；WE 未安装时 `{found:false,count:0}`。
- 新增第三方与许可说明：[docs/THIRD-PARTY.md](docs/THIRD-PARTY.md)（MIT dsh-we-wallpaper、Unlicense wcap、
  RePKG/WebWallGL MIT）；`lib/we-wallpaper/LICENSE` 与 `vendor/we-wallpaper/wcap/LICENSE` 随包分发。

### 兼容性

- 支持范围不变：`>=0.2.0-rc.1 <0.3.0`，同一份构建继续支持 DSH 0.2.0 / 0.2.1 / 0.2.2。
- **升级后必须重启 DSH 一次**（新增 host 路由），再 Ctrl+F5；场景动态缓存 **Windows-only**。
- 旧宿主 × 新客户端：WE 路由 404 → WE 页面提示「宿主半需重启/更新」，其它功能正常；
  **该组合未真机复验，标为已知边界**。
- 逐项细节与验证表：[docs/RELEASE-0.6.0.md](docs/RELEASE-0.6.0.md)；上一版 [docs/RELEASE-0.5.3.md](docs/RELEASE-0.5.3.md)。

## [0.5.3] - 2026-11-09

### 发布说明

- v0.5.3: wallpaper UX overhaul and self-check hardening (no new features). Fixes the reported symptoms: (1) 'wallpaper UI almost unresponsive' - real-mouse diagnosis found DSH product can leave an invisible full-viewport z-index:1000 modal mask swallowing clicks while keyboard works; skin overlays now sit above it (scrim 1290 / panel 1300 / handle 1310 / font 1320), proven with an injected stale mask; also C3 adaptive no longer false-freezes the 4K video wallpaper (focus/visibility gating, 5 consecutive low samples over 10s, 5-minute probe cooldown, transition-only logs), frame-cache misses no longer log 404s, audio warnings only on user gesture. (2) Wallpaper quick picker REDO - visual 2-column thumbnail grid, click any card to switch with toast + in-use chip; no file/URL/WE/GLSL import in the quick view (advanced '更多设置' only), edge handle and Alt+W open the picker. (3) 'language switching broken' - explicit zh/en now switches skin copy only (no DSH locale.setLocale side effect), auto follows DSH locale, instant re-render + persistence. (4) weather/smart context quality - safe OFF defaults (timeOfDay/focusLink/adaptive/weather), migration preserves existing choices, time-of-day brightness capped at 6% with impact readout + off button, weather folded into a collapsed experimental block with zero network while off and readable failure/retry, restore-defaults button. Verified: 4 runtimes 387/387 assertions (web 96/96 x3, Desktop 99/99), 0 console errors; real-mouse self-check 39/39 (picker/stale-mask/language/console/weather); old-host degradation 17/17.

> 交付状态：已整合并验证——git `73b378d`；`lib/client.js` **827,150 字符 / 859,341 字节 / 21 片段**；
> build --check 21/21；静态链（含 i18n-audit）全绿（test 61/61）。
> 运行时矩阵：**4/4 运行时 PASS，387/387 断言**（web 96/96 ×3 + Desktop 99/99；0 failed / 0 skipped /
> 0 console error）；真实鼠标 **P1–P5 39/39 PASS**；旧宿主降级 **17/17 PASS**。
> 证据 `diag/skinlab/V053-VERDICT.md`，详见 [docs/RELEASE-0.5.3.md](docs/RELEASE-0.5.3.md) §8。
> 本版**不含新功能**，是响应用户新反馈的大修版；fragment 数仍 21，无新增宿主路由；tag 未切。

### 修复

- **壁纸快捷选择重做**（用户明确要求）：pick 视图改为纯视觉缩略图网格（2 列大卡片、使用中高亮、点击立即切换 +
  toast）；**移除 pick 视图的上传/URL/WE/GLSL 导入与文件选择行**（只在「高级」保留）；面板头「更多设置」↔
  高级顶部「返回快捷选择」互切；边缘手柄 / Alt+W 默认打开快捷选择；卡片点击乐观高亮，失败回退并显示错误
  （壁纸模块关闭时提示去高级开启，不再静默无反应）。
- **整页点击无响应**：根因是 DSH 产品可能残留不可见全屏 modal mask（`position:fixed`、`z-index:1000`、
  `pointer-events:auto`）吞掉真实鼠标点击而键盘仍可用。修复：皮肤浮层抬到 **z-index 1290–1320**
  （scrim 1290 / 壁纸面板 1300 / 边缘手柄 1310 / 字体面板 1320），仍从 Desktop 标题栏下方开始、不遮应用菜单，
  保留 Alt+W/Esc/Tab 键盘路径；真实鼠标 P1–P5 **39/39 PASS**（详见 RELEASE §8）。用户若仍遇整页点不动：按 Esc/重启 DSH
  清理产品弹窗残留，再点面板右上「更多设置」。
- **C3 自适应误冻结**：live 控制台可见 `adaptive:video-static` / `adaptive:probe` / `adaptive:cleared` 循环
  （后台窗口低 FPS 被误判）。修复：默认关闭（新配置 `adaptive:false`，旧用户已持久化选择保留）；仅在页面可见
  且窗口聚焦时采样；连续 5 次低样本且跨度 ≥10s 才降档；降档后 5 分钟冷却；只在状态变化时记日志；
  重新聚焦/用户恢复立即清除；⑪ 增加「自动降档可能冻结动态壁纸」提示 + 锁定按钮。
- **语言切换**：显式「中文 / English」**只切皮肤文案，绝不调用 `locale.setLocale()`**，不再连带切换 DSH 界面语言
  （旧实现造成整页闪动/状态丢失/看起来“切不动”）；「跟随 DSH」仍订阅 `locale/change`；语言行提示更新；
  非 React 文案统一走 `data-tl-i18n-key` / `data-tl-i18n-title-key` 契约刷新（语言事件时刻扫描）。
- **天气 / 智能情境安全默认**：`timeOfDay` / `focusLink` / `adaptive` / `weather` 全部默认 OFF
  （已持久化合法选择保留，迁移安全）；C1 只做 |亮度影响| ≤6% 的小偏移并显示影响值 + 关闭按钮；
  C4 折叠进「实验性功能（需要联网，Electron 下可能受网络策略限制）」、默认关、零网络请求、失败可读 + 重试；
  ⑨ 增加「恢复默认」按钮。
- **控制台静音**：frame-cache miss 不再产生 404 控制台错误（未知 key 本地 miss，不探测；只有已捕获 key 才探测，
  改用 fetch + blob URL）；捕获延迟 2500ms 且仅可见/非低电量执行；`audio:system-failed` 只在用户触发时告警。

### 变更

- 版本 `0.5.3`（构建标记同步）；无新增宿主路由/选择器桥规则；新增本地键 `tianlight.cache.known`
  （已捕获帧缓存 key，本地数据、不参与宿主同步）。
- **行为变更**：皮肤语言不再联动 DSH 界面语言；C1/C2/C3/C4 默认 OFF。详见
  [docs/RELEASE-0.5.3.md](docs/RELEASE-0.5.3.md) §5–§6 与 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) §2.3。

### 兼容性

- 支持范围不变：`>=0.2.0-rc.1 <0.3.0`，同一份构建继续支持 DSH 0.2.0 / 0.2.1 / 0.2.2。
- 语言/点击/默认值修复都是纯客户端逻辑，不改变 `_settings` 协议与宿主路由；旧宿主/旧 DSH 同样生效。
- 逐项细节与占位：[docs/RELEASE-0.5.3.md](docs/RELEASE-0.5.3.md)；上一版 [docs/RELEASE-0.5.2.md](docs/RELEASE-0.5.2.md)。

## [0.5.2] - 2026-11-09

### 发布说明

- v0.5.2: self-check hardening release (no new features). Fixes the reported symptoms: (1) settings data safety - host adoption no longer deletes local-only keys, pre-adoption backup tianlight.backup.host + recover button, full first-boot push with retry; (2) mixed zh/en copy - missing en keys for adaptive reasons, localized provider/layer/shader/audio/low-power strings, dynamic ctx/wp keys literalized, new tools/i18n-audit.mjs in the check chain; (3) panel UX - library loading state + retry, advanced-view hint, English label wrapping, localized low-power detail. Verified: 4 runtimes 387/387 assertions (web 96/96 x3, Desktop 99/99), 0 console errors; self-checks 7/7 mixed-language, 81/81 layout in zh+en at 4 viewports, 10/10 settings persistence incl. partial-host no-data-loss, old-host degradation 17/17.

> 交付状态：已整合并验证——git `fe32f7f`；`lib/client.js` **798,816 字符 / 829,659 字节 / 21 片段**；
> 静态链（含 `tools/i18n-audit.mjs`）全绿（build --check 21/21 / test 61/61 / structure --strict / audit /
> check-css / verify / i18n-audit；zh=787 / en=787，referenced 619，missing/only/en-CJK 均为 0）。
> 运行时矩阵：**4/4 运行时 PASS，387/387 断言**（web 96/96 ×3 + Desktop 99/99；0 failed / 0 skipped /
> 0 console error）；三类用户问题自检 **A 7/7、B 81/81、C 10/10**，Desktop 10/10，旧宿主降级 17/17。
> 证据 `diag/skinlab/V052-VERDICT.md`，详见 [docs/RELEASE-0.5.2.md](docs/RELEASE-0.5.2.md) §5.2。
> 本版**不含新功能**，只修用户反馈的三类问题（数据安全 / i18n / 面板体验）；fragment 数仍 21；tag 未切。

### 修复

- **设置/壁纸选择丢失、重启不恢复（数据安全，最严重）**：根因是 `applyHostSettings()` 在宿主 revision 更新时
  删除宿主快照里没有的本地 `tianlight.*` 键，宿主文件一旦不完整（首启/其它浏览器子集/推送失败）就清空用户设置。
  v0.5.2 改为：**宿主有的键按宿主落地、显式 `null` 墓碑仍删除、宿主没有的本地键保留并回推宿主**；
  采纳前把本地可同步键备份到 `tianlight.backup.host`（本地键，`tianlight.backup.` 前缀不参与宿主同步，256KB 上限）；
  ⑦ 工程新增「恢复宿主导入前备份」；bootstrap 首启全量推送、失败按需重试一次（1s，仅 network/5xx/超时）；
  `tl5Diag("settings")` 记录 `{localKeys, remoteKeys, pushedKeys, pushRetried}`。
  平台级证据：首启 6 键全量推送、二次加载不重复推、宿主子集 revision 更高时本地 6/6 保留并回推（备份 451B）、
  null 墓碑仍删除、PUT 失败重试后成功、恢复 1 项。
- **语言/文案中英混杂**：`engine.adaptive.staticReason/fpsReason` 缺 en（回退中文）；`30-wallpaper.js` 的
  provider/layer/shader 提示与 `55-lowpower.js` 的低电量 detail、音频 stop 直出中文；`ctx.*` 动态拼接绕过审计；
  `12-schema` 的 `settings.*` 只能运行时注册。修复：补齐 en/zh key；30 全面 getter 化（渲染时翻译、完整字面量
  key 映射）；55 结构化 `detailKey`/`detailParams`；35/70 动态拼接改字面量；13-i18n 工厂期注册 schema 字典。
  新增 `tools/i18n-audit.mjs`（缺 key / 仅一种语言 / en 混中文即红；zh 纯英文为报告项）并纳入 `npm run check` 与 CI。
- **面板/分区错位、重叠、被裁切或打不开**：首次打开清单加「加载中…」态，失败先 1.2s 静默重试一次，两次失败才
  显示错误 + 行内「重试」；pick 视图加「更多设置在右上『高级』」提示；英文长标签允许换行兜底；低电量 detail
  本地化。布局自检：4 视口（1292×826@2 / 1406×803 / 1024×700 / 900×650）+ Desktop 标题栏下 7 个扩展分区
  全部可展开、无重叠/裁切/横向溢出（B/B2 **81/81 断言**，zh+en × 4 视口；Desktop **10/10**）。

### 变更

- 新增工具 `tools/i18n-audit.mjs`；`npm run check` 增加 i18n-audit 步骤；CI（Node 20/22）增加 `i18n audit`。
- 新增本地专用备份键 `tianlight.backup.host`（不参与宿主同步）；⑦ 工程新增备份状态与「恢复宿主导入前备份」。
- 无新增宿主路由、不改选择器桥；宿主 build 标记 0.5.1 → 0.5.2（只刷新浏览器时仍有重启提示，功能不受影响）。

### 兼容性

- 支持范围不变：`>=0.2.0-rc.1 <0.3.0`，同一份构建继续支持 DSH 0.2.0 / 0.2.1 / 0.2.2。
- 数据安全修复是纯客户端逻辑，不改变 `_settings` 协议与设置键名；旧宿主/旧版本 DSH 同样生效。
- 备份键是本地数据：每台机器独立、不随宿主同步；恢复只覆盖备份内的键。
- 逐项细节与占位：[docs/RELEASE-0.5.2.md](docs/RELEASE-0.5.2.md)；上一版 [docs/RELEASE-0.5.1.md](docs/RELEASE-0.5.1.md)。

## [0.5.1] - 2026-11-09

### 发布说明

- v0.5.1: complete the v0.5.0 outline with C4 weather (optional, default off, keyless Open-Meteo, silent, ambience-only) inside the context panel; A2 Now Playing drives a real audio-level beat; companion speech now re-translates live on language switch; removed cosmetic rheostat render warnings; compact engine summary + web-wallpaper pause hint. Same build passes DSH 0.2.0/0.2.1/0.2.2: 387/387 runtime assertions (web 96/96 x3, Desktop 99/99), 0 console errors; old-host degradation 17/17.

> 交付状态：已整合（git `7282d94`；`lib/client.js` 768,962 字符 / 796,478 字节 / 21 片段；静态链全 PASS，test 61/61）。
> 运行时矩阵已判定：**4 个运行时 387/387 断言 PASS**（web 96/96 ×3 + Desktop 99/99；0 failed / 0 skipped /
> 0 console error），旧宿主 × 新客户端降级 **17/17 PASS**；证据 `diag/skinlab/V051-VERDICT.md`，详见
> [docs/RELEASE-0.5.1.md](docs/RELEASE-0.5.1.md) §8。v0.5.0 的 4 运行时判定（323/323）与旧宿主降级 17/17 仍然有效。

### 新增

- **C4 天气联动**（v0.5.0 未纳入 → v0.5.1 实现，**默认关**）：独立 `tianlight.weather` 持久化模型
  （`enabled/provider/city/latitude/longitude/intervalMin/last/lastError`），使用 **Open-Meteo 公共接口（免 API key）**：
  - 位置：城市解析（geocoding，count=1、中文）、手动经纬度（纬度 -90..90 / 经度 -180..180）、
    **仅点击触发的“使用当前位置”**（`navigator.geolocation`，绝不自动弹权限）；
  - 请求：仅显式启用且已定位才请求；15/30/60/120 分钟轮询（默认 30）；页面隐藏跳过、恢复可见立即刷新；
    8s 超时（AbortController）；单次失败最多 60s 后重试一次；失败全静默并保留上次观测；关闭时零请求/零定时器；
  - 映射：WMO 天气码 → `effectsController.ambience` 一个字段（雨类 `rain` 0.55 / 雪类 `snow` 0.5 /
    晴且白天 `spots` 0.2 / 其它 `none`），不碰壁纸、叠加层、玻璃；
  - 面板：C4 块在 ⑨ 情境分区内（不新增分区）；与 C1 同时开启时最后写入者为准，面板有冲突提示。

### 修复 / 打磨

- **A2 真实节拍**：系统音频回环激活时，⑩ 的两个节拍点由真实 analyser 电平驱动（`window.setInterval` ~10Hz，非 rAF）；
  回环关闭回到装饰性播放脉冲；低功耗/`prefers-reduced-motion` 冻结；interval 清理，无新增全局监听器。
- **同伴英文台词**：台词改为持有 i18n key、显示时翻译；语言切换时正在显示的气泡即时重译；菜单/aria 全双语
  （修 v0.5.0 英文模式下气泡残留中文的问题）。
- **删除 cosmetic 警告**：移除 `[ui-skin-tianlight] rheostat:render Object` 调试日志（v0.5.0 每运行时 4–6 条 → 0）。
- **引擎分区 UI**：摘要改紧凑短格式（`缓存 {hit}/{miss} · {自适应状态}`，不再省略号截断），完整缓存/自适应信息留在展开区；
  网页壁纸增加「暂停会卸载沙箱页面（项目内状态重置）」提示与截断的工程 URL（仅 `kind=web` 显示）。
- **测试/校验**：`tools/test.mjs` 的 build 握手断言改为从 `package.json` 读取版本（版本自增不会让旧断言失败）；
  `tools/verify.mjs` 更新为 0.5.1。

### 兼容性

- 支持范围不变：`>=0.2.0-rc.1 <0.3.0`，同一份构建继续支持 DSH 0.2.0 / 0.2.1 / 0.2.2；
  v0.5.1 **没有新增宿主路由、没有改选择器桥**（C4 只用标准 `fetch`）。
- **唯一可选联网**是 C4 天气：默认关、零请求；开启且定位后只请求 Open-Meteo（免 key、无账号、无遥测，
  只发送城市名/坐标）；无 SLA，失败静默降级。
- 宿主 build 标记 0.5.0 → 0.5.1：只刷新浏览器时面板会提示「宿主半待重启 DSH」（功能不受影响），重启一次消除提示。
- 逐项功能状态：[docs/V050-FEATURES.md](docs/V050-FEATURES.md) 的 C4 行已更新为「实现（v0.5.1）」；
  本版细节与剩余验证占位见 [docs/RELEASE-0.5.1.md](docs/RELEASE-0.5.1.md)。

## [0.5.0] - 2026-11-09

### 发布说明

- v0.5.0: modular workbench release - host settings sync + schema migration + module switches + render budget (P0), library v2/bundles/share links/typography (P1), time-of-day/focus/adaptive performance/readability (P2), parallax/click/ambience/transitions (P3), system audio/Now Playing/web wallpapers/dynamic resolution/frame cache/optional transcode (P4), keyboard a11y + zh/en i18n. Same build passes DSH 0.2.0/0.2.1/0.2.2 (323/323 runtime assertions, 0 console errors); old-host degradation 17/17.

> 交付状态：已整合并验证（git `72d72fe`；`lib/client.js` 724,684 字符 / 750,666 字节 / 21 片段；静态链全 PASS，test 61/61）。
> 运行时矩阵 **4/4 运行时 PASS（323/323 断言，0 failed / 0 skipped / 0 console error；web 80/80 ×3 + Desktop 83/83）**，
> 旧宿主 × 新客户端降级 **17/17 PASS**；证据 `diag/skinlab/V050-VERDICT.md`，详见
> [docs/RELEASE-0.5.0.md](docs/RELEASE-0.5.0.md) §4；逐项状态与残余风险见 [docs/V050-FEATURES.md](docs/V050-FEATURES.md) 与 RELEASE §9。

主题：在 v0.4.0「一份构建适配 DSH 0.2.0 / 0.2.1 / 0.2.2」的基础上，把皮肤扩展成一套**可开关、可观测、可回滚**的工作台。新增功能全部只依赖三条运行时线共有的稳定钩子，不写 DSH 构建哈希、不加版本分支。

### 新增

- **P0 工程地基**
  - E1 宿主配置同步：`GET/PUT /skin-tianlight/_settings` 把 `tianlight.*` / `dsh-tianlight:*` 设置存到插件目录 `state/settings.json`，跨浏览器一致；宿主不可用时自动退化为纯 localStorage 模式，不阻塞皮肤加载。
  - E2 schema 迁移：首次启动把 v0.4.0 及更早的存储键归一化到 schema v5，迁移前原始值备份到 `tianlight.backup.v5`；迁移失败只记录、不抛错。
  - E3 多窗口一致：BroadcastChannel + `storage` 事件同步同浏览器多窗口，最后写入者为准。
  - E4 工程面板（⑦）：语言开关（跟随 DSH / 中文 / English）、宿主/本地状态与配置版本、schema 迁移报告、模块开关、渲染预算只读指标（fps/抖动/档位/省电原因/缓存命中/特效开销）、诊断信息。
  - E6 CI：`.github/workflows/check.yml` 在 Node 20 与 Node 22 上无依赖执行完整静态链（build --check / test / structure --strict / audit / check-css / verify）；tag 推送额外校验 tag 与 `package.json` 版本一致并产出 `pack.mjs` 分发包 artifact。
  - 渲染预算：各新功能共享 `TL5_METRICS` 只读指标总线，面板只读展示，不做二次决策。
- **P1 数据与内容**
  - D1 壁纸库 v2：排序（名称/类型/最近使用/收藏优先）、标签 facet 多选、隐藏/收藏计数、空状态可复位；轮播「只轮播收藏」与同一份收藏数据一致。
  - D2 导入/导出包：`GET /_bundle` 流式导出 `manifest.json` + 设置 + 配方 + 壁纸；`POST /_import` 校验后原子导入；面板显示导入/跳过数量，设置写入宿主后刷新页面统一生效，失败不丢当前配置。
  - D3 配方分享链接：配方 JSON（`tianlight-recipe` v2）base64url 编码进 `#tl=…`；打开面板时检测、确认后才应用；非法链接只清 hash，不改设置。
  - D4 排版增强：内容最大宽度、段距、代码字号、阅读字体（系统/衬线），只作用于消息内容与代码块，不改应用骨架；旧排版存储值继续可读。
- **P2 情境与可读性**
  - C1 时段自适应：按本地时钟切换 dawn/day/dusk/night 外观（叠加层/玻璃/氛围/画面压暗），不换用户壁纸；手动时段优先。
  - C2 专注联动：检测 `[data-chat-running]`，生成中压暗+模糊场景，结束恢复；有独立开关，不覆盖手动暂停。
  - C3 性能自适应 v2：按实测帧率/抖动自动降档（着色器 60→30→15、视频→静态帧），原因可读、可锁定；不覆盖省电监管。
  - D5 可读性护栏：面板打开/壁纸变化时采样壁纸亮度与面板对比度，不足时只提亮面板底色与文字阴影（不改壁纸），阈值可配。
- **P3 特效与氛围**
  - B1 鼠标视差：场景层随指针轻微位移，幅度可调，默认关，低功耗/掉帧自动禁用。
  - B2 点击特效：点击处水波纹/火花，单层 canvas、30fps 上限、可关、掉帧自动关。
  - B3 氛围层：雨/雪/光斑，低帧率粒子场，省电/减少动效时冻结，与叠加层互不覆盖。
  - B4 转场：fade/slide/zoom/dissolve + 时长，切源保持音频状态；用上一帧快照做交叉过渡，不黑屏。
- **P4 壁纸引擎**
  - A1 系统音频回环：用户手势后 `getDisplayMedia({audio:true, video:true})`（只保留音轨），只做实时 AnalyserNode 分析（不录音、不上传），驱动音频响应着色器 `u_audio`；不支持/被拒/无设备三种状态可读。
  - A2 Now Playing：读取 MediaSession 元数据，拿不到就静默隐藏。
  - A3 网页壁纸：`kind="web"` 的 Web 项目经 opaque-origin 沙箱 iframe 渲染，失败回落上一张可播壁纸。
  - A4 动态分辨率：同一素材的 1080/1440/4K 变体按窗口宽 × DPR 自动选择，resize 防抖后交叉淡入切换。
  - A5 预裁剪缓存：可解码帧按窗口比例裁剪并写入宿主 `state/frame-cache/`，命中/未命中可观测；首屏用缓存图垫底。
  - A6 可选转码：检测本机 ffmpeg（缺失时隐藏入口），HEVC→H.264、GIF→MP4，输出 `assets/derived/`，不覆盖源文件。
- **其它**
  - D6 键盘与无障碍：面板/字体面板焦点陷阱、打开聚焦与关闭归还、`role="dialog"`/`aria-modal`、直播区播报、快捷键集中注册（Alt+W / Esc 保持）。
  - D7 zh/en 双语：接入 DSH locale 服务，语言切换无需刷新；显式选中文/English 时同步切换 DSH 语言；locale 服务缺席时退化为浏览器语言。本轮完成 322 处字面量转换、342 个 `lib.*` key，中文文案字节不变、代码层 0 处硬编码中文字面量。
  - E5 发布工具：`node tools/release.mjs` 一条命令完成版本自增 → 静态检查链 → 快照 → CHANGELOG → 提交 → 注记 tag，并打印回滚步骤；拒绝脏工作树、拒绝重复 tag、不联网。

### 变更

- `apply()` 支持异步：先 await 宿主设置引导（带超时），再按「常驻核心 → 模块运行时」顺序安装；设置服务不可用时退化本地模式，绝不阻塞皮肤出现。
- 壁纸面板在 ①–⑥ 之后新增扩展分区 ⑦–⑪（工程、特效与氛围、智能情境、音频与 Now Playing、库/包与分享），由注册表按 order 渲染，新增功能不再抢改同一个文件。
- 模块开关（壁纸/特效/情境/音频/桌宠/推理滑杆/排版可关；面板/取景/可读性护栏常驻）关闭时调用 disposer：对应 DOM、监听器、定时器全部移除，再打开重新安装。
- 样式改为「主表 + 各片段 `registerTl5Css` 块」拼成同一个 `<style>`，全部以 `body[data-dsh-tianlight]` 作用域开头。
- 宿主半新增 `lib/settings-store.js` / `bundle.js` / `media-cache.js` / `transcode.js` / `web-project.js`；`_engines` 追加 ffmpeg/缓存/设置 revision/能力清单。
- 快照与恢复扩展到 v0.5.0 宿主模块（`settings-store` / `bundle` / `media-cache` / `transcode` / `web-project`）。
- 已知取舍不变：设置面板不做实时背景模糊；面板取色仍只在打开时采样一次；新特效不做全屏 60Hz canvas。

### 兼容性

- 支持范围不变：`>=0.2.0-rc.1 <0.3.0`，同一份构建支持 DSH 0.2.0 / 0.2.1 / 0.2.2，不写构建哈希、不加版本分支。
- 新增功能只依赖三条线共有的稳定钩子：`[data-chat-running]`（C2）、locale 服务（D7）、既有选择器桥（不改）；宿主新路由在旧宿主上返回 404 时逐个静默降级（设置本地模式、包/分享/缓存/转码/网页壁纸入口自动隐藏）。
- 宿主半有变更：更新后需**重启一次 DSH**；只更新浏览器半仍可 Ctrl+F5。详见 `docs/RELEASE-0.5.0.md`。
- C4 天气联动本版**未纳入**——这是范围决定而不是缺陷（可选能力、默认关、需要外部 API key 与联网）。
  `A1` 系统音频回环依赖 `getDisplayMedia` 的浏览器/系统实现，`A6` 转码依赖本机 ffmpeg，均在缺失时降级。
- 已知取舍：A2 只读 MediaSession 元数据（装饰性脉冲，非真实节拍分析）；A3 网页壁纸暂停时卸载 iframe，项目内部状态会丢失；A4 动态分辨率依赖文件名约定；A5 缓存是 best-effort、可清空；C3 降档采样较粗（约 2s，静态帧后 60s 再探测）；面板扩展分区只在「高级」视图显示（pick 视图隐藏）；D2 导入的设置刷新后统一生效。
- 运行时矩阵与验证证据：4 个运行时 323/323 断言 PASS + 旧宿主降级 17/17 PASS（`diag/skinlab/V050-VERDICT.md`）；详见 `docs/RELEASE-0.5.0.md` §4 与 `docs/COMPATIBILITY.md` §3.2；已接受残余风险见 RELEASE §9。

## [0.4.0] - 2026-11-09

### 新增

- 同一份构建支持 **DSH 0.2.0 / 0.2.1 / 0.2.2** 三条运行时线：0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 三个 `dsh web` 运行时逐个实测（客户端应用、host 单例、面板、0 console error），Desktop 0.2.2-rc.1 真机复验。
- 新增 `tools/compat-matrix.mjs`：一次扫描任意多份 DSH 安装，逐版输出命中钩子层与 `COMPATIBLE / INCOMPATIBLE` 判定。
- 新增运行时诊断 `__dshTianlightInstance.features`（懒计算）：报告当前 DSH 实际渲染的槽位/数据属性/类名形状，便于一条命令定位「某版本样式不生效」。
- `skin.json` 增加 `dshCompatibilityRange` 与 `dshCompatibilityTested`（skin-manager 只读单串并安全忽略未知字段）。
- 文档：`docs/COMPATIBILITY.md`、`docs/RELEASE-0.4.0.md`。

### 修复

- 0.2.2 新增的 `data-message-bubble` 由选择器桥接支持；0.2.0/0.2.1 继续由 `_bubble` 段兜底。
- 宿主 build 握手与「需重启 DSH」提示沿用 v0.3.0 机制。

## [0.3.0] - 2026-11-09

针对「皮肤不适配当前 DSH」「界面重复堆叠、壁纸界面功能错误未响应」的彻底重做，基线为 DSH Desktop 0.2.1-rc.3。

### 新增

- 桌面标题栏 40px 安全区：面板/遮罩/把手/字体面板从标题栏下方开始，不再被桌面菜单层（z-index 1100）盖住。
- 面板每次打开重挂载：不再卡在「WE 0 张」空筛选，空筛选提供「查看全部壁纸」出口，计数改为「可见 / 全部 张」。
- 选择器桥改为「Slot 契约 → 产品 `data-*` → 类名分段名」分层发现，只标记最外层同类节点；模型胶囊 8 层→1 层，菜单/气泡各 1 层。
- 单例热重载清理：`globalThis.__dshTianlightInstance.dispose()` 优先熔断旧 cordis fiber 并清理 slot 注册，不再出现第二只猫/第二个滑杆。
- 面板填充可读性下限（≥0.96），玻璃倍率调低时不再透出侧栏文字。
- Esc 关闭面板；简单视图保留收藏/显示隐藏入口；底部安全区。
- 宿主半加固：`_we-roots` 只收 JSON 与绝对路径、超限 413；`_engines` build 握手；上传同名并发原子占位。

### 修复

- 删除按选择器删 DOM 的旧幂等守卫（含错误的 `[data-tl-companion]` 选择器）。
- 删除重复的 composer/settings/sidebar CSS 死规则；补 0.2.1 的 `data-slot` 槽位钩子。

### 验证

- 隔离 DSH 实例 + Edge CDP 14/14 断言；`npm run check` 全 PASS；真实窗口截图复验。详见 `docs/RELEASE-0.3.0.md`。

## [0.2.1] - 2026-10-29

- 适配 DSH 0.2.1：停止把右侧 dock 面板误标为设置面板，增加超大盖章保护；按 DSH 0.2.1 构建选择器重映射输入卡玻璃、设置面板、侧栏、模型胶囊与消息气泡。
- 过渡到「运行时选择器桥」：不再依赖构建哈希，rc.4/rc.5/alpha.2 钩子预检通过。

## [0.2.0] - 2026-10-28

- 皮肤拆分为 `src/` 多片段 + `tools/build.mjs` 构建单文件 `lib/client.js`；CSS 零哈希依赖。
- 播放稳定（P0）：播放状态总线 + 单入口 `attemptPlay()`、手势解锁、看门狗、静态帧垫底、暗化层。
- 壁纸库与轮播（P1）、WebWallGL 场景通道（P3，可选 vendor）。
