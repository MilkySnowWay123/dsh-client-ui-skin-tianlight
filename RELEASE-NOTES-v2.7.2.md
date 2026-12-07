# 天光 v2.7.2 发布说明（修复：切换浅色/深色时壁纸被旧设置还原）

> 状态：**v2.7.2 修复版（2026-12-07）**。本版把未发布的 v2.7.1 热修合并进正式版，并修掉后续四轮审计（含 3 个独立只读子代理复核）发现的边界问题。v2.7.1 从未发布（GitHub/npm 均无该版本），因此不存在重复版本号。

## 一句话

切换浅色/深色时，壁纸不再被旧的「分模式壁纸」槽位还原。之前把某张壁纸设成过「深色壁纸 / 浅色壁纸」的用户，升级后该槽位默认**不生效**（数据保留），只有显式打开「主题壁纸」开关才会随主题切换；关闭状态下任何手动选择都不会删除你的槽位。

## 根因

v2.3.0 的「分模式壁纸」把浅色/深色各自的壁纸 id 存在 `tianlight.appearance.wallpapers.light/dark`，并在**每次 scheme 变化**（`tl5OnScheme`，包括顶部主题切换按钮、DSH 设置 → 外观、随天光定时器、follow 模式下宿主改主题）时调用 `appearanceApplyModeWallpaper()` 应用对应槽位。

问题有两个：

1. 旧面板把「设为浅色/深色壁纸」的 ☀/☾ 按钮直接放在每张壁纸卡上，很容易误点；槽位一旦写入就永久生效。
2. 槽位没有「是否启用」的概念，用户后来手动换的壁纸不会更新/清空旧槽位，于是下一次切到该主题时旧槽位把壁纸还原。

用户侧的实际数据（诊断时）：`tianlight.appearance.mode="dark"`、`wallpapers.dark="we:973101892"`，而当前壁纸与槽位不一致；切换 light→dark 时该槽位被重新应用。

## 修复（含未发布的 v2.7.1 热修）

- **分模式壁纸改为 opt-in**：`tianlight.appearance.wallpapers.enabled`，默认 `false`；旧数据没有该字段 → `false`。槽位数据保留，但不再参与主题切换，直到用户显式开启。
- **手动选壁纸同步当前模式槽位（仅功能开启时）**：库内壁纸写稳定 id；URL / ShaderToy / 自动这类没有库里 id 的壁纸清空当前模式槽位，避免旧 id 再次还原。自动轮播、视频定格、配方导入、主题槽位自身应用不触发同步。
- **入口**：壁纸面板「高级 → ④ 外观」与角色中枢「外观」都有「主题壁纸」开关；☀/☾ 分配槽位时会自动开启该功能并提示。
- **历史数据**：不删除 `wallpapers.light/dark`；不新增存储键；`tianlight.appearance` 仍是 v1，旧模型按 `enabled=false` 读取。

## 本版新增的审计修复（v2.7.1 → v2.7.2）

