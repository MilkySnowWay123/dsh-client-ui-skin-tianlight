# 壁纸面板 UI 审计（v2.7.0 改造前）

| 项 | 值 |
|---|---|
| 仓库 | `D:\DeepSeek Harness(2)\github-upload` |
| 基线 | `bf1bac1` = tag `v2.6.0`，`main` |
| 审计对象 | `src/70b-wallpaper-sidebar-panel.js`（3958 行，整文件）；面板 CSS：`src/20b-stylesheet-shell.js`、`src/70-sidebar.js`（补丁 CSS）；i18n：`src/70-sidebar.js` 的 `registerTl5Strings` + `src/13-i18n.js`；需求：`docs/WALLPAPER-UI.md`、`docs/ACCEPTANCE-v2.6.0.md` |
| 只读声明 | 除本文件外未修改任何文件；本文件是唯一写入。行号全部对应 `bf1bac1`。 |
| 工作区提示 | 审计期间并行任务在改 `src/10-constants.js`、`src/12-schema.js`、`src/58-legibility.js`、`lib/client.js`、`presets/tianlight-default.json`、`tools/test.mjs`；本审计涉及的面板文件（`70b`/`20b`/`70-sidebar`）未被改。应用补丁前请用 `git show bf1bac1:src/70b-wallpaper-sidebar-panel.js` 复核行号。 |
| 证据边界 | “待 lab 实测”的数字表示需用 `tools/panel-lab.mjs`（并行任务交付）核实；代码/CSS 行、被调用的宿主路由、i18n 键是确定性证据。 |

> **先更正一个前提**：面板 CSS **不在** `src/20d-stylesheet-hub.js`。20d 是角色中枢（hub）的样式，grep `.tl-wall` 为 0 条。真实落点是：
> - `src/20b-stylesheet-shell.js:131-887`：`[data-tl-wall]` 壳、`.tl-wall-*` 基础规则；焦点环 `:1286-1295`；
> - `src/70-sidebar.js:760-1030`：v0.5.0/v0.5.3/v0.6 的面板补丁 CSS（`registerTl5Css`，构建顺序在 20b 之后，同特异性时**覆盖 20b**）；
> - `src/20-stylesheet.js` 提供 `--tl-*` token；`src/20c-stylesheet-glass.js` 只提供玻璃深度规则（`[data-tl-wall]` 被纳入 `:is(...)`）。
> 改错文件 = 规则被覆盖或完全不生效。

---

## 0. 结论摘要

- 现有结构是 **两视图（pick/advanced）+ 四来源筛选（all/local/we/engine）+ 两 composer（url/shader）**，另有「①来源」卡片、②清单、③取景、④外观、⑤自动/性能、⑥保存/分享、⑦ 起的八个扩展分区（桌宠/工程/特效/情境/音频/引擎/可读性/a11y）。v0.5.2/0.5.3/0.6 的防回退处理（静默重试、关闭即卸载、active 乐观回滚、共享取色、语言重渲染）质量较高，**不建议重写**。
- **P0 三项**：(1) 默认 pick 视图不显示“当前壁纸/画质”，与 `docs/WALLPAPER-UI.md:69`、`:151` 验收冲突；(2) pick 卡片仍挂 4 个管理按钮（隐/★/☀/☾），与 `:147` 冲突，遮挡缩略图、增加 4 个 Tab 停靠点，且「隐」在 pick 是**单向门**（没有“显示隐藏”恢复入口）；(3) 上传/导入包入口是 `<label>` 包 `display:none` 的 file input，**键盘不可达**，且 pick 空库文案让用户点一个不存在的“上传壁纸”按钮。
- 性能确定项：本地/上传/扩展目录的**图片缩略图缺 `loading="lazy"`**，直接解码原图（含 4K）；**长清单全量渲染、无分页/虚拟化**（WE 库可达数百/上千条），每个 keystroke 全量重算+排序；播放中 1.8s 的 mediaInfo 更新会重渲染整块面板；非拖拽 pointermove 每次强制 `getBoundingClientRect` + 写 3 个 CSS 变量。均可小 diff 先解大头。
- 状态/a11y 缺口：高级视图卡片应用失败完全静默；「返回快捷选择」不清筛选（幽灵筛选）；URL 探测中关闭面板仍会切壁纸；来源 chips 无 `aria-pressed`（只靠颜色）。
- 数据安全：不需要动设置 key、`_wallpapers` item 形状、上传/WE roots 协议、默认壁纸解析或任何宿主代码；不需要新依赖。P0+P1 全部限定在 `src/70b-wallpaper-sidebar-panel.js`、`src/70-sidebar.js`（必要时 `src/20b-stylesheet-shell.js`）。

---

## 1. 当前结构图

### 1.1 代码/CSS/词典落点

| 文件 | 作用 | 关键锚点 |
|---|---|---|
| `src/70b-wallpaper-sidebar-panel.js` | `WallpaperPanel` 组件 + 宿主/拖拽/开合壳 | 组件 91-3564；状态 95-285；请求 163-185/355-383；壳 3566-3956 |
| `src/20b-stylesheet-shell.js` | 面板基础 CSS | 壳 131-199；桌面标题栏避让 222-242；scrim 254-268；inner 269-277；head/view 294-322；pick 隐藏 323-341；sticky 501-512；grid/card/thumb 554-607；卡片悬浮按钮 633-710；summary 846-856；focus-visible 1286-1295 |
| `src/70-sidebar.js` | 面板补丁 CSS + `lib.*` 词典 + 最近使用/分享/包工具 | CSS 760-1030；zh 词典 15-383；en 词典 384-753；`PANEL_LIST_RETRY_MS` 1038；分享/包 1043-1147；`installWallpaperSidebar` 1149 |
| `src/13-i18n.js` | 基础词典（含 2 个面板用 engine 文案） | `lib.engine.unreachable(Short)` 105-106（zh）/175-176（en） |
| `src/11-platform.js` | `registerTl5Css`；`tl5PanelSections` 注册表；共享取色/最近使用/上传校验 | CSS 687；sections 664-683；`tl5SampleWallpaperPalette` 156+；`tl5RememberRecent` 104-113 |
| `src/30-wallpaper.js` | 来源定义、URL 探测、取帧、清单、轮播、默认选择 | `PROVIDERS` 181-193；`probeUrlKind` 902-949；`SHADER_PRESETS` 1135；`sampleVideoFrames` 2297-2383；`listWallpapers` 2385-2394；`readWallpaperChoice` 397-419；`resolveVideoSource` 18-34；轮播 955-1010、2439-2460 |
| `lib/routes/wallpaper.js` | 宿主 `/_wallpapers`、`/_we-roots`、`ext/` | 清单 152-170；本地/上传 57-83；外部根 36-55 |
| `lib/we-wallpaper/host.mjs` | WE 库自动检测 → `_wallpapers` items | `listWeSkinItems` 2989-3035；扫描缓存 2233-2269 |
| `src/95-a11y.js` | 浮层栈：role=dialog/aria-modal/焦点陷阱/焦点返回/Alt+W | 186-353、409-425 |
| `docs/WALLPAPER-UI.md` | 面板 IA/功能/验收（**本审计的需求依据**） | IA 9-15；功能表 22-69；验收 127-163 |
| `docs/ACCEPTANCE-v2.6.0.md` | v2.6.0 对比度验收；面板像素只作参考 | §6.3 351-355；panel 抓图 114-132 |

### 1.2 视图与选择模型

| 状态 | 取值 | 作用 | 锚点 |
|---|---|---|---|
| `view` | `pick`（默认）/`advanced` | pick = 选壁纸；advanced = ①–⑥ + 扩展分区调整 | 118、1634-1892 |
| `sourceTab` | `all`/`local`/`we`/`engine` | 只过滤清单：全部 / 本地+上传 / 旧版 WE 目录 / WE 自动库 | 113、1251-1258、1337-1343 |
| `composer` | `none`/`url`/`shader` | 把 ② 的清单区替换成 URL 编辑器或 GLSL 编辑器 | 114、2072-2074、2533-2757 |
| `listState` | `loading`/`ready`/`error` | 首次 `_wallpapers` + 1 次静默重试后报错 | 143-149、350-383 |
| `engine` | 对象/`null` | `_engines` 探测结果（webwallgl/upload/stale/unreachable/WE 状态） | 161-187 |
| 其它 | shader/audio/frames/layers/rail/rotation/power/fps/library | 由各自 controller 持久化 | 见各 controller |

