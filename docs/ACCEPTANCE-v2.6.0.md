# 天光 v2.6.0 验收报告（可读性下限 · 阶段 A）

- 日期：2026-12-05
- 实测宿主：DSH **0.2.2-rc.5**（隔离 lab，`tools/smoke-dsh.mjs` 自建并删除 `DSH_HOME`；Node 24.21.0、headless Edge）
- 产物：
  - `screenshots/v2.6.0-session/`：6 轮真实对话 + 3 组高频壁纸；`contrast.json`、`model-vs-probe.json`、`surfaces-dom.json`、`session-dom.json`
  - `screenshots/v2.6.0/`：出厂观感矩阵；`contrast.json`、`pixel-diff.json`、`surfaces-dom.json`
  - `screenshots/v2.6.0-baseline/`：v2.5.1 代码、同一 lab、同一命令的逐像素基线
- 命令见 [RELEASE-NOTES-v2.6.0.md §复现命令](RELEASE-NOTES-v2.6.0.md)

> 每个数字都来自截图像素（`tools/contrast-probe.mjs` / `tools/model-vs-probe.mjs` / `tools/png-diff.mjs`），
> 不是插件自报。未达标与未取证项在 §1/§6 明写，不使用占位顶替。

## 0. 先复现（指令 §2.2）

v2.5.1 基线（干净工作树、同一 lab、同一命令）6 组「浅/深 × 亮/中/暗」的四个数：

| 画面 | 侧栏 | 正文（逐段最差） | 用户气泡 | 助手正文 |
| --- | --- | --- | --- | --- |
| 深色 × 亮 | 6.33 | 6.60 | 9.29 | 6.60 |
| 深色 × 中 | 3.00 | 2.70 | 5.44 | 2.70 |
| 深色 × 暗 | 12.02 | 14.98 | 14.84 | 14.98 |
| 浅色 × 亮 | 8.24 | 12.92 | 13.90 | 12.92 |
| 浅色 × 中 | 7.83 | 6.51 | 10.42 | 6.51 |
| 浅色 × 暗 | 8.64 | 3.66 ⚠ | 8.13 | 3.66 ⚠ |

与 `docs/ACCEPTANCE-v2.4.0.md` §1 的表格逐项一致（偏差 < 0.01）：lab 与探针可复现。
`screenshots/v2.6.0-baseline/` 是**无 stub 模型**的出厂观感基线（像素对比用）；
带 stub 的基线在 `screenshots/v2.6.0-baseline-session/`（其非 6 轮画面会带着已恢复的会话，
属已知 lab 行为，不作数字证据）。

## 1. 验收线（指令 §2.4；数字全部由 `contrast-probe` 量像素）

命中 lab 的 `--skip-splash-film` 选项（本机偶发 `prefers-reduced-motion` 误报，与皮肤无关；
矩阵内容不受影响）。`--stub-model --turns 6` 的 6 轮真实对话见 `screenshots/v2.6.0-session/`。

| 场景 | v2.5.1 基线 | 门槛 | v2.6.0 实测 | 结论 |
| --- | --- | --- | --- | --- |
| 深色 × 中亮 侧栏 | 3.00 | ≥ 5.0 | **7.95** | PASS |
| 深色 × 中亮 正文 | 2.70 | ≥ 5.0 | **8.43** | PASS |
| 浅色 × 暗 正文 | 3.66 | ≥ 5.0 | **8.40** | PASS |
| 浅色 × 中 正文 | 6.51 | ≥ 6.0（不许回退） | **10.09** | PASS（该画面逐像素 0 差异，数字差异来自两次 lab 的「逐段最差」段落选择不同） |
| 深色 × 亮 侧栏 | 6.33 | ≥ 6.0（不许回退） | **7.44** | PASS |
| 深色 × 暗 正文 | 14.98 | ≥ 12.0（不许回退） | **14.98** | PASS（逐像素 0 差异） |
| 深色 × 亮 正文（补充） | 6.60 | — | **8.16** | PASS |
| 高频壁纸 · 深色 × 6 组合 正文 | — | ≥ 4.8 | **7.73 / 9.08 / 5.93 / 5.88 / 8.79 / 8.92** | PASS（6/6） |
| 高频壁纸 · 浅色 × 6 组合 正文 | — | ≥ 4.8 | 8.11 / 8.13 / **1.24 / 1.18 / 1.96 / 1.77** | **4/6 PASS，2 组 FAIL**（见 §6.1） |
| 已达标画面（≥ 阈值 + 0.5）逐像素 0 差异 | — | 0 差异 | 7 张逐像素一致（§2） | PASS |
| 模型自报 vs 探针（同抓图同矩形） | — | 偏差 ≤ 0.2 | **83/100 通过，17 个超限，max 0.39** | **FAIL**（见 §3.1） |
| `npm run check` | 189 tests | 全绿、新增 ≥ 12 | **207 tests 全绿（+18）** | PASS |
| 主题切换 | 46/39/29 ms，0 条 > 50ms | ≤ 700ms，0 条 > 50ms | **43 / 49 / 43 ms，最长任务 50 ms（未 > 50）** | PASS |
| 单次护栏评估 | — | ≤ 8 ms | **p50 25.7 ms / p90 105.0 ms / max 161.6 ms（冷评估）** | **未达标**（§4） |