1. **瞬时目录失败不再删除槽位**：宿主重启/5xx/断网时 `_wallpapers` 返回失败（resolve `null`）以前被当成“壁纸已删除”，会清空槽位。现在区分 `unavailable / missing / apply`：目录没回答就保持原样；目录回答了但条目真的没了就**保留槽位**并每会话提示一次，由用户在外观里重新指定。
2. **功能关闭时绝不写槽位**：以前默认关闭的升级用户选一次 URL/Shader/自动壁纸，就会把旧槽位清掉（与“槽位数据保留”的承诺矛盾）。现在 `enabled !== true` 时 manual 同步直接不写。
3. **异步槽位应用加令牌**：主题切换后 0.1–1 s 内再换壁纸，晚到的旧目录结果可能覆盖新选择；现在每次槽位应用（含早退路径）都会作废更旧的请求，手动选择/再次切主题会赢。
4. **配方/分享链接不再改槽位**：导入配方或打开 `#tl=` 分享链接是批量配置应用，不是分模式选题；以前会清空当前模式槽位，现在传 `updateSlot:false`。转码完成后的自动应用同样按系统写处理。
5. **多窗口采纳**：另一个窗口/标签改了 `tianlight.appearance` 时，本窗口监听 `storage` 与 `tianlight:settings` 采纳新模型（只更新内存/UI，不写主题）；角色中枢的外观卡会实时跟随，不再显示旧状态。
6. **“已应用”判定精确化**：旧实现对当前壁纸 URL 用子串匹配槽位 id，短 id（如 `bg`）会被误判为“已经是该壁纸”而跳过应用；现在只接受精确 URL 或 `/` 结尾的库路径。
7. **WE 库槽位 id 归一化**：WE 库列表给的是原始 id，而壁纸目录与槽位用 `we:<id>`；以前从 WE 库手选会把槽位写成永远解析不了的 id，导致该来源的主题壁纸整条失效。现在统一归一化。
8. **固定模式不再多余切主题**：只改「主题壁纸」开关或槽位时，不再额外 `setTheme` + 播整屏 reveal；sky 模式与固定/follow 采用同一条“另一模式槽位不重绘”规则；手选归属于意图模式（宿主主题翻转是异步的）。
9. **低功耗 × 分离取景（P1）**：若低功耗在取景模块挂载前已激活（reduced-motion / save-data / 低电量），离开低功耗后侧栏镜像永久停帧；现在 rail 挂载时向低功耗 supervisor 注册，退出时恢复。
10. **可读性管线加固**：区域晚挂载重试改为有界；预热 0 ms 任务纳入托管并在 dispose 取消；组件 inline 覆盖在元素移除或进入稳定禁解状态时还原；修复了本轮复核中我们自己引入的 WeakMap 迭代错误（lab 现在断言“切主题后可读性采样仍存活、插件 warning=0”）。
11. **宿主加固**：不可信 scene.pkg 的纹理解码增加 256 MiB / 单边 16384 上限（LZ4 输出长度与 RGBA 展开先校验再分配，防工坊包 DoS）；WE 预览/媒体/scene.pkg 拒绝符号链接越界；非法请求目标返回 400 而不是让宿主抛异常。
12. **失败壁纸自动回退（P1）**：冷启动恢复的壁纸源失效（本地/WE 文件被删、URL 失效、不支持编码）时，以前只报错、背景永久空白；现在先恢复 lastGood，否则自动选择可播放壁纸（generation 守卫，不覆盖用户更新的选择）。
13. **「暂停」成为真正的静音开关（P1）**：职责通道的 interrupt 以前不受暂停影响、speak 完全绕过生命周期门；现在暂停时 interrupt 入延迟队列并在恢复后回放、speak 被拒绝且不消耗预算。同伴模块关闭时 `tianlightPet.chat` 也会拒绝（不再消耗 LLM 预算/写审计），已排队的到期提醒保留到重新打开桌宠再回放。
14. **开场动画时序**：开场 1 秒内按 Esc 后，boot 不再继续新建 AudioContext（18 s 音乐）或在已移除 canvas 上建 GL；长片期间 ShaderToy 壁纸暂停绘制（`data-tl-splash-active`），把 GPU 让给影片，结束后自动恢复。
15. **视频定格后的「继续播放」**：以前按钮显示播放中但画面仍定格；现在用户 resume 会清除 still 并恢复动态视频。
16. **壁纸模块重开后的分区取景**：OFF→ON 后新 scene 元素会重新应用保存的取景/暗化（`zoneController.refresh()`），面板与主壁纸不再不一致。

## 验证