### 1.3 逐功能可见性矩阵（默认 pick 首屏 vs 高级）

| 功能 | 默认 pick 首屏 | 高级 | 代码锚点 |
|---|---|---|---|
| 标题 / “更多设置”（进高级）/ × 关闭 | ✅ 标题 + 更多设置 + × | ✅ 标题 + 视图切换 + × | 1640-1701；CSS 70-sidebar:893-895（pick 隐藏视图切换） |
| 播放状态 + 暂停/继续/重试 + 切换失败提示 | ✅ 一行 | ✅ 一行 | 1704-1723 |
| 当前壁纸名称 | ❌ **不显示** | ✅ `当前壁纸：…` | 1755-1761（仅 advanced） |
| 画质行（源分辨率/裁切/放大/FPS/时长） | ❌ **不显示** | ✅ | 1868-1874（仅 advanced） |
| 快捷来源：URL + ShaderToy 卡片 | ✅ 2 张说明卡（点击后跳高级并定位编辑器） | 快捷行不渲染；用 ① 来源卡 | 1798-1862、437-461 |
| 来源筛选 chips：全部/本地/WE/壁纸引擎（带计数） | ✅ 4 个 | 不渲染（用 ①） | 1831-1860 |
| ① 来源（本地/URL/WE/网页/GLSL 五张卡、自带壁纸说明、WE 自动检测/打开壁纸库、WE 手动路径） | CSS 隐藏（DOM 仍挂载） | ✅ 折叠，默认收起 | 1894-2043；CSS 20b:323-341 |
| ② 清单：summary + 搜索 + 排序 | ✅ summary + 搜索 + 排序（4 项） | ✅ | 2044-2076、2127-2160 |
| ② 网格 / 自动选择卡 / 使用中 | ✅ 2 列、点击即应用 | ✅ 2 列 | 2286-2463 |
| 上传 | ❌ 仅高级（空库时文案却让点它，见 A3） | ✅ | 2079-2126 |
| 收藏/隐藏/标签筛选、标签编辑 | ❌ | ✅ | 2163-2285 |
| ② URL 编辑器（类型/粘贴/应用） | ❌（快捷来源会跳到高级） | ✅（清单区被替换） | 2533-2620 |
| ② ShaderToy/GLSL 编辑器（预设/源码/速度强度色相/麦克风） | ❌（快捷来源会跳到高级） | ✅ | 2621-2757 |
| ③ 取景（比例/缩放/平移/窗口读数/静态帧/视频播放速度暂停翻转滤镜） | CSS 隐藏 | ✅ 折叠 | 2759-3014 |
| ④ 外观（玻璃/双叠加槽/侧栏是否分开/侧栏来源） | CSS 隐藏 | ✅ 折叠 | 3015-3235 |
| ⑤ 自动/性能（省电/帧率档/自动轮播：开关、顺序、间隔、只轮播收藏） | CSS 隐藏 | ✅ 折叠 | 3236-3374 |
| ⑥ 保存/分享（6 个精选配方、配方文本、分享链接、导入/导出包、恢复壁纸默认） | CSS 隐藏 | ✅ 折叠 | 3375-3549 |
| 扩展分区（⑦ 起，8 个：桌宠/工程/特效/情境/音频/引擎/可读性/a11y 帮助） | CSS 隐藏（DOM 仍挂载） | ✅ 折叠 | 3555-3557；CSS 20b:332-334 |
| 切换 toast「已切换：…」 | ✅ 1.8s 底部浮层 | ❌（仅 pick 渲染） | 3560-3562 |

> 备注：pick 视图**只有筛选/搜索/排序/网格**，没有上传、没有来源配置、没有取景/外观/轮播/配方；这些都在高级。`view` 本身是组件 state，每次开面板重新挂载即回到 pick（3824-3846 的 key）。

### 1.4 首屏堆叠顺序（pick，按 DOM）

1. `.tl-wall-head`：标题 + 更多设置 + ×（1640-1701）
2. `.tl-wall-pick-status`：状态点+文案 + 暂停/继续按钮（1704-1723）
3. `.tl-wall-guide` 里的快捷来源：URL 卡 + ShaderToy 卡（1798-1828）
4. 来源筛选 chips：全部 N / 本地 N / WE N / 壁纸引擎 N（1829-1860）
5. ② `<summary>`：壁纸清单 + 张数（2044-2047）
6. 搜索框（2127-2134）
7. 排序行：排序 + 名称/类型/最近使用/收藏优先（2135-2160）
8. 网格（自动选择卡 + 壁纸卡，2 列；2286-2463）

`data-tl-group="sources"`（①）与 `data-tl-group="advanced"`（③–⑥）及所有扩展分组在 pick 被 `display:none`（20b:323-334），但 **React 仍挂载它们**（见 A9）。

首屏高度（**BEFORE 抓图实测**，见 `screenshots/v2.7.0-before/900x650-dark-en-fixtures-pick.png`、`1024x700-light-zh-fixtures-pick.png`、`1280x900-light-zh-fixtures-pick.png`；审计读取时 lab 正在重建该目录，若最终文件名/数值有变以最终目录为准）：web 端面板 top=0，首个壁纸卡 top ≈ **315px**（三种视口一致）；即 900×650 视口下占 ~48%、1024×700 占 ~45%、1280×900 占 ~35%。sticky（head+状态+快捷来源+chips）约 180px；② 的 summary+搜索+排序约 135px，其中排序行在 320px 面板宽度下中英都换行为 2 行（“收藏优先 / Favorites first”掉到第二行）。900×650 时首屏只能看到约 1.5 行卡片（第一行 2 张完整，第二行 2 张底部被截）。Desktop 标题栏再占约 40px，比例更差。

高级视图在同一个 sticky 里换成：返回按钮行 + 状态行 + 当前壁纸 +（可选）分享配方条 + 状态提示 + 画质行 + 播放行（1731-1890），随后 ①（收起）→ ②（展开）→ ③–⑥（收起）→ 扩展分区（收起）。即高级首屏是「状态区 + 来源摘要 + 清单」；本审计查看的 BEFORE lab 预跑指标显示高级视图首个卡片 top ≈511px（pick 为 315px），高级视图可聚焦控件约 164 个（pick 约 21 个）——高级的 sticky/来源摘要更高、Tab 顺序更长（最终数字以 `screenshots/v2.7.0-before/metrics.json` 为准）。

### 1.5 请求与生命周期

| 触发 | 请求 | 代码 | 备注 |
|---|---|---|---|
| 打开面板（每次） | `GET <ASSET_BASE>/_wallpapers`（`cache:no-store`） | 355-383、30-wallpaper:2385-2394 | 首次失败 1.2s 后静默重试一次；关闭时 `alive=false` 丢弃结果 |
| 打开面板（每次） | `GET <ASSET_BASE>/_engines?api=3` | 163-185 | 记录宿主身份；失败标记 `unreachable`，不冒充旧宿主 |
| 打开面板 | 壁纸取色 `tl5SampleWallpaperPalette()` → 写 `--tl-wall-tint/--tl-accent` | 3613-3655 | 打开立即一次 + 1.5s 后一次；无轮询 |
| 点 WE chip 且 WE=0 | `GET /_we-roots` | 1845-1852、307-320 | 打开的“手动路径”编辑器在 pick 隐藏的 ① 里（A4） |
| 保存 WE 目录 | `POST /_we-roots` → 再 `GET /_wallpapers` | 321-349 | 无 busy/防连点 |
| 上传 | `POST /_upload?name=` → 再 `GET /_wallpapers` | 1194-1241 | 先清空 `input.value` 以支持同名重选（1198） |
| URL 应用 | `probeUrlKind`（Image 6s / video metadata 5s）→ `wallpaperController.apply` | 971-1019、30-wallpaper:902-949 | 无取消/卸载守卫（S3） |
| GLSL 应用 | 先 `shaderController.save` 再 `wallpaperController.apply` | 1020-1039 | 先写设置后切换（S7） |
| 取帧 | `sampleVideoFrames(url, 6)`（8s 超时） | 1061-1083、30-wallpaper:2297-2383 | 无卸载守卫，但仅更新隐藏状态 |
| 导出包 | `<a href="/_bundle" download>` | 860-881 | 浏览器直接流式下载 |
| 导入包 | XHR `POST /_import`（带进度）→ `GET /_wallpapers` + `_engines` 重探测 | 882-970 | 有 busy/进度/确认两次点击 |
| 卡片应用 | `pickCard` → `wallpaperController.apply` | 384-429 | 乐观高亮，抛错回滚；pick 有 toast，高级无反馈 |
| 关闭 | `root.render(null)`、停取色、停音频、注销浮层 | 3866-3905 | 审计要求关闭必须卸载（tools/audit.mjs:912-921） |

