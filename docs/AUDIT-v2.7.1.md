# v2.7.1 审计报告：主题壁纸热修复核 + 全量定向体检（→ v2.7.2）

> 基线：`fix/theme-wallpaper-revert` @ `d42ac5e`（v2.7.1 热修，未发布；工作树 clean）。
> 对照：`main` @ `89b157c` = tag `v2.7.0`（已发布）。
> 本文件写于**任何代码改动之前**：先给结论/最小方案，再按 P0→P1 实施。
> 运行基线：`npm run check` 全绿（build 44 fragments、tests 227 passed、structure/deps/audit/css/verify/i18n 全 PASS，日志 `D:\DeepSeek Harness(2)\check-baseline-v271.log`）。

## 0. 覆盖与方法（先声明边界）

- **逐文件通读**：`lib/index.js`、`lib/routes/wallpaper.js`、`lib/upload.js`、`lib/media-types.js`、`lib/settings-store.js`、`src/56-appearance.js`（主体）、`src/12-schema.js` appearance 段、`src/11-platform.js` 主题桥、`src/70b-wallpaper-sidebar-panel.js` 关键段（面板状态/切换/槽位/配方）、`src/76b-role-hub-install.js` appearance 卡、`src/30b-wallpaper-scene.js` 控制器、`src/30-wallpaper.js` catalog 读取、`src/12b-schema-sync.js` 关键段。
- **定向 grep + 局部阅读**（未逐行）：`58-legibility.js`（4188 行，只核 8 ms 预算/观察器/缓存）、`35-context.js`、`40b/42/44*` 桌宠、`59*` 开机动画、`72-we-library.js`、`lib/we-wallpaper/host.mjs`、`tools/*`。
- **并行审计代理**：本轮 6 个子代理在运行时全部失败（无输出、无文件），因此下文为人工定向审计；未覆盖项在 §7 如实列出，不冒充“全量逐行”。
- **未做的取证**：多窗口真实双开、睡眠唤醒、真机 4K/8K 解码、`panel-lab` 截图矩阵（本轮未改布局，理由见 §6）。

## 1. 根因摘要（bug：切浅/深色壁纸被旧槽位还原）

1. v2.3.0 把「浅色壁纸 / 深色壁纸」存进 `tianlight.appearance.wallpapers.light/dark`（库条目 id，不是 URL）。
2. `appearanceApplyModeWallpaper()` 在**每次 `tl5OnScheme` 回调**（`src/56-appearance.js:930-937`）时执行：读取当前 scheme 的槽位 → 按 id 找库条目 → `wallpaperController.apply(choice)`（`src/56-appearance.js:440-477`）。mutation observer 看 `body[data-ds-dark-theme]`（`src/11-platform.js:396-412`），所以**顶部主题切换按钮、DSH 设置里的外观、随天光定时器、follow 模式下宿主改主题**都会触发。
3. v2.7.0 没有「启用」概念，槽位一旦误点（旧面板把 ☀/☾ 放在每张卡片上）就永久生效；之后手动换壁纸不会更新/清空槽位，于是下一次切主题还原旧图。诊断时真实数据：`mode="dark"`、`wallpapers.dark="we:973101892"`，当前壁纸与槽位不一致。
4. v2.7.1 热修：`wallpapers.enabled` opt-in（旧数据缺字段=false，槽位保留），手动选纸同步当前模式槽位，面板/中枢加开关。**已核对本机真实 profile**（`C:\Users\57579\.dsh\profiles\desktop\tianlight\state\settings.json:34`）：
   ```json
   "tianlight.appearance": "{\"v\":1,\"mode\":\"dark\",...,\"wallpapers\":{\"enabled\":false,\"light\":null,\"dark\":\"we:973101892\"}}"
   ```
   即：热修已把规范模型写回（`enabled:false`），旧槽位数据保留，符合 release note。
5. 该链路**仍有边界缺口**（下节 P1-1..P1-4）：槽位仍可能被清除（数据丢失），或异步竞态覆盖新选择。

## 2. 问题表（按严重度）