- `npm run check` 全绿：**234 tests passed**（build 44 fragments、structure/deps/audit/css/verify/i18n 全 PASS；deps 基线已按新增的 zones→lowpower / zones→wallpaper / pet 桥等审阅边刷新）。
- 隔离 lab（`tools/smoke-dsh.mjs`，Electron-as-node + 抛掷 home）：主题壁纸守卫 **26 条断言，38 PASS / 0 FAIL**，覆盖：
  - 关闭态 light↔dark 壁纸不变；显式开启后槽位生效；旧 profile（**无 `enabled` 字段**，宿主 seed + 删本地副本 + reload）升级后槽位保留且默认关闭；
  - 关闭态手动 URL 选择保留槽位、开启态按文档清空；不存在的槽位 id 不再被删除；
  - 断网（`/_wallpapers` fetch 失败）切主题不删槽位、不改壁纸；
  - 两种竞态：延迟 700 ms 的旧目录结果不覆盖新选择；快速 dark→light 不把 dark 槽位画进浅色模式；
  - 睡眠/唤醒 3 轮 + 低功耗 15 fps 档仍正确应用槽位；
  - **真实第二窗口**（`window.open` 同源新窗口）采纳第一窗口的外观写入；
  - 8K（7680×4320）图片解码成功；20 轮主题切换 soak 后强制 GC 堆增量有界（本次 −17.5 MB）；
  - 切主题后可读性 surfaces 仍能采样、插件 console warning = 0、无插件错误。
- 可读性 ON 矩阵（`--turns 6 --surfaces-guard auto`）：**A9 像素裁判 `model-vs-probe` 172/172、max 0.18 PASS**（与 v2.7.0 基线一致）；`contrast-probe` **PASS**；`component-calibrate --enabled composer,menu` **PASS**（270 组对比 / 54 张）。
- 面板布局/可访问性：`tools/panel-lab.mjs` 12 状态（1280×900 / 1024×700 / 900×650 × light/dark × en/zh）**0 失败**，无横向溢出、无控件越界、无文字裁切、无 console 错误。
- 跨版本：
  - 静态兼容矩阵 `compat-matrix`：DSH **0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 / 0.2.2-rc.5 / 0.2.3-alpha.3** 全部 COMPATIBLE；
  - 运行时 smoke 实跑：**0.2.0-rc.2、0.2.1-rc.5、0.2.2-rc.1、0.2.2-rc.5、0.2.3-alpha.3** 均 PASS（alpha.3 首轮因启动慢触发旧 profile 等待超时，放宽到 30 s 并加诊断后通过；已作为 lab 稳健性修正记录）。
- 宿主升级/桥接：`upgrade-check` 与 `hook-scan --self-check` 在 0.2.2-rc.5 上全 PASS。
- 证据日志：本地工作区 `smoke-final-off-v272.log`、`matrix-on6-v272.log`、`referee-on6-v272.log`、`contrast-on-v272.log`、`component-on-v272.log`、`panellab-v272.log`、`check-v272-final.log`、`upgrade-hook-v272.log`、`smoke-{0215,020rc2,022rc1,alpha3}.log`；审计：`docs/AUDIT-v2.7.1.md`；验收：`docs/ACCEPTANCE-v2.7.2.md`。

## 限制与后续

- 本版是**修复版**，不是完整体检；可读性/布局的既有验收基线沿用 v2.7.0（本版不改默认观感、颜色与可读性默认值），ON 矩阵已重跑通过。
- **macOS / Linux 原生壳未在本机实跑**（Windows 单机环境）；跨平台静态检查由 CI 矩阵负责，浏览器半代码只使用特性检测。此项无法在本会话取证。
- **数小时级真实挂机未做**：以 20 轮主题切换 + 强制 GC 堆检查、3 轮可见性循环（睡眠/唤醒代理）、结构不变量（监听器/定时器成对清理）作为替代证据。
- 第四轮修复（失败壁纸回退/定格继续/暂停 kill switch/splash Esc）的运行时复现未自动化：对应控制器未暴露全局；以契约测试 + 代码路径复核为准，风险低。
- 插件 dispose 时不取消在途 ffmpeg/场景录制/weather/pet-chat 子任务：各自有硬超时（10 min / ~40 s / ≥8 s / 20 s）且只写 profile state；完整取消需要跨模块 AbortController 管线与独立验收，未纳入本补丁。
- 宿主监听在非 loopback（用户显式 `--host`）时的访问模型由 DSH 宿主决定；皮肤不单方面拒绝，以免破坏远程 Web 使用。opaque-origin 沙箱帧的只读 scene/web 资源放行属既有设计（Chromium PNA 预检会阻断公网页面）。
- 本机 Desktop profile 若先装了 v2.7.1 本地热修，用 v2.7.2 覆盖安装即可（版本号不同，安装器会换新）。