---

## 2. 具体问题清单

级别：**P0** = v2.7.0 必须修；**P1** = 本轮建议修；**P2** = 可排后/需先量。

### (a) 首屏堆叠 / 信息架构

| ID | 级别 | 位置 | 证据 / 现象 | 影响 |
|---|---|---|---|---|
| A1 | P0 | `70b:1704-1723`、`1755-1761`、`1868-1874` | pick 只渲染状态+播放按钮；`tl-wall-current` 与画质行都在 `view === "advanced"` 下。需求 `WALLPAPER-UI.md:69`“顶部保留状态/当前/画质”、`:151` 同义。BEFORE 抓图直接可见：`screenshots/v2.7.0-before/*-fixtures-pick.png` 只有 Playing/暂停，`*-advanced.png` 才有 “Current wallpaper: … / Quality: …”。 | 默认视图不知道现在用的是哪张（远程 URL、轮播、或被排序挤出可视区的卡都没有名字）；不满足验收。 |
| A2 | P0 | `70b:2392-2441`；隐藏筛选 `2163-2229`；CSS 注释 `20b:335-338` | pick 卡片仍渲染 隐/★/☀/☾ 四个 22px 悬浮按钮（BEFORE 抓图可见卡角 “H/★/☀/☾”）；`显示隐藏` 开关只在高级 `2163-2229` 渲染。文档 `WALLPAPER-UI.md:147` 明确“简单视图不显示收藏/标签/隐藏管理”。CSS 注释声称 filter row 保留“显示隐藏 N”恢复入口，与实现矛盾。 | 缩略图被 4 个按钮遮挡；每卡 5 个 Tab 停靠点；在 pick 点“隐”该卡消失且默认视图无法恢复（单向门）。 |
| A3 | P1 | `70b:2079-2126`、`2498-2532`；i18n `70-sidebar:248-249/617-618` | pick 空库时的文案 `lib.empty.all/local` 让用户“点下方「上传壁纸」”，但上传行仅 `view === "advanced"`；pick 空态没有上传入口。`WALLPAPER-UI.md:150`“没有壁纸时给出上传入口”。另：全部被隐藏时 `filtersActive === false`，会落到“还没有壁纸”空态，pick 也无恢复入口。 | 空库/全隐藏是死路，文案指向不存在的按钮。 |
| A4 | P1 | `70b:1981-1999`、`1845-1852`、`307-320`；CSS `20b:325-328` | `打开壁纸库`、WE 检测计数、WE 手动路径都在 ①；① 在 pick 被 CSS 隐藏。pick 只有 WE/壁纸引擎 chips；点 WE 且计数 0 会 `openWe()` 把编辑器打开在隐藏的 ① 内，无可见反馈。`WALLPAPER-UI.md:146` 要求 WE 配置在清单顶部。 | 默认视图无法进入 WE 设置；用户只能猜“高级 → ①”。 |
| A5 | P1 | `70b:1670-1683` 对照 `1737-1741` | 视图切换回 pick 时清 query/favorites/tag/showHidden/composer；「返回快捷选择」按钮只 setView+composer+pickError，不清筛选。 | 在高级开过“只收藏/标签/显示隐藏”后返回，pick 清单被看不见的筛选裁掉，看起来像丢数据。 |
| A6 | P2 | `70b:1831-1837` | 同时常显 `WE`（旧 `ext/` 目录+场景）与 `壁纸引擎`（v0.6.0 自动库）两个近似来源；文档只描述 全部/本地/WE（`WALLPAPER-UI.md:144`）。 | 命名/心智负担；两者都 0 时意义不明（建议 `weCount===0` 时隐藏 WE chip，或标注“旧目录”）。 |
| A7 | P2 | `70b:1657-1688` 对照 `1731-1745`；CSS `70-sidebar:893-895` | 高级同时有视图切换和“返回快捷选择”两个返回入口；pick 隐藏视图切换；入口文案“更多设置” vs 文档“高级”（`WALLPAPER-UI.md:66`）。 | 小的一致性/可发现性缺口。 |
| A8 | P2 | `70b:2047`、`1589-1599` | composer 模式下 ② 的标题仍是“壁纸清单”，summary 值变成“粘贴地址/GLSL”。 | 语义混杂；可把 summary 标题按 composer 切换。 |
| A9 | P2 | `70b:3555-3557`；CSS `20b:332-334`；定时器例 `31-engine-extra:922`、`35-context:1519` | 扩展分区（⑦ 起）在 pick 仅 `display:none`，组件仍挂载并跑各自订阅/2s 轮询；与 `unmountPanel` 注释（`70b:3851-3853`）“关面板才停”不完全一致。 | 默认选壁纸期间有少量隐藏轮询/渲染；单次开销小，**不建议 v2.7.0 动**（会改 DOM 契约与已有证据）。 |

### (b) 性能

| ID | 级别 | 位置 | 证据 / 现象 | 影响 / 处置方向 |
|---|---|---|---|---|
| P1 | P1 | `70b:2363-2367` | 图片兜底分支只有 `src/alt`，**没有 `loading="lazy"`/`decoding="async"`**；preview 分支有 lazy（2329-2334），scene/web 分支也有（2340-2347）。本地/上传/外部目录 item 没有 `preview`（宿主 `wallpaper.js:70-83`、`36-55`；`transcode.js:382-388` 的 derived 也没有），只能直接解码原图。 | 4K/8K 图片在缩略图网格里按原图解码；打开面板/滚动时网络与解码峰值高。加两个属性即可（P1-4）。 |
| P2 | P1 | `70b:2348-2362` | 所有无 preview 的视频卡都创建 `<video preload="metadata" src="url#t=0.1">`；每卡一次 metadata/seek，多个解码器同时存在。 | 多视频/WE 视频库时首屏解码与内存压力大；建议先量（lab `videoStats`），再决定是否 IntersectionObserver 懒挂载（P2-4）。 |
| P3 | P1 | `70b:2308`、`1242-1318`、`1296-1317`、`2132-2133` | 全量 `sortedItems.map` 无分页/虚拟化；每 render 做 8+ 遍 filter/计数 + 每比较器内重复 `displayNameOf`（regex）与 `localeCompare("zh")`；搜索每个 keystroke 触发整链（无 debounce/useMemo）。宿主 `_wallpapers` 一次返回全部（`wallpaper.js:152-170`，WE `listWeSkinItems` 无截断）。 | WE 库几百/上千条时首开与搜索会卡顿；建议客户端“先渲染 N 条 + 显示更多”（P2-2）与搜索 debounce（P2-1）。 |
| P4 | P1 | `70b:215-252` | mediaInfo 观察器每 1.8s `setMediaInfo(新对象)` → 整个组件（含全量卡片、排序）重渲染；组件内无 `React.memo/useMemo`。 | 播放中持续全量 reconcile；先由 lab 量（长任务/开面板后 10s 的 Layout/Style 计数），再决定是否把画质行拆成子组件（P2-3，避免大改）。 |
| P5 | P2 | `70b:3699-3713`、`3758-3762` | 非拖拽状态的 `pointermove`（document capture）每次都 `host.getBoundingClientRect()` 并写 3 个 CSS 变量，触发强制布局+渐变重绘。 | 面板悬停/滚动时浪费；用 rAF 合并到每帧一次（P2-5）。 |
| P6 | P2 | `70b:163-185`、`355-383`、`2114-2117` | 每次打开都重新请求 `_engines` + `_wallpapers`；重探测按钮无 busy，可连点触发多个请求。 | 本地 host 成本低，但空开面板也有 2 个请求；不建议加全局缓存（新鲜度风险），只给重探测加禁用（P2-6）。 |
| P7 | P2 | `70b:2335-2337`、`2359-2361`、`2340-2347` | 缩略图 `onError` 仅 `display:none`，留空框无占位/重试；scene/web 无 preview 时渲染 `<img src="">`。 | 观感差；给占位 tile（P2-7，CSS+几行）。 |
| P8 | P2 | `70b:408-429`、`3560-3562` | 应用卡片 = `setActive` + `setActiveChoice` + `rememberWallpaper`（setRecentUrls）→ 整面板重渲染（含全量卡片）；toast 状态 1.8s 后再触发一次整树渲染；无 `React.memo/useCallback`。 | “apply 冗余重绘”目前是 N 卡片级的 diff（不是重复 apply 请求）；先用 lab 量 apply 期间 `perfDelta.LayoutCount/RecalcStyleCount`，再决定是否把 toast/grid 拆出去（P2-3/P2-18）。 |