## 2. 默认观感（逐像素，`tools/png-diff.mjs`，阈值 8/255）

基线 = `screenshots/v2.6.0-baseline/`（v2.5.1 代码、无 stub、同一 lab/壁纸/命令）。

**7 张逐像素 0 差异**（这些是「未加深也达标」的画面，R7 要求完全不变）：
`light-bright-session`、`light-bright-wallpaper-panel`、`light-mid-session`、
`light-mid-wallpaper-panel`、`light-lowpower-session`、`dark-dark-session`、
`dark-dark-wallpaper-panel`。

**13 张有变化**（全部是「基线本身低于阈值」或护栏作用面；数据在 `screenshots/v2.6.0/pixel-diff.json`）：

| 抓图 | 变化像素占比 | 允许变的原因 |
| --- | --- | --- |
| `dark-mid-session` / `dark-mid-wallpaper-panel` | 986.0‰ / 987.3‰ | 深色 × 中亮原先 3.00/2.70 < 4.5 |
| `dark-lowpower-session` / `dark-15fps-session` | 986.0‰ | 同一张中亮壁纸，护栏首次生效 |
| `dark-hub-appearance` / `dark-settings-appearance` | 986.2‰ / 986.1‰ | 同上（中亮壁纸） |
| `dark-surfaces-panel-*`（3 张） | 983.7–987.3‰ | 同一张中亮壁纸的面板状态抓图 |
| `dark-bright-session` / `-wallpaper-panel` | 970.8‰ | 深色 × 亮：夜雾从 0.5× 回到满额 + 解出的 alpha 更小 |
| `light-dark-session` / `-wallpaper-panel` | 770.9‰ / 771.0‰ | 浅色 × 暗正文原先 3.66 < 4.5 |

新增的高频壁纸抓图在基线里不存在（`new`，12 张，见 §1/§6.1）。

## 3. 测量链（A2 / A3 / A4 / A9）

### 3.1 模型自报 vs 像素探针（`tools/model-vs-probe.mjs`）

- 参数：`--tolerance 0.2`，闸门只覆盖两个区域（侧栏 / 对话区），面板仅参考（界面带 `≈`）。
- 结果：**100 个区域比较：83 通过 / 17 超限，max 偏差 0.39 → 闸门 FAIL**。
- 超限清单（全部 ≤ 0.39，且集中在两类画面）：
  1. **亮壁纸/浅色对话区**（`light-bright-session` workspace 0.24；`light-hf-trees-*` workspace 0.29–0.38）；
  2. **深色 × 高频壁纸**（`dark-hf-horizon-*` workspace 0.27–0.37；`dark-hf-trees-43` sidebar 0.21 / workspace 0.24）。
- 归因（已核对同一张抓图的像素）：模型报的**背景**与探针背景逐张只差 2–3/255（几何 + 雾 + 衬底模型是对的），
  残差来自**文字簇定义**：探针取「区域最亮/最暗 2% 像素的均值」，在亮壁纸/稀疏文字/气泡底也很亮的画面里，
  这个 2% 会混入非字形的亮像素（气泡底、亮带），而模型只能从 CSS 字色 + 字形核心稀释因子
  （实测标定：深色 ~0.63、浅色侧栏 ~0.90、浅色对话区 ~0.79–0.85）去预测该均值。两者在这类画面上必然有
  0.2–0.4 的残差。