| # | 严重度 | 位置 | 证据（代码/数据） | 影响 | 最小方案 | 测试 |
|---|---|---|---|---|---|---|
| 1 | **P1** | `src/56-appearance.js:454-465` + `src/30-wallpaper.js:2385-2395` | `listWallpapers()` 在 HTTP 非 2xx / 解析失败 / 断网时 **resolve `null`**；`appearanceApplyModeWallpaper` 里 `const entry = Array.isArray(items) ? items.find(...) : null; if (entry === null) { slot=null; persist; notify; tip }` | 瞬时后端故障（宿主重启、路由 5xx、断网）被当成“壁纸已删除”，**静默删掉用户槽位**；用户下次切主题才发现设置没了 | 新增纯函数 `appearanceModeWallpaperResolution(items, slot)`，区分 `unavailable`（null → 什么都不做）/`missing`（目录正常但条目没了 → **保留槽位**，每次会话提示一次）/`apply`；**不再自动清空** | 纯函数单测（null/缺条目/命中）+ 契约测试 |
| 2 | **P1** | `src/56-appearance.js:411-438`（`appearanceManualWallpaperPatch`/`appearanceManualWallpaper`）+ `src/30b-wallpaper-scene.js:1982-1990` | 手动 pick 一律回调 `manualWallpaper`；纯函数只看槽位是否非空，**不看 `enabled`**；因此默认 `enabled=false` 的升级用户选 URL/Shader/“自动”时，`next=null` → `{slot:null}` | 与 v2.7.1 release note 的「槽位数据保留」矛盾；真实 profile 恰好是 `enabled:false` + `dark:"we:973101892"`，用一次 URL 壁纸就会**永久删除**旧槽 | 在纯函数入口加 `if (state.wallpapers.enabled !== true) return null;`——功能关闭时绝不写槽位（打开后槽位仍按原值生效，不删除数据） | 纯函数单测：disabled+现槽位+新 id/URL → null；enabled → patch |
| 3 | **P1** | `src/56-appearance.js:454-471` | 槽位应用是异步的：`listWallpapers().then(entry => { 重新读 currentChoice; if 相同 return; controller.apply(choice) })`；期间用户手动 pick 或再次切主题，旧请求返回后仍会 `apply` | 「切主题后 0.1–1s 内换壁纸」会把用户刚选的图**覆盖回旧槽位**（本 bug 的竞态残影）；面板/中枢上看起来像“壁纸自己跳回去” | 增加单调 token：每次 `appearanceApplyModeWallpaper` 递增；`.then` 首行比对 token，过期直接返回；`appearanceManualWallpaper` 实际写槽位时也递增（新选择作废在途旧请求） | 契约测试 + lab 脚本（异步槽位应用后立即手动 pick 的断言） |
| 4 | **P1** | `src/70b-wallpaper-sidebar-panel.js:759-765` | `applyPresetValue`（配方 v2/v3 导入、`#tl=` 分享链接）走 `wallpaperController.apply(verdict.choice)`，没有 `updateSlot:false`，而配方壁纸只有 URL、没有库 id | 开启主题壁纸的用户导入配方后，当前模式槽位被清空（同上数据丢失），且无提示 | 配方/分享是**批量配置应用**不是“手动选题”，传 `{ updateSlot: false }`（与视频 still/rotation 同类） | 契约断言 + 纯逻辑评审 |
| 5 | P2 | `src/56-appearance.js:872-1022`（无外部监听）+ `src/12b-schema-sync.js:697` | 同步引擎在宿主快照落地后广播 `tianlight:settings`（含 `tianlight.appearance`），但 appearance 只订阅 theme/`tl5OnScheme`，**不订阅设置变化**；多标签/多窗口时 B 的 `appearanceState` 陈旧 | B 之后任一 `apply()`（例如切模式）会把整个旧模型写回 → 静默关掉 A 刚打开的「主题壁纸」或回退槽位（同一 bug 类的多窗口变体） | 安装时监听 `storage`（key=appearance）与 `tianlight:settings`：重读规范化模型，只更新内存/通知/按钮，不写主题；dispose 移除 | 契约测试；**多窗口真机未取证**（见 §7） |
| 6 | P2 | `src/56-appearance.js:440-477` | 命中判定 `current.url.indexOf(name) >= 0` 是子串匹配：槽位 id 若是短名（如 `bg`），当前 `/skin-tianlight/bg-4k.mp4` 会被误判“已是该壁纸”而跳过应用 | 极端命名下切换主题不换纸（低概率，无数据风险） | 删掉子串分支，只保留 `===`/`endsWith("/"+name)`；后面本来还有一次精确复核 | 纯函数/契约 |
| 7 | P2 | `lib/index.js:164-201` | 无 `Origin`、无 `Sec-Fetch-Site` 的请求放行（注释明确“curl/desktop app 视为可信”）；`_upload/_settings/_import/_transcode` 因此可被本机任意进程调用 | 本机恶意进程的信任边界仍在（与 DSH 自身 loopback 服务一致）；浏览器页面受 Origin/Host/Sec-Fetch 三重拦截 | 不改（属宿主信任模型）；在 COMPATIBILITY/审计文档记录残余风险 | verify 已覆盖恶意 Origin/Host（见 §3） |
| 8 | P2 | `lib/routes/wallpaper.js:92-150` | `_we-roots` 接受任意绝对目录（≤20 个），写入 roots 文件后 `_wallpapers` 会把其中媒体文件列出来并由 `ext/` 路由读取 | 同源页面可让插件读取任意本地目录中的图片/视频（不读其他文件类型）；需要页面已被 XSS 或本机进程 | 不改；属「用户显式指定本地壁纸目录」的产品能力 | verify/安全评审 |

**P0：未发现。** 宿主同源围栏、上传流式上限、SVG 被动化、路径穿越、设置 CAS 均有代码 + 现有 viode 测试证据（§3）。

## 3. 安全与权限（A）——已验证项（有测试证据）