### (c) 状态（loading / empty / error / applying / busy / retry）

| ID | 级别 | 位置 | 证据 / 现象 | 影响 |
|---|---|---|---|---|
| S1 | P1 | `70b:408-429`、`1721`、`3560-3562` | `pickCard` 失败只 `setPickError`；`pickError`/toast 都只在 pick 渲染。高级视图点卡片若 controller 为 null 或场景抛错，**无任何提示**。 | 高级视图点击看起来“没反应”，错误被吞。 |
| S2 | P1 | `70b:1675-1681` 对照 `1737-1741` | 同 A5（状态本质是两条返回路径行为不一致）。 | 幽灵筛选。 |
| S3 | P1 | `70b:971-1019`（await 在 999；切壁纸在 1008） | URL 检查最长 11s；关闭面板只是卸载组件，闭包里的 `pick()` 仍会执行 `wallpaperController.apply`。 | 用户关掉面板后，几秒后画面突然切换。 |
| S4 | P2 | `70b:408-429` | 无 applying/busy 状态，无 pending 视觉；快速连点不同卡片依赖场景自身纠错。 | 慢解码设备上缺少反馈；可加 150ms `data-busy`（P2-8）。 |
| S5 | P2 | `70b:2044-2076`、`2127-2160` | loading 时只有 summary 与空网格，无 skeleton；搜索/排序在 loading 时已可交互；list 错误有 retry（好）。 | 首开观感；可加 2 个 skeleton（P2-9）。 |
| S6 | P2 | `70b:307-348`、`860-881`、`1171-1184` | `openWe/saveWe` 无 busy/防连点（WE 错误提示还在 pick 隐藏的 ① 里）；导出包 400ms 后解 busy；`assignAppearanceSlot` 在 appearance API 缺失时静默 return。 | 反馈弱/可重复提交。 |
| S7 | P2 | `70b:1020-1039` | `applyShader` 先 `shaderController.save` 再 `pick`；pick 失败时设置已改、壁纸未切。 | 配置与画面短暂不一致；把 save 移到 pick 成功后（P2-10）。 |
| S8 | P2 | `70b:344`、`962`、`1234`、`1194-1241`、`321-349` | 上传/保存 WE/导入包成功后各自 `listWallpapers().then(applyWallpaperList)`；与打开时的 load 无统一请求序号，快速连续动作时**旧响应可能覆盖新列表**；这些异步回调也没有组件 alive 守卫（晚到的 setState 在 React 18 是无害 no-op，但列表覆盖有实际影响）。 | 低概率“上传了却看不到/又消失”；建议统一 `refreshList()` + 序号（P2-17）。 |

### (d) 响应式 / 布局 / zh-en

| ID | 级别 | 位置 | 证据 / 现象 | 影响 |
|---|---|---|---|---|
| R1 | P1 | `70b:1634-1892`、`2044-2160`；CSS `20b:501-512`；BEFORE `screenshots/v2.7.0-before/*-pick.png` | 首屏在网格前有 7 行控件（§1.4）。实测首个壁纸卡 top ≈315px：900×650 占 48%、1024×700 占 45%；900×650 首屏只有 ~1.5 行卡。sticky 约 180px，其中排序行在 320px 宽下中英都换 2 行；高级视图首个卡片 top ≈511px。 | 首屏“看到壁纸”的目标被控件挤压；P0-1 若加一行需同时压缩/迁移一行（建议排序行移高级，P2-11）。 |
| R2 | P1 | `70b:1626-1633`；CSS `20b:846-856`、`457-462`；BEFORE `1280x900-light-en-fixtures-advanced.png` | 组摘要值 `max-width:120px` + ellipsis 且**无 title**；画质行也是单行省略；en `Wallpaper Engine`/`Low power auto · 30fps · rotation on` 更长，BEFORE advanced 截图中 “Quality: source 3840×2160 · current crop ≈ 3840×2160…” 已被截断。 | 英语用户看不到完整摘要/画质；加 `title`（P2-12）+ lab en 截图核对。 |
| R3 | P2 | CSS `20b:222-242` | Desktop 靠 `html[data-windows-titlebar]` 把 `[data-tl-wall]/scrim` 抬到 `--dsh-windows-titlebar-height,40px`；web 无该属性。 | 机制正确；回归风险是误删/被后续 CSS 覆盖。验证时用 lab 的 synthetic titlebar 检查 panel/scrim/handle 三者 top 一致（`panel-lab` 已支持）。 |
| R4 | P2 | `70b:3664`；CSS `20b:159-165`；注释 `70-sidebar:820` | 实际宽 320px（max 88vw）；`panelWidth()` 兜底 296；老注释仍写 296。 | 当前无功能问题，仅漂移；改宽需同步默认值。 |
| R5 | P2 | CSS `70-sidebar:946-963` | `.tl-wall-toast` 是 `position:fixed`，依赖宿主 `[data-tl-wall]` 的 transform 建立包含块；将来若去掉 transform，toast 会相对视口定位。 | 记录，不是当前缺陷。 |
| R6 | P2 | `20b:642-678` | 4 个 22×22 悬浮按钮叠在 ~140px 卡片左上/右上，视觉遮挡缩略图（与 A2 同源）。 | 与 P0-2 一起解决。 |

### (e) a11y

| ID | 级别 | 位置 | 证据 / 现象 | 影响 |
|---|---|---|---|---|
| Y1 | P0 | `70b:2083-2097`、`3474-3505`；`95-a11y:186-187` | `.tl-wall-upload` 是 `<label>`，内部 file input `style:{display:"none"}`。label 不在 `A11Y_FOCUSABLE`；input display:none 无 clientRect → Tab 陷阱和焦点序列都到不了。 | 键盘用户无法上传壁纸/导入包（而面板是 modal 焦点陷阱）。 |
| Y2 | P1 | `70b:1837-1859`、`1657-1688` | 来源 chips/视图切换的选中态只有 `data-active` 颜色；对比排序按钮已有 `aria-pressed`（2146-2155）、收藏/隐藏/标签也有（2172-2202）。 | 屏幕阅读器不知道当前筛选/视图（颜色是唯一线索）。 |
| Y3 | P1 | `20b:642-660`、`308-318`；`70-sidebar:1019-1029` | 22×22 目标 < WCAG 2.5.8 建议 24×24；视图切换 10px 字号；`tl-wall-badge-hint` 9px、tags-mini/summary 10px。 | 触屏/低视力可读性与点击精度；随 P0-2 大部分消失，其余统一到 ≥11px/24px（P2-13）。 |
| Y4 | P2 | `70b:1710`、`2387`、`1626-1633` | statusHint/badge 说明/组摘要只放在 `title`，键盘/触屏不可读。 | 提示信息不可达；加 title 同时给 sr-only 或可展开文本（P2-12）。 |
| Y5 | P2 | `70b:2588-2601`、`2256-2268`、`3121-3127`、`2026-2032` | URL 输入、标签输入、图层图片 URL、WE 目录 textarea 只有 placeholder；搜索/着色器已有 aria-label（2131/2697）。 | 表单控件命名不全；补 aria-label（P2-14，两语言）。 |
| Y6 | P2 | `70b:2124-2126`、`2612-2618`、`2889` | uploadNote/draftNote/frameStatus 是普通 `<p>`，无 `role=status`；toast 已有（3562）。 | 异步结果不被朗读；给关键行加 role=status（P2-14）。 |
| Y7 | P2（需实测） | `70b:3631-3634`；CSS `70-sidebar:933-943` | “使用中”药丸 = `color:#ffffff` + 行内 `--tl-accent`；深色模式 tint 把 accent 亮度设到 0.66（3633），亮色系壁纸（黄/青）上白字对比可能 <4.5；`ACCEPTANCE-v2.6.0.md:351-355` 明确面板像素未做逐张对表。 | 特定壁纸 × 深色下可能不可读；用 lab 在 3 张亮壁纸 × dark 下补测（Y7）。 |
| Y8 | 注意 | `95-a11y:274-353`、`70b:3573-3588` | role=dialog/aria-modal/aria-label、Tab 陷阱、Esc、焦点返回、Alt+W 已由浮层栈提供；**不要改**。新增可聚焦控件必须进入陷阱（getClientRects>0）且不新增全局监听。 | 回归护栏。 |