- 处理（指令 R3 允许的降级路径）：**界面上的每个对比度数字都加 `≈`**（`legibility.status*` /
  `legibility.zoneStatus`），并在面板提示里写明「屏幕合成色估算值，偏差见验收报告 §3.1」。
  数字不再是「理想 CSS 字色」的假值（那会把浅色画面报成 15:1），而是屏幕合成色 + 字形核心稀释后的估计。
- 结论：**A9 的 ≤0.2 闸门没有通过**。按指令「做不到就把界面文案改成 ≈，并在报告里写清是估算」交付。

### 3.2 采样几何单测（A2）

`tools/test.mjs` 用写死数值覆盖：16:9 媒体 + 16:10 视口 + `cover` + 焦点（误差 ≤ 1 源像素）、
`--tl-crop-*` 窗口（480/225/640/450）、`contain` 的 letterbox → `null`、`fill` 的逐轴映射、
1920×1080 视频的 cover 窗口（1536×1080）、非法输入 → `null`。全部 PASS。

### 3.3 雾（A3 方案 1）

- 删掉 `--tl-surf-fog-scale` 全局耦合后，只有**深色 × 亮壁纸**整页夜雾从 `0.15`（0.5×）回到 `0.30`（满额）。
- 读数：该场景侧栏 **6.33 → 7.44**、正文 **6.60 → 8.16**（都是变深，不是被洗白）；
  `dark-bright-session.png` 的人工复核见 `screenshots/v2.6.0/dark-bright-session.png`。
- 顶栏 / 输入框 / 菜单不再被悄悄抽掉一半衬底（它们读同一个 `--tl-night-lift`，没有模型外的第二次缩放）。
- 模型与 CSS 现在是同一套参数：`surfacesVeilOverlay(nx, ny, dark, dayLift, nightLift)` 按采样点位置求
  两层 gradient 的等效覆盖色；单测覆盖中心点/左侧边缘/满额晨雾/夜雾两层/`night-lift=0` 的出厂梯度。

## 4. 性能与降级（指令 §2.5）

- **单次评估 8 ms 预算未达标。** 实测（`screenshots/v2.6.0-perf/`，HF 矩阵 24 张抓图，
  `tianlightSurfaces.snapshot().status.perf.ms`）：**p50 74.1 ms / p90 98.1 ms / max 152.6 ms**，
  其中文字色（`inkMs`）p50 约 14.7 ms。
- 归因：这些是**冷评估**（每个抓图 = 新页面、壁纸刚换源）。冷路径里有两块不在低成本预算内：
  1. `getImageData` 之前的 **SVG 光栅化**（软件渲染的 headless Edge 把 1280×900 SVG 画进
     160×90 采样画布，单次几十毫秒）；
  2. 文字色采样要在产品 DOM 上做 getComputedStyle（40 个文本节点 + 祖先，p50 约 15 ms）。
- 已做的优化：sRGB→线性亮度改成查表；区域像素用 Float32Array（不再每像素一个小数组）；
  veil 网格与静态图位图按（图源/几何/尺寸）缓存；字色按（主题/字号/壁纸/元素数）缓存并在一轮内
  共享祖先 style；大区域按 2 格步长采样（p50 5985 样本）。**暖路径**（缓存命中、同壁纸再评估）
  没有单独取证，因此不声称 8 ms。
- `getComputedStyle` 规模进诊断：`tl5Diag("legibility", { inkNodes, ms })` 与快照 `status.perf`
  都带 `inkNodes` / `inkMs`。
- 低电量 / 15fps：不新增 blur / filter，不跑 4 秒节拍（像素差见 §2——变化全部来自「原先低于阈值」的护栏作用面）。
- 主题切换：43 / 49 / 43 ms；采样到的长任务最长 50 ms（判定线是 `> 50ms`，此条未越过）。
- A6 的 4 秒节拍只在 video/shader 壁纸 + 页面可见 + 非低电量/15fps 下运行；定时器在 disposer 里
  `clearInterval`，`tools/test.mjs` 有运行时断言（set 过就必须 clear）。

## 5. 0.2.3-alpha.3 交叉复核

**未取证。** 原因：本停点的时间预算用于 0.2.2-rc.5 的完整矩阵 + 高频壁纸矩阵；alpha.3 的复跑需要
另建 lab 并重跑两套矩阵（约 25 分钟）。历史证据：v2.4.0 的同一批命令在 rc.5 与 0.2.3-alpha.3 上
差异 < 0.05（`screenshots/v2.4.0-alpha3-session/`），且 v2.6.0 的改动全在皮肤侧、不触碰宿主契约。
未复核前不声称 alpha.3 已验证。