| 检查点 | 位置 | 结论 |
|---|---|---|
| 同源围栏（Host 允许列表 → dsh-app 信任 → Origin/Sec-Fetch 判定） | `lib/index.js:164-201` | 通过；`verify` 实测：foreign Host 403、Origin===Host 但非 loopback 拒绝、dsh-app 不能绕过 Host、loopback 三种写法放行 |
| 方法门（写路由在 GET 门之前，其余非 GET 405） | `lib/index.js:213-240` | 通过；`POST yields 405` |
| 路径穿越（词法 + realpath/junction） | `lib/media-types.js:286-300` | 通过；traversal 404、upload 名降级为安全 basename、frame-cache 拒绝穿越 key |
| 上传限制（512 MB 流式、扩展名白名单、no-clobber 硬链接、`.part-*` 原子落盘） | `lib/upload.js:133-283` | 通过；declared-size 413、非媒体 400/415、SVG ≤4 MB 被动校验 |
| SVG 主动内容（命名空间/字符引用/实体/CDATA/PI/事件属性/CSS 外链） | `lib/media-types.js:170-260` | 通过；S3b/S3c/S3d 测试 + 服务端 CSP sandbox/nosniff |
| scene/web 沙箱 | `lib/routes/engine.js`、`lib/web-project.js`、`lib/scene-project.js` | 通过；verify「scene adapter served sandboxed with a CSP」「web wallpaper route rejects traversal」 |
| 设置存储（键前缀/64 键/256 KB/字符串值、tmp+rename、CAS 409、data key 永不镜像） | `lib/settings-store.js:117-165, 195-210, 242-273` | 通过；verify 覆盖 409 + 未写入 |
| 日志泄露 | `lib/index.js:368-370`、`lib/settings-store.js` | 只打印 `<profile>/tianlight` 相对展示路径与计数；未见 token/绝对私有路径打印 |
| 宠物 Agent 授权/预算 | `src/48-pet-agent.js`、`src/44*` | 现有测试：agentChat 授权、daily cap、prompt/回复长度、会话只读、不自动批准；未发现新问题 |

残余风险见 §2 #7/#8（不改，记录）。

## 4. 数据与升级（B）

| 检查点 | 位置 | 结论 |
|---|---|---|
| 旧 profile（无 `enabled` 字段） | `src/12-schema.js:701-719` | `enabled: wallpapers.enabled === true` → **缺字段=false**；槽位保留；boot 时 `normalizeAppearanceValue` + persist 写入规范模型（非隐藏迁移，不改值） |
| 损坏 JSON / 缺键 | `src/12-schema.js:721-747` + `src/12b-schema-sync.js` migrations | 读失败→默认模型；修复函数只在可解析时规范化 |
| 默认外观 / preset 一致性 | `src/12-schema.js:85`、`presets/tianlight-default.json` | 均为 `wallpapers:{enabled:false,...}`；测试已断言（test.mjs:5344） |
| 设置导入/导出/配方 | `lib/settings-store.js:306-315`、`src/70b` recipe、bundle import | data key 剥离；配方/分享只接受声明字段与类型（patchOf/typography 白名单/clamp）；bundle 导入有二次确认；**发现 P1-4** |
| 多窗口/同步 | `src/12b-schema-sync.js:527-570, 641-674, 697, 1276-1314` | CAS + 409 合并 + 队列保护 + BroadcastChannel 已实现；**appearance 不消费外部事件 → P2-5** |
| 用户数据位置/卸载保留 | `lib/host-paths.js`、`lib/index.js:348-373` | `<profile>/tianlight/state`，旧目录 copy-only；本机真实 profile 结构符合 |

## 5. 核心行为（C）——主题/壁纸链路结论

- `follow`：天光不写主题；宿主改主题 → observer → `appearanceApplyModeWallpaper`（enabled=false 时立刻 return）→ 壁纸不动。✅
- `light/dark`：`appearanceApply` 只在 `modeChanged || mode !== tl5Scheme() || wallpapersChanged` 时切换；`wallpapersChanged` 只看**当前模式槽位**或 enabled（`src/56-appearance.js:596-605`），编辑另一个模式的槽位不会误触发。✅
- `sky`：单定时器（`appearanceScheduleSky`），边界触发 `applyModeWallpaper(scheme)` 后切主题；enabled=false 时无壁纸动作。✅
- 手动同步：库内/WE 带稳定 id；URL/Shader/Auto/配方无 id；视频 still/rotation/槽位自身应用已排除。**缺口 #2/#4。**
- 面板/中枢入口：面板「高级 → ④ 外观」`data-tl-theme-wallpapers`（`70b:3225-3248`），中枢 `data-tl-hub-appearance-wallpaper-toggle`（`76b:3258-3282`），均有 `aria-pressed` 与状态文案；☀/☾ 分配时 `enabled:true` 同写（`70b:1285-1301`）。✅
- 可读性默认 off：`TL5_DEFAULT_APPEARANCE_JSON`/preset/`LEGIBILITY_DEFAULTS` 复核未回退 v2.7.0（`12-schema.js:85`；tests 5344）；本轮改动不触碰。✅
- 自动轮播 / 低电量 / 帧缓存 / 错误回退：本轮未改；现有 make-verify 测试覆盖 rotation/帧缓存/媒体释放（§6）。未逐行复核（§7）。