### (f) 数据安全 / 约束

| ID | 约束 | 证据 |
|---|---|---|
| D1 | 不改宿主路由/数据形状：`_wallpapers` item（id/kind/url/preview/bytes/we*）、`_upload`、`_we-roots`、`_bundle/_import`、`_engines` | `lib/routes/wallpaper.js:152-170`、`lib/upload.js`、`70b:293-348`、`882-970` |
| D2 | 视图排序/筛选只能用副本（`sortLibraryItems` 的 `[...list]`，1297）或 `sortedItems`；**不要原地 sort/filter `items`**——自动选择/轮播读的是原始顺序（`30-wallpaper.js:2407-2460`） | 1296-1318、30-wallpaper:2439-2460 |
| D3 | 上传 input 的 `input.value = ""`（1198）、`accept`、同名不覆盖行为必须保留；只把“隐藏方式”从 display:none 换成 sr-only | 1194-1241、lib/upload.js |
| D4 | URL/取帧/WE 识别语义不变：`probeUrlKind`、`sampleVideoFrames`、`isEngineItem/isLegacyWeItem`、`engineTypeOf`、`tianlight:open-wallpaper-library` 事件名/detail | 30-wallpaper:902-949/2297-2383；70b:1109-1153、293-306 |
| D5 | 不新增 localStorage/settings key、不改 schema；新 UI 状态只用组件 state（`view` 不持久化） | 12-schema 不涉及；118 |
| D6 | 不改默认壁纸：`assets/bg-4k.mp4`（15.94MB，勿动）、`VIDEO_CANDIDATES` 顺序、`resolveVideoSource`、`readWallpaperChoice` 的 key `tianlight.wallpaper` | 30-wallpaper:18-34、393-419 |
| D7 | 无新依赖：只用 React 18（宿主 `react-dom/client`）、DOM、CSS；分页/懒加载用原生 `IntersectionObserver`（已在产品其他片段使用）或纯 state | `10-constants.js:138`、`70b:3827` |
| D8 | 不改：关闭即卸载（`root.render(null)`）、`aria-modal`、焦点返回、浮层栈、拖拽弹簧、玻璃契约（宿主不写 filter/transform/will-change） | `70b:3824-3905`、`95-a11y:274-353`、`20c` 玻璃规则、`tools/audit.mjs:912-921`、`1221-1227` |

---

## 3. 最小风险变更计划

### 3.0 总原则

- 每个条目 = 一个可独立回滚的小提交；只碰 `src/70b-wallpaper-sidebar-panel.js`、`src/70-sidebar.js`（CSS/词典），必要时 `src/20b-stylesheet-shell.js`；**不改宿主、schema、assets、默认壁纸、测试断言**。
- 不引入 virtualization/状态库/观察器库；不重排 JSX 大结构；不改已有 `data-tl-*` 钩子（见附录 B）。
- 新 CSS 必须落在 `body[data-dsh-tianlight]` 作用域（`tools/check-css.mjs:46-79`），颜色用 token（`:287-321`，新字面量会失败）。
- 新文案必须同时加 zh/en 到 `70-sidebar.js:14-753`，并保证 `node tools/i18n-audit.mjs` 绿。
- P0 三项互不依赖，建议先落 P0-2 → P0-1 → P0-3（先减噪再补信息，最后无阻碍入口）。

### 3.1 P0（v2.7.0 必须）

| 项 | 改哪里 | 改法/规模 | 预期效果 | 测试 | 风险/回滚 |
|---|---|---|---|---|---|
| **P0-1 当前壁纸+画质回到首屏**（A1） | `70b:1539-1545` 附近构造 `pickInfoLine`；`70b:1704-1723` 在 pick 状态行后加一行；`70-sidebar:868-886` 补 `.tl-wall-pick-info` 样式（复用 `.tl-wall-current` 的 nowrap/ellipsis） | 复用现有 `currentTitle`（1344-1362）、`qualityNote`（1367-1406）、`qualityExtra`（1539-1545），拼成 `当前壁纸：X · 画质：…` 单行（`title` 放全文）；`<p className="tl-wall-current tl-wall-pick-info" data-tl-pick-info="">`。约 +10 行 JSX + 4 行 CSS；不加新 i18n（复用 `lib.current.prefix`） | 默认视图可直接确认当前壁纸与画质/裁切（含远程 URL/轮播）；满足 `WALLPAPER-UI.md:69/151` | lab：pick 截图 × zh/en × 3 视口；断言 pick 文本包含 `lib.current.prefix` 非空，`firstWallpaperCardTop` 增量 ≤24px（约一行 10–11px 字 + gap；若同时压缩一行则要求 ≤16px）；900×650 不出现新 clippedControls/横向溢出 | 若 sticky 增高导致首屏卡数下降，先用 CSS 压缩 pick 下 quick-source 的 notes 行距/边距，或把排序行移高级（P2-11）。回滚=还原该行 |
| **P0-2 pick 卡片去管理按钮**（A2 + R6 + Y3） | `70b:2392-2441`：把这 4 个按钮包进 `view === "advanced" ? React.createElement(React.Fragment, null, 隐, ★, ☀, ☾) : null`；`2445-2460` 的标签按钮已仅高级，保持 | 约 +5/-2 行；无 CSS/i18n 改动 | pick 变成纯视觉卡片：缩略图无遮挡、每卡 Tab 停靠 5→1；「隐」不再在 pick 单向门（管理回到高级，符合 `WALLPAPER-UI.md:147`）；高级功能零变化 | lab：pick 卡内 `.tl-wall-hide/.tl-wall-fav/.tl-wall-slot` 数量=0；高级视图同数量不变；隐藏→高级“显示隐藏”恢复；点击卡片仍应用；截图对比缩略图可视面积 | 若产品坚持 pick 快速隐藏：备选=只保留“隐”，并在 pick 筛选行加 `显示隐藏 N` 恢复 chip（复用 `lib.hidden/lib.hiddenOn`，约 +12 行）。回滚=还原包裹 |
| **P0-3 上传/导入键盘可达 + 空库入口**（Y1 + A3） | (a) `70b:2091-2097`、`3498-3504`：`style:{display:"none"}` → `className:"tl-wall-file-input"`；(b) `70-sidebar:760-1030` 内加 sr-only 类与 `.tl-wall-upload:focus-within` 焦点环；(c) `70b:2079` 与 `2124` 的 `view === "advanced"` 改为 `view === "advanced"` 或 `(listState === "ready" && allCount === 0)`（两者取或）；同步空文案兜底 | 约 +8/-2 行 JS + 8 行 CSS；不加新 key（复用 `lib.upload.button`） | 键盘可聚焦 file input（label 名 + :focus-within 环）并在空库 pick 显示上传；空状态文案不再指向不存在按钮 | 键盘：Tab 序列包含 `input[type=file]`，名称=“上传壁纸”；Space/Enter 打开文件选择；空库（lab throwaway home 暂时移走 assets 媒体或 stub `_wallpapers` 返回 items:[]）出现上传行；`tools/audit.mjs`/`check-css` 绿 | sr-only 不能用 `display:none`（否则仍不可聚焦）；若焦点环与卡片重叠，调 outline-offset。回滚=还原 3 处 |