## 6. 未取证 / 未达标项（写明缺什么）

### 6.1 浅色 × 高频壁纸的「正文」2 组未达 4.8（clouds 1.18–1.24、trees 1.77–1.96）

- 不是探针坏了：同一张抓图里**正文段落**单独量是 **11.01:1**；探针取的「逐段最差」命中的是产品自带的
  灰色次要文字「已完成，用时 N 秒」（`bg 203,214,223 / text 180,192,204`）。
- 这类浅灰字在浅色主题的任何亮底上都不可能达到 4.5：它比背景只暗一点；要达标只能把对话区刷成近黑
  （与浅色主题语义冲突）或改产品文字色（R2 禁止）。2.4.0 报告里「浅色 × 暗 正文 3.66」是同一类问题的
  早期记录（WARN）。
- 因此：正文本身达标（11.01），但「逐段最差」里包含的那一档灰色元信息文字未达 4.8；
  护栏在 alpha 上限内无法修复它，本轮不伪装成达标。

### 6.2 模型 vs 探针 ≤ 0.2（§3.1）

未达标，已按 R3 把界面数字改为 `≈` + 估算说明。超限 max 0.38。

### 6.3 面板级像素对表

未做：面板的 backdrop-filter 会改变实际合成色，本轮没有对面板做逐张探针。面板数字带 `≈`，
并在报告里标明是估算（裁判工具把面板标为 `info`，不进闸门）。

### 6.4 alpha.3 交叉复核

见 §5。

### 6.5 单次评估 8 ms 预算

未达标：冷评估 p50 25.7–74.1 ms、p90 98–105 ms、max 152.6–161.6 ms（两次 lab 实测，§4）。已做查表 / TypedArray /
veil、位图、字色缓存 / 大区域步长采样等优化，但 SVG 光栅化与产品 DOM 的 getComputedStyle 在
当前 lab 里本身就超过 8 ms；暖路径未单独取证，因此不声称达标。

### 6.6 `contrast-probe` 的 2 条 FAIL（lab 伪影）

`--stub-model` 的会话目录里，`*-session.png`（非 6 轮抓图）其实是「恢复的会话」画面：
`light-dark-session` 的固定 hero 矩形量到的是壁纸/占位符（1.05:1），composer 占位符同理（1.16:1）。
这是该 lab 选项的已知伪影（v2.4.0 的同一命令也出现过），不是皮肤回归；6 轮抓图与
`--require-session` 的区域全部有效。探针因此以 `2 FAILURE(S)` 退出，数字见
`screenshots/v2.6.0-session/contrast.json`。

## 7. `npm run check`

- 结果：**全绿（exit 0；207 tests passed, 0 failed）**。
  `build --check` 44 片段一致；`structure --strict` 结构不变量全过；`deps --check` OK
  （759 跨片段引用 / 191 边 / 1409 共享名，基线已随本轮新增的 58→56 `appearanceApplyLift`
  一条边 refresh，见 `docs/DEPS.md`）；`audit` / `check-css`（16 个 CSS 块、101 个自定义属性、
  191142 字符）/ `verify` / `i18n-audit` 全部通过。
- i18n：**zh = en 成对（1508 / 1508，referenced 1134）**，缺项 none，en 无 CJK 泄漏。
- 新增用例：18 个（A1 去闸门、A2 几何 ×2、A3 雾 ×2、A4/A9 字色统计、A7 不变量 ×2、A8 面板合成、
  A5 状态清理、A6 定时器、A2.5 分辨率/诊断、A9 快照/校准 ×3、A9.1 高频壁纸与记录器、A9.2 裁判工具）。
- 单测里的「面板上限 0.4」断言已随 A8 改成 1.0（面板改走同一套 fill-alpha 求解），不是静默改基线：
  对应实现变化写在 RELEASE-NOTES §A8。
- `--tl-surf-fog-scale` 删除后，CSS 自定义属性从 102 个变为 101 个；`--tl-wall-tint` 改为在
  明/暗 token 块里显式声明（默认 = `var(--tl-panel-fill)`），`check-css` 的「used but never
  declared」因此归零。