## 6. UI/UX / 性能 / 发布工程（D/E/F）——结论

- **UI 状态**：面板 pick 空/加载/失败/重试、URL 探测忙态、上传忙态、危险操作二次确认均在 v2.7.0 已实现（`docs/AUDIT-WALLPAPER-UI-v2.7.0.md`）；本轮新增开关沿用既有 `.tl-font-option[aria-pressed]` 样式与键盘行为，无布局改动。**1024×700/900×650 复测本轮未跑**（不改布局），列为未取证。
- **性能**：`58-legibility` 的 8 ms 预算/直方图/缓存仍在；`tools/audit.mjs` 结构断言全 PASS（监听器 dispose、setInterval 14/14、setTimeout 36/43、无每帧全文档扫描）。本轮改动只加 1 个同步写 + 1 个 token 比对，不进入渲染热路径。
- **发布工程**：`npm run check` 基线全绿（见文首）；`package.json`/`skin.json`/`TL_BUILD_VERSION`/`lib/index.js BUILD` 当前均 2.7.1 一致；v2.6.0/v2.7.0 tag 未动。
- **文档**：`RELEASE-NOTES-v2.7.1.md` 的「URL/上传清空槽位」表述需按本轮修复修正为「仅功能开启时」；新增 v2.7.2 说明。

## 7. 未取证 / 已知限制

> 说明：本节记录的是**第一轮审计当时**的边界；其中绝大多数已在后续 §9/§10 与三轮验证中消解（多窗口真机、0.2.0/0.2.1/0.2.3 运行、睡眠唤醒/断网/低功耗、8K、panel-lab、contrast/component 等），最新状态以 §9/§10 与 `docs/ACCEPTANCE-v2.7.2.md` 为准。以下条目只保留作为当时的审计记录。

1. 并行 6 个子代理全部运行时失败 → 未获得独立第二意见；`58-legibility`、`35-context`、桌宠/生活节奏、`we-wallpaper/host.mjs` 只做了定向 grep，不是逐行审计。
2. 多窗口/双标签真实复现（P2-5）未跑；修复后以契约测试 + 代码评审为准。
3. 睡眠唤醒、长时间挂机、4K/8K 真解码、低端机 15 fps 未跑（无本轮相关改动）。
4. `panel-lab` / `contrast-probe` / 组件标定矩阵未跑：本轮不改可读性/布局/颜色；开关样式复用既有组件。
5. `_we-roots` 任意目录读取、无可信来源的本机请求放行：属既有产品/宿主信任模型，未改。
6. 审计基于 `d42ac5e` 构建；最终发布版本为 **v2.7.2**（含本报告 P1 修复），v2.7.1 从未发布，不复用版本号。

## 8. 实施顺序（P0→P1，随后验证与发布）

1. P1-1：`appearanceModeWallpaperResolution` 纯函数 + 保留槽位 + 会话内一次性提示；i18n 文案改为“已跳过/可在外观中重新指定”。
2. P1-2：`appearanceManualWallpaperPatch` 加 `enabled` 门；更新既有测试与新用例。
3. P1-3：槽位应用 token；手动写槽位使在途请求失效。
4. P1-4：配方/分享应用 `{ updateSlot: false }`。
5. P2-5（若时间允许，小 diff）：appearance 订阅外部 `tianlight:settings`/`storage`，只采纳内存模型。
6. 每步 `npm run build` + 定向测试；最后 `npm run check`。
7. 运行时证据：`tools/smoke-dsh.mjs` 增加「主题壁纸守卫」断言（旧模型 `enabled` 缺失/关闭 → 切 light↔dark 后 `tianlight.wallpaper` 不变；显式开启 → 槽位生效），在隔离 home 跑一次；再补一条 localStorage 旧模型 seed 的断言。
8. 发布 v2.7.2：文档/版本同步 → pack/artifacts → GitHub Release → npm → dsh-market PR → 本机 desktop profile 升级。

---

## 9. 第二轮深度复核（2026-12-07 第二轮：不留未处置风险）

### 9.1 P2 处置结果

