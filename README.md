# 天光（TIANLIGHT）— DSH 桌面端 / Web 皮肤插件

**一套皮肤，两个入口。** 天光是 DeepSeek Harness 的标准 bundle：同一份构建同时运行在 **DSH Desktop**（Windows / macOS / Linux 桌面壳）和 **DSH Web GUI**（浏览器访问 `dsh web`）。桌面端与 Web 端共用同一套前端，外观、设置、壁纸、桌宠、职责通道和可读性护栏完全一致；需要宿主本机能力的功能（例如本机 Wallpaper Engine 库）由当前 DSH 宿主提供，两端都会按宿主能力自动降级。

> **当前版本：v2.8.0**「适配 DSH 0.3.0」 · [GitHub Release](https://github.com/MilkySnowWay123/dsh-client-ui-skin-tianlight/releases/tag/v2.8.0) · [npm](https://www.npmjs.com/package/dsh-client-ui-skin-tianlight) · [dsh-market](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)

- **外观**：新海诚式天光配色、全屏循环视频/图片壁纸、半透明玻璃面、浅色/深色/随天光三种主题模式，以及 18.5 秒长片或紧凑版开机动画。
- **壁纸**：壁纸库支持上传、轮播、URL、ShaderToy GLSL 与可选的 WebWallGL 场景；桌面端/本机宿主还能浏览 Wallpaper Engine 库（Steam 创意工坊与本地项目），提取场景预览并录制 12 秒片段。
- **桌宠**：可拖拽的薄荷小猫，能记时间、记事、聊天；AI 对话走 DSH 里配置的模型，权限严格，带本地对话历史、动作包、可选自主学习与「收起桌宠」总开关。
- **可读性**：护栏**默认关闭**（v2.7.0 的默认观感变更）：新安装不再自动给侧栏/对话区加深色底；需要时可在 壁纸 → 高级 → 可读性 手动开「自动 / 加强」，阈值仍 4.5（3–7 可调），显式设置原样保留、没有隐藏迁移。护栏开启时的数字仍由像素探针当裁判（v2.6.0 基线 A9 100/100、full 86 172/172）。
- **壁纸面板**：默认「选壁纸」视图保留当前壁纸/画质信息，管理动作收进高级；长列表分页渲染、缩略图懒加载、请求可取消、上传键盘可达（v2.7.0）。**主题壁纸（分模式壁纸）自 v2.7.2 起是显式开关**：默认关闭时切浅色/深色不会更换壁纸，旧槽位数据保留；需要「浅色一张、深色一张」时在 壁纸 → 高级 → ④ 外观 或 角色中枢 → 外观 打开「主题壁纸」，并用卡片上的 ☀/☾ 指定。
- **数据与隐私**：设置、壁纸、对话、心情与授权全部留在本机 profile 的 `tianlight/` 下；没有账号、遥测或第三方统计；只有天气联动会请求 Open-Meteo，且需要你显式开启。

## 安装：桌面端与 Web

| 入口 | 安装方式 | 说明 |
| --- | --- | --- |
| **DSH Desktop**（推荐） | Settings → Plugins → Plugin Market 搜索 **天光 / TIANLIGHT**；或完全退出 DSH（含托盘）后运行 `npx dsh-client-ui-skin-tianlight@2.8.0` | 桌面端由应用管理 `desktop` profile；插件市场/本地目录安装后完全退出再打开，页面按 Ctrl+F5。**不要**在桌面端使用下面的 `dsh plugin --profile web ...`，它会装到 web profile 而不是 Desktop 使用的 profile。 |
| **DSH Web** | `dsh plugin --profile <profile> add dsh-client-ui-skin-tianlight@2.8.0`（浏览器端通常是 `--profile web`） | Web GUI 与桌面端共用前端；宿主不支持的路由/本机能力会自动隐藏或降级，皮肤不会阻塞 DSH 启动。 |
| **GitHub Release** | [v2.8.0 Release](https://github.com/MilkySnowWay123/dsh-client-ui-skin-tianlight/releases/tag/v2.8.0) | 4 个附件：两个同字节 `.tgz`、`SHA256SUMS.txt`、`build-manifest.json`；适合离线安装和校验。 |
| **npm** | [`dsh-client-ui-skin-tianlight@2.8.0`](https://www.npmjs.com/package/dsh-client-ui-skin-tianlight) | 与 GitHub Release 同一份打包来源；`npx dsh-client-ui-skin-tianlight@2.8.0` 是桌面端一条命令安装器。 |
| **dsh-market** | 在 DSH 的插件市场搜索「天光」即可安装/更新 | 条目来自 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) 目录；`releases/latest` 指向最新正式版。 |

> 桌面端第一次安装后建议**完全退出 DSH（包括托盘图标）再打开**，让宿主半和浏览器半同时换新；之后只是浏览器半升级时，按 Ctrl+F5 即可。Web 端安装后刷新页面；如果宿主不兼容，插件管理器会直接拒绝安装，而不是留下半截状态。

## 兼容性

| 宿主 | 状态 |
| --- | --- |
| DSH **0.3.0-rc.2**（本机 Desktop asar + npm 包，Node 24.22.3） | **v2.8.0 主验收宿主**：Desktop asar 上完整 ON 矩阵 86 抓图 / 39 断言 0 失败、A9 裁判 172/172（max 0.194968）、contrast/component/panel-lab（14 状态）全 PASS；base smoke 39/0（含真实 WE web 沙箱资源断言）；npm 上 max 0.195056 |
| DSH **0.3.0-rc.1 / 0.3.0-alpha.1**（npm） | 基础 smoke 38/0、compat-matrix COMPATIBLE、upgrade-check + hook-scan PASS |
| DSH **0.2.2-rc.5**（升级前 Desktop asar 矩阵 + npm 运行时 smoke） | 回归宿主：86 抓图矩阵 39/0、A9 裁判 172/172（max 0.192741）、contrast/component/panel-lab 全 PASS；升级后旧 asar 已被覆盖，沙箱断言的 base smoke 39/0 改在 npm 运行时复跑；upgrade-check + hook-scan PASS |
| DSH **0.2.0 / 0.2.1 / 0.2.2 / 0.2.3-alpha.3**（npm / Desktop） | 同一构建兼容：0.2.0-rc.2、0.2.1-rc.5、0.2.2-rc.1、0.2.3-alpha.3 基础 smoke 38/0（alpha.3 一次 flake 后重跑通过）；compat-matrix 全 COMPATIBLE |
| DSH **0.4.x** | 暂不支持：未验证前由兼容门禁拦下（`<0.4.0-0`）；0.3.0 正式版发布后按同清单复验 |

> 详细差异与证据：[docs/COMPAT-0.3.0.md](docs/COMPAT-0.3.0.md) · [docs/ACCEPTANCE-v2.8.0.md](docs/ACCEPTANCE-v2.8.0.md) · [docs/AUDIT-v2.8.0.md](docs/AUDIT-v2.8.0.md)。
> 注：本机 DSH Desktop 已升级到 **0.3.0-rc.2**；profile 里原 2.7.3 被门禁跳过，已先装本地构建的 2.8.0（发布前）。运行中页面已确认加载天光插槽（font/rheostat/壁纸设置）；若样式未刷新再按 Ctrl+F5 或完全重启。真实桌面窗口外观未截图（当前会话同进程，未重启）。

## v2.8.0 验证摘要

- **DSH 0.3.0 适配**：模型目录 `remote.session.modelCatalog` → `remote.models.catalog`（滑杆双路径）；React 19 由 `ui-react` 提供；宿主路由/服务/Remote 接口核对兼容；**新增 0.3.0 webserver 授权桥**（只放行沙箱只读场景/网页资源，写路由仍鉴权）。
- **A9 双版联合标定**：0.3.0 新模型菜单导致 `menu/dark` 上报系数需重标（1.34 → 1.26）；重标后 0.3.0-rc.2 **172/172 max 0.195056**（Desktop asar 0.194968）、0.2.2-rc.5 **172/172 max 0.192741**（容差 0.20，余量较小）。
- **验证工具加固**：`smoke-dsh` 断言失败现在真正失败退出（此前 `[FAIL]` 仍可能 `smoke: PASS`）；新增真实 WE web 工程沙箱断言；`upgrade-check` 接受 `ui-react` 提供方；canary Node 22 → 24。
- **跨版本**：compat-matrix 对 8 个真实构建（0.2.0-rc.2 ～ 0.3.0-rc.2）全部 COMPATIBLE；`npm run check` **237 tests** 全绿。
- **限制**：真实桌面窗口外观未截图；0.3.0 正式版未发布；桌宠 Agent / WE 场景交互在 0.3.0 仅静态核对 + 页面 smoke（WE web 入口+资源已实跑）；alpha.3 一次守卫 flake（重跑通过，已加门禁）。详见 [docs/ACCEPTANCE-v2.8.0.md](docs/ACCEPTANCE-v2.8.0.md)。

## v2.6.0 验证摘要

- **A9 像素裁判**：50 抓图 × 2 区域 = **100/100、max 0.18**；含输入框/菜单覆盖层的 full 86 = **172/172、max 0.18**。
- **性能**：区域像素统计与组件兜底采样移入预热，连续两轮完整 ON 矩阵 **86/86 ≤8 ms**（p50 1.8/1.4 ms，max 6.3/3.9 ms）。
- **主题切换**：rc.5 **0 条 >50 ms**；`tianlightAppearance.timing()` 可拆出 `setTheme` 与皮肤自身的 persist/notify。
- **像素探针**：contrast-probe 完整矩阵 **exit 0**；组件一致度在启用集合 `{composer, menu}` 内 **PASS**，气泡 n=0 如实记 **not-applicable**。
- **alpha.3**：6/6 轮、342 组，第 1 轮产品 dialog 由 lab 的重试 + reload 兜底收口。

完整数据、未达标边界和复现命令见 [docs/ACCEPTANCE-v2.6.0.md](docs/ACCEPTANCE-v2.6.0.md) 与 [RELEASE-NOTES-v2.6.0.md](RELEASE-NOTES-v2.6.0.md)。

## 文档

- [验收报告 v2.8.0](docs/ACCEPTANCE-v2.8.0.md) · [审计 v2.8.0](docs/AUDIT-v2.8.0.md) · [DSH 0.3.0 适配记录](docs/COMPAT-0.3.0.md) · [验收报告 v2.7.2](docs/ACCEPTANCE-v2.7.2.md) · [审计报告 v2.7.1](docs/AUDIT-v2.7.1.md) · [验收报告 v2.7.0](docs/ACCEPTANCE-v2.7.0.md) · [验收报告 v2.6.0](docs/ACCEPTANCE-v2.6.0.md) · [兼容性](docs/COMPATIBILITY.md) · [发布指南](PUBLISH.md) · [架构](ARCHITECTURE.md) · [第三方](docs/THIRD-PARTY.md)
- 问题与反馈：[GitHub Issues](https://github.com/MilkySnowWay123/dsh-client-ui-skin-tianlight/issues)；安全问题请勿公开贴 token。

## 版本历史（从新到旧）

## v2.8.0 · 适配 DSH 0.3.0（保留 0.2.x 全版本）

同一份构建现在支持 **DSH 0.2.0 ～ 0.3.0**（实测 0.3.0-alpha.1 / rc.1 / rc.2；0.2.0-rc.2 ～ 0.2.3-alpha.3 回归通过），0.4.x 仍由门禁拦下。

- **模型目录搬家**：0.3.0 把目录从 `remote.session.modelCatalog` 移到 `remote.models.catalog`（`session.selectModel` 不变）；推理滑杆改走 `remote.models.catalog` 并保留 0.2.x 旧路径，0.3.0-rc.2 与 0.2.2-rc.5 均有运行时断言。
- **React 19 / `ui-react`**：0.3.0 由 `@deepseek-ai/dsh-client-ui-react` 提供共享 React；插件未使用 React 19 移除的 API；`upgrade-check` 接受该提供方。
- **模型菜单改版的 A9 双版联合标定**：`menu/dark` 上报系数 1.34 → 1.26（0.2.2-rc.5 + 0.3.0-rc.2 两套干净矩阵联合标定）；裁判 0.3.0 **172/172 max 0.195056**（Desktop asar 0.194968）、0.2.2 **172/172 max 0.192741**。
- **沙箱壁纸授权桥（升级真机后发现）**：0.3.0 webserver 授权层会 403 不透明沙箱帧的跨站只读请求；新增 `lib/sandbox-auth.js` + prepend `webserver/authorize` 监听器，只恢复 0.2.x 既有只读白名单（`_engine/webwallgl.js` / `_scene-frame` / `_scene-project/` / `_web-project/` / `/api/we-wallpaper/web/`），写路由仍走 DSH 鉴权；0.2.x 行为不变。
- **验证工具加固**：`smoke-dsh` 断言失败现在真正失败退出（曾出现 `[FAIL]` 仍 `smoke: PASS`）；新增真实 WE web 工程沙箱断言；canary Node 22 → 24（0.3.0 要求 Node ≥24.22.3）；`compat-matrix`/`upgrade-check` 契约适配。
- **验证**：`npm run check` 237 tests；compat-matrix 8 个构建全 COMPATIBLE；本机 Desktop 0.3.0-rc.2 asar 与 0.2.2-rc.5 完整 ON 矩阵、A9 裁判、contrast/component、panel-lab（14 状态）全 PASS；base smoke 39/0（含 WE web 沙箱断言）；其余 6 个版本基础 smoke 38/0；`guide-diff` 0 unseen。限制：真实桌面窗口外观未截图；0.3.0 正式版未发布；桌宠 Agent/WE 场景交互在 0.3.0 仅静态核对 + 页面 smoke（WE web 入口+资源已实跑）；alpha.3 一次 flake 重跑通过。详见 [RELEASE-NOTES-v2.8.0.md](RELEASE-NOTES-v2.8.0.md)、[docs/ACCEPTANCE-v2.8.0.md](docs/ACCEPTANCE-v2.8.0.md)、[docs/AUDIT-v2.8.0.md](docs/AUDIT-v2.8.0.md)、[docs/COMPAT-0.3.0.md](docs/COMPAT-0.3.0.md)。

## v2.7.3 · 热修：v2.7.1 写入的 WE 槽位 id 兼容

v2.7.1 从「Wallpaper Engine 库」手动选壁纸时，会把分模式壁纸槽位写成裸数字 id（如 `3283673017`），而目录 id 是 `we:3283673017`。v2.7.2 已让**新选择**写规范 id，但旧数据里的裸数字槽位在切主题时会解析失败并显示「该壁纸已不在库中」。v2.7.3 让解析器**只读兼容**这种历史写法（不迁移、不重写、不删槽位），新选择继续写规范 id。`npm run check` 234 tests 全绿。详见 `RELEASE-NOTES-v2.7.3.md`。

## v2.7.2 · 主题壁纸修复：切浅色/深色不再还原旧壁纸

这一版修的是：切换浅色/深色时，壁纸被旧的「分模式壁纸」槽位还原成以前的图。同时把 v2.7.1 的热修合并进正式版，并修掉审计发现的 4 处边界。

- **分模式壁纸改为显式开关**：`tianlight.appearance.wallpapers.enabled` 默认 `false`，旧数据没有该字段也按 `false` 读取；`light/dark` 槽位数据保留，但**只有显式开启「主题壁纸」**后才参与主题切换。入口：壁纸 → 高级 → ④ 外观；角色中枢 → 外观。
- **手动选壁纸会同步当前模式的槽位**（仅功能开启时）：库内壁纸写稳定 id；URL / ShaderToy / 自动等没有库 id 的选择清空当前槽位，避免下次切主题还原旧图。轮播、视频定格、配方导入和主题槽位自身应用不会改写槽位。
- **审计修复**：宿主/网络瞬时故障不再被误判成「壁纸已删除」而清空槽位；关闭功能时绝不写槽位（旧槽位不再被 URL 选择删除）；异步槽位应用加了令牌，晚到的旧结果不会覆盖你刚换的壁纸；配方/分享/转码自动应用不再清空当前模式槽位；WE 库选择的槽位 id 归一化；另一个窗口改了外观时本窗口采纳新值、中枢卡片实时跟随；低功耗早于取景模块启动时侧栏镜像不再永久停帧；可读性组件覆盖与预热定时器纳入托管；宿主对不可信场景包增加解码上限与符号链接越界拒绝。
- **验证**：`npm run check` 全绿（**234 tests**）；隔离 lab **26 条**主题壁纸守卫断言 38 PASS / 0 FAIL（关闭/开启、旧 profile 升级、断网、缺条目、手动选择保留、两种异步竞态、真实第二窗口、睡眠唤醒+低功耗 15fps、8K 解码、20 轮切换 soak、可读性管线存活）；可读性 ON 矩阵 **A9 像素裁判 172/172 max 0.18 PASS**、`contrast-probe` 与 `component-calibrate` PASS；`panel-lab` 12 状态 0 失败；`compat-matrix` 与运行时 smoke 覆盖 DSH 0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 / 0.2.2-rc.5 / 0.2.3-alpha.3；`upgrade-check` / `hook-scan` 在 0.2.2-rc.5 全 PASS。详见 `RELEASE-NOTES-v2.7.2.md` 与 `docs/ACCEPTANCE-v2.7.2.md`。

## v2.7.0 · 安静的默认：可读性护栏默认关闭 + 壁纸面板优化

这一版把「可读性自动护栏」的默认值改为**关闭**，并完成一轮壁纸面板 UX/性能/可访问性优化。

- **默认观感变更（有意）**：新安装、缺键、恢复默认外观时，`tianlight.legibility.enabled=false`、`tianlight.surfaces.guard="off"`；侧栏与对话区不再被自动压上半透明深色底。阈值仍 4.5（3–7 可调），求解器/像素行为未改。
- **旧选择不覆盖**：已有安装里显式存过的 `auto` / `strong` / `off` 原样保留；没有迁移、没有隐藏标记、没有新增设置键。想回到新默认，在 壁纸 → 高级 → 可读性 把护栏切到「关闭」即可。
- **功能保留**：自动/加强/关闭、区域厚度、阈值、现场自检都在高级里；开启时仍由像素探针验收（A9/full/8ms/contrast/component，见验收报告）。
- **壁纸面板**：默认视图新增「当前壁纸 + 画质」一行；排序与卡片管理按钮收进高级（每卡 Tab 停靠 5→1）；长列表一次 48 张 + 显示更多；本地图缩略图 `loading=lazy` + `decoding=async`；列表请求可取消、旧响应不覆盖新列表；URL 探测/取帧在关闭面板后不再切壁纸；返回默认视图统一清筛选；上传/导入 file input 键盘可达；来源 chips/视图切换补 `aria-pressed`；1024×700 / 900×650 无横向溢出。
- **验证**：`npm run check` 全绿（225 tests）；默认 off 截图与面板 before/after 在 `screenshots/v2.7.0-*`；ON 矩阵两轮见 `docs/ACCEPTANCE-v2.7.0.md`。

详见 [RELEASE-NOTES-v2.7.0.md](RELEASE-NOTES-v2.7.0.md) 与 [docs/ACCEPTANCE-v2.7.0.md](docs/ACCEPTANCE-v2.7.0.md)。

## v2.6.0 · 可读性下限：先量对，再保底

这一版只做一件事：**自动档在任何主题 × 任何壁纸下，正文与侧栏文字都 ≥ 用户阈值**，并且插件显示的数字就是屏幕上的数字。

- **拆掉自动档的资格闸门**：旧代码把 `auto` 锁在「深色主题 + 极亮壁纸」一个角落（`dark && night-lift >= 0.999`），中亮壁纸（亮度 0.42–0.68）永远差一点点、浅色主题一律不参与——越需要它的画面越不帮。现在 `auto` 在所有主题/亮度下都参与求解；`strong`（阈值 +1.5）语义原样保留，两档不合并。阈值滑杆仍是 4.5（3–7）。
- **测量链重做**：采样几何复现 `--tl-crop-*` + `object-fit` + 焦点百分比（16:9 壁纸放进 16:10 窗口时不再取错像素），采样层 64×36 → **320×180**（自检同分辨率）；晨雾/夜雾按采样点位置求两层 gradient 的 alpha；文字色用 TreeWalker + opacity 链 + 面积加权取最不利一档（含 `::placeholder`）。
- **数字必须是真的**：删掉「用 0.40 半透明着色当不透明色算对比度」的面板老路径，也删掉它把 `--tl-panel-fill` 从 0.74–0.96 压到 0.40 的反向炸弹；面板改走与区域同一套 fill-alpha 求解，且面板数字带 `≈`（估算），侧栏/对话区的数字由 `tools/model-vs-probe.mjs` 与像素探针逐张对表。
- **新增像素探针裁判**：`tools/model-vs-probe.mjs` 读 `surfaces-dom.json` 里插件自报的每区域 ratio，与同一张抓图同一矩形上的像素读数对表，偏差 > 0.2 判 FAIL；新增 3 张高频细节壁纸（云缝透光 / 地平线亮带 / 逆光树影，各 16:9 与 4:3）专门暴露「局部、间歇」的不可读。最终构建的 A9 表 50 抓图 / 100 区域实测 **100/100、max 0.18**；含 `-composer-typed` / `-menu-open` 的 full 86 矩阵 **172/172、max 0.18**（final7/final8，A9.4 覆盖层修正）；新增的 `tools/probe-noise.mjs` 独立复测探针自噪声（半分辨率盒式会漂 0.95–2.75，native 相位 / 75% 子采样 ≤0.2），界面数字仍带 `≈`。
- **阶段 B：玻璃组件**（输入框 / 菜单 / 气泡 / 模型胶囊）：按决策区间闸门（探针 <6:1 的 max ≤0.5、中位 ≤0.2、0 假/漏触发）开启输入框与菜单；B4 修掉输入框 `::before` 的 `backdrop-filter` 邻域后的结果是 composer **0.17 / 0.07**、模型 0.08/0.04、菜单 0.16/0.14，6 轮矩阵 **0 应用 / 0 求解写入**（首屏 hero 输入框在 15 张深色场景上按设计加深，见验收 §8.9）；C1 再把 live 玻璃档的 `saturate/brightness/contrast` 纳入模型（live 完整 86 张 / 324 组：composer 0.52→**0.33/0.10**、menu 0.40/0.21→**0.35/0.17**）；气泡（无决策区间样本）与模型胶囊（验收矩形口径不一致）仍不启用。最终 `component-calibrate --enabled composer,menu` 整体 **PASS**，bubble 的 n=0 如实记为 not-applicable；alpha.3 复跑 6/6 轮（第 1 轮产品 dialog 由 lab 重试收口）。
- **不再把预算花在已达标画面**：加深不可达（顶到 alpha 上限）而探针口径已经高出阈值 0.5 的屏幕，不加阴影、不改 alpha（逐像素 0 差异）； deepened 只在真的改变屏幕时发生。
- **最终复测的工程收口**：区域像素统计与组件兜底采样移进预热（评估 p50 1.7 ms、连续两轮 86/86 ≤8 ms）；`contrast-probe` 只在真实对话画面测真实区域（完整矩阵 exit 0）；`component-calibrate --enabled composer,menu` 区分未启用/不适用（bubble n=0 不标 PASS）；lab 的 composer 草稿清理与 sender 重试让 alpha.3 拿到 6/6 轮。

详见 [RELEASE-NOTES-v2.6.0.md](RELEASE-NOTES-v2.6.0.md) 与 [docs/ACCEPTANCE-v2.6.0.md](docs/ACCEPTANCE-v2.6.0.md)。

## v2.5.0 · 桌宠总开关：随时可以收起，随时可以叫回来

这一版只做一件事：给桌宠一个**用户可见、随时可逆**的开关。

- **两个入口**：壁纸面板 →「高级」→ 新增的独立「桌宠」分区（`✦`，在 ①–⑥ 之后、⑦ 工程之前；面板默认的「选壁纸」简易视图刻意只留壁纸库，所有调整分区都在高级里），打开/收起双向可用；桌宠互动菜单最后一项是「收起桌宠」，**二段确认**（先变「确认收起？」，3 秒内再点一次才真的收起，超时自动复位）。
- **收起 = 卸载，不是藏起来**：走的是模块开关 `tianlight.modules` 里本来就有的 `companion`，关闭即调用安装器的 disposer —— DOM、拖拽/缩放监听、气泡、计时器、聊天与历史浮层、职责气泡、形象视频、`tianlightPetActions` / `tianlightPetChats` 全局全部一起走掉。**没有**新存储键、**没有** `display:none` 假关闭。
- **收起后完全安静**：常驻的 60 秒思考循环与「主动说话」在桌宠关着时直接跳过（不再走 LLM、不再写 `proactive-check` 审计），职责通道的提醒也返回 `companion-off` 而不排队、不消耗预算。你自己设置的「自主思考已开启」不会被改动，开回来就继续。
- **数据全留**：位置、心情、对话历史、思考记录、权限与形象一个字节都不清；收起时若键盘焦点在那个按钮上，会交给屏幕边缘的「天光」手柄（Alt+W 的入口），不会留在被移除的节点上。
- **跨窗口同步**：一个窗口收起后，同一浏览器的另一个窗口数秒内也会收起（补齐了运行期的 `tianlight:settings` → 模块控制器路径），且不会把旧值回推宿主。
- **面板文案随状态切换**：显示中提示「点击桌宠打开互动菜单；右键打开角色中枢」；已收起提示「不占内存、不发消息、不提醒；位置/心情/对话/授权都保留」+「按 Alt+W 或点屏幕边缘的「天光」手柄可回到这里」。

详见 [RELEASE-NOTES-v2.5.0.md](RELEASE-NOTES-v2.5.0.md)。抓图（lab 实测，真实指针点击；`screenshots/v2.5.0/` 共 7 张 + `pet-switch.json`）：

![浅色 · 收起后](screenshots/v2.5.0/light-pet-panel-off.png)
![深色 · 菜单二段确认](screenshots/v2.5.0/dark-pet-menu-confirm.png)

## v2.3.0 · 浅色/深色可切换，适配 DSH 0.2.2-rc.5

这一版把「只有深色」变成**两套完整外观**，并真正跑在 DSH **0.2.2-rc.5** 上：

- **四种模式**：跟随 DSH（默认，升级后观感完全不变）/ 浅色 / 深色 / 随天光（按当地日出日落或手动时间自动切）。唯一真相是 DSH 自己的主题偏好——天光通过 `ctx.theme.setTheme()` 驱动它，所以 DSH 的菜单、对话框、代码高亮、hovercard 会跟着一起翻，不会出现「皮肤是浅的、控件是深的」。
- **三个入口**：右上角天气胶囊左边的 30px 玻璃开关（单击浅↔深、右键/长按 450ms 选模式，图标做太阳↔月亮形变）、角色中枢新增「外观」卡片（模式/数据来源/时间/动效/分模式壁纸）、快捷键 **Alt+L**（读屏会播报「已切换到浅色」）。
- **浅色「晴空」重做**：白玻璃 `tint` 0.40（暗壁纸随 `--tl-day-lift` 升到 0.60）、饱和度 1.8 → 1.15（修掉刺眼的青→黄渐变）、更深的发丝线、正午天空底、DSH 半透明白色面 0.18–0.30 → 0.40–0.60。
- **可读性双向护栏**：浅色按壁纸亮度在对话区叠「晨雾」（`L<0.42` 起雾，中央最多约 0.44），深色对称加「夜雾」（`L>0.38` 才起，mid/暗壁纸像素与 v2.2.x 完全一致）。
- **可读性表面（v2.4.0）**：侧栏与对话区可以**分别**调底色厚度（`tianlight.surfaces`，护栏 自动/加强/关闭）。默认「跟随壁纸」= 出厂公式，逐像素等于 2.3.1；只有**深色 × 亮壁纸**（夜雾已拉满）才自动加深，侧栏上限 0.62、对话区上限 0.58、面板维持 0.40，`strong` 各 +0.08、绝对天花板 0.72。只改 alpha 与既有文字阴影，**不新增模糊层**；对话区宿主由桥按 Slot 名打 `data-tl-conversation`，找不到就 fail-soft 并写明「此版本 DSH 未提供对话区宿主」。issue #2 的 2.47:1 → 6.33:1 实测见 `docs/ACCEPTANCE-v2.4.0.md`。
- **揭开动效**：以点击点为圆心的圆形揭开（View Transitions，620ms），不支持 / 减少动态 / 省电 / 15fps 时自动退化为直切或 320ms 柔和过渡。
- **分模式壁纸**：可为浅色/深色各指定一张库内壁纸，模式翻转时沿壁纸库同一条应用路径交叉淡化；默认关闭时零影响。
- **冲突规则**：你在 DSH 设置里改外观后，天光自动变为「跟随 DSH」并提示一次，绝不把你的选择改回去。
- **rc.5 适配**：客户端 UI 包与 Desktop 壳相对 rc.3 无 DOM 变化（compat-matrix / hook-scan / upgrade-check 全绿）；新增 `CONTENT_REFUSED` 拒答处理（桌宠回「这个话题模型不方便回答」而不是「模型出错」，HTTP 422、丢弃半截回答）；顺带修好从 0.2.1 起就静默失效的**字号同步**（`setFontSize(role, px)` 双参签名 + `getTheme().fontSizes.text` 种子）。
- **并入 v2.2.13**：DSH 自带页面（插件管理 / 自动化任务 / 设置面板 / 开始使用卡片 / 菜单）不再是透明洞，深色下用烟熏底（约 0.67），弹出层与卡片约 0.71–0.73。

详见 [RELEASE-NOTES-v2.3.0.md](RELEASE-NOTES-v2.3.0.md)。

## v2.2.12 · 天气刷新：单飞、并发、代理与「过期」标记

手动刷新失败、旧数据长期挂着、慢网络一次刷新要等十几秒——这一版把这三件事一起修了，并在真实的 DSH Desktop 渲染进程里（`dsh-app://`，隔离实例 + CDP）跑完了实测与验收。

- **刷新失败的主因**：直连与城市解析共用一个 `weatherRequestToken`，任何新请求都会把在跑的请求在返回时变成 `aborted`，而 `aborted` 直接 `return false`（不写错误、不重试、不走宿主兜底）。改为单飞（inflight Promise）+ 城市解析独立 token，只有 dispose 才算 aborted；手动刷新会加入正在跑的那次，失败再补一次。
- **慢网络**：直连 8 s → 宿主 https 2.5 s → 宿主 http 8 s 串行（最坏 18.5 s）。改为直连与宿主并发、宿主内 https/http 并发，10 s 总预算，并记住上次成功路线（`tianlight.weather.cache` 的 `route`）让它先跑。
- **宿主兜底走系统代理**：读 `HTTPS_PROXY/HTTP_PROXY/ALL_PROXY`（大小写）与 Windows 注册表 `ProxyEnable/ProxyServer`，https 走 CONNECT 隧道，响应带 `via`；`/skin-tianlight/_weather` 增加 `apiVersion: 2`，旧宿主答不了时报 `host-stale` 并提示整退出重开。
- **旧数据不再伪装成实时**：新增 `summary().stale`（2×间隔与 3 小时取小）与胶囊灰显 + 失败小标记；中枢分开展示「观测时间」（payload 的 `current.time`）与「最近成功请求」。
- **读数与配置分家**：`tianlight.weather`（配置，同步）+ `tianlight.weather.cache`（读数，本机 DATA key，不同步），带一次性迁移；重启后不会再被宿主 map 的旧读数/旧报错盖回来，手动刷新也不再抬高 revision。
- **手动刷新说清原因**：`refresh()` 返回 `{ ok, error, transport, ms }`，中枢显示「已刷新 · 来源：宿主 http · 耗时 631 ms」或「刷新失败：网络不可用」；上游非 200 报 `upstream-<状态码>`。

实测（本机，2026-11-17）：`api.open-meteo.com` 的 HTTPS 整段不通（TLS 握手 >15 s 无响应），明文 HTTP 540 ms 正常；旧宿主串行 10.5 s 超时 ×3；新宿主并发 578 ms 返回；三连刷新 1 126 ms 拿到三个相同结果；模拟断网 `refresh()` 985 ms 给出 `network`、胶囊保留旧温度灰显，恢复网络 + `online` 后 1 006 ms 刷新成功。`npm run check` 176 tests / 0 failed。详见 [RELEASE-NOTES-v2.2.12.md](RELEASE-NOTES-v2.2.12.md)。

## v2.2.11 · 天气「更新于」恢复前进

自动轮询成功、但 Open-Meteo 返回的 code/温度/isDay 与上次完全相同时，旧代码只更新了内存里的 `weatherFreshAt` 就返回：既没有写同步快照（为了不抬高宿主 revision），也没有通知订阅者。结果天气胶囊和角色中枢一直显示上一次数值变化的时间，看起来像「天气停住了」。

这一版新增 `weatherController.touch()`：只调用 `weatherNotify()`，不落盘、不抬高 revision；自动轮询命中 unchanged 分支时调用它，胶囊的「更新于」现在会按最近一次成功请求前进。天气值本身仍是 15/30/60/120 分钟轮询；Open-Meteo current 约 15 分钟一档，数值不变是正常的，想更及时可在角色中枢改为 15 分钟并点「立即刷新」。详见 [RELEASE-NOTES-v2.2.11.md](RELEASE-NOTES-v2.2.11.md)。

## v2.2.10 · npm 补发版

v2.2.9 在 npm 发布处理期间被 registry 固定为一个较早的构建，而当前 npm 账户没有可用的 2FA 接收器，无法 unpublish 已公开的 2.2.9。2.2.10 是**同一份最终代码**的补发版：功能、截图、回归与 v2.2.9 的 GitHub Release 相同，仅版本号/构建元数据不同。npm 2.2.9 旧 tarball 和 2.2.10 均已 deprecated，`latest` 指向 2.2.11。详见 [RELEASE-NOTES-v2.2.10.md](RELEASE-NOTES-v2.2.10.md)。

## v2.2.9 · 通透真玻璃，修掉开侧栏整窗变暗/发糊

这一版处理三组问题：

- **整窗发暗/发糊**：DSH 的 `data-sidebar-collapsed` 在 0.2.1 属于整个应用 frame，旧桥却把它标成 `data-tl-sidebar`，全屏铺 0.66/0.72 黑底，左栏再叠一层后接近 0.9；同一批规则还带全屏颗粒、内暗角和 22/60px 阴影。现在 `data-sidebar-collapsed` 只作 `body[data-tl-sidebar-state]` 状态，侧栏只标真正的 `[data-slot="sidebar"]` / `_sidebarCol` 列，并加宽度 > 50vw 保险。
- **场景层与遮罩**：删除 `[data-tl-scene]::after` 的全屏玻璃雾（时段暗化保留），壁纸面板 scrim 改为透明，hub 遮罩 0.42 → 0.18，产品遮罩 token 压到 0.12/0.20；任何全屏遮罩都不带 blur。
- **真玻璃与透镜**：大面板宿主只留低 alpha tint、`isolation` 和体积阴影，模糊画在 `::before`，渐变边缘光画在 `::after`（左上亮、右下回光，不是均匀白线）。宿主本体禁止 filter/backdrop-filter/transform/will-change，避免 fixed 侧栏开关和 tooltip 被重锚。壁纸面板取色不再写 `max(0.96, ...)`，玻璃滑杆生效；可读性护栏 0.97 实色改为 alpha ≤0.40 tint + 更强 blur；浅色 `#root` 白色文字光晕改深色淡阴影。
- **实时与降级**：深度非 `off` 且用户没有显式关闭时，实时采样默认开启；低电量/15fps 移除全部 `backdrop-filter` 并把 tint 加深到 0.35（浅）/0.50（暗）。composer 透镜按实际像素生成圆角边缘带位移图，中心零位移，ResizeObserver + rAF 更新。

验证：`npm run check` 157 tests / 0 failed；侧栏外像素变化抽样点 0.00%、区域均值最大 0.42%；4K 视频 10s 在 real + live + 左栏 + 壁纸面板下 120.1 rAF fps / 601 视频帧 / 0 丢帧（2.2.8 基线 120.0 / 600 / 0）。截图见 [screenshots/v2.2.9/](screenshots/v2.2.9)。详见 [RELEASE-NOTES-v2.2.9.md](RELEASE-NOTES-v2.2.9.md)。

## v2.2.8 · 去掉所有描边，暗色侧栏与角色中枢压实

按作者「各个部位都有线、侧栏发白」的反馈收尾：新对话、天气胶囊、输入框、模型胶囊的**白色描边全部透明**（深度配方里那两条写死的 `rgba(255,255,255,0.38/0.26)` 也在内）；`--tl-glass-line` 改为全透明，所有发丝线与 `0 0 0 0.5px` 边缘环一并消失；产品自己的分隔线 token 降到 `0.06/0.12`，近乎不可见。暗色下侧栏改用**烟熏底**（实时 `0.72` / 静态 `0.66`），角色中枢面板 `0.92`，亮壁纸不再把面板透成灰白。滚动条单独保留可见度（控件不是装饰线）。只改浏览器半；从 ≤2.2.3 升级仍需先完全退出 DSH（宿主半在 2.2.4 有改动）。详见 [RELEASE-NOTES-v2.2.8.md](RELEASE-NOTES-v2.2.8.md)。

## v2.2.7 · 去掉玻璃面上的硬线

删掉左侧栏右边那条 1px 白线（`rgba(255,255,255,0.45)`）；侧栏、面板、气泡、菜单共享的 1px 亮/暗内描边置为不可见；发丝线 token 从 `0.60/0.28` 降到 `0.12/0.10`，产品分隔线同步减淡。分离感改由填充、内阴影与外投影提供。详见 [RELEASE-NOTES-v2.2.7.md](RELEASE-NOTES-v2.2.7.md)。

## v2.2.6 · 输入框卡片只留一条边

输入卡片原来有 0.5px 描边 + `inset 0 1px 0` 内侧高光，高光是一条不随圆角走的直亮线（「对话框上面多了一条线」）。去掉内侧高光（亮/暗两套），只留描边；`check-css` 新增「卡片只能有一条边」断言，并给冒烟脚本加了 `--shot` 截图能力。详见 [RELEASE-NOTES-v2.2.6.md](RELEASE-NOTES-v2.2.6.md)。

## v2.2.5 · 侧栏开关归位，液态玻璃不再应用到全局

- **侧栏开关**：DSH Desktop 把它渲染成侧栏内的 `position: fixed` 按钮，皮肤的实时玻璃给栏容器加 `backdrop-filter` 后成了它的包含块，开关被拖进栏内、压在品牌图标上。侧栏容器不再有任何 filter，开关回到标题条；`Ctrl+Alt+B`（产品提示键）随时开合。
- **壁纸不再被糊**：无场景时的全屏 `liquid-fallback`、角色中枢全屏遮罩、设置/壁纸/中枢三个大面板全部去掉 backdrop blur；实时采样只保留输入框与小组件，壁纸保持清晰。
- 详见 [RELEASE-NOTES-v2.2.5.md](RELEASE-NOTES-v2.2.5.md)。

## v2.2.4 · 玻璃默认关闭 · 0.3 门禁收回 · 底座拆分 · 发版流程修复

- **玻璃默认**：`tianlight.glassDepth` 缺键默认从 `soft` 改成 `off`，与发版默认一致（以前新装不显示玻璃、清键却变柔和）；提示文案改为「默认关闭，可开启」，低电量/15fps 自动暂停不变。
- **0.3 决定**：DSH 0.3.0 尚未发布、没有真实构建可测，**撤回预适配**，范围回到 `<0.3.0-0`（0.3.x 由门禁跳过整层）；差异表、检查清单与 `guide-diff` 预警保留在 [docs/COMPAT-0.3.0.md](docs/COMPAT-0.3.0.md)。（**v2.8.0 已按真实 0.3.0-rc.2 验证并重新开放**，见版本历史与 COMPAT-0.3.0。）
- **底座拆分**：`lib/client.js` 由 **28 个片段拆到 43 个**（`12-schema` / `20-stylesheet` / `30-wallpaper` / `40-companion` / `44-pet-brain` / `59b-splash-film` / `70-sidebar` / `76-role-hub`），拆分逐字节等价；新增 `tools/split-fragment.mjs`。
- **稳定性**：`window.__ModuleLoader__` 契约缺失时改为一行具名告警（不再抛未捕获错误）；宿主半新增路由启动自检。
- **发版流程**：查实「单次 push 超过 3 个 tag，GitHub 不产生 push 事件」，`release.yml` 增加按 tag 的 `workflow_dispatch` 补发；新增 `tools/verify-tag-run.mjs`，推 tag 后必须看到 run。
- 详见 [RELEASE-NOTES-v2.2.4.md](RELEASE-NOTES-v2.2.4.md)。

## v2.2.3 · 参考图级透镜玻璃

按作者提供的参考图再压一版：实时玻璃换成**运行时生成的径向透镜位移场**（中心不弯、边缘按半径平方放大/弯折），`feDisplacementMap` 直接作用在 backdrop 上；实时 blur 从 18–26px 降到 **2–3px**（暗色 6px），整面白色高光再降到 0.10，输入区顶部高光 0.08。暗色继续烟熏玻璃。只改浏览器半，`Ctrl+F5` 即可。详见 [RELEASE-NOTES-v2.2.3.md](RELEASE-NOTES-v2.2.3.md)。

## v2.2.2 · 清透玻璃（不是白玻璃）

v2.2.1 还是保留了 `0.12` 的白色填充和面板 55% 混合，亮色天空下仍像白雾。这一版把玻璃改成**透镜**：亮色填充降到 `0.05`（实时 `0.04`），面板 `0.68` 起（实时 0.56），白色高光只在边缘（soft `0.08` / real `0.12` / frosted `0.16`，实时 `0.03`），并给侧栏/输入区/设置面板加上窄角度高光 + 右下冷色折射 + 1px 亮边。实时模式还加了 SVG `feDisplacementMap` 透镜：背后的壁纸会轻微弯曲，而不只是被模糊；不支持时自动退回普通 blur。暗色主题单独使用**烟熏玻璃**配方（不是浅色填充），修掉 Windows 暗色 + 亮壁纸下反而更白的问题。

另外修了一个历史状态：`glassLive=1 + glassDepth=off` 时实时按钮看似开着但实际不渲染；现在会自动提升为 `soft` 并持久化。

只改浏览器半，`Ctrl+F5` 即可；详见 [RELEASE-NOTES-v2.2.2.md](RELEASE-NOTES-v2.2.2.md)。

## v2.2.1 · 液态玻璃二次去白

v2.2.0 的实时渲染在亮色天空壁纸下仍偏白：它继承了深度档的白色填充与白色 specular，`backdrop-filter` 又把明亮壁纸提亮，叠起来还是一层白雾。这一版把实时模式改成“颜色主要来自壁纸”：

- 实时开启时静态 specular 压到 `0.06`、sheen `0.12`、rim `0.14`；玻璃填充 `0.12`、面板 55% 混合、弹层 64%；backdrop 亮度 `0.92`、饱和 `1.75`、对比 `1.08`。
- 全局白色 specular 再降到 `0.12 / 0.18 / 0.24`（soft / real / frosted），玻璃填充 `0.20`、菜单遮罩 `0.74`；气泡保留 `0.30` 可读性下限。
- 只改浏览器半，升级后 Ctrl+F5 即可；未装过 v2.2.0 的用户仍建议完全退出 DSH 后再装。

详见 [RELEASE-NOTES-v2.2.1.md](RELEASE-NOTES-v2.2.1.md)。

## v2.2.0 · 实时液态玻璃 · 桌宠接入 Grok / Claude 等国际模型

这一版把「液态玻璃」从静态滤镜推进到**真实采样**，并把桌宠的模型选择从「只能换 provider、模型永远跟 DSH 默认」修成 **provider + model 两级选择**。

### 液态玻璃

- **实时渲染按钮**（角色中枢 →「液态玻璃」卡片）：默认关闭；打开后侧栏、设置面板、壁纸库、角色中枢、输入区、菜单、模型胶囊等已知玻璃面会加一层真实的 `backdrop-filter`，逐帧采样背后的壁纸——壁纸在动，玻璃里的画面就跟着动，这才是真正的实时玻璃，而不是静态高光。
- **泛白修复**：旧配方在同一像素上叠了最高 `0.52` 的白色 specular 和 `0.30` 的白色填充，亮色壁纸下整体发灰发白。v2.2.0 把 specular 降到 `0.17 / 0.24 / 0.30`（soft / real / frosted），白色填充换成冷色调并下调 alpha，另加一条底部暗边做出玻璃厚度；壁纸颜色更透、更饱和。
- **能耗仍然可控**：实时模式是显式 opt-in；低电量或 15fps 渲染档会自动暂停采样（按钮保留开启状态，卡片提示“省电/15fps 下暂不采样”），关闭时零额外合成层。新键 `tianlight.glassLive`（`1`/`0`，默认 `0`），「恢复默认外观」会一并关掉。
- 新增的单测/审计保证：任何 live 规则都必须挂在 `data-tl-glass-live-effective="on"` 上，场景层仍保持静态 veil（不再回到全视口无差别 blur）。

### 桌宠 AI：Grok / Claude 等国际模型

- **provider + model 两级选择**：角色中枢 →「AI 对话」现在有两个下拉框；provider 决定读哪份模型目录，model 决定真正发给哪条路由。默认都「跟随 DSH 默认」，不选就完全保持旧行为。
- **Grok / Claude 怎么接**：先去 **DSH 设置 → 模型**里添加提供商——Claude 选内置 `anthropic` 并填 API 密钥；Grok 选「自定义模型 API」，地址 `https://api.x.ai/v1`、协议选 `OpenAI Chat Completions`、填 xAI 密钥。回到角色中枢，provider 下拉会出现 `anthropic` / 你的自定义 provider，model 下拉会列出该提供商真实提供的模型 id（如 `claude-sonnet-4-5`、`grok-4`）。
- **只换 provider 不再报错**：旧版只发 provider、模型永远用 DSH 默认；选 Claude 时会把 `deepseek-flash` 发给 Anthropic，解析失败后回退本地。现在宿主按“显式 model → 同 provider 的 DSH 默认 → 该 provider 目录第一项”的顺序解析，并先校验模型属于该 provider；选错模型会给 `unconfigured-model` 的明确提示。注意：只有“provider + model 都跟随默认”才等于旧行为；只选了别的 provider 而 model 仍跟随默认时，宿主会自动用该 provider 的第一个模型（卡片会显示“该提供方的首个模型”）。
- **宿主新路由**：`GET /skin-tianlight/_pet-models?provider=<id>`，只读、同源围栏、5s 截止、最多 200 项；返回模型 id/名称，不读凭据、不发推理请求。`POST _pet-chat` 新增可选 `model` 字段。
- 新键 `tianlight.pet.llmModel.v1`（模型 id，默认跟随 DSH 默认）；切换 provider 会清空旧 model，避免把 A 提供方的模型 id 发给 B。
- **本版改动了宿主半**（新路由 + `_pet-chat` 解析逻辑，`HOST_API` 2 → 3）：只刷新页面时客户端会看到 `_engines.stale=true` 并提示宿主半待重启。升级后请**完全退出 DSH（含托盘）再打开**，然后 Ctrl+F5。

详见 [RELEASE-NOTES-v2.2.0.md](RELEASE-NOTES-v2.2.0.md)。

## v2.1.3 · 长片不再过早降级

v2.1.2 解决了误触跳过；如果你的结尾是**简洁标志淡出**，那不是跳过，而是长片的性能兜底被过早触发：0.4× 档只要 30 帧平均超过 33ms 就切简洁版，启动阶段/窗口合成的一次抖动就会命中。

这一版把兜底阈值收紧到 **0.4× 平均 >80ms 且已经播放超过 4 秒** 才切简洁版：

- 0.75 → 0.5 → 0.4 的降档仍然保留；
- 0.4× 下 33–80ms 不会再切走，长片会完整播完，只是帧率低一些；
- 只有真正低于约 12fps（>80ms）才回简洁标志；
- 18.5 秒时间线、跳过提示、Esc 都不变。

## v2.1.2 · 跳过不再误触

长片本身是 18.5 秒，但「点击任意处跳过」会把**聚焦窗口的那一下点击**也当成跳过：很多机器上打开 DSH 后点一下窗口，长片就立刻跳到 16.65s 的落定，看起来像“只播了几秒就到结尾”。

这一版把跳过改成**明确操作**：

- **只有右下角「点击这里跳过」提示本身可点**；点击画面其他位置不再跳过。
- **Esc 仍然立即结束**。
- 提示在 1.5 秒后淡入，16.4 秒后淡出；不可见时不会拦截点击。
- 长片、字标、落定和 18.5 秒时间线不变。

如果你之前正是“点窗口聚焦”导致短播，这一版会恢复正常；如果仍然短，说明是性能兜底而不是跳过，需要在实机看 `reason`。

## v2.1.1 · 减少动态效果覆盖

有些 Windows 机器把“动画效果”关掉后，Chromium 会报告 `prefers-reduced-motion: reduce`，v2.1.0 按规范直接跳过长片，看起来就像“开机动画没了”。这一版在角色中枢 →「开机动画」里增加一个显式开关：

- **减少动态效果时：遵守系统（默认）/ 仍播放**
- 选择“仍播放”后，即使系统报告 reduce-motion，长片/简洁版仍会按原规则播放；
- **低电量仍然会跳过**，这个覆盖不绕过低电量；
- 新键 `tianlight.splash.forceMotion`，默认 `0`；旧用户不打开就保持原来的无障碍行为。

如果只是 Windows 关闭了动画效果，也可以直接在系统设置里打开“动画效果”；两种方式二选一。详见 [RELEASE-NOTES-v2.1.1.md](RELEASE-NOTES-v2.1.1.md)。

## v2.1.0 · 长片开机动画

这一版把「天光」从 1.7 秒的简洁开机，扩展成一支 **18.5 秒的电影片头**：星海、彗星、极光、破晓、云海、字标，最后玻璃落到真实 DSH 面板上。长片（B）与原来的简洁版（A）并存，默认「长片（每天第一次）」；当天之后、或手动选「简洁」时走 A。设置里另有「长片（每次打开）」和「关闭」两档，共四档。

- 默认每天第一次打开 DSH 播长片，之后播简洁版；`lastFull` 存本地日期，跨天恢复。
- 1.5 秒后右下角出现「点击任意处跳过」；点击第一次用 0.6 秒快速走完落定，第二次立即移除；Esc 立即移除。
- 23.5 秒硬兜底；任何报错、跳过、dispose 都会移除节点、取消 rAF、释放 WebGL 上下文、关闭 AudioContext，并恢复壁纸/界面。
- 性能从 0.75× 开始；不够降到 0.5×；这台 AMD 780M 上稳定段需要 0.4× 才到 15.2ms；再不够切简洁版。0.4× 是应急档，画面会比预览片软。
- 长片覆盖期间暂停壁纸视频并隐藏 `#root`，16.5 秒先恢复真实界面，16.9 秒再淡出，避免落定时壁纸迟到。
- 长片不新增图片、视频、字体、音频文件或网络请求；可选音效是 WebAudio 合成，默认关闭。
- 升级后请 **完全退出 DSH 再打开**（宿主半需要重载），然后 Ctrl+F5。

详见 [RELEASE-NOTES-v2.1.0.md](RELEASE-NOTES-v2.1.0.md)。

## v2.0.6 · 天气保鲜版

2.0.5 让天气能取到了，但轮询还有两处会让人以为它「停在几小时前」：一是天气数值没变时「更新于」不前进（持久化快照只在数值变化时写，界面又直接读快照时间），二是宿主兜底在冷 DNS 时可能被 3.5 秒预算掐掉、偶发 502。这一版把 HTTPS 预算收到 2.5 秒、HTTP 放宽到 8 秒，并让宿主记住上次成功的通道（下次先用它）；同时新增只在内存里的「本页最近一次成功轮询时间」，界面用它显示「更新于」，持久化照旧只在数值变化时写。刷新间隔仍是 15/30/60/120 分钟、页面隐藏时不请求。详见 [RELEASE-NOTES-v2.0.6.md](RELEASE-NOTES-v2.0.6.md)。

## v2.0.5 · 天气兜底版

有些网络会把浏览器（Chromium/OpenSSL）到 `api.open-meteo.com` 的 **TLS 握手**丢掉——同一域名走明文 HTTP、或走系统 TLS 栈（curl/PowerShell）却正常。桌面端页面是 `dsh-app://` 安全源，渲染层不能自己降级，于是天气卡一直停在 `获取失败：请求超时（静默重试）`。这一版给宿主加了只读的 `_weather` 兜底路由：客户端直连失败后请宿主代取（宿主先试 HTTPS，失败才用同一域名的明文 HTTP），拿到数据后照旧走原来的天气模型与配额；直连正常时完全不会走到它。详见 [RELEASE-NOTES-v2.0.5.md](RELEASE-NOTES-v2.0.5.md)。

## v2.0.4 · 安全修复版（建议升级）

修复了 v2.0.3 验收中发现的问题，其中最重要的一条：Wallpaper Engine 网页壁纸的页面以前会以 DSH 源的身份运行，现在一律沙箱化。2.0.2 和 2.0.3 都受影响，请升级：先完全退出 DSH，再运行 `npx dsh-client-ui-skin-tianlight@latest`。另外 `npx` 不再顺带下载整套 DSH 依赖，安装快很多。详见 [RELEASE-NOTES-v2.0.4.md](RELEASE-NOTES-v2.0.4.md)。

## v2.0.3 · 一条命令安装

```bash
npx dsh-client-ui-skin-tianlight@latest
```

先完全退出 DeepSeek Harness，再运行上面这一条命令；装完打开 DSH、页面按 Ctrl+F5 即可。它会自动找到 DSH 数据目录和 `desktop` profile，备份 profile 清单，按插件管理器的格式登记依赖与 bundle，自动注销旧包名，复制并逐字节校验插件文件。不改任何 `cordis.patch.yml`，不碰 `<profile>/tianlight/` 里的用户数据。另有 `npx dsh-client-ui-skin-tianlight doctor`（只读体检）和 `uninstall`（卸载，保留用户数据）。插件本体与 2.0.2 相同。

## v2.0.2 · 正式版：npm 发布 + 包名迁移

`2.0.2` 把插件**发布到公开 npm registry**，安装从「下载 Release / 目录链接」变成一条命令（见下方「从 npm 安装」）：

- npm 包名改为 **dsh-client-ui-skin-tianlight**（v2.0.1 及更早用 `@dsh-external/dsh-client-ui-skin-tianlight`；`@dsh-external` 是链接安装约定、不是可发布作用域）。
- DSH bundle 名、浏览器模块 id、`skin.json.package` 与宿主指纹的包名同步改为新名字。
- **旧用户需要迁移一次**：卸载/移除旧包名条目，再按新方式安装；用户数据仍在 `$DSH_HOME/profiles/<profile>/tianlight/`，不丢失。用 `link:`/本地目录安装的 profile 需把依赖名与 `dsh.profile.bundles` 条目改成新包名后重启 DSH。
- 文件与功能不变：`pre-release` 验收矩阵（0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 × 安装方式 × 全新/升级/卸载）与 `npm run check` 全绿。

## v2.0.0 · 正式版：桌宠 AI 对话接入 DSH 自带模型（宿主路由）

`2.0.0`（26 片段；`BUILD` = `2.0.0`，`HOST_API` = `2`）。细节见 [docs/RELEASE-2.0.0.md](docs/RELEASE-2.0.0.md)：

- **宿主半新路由 `POST /skin-tianlight/_pet-chat`**：用宿主 `ctx.llm.stream()` 调用你在 DSH 里已配置的模型。loopback Host、POST+JSON、请求体 ≤16KB、系统提示固定在服务端；默认 `agentDefaultModel.currentSelection()`，允许请求覆盖 provider/model（provider 必须在 `llm.listProviders()`）；`resolveModelInfo().reasoning.efforts[0]` 最低推理档；`maxTokens ≤600`；20s 截止；同时只处理 1 个请求；客户端断开即 abort。不传 `purpose/sessionId/tools`，**不建会话、不调工具、不下发凭据**。
- **`_engines.capabilities.petLlm`**：`{ available, reason, provider, model }`；不可用时角色中枢显示具体原因（未配置模型 / 宿主无 LLM 服务 / 宿主不可用）。
- **浏览器半自动适配**：宿主报告可用时自动注册内置适配器 `id: "dsh"`；**仍必须由你在角色中枢两步确认授权 `llm`**（提示会消耗你的模型额度），配额/长度/超时/审计不变；手动注册的适配器永不被覆盖，显式 `clearLLM()` 后本页不再自动重注册。
- **来源与提示**：气泡与角色中枢显示「AI 回复 / 本地回复」；失败按稳定错误码给中文提示（未配置模型、缺少凭据、余额不足、限流、超时、宿主不可用）。
- **角色中枢 provider 选择**：默认「跟随 DSH 默认模型」，选项来自客户端 `remote.llm.listProviders()`；模型 id 跟随 DSH 默认（方案 A）。自主思考仍用独立的 12 次/天预算，不占对话配额。
- **同时并入「体检修复」批次**（v1.6.8 之后 20 个提交）：`HOST_API` 路由握手与 `BUILD` 解耦；设置 PUT 合并 + revision CAS（409 不丢在途编辑）；桌宠授权闭包化/会话内存/一次性 consent/导出导入剥离；宿主 WE 路由与转码生命周期加固（loopback Host 白名单、repkgPath 仅 env/config、并发/断开/防覆盖）；统一浮层栈 Esc/Tab、中枢草稿恢复、破坏性操作二次确认；视频解码释放与迟到回调守卫、fps 判定证据化、镜像 `scale` 解耦；导出/导入包一致性（内置演示媒体不计入，约省 67MiB）；SVG 解析式安全过滤 + CSP sandbox；可读性护栏滞回与低电量边沿化；主动开口/自主思考闸门与独立预算；重复代码合并/死代码清理；测试与 verify 环境确定性。记录见本地 `HANDOFF-2026-11-11-CHECKUP-FIXES.md`（仓库外）。
- **Windows 换行与运行时稳定性**：新增仓库根 `.gitattributes`（`eol=lf`），Windows 克隆后 `build --check` 不再假失败；同时修复 `pet-agent` teardown 对 Fiber 型 `ctx.inject` 的清理（旧版每次卸载会打印 TypeError 并残留注入的 `remote.session`/`uiWorkspace` scope），并新增 A5 审计守卫与回归测试。
- **版本号**：自本版起仓库版本与 GitHub 公开发布名称统一为 **v2.0.0**（此前的内部 `1.6.x` / 公开 `v1.0.x` 编号保留为历史）。**本项改动了宿主半：升级后必须重启 DSH 一次 + Ctrl+F5**；之后纯浏览器半改动仍只需 `Ctrl+F5`。

## v1.6.8 · 正式版：桌宠「自主思考」智能体 · 更像人的聊天

`1.6.8`（26 片段；`BUILD`/`HOST_BUILD` = `1.6.8`）。细节见 [docs/RELEASE-1.6.8.md](docs/RELEASE-1.6.8.md)：

- **自主思考引擎**：`globalThis.tianlightPetMind` v1（`tianlight.petMind.v1`）按间隔做内心独白；启用后仅在页面可见/非低电量/未暂停时思考；可自主开口，但受既有主动开口预算与 life gate（静音/免打扰/睡眠）约束，无 life 引擎时只记录不开口。
- **聊天更像人**：本地回复融入最近话题/时段/记忆/当前想法并防复读；LLM 适配器存在时 prompt 附带最近聊天与当前想法的有界摘要；权限、配额、审计语义不变，与「☰」对话历史互通。
- **角色中枢「自主思考」卡片**：开关 / 间隔 5/10/15/30 分钟 / 自主开口开关 / 「现在想一下」/ 最近想法 / 清空；API 缺失时禁用并提示。
- **安全边界**：不新增权限与网络通道，不自动驱动 DSH Agent、不自动执行工具；低电量 / 页面隐藏 / 暂停不思考；定时器与订阅 dispose 清理。
- **公开上传命名**：公开版本名 **v1.0.7（正式版）**（内部构建 `1.6.8`）。仅浏览器半逻辑改动；因 `BUILD`/`HOST_BUILD` bump，建议 **Ctrl+F5 后重启 DSH 一次**以消除宿主半 stale 提示。

## v1.6.7 · 正式版：URL/ShaderToy 壁纸入口 · 回复即收面板 · 对话历史（☰）

`1.6.7`（26 片段；`BUILD`/`HOST_BUILD` = `1.6.7`）。细节见 [docs/RELEASE-1.6.7.md](docs/RELEASE-1.6.7.md)：

- **壁纸「URL 地址」「ShaderToy 代码」正式化**：默认壁纸视图新增一等快捷来源（`[data-tl-quick-source]`），点击直达编辑器并滚动可见；复用原有 URL（直链/自动识别/持久化）与 ShaderToy（预设/源码≤12000/编译校验/参数）链路，修复 3 个应用假成功/卡死 bug。
- **AI 对话回复即收面板**：桌宠气泡给出回复后输入面板自动关闭（只留气泡）；拒绝类回复同样收起；空输入/未就绪/失败保持面板。
- **对话历史（☰）**：桌宠菜单在「AI 对话」旁新增「☰」，可查看历史、开启新对话、编辑已发消息、删除对话；本机 localStorage 存储（20 会话 / 120 条/会话上限），关闭路径与输入面板一致且两面板互斥。
- **公开上传命名**：公开版本名 **v1.0.6（正式版）**（内部构建 `1.6.7`）。仅浏览器半逻辑改动；因 `BUILD`/`HOST_BUILD` bump，建议 **Ctrl+F5 后重启 DSH 一次**以消除宿主半 stale 提示。

## v1.6.6 · 正式版：修复「×」被视口裁掉 · 面板水平夹取 + 自适应翻转

`1.6.6`（26 片段；`BUILD`/`HOST_BUILD` = `1.6.6`）。细节见 [docs/RELEASE-1.6.6.md](docs/RELEASE-1.6.6.md)：

- **根因**：桌宠默认靠右，278px 对话面板以桌宠为中心时右缘超出视口约 32px；v1.6.5 新增的「×」是最右元素，默认位置几乎完全看不见（发送按钮也被裁一截）。
- **面板水平夹取**：打开对话 / 窗口缩放 / 拖拽桌宠后，把面板夹取进视口（左右各留 8px）——「×」与发送按钮始终完整可见、可点。
- **翻转阈值自适应**：按面板实测高度 +18px（当前约 120px）判断是否翻到下方，新增按钮行后不再裁到顶部。
- **关闭按钮点击区域加大**：最小 24×24px、字号 15px，保留中英文无障碍标签。
- **公开上传命名**：公开版本名 **v1.0.5（正式版）**（内部构建 `1.6.6`）。仅浏览器半逻辑改动；因 `BUILD`/`HOST_BUILD` bump，建议 **Ctrl+F5 后重启 DSH 一次**以消除宿主半 stale 提示。

## v1.6.5 · 正式版：修好桌宠「AI 对话」关不掉 · 四个随手可退的关闭路径

`1.6.5`（26 片段；`BUILD`/`HOST_BUILD` = `1.6.5`）。细节见 [docs/RELEASE-1.6.5.md](docs/RELEASE-1.6.5.md)：

- **显式关闭按钮**：对话面板顶部新增状态行 +「×」关闭按钮（`[data-tl-catchat-head]` / `[data-tl-catchat-close]`，`aria-label` 走新增 i18n 键 `pet.chat.close`，zh/en）。
- **点空白关闭**：点击桌宠以外的页面区域即关闭（`document` capture pointerdown；点桌宠自身/输入框/发送/关闭按钮不关闭）。
- **全局 Esc**：任意焦点位置按 Esc 都能关闭（`document` capture keydown，dispose 时移除）。
- **桌宠贴近底部也能退出**：互动菜单挂在桌宠下方、贴屏幕底部时可能被裁到视口外——现在**点一下桌宠本身**就会关闭对话（不会再顺手打开菜单），不再依赖菜单可见。
- **`[hidden]` 真正生效**：面板 `display:flex` 曾覆盖 UA `[hidden]`、关闭后仍隐占位；现在 `[data-tl-catchat][hidden] { display:none!important }`，并同步收起键盘焦点。
- **公开上传命名**：公开版本名 **v1.0.4（正式版）**（内部构建 `1.6.5`）。仅浏览器半逻辑改动；因 `BUILD`/`HOST_BUILD` bump，建议 **Ctrl+F5 后重启 DSH 一次**以消除宿主半 stale 提示。

## v1.6.4 · 正式版：桌宠 AI 对话 · 每个形象的动作包 · 全代码审查修复

`1.6.4`（26 片段；`BUILD`/`HOST_BUILD` = `1.6.4`）。细节见 [docs/RELEASE-1.6.4.md](docs/RELEASE-1.6.4.md) 与审查报告 [docs/REVIEW-1.6.4.md](docs/REVIEW-1.6.4.md)：

- **桌宠「AI 对话」**：互动菜单首位新增 AI 对话；输入条 + 气泡回复，走既有 `tianlightPet.chat()`（权限/暂停/配额/审计语义不变）；识别当前图片/视频形象，视频上方悬浮、顶部空间不足自动翻转。
- **每个形象一套动作包**：`globalThis.tianlightPetActions`（get/set/clear/current，`localStorage["tianlight.petActions.v1"]`，按 mediaId 生效）；中枢可编辑摸摸/喂食/逗猫棒的动作名与回复，保存只提交改动项——未改动跟随语言默认、清空旧自定义会删除 override、切语言不冻结；新增 i18n 29 键（1216→1245）。
- **中枢形象文件名常显列表**：文件名/类型/大小一行一个，点击即切换（修复下拉 option 文字不可见）。
- **全代码审查修复**：H1 默认文案冻结、H2 WE 宿主流式 error 崩溃、M1 低电量异步泄漏、M2 bridge 节点清理、M3 聊天视口翻转、M4 转码超时兜底、M5 宿主同源栅栏收紧 + 契约测试；已知限制不阻塞发布（见 REVIEW 文档）。
- **公开上传命名**：上传物与发布说明使用公开版本名 **v1.0.3（正式版）**（内部构建 `1.6.4`）。
- 本版含宿主半/内核改动，升级请 **Ctrl+F5 + 重启 DSH 一次**。

## v1.6.3 · 更名「天光」· DSH 0.2.0/0.2.1/0.2.2 兼容性实证

`1.6.3`（26 片段；`BUILD`/`HOST_BUILD` = `1.6.3`）。细节见 [docs/RELEASE-1.6.3.md](docs/RELEASE-1.6.3.md)：

- **显示名统一为「天光」**：`skin.json` 的 `name` 改为「天光」（`nameEn` 保持 `TIANLIGHT`），README 标题同步为「天光（TIANLIGHT）— DSH Web 皮肤插件」；只改显示文本——skin id / 包名 / `data-dsh-tianlight` / 设置键与 `state/` 数据全不变，旧用户无迁移成本。
- **DSH 三版本兼容实证**：对 **0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1** 三份真实安装跑 compat-matrix + hook-scan + upgrade-check——bundles 72/77/86、钩子层同为 slot+product-data+class-segments、11 项客户端契约与桥接钩子三线全在、verdict 全 **COMPATIBLE**、升级假设全部成立；`data-message-bubble` 仅 0.2.2 有（0.2.0/0.2.1 由 `_bubble` 兜底），**无需版本 if 分支**。细节见 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) §6.1。
- **公开上传命名**：上传物与发布说明使用公开版本名 **v1.0.2**（内部构建 `1.6.3`）。

## v1.6.2 · 移除壁纸左上角固定晨光装饰

`1.6.2`（26 片段；`BUILD`/`HOST_BUILD` = `1.6.2`）。细节见 [docs/RELEASE-1.6.2.md](docs/RELEASE-1.6.2.md)：

- **修复「左上角小太阳」**：皮肤自带的固定角落装饰（`src/30-wallpaper.js` 的 `CREST_SVG` / `[data-tl-crest]`，每张壁纸重建场景都会绘制在 `top:-120px; left:-140px`、`opacity:.42`）已整段移除；场景层 DOM 顺序（video/photo/shader/sceneFrame/webFrame/overlay×2/dim/veil）不变，veil 天空光渐变保留。所有壁纸类型与所有玻璃档（含 `off`）都不再出现该角标。
- **纯视觉修复**：不改液态玻璃 v2、新会话按钮、主界面天气胶囊、桌宠/中枢、权限与限额；升级后无需重新配置。
- **公开上传命名**：上传物与发布说明使用公开版本名 **v1.0.1**（内部构建 `1.6.2`）。

## v1.6.1 · 液态玻璃 v2 · 新会话栏玻璃化 · 主界面天气胶囊

`1.6.1`（26 片段；`BUILD`/`HOST_BUILD` = `1.6.1`）。细节见 [docs/RELEASE-1.6.1.md](docs/RELEASE-1.6.1.md)：

- **侧栏「新会话」深色块修复**：根因是 DSH 产品按钮 token（`--dsw-alias-button-elevated-fill` / hover `--dsw-alias-button-floating-hover` / 边框 `--dsw-alias-border-l3`）皮肤此前未接管；现由 selector bridge 打 `data-tl-new-chat` 锚点并在**所有深度档**皮肤化（**off 也修复**），`depth-on` 套完整玻璃，产品 token 覆盖块（`--dsw-alias-*`）同步接管同类产品按钮。
- **液态玻璃 v2（OriginOS 7 风）**：更厚磨砂 + 更高饱和 + 多层 specular + 1px 亮/暗边 + 外柔光 + 细噪点（`--tl-liquid-grain` / `--tl-liquid-rim`）+ hover/active 柔和回弹；三档 blur/sat 上调（soft **11px**/1.30、real **19px**/1.50、frosted **26px**/0.95）；新会话按钮与天气胶囊纳入 v2 分组，中枢预览条同步 v2；每视口最多一层大 blur、气泡不逐项 blur、低电量 blur≤3px、减少动效关过渡、`off` 零变化（新会话修复除外）。
- **DSH 主界面天气胶囊**：主界面右上常驻浮动玻璃胶囊（fixed、不占布局），状态 `off / no-location / waiting / error / ready`，点击 / `Enter` / `Space` 打开角色中枢天气卡；订阅 `tianlightWeather`（无订阅能力时 60s 轮询 `summary()`），**不自动启用、不新增网络请求与权限**。
- **公开上传命名**：上传物与发布说明使用公开版本名 **v1.0.0**（内部构建 `1.6.1`）。

## v1.6.0 · 上限上调 + 液态玻璃全覆盖

`1.6.0`（26 片段；`BUILD`/`HOST_BUILD` = `1.6.0`）。细节见 [docs/RELEASE-1.6.0.md](docs/RELEASE-1.6.0.md)、权限规范 [docs/AI-PET-PERMISSIONS.md](docs/AI-PET-PERMISSIONS.md)：

- **安全上限整体上调（权限模型不变）**：主动开口预算 6/20 → **12/50**；本地 chat 8/分、300/天 → **20/分、1200/天**，输入 280 → **1000** 字；LLM 日配额 20/50 → **60/120**、分钟 3 → **6**、输入 280 → **1000**、输出 600 → **1200** 字、超时 12s → **20s**；AI Agent 日 10/30 → **30/100**、输入 500 → **1000** 字、超时 60s → **120s**；中枢生活预算 0..20 → **0..50**；审计环 60/30 不变。默认关闭、显式授权、可撤销、全程审计、`agent`（驱动 DSH）永久禁止全部不变；旧持久化值按新区间 clamp。
- **液态玻璃全覆盖**：depth != off 时统一应用到侧栏、设置、壁纸库、中枢、对话框、菜单、列表框、输入区、气泡、胶囊、提示等表面（分组 A 重：填充/specular/描边/轻阴影；分组 B 轻：气泡/胶囊/提示只加高光与描边；每视口只留一层模糊——大面板与气泡不叠实时 blur，浮层菜单与输入区沿用自身 blur；输入控件仅描边/微高光、不加 blur）；无壁纸场景时自动插入 `[data-tl-liquid-fallback]` 玻璃兜底（随 scene 出现/消失同步、dispose 删除、低电量禁用）；**off 档零变化**、低电量/15fps 自动压平、`prefers-reduced-motion` 关动画；中枢预览条保留。
- 静态链 build 26/26、test 67/67、structure --strict、audit（v1.6 新守卫）、CSS/verify/i18n（zh=en 1203 键）全绿；Node 冒烟 **586/586 PASS**（v1.5 的 534 条回归按新上限更新 + 新增 GLASS-ALL/LIMITS 段），构建 sha `d9533358…`。

## v1.5.0 · 可见性修复：默认玻璃可见 · 天气上桌 · 恢复默认形象 · 自检 · 反馈渠道

`1.5.0`（26 片段；`BUILD`/`HOST_BUILD` = `1.5.0`）。细节见 [docs/RELEASE-1.5.0.md](docs/RELEASE-1.5.0.md)：

- **恢复默认形象**：角色中枢「桌宠形象」新增按钮 → `tianlightLife.setMedia(null)` 回到默认 `cat.png`/SVG。
- **液态玻璃可见**：默认档改为 **柔和（soft）**、强度提升、并且同时作用于皮肤自身的玻璃胶囊/表面；中枢玻璃卡新增**预览条**——切换档位立刻看到差异（不再只有壁纸层才可见）。
- **天气上桌**：角色中枢新增天气卡（启用开关、城市解析、坐标、定位、刷新、当前天气描述/温度/更新时间/错误状态），消费 `globalThis.tianlightWeather.summary()`；天气仍默认关闭、显式启用才联网（Open-Meteo，免 key）。
- **一键自检**：中枢「自检」逐项检查 life/pet/glass/media/weather/agent/hub，列出 PASS/FAIL 并可复制结果。
- **反馈渠道**：GitHub Issues 已开放；新增 issue 模板（`.github/ISSUE_TEMPLATE/feedback.yml`）、[docs/FEEDBACK.md](docs/FEEDBACK.md) 与中枢「反馈」面板（复制环境/预填 Issue/下载 JSON；不读取会话正文与凭据）。
- 静态链 26/26、test 67/67、audit 新守卫、CSS/verify/i18n 全绿；Node 冒烟在 v1.4 465 条基础上新增 WEATHER/UX 段。

## v1.4.0 · 权限模型调整：驱动 DSH 仍永久禁止，其余高风险可授权

`1.4.0`（26 片段；`BUILD`/`HOST_BUILD` = `1.4.0`）。细节见 [docs/RELEASE-1.4.0.md](docs/RELEASE-1.4.0.md)、权限规范 [docs/AI-PET-PERMISSIONS.md](docs/AI-PET-PERMISSIONS.md)：

- **`agent`（驱动 DSH）保持强烈永久禁止**，代码层不可授予。
- **network / files / shell / approve / message / install 六项改为 high risk、默认关闭、用户可显式授权/撤销**（中枢两步确认 + 高风险警告），不再硬性否决。
- **皮肤仍零危险实现**：授权只是闸门；`setCapabilityAdapter(cap,{id,run})` 由你注册适配器后，`invokeCapability(cap,input)` 才会在“已授权 + 未暂停”时调用你的代码，并写审计 `action:"capability"`；不注册适配器则没有执行路径。
- 权限总览按 safe/medium/high/forbidden 着色（6 个 high 行可授权，`agent` 行只读永久禁止）。
- 静态链 build 26/26、test 67/67、audit 新守卫（高风险可授权适配器 / 仅 agent 硬禁）、css/verify/i18n 全绿；Node 冒烟在 v1.3 410 条基础上更新 + 新增高风险/适配器段。

## v1.3.0 · 角色入口收进桌宠（不再单独列出）

`1.3.0`（`lib/client.js` **26 片段**；`BUILD`/`HOST_BUILD` = `1.3.0`）。细节见 [docs/RELEASE-1.3.0.md](docs/RELEASE-1.3.0.md)：

- **不再单独列出「角色」**：删除设置页「角色 / 生活」独立一项（`src/74-life-settings.js` 移除），删除侧栏 footer「角色」按钮；唯一入口是桌宠本身——**右键桌宠**，或点桌宠 → 菜单「角色中枢」（第 7 项）。
- **功能不丢**：原设置页内容并入角色中枢，新增「生活节奏设置」卡片（静默起止、每日额度、作息、虚拟时钟偏移、记忆统计）；玻璃/形象上传/AI 对话/AI Agent/权限/审计等全部保留。
- 静态链 build 26/26、test 67/67、structure/audit/css/verify/i18n 全绿；Node 冒烟在 v1.2 378/378 基础上更新入口断言（无独立设置页/无侧栏按钮/菜单第 7 项）。

## v1.2.0 · 右键桌宠进中枢 · 接入 DSH Agent（受控）

`1.2.0`（`lib/client.js` **27 片段**；`BUILD`/`HOST_BUILD` = `1.2.0`）。细节见 [docs/RELEASE-1.2.0.md](docs/RELEASE-1.2.0.md)、权限 [docs/AI-PET-PERMISSIONS.md](docs/AI-PET-PERMISSIONS.md)：

- **右键桌宠直接打开角色中枢**（preventDefault，不干扰左键菜单/拖拽；中枢不可用时回退菜单）。
- **接入真实 DSH Agent**：新增第 27 片段 `src/48-pet-agent.js`，走客户端 `remote.session`（list/create/prompt/follow）；中枢新增「AI Agent（实验）」卡片：显式授权 `agentChat`（默认关、两步确认）、新建桌宠会话或选现有会话、连接/断开/打开会话、预算/状态/风险提示；聊天输入在已连接时走真实 Agent，回复显示在中枢（解析失败提示到会话查看）。
- **严格规范**：仅用户手动触发、无定时/生活/职责钩子；日 ≤10（1..30）、≤500 字、≤60s、同时 1 条；只调用 list/create/prompt/follow，**绝不** cancel/approve/attachment；固定“只回答”引导语；发送与失败写审计并镜像大脑；断开/撤销即回落本地大脑。`agent`（自主驱动任务）仍永久禁止，7 项 forbidden 不变。
- 静态链 build 27/27、test 67/67、structure/audit/css/verify/i18n 全绿；Node 冒烟（v1.0+v1.1 回归 + AGENT 段）。

## v1.1.0 · 角色中枢 · AI 桌宠（严格权限）· 形象上传

`1.1.0`（`lib/client.js` **26 片段**；`BUILD`/`HOST_BUILD` = `1.1.0`）。细节见 [docs/RELEASE-1.1.0.md](docs/RELEASE-1.1.0.md)、权限规范 [docs/AI-PET-PERMISSIONS.md](docs/AI-PET-PERMISSIONS.md)：

- **角色中枢**：侧栏 footer「角色」按钮 + 全屏面板，一屏管生活状态/专注/静音/液态玻璃/形象/记忆/AI 对话/权限/审计；×、Esc、遮罩关闭，焦点还原；`globalThis.tianlightRoleHub`。
- **AI 桌宠（严格权限）**：`src/44-pet-brain.js` 本地大脑（12 类意图、中英双语、短句安静语气）+ 可选 `window.tianlightPetLLM` 适配器；**能力白名单**：safe 六项默认、`llm` 需显式同意、**7 项永久禁止**（agent/network/files/shell/approve/message/install 不可授予）；LLM 硬上限（日 20≤50/分钟 3/输入 280/输出 600 字/12s/固定安全系统提示/只发当前一句/无会话内容）；审计环形 60 + 暂停开关；`globalThis.tianlightPet`。
- **形象替换补完**：角色中枢可**直接上传本机图片/视频**（≤32MiB，客户端+服务端双校验），上传后即时切换；默认仍回退 `cat.png`/内联 SVG。
- **未完成项**：真实浏览器级验收（沙箱受限，harness 就绪）与 GitHub 推送（本会话无凭据，镜像/脚本已备）仍在进行；真实 DSH 任务/审批信号源未做（需新权限，另行规范）。
- 静态链 build 26/26、test 67/67、structure/audit/css/verify/i18n 全绿；Node 冒烟在 v1.0 169/169 基础上新增权限/中枢段。

## v1.0.0 · 角色生活节奏 · 可替换形象 · 液态玻璃（正式版）

`1.0.0`（`lib/client.js` **24 片段**；`BUILD`/`HOST_BUILD` = `1.0.0`）。**正式版**，细节见 [docs/RELEASE-1.0.0.md](docs/RELEASE-1.0.0.md)：

- **桌宠 → 多功能角色智能体**：虚拟时钟（`virtualOffsetMinutes`）、每日作息（wake/sleep + 静默时段）、主动开口预算（每日上限、30min 间隔，可调）、跨会话记忆（互动/摸摸/喂食/逗猫棒/交谈、连续天数、上次见面）、职责提醒闸门（静默/睡眠/预算不足 → 延迟队列 ≤8，窗口期自动 `replay` 回放）。
- **可替换形象**：设置页从本地壁纸库选**图片或 ≤32 MiB 视频**（视频静音循环、实时切换、无控件）；默认仍回退 `cat.png` / 内联 SVG，选择持久化。
- **液态玻璃（可选，默认关闭）**：真实 / 柔和 / 磨砂三档，壁纸与界面之间一层镜面高光 + blur/saturate；15fps 或低电量自动降级，`prefers-reduced-motion` 停动画，关闭时零合成层。
- **新设置页**：DSH 设置 →「角色 / 生活」（slots `settings.section` id `tianlight-role`）：形象、生活节奏、玻璃质感、记忆与专注一页管理。
- **新功能**：专注 25 分钟（桌宠菜单/设置页启动，专注期间角色不主动开口）、桌宠菜单「静音 1 小时」、互动记忆与连续天数、`__dshTianlightInstance.life()/glass()` 诊断。
- **节能/稳定**：生活定时器 30s + hidden 跳过；idle 低档降频；状态写盘仅变化时；延迟队列上限；新监听器成对清理。
- **无宿主路由改动**：Ctrl+F5 即可；若面板提示"宿主半需重启"（build 标记更新），重启一次 DSH 即消除。静态链 build 24/24、test 67/67、structure/audit/css/verify/i18n 全绿。

## v0.7.0 · 职责通道（role pack → 桌宠）

`0.7.0`（`lib/client.js` **22 片段**；**只改浏览器半**：宿主半 `lib/index.js`/`BUILD` 与 `HOST_BUILD` 均保持 0.6.0 → **无需重启 DSH Desktop**，Ctrl+F5 即可）。细节见 [docs/DUTY-CHANNEL.md](docs/DUTY-CHANNEL.md)：

- 新增 `globalThis.tianlightDuty`：`send(action)` / `subscribe(fn)` / `status()` / `clear()`；`document` 事件 `tianlight:duty`（入站）与 `tianlight:duty-action`（出站）。
- `interrupt` 在桌宠旁显示带选项按钮的职责气泡（≤5 个，TTL 默认 12s），用户点选后回传 `choice`，TTL 到期回传 `timeout`；`speak` 显示普通短句；`clear` 清理。fail-closed 校验、同伴模块关闭时 `companion-off` 降级、与普通台词 DOM 隔离、键盘可达（原生 button）。
- 用途：角色包职责层（`rolepack/quiet-writing-companion/`）把审批/完成/喝水等信号交给确定性引擎调度后，用**桌宠作为 DSH 之外的唯一常驻呈现面**；用户选择（等会儿/静音 1 小时/休息时再说/额度）回传引擎并写入 `soul-state.json#/dutyRuntime`。
- 静态链：build 22/22、test 67/67、structure --strict、audit、check-css、verify、i18n-audit（zh/en 860 键）全绿；隔离 lab 验收脚本 `diag/skinlab/dutycheck.mjs`（不触碰 live DSH）。

## v0.6.0 · Wallpaper Engine 库集成

`0.6.0`（git `acb17a6`；`lib/client.js` 896,889 字符 / 930,994 字节 / **22 片段**；`BUILD`/`HOST_BUILD` = `0.6.0`；
build --check 22/22、test 67/67；静态链全绿）。**新功能版本**，细节见 [docs/RELEASE-0.6.0.md](docs/RELEASE-0.6.0.md)：

- **本机 WE 库自动接入**：宿主半新增 `lib/we-wallpaper/host.mjs`（内嵌 MIT 的 dsh-we-wallpaper v0.4.0），
  自动发现 Steam/Wallpaper Engine → 扫描工坊与 projects → 纯 JS 解 `scene.pkg`/TEX 出 4K 静态图；
  `_wallpapers` **additive** 追加 WE 条目、`_engines.weLibrary` + `capabilities.weLibrary` 报告发现结果。
  本机真实结果：**38 张 = 本地 3 + WE 35**（workshop 16 / project 19；scene 22 / video 7 / web 3 / other 3；
  11 条中文标题原样保留）；8/8 workshop 场景解出 4K，33MB `.pkg` → 4.4MB PNG。
- **新路由前缀 `/api/we-wallpaper`**：`list` / `preview` / `media`（Range 206）/ `pkg` / `web` /
  `scene-video`（可选，非 Windows 或缺 wcap → 503 可读）/ `diagnostics` / `state`；`dsh-app` 与
  本机 origin 放行、跨站 403、路径 containment。
- **客户端第 22 片段 `72-we-library`**：DSH 设置导航「壁纸 / Wallpaper」页（`settings.section`
  id `tianlight-wallpaper`）+ 侧栏 Settings 旁按钮（`sidebar.footer.action`）+ 全屏浮层（`z-index:2600`、
  ×/Esc/mask、`tianlight:open-wallpaper-library` 事件入口）；预览网格/搜索/类型筛选/刷新/使用中/toast；
  点卡应用 video→media、image→media、web→网页、scene→pkg（无 pkg → diagnostics → preview 回退）；
  可选「生成动态」走真实 `{ok,status:{phase,progress,error}}` 轮询。
- **快捷选择器**：WE 卡片自动出现（「壁纸引擎 35」chip、预览优先、video/scene/web 徽标、场景「静态高清」提示）；
  高级 ① 新增自动检测行（总数 + Steam/project 拆分）+「打开壁纸库」，旧手动目录折叠为兜底。
- **第三方**：dsh-we-wallpaper MIT、wcap Unlicense、RePKG/WebWallGL MIT，见
  [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md)。

> **验证状态**：静态链全绿（build 22/22、test 67/67、structure/audit/check-css/verify/i18n-audit）；
> W 自检 v0.2.2 web **23/23 PASS**、v0.2.2 Desktop **23/23 PASS**；4-runtime 全量矩阵见
> `diag/skinlab/V060-VERDICT.md`。旧宿主 × 新客户端：WE 路由 404 → 页面提示重启/更新（未真机复验，已知边界）。

> **生效方式**：v0.6.0 **新增宿主路由**，升级后必须**重启 DSH 一次**，再 Ctrl+F5；之后只改浏览器半仍 Ctrl+F5。
> 旧宿主（仅新客户端）WE 库不可用，其余功能正常。

## v0.5.3 · 大修版：快捷壁纸、点击/语言/情境修复

`0.5.3`（git `73b378d`；`lib/client.js` 827,150 字符 / 859,341 字节 / 21 片段；`BUILD`/`HOST_BUILD` = `0.5.3`；build --check 21/21）。
**不含新功能**，针对用户三条新反馈做大修，细节见 [docs/RELEASE-0.5.3.md](docs/RELEASE-0.5.3.md)：

- **壁纸快捷选择重做**（用户要求）：pick 视图改为**纯视觉缩略图网格**（2 列大卡片、使用中高亮、点击立即切换
  + toast）；**移除 pick 视图里的上传/URL/WE/GLSL 导入**（只在「高级」保留）；「更多设置 ↔ 返回快捷选择」
  互切；边缘手柄 / **Alt+W** 默认打开快捷选择。
- **「几乎所有功能未响应」**：根因是 DSH 产品可能残留不可见全屏 modal mask（`z-index:1000`、
  `pointer-events:auto`）吞掉真实鼠标点击，键盘仍可用。v0.5.3 把皮肤浮层抬到 **z-index 1290–1320**
  （scrim 1290 / 面板 1300 / 手柄 1310 / 字体面板 1320，仍从 Desktop 标题栏下方开始），保留键盘路径；
  真实鼠标逐控件验证见 RELEASE。若仍遇到整页点不动：按 Esc/重启 DSH，再点右上「更多设置」。
- **C3 自适应误冻结修复**：默认关（新配置 `adaptive:false`，旧用户已存选择保留）；仅在页面可见且窗口聚焦时
  采样；连续 5 次低样本且 ≥10s 才降档；降档后 5 分钟冷却；重新聚焦/用户恢复立即清除；⑪ 增加
  「自动降档可能冻结动态壁纸」提示 + 锁定按钮。
- **语言切换**：显式「中文 / English」**只切皮肤文案，不再调用 `DSH locale.setLocale()`**，DSH 界面语言不受影响；
  「跟随 DSH」仍订阅 locale 变化；非 React 文案走 `data-tl-i18n-key`/`data-tl-i18n-title-key` 契约刷新。
  **这是行为变更**：皮肤语言与 DSH 语言不再联动。
- **天气 / 智能情境安全默认**：timeOfDay / focusLink / adaptive / weather 默认全 OFF（已持久化选择保留）；
  C1 只做 |亮度影响| ≤6% 的小偏移并显示影响 + 关闭按钮；C4 折叠进「实验性（需要联网，Electron 可能受限）」、
  默认关且零请求、失败可读 + 重试；⑨ 增加「恢复默认」。
- **控制台静音**：frame-cache miss 不再产生 404 控制台错误（未知 key 本地 miss、已知 key 才探测）；
  捕获延迟 2500ms 且仅可见/非低电量；`audio:system-failed` 只在用户触发时告警。

> **验证状态（已判定）**：最终构建 git `73b378d`（827,150 字符 / 859,341 字节 / 21 片段；build --check 21/21），
> 静态链含 `i18n-audit` 全绿；verifier 运行时矩阵 **4/4 运行时 PASS，387/387 断言**（web 96/96 ×3 + Desktop 99/99；
> 0 failed / 0 skipped / 0 console error）；真实鼠标 **P1–P5 39/39 PASS**；旧宿主 × 新客户端降级 **17/17 PASS**。
> 详见 [docs/RELEASE-0.5.3.md](docs/RELEASE-0.5.3.md) §8。

> **生效方式**：纯浏览器半修复（无新增宿主路由），Ctrl+F5 即生效；build 标记 0.5.2 → 0.5.3，
> 只刷新时仍会提示「宿主半待重启 DSH」（功能不受影响），重启一次消除提示。

## v0.5.2 · 自检修复（数据安全 / i18n / 面板体验）

`0.5.2`（git `fe32f7f`；`lib/client.js` 798,816 字符 / 829,659 字节 / 21 片段；`BUILD`/`HOST_BUILD` = `0.5.2`）。
**不含新功能**，只修用户反馈的三类问题，逐项「问题→根因→修复→证据」见 [docs/RELEASE-0.5.2.md](docs/RELEASE-0.5.2.md)：

- **① 设置/壁纸选择丢失、重启不恢复（最严重）**：根因是旧的 `applyHostSettings()` 在宿主 revision 更新时
  **删除宿主里没有的本地 `tianlight.*` 键**，宿主文件一旦不完整（首启/其它浏览器/推送失败）就清空用户设置。
  v0.5.2 改为：**宿主有的键按宿主落地、显式 null 墓碑仍删除、本地独有的键保留并回推宿主**；采纳前把本地
  可同步键备份到 `tianlight.backup.host`（**本地专用、不参与宿主同步**），⑦ 工程分区新增
  「恢复宿主导入前备份」；bootstrap 首启全量推送、失败一次重试；`tl5Diag("settings")` 记录
  `{localKeys, remoteKeys, pushedKeys, pushRetried}`。
- **② 语言/文案中英混杂**：补齐 `engine.adaptive.*` 的 en、`30` 的 provider/layer/shader 提示与
  `55` 的低电量/音频 stop 文案；`30` 全面 getter 化（渲染时翻译）；`55` 改用结构化 `detailKey/detailParams`；
  `ctx.*` 等动态拼接改字面量；`13-i18n` 工厂期注册 schema 字典。新增 **`tools/i18n-audit.mjs`**：
  缺 key / 仅一种语言 / en 混中文即红，已加入 `npm run check` 与 CI（Node 20 + 22）。
- **③ 面板/分区错位、重叠、被裁切/打不开**：首次打开清单增加「加载中…」态 + 失败 **1.2s 静默重试** +
  行内「重试」按钮；pick 视图新增「更多设置在右上『高级』」提示；英文长标签允许换行兜底；
  布局自检覆盖 4 视口（1292×826@2 / 1406×803 / 1024×700 / 900×650）× **zh + en** + Desktop 标题栏，
  7 个扩展分区全部可展开、无重叠/裁切/横向溢出（B/B2 **81/81 断言**，Desktop **10/10**）。

> **验证状态（已判定）**：最终构建 git `fe32f7f`（798,816 字符 / 829,659 字节 / 21 片段），静态链含 `i18n-audit`
> 全绿（build --check / test 61/61 / structure --strict / audit / check-css / verify / i18n-audit；
> zh=787 / en=787，referenced 619，missing/only/en-CJK 均为 0）。verifier 运行时矩阵 **4/4 运行时 PASS，
> 387/387 断言**（web 96/96 ×3 + Desktop 99/99；0 failed / 0 skipped / 0 console error），
> 三类用户问题自检 **A 7/7（语言）、B 81/81（布局 zh+en×4 视口）、C 10/10（设置持久化，含子集宿主不丢本地）**，
> Desktop 布局 10/10，旧宿主降级 17/17 PASS；详见 [docs/RELEASE-0.5.2.md](docs/RELEASE-0.5.2.md) §5.2。

> **生效方式**：纯浏览器半修复（无新增宿主路由），Ctrl+F5 即生效；build 标记从 0.5.1 → 0.5.2，只刷新时
> 页面会提示「宿主半待重启 DSH」（功能不受影响），重启一次消除提示。`tianlight.backup.host` 是本地键，不参与宿主同步。

## v0.5.1 · 天气联动与打磨

`0.5.1`（git `7282d94`；`lib/client.js` 768,962 字符 / 21 片段；`BUILD`/`HOST_BUILD` = `0.5.1`）。
v0.5.0 的 P0–P4 功能全部保留；这一版是增量补丁，同一份构建继续支持 **DSH 0.2.0 / 0.2.1 / 0.2.2**：

- **C4 天气联动补齐**（v0.5.0 未纳入 → v0.5.1 实现，**默认关**）：`tianlight.weather` 独立模型，
  **Open-Meteo 公共接口、免 API key**；城市解析 / 手动经纬度 / **仅点击触发的「使用当前位置」**；
  只显式启用且已定位才请求，15/30/60/120 分钟轮询、隐藏页跳过、8s 超时、失败静默保留上次观测；
  WMO 天气码只映射到氛围层（雨 0.55 / 雪 0.5 / 白天晴 spots 0.2 / 其它 none），不碰壁纸/叠加层/玻璃；
  面板块在 **⑨ 情境分区内**（不新增分区）。**关闭时零网络请求；开启后只请求 Open-Meteo 公开接口，无 key、无账号、无遥测。**
- **A2 真正驱动节拍**：系统音频回环激活时，用真实 audio level（~10Hz，非 rAF）驱动 Now Playing/回环节拍点；
  回环关闭时保留装饰性脉冲；低功耗/减少动效冻结；无新增全局监听器。
- **同伴英文台词修复**：台词持有 i18n key、显示时翻译；语言切换时**正在显示的气泡即时重译**（修英文模式下残留中文）；
  菜单/aria 全双语。
- **消除 cosmetic 警告**：删除 `[ui-skin-tianlight] rheostat:render Object` 调试日志（v0.5.0 每次运行 4–6 条，v0.5.1 应为 0）。
- **引擎分区 UI**：摘要改为紧凑短格式（`缓存 hit/miss · 自适应状态`，不再省略号截断）；网页壁纸增加
  「暂停会卸载沙箱页面（项目内状态重置）」提示与截断的工程 URL（仅 kind=web 显示）。

> **验证状态（已判定）**：v0.5.1 集成构建的静态链全绿（build --check / test 61/61 / structure --strict /
> audit / check-css / verify 全 exit 0）；verifier 多运行时矩阵 **4/4 运行时 PASS，387/387 断言**
> （web 96/96 ×3 + Desktop 99/99；0 failed / 0 skipped / 0 console error），旧宿主 × 新客户端降级 **17/17 PASS**，
> C4 默认关闭态 **零外部请求**（0 open-meteo），详见 [docs/RELEASE-0.5.1.md](docs/RELEASE-0.5.1.md) §8。
> v0.5.0 的 4 运行时判定（323/323）仍然有效（[docs/RELEASE-0.5.0.md](docs/RELEASE-0.5.0.md) §4）。

> **生效方式**：v0.5.1 没有新增宿主路由，但宿主 build 标记从 0.5.0 → 0.5.1；只 Ctrl+F5 时页面会提示
> 「宿主半待重启 DSH」（功能不受影响），想消除提示请**重启一次 DSH**；之后只改浏览器半仍 Ctrl+F5。

## v0.5.0 · 模块化工作台（基础版本）

同一份构建继续支持 **DSH 0.2.0 / 0.2.1 / 0.2.2**（范围 `>=0.2.0-rc.1 <0.3.0`，不加版本分支、不写构建哈希）。
这一版在 v0.4.0 的兼容底座上落地 P0–P4：

- **P0 工程地基**：宿主设置同步（`_settings`，跨浏览器）、schema 迁移 v5（旧设置自动迁移并备份）、多窗口一致（BroadcastChannel）、⑦ 工程分区（模块开关 / 渲染预算 / 语言 / 诊断）、CI 双 Node 版本静态链。
- **P1 数据与内容**：壁纸库 v2（排序 / 标签 facet / 隐藏收藏计数）、导入导出包（`.tgz`）、配方分享链接（`#tl=…`）、排版增强（内容宽度 / 段距 / 代码字号 / 阅读字体）。
- **P2 情境与可读性**：时段自适应（晨/午/黄昏/夜）、专注联动（模型生成中压暗+模糊场景）、性能自适应 v2（掉帧自动降档、原因可读可锁定）、可读性护栏（面板对比度不足时自动提亮）。
- **P3 特效与氛围**：鼠标视差、点击水波纹/火花、雨/雪/光斑氛围层、fade/slide/zoom/dissolve 转场。全部走一个 `[data-tl-fx]` 合成层与一条低功耗冻结路径，不做全屏 60Hz canvas。
- **P4 壁纸引擎**：系统音频回环（只分析不录音）、Now Playing、网页壁纸（WE `type:"web"` 沙箱 iframe）、动态分辨率（1080/1440/4k 变体按窗口×DPR 选择）、预裁剪帧缓存、可选 ffmpeg 转码（HEVC→H.264 / GIF→MP4）。
- **其它**：D6 键盘与无障碍（焦点陷阱 / aria / 直播区 / Alt+T 字体面板）、D7 zh/en 双语（接入 DSH locale，切换无需刷新）、E5 发布工具 `tools/release.mjs`。

**C4 天气联动在 v0.5.0 未纳入**；v0.5.1 已补齐（默认关、Open-Meteo 免 API key、只在显式启用且定位后联网，见上一节）。
逐项功能、降级与代码位置见 **[docs/V050-FEATURES.md](docs/V050-FEATURES.md)**；本版改动与验证状态见 **[docs/RELEASE-0.5.0.md](docs/RELEASE-0.5.0.md)**；兼容性见 **[docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)**。

> **生效方式（v0.5.0 重要）**：宿主半新增路由（设置/导入导出/缓存/转码/网页壁纸），更新后需**重启一次 DSH**；页面 Ctrl+F5。之后只改浏览器半仍 Ctrl+F5 即可。旧宿主上这些新入口会静默降级/隐藏，不会报错。

### 面板新增扩展分区（接在 ①–⑥ 之后，按注册 order 排列）

扩展分区由注册表按 order 渲染在**「高级」视图**显示（pick 视图用 CSS 按 `data-tl-view` 隐藏，保持精简，属有意行为）。
最终注册顺序：**⑦ 工程 (engineering, 700) / ⑧ 特效 (effects, 800) / ⑨ 情境 (context, 810) /
⑩ 音频 (audio, 820) / ⑪ 引擎 (engine, 830)**，以及**可读性 (legibility, 840)**、**无障碍帮助 (a11y, 860)**：

| 分区 | 内容 |
|---|---|
| ⑦ 工程 | 语言开关（跟随 DSH / 中文 / English）、宿主配置 / 本地缓存状态与配置版本、schema 迁移报告、模块开关（壁纸/特效/情境/音频/桌宠/推理滑杆/排版可关；面板/取景/可读性护栏常驻）、渲染预算只读指标（fps/抖动/档位/省电原因/缓存命中/特效开销）、诊断 |
| ✦ 桌宠（v2.5.0） | 桌宠总开关（显示桌宠 开/关，双向）、随状态切换的说明与「怎么回来」提示；关掉即卸载桌宠（不占内存/不发消息/不提醒），位置/心情/对话/授权全部保留 |
| ⑧ 特效 | 总开关、鼠标视差与幅度、点击特效风格（水波纹/火花）、氛围层（雨/雪/光斑）与密度、转场预设与时长、预算读档 |
| ⑨ 情境 | 时段自适应开关与手动时段、专注联动开关与压暗/模糊、性能自适应状态与锁定；v0.5.1 起含**天气联动块**（开关 / 城市解析 / 手动经纬度 / 使用当前位置 / 15–120 分钟轮询 / 立即刷新 / 隐私说明） |
| ⑩ 音频 | 系统音频回环的启用/停止与状态、当前媒体标题/艺术家、失败原因（不支持/被拒/无设备）；v0.5.1 起回环激活时两个节拍点由真实音频电平（~10Hz）驱动 |
| ⑪ 引擎 | 分辨率变体与缓存状态/清空、可选转码按钮、性能自适应状态与锁定；v0.5.1 起摘要紧凑（`缓存 hit/miss · 自适应状态`）、网页壁纸显示暂停语义提示与截断工程 URL |
| 可读性 / 无障碍 | 可读性护栏开关与对比度阈值；**表面厚度**（v2.4.0）：护栏模式（自动/加强/关闭）、侧栏与对话区两条厚度滑杆（`跟随壁纸` / 百分比 / 恢复跟随）、每区域一行真实对比度（`侧栏 4.51:1 · 已加深`）、「检查当前画面 / 按结果加深」现场自检；无障碍帮助与快捷键列表（焦点陷阱/aria/直播区） |
| ⑥ 内 | 导入导出包（`.tgz`）与配方分享链接（`#tl=…`）入口 |

**快捷键**：`Alt+W` 打开/关闭壁纸面板，`Alt+T` 打开/关闭字体面板，`Esc` 关闭面板；面板内 `Tab`/`Shift+Tab` 在面板内循环（焦点陷阱，关闭后焦点归还触发按钮）。
**语言**：⑦ 工程分区切换「跟随 DSH / 中文 / English」，立即生效；显式选择会同步切换 DSH 语言，locale 服务缺席时只切天光自己的文案。

## 版本历史

> v2.0.0 之后的逐版说明以上方各节为准；`v2.2.9`、`v2.2.10`、`v2.2.11`、`v2.2.12`、`v2.3.0` 已补齐。下面保留 v1.x 的旧记录。

- **v1.6.4（2026-11-10）**：正式版（公开 v1.0.3）——桌宠「AI 对话」（输入条+气泡回复、识别图片/视频形象、顶部自动翻转、权限/配额不变）；每个自定义形象一套动作名+回复（按 mediaId 生效、只提交改动项、切语言不冻结）；中枢形象文件名常显列表 + 下拉选项可读性修复；全代码审查修复 H1/H2/M1/M2/M3/M4/M5。详见 [docs/RELEASE-1.6.4.md](docs/RELEASE-1.6.4.md) 与 [docs/REVIEW-1.6.4.md](docs/REVIEW-1.6.4.md)。
- **v1.6.3（2026-11-10）**：显示名统一为「天光」（`skin.json.name` + README 标题；skin id/包名/data 属性/设置键不变，无迁移成本）；完成 DSH 0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 三线兼容性实证（bundles 72/77/86、三行 verdict COMPATIBLE、hook-scan 与 upgrade-check 全绿，桥分层发现无需版本分支）；公开上传版本命名为 **v1.0.2**（内部构建 1.6.3）。详见 [docs/RELEASE-1.6.3.md](docs/RELEASE-1.6.3.md)。
- **v1.6.2（2026-11-10）**：移除壁纸左上角固定「晨光/太阳」装饰（`src/30-wallpaper.js` 的 `CREST_SVG` + `[data-tl-crest]`，每张壁纸重建场景都会出现、固定在 top:-120/left:-140、opacity .42）；场景层顺序与 veil 天空光渐变保留，纯视觉修复；公开上传版本命名为 **v1.0.1**（内部构建 1.6.2）。详见 [docs/RELEASE-1.6.2.md](docs/RELEASE-1.6.2.md)。
- **v1.6.1（2026-11-10）**：液态玻璃 v2（OriginOS 风：更厚磨砂、多层 specular、1px 亮暗边、外柔光、细噪点、柔和回弹）；修复侧栏「新会话」按钮深色块并玻璃化（全档位，off 也修复）；DSH 主界面右上新增常驻天气胶囊（五状态、点击打开角色中枢天气卡，不新增网络/权限）；公开上传版本命名为 **v1.0.0**（内部构建 1.6.1）。详见 [docs/RELEASE-1.6.1.md](docs/RELEASE-1.6.1.md)。
- **v1.6.0（2026-11-10）**：安全上限整体上调（主动开口 12/50；本地 chat 20/分、1200/天，输入 1000 字；LLM 日 60/上限 120、分钟 6、输入 1000/输出 1200 字、20s 超时；AI Agent 日 30/上限 100、输入 1000 字/120s；中枢预算 0..50）；液态玻璃全覆盖（侧栏/设置/壁纸库/中枢/对话框/菜单/列表框/输入区/气泡/胶囊/提示，无壁纸场景自动兜底，off 零变化、低电量/15fps 降级）；权限模型与「驱动 DSH 永久禁止」不变。详见 [docs/RELEASE-1.6.0.md](docs/RELEASE-1.6.0.md)。
- **v1.5.0（2026-11-10）**：可见性修复——液态玻璃默认柔和档、强度提升 + 中枢预览；天气卡上桌（启用/城市/定位/刷新/状态）；桌宠形象一键恢复默认；中枢一键自检；GitHub issue 模板 + 应用内反馈面板。详见 [docs/RELEASE-1.5.0.md](docs/RELEASE-1.5.0.md)。
- **v1.4.0（2026-11-10）**：权限模型调整——「驱动 DSH」永久禁止；联网/文件/命令/代审批/代发消息/安装改为用户可显式授予的高风险权限（默认关、二次确认、可撤销、审计；皮肤不内置实现，需注册能力适配器才可调用）。详见 [docs/RELEASE-1.4.0.md](docs/RELEASE-1.4.0.md)。
- **v1.3.0（2026-11-10）**：角色入口收进桌宠——删除设置页「角色 / 生活」与侧栏「角色」按钮，右键桌宠 / 桌宠菜单「角色中枢」为唯一入口；生活节奏设置并入中枢（26 片段）。详见 [docs/RELEASE-1.3.0.md](docs/RELEASE-1.3.0.md)。
- **v1.2.0（2026-11-10）**：右键桌宠直达角色中枢；接入真实 DSH Agent（受控 `agentChat`：默认关、显式授权、仅用户手动提问、目标会话由用户选择、日≤10/≤500 字/60s/单飞、只 list/create/prompt/follow、审计+可断开、`agent` 自主执行仍永久禁止）。详见 [docs/RELEASE-1.2.0.md](docs/RELEASE-1.2.0.md)。
- **v1.1.0（2026-11-10）**：角色中枢（侧栏入口 + 全屏面板：生活/专注/静音/玻璃/形象/记忆/AI/权限/审计）、AI 桌宠（本地大脑 + 可选用户授权 LLM 适配器 + 严格能力白名单与 7 项永久禁止 + 硬上限 + 审计 + 暂停开关）、形象支持本机直接上传图片/视频（≤32MiB）；无宿主路由改动。详见 [docs/RELEASE-1.1.0.md](docs/RELEASE-1.1.0.md) 与 [docs/AI-PET-PERMISSIONS.md](docs/AI-PET-PERMISSIONS.md)。
- **v1.0.0（2026-11-10）**：正式版——桌宠升级为多功能角色智能体（虚拟时钟/每日作息/主动开口预算/跨会话记忆/职责提醒闸门与延迟回放）、可替换形象（图片或 ≤32 MiB 视频）、可选液态玻璃三档（真实/柔和/磨砂，自动降级）、角色设置页、专注计时、互动记忆；节能与稳定性优化；无宿主路由改动。详见 [docs/RELEASE-1.0.0.md](docs/RELEASE-1.0.0.md)。
- **v0.7.0（2026-11-10）**：职责通道——浏览器半新增 `globalThis.tianlightDuty`（`send/subscribe/status/clear`）与 `tianlight:duty` / `tianlight:duty-action` 事件；桌宠新增带选项按钮的职责气泡（`interrupt`）、普通短句（`speak`）、清理（`clear`），回传 `choice`/`timeout`；fail-closed、`companion-off` 降级、键盘可达、与普通台词隔离。**只改浏览器半，无需重启 DSH**。详见 [docs/DUTY-CHANNEL.md](docs/DUTY-CHANNEL.md)。
- **v0.6.0（2026-11-10）**：Wallpaper Engine 库集成——宿主半自动发现/扫描本机 WE 工坊与 projects（本机 35 条），纯 JS `scene.pkg`/TEX 解 4K 静态图，新增 `/api/we-wallpaper/*` 路由；客户端第 22 片段 `72-we-library` 提供设置导航页 + 侧栏按钮 + 全屏浮层，快捷选择器自动显示 WE 卡片，高级 ① 自动检测；可选场景动态缓存（Windows-only）。详见 [docs/RELEASE-0.6.0.md](docs/RELEASE-0.6.0.md)。
- **v0.5.3（2026-11-09）**：大修版（无新功能）——壁纸快捷选择重做为纯视觉缩略图网格（pick 移除上传/URL/WE/GLSL 导入、更多设置↔返回快捷选择、手柄/Alt+W 默认打开快捷选择）；整页点击无响应（产品残留 modal mask）用 1290–1320 z-index 抬升 + 保留键盘路径；C3 自适应默认关 + 仅 visible&focused 采样/5 次≥10s/5 分钟冷却/聚焦清除；语言显式选择只切皮肤文案、不再联动 DSH 语言；天气/情境安全默认全 OFF + ⑨ 恢复默认；frame-cache miss 静音 + 音频告警仅用户触发。详见 [docs/RELEASE-0.5.3.md](docs/RELEASE-0.5.3.md)。
- **v0.5.2（2026-11-09）**：自检修复——设置数据安全（宿主子集不再清空本地、导入前备份 `tianlight.backup.host` + ⑦ 恢复入口、首启全量推送/失败重试）、i18n 完整性（补 en、30 getter 化、55 detailKey、动态拼接改字面量、新增 `tools/i18n-audit.mjs` 并纳入 check/CI）、面板体验（清单加载态 + 1.2s 重试 + 重试按钮、pick 视图高级提示、英文长标签换行；布局自检 zh+en×4 视口 81/81 + Desktop 10/10）。**不含新功能**。详见 [docs/RELEASE-0.5.2.md](docs/RELEASE-0.5.2.md)。
- **v0.5.1（2026-11-09）**：C4 天气联动（默认关、Open-Meteo 免 key、只显式启用后联网）、A2 真实电平节拍、同伴英文台词重译、删除 cosmetic rheostat 警告、引擎摘要/网页壁纸提示打磨。详见 [docs/RELEASE-0.5.1.md](docs/RELEASE-0.5.1.md)。
- **v0.5.0（2026-11-09）**：模块化工作台——宿主设置同步 / schema 迁移 / 模块开关 / 渲染预算 / 特效与情境 / 系统音频 / 网页壁纸 / 导入导出包与分享链接 / 双语与无障碍。4 个运行时 323/323 断言 PASS，旧宿主降级 17/17 PASS。详见 [docs/RELEASE-0.5.0.md](docs/RELEASE-0.5.0.md)。
- **v0.4.0（2026-11-09）**：同一份构建实测支持 DSH 0.2.0 / 0.2.1 / 0.2.2；新增 `tools/compat-matrix.mjs` 与运行时诊断 `__dshTianlightInstance.features`；`skin.json` 增加兼容范围/实测字段。详见 [docs/RELEASE-0.4.0.md](docs/RELEASE-0.4.0.md)。
- **v0.3.0（2026-11-09）**：针对 DSH Desktop 0.2.1-rc.3 的彻底重做——桌面标题栏 40px 安全区、面板每次打开重挂载、选择器桥「只盖最外层 + 槽位作用域」、单例热重载清理、面板填充可读性下限、Esc 关闭、宿主半加固。详见 [docs/RELEASE-0.3.0.md](docs/RELEASE-0.3.0.md)。
- **v0.2.x**：运行时选择器桥（CSS 零哈希依赖）、播放状态总线/看门狗、壁纸库与轮播、WebWallGL 场景通道。详见 [docs/MAJOR-UPGRADE.md](docs/MAJOR-UPGRADE.md)。

## 特性

### 壁纸与播放
- **动态壁纸**：全屏循环视频，固定在图层最底，应用整体抬升一层
- **可替换壁纸**：任意 `mp4 / webm / mov / m4v / png / jpg / jpeg / webp / avif / gif / svg` 放进 `assets/` 自动识别；也可从「网址导入」粘贴远程直链（无扩展名会自动探测图片/视频，不是直链会明确报错）；格式限制见 [docs/FORMATS.md](docs/FORMATS.md)
- **静态帧**：从当前视频抓 6 帧，点一帧固定为静态壁纸，可一键回到动态；跨域 URL 会被浏览器拦取帧
- **一眼换壁纸（v0.5.3 快捷选择）**：点边缘手柄或按 **Alt+W** 直接打开**纯视觉缩略图网格**（2 列大卡片、使用中高亮、点击立即切换 + toast）；pick 视图不含上传/URL/WE/GLSL 导入，这些只在右上「更多设置」的高级视图；顶部保留 `全部 / 本地 / WE` chips、搜索与排序
- **入口**：左侧「壁纸」标签可打开；标签被侧栏/任务栏挡住时，按 **Alt+W** 打开或关闭面板；**Esc** 关闭面板
- **播放恢复**：面板顶部显示**真实播放状态**（动态播放中 / 已暂停 / 自动播放被拦截 / 省电暂停 / 静态帧 / 画面卡住 / 加载失败），并给出原因与一键恢复；60 秒看门狗 + 页面可见/窗口聚焦重试
- **播放控制**：取景段支持暂停/继续（刷新后仍保持）、0.5–1.5x 倍速与水平翻转
- **画面滤镜**：亮度/对比度/饱和度，**默认关闭**；开启后才有全屏合成成本，掉帧时面板提示先关掉
- **自动轮播**：顺序或随机、30 秒到 10 分钟、只轮播收藏；页面隐藏、省电或手动暂停时顺延；先准备下一张再切换，坏文件跳过；隐藏的壁纸不参与
- **壁纸库 v2（v0.5.0）**：搜索 + 标签 facet 多选 + 排序（名称/类型/最近使用/收藏优先）+ 隐藏/恢复（只改列表，不删文件、不打断播放）；卡片显示类型、文件大小；顶部显示源分辨率、时长与实测 FPS/帧间隔抖动
- **首开不再像“0 张”**（v0.5.2）：清单首次加载显示「加载中…」；失败先 1.2s 静默重试一次，两次失败才显示错误与行内「重试」按钮；宿主 build 过旧会提示重启 DSH。pick 视图另有「更多设置在右上『高级』」提示
- **上传壁纸**：面板内选择图片/视频，默认上限 **512MB**（`TIANLIGHT_UPLOAD_MAX` 可调）；宿主流式落盘到用户数据目录的 `uploads/`（v2.0.1 起位于 `$DSH_HOME/profiles/<profile>/tianlight/uploads/`），只接受图片/视频扩展名，同名自动加 `-1` 而不是覆盖；中文/4K 文件名会清洗成可播放的 ASCII 名
- **叠加层**：A/B 两槽，预设（暗角/颗粒/光晕/扫描线）或图片（本地/URL），不透明度 + 混合 + 交换层级，纯 CSS 叠在任意壁纸之上
- **玻璃面板（液态玻璃 v2，v1.6.1 起）**：`depth != off` 时统一覆盖全部界面——侧栏、设置面板、壁纸库、角色中枢、对话框、菜单、列表框、输入区、气泡、胶囊、提示，以及侧栏「新会话」按钮与主界面天气胶囊；v2 配方 = 更厚磨砂 + 更高饱和 + 多层 specular（左上径向 + 对角 sheen）+ 1px 亮/暗边（`--tl-liquid-rim`）+ 外柔光 + 细噪点（`--tl-liquid-grain`）+ hover/active 柔和回弹，三档 blur/sat 整体上调；**每视口只留一层模糊**（有场景用场景层、无场景用兜底层，浮层菜单与输入区沿用自身 blur；大面板与气泡不叠实时 blur，保证长会话滚动与视频流畅）；输入控件（`input`/`textarea`/`[contenteditable]`）只加描边/微高光、不加 blur；无壁纸场景时自动补一层玻璃兜底；`off` 档零变化（保持 v1.4 前观感，唯一例外是 v1.6.1 的新会话深色块修复），低电量/15fps 与减少动效自动降级。**v2.2.0**：新增「实时渲染」开关（逐帧 `backdrop-filter` 采样背后的壁纸，默认关、省电/15fps 自动暂停）；同一批把白色 specular 从 `0.52` 降到 `0.18`（real），白色填充换成冷色调并下调 alpha；实时渲染开启时进一步把静态白漆压到 `0.06` 并降低面板填充，让颜色来自壁纸本身，修掉亮色壁纸下的“整体泛白”
- **亮/暗双主题**：两套 token，均保持壁纸可见

### 引擎 / 音频（v0.5.0）
- **ShaderToy 风格壁纸**：本地 GLSL 片段着色器（`iTime` / `iResolution` / `iMouse` / 可选 `u_audio`），预设极光/星云/水波/音频极光，速度/强度/色相滑块；编译失败只提示、不换掉当前壁纸
- **WebWallGL 场景**：可选的 Wallpaper Engine 场景通道（内置 MIT 的 WebWallGL 3.0，`vendor/webwallgl/`），在**沙箱 iframe**里实时渲染 `project.json` + `scene.pkg`；首帧超时/引擎失败自动退回上一张可播壁纸或视频
- **网页壁纸（A3）**：WE 目录中 `project.json` 声明 `type:"web"`（或入口 `.html`）的项目在清单出现，经 opaque-origin 沙箱 iframe 渲染；失败/20s 超时回落上一张；暂停/省电时卸载 iframe，重播放会重挂载（项目内部状态丢失）
- **动态分辨率（A4）**：同一素材的 `name.1080` / `name.1440` / `name.4k`（及 `-1080p` 等）变体按窗口宽 × DPR 自动选择，resize 防抖后交叉淡入切换，不黑屏；变体需按文件名约定提供（不做内容探测）
- **预裁剪缓存（A5）**：首帧按窗口比例裁剪写入用户数据目录的 `state/frame-cache/`（v2.0.1 起位于 `$DSH_HOME/profiles/<profile>/tianlight/state/frame-cache/`），下次首屏用缓存图垫底；⑪ 引擎分区显示命中状态并可清空；best-effort，失败时直接实时帧
- **可选转码（A6）**：本机有 ffmpeg 时对 HEVC/GIF 上传件显示「转 H.264 / MP4」，转完自动进清单；没有 ffmpeg 就隐藏；失败/超时不覆盖源文件
- **系统音频回环（A1）**：用户手势后在系统弹窗勾选「分享音频」，采集系统/标签页音频做实时分析（不录音、不留存），驱动音频响应着色器（`u_audio`）；不支持/被拒/无设备有明确提示
- **Now Playing（A2）**：纯只读读取 MediaSession 元数据，在 ⑩ 显示当前媒体；拿不到就静默隐藏。v0.5.1 起系统音频回环激活时，两个节拍点由**真实音频电平**（~10Hz，非 rAF）驱动；回环关闭时保留装饰性脉冲；低功耗/减少动效冻结
- **音频响应 v1**：ShaderToy 的「音频极光」预设可接麦克风实时电平；只在手动启用后分析，关面板/省电/切走/页面隐藏自动释放
- **性能档位**：ShaderToy 与侧栏镜像可选 自动 / 60 / 30 / 15fps；视频按源帧率原生播放；顶部显示实测视频 FPS

### 特效 / 情境（v0.5.0）
- **B1 鼠标视差**：场景层随指针轻微位移，幅度可调，默认关；低功耗/减少动效/掉帧自动禁用
- **B2 点击特效**：点击处水波纹或火花，单层 canvas、30fps 上限、可关；面板/输入框内不触发
- **B3 氛围层**：雨/雪/光斑，低帧率粒子场、密度可调；省电/减少动效时冻结，与叠加层互不覆盖
- **B4 转场**：fade/slide/zoom/dissolve + 时长（200–1500ms）；用上一帧快照做交叉过渡，切源保持音频状态；减少动效时跳过
- **C1 时段自适应**：按本地时钟 dawn/day/dusk/night 调整外观（叠加层/玻璃/氛围/画面压暗），不换壁纸；手动时段优先
- **C2 专注联动**：检测 `[data-chat-running]`，生成中压暗+模糊场景，结束恢复；有独立开关，不覆盖手动暂停
- **C3 性能自适应 v2**：按实测帧率/抖动自动降档（着色器 60→30→15、视频→静态帧），原因可读、可锁定；采样约 2s，降为静态帧后 60s 再探测；省电监管仍然优先
- **C4 天气联动（v0.5.1）**：默认关的独立 `tianlight.weather` 模型；城市解析 / 手动经纬度 / 仅点击触发的「使用当前位置」；开启且已定位后按 15/30/60/120 分钟轮询 Open-Meteo（**免 API key**），按 WMO 天气码只切换氛围层（雨/雪/白天晴光斑/其它关闭），不碰壁纸/叠加层/玻璃；8s 超时、失败静默保留上次观测；与 C1 同时开启时最后写入者为准（面板有冲突提示，建议二选一）。**v1.6.1**：DSH 主界面右上新增常驻**天气胶囊**（只读 `tianlightWeather.summary()`，五状态 off/no-location/waiting/error/ready，点击/键盘打开**角色中枢天气卡**；不自动启用、不新增网络请求与权限）
- **D5 可读性护栏**：面板打开/壁纸变化时采样对比度，不足时只提亮面板底色与文字阴影（不改壁纸），阈值可调

### 面板 / 库 / 分享（v0.5.0）
- **精选配方**：内置卡片一键套用；`presets/` 提供可分享 JSON；不联网
- **导入导出包（D2）**：⑥ 导出/导入整包（`.tgz`：清单 + 设置 + 配方 + 上传壁纸）；显示导入/跳过数量，设置写入宿主后**刷新页面统一生效**，失败不丢当前配置
- **配方分享链接（D3）**：生成 `#tl=…` 链接（配方 v2）；打开后提示「检测到共享配方」并确认后应用；非法链接只清 hash，绝不写设置
- **模块开关**：壁纸、特效、情境、音频、桌宠、推理滑杆、排版七个模块可关；关闭即移除 DOM 与监听器，再打开重新安装
- **宿主设置同步**：`tianlight.*` / `dsh-tianlight:*` 设置存用户数据目录的 `state/settings.json`（v2.0.1 起位于 `$DSH_HOME/profiles/<profile>/tianlight/state/settings.json`），跨浏览器一致；宿主不可用时自动退回本地存储
- **多窗口一致**：同浏览器多窗口设置同步（最后写入者为准）
- **设置数据安全（v0.5.2）**：宿主导入不再删除本地独有的键（宿主有的键按宿主落地、显式 null 墓碑仍删除、本地独有键保留并回推宿主）；导入前自动备份到本地键 `tianlight.backup.host`（**不参与宿主同步**），⑦ 工程分区可用「恢复宿主导入前备份」；首启全量推送、推送失败重试一次

### 排版 / 无障碍 / 双语（v0.5.0）
- **排版面板（Aa，Alt+T）**：字号滑杆、界面字族、代码字族、字重、行距、字距、一键复位；v0.5.0 新增内容最大宽度、段距、代码字号、阅读字体（系统/衬线），只作用于消息正文与代码块
- **D6 键盘与无障碍**：壁纸/字体面板焦点陷阱、打开聚焦与关闭归还、`role="dialog"` + `aria-modal` + `aria-label`、直播区播报；快捷键 Alt+W / Alt+T / Esc / Tab
- **D7 zh/en 双语**：语言切换无需刷新；**v0.5.3 起显式「中文 / English」只切皮肤文案，不再联动 DSH 界面语言**，要跟随 DSH 请选「跟随 DSH」；非 React 文案走 `data-tl-i18n-key`/`data-tl-i18n-title-key` 契约刷新；新 UI 文案全部走 `TL_T`/`useTl5I18n`；v0.5.2 新增 `tools/i18n-audit.mjs` 做静态完整性审计（缺 key / 仅一种语言 / en 混中文即红），已纳入 `npm run check` 与 CI
- **推理档位滑杆**：弹簧阻尼、连续拖拽、档位吸附，走官方 `remote.session.modelCatalog / selectModel`
- **薄荷小猫**：可拖拽、会呼吸、靠近会回应、点击打开互动菜单；v0.5.1 起台词以 i18n key 保存、**显示时翻译**，语言切换时正在显示的气泡会即时重译（修英文模式下残留中文），菜单/aria 全双语

## 安装

> **安装/升级后「像没生效」，几乎都是同一件事：DSH 没有真正退出。**
> DSH Desktop 关掉窗口后仍驻留托盘，旧进程继续持有旧插件文件，新装的浏览器半也不会被加载。正确顺序是：
> **① 彻底退出 DSH（窗口关闭 + 托盘图标右键 → 退出）→ ② 任务管理器确认没有 `DeepSeek Harness.exe` → ③ 重新打开 DSH → ④ 页面按 `Ctrl+F5` 强制刷新。**
> 只按 `Ctrl+F5` 而不退进程，看到的仍是旧构建；改动宿主半（`lib/index.js` / `HOST_API`）时更是必须整进程重启。后面每一节的「生效方式」都以这条前提为准。

本皮肤是**标准 DSH bundle**：`package.json` 的 `dsh.bundle.patch` 指向包内自带的 `cordis.patch.yml`，由它插入 `ui-skin-tianlight` 这一行；浏览器半由 `dsh.client` 提供。**只安装这一个包即可**，旧教程里的第二个 enable bundle（`@local/dsh-enable-tianlight`）已废弃，不要再装。

### 从 npm 安装（推荐，一条命令）

npm 包：**`dsh-client-ui-skin-tianlight`**（公开 registry，预构建、免 `allowBuilds` 构建授权）。装法任选：

- **一条命令（v2.0.3 起，推荐）**：先**完全退出 DSH**（含托盘图标），然后运行

  ```bash
  npx dsh-client-ui-skin-tianlight@latest
  ```

  装完打开 DSH，页面按 Ctrl+F5。需要本机有 Node.js 18+。常用参数：`--profile <名称>`（默认 `desktop`，只有一个 profile 时用它）、`--dsh-home <目录>`（默认 `$DSH_HOME` 或 `~/.dsh`）、`--dry-run`（只显示计划）、`--lang zh|en`。npm 官方源慢时可加 `--registry=https://registry.npmmirror.com`。
  - 它做的事：备份 profile 的 `package.json` / `pnpm-lock.yaml` / `pnpm-workspace.yaml` 到 `<profile>/.tianlight-installer/backups/`（保留最近 3 份，旧版插件文件也放在这里便于回滚）；把依赖写成精确版本、在 `dsh.profile.bundles` 登记一次；注销旧包名 `@dsh-external/dsh-client-ui-skin-tianlight`、`@local/dsh-enable-tianlight`；把插件文件复制进 `node_modules/dsh-client-ui-skin-tianlight` 并逐字节校验。原来是 `link:` 链接安装的，只移除链接本身，不动链接指向的开发目录。
  - 它不做的事：不改任何 `cordis.patch.yml`（发现 `ui-skin-tianlight` 被 `disabled: true` 或被手写插入时只提示）；不碰 `<profile>/tianlight/` 用户数据；DSH 运行时默认拒绝安装（Windows 会锁住正在使用的插件文件，强行替换会报 EPERM），确需继续可加 `--force`。
  - 体检：`npx dsh-client-ui-skin-tianlight doctor`，只读，检查登记、旧包名残留、文件是否与发布包逐字节一致、被禁用的行、用户数据。卸载：`npx dsh-client-ui-skin-tianlight uninstall`（保留用户数据）。
  - profile 的 `pnpm-lock.yaml` 由插件管理器在下一次安装/更新时自动补齐。
- **DSH Desktop → 插件管理器**：安装/添加插件时输入包名 `dsh-client-ui-skin-tianlight`（或从市场页安装），插件管理器会把依赖与 `dsh.profile.bundles` 一起登记。
- **命令行**：`dsh plugin --profile desktop add dsh-client-ui-skin-tianlight` 安装依赖，然后在插件管理器里启用 `ui-skin-tianlight` 行。
- 升级：插件管理器的「更新」按 registry 新版本更新；或 `dsh plugin --profile desktop add dsh-client-ui-skin-tianlight@latest` 后重启。**升级后重启 DSH 一次 + Ctrl+F5。**

> **v2.0.2 包名迁移**：旧版包名是 `@dsh-external/dsh-client-ui-skin-tianlight`（仅用于 `link:` / 本地目录安装，不能发布到 npm）。从旧版升级时请先移除旧条目，再按上面的新包名安装一次；用户数据在 `$DSH_HOME/profiles/<profile>/tianlight/`，迁移不丢。旧的 GitHub Release tarball / 源码目录安装方式仍然可用（见下）。

### 从 GitHub Release 安装（预构建包，备选）

每个 tag 的 Release 都附带 4 个文件：`dsh-client-ui-skin-tianlight.tgz`（文件名不带版本号，供 `releases/latest/download` 使用）、`dsh-client-ui-skin-tianlight-<版本>.tgz`（同一份字节的副本）、`SHA256SUMS.txt`、`build-manifest.json`。

1. 从 [Releases](https://github.com/MilkySnowWay123/dsh-client-ui-skin-tianlight/releases) 下载 `.tgz` 与 `SHA256SUMS.txt`，先校验（见 `PUBLISH.md` 的校验命令）。
2. 解压：`tar -xzf dsh-client-ui-skin-tianlight.tgz` → 得到 `dsh-client-ui-skin-tianlight/` 目录（`package.json` / `skin.json` / `lib/` / `assets/` 都在其中）。
3. 按下面「DSH Desktop」的步骤，在插件管理器里选择这个解压目录安装。

> 预发布版本（版本号含 `-rc.`）在 GitHub 上标记为 Pre-release，`releases/latest/download/...` 只指向最新的**正式版**；要装预发布请从对应 tag 的 Release 页手动下载。

### DSH Desktop（0.2.0 / 0.2.1 / 0.2.2，单包安装）

1. 把本仓库目录（或 Release 解包后的 `dsh-client-ui-skin-tianlight/` 目录）放到任意位置，建议用纯 ASCII 路径。
2. 在 DSH Desktop 的**插件管理器**里选择「安装本地目录 / Install from local folder」，指向该目录。Desktop 的 profile（本版为 `desktop`）由 Electron 管理，**不要**手动编辑 profile 目录下的 `package.json` / `cordis.patch.yml`；安装器会以 `link:` 依赖引用本包，并且只登记 `dsh-client-ui-skin-tianlight` 这一条 bundle。
3. 确认 `ui-skin-tianlight` 这一行处于 **enabled** 状态。该行由本包的 `cordis.patch.yml` 自带，profile 的 `cordis.patch.yml` 不需要、也不应该再手写同 id 的行（重复插入会重复挂载插件）。
4. **完全退出 DSH Desktop（含托盘图标）再重新打开**（v0.5.0 宿主半新增路由，必须重启一次；托盘没退等于没重启）。打开页面后按 **Ctrl+F5** 强制刷新，才会加载新的浏览器半。之后只改浏览器半（`src/` → `lib/client.js`）时 Ctrl+F5 刷新即可，不用重启。

> **关键前提**：机器级 `$DSH_HOME/cordis.patch.yml`（Windows 默认 `%USERPROFILE%\.dsh\cordis.patch.yml`）的优先级**高于** bundle 自带的 patch。如果里面残留旧 skin-manager 生成的 `ui-skin-tianlight` + `disabled: true`，行的 enabled 会被覆盖、皮肤静默不出现——删掉该行再重启。处理见下方「故障排查」第 1 条。

### 命令行 `dsh web`（可选）

不用 Desktop 时，Web profile 也是同一种单包安装：把本包以目录链接或 `link:` 依赖放进 profile 的 `node_modules`，在 profile 的 `package.json` 里依赖本包，并在 `dsh.profile.bundles` 中登记 `dsh-client-ui-skin-tianlight`。行仍由 bundle 自带的 patch 插入，不需要手写。

> **v0.5.0 新增宿主能力**（设置存储 / 导入导出包 / 预裁剪缓存 / 可选转码 / 网页壁纸），所以安装或更新后需要**重启一次 DSH**；之后只改 `src/` 的浏览器半仍只需 Ctrl+F5。设置与缓存从 v2.0.1 起写入 DSH profile 的用户数据目录 `<profile>/tianlight/state/`（v2.0.0 及更早在插件目录 `state/`），`ffmpeg` 是可选的系统命令。
>
> **v0.5.1**：没有新增宿主路由，但宿主 build 标记从 `0.5.0` → `0.5.1`。只 Ctrl+F5 时面板会提示「宿主半待重启 DSH」
> （功能不受影响），重启一次即可消除提示。
>
> **v0.6.0 新增宿主路由**（`/api/we-wallpaper/*` + `_wallpapers`/`_engines` 的 additive 字段）：
> 安装/更新后必须**重启 DSH 一次**，再 Ctrl+F5；之后只改浏览器半仍 Ctrl+F5。旧宿主（仅新客户端）WE 库不可用
> （页面提示「宿主半尚未提供壁纸库接口」），其余功能正常。

> `assets/uploads/` 是**用户数据**（面板「上传壁纸」落盘的图片/视频），`state/` 是设置与缓存，`assets/derived/` 是转码产物——都不属于发布包、不随仓库提交；发布或迁移时请自行保留/备份。发布包（`node tools/pack.mjs`，Release 附件同源）默认含代码、清单、`lib/`、`vendor/`、`presets/`、`assets/README.md` 与**随包演示素材** `assets/bg-4k.mp4`/`assets/cat.png`（显式白名单，用户自备壁纸不会进包）；上传、缓存与派生文件永不在包内。需要纯代码包时用 `node tools/pack.mjs --code-only`。
>
> **想恢复作者默认外观**：角色中枢 →「液态玻璃」卡片 →「恢复默认外观」（只恢复外观键：壁纸/玻璃档位/排版/特效/桌宠形象；不动聊天记录、权限、天气坐标，也不会删除你上传的壁纸文件）。首次安装且**没有任何已保存设置**时，插件会自动应用这套作者默认外观；已有设置时绝不覆盖。

### 用户数据存放位置（v2.0.1 起）与手动清理

宿主半的用户数据**不在插件目录里**，而是放在 DSH 管理的 profile 目录下（宿主提供的 `profileContext.dir`），
因此升级、卸载、从市场「卸载再安装」都不会丢：

```text
$DSH_HOME/profiles/<profile>/tianlight/
  state/            设置（settings.json）、帧缓存、Wallpaper Engine 状态与缓存、导入暂存
  uploads/          你在面板里上传的壁纸（单文件 ≤512MB）
  derived/          可选 ffmpeg 转码产物
  we-roots.json     额外壁纸目录（WE 工程等，绝对路径）
  migration.json    仅当从 v2.0.0 及更早版本升级时写入：一次性拷贝记录
```

- `$DSH_HOME` 默认 `%USERPROFILE%\.dsh`（Windows）/ `~/.dsh`；Desktop 的 profile 名是 `desktop`，Web 是 `dsh --profile <name>` 里的名字。
- 卸载/升级**不会删除**这个目录；v2.0.0 及更早版本留在插件目录 `state/`、`assets/uploads/`、`assets/derived/`、`we-roots.json` 的数据会在新版本**首次启动时复制**过来（旧文件保留不删，方便回滚到旧版）。
- 手动清理：退出 DSH 后删除 `$DSH_HOME/profiles/<profile>/tianlight/` 即可（会清掉设置、上传壁纸、缓存与 WE 状态）。

### 版本指纹与安装校验（v2.0.1）

角色中枢 →「功能自检」/「反馈」面板顶部显示一行**版本指纹**（反馈 JSON 和自检复制文本也会带上它）：

```text
2.0.1 · 8f3a2b1c9d0e · client 7d55aecce9c4 · HOST_API 2 · DSH 0.2.2-rc.1 · tarball
 版本     git commit     lib/client.js sha256 前 12 位   路由契约    DSH 版本    安装方式
```

- 安装方式由当前 DSH profile 的依赖写法判定：`local-link`（本地链接/目录）、`tarball`（Release 包）、`git`（源码地址）、`registry`（npm）、`unknown`。
- GitHub 反馈模板已把「版本指纹」设为**必填**；它会和 Release 的 `build-manifest.json` 对上（version / commit / clientSha256 / HOST_API 同源）。
- 核对"装到的东西 = 发布包"：下载 Release 的 `SHA256SUMS.txt` 后运行
  `node tools/verify-install.mjs <插件目录> SHA256SUMS.txt` → 输出 `完全一致：N/N 个文件…`；
  不一致时会列出 `MISMATCH`（哈希不符）/ `MISSING`（缺文件）/ `EXTRA`（多出文件，`state/`、`uploads/` 等用户数据会被忽略）。

## 故障排查

**最常见：装完/升级完「像没生效」。** 先确认 DSH 真的退干净了：关闭窗口后它仍在托盘运行，旧进程会让新插件不加载，表现就是皮肤不出现、玻璃没变化、版本指纹还是旧版号。托盘图标右键 →「退出」→ 任务管理器确认没有 `DeepSeek Harness.exe` → 重开 DSH → 页面按 **Ctrl+F5**。缺任何一步都可能是旧构建。判断依据（角色中枢 → 自检/反馈里的指纹、或 DevTools Console）：

```js
__dshTianlightInstance.glass()   // { depth, effective }：当前玻璃档位与实际生效档
__dshTianlightInstance.features  // 当前宿主实际渲染的钩子层（getter，直接读，不加括号）
fetch('/skin-tianlight/_fingerprint').then(r => r.json())
// → { version, commit, clientSha256, hostApi, dshVersion, install }；与 build-manifest.json 对照
```

### 1. 皮肤不出现，`ui-skin-tianlight` 被禁用（home patch 覆盖）

机器级 `$DSH_HOME/cordis.patch.yml`（Windows 默认 `%USERPROFILE%\.dsh\cordis.patch.yml`）的优先级高于 bundle 自带的 patch。检查其中是否有一条旧 skin-manager 生成的：

```yaml
- id: ui-skin-tianlight
  disabled: true
```

有的话整段删掉（或把 `disabled` 改为 `false`）后重启 DSH。这个旧行通常是以前用 Web 皮肤管理器安装时留下的；一个 profile 里只应有一条 `ui-skin-tianlight` 行，不要靠 home patch 再写一遍，避免管理器以后重写 home patch 又把 Desktop 禁用。

### 2. 端口 / origin 变化后设置“像丢了”

皮肤状态优先从宿主设置文件读取（v0.5.0 起跨浏览器）；宿主不可用时退回浏览器 `localStorage`，它按 **origin**（协议 + 主机 + 端口）隔离。DSH 换了端口、从 Web profile 换到 Desktop profile、或用另一个地址打开，且宿主设置也不可用时，会读到新 origin 的默认值。回到原来的地址/端口即可恢复；确实换了 origin 就重新设置一次——这不是皮肤丢配置。

### 3. Windows 上视频壁纸自动暂停，面板显示「省电暂停」

Windows 开启「减少动态效果 / Reduce motion」后，皮肤省电模式（auto）会跟随 `prefers-reduced-motion` 自动暂停动态壁纸。面板点「关闭省电并播放」，或把省电模式设为关；也可以到 Windows 设置 → 辅助功能 → 视觉效果 → 动画效果 关闭「减少动态效果」。这不是加载失败。

### 4. v0.5.0 的入口不见了（⑦–⑪ 分区 / 导入导出 / 转码 / 网页壁纸）

这些能力依赖 v0.5.0 宿主路由。**升级后没有重启 DSH** 时，客户端会看到旧宿主：设置退化为本地模式，导入导出/缓存/转码/网页壁纸入口自动隐藏（不会报错弹窗）。先在 DSH 之外结束旧进程再启动，然后 Ctrl+F5。检查方法：DevTools Console 执行 `__dshTianlightInstance.settings()` 与 `fetch('/skin-tianlight/_engines?build=0.5.0').then(r=>r.json())`，`build` 应为 `0.5.0`、`capabilities` 含对应能力。

### 5. 系统音频 / 转码按钮不可用

系统音频回环需要浏览器支持 `getDisplayMedia({audio:true})` 且用户在面板里手动点启用（拒绝后可在 ⑩ 重试）；转码需要本机有 `ffmpeg`（`FFMPEG_PATH` 可指定），没有时按钮隐藏、原文件仍按原格式尝试播放。这两项都是「有则用、无则降级」，不是安装依赖。

### 6. 网页壁纸 / 场景只显示预览

网页壁纸只识别 WE 目录中 `project.json` 声明为 `web` 的项目；场景需要 WebGL2 与 `scene.pkg`/`scene.json`。引擎或首帧失败会自动回落上一张可播壁纸。检查来源目录是否配置在「WE 目录」里、目录名是否为 ASCII。

## 壁纸

### 自带壁纸 ≠ 推荐天空壁纸

两件事分开说，避免装完觉得「货不对板」：

| | 内容 | 怎么来 |
|---|---|---|
| **自带壁纸**（默认） | `assets/bg-4k.mp4`：**紫调人物循环**（3840×2160，H.264）。它是随包分发的演示素材，不是「新海诚式天空」那张图 | 装好即用，不需要操作 |
| **推荐天空壁纸** | 新海诚式白日天空（青蓝/暖光、云层与光斑）是产品的视觉主张，但不是随包素材 | 壁纸面板 →「URL 地址」粘贴天空视频/图片直链；或把天空视频放进 `assets/uploads/`（面板「上传壁纸」）或 `assets/` 后刷新 |

- 皮肤会在壁纸面板 ①「来源」下直接显示这条说明（`data-tl-wall-bundle-note`），不需要翻文档。
- 系统**不内置**天空素材是版权与体积决定（`assets/` 已随包 16MB 人物循环）；想换成天空，最省事的是自备一段 1080p60 天空视频，命名 `bg-main.mp4` 放进 `assets/`——自动选择会优先它（HEVC/H.264 均可，不支持的编码会自动跳过）。
- 文档/宣传里出现的「新海诚式天光」指**配色与玻璃质感**（青蓝天光、半透明面板、日光透射），不指具体某张壁纸；首次安装看到紫调人物循环属正常默认。

### Wallpaper Engine 库（v0.6.0，自动检测）

装了 Wallpaper Engine 就直接用，**不需要填任何目录**：

- 打开 **设置 →「壁纸」页**（皮肤注册的 `tianlight-wallpaper` 设置分区）、点侧栏 Settings 旁的壁纸按钮，
  或按面板里的「打开壁纸库」——都进入同一个全屏库：预览网格、搜索、类型筛选、刷新、使用中高亮；
  点一张立即应用（video/image → 原文件，web → 沙箱网页，scene → 解出的 4K 静态图）。
- **快捷选择器**里也会自动出现「壁纸引擎 N」来源与卡片（预览优先、视频/场景/网页徽标、场景提示「静态高清」）。
- 场景想要动态效果：在库页对场景点「生成动态」（Windows + `wcap` 可用时；其它情况给出可读的 503 原因，
  默认仍以高清静态应用）。
- 旧的手动目录仍保留在 **高级 ①「高级（手动路径）」** 里作为兜底；自动检测结果见 ① 的「已检测到 N 张
  （Steam 工坊 x / projects y）」行。
- WE 未安装 / Steam 未启动时显示「未检测到」空态，不报错、不影响其它壁纸。

### 本地文件与来源优先级

来源优先级从高到低：

1. **手动选择**：壁纸面板 → 清单卡片（本地 / 上传 / WE 视频图片 / WE 场景 / WE 网页 / URL / ShaderToy）
2. **自动**：`bg-main.mp4`（若自备）→ `bg-4k.mp4` → 其它视频 → 第一张图片 → 内置渐变

替换壁纸**不需要改代码**，放文件即可：

```text
assets/
  bg-4k.mp4       ← 默认自带的主视频（H.264 4K）
  bg-main.mp4     ← 可选首选槽：自备后自动选择会优先它
  rain.webp       ← 图片也可以，会作为静态壁纸
  cat.png         ← 桌宠素材，不参与壁纸候选
```

缺文件时逐级降级，**不会白屏**。动态分辨率变体按 `bg-4k.2160.mp4` / `bg-4k.1080.mp4` 这类后缀识别。

## 兼容性

| 项 | 说明 |
|---|---|
| 支持范围 | **DSH 0.2.0 / 0.2.1 / 0.2.2 / 0.3.0**（含 rc/alpha：`>=0.2.0-rc.1 <0.2.1-0 \|\| >=0.2.1-0 <0.2.2-0 \|\| >=0.2.2-0 <0.3.0-0 \|\| >=0.3.0-0 <0.4.0-0`），一份构建通用；**0.4.x 暂不支持**（未验证前由门禁拦下）。0.3.0 的实测差异与检查清单见 [docs/COMPAT-0.3.0.md](docs/COMPAT-0.3.0.md)，矩阵与源码证据见 [docs/COMPATIBILITY.md](docs/COMPATIBILITY.md) |
| 测试版本 | 真实运行时实测：`0.2.0-rc.2`、`0.2.1-rc.5`（npm）、`0.2.2-rc.1`（npm + 本机 Desktop 实机）、**`0.2.2-rc.5`（本机 Desktop 实机，v2.8.0 回归）**、`0.2.3-alpha.3`、**`0.3.0-alpha.1` / `0.3.0-rc.1` / `0.3.0-rc.2`（npm，v2.8.0 主验收）**；`0.3.0` 正式版发布后按同清单复验 |
| v0.5.0 验证状态 | 已整合 git `72d72fe`：724,684 字符 / 21 片段，静态链全 PASS（test 61/61）；运行时矩阵 **4/4 运行时 PASS，323/323 断言，0 console error**（web 80/80 ×3 + Desktop 83/83），旧宿主 × 新客户端降级 **17/17 PASS**；详见 [docs/RELEASE-0.5.0.md](docs/RELEASE-0.5.0.md) §4、残余风险 §9 |
| v0.5.1 验证状态 | 已整合 git `7282d94`：768,962 字符 / 21 片段，静态链全 PASS（test 61/61）；运行时矩阵 **4/4 运行时 PASS，387/387 断言**（web 96/96 ×3 + Desktop 99/99；0 failed / 0 skipped / 0 console error），C4 默认关闭态零外部请求（0 open-meteo），旧宿主降级 17/17 PASS；详见 [docs/RELEASE-0.5.1.md](docs/RELEASE-0.5.1.md) §8 |
| v0.5.2 验证状态 | 已整合 git `fe32f7f`：798,816 字符 / 829,659 字节 / 21 片段，静态链含 i18n-audit 全 PASS（test 61/61；zh=787 / en=787，missing/only/en-CJK 0）；运行时矩阵 **4/4 运行时 PASS，387/387 断言**（web 96/96 ×3 + Desktop 99/99；0 failed / 0 skipped / 0 console error）；自检 A 7/7（语言）、B 81/81（布局 zh+en×4 视口）、C 10/10（设置持久化 + 子集宿主不丢本地）、Desktop 10/10、旧宿主降级 17/17；详见 [docs/RELEASE-0.5.2.md](docs/RELEASE-0.5.2.md) §5.2 |
| v0.5.3 验证状态 | 已整合 git `73b378d`：827,150 字符 / 859,341 字节 / 21 片段，build --check 21/21，静态链含 i18n-audit 全 PASS（test 61/61）；运行时矩阵 **4/4 运行时 PASS，387/387 断言**（web 96/96 ×3 + Desktop 99/99；0 failed / 0 skipped / 0 console error）；真实鼠标 **P1–P5 39/39**（picker/z-mask/语言/console/天气情境）；旧宿主降级 17/17；详见 [docs/RELEASE-0.5.3.md](docs/RELEASE-0.5.3.md) §8 |
| v0.6.0 验证状态 | 已整合 git `acb17a6`：896,889 字符 / 930,994 字节 / **22 片段**，build --check 22/22、**test 67/67**、structure/audit/check-css/verify/i18n-audit 全绿；W 自检 v0.2.2 web **23/23**、v0.2.2 Desktop **23/23**；4-runtime 全量矩阵见 `diag/skinlab/V060-VERDICT.md`；host 真实本机 WE 35 条（`_wallpapers` 38、`_engines.weLibrary`）；详见 [docs/RELEASE-0.6.0.md](docs/RELEASE-0.6.0.md) §6 |
| WE 集成（v0.6.0） | 宿主半新增第二路由前缀 `/api/we-wallpaper/*`（list/preview/media Range/pkg/web/scene-video 503/diagnostics/state），`_wallpapers`/`_engines` 只做 **additive**；旧宿主上 WE 路由 404 → 页面提示重启/更新，其它功能正常；场景动态缓存 **Windows-only** |
| 行为变更（v0.5.3） | 皮肤语言显式选择**不再切换 DSH 界面语言**（DSH 语言归 DSH 设置；要跟随请选「跟随 DSH」）；C1/C2/C3/C4 默认 OFF（已持久化选择保留）；新增本地键 `tianlight.cache.known`（不参与宿主同步） |
| 设置数据安全 | v0.5.2 起：宿主有的键权威、显式 null 仍删除、本地独有键保留并回推；导入前备份 `tianlight.backup.host` 是**本地键**（`tianlight.backup.` 前缀不参与宿主同步，256KB 上限）；⑦ 有「恢复宿主导入前备份」 |
| 最低要求 | DSH `>=0.2.0-rc.1 <0.4.0-0`（声明在 `package.json` → `engines.dsh` + 官方包 `peerDependencies`；`dsh.client` 机制自 0.1.5 起存在）；0.3.0 需 Node ≥24.22.3（DSH 自身要求）；自动桥接的正式验证范围见上 |
| v0.5.0 / v0.5.1 / v0.5.2 / v0.5.3 / v0.6.0 依赖的稳定钩子 | `[data-chat-running]`（专注联动）与 locale 服务（双语）在三条线均存在；选择器桥未改，CSS 仍零哈希依赖；v0.5.1 没有新增 DSH 钩子/宿主路由（C4 只用标准 `fetch`）；v0.5.2/v0.5.3 是修复版；**v0.6.0 新增第二 webServer 前缀 `/api/we-wallpaper` + `slots` 的 `settings.section`/`sidebar.footer.action`（均为 additive，缺失时降级）** |
| 旧宿主降级 | v0.5.0 宿主路由在旧宿主上 404 → 对应入口隐藏/退化为本地模式，既有壁纸/面板/特效功能不受影响；v0.5.1 / v0.5.2 / v0.5.3 无新路由，只有 build 标记变化；**v0.6.0 的 WE 路由在旧宿主 404 → 壁纸库页面提示「宿主半需重启/更新」，其余功能正常（该组合未真机复验，见兼容性文档）** |
| 联网 / 隐私 | 默认**零网络请求**；唯一可选联网是 C4 天气：显式启用且已定位后只请求 Open-Meteo 公共接口（**免 API key、无账号、无遥测**，只发送城市名或坐标），失败静默保留上次观测；**v1.6.1 主界面天气胶囊只读本地 `summary()`，不新增网络请求**；其余功能完全离线 |
| 服务缺失 | `theme` / `layout` / `slots` / `remote` / `locale` 全部按可选处理；缺失时对应功能降级 |
| 换版本 | 0.2.x / 0.3.x 内不需要改任何字段；跨 0.4 大版本更新 `skin.json` 的 `dshCompatibilityRange` 并可先跑 `npm run compat`；0.3.0 与 0.2.x 的差异（模型目录 Remote、React 19/`ui-react`）已由 v2.8.0 处理 |
| 运行时诊断 | DevTools：`__dshTianlightInstance.features`（钩子层）、`.modules()`（模块开关状态）、`.settings()`（宿主同步状态）、`.metrics()`（渲染预算）、`.diag()`（分区诊断）、`.i18n()`（语言） |
| 场景/网页壁纸 | 场景需要浏览器 WebGL2；网页壁纸在 opaque-origin 沙箱运行；失败自动降级，不影响视频/图片 |
| 上传/转码 | 单文件 ≤512MB（可调）；HEVC/GIF 可在有 ffmpeg 时转 H.264/MP4 |

### 升级 DSH 后（或升级 Desktop 前）必做

```bash
node tools/compat-matrix.mjs --dsh <新版本>/node_modules/@deepseek-ai   # 多版本钩子 + 契约矩阵（可重复 --dsh）
node tools/upgrade-check.mjs        # 当前已装 DSH：模块加载器/启动载荷/remote 契约/桥接钩子
node tools/hook-scan.mjs --self-check   # 同一套钩子 + 校验 src/65-bridge.js 与 hooks.mjs 同步
node tools/hook-scan.mjs --dsh <新版本@deepseek-ai 目录>  # 升级 Desktop 前：对新版本做预检
```

> DSH Desktop 的包在 `app.asar` 里，普通 node 读不到；本机用 Electron-as-Node 跑：
> `set ELECTRON_RUN_AS_NODE=1` + `"<DSH 安装目录>\DeepSeek Harness.exe" tools\upgrade-check.mjs`（`DSH_PKGS_ROOT` 指向 asar 内的 `@deepseek-ai`，见 `HANDOFF-DESKTOP-INSTALL.md`）。npm 解包出来的目录可以直接 `node tools/hook-scan.mjs --dsh <目录>`。

- `FAIL` / `[MISS]` = 必须处理：皮肤可能加载失败，或某个表面失去玻璃样式。改 `src/65-bridge.js` 的探测查询（或 `hooks.mjs` 清单），**不要**把新哈希写进 CSS。
- `WARN` = 降级：某个视觉细节失效，页面仍正常。

**安全性设计**：`apply()` 整体被 `try/catch` 包住。即使某个假设在未来版本上崩了，最坏结果是"皮肤不出现"，**绝不会让 DSH 进不去**——异常被吞掉并写进 `console.warn`，不会把插件标记为致命失败。

## 配置

| 变量 | 默认（亮 / 暗） | 作用 |
|---|---|---|
| `--tl-panel-fill` | `0.68` 起 / `0.96` 起（随玻璃倍率） | 模态面板填充，越大越实；v2.2.2 亮色公式为 `max(0.68, 0.62×玻璃倍率)`，实时渲染下再降到 56% |
| `--tl-glass-fill` | `0.05` / `0.38` | 玻璃表面填充（v2.2.2 起接近透明；实时渲染下为 0.04） |
| `--tl-glass-blur` | `12px` / `14px` | 玻璃模糊半径（v1.6.0 起全界面分组按档位使用；输入控件不加 blur） |
| `--tl-shell` | `0` | 全局表面透明度，`0` = 100% 壁纸 |
| `--tl-overlay` | `0.54` / `0.84` | 菜单/弹层遮罩（实时渲染下 0.50） |
| `--tl-accent` | `#2b74c9` | 强调色（面板内由壁纸取色覆盖） |
| `--tl-content-width` / `--tl-para-gap` / `--tl-code-size` | 排版面板决定 | v0.5.0 排版增强写入的正文宽度/段距/代码字号变量 |

持久化：壁纸选择、取景、玻璃（含 v2.2.0 实时渲染 `tianlight.glassLive`）、省电、收藏/标签/隐藏、排版、面板位置、播放/滤镜、轮播、桌宠、模块开关、语言、特效、情境、可读性等。
v0.5.0 起设置由 `settingsStore` 镜像到宿主设置文件（v2.0.1 起为 `$DSH_HOME/profiles/<profile>/tianlight/state/settings.json`，跨浏览器），本地 `localStorage` 仍是同步读缓存；
旧版本存储键在首次启动时迁移到 schema v5，原值备份在 `tianlight.backup.v5`。

推理滑杆手感：`stiffness`（170）、`damping`（25）——越大越干脆 / 越不弹。

## 目录结构

```text
lib/index.js            宿主半：路由表（素材/清单/上传/场景/网页壁纸/设置/包/缓存/转码）
lib/http-media.js       宿主半：Range / ETag / HEAD / 流式响应
lib/media-types.js      宿主半：共享 MIME、扩展名、路径包含检查
lib/host-paths.js       宿主半：assets / uploads / derived / state 路径唯一来源
lib/upload.js           宿主半：受控上传（512MB 上限、安全文件名、原子落盘）
lib/scene-project.js    宿主半：WE 场景目录发现 + 逐段路径校验
lib/scene-frame.html    沙箱适配页：加载 WebWallGL 并和父页面通信
lib/settings-store.js   宿主半：设置 JSON 权威副本（原子写、revision）
lib/bundle.js           宿主半：导入导出包（流式 tar.gz）
lib/media-cache.js      宿主半：预裁剪帧缓存
lib/transcode.js        宿主半：可选 ffmpeg 转码
lib/web-project.js      宿主半：WE 网页壁纸项目
lib/we-wallpaper/host.mjs  宿主半：WE 库发现/扫描 + scene.pkg/TEX 解码 + `/api/we-wallpaper/*` 路由（内嵌 MIT 上游）
lib/we-wallpaper/LICENSE|README.md  上游 MIT 许可与修改说明
lib/client.js           浏览器半产物：由 src/ 拼装，不要直接改（v0.6.0：896,889 字符 / 22 片段）
src/                    浏览器半源码：22 个按 region 切分的片段（新增 72-we-library）
vendor/webwallgl/       MIT 的 WebWallGL 3.0 引擎（可选，不内联进 client.js）
vendor/we-wallpaper/wcap/  可选场景动态缓存工具（Windows，Unlicense）
cordis.patch.yml        插件行插入
skin.json               皮肤管理器清单
CHANGELOG.md            更新日志（release.mjs 维护）
docs/                   发布说明、兼容性、功能清单、架构补充文档
presets/                可分享的 v0.4 / v0.5 配方 JSON
RELEASE-NOTES-v*.md    每个版本的 GitHub Release 正文（release.mjs 生成/CI 读取）
.github/workflows/      CI：main/dev/PR 静态链（Node 20+22）+ main 已发布守卫；v* tag 构建并发布 Release 附件
assets/                 壁纸与桌宠素材（随包演示素材白名单；用户数据见「用户数据存放位置」一节，不在插件目录）
tools/                  构建、审计、打包、Release 附件、快照、回滚、发布脚本
```

## 开发

改代码请改 `src/`：`lib/client.js` 是构建产物，直接改会被下次构建覆盖。

```bash
node tools/build.mjs         # 从 src/ 生成 lib/client.js（22 个片段，改完源码先跑）
node tools/build.mjs --check # 校验产物没落后（npm run check 已包含）
node tools/agent-check.mjs   # 多工作流并行时的单分片检查（构建到 diag/tmp，不碰 lib/client.js）
node tools/test.mjs          # 纯逻辑回归测试（v0.6.0：67 条 = 61 旧 + 6 WE fixture）
node tools/structure.mjs --strict # 结构审计：region 顺序、apply() 顺序、模块注册
node tools/audit.mjs         # 静态审计：变量/监听器/定时器/Hook 顺序
node tools/check-css.mjs     # 样式结构检查（含 v0.5.0 CSS 块作用域）
node tools/verify.mjs        # 路由、封装、清单、能力块契约断言
node tools/i18n-audit.mjs    # zh/en 字典完整性：缺 key / 仅一种语言 / en 混中文即红（npm run check 已包含）
node tools/upgrade-check.mjs # DSH 兼容性自检：模块/契约/桥接钩子（见上一节）
node tools/hook-scan.mjs     # 桥接钩子扫描（--dsh 指定任意版本；--self-check 校验桥接同步）
node tools/pack.mjs          # 生成可安装目录（含随包演示素材；--code-only 为纯代码包）
node tools/release-artifacts.mjs # 从 pack 产物生成 4 个 Release 附件（2 个 tgz / SHA256SUMS.txt / build-manifest.json）
node tools/snapshot.mjs      # 存快照（lib 产物 + 宿主模块 + src/）
node tools/restore.mjs       # 从 backup/ 回滚到最近快照（含 src/ 与宿主模块）
node tools/release.mjs       # 发布：版本 + RELEASE-NOTES + 静态链 + 快照 + CHANGELOG + commit + tag + 本地产物（见下）
```

`npm run check` = `build --check + test + structure --strict + audit + check-css + verify + i18n-audit`（CI 在 Node 20 与 22 上跑同一条链，无依赖安装）。
**发布规则（详见 [PUBLISH.md](PUBLISH.md)）**：已发布的 tag **永不移动/重打**（发现问题发新补丁版本）；开发在 `dev` 分支，`main` 只含已发布代码（CI 校验 main HEAD 必须正好是 `v<版本>` tag）。发布用：

```bash
# 预发布：在 dev 分支，版本号带 -rc.N
node tools/release.mjs --version 2.0.1-rc.1 --note-file notes.md
# 正式版：把 dev 合入 main 后，在 main 分支
node tools/release.mjs patch --note-file notes.md
# 只预览计划（不写/不跑/不提交）
node tools/release.mjs --dry-run --version 2.0.1-rc.2 --note "…"
```

工具要求 git 工作树干净、目标 tag 本地/远端都不存在、有 git 身份；检查失败即中止（不提交不 tag）；只做一次只读的 `git ls-remote` tag 检查（`--offline` 可跳过），push 需手动：**先推分支、再推 tag**（CI 会校验 tag 可追溯到该分支）。
发布完成后本地会生成与 CI 同款的 `dist/release/` 4 个附件并打印 sha256；`backup/` 快照不会进入提交（gitignored），发布工具也不写用户数据目录。

## 许可与素材

- 代码：MIT（见 `LICENSE`）
- **第三方**：v0.6.0 内嵌 dsh-we-wallpaper host half（MIT，v0.4.0 @ `61ccaa2`）、wcap（Unlicense）、
  RePKG（MIT，DXT 解码实现依据）、WebWallGL（MIT）；组件、版本、归属与许可全文见
  [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md)
- **仓库完整版附带默认演示素材**：`assets/bg-4k.mp4`、`assets/cat.png`（约 17MB）；`assets/uploads/`、`state/`、`assets/derived/`（旧版用户数据位置）与其它自加素材不提交；v2.0.1 起用户数据在 DSH profile 目录，根本不在仓库里。替换或再分发前请确认你有使用权，缺失时以渐变兜底
- 桌宠形象与视频版权归各自权利方；如果只想要轻量代码仓库，删除这两个文件即可

## 已知取舍

- 暗色主题下清除侧栏内部的悬停/选中底色，用于消灭一块无法溯源的纯黑区域
- 设置面板不做实时背景模糊：全屏视频上叠两层 `backdrop-filter` 会明显掉帧
- 壁纸取色对跨域图片会被浏览器阻止（画布污染），此时保持默认配色；面板取色只在打开时采样一次
- 实测 FPS 每 1.8s 更新一次并固定单行，数字变化不会把面板撑高
- 特效/氛围/点击特效共用一个总开关和一条低功耗冻结路径，不做全屏 60Hz canvas；总开关默认开，具体视差/点击/氛围默认关，需在 ⑧ 手动开启
- 系统音频回环、ffmpeg 转码、网页壁纸、Wallpaper Engine 场景都是可选能力，不支持时降级而不是报错
- A2 Now Playing 只读 MediaSession 元数据；v0.5.1 起系统音频回环激活时用真实电平（~10Hz）驱动节拍点，回环关闭时回到装饰性脉冲（不是音频分析仪）；A3 网页壁纸暂停/省电时卸载 iframe，重挂载会丢项目内部状态
- A4 动态分辨率依赖 `name.1080/1440/4k` 文件名约定；A5 预裁剪缓存是 best-effort、可清空；C3 降档采样较粗（约 2s，静态帧后 60s 再探测）
- 面板扩展分区只在「高级」视图显示（pick 视图 CSS 隐藏，保持精简）；D2 导入包里的设置写入宿主后刷新页面统一生效
- **C4 天气联动（v0.5.1）默认关**：关闭时**零网络请求**；开启且定位后只请求 Open-Meteo 公开接口（免 API key、无账号、无遥测，只发送城市名或坐标），无 SLA、失败静默保留上次观测；「使用当前位置」只在点击时触发 geolocation，绝不自动弹权限；与 C1 时段自适应同时开启时最后写入者为准（建议二选一）
- **设置数据安全（v0.5.2）**：`tianlight.backup.host` 是本地键、不参与宿主同步（每台机器独立），256KB 上限；「恢复宿主导入前备份」只在存在备份时可用，且备份只覆盖「宿主导入前」的状态——更早版本已丢失的数据无法自动找回
- **快捷选择（v0.5.3）**：pick 视图只做「看缩略图、点一下切换」；上传/URL/WE/GLSL 导入与参数都在「高级」。壁纸模块被关时点击卡片会提示「请先在高级开启壁纸模块」，不会静默无反应
- **C3 自适应（v0.5.3）**：默认关；只有页面可见且窗口聚焦时才采样，连续 5 次低样本且 ≥10s 才降档，降档后 5 分钟冷却，重新聚焦/用户恢复立即清除；仍可在 ⑨/⑪ 手动开启或锁定
- **整页点击无响应（v0.5.3）**：皮肤浮层已抬到产品残留 mask 之上；若仍整页点不动，按 Esc/重启 DSH 清理产品弹窗残留，再点「更多设置」
- **语言（v0.5.3）**：皮肤语言与 DSH 界面语言已解耦；「跟随 DSH」才会随宿主 locale 变化
- **WE 库（v0.6.0）**：自动检测只读本机 Steam/Wallpaper Engine，不联网；场景首次解包 78–1449ms、之后缓存 23ms；场景动态缓存 Windows-only（非 Windows/缺 wcap → 503 可读，静态高清仍可用）；未装 WE 时显示空态、不生成假条目；旧宿主只有客户端时 WE 库不可用（提示重启/更新）；运行状态与缓存写入插件 gitignored `state/`
- **i18n-audit 边界（v0.5.2）**：只审计静态字面量 key 与已知动态家族（`ctx.`/`lang.`/`fx.`）；新增代码若用运行时拼接需改成字面量才会被审计。zh 纯 ASCII 英文检测只报告（品牌/技术白名单除外），不阻塞
- **布局自检边界（v0.5.2）**：4 视口 + Desktop 标题栏的类断言覆盖「可展开/重叠/裁切/横向溢出」，不代替用户真实环境；若仍看到具体位置问题，请提供截图 + 分区名