**P0 验收标准**：三项全部落地；`WALLPAPER-UI.md` 对应条目（69/147/150/151）可在 lab 截图中逐条核对；P0 前后 `panel-lab` metrics 中 `open.*Ms`/`cardCount` 无回退，`clippedControls` 不新增。

### 3.2 P1（本轮建议）

| 项 | 改哪里 | 改法/规模 | 预期效果 | 测试 |
|---|---|---|---|---|
| P1-1 高级错误反馈（S1） | `70b:1865-1874` 后加 pickError 行；`70b:3560` toast 去掉 `view !== "pick"` 限制（或仅错误行） | +6/-1 行；复用 `.tl-wall-pick-error` | 高级应用成功/失败都有文字反馈 | 关闭壁纸模块/模拟 `wallpaperController=null`，高级点卡断言错误可见；toast 在高级可见 |
| P1-2 统一返回清零（S2/A5） | 新增 `resetPickFilters()`（query/favorites/tag/showHidden/tagEditor/composer）；`70b:1675-1681` 与 `1737-1741` 都调用 | +8/-8 行 | 返回从不带幽灵筛选；显示隐藏不会被遗留 | 高级开“只收藏/隐藏/标签”→ 返回 → 断言网格全量、无不可见筛选 |
| P1-3 缩略图 lazy（P1） | `70b:2363-2367` 加 `loading:"lazy", decoding:"async"`；`2340-2347` 空 `img` 改占位 span（样式复用 `.tl-wall-thumb`） | +4/-4 行 + 2 行 CSS | 首开只解码可视区图片；4K 图不因缩略图立即全解 | lab `imageStats`：`loading` 非空计数=图片数；`transferBytes`/decoded 数下降；滚动探针 `loadedMs` 不劣化 |
| P1-4 URL 检查可取消（S3） | `applyDraft`（971-1019）加组件级 alive ref（组件顶部 `useRef(true)` + 卸载 effect 置 false），`await` 后与 `pick` 前检查；`requestFrames`（1061-1078）同样早退 | +10 行 | 关闭面板后不再偷偷切壁纸/写隐藏状态 | CDP：对非媒体 URL 点应用，检查中关闭面板，等 12s 断言 `[data-tl-scene]` 未变；重新打开无残留 busy |
| P1-5 来源 chips a11y（Y2） | `70b:1837-1859` 加 `"aria-pressed": sourceTab===value && composer==="none"`；视图切换按钮加 `aria-pressed`；筛选行容器补 `role="group"` + `aria-label` | +5 行 | 屏幕阅读器可读当前来源/视图 | axe/手工：按钮 aria-pressed 与 data-active 同步；键盘切换后朗读状态 |
| P1-6 R1 首屏压缩（依赖 P0-1 实测） | 若 900×650 `firstWallpaperCardTop` 超过视口 45%：把排序行（`70b:2135-2160`）移入高级（`view === "advanced"`）；或在 pick 下把快捷来源 notes 用 CSS 收成 1 行（`70-sidebar` 新规则） | +2 行包裹 或 3 行 CSS | 900×650 首屏省出约 24–50px（半行到一行卡）；pick 更“选图优先” | lab `sticky.height`/`firstWallpaperCardTop`/可见卡数前后对比；搜索仍可用 |

### 3.3 P2（排后/需先量）

| 项 | 要点 | 触发条件 |
|---|---|---|
| P2-1 搜索防抖/名字缓存 | 输入保持即时，120ms debounce 进 `query`；name map 在 `items` 变化时算一次（避免 comparator 内 regex） | P3 实测输入延迟 >100ms 时 |
| P2-2 长清单“显示更多” | `renderCap=60`，`sortedItems.slice(0,cap)`，筛选/来源/view 变化时重置；按钮用新 key（zh/en 各 1 个） | WE/本地条目 >100（需 lab 扩 fixture 或合成 `_wallpapers`） |
| P2-3 媒体信息重渲染 | 把画质行拆成订阅 `mediaInfo` 的小子组件，或只在 fps/jitter 变化时 diff 后更新 DOM；**不重写面板** | lab 记录播放中 10s 的 Layout/Recalc 抖动明显时 |
| P2-4 视频缩略图懒挂载 | IntersectionObserver 为进入视口附近的卡设置 `src`；未进入显示占位 | lab `videoStats` 显示同时存在 >8 个 decoder/首开慢时 |
| P2-5 updateGlow rAF | `updateGlow` 内合并到每帧一次（保存最后坐标）；无需新增全局监听 | 长清单悬停/滚动时 frame 掉 |
| P2-6 重探测 busy | `engineProbe` 按钮点击后置 disabled/文案，完成后恢复 | 小修 |
| P2-7 缩略图失败占位 | onError 改为显示类型/名称占位；scene/web 空 img 改 span | 小修，随 P1-3 一起 |
| P2-8 applying 忙态 | `pickCard` 加 150ms `data-busy` 视觉（不阻塞），失败已有回滚 | 可选 |
| P2-9 loading skeleton | pick 网格 2–3 个 skeleton 卡（CSS 动画受 reduced-motion/低电量约束） | 可选 |
| P2-10 shader 保存顺序 | pick 成功后再 `shaderController.save`，失败保持原设置 | 小修 |
| P2-11 排序行去留 | 若产品接受“pick=纯浏览”，把排序移高级；否则保留但减 padding | 与 P1-6 一起决策 |
| P2-12 EN 摘要/提示 | `groupSummary` 的 value 加 `title`；statusHint/badge 说明加 sr-only 副本 | 小修 |
| P2-13 尺寸统一 | 卡片悬浮按钮 22→24（或随 P0-2 移除）、视图切换 10→11px、badge 9→10px；保持目标 ≥24 | 视觉验收时 |
| P2-14 表单/异步 a11y | URL/标签/图层/WE 输入补 aria-label；uploadNote/draftNote/frameStatus 加 role=status | 小修 |
| P2-15 文案/文档漂移 | 更新 `WALLPAPER-UI.md`（WE/壁纸引擎、pick 是否上传/管理）、20b 注释、70-sidebar 296px 注释 | 发版文档 |
| P2-16 隐藏分区 perf | 仅记录：pick 下扩展分区已挂载。若要“真懒挂载”，需同时改 smoke 证据（`[data-tl-group=legibility]` 在 pick 的 DOM 存在性），**不建议 v2.7.0 做** | — |
| P2-17 刷新合并 | 组件内 `refreshSeqRef`；`refreshList()` 取序号，只有最新序号可 `applyWallpaperList`；上传/保存 WE/导入改用之（约 +10 行） | 出现“刷新后列表回退”或并发操作场景 |
| P2-18 apply 重绘 | 先在 lab 量 apply 期间 `perfDelta`；若确有必要，把 toast 状态上移到面板壳（不进 WallpaperPanel），或对卡片列表做 `React.memo` + `useCallback`（约 20–30 行，需单独 review） | 仅在数字证明问题时做，不默认纳入 v2.7.0 |

### 3.4 明确不要改（红线）