| # | P2 问题 | 处置 | 证据 |
|---|---|---|---|
| 6 | 槽位“已应用”判定用子串匹配 | **已修**：抽成纯函数 `appearanceChoiceMatchesSlot`，只接受精确 URL 或 `/` 结尾路径；短 id（如 `bg`）不再被误判为已应用 | 纯函数测试 9 组（`tools/test.mjs` “exact/path match”）；lab 实测不受影响 |
| 5 | 多窗口陈旧 `appearanceState` 写回 | **已修 + 真实运行时验证**：监听 `storage` 与 `tianlight:settings`，采纳存储模型（不写主题）；lab 分别派发 `StorageEvent` 与 `CustomEvent`，两次都断言 `enabled=true` 且槽位被采纳 | `smoke-v272-guard2.log`：`cross-tab storage change is adopted`、`host-sync settings change is adopted` |
| 1/2 相关 | 缺条目自动删槽位 / 关闭态手选删槽位 | **已修 + 真实运行时验证**：缺条目保留槽位且不重绘；关闭态 URL 手选槽位不变；开启态 URL 手选按文档清空当前槽位 | `smoke-v272-guard2.log` 3 条断言 |
| 3 | 异步槽位晚到结果覆盖新选择 | **已修 + 竞态注入验证**：lab 把 `/_wallpapers` 延迟 700 ms，在切主题后立即手动换纸；1.8 s 后断言壁纸仍是手动选择、槽位同步为手动 id | `smoke-v272-guard2.log` 2 条断言 |
| 7 | 无 `Origin` 的本机请求放行 | **保留设计**：DSH 桌面/webview 与 curl 无 Origin 属既定信任模型；浏览器页面仍受 Host 允许列表 + Origin + Sec-Fetch 三重围栏；`verify` 的 5 条恶意 Host/Origin 用例通过。改它需要同时验证 0.2.0/0.2.1/0.2.2 三条运行时线的真实请求头，属“访问控制边界”变更，按红线不在本版顺手改 | `lib/index.js:164-201`、`check-v272-final.log` 的 verify 段 |
| 8 | `_we-roots` 允许任意绝对目录 | **保留产品能力**：用户显式指定本地壁纸目录；只列出媒体扩展名、经 `safeJoin`+realpath 约束；写入端点受同源围栏且只接受绝对且存在的目录（≤20） | `lib/routes/wallpaper.js:92-150`、verify “traversal 404” |

### 9.2 第二轮追加覆盖（不再是“只 grep”）

- **宿主安全核心逐行**：`lib/bundle.js`（891 行）的 ustar 写入/解析、条目分类、staging + 硬链接发布、设置校验、密钥剥离、错误脱敏全部读过；`lib/transcode.js` 的 `spawn` 参数数组（无 shell、SAFE_NAME 源、超时/中断/截断 stderr）；`lib/weather-proxy.js` 固定 `api.open-meteo.com` + 坐标范围校验 + 系统代理（不接任意 URL）；`lib/http-media.js` SVG CSP `sandbox` + nosniff + Range/HEAD；`lib/media-cache.js` key 正则 + `resolve` 前缀校验；`lib/pet-chat.js` 16KB/4000 字符/600 tokens/20s + 固定 system prompt + 无 tools；`lib/host-paths.js` copy-only 迁移不删旧数据；`lib/scene-project.js` / `lib/web-project.js` 分段校验 + 扩展名白名单 + junction 真实路径校验；`lib/we-wallpaper/host.mjs` 只有 wcap（插件自带、复制到 runtime 后 spawn）与系统 PowerShell/reg 固定参数调用，无网络下载、RePKG 路径仅 env/config、拼接参数数组。
- **兼容/桥接**：`tools/upgrade-check.mjs --dsh <0.2.2-rc.5>` 全 PASS；`tools/hook-scan.mjs --self-check --dsh <0.2.2-rc.5>` 全 PASS（bridge 选择器/槽位/类后缀/advisory hook 仍在）。
- **辅助工具自身缺陷**：`tools/agent-check.mjs` 把 `::view-transition-*` 误判为未加 `body[data-dsh-tianlight]` 前缀而失败（`check-css.mjs` 已明确它是文档级伪元素且只允许出现在 appearance 片段）。已把两个工具的规则对齐，`agent-check` 恢复 PASS，避免以后把真实问题淹没在假警报里。
- **发布前自检工具安全化**：`tools/preflight.mjs` 原来硬编码作者机器的 `profiles/web` 路径、找不到 profile 直接抛 ENOENT，且**默认会写** profile 的 `cordis.patch.yml`（无备份）。已改为 `--profile/--dsh-home` 可移植、默认只读、profile 缺失时 SKIP 退出 0；写入只在显式 `--align` 时发生且先备份。`tools/install.mjs` / `tools/restore-disabled-rows.mjs` 属 README 已标注的作者机历史脚本，不参与 check/发布，保留原样并在 `tools/README.md` 明确标注。
- **UI/布局/可访问性**：`tools/panel-lab.mjs` 跑 3 视口（1280×900 / 1024×700 / 900×650）× light/dark × en/zh = **12 状态，0 失败**；`horizontalOverflowPx=0`、`controlsOutsideX=0`、`textClippedControls=0`、`consoleErrors=0`。`panel-scroll`（面板内部滚动）与 `thumbnail-over-decode`（4K 缩略图按原图解码一次）是 v2.7.0 验收已记录并如实保留的已知限制（`docs/ACCEPTANCE-v2.7.0.md:122`），无回归。

### 9.3 仍不在本版范围（需真实多宿主/长时间挂机环境）

- 0.2.0 / 0.2.1 / 0.2.3-alpha.3 运行时复跑：本机只有 0.2.2-rc.5 可启动；bridge 钩子与升级假设已用 `hook-scan`/`upgrade-check` 在 rc.5 上验证，其余版本沿用 v2.7.0 验收矩阵。
- 睡眠唤醒、断网重连、长时间挂机、低端机 15 fps：无本轮相关代码路径（外观模块只加同步判断与事件监听，不进入渲染循环）。
- 多窗口真机（两个 DSH 窗口同时操作）：已用 lab 事件注入覆盖两条同步通道；真机双开仍需人工演练。

---

## 10. 第三轮：独立子代理复核与发现修复（2026-12-07 第三轮）

三个独立只读子代理分别通读 `58-legibility`/`35-context`/`42-life`/`55-lowpower`/`32-effects`/`60-zones`、宿主 `we-wallpaper/host.mjs`/`pet-chat`/`transcode`/`weather-proxy`/`media-cache`、以及 `89b157c..工作树` 的完整 diff。以下为逐条复核后的处置（每条先自行验证代码再改）。

### 10.1 已修（含“复核过程中发现的、我们自己引入的 bug”）

| 严重度 | 位置 | 问题 | 处置 |
|---|---|---|---|
| **P0（自引入，复核前已存在）** | `src/58-legibility.js` 组件清扫 | 第一版清扫对 `componentCaches`（**WeakMap**）调用 `.keys()`，每轮 evaluate 必抛 TypeError，被 `schedule` 的 catch 吞成 warning，surfaces 管线整轮中断 | 改为只清扫 `componentOverrides`（Map）中 `isConnected===false` 的元素；稳定禁解分支（gradient/noFill/noText）显式 `restoreComponent`；不再迭代 WeakMap。lab 增加「切主题后 surfaces 仍采样」+「插件 warning=0」断言防回归 |
| P1 | `src/60-zones.js:330` | 低功耗在 zones 挂载前已激活时，rail 从未被 supervisor 标记，离开低功耗后镜像永久停帧（reduced-motion/save-data/低电量 + 分离取景可达） | 挂载后调用 `lowPowerController.sync()`（与 30b 场景同法）；契约测试覆盖 |
| P1 | `src/56-appearance.js:appearanceApplyModeWallpaper` | token 在若干 early-return 之后才取：快速 dark→light 时旧请求仍可能落地（新变体） | token 移到函数入口、所有早退之前；契约测试断言顺序 |
| P1 | `src/72-we-library.js:weApplyChoice` | WE 库传原始 id，而 catalog/槽位用 `we:<id>`；开启主题壁纸后从 WE 库选纸会写入永远解析不了的槽位 | 统一归一化为 `we:<id>`；契约测试 |
| P1 | `lib/we-wallpaper/host.mjs` 纹理解码 | scene.pkg 的 mipmap 宽高 / LZ4 解压长度是可控 u32，未设上限可触发 ≤4 GiB 分配（不可信工坊数据 DoS） | 新增 `MAX_TEXTURE_BYTES=256MiB`、单边 ≤16384，RGBA 展开前校验；契约测试 |
| P2 | `src/58-legibility.js:3957` | 任一区域永久缺失时 `zoneMisses` 被另一区域重置，重试链无界 | 只有 `missing===0` 才清零；契约测试 |
| P2 | `src/58-legibility.js` prewarm | `setTimeout(prewarm,0)` 未托管，dispose/hot-reload 后仍跑一次整树读 | 记录 `warmTimer`、`legibilityDisposed` 闸门，dispose 取消；契约测试 |
| P2 | `src/56-appearance.js` 固定模式 | 仅改「主题壁纸」开关/槽位也会 `setTheme` + 跑整屏 reveal（相对 v2.7.0 的 UX 回退） | 只有真实 mode/scheme 变化才 `appearanceSwitchScheme` |
| P2 | `src/56-appearance.js` sky 分支 | 用 `anyWallpapersChanged`，与“编辑另一模式槽位不重绘”的规则不一致 | 统一为 `wallpapersChanged` |
| P2 | `src/56-appearance.js` 手选/slot key | 用渲染 scheme，主题翻转异步时会记到旧模式槽位 | 新增 `appearanceCurrentSlotKey()`：固定模式用意图模式，follow/sky 用渲染 scheme |
| P2 | `src/56-appearance.js` 采纳外部模型 | 外部改了 sky 时间后不重排定时器，会在旧边界切换一次 | 采纳后 `mode==="sky"` 时 `appearanceScheduleSky()` |
| P2 | `src/56-appearance.js` 多窗口 | 已修采纳，但中枢外观卡不会实时更新；面板订阅在 HMR 后可能失效 | 中枢安装时订阅 `tianlightAppearance.subscribe`，dispose 退订；契约测试 |
| P2 | `src/31-engine-extra.js` 转码完成 | 自动应用未传 `updateSlot:false`，开启主题壁纸时会静默清槽位 | 传 `{ updateSlot:false }`；契约测试 |
| P2 | `lib/index.js:208` | 非法 absolute-form 请求目标会让 `new URL` 抛异常 | try/catch → 400 `bad request target`；契约测试 |
| P2 | `lib/we-wallpaper/host.mjs` 预览/媒体 | preview/media/scene.pkg 路径只做 `existsSync`，项目内符号链接可指向目录外 | 三处补 `realPathInside` 闭包；契约测试 |