- ❌ 不要改宿主：`lib/**`、`lib/routes/wallpaper.js`、`_wallpapers` item 形状、`_upload/_we-roots/_bundle/_import` 协议。
- ❌ 不要改默认壁纸：`assets/bg-4k.mp4`、`VIDEO_CANDIDATES` 顺序、`resolveVideoSource`、`readWallpaperChoice` 的 key/默认。
- ❌ 不要改 schema/settings key、不要新增持久化 key（`view` 只做组件 state）；不做隐藏迁移，不写迁移标记。
- ❌ 不要改关闭即卸载、`role=dialog/aria-modal`、Tab 陷阱、Esc、焦点返回、Alt+W（`95-a11y` + `tools/audit.mjs:912-921/1221-1227`）。
- ❌ 不要改拖拽/弹簧/取色节拍/玻璃契约（`[data-tl-wall]` 不写 filter/transform/will-change；transform 由拖拽代码独占）。
- ❌ 不要移除/改名 smoke 依赖：`[data-tl-wall-handle]`、`[data-tl-more-settings]`、`[data-tl-view]`、`[data-tl-group]`、`[data-tl-wall-list]`、`[data-tl-wall-card]`、`[data-tl-url]`、`[data-tl-kind]`、`[data-tl-in-use]`、`[data-tl-auto-card]`、`data-tl-we-item/type`、`[data-tl-hidden]`、`[data-tl-badge]`、`[data-tl-static-hint]`（`tools/smoke-dsh.mjs:1786-1796`、`2299-2312`；`tools/panel-lab.mjs`）。
- ❌ 不要引入依赖/虚拟列表库/state 管理库；不要改测试来“通过”。

---

## 4. Lead 可执行验证清单

### 4.1 前置与静态闸门

```powershell
cd 'D:\DeepSeek Harness(2)\github-upload'
git status --short          # 只应有本次 v2.7.0 改动 + 本审计文档；并行任务残留需先协调
node tools/build.mjs --check
node tools/test.mjs
node tools/structure.mjs --strict
node tools/deps.mjs --check
node tools/audit.mjs
node tools/check-css.mjs
node tools/verify.mjs
node tools/i18n-audit.mjs
```

> Windows 下用 `npm.cmd run check`；直接 `node` 亦可。注意 `tools/panel-lab.mjs` 会 pack/安装到临时 home，不写仓库（`--out` 除外）。运行 AFTER 前先 `node tools/build.mjs` 生成新的 `lib/client.js`。

### 4.2 BEFORE / AFTER 抓图与指标

并行任务交付 `tools/panel-lab.mjs`（默认 1280×900、1024×700、900×650；light/dark；en/zh；含 synthetic Windows-titlebar 场景）。建议命令：

```powershell
$env:ELECTRON_RUN_AS_NODE='1'
& 'D:\dsh\DeepSeek Harness.exe' --expose-internals tools/panel-lab.mjs `
  --dsh 'D:\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai' `
  --out screenshots/v2.7.0-before      # 基线 bf1bac1
# ...打补丁 / node tools/build.mjs 后...
& 'D:\dsh\DeepSeek Harness.exe' --expose-internals tools/panel-lab.mjs `
  --dsh 'D:\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai' `
  --out screenshots/v2.7.0-after
```

BEFORE 截图已生成于 `screenshots/v2.7.0-before/`（本审计的 §1.4/R1/A1/A2 引用了其中 pick/advanced/titlebar 图）；`metrics.json` 由并行 lab 任务补全后即作为数字基线。每个 AFTER 目录应有：pick 首屏（1280/1024/900 × zh/en）、advanced、titlebar 场景、apply 延迟场景、`metrics.json`、`README/notes`。

### 4.3 截图比对点（逐项打勾）

| # | 视图/视口 | 比对点 | 通过标准 |
|---|---|---|---|
| 1 | pick 1280×900 / 1024×700 / 900×650 × zh/en | 当前壁纸+画质行 | 可见、单行省略、hover title 有全文；BEFORE `firstWallpaperCardTop≈315px`，P0-1 后 ≤345px（一行 10–11px 字 + gap；若同时做 P1-6 应 ≤~300px） |
| 2 | 同上 | 卡片悬浮管理按钮（P0-2） | pick 内 0 个 `隐/★/☀/☾`；缩略图无遮挡；高级内数量与 v2.6.0 相同 |
| 3 | 同上 | 首屏控件堆叠 | `clippedControls=[]`、`textClippedControls=[]`（或只剩“known-safe”）、`horizontalOverflowPx=0`；900×650 可见卡数 ≥ BEFORE（约 3 张） |
| 4 | 同上 | panel 框 | web：`host.rect.top=0`；synthetic titlebar：top=40、scrim/handle 同基准；无横向滚动 |
| 5 | advanced × zh/en | ①–⑥ 摘要/当前/画质/播放 | 与 BEFORE 一致（P0-2 不影响高级；P1-1 只多一行错误态） |
| 6 | advanced + 断网/关模块 | 应用失败提示 | 有可见错误文案（P1-1） |
| 7 | pick 空库（throwaway home 无媒体或 stub） | 上传入口 | 出现“上传壁纸”行；键盘可达；文案不再指向不存在控件 |
| 8 | 键盘 | Tab 顺序/焦点环 | file input 可聚焦且有焦点环（P0-3）；chips aria-pressed 与 data-active 同步（P1-5） |

### 4.4 性能计数器（用 `metrics.json` 前后对比）

| 指标（panel-lab 字段） | 期望 |
|---|---|
| `open.openAttrMs / innerMs / statusMs / cardsMs / thumbMs / settledMs` | P0/P1 后不回退（允许 ±10%），P1-3 应改善 `visibleThumbsMs` |
| `imageStats.decoded / pending / inViewport` + `images[].loading` | P1-3 后未进入视口的 `img` 不再 `complete`；`loading` 属性计数=图片总数；`transferBytes`（`resources`/network 汇总）下降 |
| `images[].naturalWidth vs cssWidth` | 用于量化“原图塞进 140px 卡”（4K fixture：3840 vs ~128） |
| `videoStats.total / metadata / frameDecoded / inViewport` | P2-4 前先记录；若做懒挂载，非视口 `readyState` 应为 0 |
| `sticky.rect.height`、`firstWallpaperCardTop`、`visibleCardCount` | 900×650 下可视卡数不下降（P0-1/P1-6 平衡后） |
| `scroll.loadedMs` / `scroll.overflowPx` / `host.scrollWidth-clientWidth` | `loadedMs` 不劣化；overflow 正常；横向=0 |
| `perfDelta.LayoutCount / RecalcStyleCount / TaskDuration / JSHeapUsedSize / Nodes`（open/view/scroll 各一次） | 无新增长任务；P1-3/P2-5 后应下降或持平 |
| apply 探针 `ringMs / fileMs / photoReadyMs / stateMs / paintMs`；apply 前后 `perfDelta.LayoutCount/RecalcStyleCount` | 不劣化；无重复 apply（`before/after` 文件仅切换一次）；P8 的重绘若明显再走 P2-18 |
| close 探针 | 面板 `open:false`、`[role=dialog]` 移除、焦点回到 `[data-tl-wall-handle]`、面板节点不残留 |

建议在 `screenshots/v2.7.0-after/README.md` 贴一张 BEFORE/AFTER 对照表（同一视口/语言/主题一行）。

### 4.5 功能与数据安全回归

- 上传 png/mp4：出现本地清单、同名不覆盖、`input.value` 清空可重选同文件。
- URL：`https` 页面拒绝 `http`；非媒体链接显示原因且不换壁纸；扩展名/无扩展名探测正常。
- WE：无 WE 的机器 `weCount=0/engineCount=0` 不崩；`_we-roots` GET/POST 形状不变（宿主 `node tools/test.mjs` 已覆盖）；`打开壁纸库` 事件仍被 72-we-library 接收。
- ⑥：导出/导入包、配方文本、`#tl=` 分享链接（应用/忽略/非法不写设置）、6 个精选配方、恢复壁纸默认。
- ③：视频静态帧取 6 帧/回到动态；播放速度/翻转/滤镜。④：玻璃/双槽/侧栏分开。⑤：省电/帧率/轮播（顺序/随机/间隔/收藏）。
- 默认壁纸：全新 home（无 localStorage 的 `tianlight.wallpaper`）加载后场景源仍为 `assets/bg-4k.mp4`；`assets/` 与 `presets/` 无改动（`git diff --stat` 证明）。
- 并发刷新：上传完成瞬间再触发“保存 WE 目录/导入包”，或连续两次上传；断言最终列表是最新结果、不出现“上传了又消失”（S8/P2-17）。
- 数据契约：`_wallpapers` 响应字段与 v2.6.0 逐字段一致（可在 lab CDP 里保存 response JSON 做 diff；host 未改则天然一致）。