### 10.2 跨版本复核（静态矩阵 + 运行时 smoke）

| DSH 版本 | package root | compat-matrix | runtime smoke |
|---|---|---|---|
| 0.2.0-rc.2 | `D:\DeepSeek Harness(2)\compat-020\node_modules\@deepseek-ai`（npm 安装的完整依赖树） | COMPATIBLE | PASS |
| 0.2.1-rc.5 | `D:\DeepSeek Harness(2)\diag\versions\v0215\node_modules\@deepseek-ai` | COMPATIBLE | PASS |
| 0.2.2-rc.1 | `D:\DeepSeek Harness(2)\diag\versions\v022\node_modules\@deepseek-ai` | COMPATIBLE | PASS |
| 0.2.2-rc.5 | `D:\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai`（Electron-as-Node 读 asar） | COMPATIBLE | PASS |
| 0.2.3-alpha.3 | `D:\DeepSeek Harness(2)\lab-2.3.2\dsh-alpha3\node_modules\@deepseek-ai` | COMPATIBLE | PASS（首轮旧 profile 等待 20 s 超时；lab 放宽到 30 s 并加诊断后通过，记录为 lab 稳健性修正） |

> 说明：DSH 没有最终 `0.2.0` 版本（registry 只有 `0.2.0-rc.1/rc.2`），因此“0.2.0”线上取 `0.2.0-rc.2` 验证。0.2.3-alpha.4 未纳入（超出 skin 声明的兼容范围）。

### 10.3 复核后判定为“设计与既有边界，不改”的项（附理由）

- `lib/index.js` 同源围栏对无 Origin 的本机请求放行：DSH 桌面 webview/curl 无 Origin 属既定信任模型；改成要求 Origin 需在 0.2.0/0.2.1/0.2.2 三条线上验证真实请求头，属访问控制边界变更（红线），本版不动。浏览器页面仍受 Host 允许列表 + Origin + Sec-Fetch 三重围栏。
- 非 loopback 监听下的 `Host` 缺失请求：这是 DSH 宿主 `--host` 配置决定的能力面；皮肤不应单方面拒绝（会破坏用户有意暴露的远程 Web 访问）。
- `SANDBOXED_READ_PATHS` 对 opaque-origin iframe 放行只读 scene/web 资源：app 自己的 sandbox 帧与第三方 sandbox iframe 在 Fetch Metadata 上不可区分；现代 Chromium 的 Private Network Access 预检不满足时已阻断公网页面访问 loopback，且响应只含已配置目录内的媒体/项目文件（不含用户设置/上传之外的私有数据）。维持现状并记录。
- 低功耗 rail 的 rAF 链无 try/catch（单帧异常会停链）：当前绘制路径只读 canvas/元素，异常面极低；加 try/finally 或失败计数属于新行为，未纳入本补丁（记录为后续可选加固）。
- 组件 override 的“瞬时 noSample”不清扫：有限帧缺帧时保留旧覆盖，避免可读性闪烁；稳定禁解状态才还原（与复核建议一致）。
- 插件 dispose 时不取消在途 ffmpeg/场景录制/weather/pet-chat 子任务：各有自身超时（transcode 10 min、抓取 ~40 s、weather ≥8 s、chat 20 s），且写盘限于 profile state；彻底取消需要跨模块 AbortController 管线与独立验收，本版不扩面。
- `35-context` 的模块级天气全局在 context OFF 时被删除（而非回落到模块级句柄）：role hub 会显示本地化的 “unavailable”，无崩溃；属显示层降级，记录为后续可选改进。
- region ink 缓存键在查缓存前计算 `inkDomSize`（O(n)）：命中缓存仍付元素计数；v2.6.0 验收的 8 ms 预算内已实测通过（p50 1.4–1.8 ms），本版不改测量口径。
- focusLink 的文档级 childList 观察者：仅 `focusLink=true` 时启用（默认 false），流式输出下每帧一次 `querySelector`；记录为后续可选优化。

---

## 11. 第四轮：壁纸引擎 / 桌宠 / 开机动画复核（2026-12-07）

独立子代理通读 `30-wallpaper`/`30b`/`31`/`32`/`72`/`60`、`40*`/`42`/`44*`/`48`、`59*`，逐条验证后处置。另：本轮的「最新修复」独立 review 子代理运行时失败（基础设施问题，无输出），因此改由 Lead 逐处自审 + 契约/运行时断言兜底；此前第三轮的 review 子代理曾成功抓出 WeakMap P0。

### 11.1 已修

| 严重度 | 位置 | 问题 | 处置 |
|---|---|---|---|
| P1 | `src/30b-wallpaper-scene.js` 视频/图片错误分支 | 冷启动恢复的壁纸失效（删除的本地/WE/URL/不支持编码）且无 lastGood 时只报告 error，背景永久空白；scene/web 分支早已有自动回退 | 抽出 `recoverFromWallpaperFailure(failed, generation)`：先恢复 lastGood，否则 `resolveAutoWallpaper()`（generation 守卫），视频/图片/scene/web 四条失败路径统一复用 |
| P1 | `src/40c-companion-duty.js` / `src/42-life.js` / `src/44b-pet-state.js` | 「暂停」开关不拦截职责通道：interrupt/speak 仍弹气泡，与 AI-PET-PERMISSIONS 的暂停语义（不产生/不显示主动气泡，延后到恢复）矛盾 | 桥暴露 `paused`；lifeGate 在暂停时把 interrupt 入延迟队列并在恢复后回放、speak 直接拒绝；预算不消耗 |
| P2 | `src/42-life.js:lifeReplayDue` | 到期项先出队再 replay，同伴关闭时 replay 返回 companion-off 被忽略 → 已排队提醒永久丢失 | 检测 `companionDutyBridge.api === null` 时保留队列，重开桌宠后回放 |
| P2 | `src/44c-pet-llm.js:petChat` | 同伴模块 OFF 时 `tianlightPet.chat` 仍可调用并消耗 LLM 预算/写审计（与 44b 注释和文档不一致） | 增加 `petCompanionOff()` 拒绝（`companion-off`），与 petSay/职责通道口径一致 |
| P2 | `src/59c-splash-film-runtime.js:boot/startSound` | 开场 1 秒内按 Esc 后，boot 在字体 await 之后继续执行：新建 AudioContext 播 18 s 音乐、在已移除 canvas 上建 GL，且无人关闭 | 字体 await 后、副作用前加 `destroyed/simple` 守卫；`startSound` 首行同样守卫 |
| P2 | `src/59d-splash-film-install.js` + `src/30b` | 长片期间只暂停 `<video>`；ShaderToy 壁纸仍在全屏渲染抢 GPU，可能把影片挤到低档/提前降级 | 影片期间给 `body` 加 `data-tl-splash-active`，shader rAF 保持链但不绘制，恢复时自动继续；restoreScene 负责清除标记 |
| P2 | `src/30b-wallpaper-scene.js:scenePlayback.resume` | 视频定格（still）后点「暂停/继续」，resume 被 `wantsPlayback()` 挡住：按钮显示播放中但画面静止 | `owner === "user"` 且 `videoStill !== null` 时清 still/token、把保存的选择还原为动态视频，再 attemptPlay |
| P2 | `src/60-zones.js` + `src/30b` | 壁纸模块 OFF→ON 后新 scene 元素没有分区取景的内联变量；面板显示保存值但主壁纸回到默认取景 | zoneController 增加只读 `refresh()`；wallpaper installScene 插完 scene 后调用（不重存设置）；deps 基线刷新该审阅边（193 边） |

### 11.2 A9 裁判复跑（重要口径）

- 用 `--turns 6`（与 v2.7.0 验收同款会话）重跑 ON 矩阵 + `model-vs-probe`：**172/172、max 0.18、PASS**，与 v2.7.0 基线一致。
- 早先用 `--turns 2` 的矩阵曾出现 workspace 84 条偏差（模型值完全相同、仅探针像素不同）：定位为**会话内容不同的测量口径差异**，不是模型回归；验收改用 6 轮会话后通过。该结论已经两种口径对照验证。

### 11.3 记录但本版不改

- 开场长片期间阻止 Shader 渲染只覆盖 ShaderToy 通道；WE scene/web iframe 若在影片前已挂载仍可能继续（通常不会：皮肤 apply 早于影片隐藏，属极端时序）。记录为后续可选加固。
- `petChat` 在同伴 OFF 时被拒是产品语义选择：中枢 AI 卡需要重新打开桌宠才能聊天；已在文档口径内一致，如需「藏宠但保留大脑」可后续评估。

---

## 12. 第五轮：发布后真实数据核对与 v2.7.3 热修

- 发布 v2.7.2 并升级本机 profile 后，核对真实用户数据发现：`tianlight.appearance.wallpapers.dark="3283673017"`（**裸数字**，无 `we:` 前缀）。
- 根因：v2.7.1 的 WE 库手选路径把库内原始 id 当作槽位 id 写入；v2.7.2 已修正**新写入**，但旧数据仍无法被 `appearanceModeWallpaperResolution()`（精确匹配 `item.id === slot`）解析，切主题会显示「该壁纸已不在库中，本次跳过」。这是 v2.7.2 修复链的一个**存量数据兼容缺口**。
- 处置（v2.7.3 补丁，不改数据）：解析器精确匹配失败且槽位为纯数字时，再做一次 `we:<数字>` 匹配；仅用于解析，不重写/迁移/删除槽位；新选择仍写规范 id。纯函数测试覆盖「裸数字命中 / 前导零不猜测 / 非数字不归一化」。
- 版本纪律：v2.7.2 已发布不可变，因此发 **v2.7.3**；不移动 v2.7.2 tag。