### 4.6 a11y 回归

- `[role=dialog][aria-modal=true][aria-label]` 存在；Esc 关闭；焦点回 handle；Tab 在面板内循环。
- 键盘顺序：head（更多设置/关闭）→ 状态行播放按钮 → 快捷来源 → chips → ② summary → 搜索 → 排序 → 卡片 →（高级）上传 → 其余控件。
- file input（上传/导入）在焦点序列内、有名称、有 `:focus-within` 环。
- 来源 chips / 视图切换 `aria-pressed` 与实际选中一致；状态不是只靠颜色（chips 仍保留文案+计数）。
- `title` 型提示（状态 hint、badge、组摘要）有 sr-only/可展开替代（P2-12 后）。
- 对比度抽测：3 张亮壁纸 × dark 下的 `使用中` 药丸与 `隐` 激活态（Y7），记录数值；不达标再改 token/描边（不新增字面色）。

### 4.7 工具/契约闸门（每次提交）

- `tools/audit.mjs`：监听器/定时器平衡、关闭必须卸载、a11y aria-modal 断言。
- `tools/check-css.mjs`：新规则必须在 `body[data-dsh-tianlight]` 下；新组件颜色不得用字面量（用 `--tl-*`）。
- `tools/structure.mjs --strict`：`#region wallpaper sidebar` 不移动、不越区。
- `tools/smoke-dsh.mjs` 的面板访问路径：`[data-tl-more-settings]` → `[data-tl-view=advanced]`、`[data-tl-group]`、`.tl-wall-summary-value`、`.tl-wall-hint` 仍存在。
- `tools/i18n-audit.mjs`：新增 key 两语言齐全、en 无 CJK。

### 4.8 最终通过标准

- P0 全绿；P1 全绿或书面说明延期原因；P2 不设硬门槛。
- 静态闸门全绿（含 i18n/deps/check-css/audit）。
- `screenshots/v2.7.0-after/` 有完整截图 + metrics + BEFORE/AFTER 对照；无新增 console error。
- 默认壁纸、上传/URL/WE 数据链路、分享/配方/包导入导出全部回归通过。
- 文档同步：`docs/WALLPAPER-UI.md` 与实际一致（尤其 pick 是否含上传/管理按钮、WE vs 壁纸引擎命名）。

---

## 5. 附录

### A. 需求追溯（`docs/WALLPAPER-UI.md` → 代码）

| 文档条目 | 要求 | 现状 | 结论 |
|---|---|---|---|
| :9-15 | 六区 IA | ①–⑥ + 扩展分区均在 | ✅（pick 只露 ②；与 :66 两视图一致） |
| :63 (#40) | 统一壁纸库（全部/本地/WE 筛选） | 4 个 chips（+engine） | ⚠️ 文档未写壁纸引擎（A6） |
| :66 (#43) | 默认「选壁纸」，右上「高级」 | pick 右上为「更多设置」；视图切换在 pick 被隐藏 | ⚠️ 文案/入口漂移（A7） |
| :69 (#46) | 顶部保留状态/当前/画质 | pick 只有状态 | ❌ A1 |
| :144 | pick 顶部 全部/本地/WE + 网址/WE 目录/GLSL 导入链接 | pick 有 URL/ShaderToy 快捷卡（会跳高级）；无 WE 目录链接 | ⚠️ A4/A7 |
| :145 | 点 WE 筛选为空自动展开配置目录 | 打开在 pick 隐藏的 ①（A4） | ❌ |
| :146 | WE 配置入口在 WE 清单顶部 | 在高级 ① | ❌ A4 |
| :147 | 简单视图不显示收藏/标签/隐藏管理 | pick 卡仍显 隐/★/☀/☾ | ❌ A2 |
| :150 | 空状态给上传入口；WE 空给配置按钮 | pick 空态无上传（A3）；WE 空有 chips/空文案 | ❌/⚠️ |
| :151 | 顶部状态/当前/画质；异常可操作 | pick 缺当前/画质（A1）；异常有播放/重试按钮（✅） | ❌/✅ |
| 功能 #34-38、#43-46 | 播放状态/看门狗/上传/轮播/两视图 | 均在，逻辑完整 | ✅ |

### B. 不可改的 DOM 契约（smoke/audit/panel-lab 依赖）

`[data-tl-wall]`、`[data-tl-wall-handle]`、`[data-tl-wall-scrim]`、`[data-tl-wall-list]`、`[data-tl-more-settings]`、`[data-tl-back-quick]`、`[data-tl-pick-status]`、`[data-tl-pick-error]`、`[data-tl-quick-source]`、`[data-tl-view]`、`[data-tl-group]`、`[data-tl-wall-card]`、`[data-tl-auto-card]`、`[data-tl-url]`、`[data-tl-kind]`、`[data-tl-we-item]`、`[data-tl-we-type]`、`[data-tl-in-use]`、`[data-tl-badge]`、`[data-tl-hidden]`、`[data-tl-static-hint]`、`.tl-wall-summary-value`、`.tl-wall-hint`、`.tl-wall-filter-chip`、`.tl-wall-name`、`.tl-font-close`、`.tl-font-title`。

### C. i18n 现状

- zh 367 键 / en 367 键，键集合完全一致（仅 `70-sidebar.js:15-383` 与 `384-753`）；另有 2 个面板用 `lib.engine.*` 在 `13-i18n.js:105-106/175-176`。
- 面板代码引用的 351 个 `lib.*` 键全部有定义；`node tools/i18n-audit.mjs` 预期绿。
- 新增文案规则：zh/en 同时加、en 不含 CJK、zh 非纯 ASCII（除品牌词）；只有新增“动态族”（如 `ctx.`）才要更新 `tools/i18n-audit.mjs` 的 `DYNAMIC_FAMILIES`，普通 key 不需要。

### D. 待 lab 实测（把估计变成数字）

| 待测 | 看 `metrics.json` |
|---|---|
| pick 首屏 sticky 高度 / 首个壁纸卡 top / 可见卡数（900×650、1024×700、1280×900） | `sticky.rect.height`、`firstWallpaperCardTop`、`visibleCardCount` |
| 4K 缩略图是否原图解码 | `images[]` 中 4K fixture 的 `naturalWidth` vs `cssWidth`、`loading`、`imageStats` |
| 视频缩略图 decoder 数/首帧 | `videoStats`、`videos[].readyState/preload` |
| 播放中面板重渲染成本 | 开面板后 10s 的 `perfDelta.LayoutCount/RecalcStyleCount`（或在 lab 加 10s 采样） |
| 悬停/滚动重绘 | 一次 2s hover 的 `perfDelta` + 帧掉记录（需 lab 小扩展） |
| Apply 延迟 | `ringMs/fileMs/photoReadyMs/paintMs` |
| Desktop 标题栏 | synthetic titlebar 场景的 `chrome.hasWindowsTitlebar/titlebarHeight`、`host.rect.top` |
| EN 截断 | `textClippedControls`、`labels.filters`、`labels.viewSwitch` |

### E. 本审计的核查方式（可复现）

- 面板全文：`read src/70b-wallpaper-sidebar-panel.js`（1-3958）。
- CSS：`grep -n '\.tl-wall' src/20b-stylesheet-shell.js`（131-887、1286-1295）；`70-sidebar.js:760-1030`；`grep -n '\.tl-wall' src/20d-stylesheet-hub.js` = 0。
- 词典：`grep -n '"lib\.' src/70-sidebar.js src/13-i18n.js`；键集合对比 367/367。
- 宿主数据：`read lib/routes/wallpaper.js`、`lib/we-wallpaper/host.mjs:2989-3035`。
- 测试契约：`tools/smoke-dsh.mjs:1786-1796/2299-2312`、`tools/audit.mjs:912-921/1221-1227`、`tools/check-css.mjs:46-79/287-321`、`tools/build.mjs:22-67`。
- 工作区状态：审计时 `git status` 显示并行任务改的 6 个文件；面板三文件与 `bf1bac1` 相同（`git diff --stat -- src/70b… src/20b… src/70-sidebar.js` 为空）。
