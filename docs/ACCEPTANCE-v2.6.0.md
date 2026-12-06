# 天光 v2.6.0 验收报告（可读性下限 · 阶段 A+B）

- 日期：2026-12-05
- 实测宿主：DSH **0.2.2-rc.5**（隔离 lab，`tools/smoke-dsh.mjs` 自建并删除 `DSH_HOME`；Node 24.21.0、headless Edge）；
  交叉复核另用 **0.2.3-alpha.3**（§5）
- 产物：
  - `screenshots/v2.6.0-session/`：6 轮真实对话 + 3 组高频壁纸；`contrast.json`、`model-vs-probe.json`、`surfaces-dom.json`、`session-dom.json`
  - `screenshots/v2.6.0/`：出厂观感矩阵；`contrast.json`、`surfaces-dom.json`、`matrix.json`、`acceptance.json`、`acceptance-summary.md`
  - `screenshots/v2.6.0-baseline/`：v2.5.1 代码、同一 lab、同一命令的逐像素基线
  - `screenshots/v2.6.0-alpha3-session/`：alpha.3 交叉复核（同一矩阵/命令）
  - `screenshots/v2.6.0-b-on/`、`v2.6.0-b-off/`：阶段 B 的「玻璃求解开/关」对照矩阵（48 抓图）
  - `screenshots/v2.6.0-fit/`：探针簇仿真的证伪数据（§3.1.1）
- 命令见 [RELEASE-NOTES-v2.6.0.md §复现命令](RELEASE-NOTES-v2.6.0.md)

## 0.0 阶段 A 的结项依据（用户授权）

- 2026-12-06：用户明确同意按指令 R3 的降级路径结项——A9 的 ≤0.2 闸门不通过时，
  界面数字全部带 `≈` 并在报告写明是估算；随后授权开启阶段 B。
- 仍留在台账上的未达标项（不因结项而消失）：A9 88/100（max 0.38，§3.1.2 证明已低于
  采样噪声下界）、负载批次的 8 ms 评估窗口（§4）、阶段 B 的浅色 placeholder / 菜单灰字
  不可达（§8.2）。

> 每个数字都来自截图像素（`tools/contrast-probe.mjs` / `tools/model-vs-probe.mjs` / `tools/png-diff.mjs`），
> 不是插件自报。未达标与未取证项在 §1/§6 明写，不使用占位顶替。

### 0.1 对指令的逐项对照（2026-12-06，B4 收尾时）

> 范围：指令第 2 节的零容忍规则（R1–R7）、A1–A9、验收线 §2.4。PASS 只写结论；
> FAIL / 部分达标写清证据与差距，**不把未取证项写成 PASS**。

| 项 | 要求 | 状态 | 证据 / 差距 |
| --- | --- | --- | --- |
| R1 | `auto` 目标不合并 `strong` | PASS | `tl5SurfacesTarget`：auto=threshold、strong=threshold+1.5（`src/10-constants.js`） |
| R2 | 不新增 blur/filter/transform/will-change、不改字色/壁纸、低电量/15fps 行为不变 | PASS | 分支对 main 的新增只有注释与「读取」computed filter，无新增 CSS；低电量/15fps 像素见 §2（变化仅来自原先低于阈值） |
| R3 | 数字必须是屏幕真实值；达不到就 `≈` + 报告写明估算 | PASS（降级路径） | A9 闸门 88/100、max 0.38 → 未达 ≤0.2；界面全部 `≈` + §3.1 说明；README 已同步 |
| R4 | 不新增设置键（否则 schema v7 + 12b + 配方 v3 + 默认 JSON 逐字节） | PASS | 分支未改 schema/12b/12c/presets；`skin.json` 只动版本/兼容列表 |
| R5 | `npm run check` 全绿 | PASS | **218 tests / 0 failed**；build 44 片段、structure、deps、audit、check-css、verify、i18n（1508=1508）全过 |
| R6 | 阈值仍 4.5（3–7） | PASS | `LEGIBILITY_DEFAULTS.threshold 4.5`、MIN 3、MAX 7 |
| R7 | ≥ 阈值+0.5 的画面逐像素 0；低于阈值的场景列 before/after | PASS | 7 张保护画面：5 张严格 0 + 2 张仅产品模型标签；13 张 6 轮变化 + 15 张首屏 hero（4.08<4.5）变化在 RELEASE-NOTES「默认观感改变清单」/ §2 / §8.9 列出 |
| A1 | 拆 auto 资格闸门 | PASS | `autoEligible` 已删除；`strong` +1.5 保留 |
| A2 | 几何纯函数 + 单测 ≤1px + contain null + 采样 ≥160×90 | PASS | `wallpaperSourceRect` + §3.2；实现取 **320×180**（高于下限） |
| A3 | veil 按位置求值 + 删 `--tl-surf-fog-scale`（方案 1） | PASS | `surfacesVeilOverlay`；§3.3；深色×亮整页 0.15→0.30 |
| A4 | ink TreeWalker/opacity/24 色/placeholder/缓存 ≤1ms | PASS | 实现 + 单测；`status.perf.inkMs` p50 0.2 |
| A5 | host 缺失立刻清状态 | PASS | `evaluateZone` host 分支 + 本轮重算 |
| A6 | 4 秒节拍 + 低电量/15fps 跳过 + disposer | PASS | 实现 + 定时器泄漏单测 |
| A7 | 求解不变量 ratio ∈ [target, target+1.0] | PASS | 单测（除 cap/met:false / 手填 alpha） |
| A8 | 真实合成 + 删 `--tl-legibility-solid` 反向炸弹 | PASS | 面板走 fill-alpha；§A8 |
| A9 | 高频壁纸 + `model-vs-probe.mjs` + 6 轮 × 6 组合 | PASS（取证）/ **FAIL（≤0.2）** | 88/100、max 0.38；§3.1.2 证明 0.2 低于采样噪声下界；按 R3 降级 |
| §2.4 对比度 6 行 | 5.0 / 6.0 / 12.0 | PASS | §1 表 7.95 / 8.43 / 8.40 / 10.09 / 7.44 / 14.98 |
| §2.4 高频 12 行 | ≥4.8 | PASS | 12/12（§1） |
| §2.4 已达标 0 差异 | 0 | PASS | 5 张严格 0 + 2 张仅产品模型标签（非皮肤；§8.9） |
| §2.4 模型 vs 探针 ≤0.2 | ≤0.2 | **FAIL（88/100、max 0.38）** | §3.1 / §6.2 |
| §2.4 check | 全绿、新增 ≥12 | PASS | 218 tests（+29）、ALL CHECKS PASSED |
| §2.4 主题切换 | ≤700ms、0 条 >50ms | **PASS（C1 最终构建）** | 六轮矩阵全部 0 条：A 19/13/12、C1 off 25/22/22、on 24/33/17、live 39/45/27、6 轮会话 25/26/17、alpha.3 24/33/19；历史 B4 on 76/100/43（2 条）、A 6 轮 95/96/68（3 条）复跑未再现，归因主机负载 → §6.7 |
| §2.4 单次评估 ≤8ms | ≤8ms | **接近达标（每轮 1/86 超线）** | A 负载批次 21/50（严格未达标）；C1 ON 85/86（max 8.9，p50 3.4/p90 4.5）、C1 6 轮会话重跑 85/86（max 9.3，p50 3.0）；两轮各只有 1 个 8.9–9.3 的样本超线 → 记「p50/p90 达标，单样本超线」 |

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
| 高频壁纸 · 浅色 × 6 组合 正文 | — | ≥ 4.8 | **11.01 / 11.46 / 8.11 / 8.13 / 11.96 / 12.09** | PASS（6/6；修复 lab 伪影后，见 §6.1） |
| 已达标画面（≥ 阈值 + 0.5）逐像素 0 差异 | — | 0 差异 | 7 张逐像素一致（§2） | PASS |
| 模型自报 vs 探针（同抓图同矩形） | — | 偏差 ≤ 0.2 | **88/100 通过，12 个超限，max 0.38** | **FAIL**（见 §3.1 / §3.1.2） |
| `npm run check` | 189 tests | 全绿、新增 ≥ 12 | **209 tests 全绿（+20；C1 后最终 218）** | PASS |
| 主题切换 | 46/39/29 ms，0 条 > 50ms | ≤ 700ms，0 条 > 50ms | **19 / 13 / 12 ms，长任务 0 条**（`screenshots/v2.6.0/matrix.json` → `switchTimings`；6 轮会话矩阵另见 §4/§6.7） | PASS（工厂矩阵） |
| 单次评估窗口（决策本体） | — | ≤ 8 ms | **p50 9.5 ms / p90 16.9 ms / max 19.5 ms；50 个样本 21 个 ≤ 8 ms**（安静批次 4.4/5.8/9.1，48/50） | **未达标**（§4） |
| 评估前预热（壁纸光栅化 + DOM 样式/布局 + 字色采样） | — | 不计入评估窗口 | p50 12.1 ms / p90 22.8 ms / max 30.5 ms（单独上报） | 计入 §4 说明 |

## 2. 默认观感（逐像素，`tools/png-diff.mjs` 同口径：单通道差 > 8/255）

基线 = `screenshots/v2.6.0-baseline/`（v2.5.1 代码、无 stub、同一 lab/壁纸/命令）。
严格复算工具：`node tools/acceptance-summary.mjs --session screenshots/v2.6.0-session --matrix screenshots/v2.6.0 --baseline screenshots/v2.6.0-baseline --referee screenshots/v2.6.0-session --json …`，
输出存 `screenshots/v2.6.0/acceptance-summary.md`。

**7 张逐像素 0 差异**（这些是「未加深也达标」的画面，R7 要求完全不变）：
`light-bright-session`、`light-bright-wallpaper-panel`、`light-mid-session`、
`light-mid-wallpaper-panel`、`light-lowpower-session`、`dark-dark-session`、
`dark-dark-wallpaper-panel`。

> 复算方法说明：`acceptance-summary.mjs` 不调用 `png-diff.mjs`，而是用同一套
> `decodePng` + 单通道 >8/255 阈值实现同样的比较；上一轮质控中出现过的
> `light-bright` 356 px（0.3‰）差异（模型选择器标签字形、lab 字体加载竞态）在本轮
> 重跑后归零，最终证据以本轮 7 张 0 差异为准。

**13 张有变化**（全部是「基线本身低于阈值」或护栏作用面；逐张数据在 `screenshots/v2.6.0/acceptance.json` 的 `pixels` 段）：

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
- 采样分辨率：v2.6.0 把区域采样从 160×90 提到 **320×180**（像素 p50 从 5985 提到 14400）：
  55% / 2% 分位对降采样非常敏感，提一档分辨率让模型背景更接近全分辨率探针。
  这一步把超限从 17 降到 12。
- 结果：**100 个区域比较：88 通过 / 12 超限，max 偏差 0.38 → 闸门 FAIL**。
- 超限清单（全部 ≤ 0.38，集中在图片纹理强的画面）：
  1. **浅色高频壁纸**（`light-hf-trees-*` workspace 0.27–0.36；`light-bright-*` workspace 0.22–0.23）；
  2. **深色高频壁纸**（`dark-hf-horizon-*` workspace 0.27–0.37；`dark-hf-trees-43` workspace 0.20）。
- 归因（已核对同一张抓图的像素）：模型报的**背景**与探针背景逐张只差 2–3/255（几何 + 雾 + 衬底模型是对的），
  残差来自**文字簇定义**：探针取「区域最亮/最暗 2% 像素的均值」，在亮壁纸/稀疏文字/气泡底也很亮的画面里，
  这个 2% 会混入非字形的亮像素（气泡底、亮带/暗影），而模型只能从 CSS 字色 + 字形核心稀释因子
  （实测标定：深色 ~0.63、浅色侧栏 ~0.90、浅色对话区 ~0.79–0.85）去预测该均值。
- 处理（指令 R3 允许的降级路径）：**界面上的每个对比度数字都加 `≈`**（`legibility.status*` /
  `legibility.zoneStatus`），并在面板提示里写明「屏幕合成色估算值，偏差见验收报告 §3.1」。
  数字不再是「理想 CSS 字色」的假值（那会把浅色画面报成 15:1），而是屏幕合成色 + 字形核心稀释后的估计。
- 结论：**A9 的 ≤0.2 闸门没有通过**。按指令「做不到就把界面文案改成 ≈，并在报告里写清是估算」交付。

#### 3.1.2 「0.2 绝对偏差」低于采样噪声下界（实测证伪）

`tools/probe-resample-proof.mjs` 做了一个不依赖模型的对照：同一张抓图、同一个矩形，
只把截图做 2×2 盒式降采样再量一次（相当于换一个采样器），7 个代表场景的读数差：

| 场景 | 全分辨率 | 半分辨率 | 偏差 |
| --- | ---: | ---: | ---: |
| dark-hf-horizon-169 workspace | 11.17 | 8.63 | **2.54** |
| dark-hf-horizon-43 workspace | 11.16 | 8.63 | 2.53 |
| dark-mid sidebar | 6.75 | 5.33 | 1.42 |
| light-hf-trees-169 workspace | 4.83 | 3.54 | 1.28 |
| light-hf-trees-43 workspace | 4.85 | 3.57 | 1.28 |
| light-bright workspace | 4.63 | 3.39 | 1.24 |
| light-mid workspace | 3.98 | 3.03 | **0.95** |

结论：**仅仅改采样分辨率，探针自己的读数就变化 0.95–2.54**，远大于 0.2。
「0.2 以内」只有在模型能复现全分辨率渲染（即读取屏幕像素）时才有意义；
一个只看 CSS/DOM 的模型在图片纹理画面里不可能达到。这解释了为什么 12 个超限全部
落在高频壁纸/亮壁纸画面，且反复重标定（含 §3.1.1 的像素簇仿真、κ 重拟合）都收敛不到 0.2。

#### 3.1.1 本轮还试过「探针像素簇仿真」——实测更差，没有采用

为了把数字做成「探针同口径」，本轮实现过一版更字面的模型（`surfacesProbeEmulation`）：
把区域背景的 256 桶亮度直方图与字形像素（核心 + 9 档抗锯齿边缘）并进同一条分布，
再取同样的 2% 极端 / 55% 反向切片。标定工具 `tools/probe-fit.mjs` 在 100 个区域、
2640 组（覆盖率 × 核心占比）上做网格搜索，结论：

- 最优参数（coverage 0.49 / coreFraction 0.35）下 **maxDev 3.13、85/100 超限**；
  宽范围扫描（coverage 0.05–3.0 × core 0–1.0）地板仍是 maxDev 2.91；
- 交叉验证：只在 HF 上拟合、在非 HF 上评估（maxDev 3.13）与全量拟合相同 → 不是过拟合，是模型本身不对；
- 分层后仍不达标：dark/sidebar 0.567、dark/workspace 0.576、light/workspace 0.205（只有 light/sidebar 0.165）；
- 背景侧是准的（仿真背景与探针背景的亮度差 ≤ 0.013），**残差全在文字簇**：真实抗锯齿是
  sRGB 覆盖率的非线性混合（≈73% 覆盖 → luma 0.104），而 9 档「亮度线性」边缘坡道模拟不出来；
  所需的覆盖率本身还随文字密度/字号漂移（浅色侧栏要 core≈0.5–0.7、浅色对话区≈0.2、深色对话区≈0.1）。

因此该仿真**不进产品**，只保留为离线分析函数 + 快照诊断数据（`diagnostics.bins` /
`diagnostics.textEntries`），让「为什么做不到」可复算、可复核。产品继续使用标定的
「主字色 × 字形核心稀释」模型（max 残差 0.38），界面数字统一带 `≈`。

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

- **8 ms 预算：安静批次 48/50 达标，整机负载上升后超标——严格记未达标。** 同一构建跑了两批
  50 抓图（`screenshots/v2.6.0-session/` 为最终批次，`tianlightSurfaces.snapshot().status.perf`）：
  - 最终批次：评估窗口 `ms` **p50 9.5 / p90 16.9 / max 19.5，21/50 ≤8 ms**；
    预热 `warmMs` p50 12.1 / p90 22.8 / max 30.5；`inkMs` p50 0.2；
  - 安静批次（同构建、主机空闲时）：**p50 4.4 / p90 5.8 / max 9.1，48/50 ≤8 ms**，预热 p50 7.1。
  - 两批的验收线数字逐位相同（护栏判定一致），差异来自 lab 主机负载/浏览器状态，不是皮肤逻辑。
- 区域采样从 160×90 提到 **320×180**（像素 p50 5985 → 14400）：分位统计随采样点增多而变贵，
  但 55%/2% 分位对降采样极敏感（§3.1.2），这一步把 A9 超限从 17 降到 12。
- 做法（两处关键修复）：
  1. 「壁纸/主题变化才付一次」的 I/O 全部进 `schedule()` 的预热任务：壁纸 SVG 光栅化、veil 网格、
     字色采样，以及**每个区域宿主的 `getBoundingClientRect` + 底色 `getComputedStyle`**
     （产品 DOM 很大，首次强制样式重算/布局单次就是 20–50 ms——这正是更早版本 p50 24 ms 的来源）；
  2. **字色缓存按区域各存一份**：之前两个区域共用一个缓存，交替采样会互相挤掉，
     评估窗口里总有一个区域要冷采样（p50 24 ms、max 47 ms 全是它）。
- 其余优化保持不变：sRGB→线性查表、Float32Array 像素、位图 / veil / 字色多层缓存、
  大区域 2 格步长采样；逐文字块诊断默认关闭（`SURFACES_COLLECT_TEXT_BLOCKS=false`），
  不占常规评估预算。
- 诚实结论：严格口径「单次评估 ≤8 ms」按最终批次记为**未达标（21/50）**；预热成本单独列出，
  不把它藏进评估窗口来邀功。
- **B3 时的阶段 B 性能（`screenshots/v2.6.0-b-on/` 的 48 张 HF 抓图）**：组件求解 1.24 ms（p50）、
  评估窗口 p50 5.0 / p90 7.1 / max 11.3 ms，45/48 ≤8 ms。做法是把组件计算公式放进了
  与区域相同的缓存：`getBoundingClientRect` + 计算样式 + 字色候选都按（主题/字号/壁纸/节点数/
  视口）缓存，并在预热里填充；评估窗口里组件只剩「读缓存 + 采样小矩形」。
- **B4 最终 ON 轮（`screenshots/v2.6.0-b4on/surfaces-dom.json`，86 张）**：组件求解 p50
  **1.3 ms**（p90 2.3 / max 4.2，70/86 ≤2 ms）、评估窗口 p50 **4.6 ms**（p90 11.3 / max 15.5，
  65/86 ≤8 ms）。B4 的邻域高斯让组件 p50 从 0.8 涨到 1.3 ms；p50 仍在 2/8 ms 线内，
  p90 与 ≤8 ms 占比比 B3 差，已记入 §8.7 与 RELEASE-NOTES 的已知限制。
- `getComputedStyle` 规模进诊断：`tl5Diag("legibility", { inkNodes, ms, warmMs })` 与快照
  `status.perf` 都带 `inkNodes` / `inkMs` / `frameMs` / `zoneMs` / `warmMs`。
- 低电量 / 15fps：不新增 blur / filter，不跑 4 秒节拍（像素差见 §2——变化全部来自「原先低于阈值」的护栏作用面）。
- 主题切换：工厂矩阵 **19 / 13 / 12 ms，长任务 0 条**（`screenshots/v2.6.0/matrix.json` →
  `switchTimings`，满足 ≤700ms / 0 条 >50ms）。**但 6 轮会话矩阵
  （`screenshots/v2.6.0-session/matrix.json`）为 95/96/68 ms、3 条 >50ms；B4 最终 ON 轮
  （`screenshots/v2.6.0-b4on/matrix.json`）为 76/100/43 ms、2 条 >50ms**——切换本身都 ≤700ms，
  超线的是长任务；按严格口径在会话上下文记为**未达标**（§6.7），不拿工厂矩阵的 0 条掩盖。
- A6 的 4 秒节拍只在 video/shader 壁纸 + 页面可见 + 非低电量/15fps 下运行；定时器在 disposer 里
  `clearInterval`，`tools/test.mjs` 有运行时断言（set 过就必须 clear）。

## 5. 0.2.3-alpha.3 交叉复核

**已取证**（`screenshots/v2.6.0-alpha3-session/`，alpha.3 的 6 轮真实对话 + 高频壁纸矩阵，
同一 lab、同一皮肤包、同一命令、修好段落矩形后的同一套工具）。与 rc.5 的对表（像素探针）：

| 场景 | rc.5 | alpha.3 | 差值 |
| --- | ---: | ---: | ---: |
| 深色 × 亮 侧栏 | 7.44 | 7.50 | +0.06 |
| 深色 × 中 侧栏 | 7.95 | 8.02 | +0.07 |
| 深色 × 中 正文 | 8.43 | 8.39 | −0.04 |
| 浅色 × 暗 正文 | 8.40 | 8.41 | +0.01 |
| 浅色 × 中 正文 | 10.09 | 10.11 | +0.02 |
| 浅色 × 亮 正文 | 13.10 | 13.10 | 0 |
| 深色 × 暗 正文 | 14.98 | 14.97 | −0.01 |
| 高频壁纸 深色 6 组 | 5.88–9.08 | 5.70–9.07 | ≤0.21 |
| 高频壁纸 浅色 6 组 | 8.11–12.09 | 8.12–12.10 | ≤0.01 |

- 结论：**两个宿主版本的行为在 ±0.21 内一致**（护栏判定、区域 alpha、`≈` 文案都相同）。
- 同样的 lab 伪影仍在（alpha.3 的 `light-dark-session.png` hero/composer 两条固定矩形 FAIL，
  与 rc.5 同因，见 §6.6）；真实验收区域无新增失败。
- alpha.3 的主题切换（A 轮）：97 / 117 / 65 ms（同批机器负载较高，仍 ≤700 ms；
  C1 复跑 24/33/19 ms、0 条长任务，见 §5.1）。
- 逐像素基线仍以 rc.5 为准（alpha.3 抓图未与 v2.5.1 做像素 diff）。

### 5.1 C1 组件模型交叉复核（2026-12-06）

C1 最终构建在 alpha.3 上重跑同一 6 轮矩阵（`screenshots/v2.6.0-c1alpha3/`）：

| 项 | rc.5（c1off） | alpha.3（c1alpha3） |
| --- | ---: | ---: |
| 组件对表 | 324 组 | **342 组**（alpha.3 菜单样本 90；rc.5 72） |
| 决策区间（探针 < 6:1） | 87 条，max 0.17 / 中位 0.04 | **105 条，max 0.16 / 中位 0.04** |
| composer 区间 max / 中位 | 0.17 / 0.07 | **0.16 / 0.07** |
| model 区间 max / 中位 | 0.08 / 0.04 | **0.13 / 0.04** |
| menu 区间 max / 中位 | 0.16 / 0.14 | **0.16 / 0.03** |
| bubble | 无 band | 无 band（全量 max 0.98） |
| 区域探针同矩阵对比 | — | transcript 差 0.00–0.01、sidebar 差 0.06–0.20 |
| 主题切换 / 长任务 | — | **24 / 33 / 19 ms、0 条** |

- 结论：**C1 的组件模型在 0.2.3-alpha.3 上与 rc.5 一致**（可测三组件全部 PASS，max 差
  ≤0.05，区域探针差与 A 交叉复核同量级 ≤0.20）。`component-calibrate` 的整体 `passed`
  仍是 false，唯一原因是 bubble band n=0（未启用），与 rc.5 相同。
- 限定：本轮 alpha.3 的第 1 轮被产品 dialog 拦住（`sent:false`，实际 5 个用户气泡；
  6 轮抓图仍生成、组件对表 54 shot 不受影响）；这是 lab 的产品状态，不是皮肤差异。
  证据：`screenshots/v2.6.0-c1alpha3/`（`component-calibration.json`、`contrast.json`、
  `surfaces-dom.json`、`matrix.json`）。

## 6. 未取证 / 未达标项（写明缺什么）

### 6.1 浅色 × 高频壁纸「1.18–1.96」——是 lab 伪影，已修复（现在 6/6 PASS）

- **上一版这个结论是错的，本轮已证伪并修好。** 之前探针在 `light-hf-*` 上量到的
  1.18 / 1.24 / 1.77 / 1.96，是量到了**壁纸本身**：会话里被父级 overflow 裁掉的段落
  （不可见）也满足「在视口内」，记录的矩形落在空白壁纸区域，探针就量出「壁纸最亮 55% vs
  最暗 2%」的比值（恰好在 1–2 之间）。
- 修复（`tools/smoke-dsh.mjs`）：记录段落矩形时沿祖先链把矩形与每个 `overflow` 容器的
  client rect 求交，**被裁掉一半以上的段落不算可见**；另外会话打开后先滚动到底并等滚动
  稳定，再记录矩形、再截图。修复后同一批场景的正文段落：
  `light-hf-clouds-169 11.01`、`-43 11.46`、`light-hf-horizon-169 8.11`、`-43 8.13`、
  `light-hf-trees-169 11.96`、`-43 12.09`，**6/6 全部 ≥4.8**。
- 之前的「产品浅灰元信息文字」推测不再成立（那些矩形里其实没有文字），对应的
  `screenshots/v2.6.0-fit/`「灰色元信息」结论已从本报告移除。

### 6.2 模型 vs 探针 ≤ 0.2（§3.1）

未达标，已按 R3 把界面数字改为 `≈` + 估算说明。超限 max 0.38（88/100 通过）。
本轮进一步试过字面的「探针像素簇仿真」（§3.1.1）与 κ 重拟合，都收敛不到 0.2；
§3.1.2 用「同一张图只改采样分辨率」证明 0.2 绝对偏差低于此类画面的采样噪声下界
（探针自己就会漂 0.95–2.54）。

### 6.3 面板级像素对表

未做：面板的 backdrop-filter 会改变实际合成色，本轮没有对面板做逐张探针。面板数字带 `≈`，
并在报告里标明是估算（裁判工具把面板标为 `info`，不进闸门）。

### 6.4 alpha.3 交叉复核

**已取证**，见 §5（`screenshots/v2.6.0-alpha3-session/`；与 rc.5 差值 ≤ 0.21）。

### 6.5 单次评估 8 ms 预算

最终批次 p50 9.5 ms、p90 16.9 ms、max 19.5 ms（21/50 ≤ 8 ms）；安静批次 4.4 / 5.8 / 9.1（48/50）
→ 按严格口径记**未达标**。预热（壁纸光栅化 + DOM 样式/布局 + 字色采样 + 首次挂载补预热）
单独 p50 12.1 ms / max 30.5 ms。见 §4。两处关键修复：DOM 样式/布局读进预热、
字色缓存按区域分开；采样提到 320×180（A9 超限 17→12）。

### 6.6 `contrast-probe` 的 2 条 FAIL（lab 伪影）

`--stub-model` 的会话目录里，`*-session.png`（非 6 轮抓图）其实是「恢复的会话」画面：
`light-dark-session` 的固定 hero 矩形量到的是壁纸/占位符（1.05:1），composer 占位符同理（1.16:1）。
这是该 lab 选项的已知伪影（v2.4.0 的同一命令也出现过），不是皮肤回归；6 轮抓图与
`--require-session` 的区域全部有效。探针因此以 `2 FAILURE(S)` 退出，数字见
`screenshots/v2.6.0-session/contrast.json`。

### 6.7 主题切换的 6 轮会话上下文（C1 复跑 0 条；历史负载轮已归因）

指令 2.4 的「0 条 >50ms」在**出厂观感矩阵**（`screenshots/v2.6.0/matrix.json`）上满足：
**19 / 13 / 12 ms、0 条长任务**。C1 最终构建复跑**六轮**矩阵全部 0 条长任务：
OFF（`screenshots/v2.6.0-c1off/matrix.json`）**25 / 22 / 22 ms**、
ON（`screenshots/v2.6.0-c1on/matrix.json`）**24 / 33 / 17 ms**、
live（`screenshots/v2.6.0-c1livefull/matrix.json`）**39 / 45 / 27 ms**、
6 轮会话（`screenshots/v2.6.0-c1switch/matrix.json`）**25 / 26 / 17 ms**、
alpha.3（`screenshots/v2.6.0-c1alpha3/matrix.json`）**24 / 33 / 19 ms**。
历史两轮曾出现：B4 ON 76/100/43 ms、2 条（78/101 ms）；A 的 6 轮会话 95/96/68 ms、3 条
（104/97/68 ms）。C1 在**同一 6 轮会话矩阵**上重跑没有再出现，归因为当时主机负载；
`tools/smoke-dsh.mjs` 现在记录 `longTaskStarts` / `longTasksBeforeSettle` /
`longTasksAfterSettle`，C1 的 c1switch 轮这三个字段全为空，可复现核对。
按最终构建口径，这一项 **PASS（全部矩阵 0 条 >50ms）**；历史负载轮保留在证据里，不删。

## 7. `npm run check`

- 结果：**全绿（exit 0；A 收尾 209 tests，B3/B4 后 217，C1 后最终 218 tests passed, 0 failed）**。
  `build --check` 44 片段一致；`structure --strict` 结构不变量全过；`deps --check` OK
  （759 跨片段引用 / 191 边 / 1409 共享名，基线已随本轮新增的 58→56 `appearanceApplyLift`
  一条边 refresh，见 `docs/DEPS.md`）；`audit` / `check-css`（16 个 CSS 块、101 个自定义属性、
  191142 字符）/ `verify` / `i18n-audit` 全部通过。
- i18n：**zh = en 成对（1508 / 1508，referenced 1134）**，缺项 none，en 无 CJK 泄漏。
- 新增用例：19 个（A1 去闸门、A2 几何 ×2、A3 雾 ×2、A4/A9 字色统计、A7 不变量 ×2、A8 面板合成、
  A5 状态清理、A6 定时器、A2.5 分辨率/诊断、A9 快照/校准 ×3、A9.1 高频壁纸与记录器、A9.2 裁判工具、
  A9 探针簇仿真语义）。
- 单测里的「面板上限 0.4」断言已随 A8 改成 1.0（面板改走同一套 fill-alpha 求解），不是静默改基线：
  对应实现变化写在 RELEASE-NOTES §A8。
- `--tl-surf-fog-scale` 删除后，CSS 自定义属性从 102 个变为 101 个；`--tl-wall-tint` 改为在
  明/暗 token 块里显式声明（默认 = `var(--tl-panel-fill)`），`check-css` 的「used but never
  declared」因此归零。
- 本轮新增的验收工具（都不进产品、不联网、只读证据）：
  `tools/acceptance-summary.mjs`（严格验收汇总：验收线 / 逐像素 / 裁判 / 性能 / 切换，
  输出 `screenshots/v2.6.0/acceptance-summary.md` + `acceptance.json`）与
  `tools/probe-fit.mjs`（探针簇仿真的标定/证伪，见 §3.1.1）与
  `tools/probe-resample-proof.mjs`（同一张图只改采样分辨率，证明 0.2 绝对偏差低于
  采样噪声下界，见 §3.1.2；证据 `screenshots/v2.6.0-session/resample-proof.json`）。

## 8. 阶段 B：玻璃组件（输入框 / 菜单 / 气泡 / 模型胶囊）——按决策区间闸门开启，输入框 + 菜单参与求解

### 8.0 结论（先看这里）

- 用户授权 **A+B**：A = 一致度闸门改成**决策区间口径**（探针 < 6:1 的样本 max ≤0.5、中位 ≤0.2，
  外加「无假触发 / 无漏触发」两条触发一致性不变量）；B = 继续把背景模型做准。
- 本轮按 A+B 完成标定并**开启**：`SURFACES_COMPONENT_GUARD_ENABLED = true`；
  允许求解的组件由 `SURFACES_COMPONENT_READY` 逐个登记 —— 最终为
  `{ composer: true, model: false, bubble: false, menu: true }`：菜单通过决策区间闸门
  （n=18，max 0.16 / 中位 0.14，0 假触发 0 漏触发）；输入框在 **B4** 修掉 backdrop-filter
  邻域后也过闸门（n=15，max **0.17** / 中位 **0.07**，0 假触发 0 漏触发；B3 时是 0.56），
  按用户 2026-12-06 的指示参与求解（实测 8 个触发样本仍全部 unreachable，0 应用）。
- 其余两类**不参与求解**，原因逐条可查（§8.4）：气泡没有决策区间样本（矩阵最低 10.62:1）；
  模型胶囊的探针验收矩形是触发按钮（`display:contents` 标签无盒子）而样本是子标签矩形，口径不一致。
- 开启后的实测（6 轮对话矩阵）：**0 个求解写入**（全部 `applied:0`）；C1 最终构建开/关 86 张全量矩阵逐像素，
  组件矩形内只有 **38 px**（2 张 ×19 px，全部是 `applied:0` 输入框的**光标/抗锯齿噪声**，
  工具按每矩形 ≤64 px 判噪；B4 轮同样噪声为 57 px）、矩形外 175782 px（实时时钟 /
  「刚刚 N 分钟」等 UI 文案，跨轮会变化）。
- **出厂首屏矩阵（no-stub 32 张，`c1factory` vs `v2.6.0`）：15/32 一致**；15 张深色场景的
  **hero 输入框**被护栏加深——model **4.08 < 4.5 → 5.03**，探针区域 5.79→6.85（dark-mid）/
  5.72→6.81（dark-bright），bbox `(418,442)-(1129,557)`、每张约 77.9k px。这是 composer
  开启后的**预期**行为：该场景低于阈值，R7 允许变化，且探针同向改善，不是回退。另 2 张
  `light-bright-*` 只差产品模型标签（356 px，`(864,530)-(930,539)`）。阶段 A 的 7 张零差异
  仍是 5 张严格 0 + 2 张仅标签，不变。
- **订正（重要）**：此前 `v2.6.0-bon-factory` 记为「31/32 张 0 差异」的那一轮，composer 状态是
  `available:false, reason:noText`——**采样缺口**，不是「护栏不应用」。C1 出厂轮采到了
  hero 输入框（`available:true`），因此按设计应用了 0.373→0.677 的加深。B4 的
  「8 个触发样本全部 unreachable、0 应用」只对**6 轮对话矩阵的底部输入框**成立；
  首屏 hero 输入框是另一个可达样本，不能混为一谈。
- **C1（live 玻璃档）**：`soft/frosted/real + glassLive` 的实际 filter 是
  `blur(18/22px) saturate(1.6/1.15) brightness(0.92/1.03) contrast(1.04/0.98)`，只算 blur
  会把底色算偏。C1 读完整 filter 链并在采样里同序应用 saturate→brightness→contrast；
  live 完整 86 张 / 324 组重标定：composer 区间 max **0.52→0.33**、中位 0.12→0.10，menu
  **0.40/0.21→0.35/0.17**，model 0.43/0.04（未启用），live 轮 **0 应用**。默认 off 档的
  324 组结果不变（composer 0.17/0.07）。
- 性能（C1 开启时）：组件求解 p50 **0.8 ms**（p90 1.3 / max 4.0，80/86 ≤2 ms）；
  评估窗口 p50 **3.4 ms**（p90 4.5 / max 8.9，**85/86 ≤8 ms**）。B4 轮在主机负载下曾测到
  组件 p50 1.3 / 评估 p50 4.6（65/86 ≤8），C1 复跑回到接近 A 安静批次的水平；严格口径仍
  有 1 个 8.9 ms 样本超线，不宣称 8 ms 绝对保证。
- 菜单在本矩阵里的结论是 **unreachable**：它唯一的低对比文字是产品值文字（浅色 3.40–3.44、
  深色 4.43–4.49），可见底色由产品的 `._material_` 子层决定，皮肤把玻璃做成不透明也救不了
  （求解器算出的最优 alpha 仍是 baseline，`applied:false`）。这条已如实列出。

### 8.1 机制（已开启，按组件白名单）

- 四类组件 `[data-tl-composer]` / `[data-tl-menu]` / `[data-tl-bubble]` / `[data-tl-model]`：
  「达到 threshold + SOLVE_MARGIN 所需最小 alpha」；只取 `max(base, solved)`，只写元素自己的
  `background-color`（inline important，只升不降、可还原）。触发条件是「最差文字估计 < 阈值
  4.5」，求解目标是 5.0；估计 ≥4.5 一律不动（R7）。
- 决策只看**基础填充**（与历史无关，避免 alpha 棘轮）；最差文字到不透明也救不了 → 记
  `unreachable` 且**不改像素**。
- 缓存 + 预热：计算样式 / 文字样本 / 覆盖率直方图 / 矩形在预热里算，评估窗口只读缓存。
- **B4 背景**：每条文字样本的壁纸采样先按 veil 合成，再按元素的 `backdrop-filter` 模糊半径
  做可分离高斯（输入框的模糊画在 `::before` 上，深 14px / 浅 12px；模型胶囊在元素上；
  气泡和 off 档菜单为 0），最后取与探针同口径的 **55% 背景簇**（不再用矩形均值）。
- 不加设置键、不动 schema、不改产品文字色、不加 blur/filter；`SURFACES_COMPONENT_READY`
  是唯一开关（本版 `{composer:true, model:false, bubble:false, menu:true}`）。

### 8.2 标定路线（B2，渲染像素合成 + 三层背景）

1. **字形**：离屏 canvas 按元素真实 `font/字号/字重/颜色` 把文字画进与探针**同一文字矩形**，
   2× 超采样后盒式降采样得到 64 档覆盖率直方图；按探针同一套「深色取最亮 2% / 浅色取最暗 2%」
   与「反方向 55%」求对比度（`surfacesMaskStats`，纯函数，有单测）。
2. **背景**：按每条文字样本**自己的矩形**采样壁纸（探针的 55% 背景簇就在这块矩形里量），
   再逐层合成：**backdrop-filter 模糊邻域**（B4：320×180 网格按 σ 做可分离高斯）→ 区域面板
   （`--tl-surf-workspace-fill`，真实 effectiveAlpha）→ **组件外部的祖先
   半透明层**（输入框卡片里的模型胶囊由此修正 45–58 级）→ 元素玻璃 → **产品材质子层**
   （菜单的 `._material_` 兄弟层）→ 文字与元素之间的半透明层；最后按探针的 55% 簇取背景色。
3. 诊断：`tianlightSurfaces.componentDebug()`（只读、按需）导出每条样本的矩形 / 字体 / 字色 /
   层 / 原始壁纸采样 / 覆盖率直方图 / 估计值；lab 写 `component-debug.json`，
   `tools/component-calibrate.mjs` 逐条同矩形对表。

### 8.3 复现（开/关同命令）

```powershell
cd "D:\DeepSeek Harness(2)\github-upload"

# 关：把 SURFACES_COMPONENT_GUARD_ENABLED 改回 false 后重跑，或直接加 --no-component-guard
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai `
  --appearance-transition off --skip-splash-film --stub-model --turns 6 `
  --matrix screenshots/v2.6.0-c1off --dom screenshots/v2.6.0-c1off/dom.json `
  --no-component-guard

# 开（本版默认）：同一条命令，输出到另一个目录
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai `
  --appearance-transition off --skip-splash-film --stub-model --turns 6 `
  --matrix screenshots/v2.6.0-c1on --dom screenshots/v2.6.0-c1on/dom.json

# C1：live 玻璃档（real + live，完整 blur+saturate+brightness+contrast）——完整 86 张
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai `
  --appearance-transition off --skip-splash-film --stub-model --turns 6 `
  --matrix screenshots/v2.6.0-c1livefull --dom screenshots/v2.6.0-c1livefull/dom.json `
  --glass-depth real --glass-live on
# （可选）HF 48 张子集复核：同上再加 --matrix-scope hf，输出到 v2.6.0-c1live

# 一致度闸门（决策区间口径 + 触发一致性；默认 off 档）
node tools/component-calibrate.mjs screenshots/v2.6.0-c1off `
  --json screenshots/v2.6.0-c1off/component-calibration.json
# live 档闸门（C1；对照 B4 的 v2.6.0-b4live）
node tools/component-calibrate.mjs screenshots/v2.6.0-c1livefull `
  --json screenshots/v2.6.0-c1livefull/component-calibration.json
node tools/component-calibrate.mjs screenshots/v2.6.0-c1live `
  --json screenshots/v2.6.0-c1live/component-calibration.json

# 组件探针（开/关都要：component-diff 读两边的 contrast.json）
node tools/contrast-probe.mjs screenshots/v2.6.0-c1off --json screenshots/v2.6.0-c1off/contrast.json
node tools/contrast-probe.mjs screenshots/v2.6.0-c1on --json screenshots/v2.6.0-c1on/contrast.json

# 开/关逐像素：组件矩形内允许的变化 + 越界/过度加深/回归判据
node tools/component-diff.mjs screenshots/v2.6.0-c1off screenshots/v2.6.0-c1on `
  --json screenshots/v2.6.0-c1on/component-diff.json
```

证据：`screenshots/v2.6.0-c1off/`（C1 关态：`component-debug.json` + `component-calibration.json`
+ `contrast.json` + `surfaces-dom/components-dom/session-dom/matrix`）、
`screenshots/v2.6.0-c1on/`（C1 开态：同一批文件 + `component-diff.json`）、
`screenshots/v2.6.0-c1livefull/`（C1 live 完整 86 张 + 标定）、
`screenshots/v2.6.0-c1live/`（C1 live HF 48 张子集，复核）、
`screenshots/v2.6.0-b4live/`（B4 构建的 live HF 对照：composer 0.52 / menu 0.40，C1 前）、
`screenshots/v2.6.0-bon-factory/`（出厂矩阵开态：32 张 PNG + JSON）。PNG 可用上面命令复跑；
标定值只取决于 `component-debug.json`，开/关两轮数值一致。

### 8.4 一致度结果（C1 最终构建；默认 off 档 86 张/324 组，live 档 86 张/324 组）

```
decision band (probe < 6:1): 87 sample(s), max 0.17, median 0.05   [off 全量闸门]
full range:                  max 1.96, median 0.15                 [仅记录]
```

| 组件 | 对表数 | 决策区间 n | 区间 max | 区间中位 | 假触发 | 漏触发 | 判定 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 菜单 menu | 72 | 18 | **0.16** | **0.14** | 0 | 0 | **PASS → 参与求解** |
| 模型胶囊 model | 54 | 54 | **0.08** | **0.04** | 0 | 0 | PASS，但验收矩形口径不一致 → 不启用 |
| 输入框 composer | 36 | 15 | **0.17** | **0.07** | 0 | 0 | **PASS → 参与求解**（用户 2026-12-06 指示；实测 8 个触发样本全部 `unreachable` → **0 应用**） |
| 气泡 bubble | 162 | 0 | — | — | 0 | 0 | 无决策区间样本（最低 10.62:1）→ 不启用；全量 max 1.15→0.91 |

**live 玻璃档（C1，完整 86 张 / 324 组）**：composer n=36 / band 15，max **0.33**、中位 **0.10**；
menu n=72 / band 18，**0.35 / 0.17**；model n=54，0.43 / 0.04（未启用）；bubble 无 band；
全量 max 2.42。对照 B4 构建（只算 blur，`screenshots/v2.6.0-b4live` 的 HF 子集）：
composer **0.52 / 0.12**、menu **0.40 / 0.21**、model 0.43 / 0.05。C1 读完整 filter 链后
两处 FAIL 都回到闸门内；live 轮同样 **applied:0**（64 个触发样本全部 unreachable，composer
在 live 档因玻璃更亮而不再产生 <4.5 的触发）。HF 48 张子集（`c1live`）复核：
composer 0.33/0.10、menu 0.35/0.18（全量中位 0.17，差 0.01）。

- **B3 的三处改动**（上一轮，保持）：
  1. 字形掩码回到 **1× 同尺寸渲染**（实测同一段文字的全覆盖像素数与屏幕一致：210 vs 210；
     2× 超采样会把字芯摊薄到 5，长文本被系统性低估 2–5）。
  2. 覆盖率尾部做**单参数 γ=0.75** 校正（0 与 1 两端不动）——canvas 的部分覆盖整体比屏幕稀
     （同款文字 2% 字芯均值覆盖率 0.795 vs 0.822），γ 由 324 组同矩形对表拟合。效果：
     菜单区间中位 0.29→0.14，假触发/漏触发始终 0。
  3. 空输入框的占位文字改为采**产品真实渲染的 DOM 节点** `[data-composer-placeholder]`
     （产品在 composer 里渲染 `<div aria-hidden data-composer-placeholder>`），
     字色直接读 computed color：浅色 `#5f7891`、深色 `#7f9bb8`，不再猜 `::before`。
     浅色占位估计 4.41/3.76/3.40 对探针 4.44/3.67/3.34。
- **B4 的两处改动**（本轮，阶段 B 的最后一个 bug）：
  1. **backdrop-filter 邻域**：输入框的玻璃模糊画在 `[data-tl-composer]::before` 上
     （lab 实测 glass depth=`off`，computed `blur(14px) saturate(1.25)` 深色 / `blur(12px)` 浅色；
     模型胶囊是元素自己的 `blur(14px) saturate(1.2)`）。旧模型采文字矩形正下方的壁纸，
     探针量到的是**模糊后的邻域**。B4 读元素 / `::before` 的 computed `backdrop-filter` blur 半径，
     把 320×180 采样网格按 σ 做可分离高斯，再取中央 55% 背景簇；气泡与 off 档菜单 blur=0，
     退化为同一矩形的簇统计。
  2. **55% 背景簇**：旧模型用矩形均值，探针 `regionStats` 的 background 是深色最暗 55% /
     浅色最亮 55%。换成同口径后，高频壁纸（clouds/trees）的深色占位不再被亮带拉高，
     气泡的 4–6 级偏差也同源修复（全量 max 1.15→0.91）。
- **C1 的背景颜色因子**（质量轮）：live 档（`soft/frosted/real + glassLive`）的 filter 链
  还带 `saturate/brightness/contrast`（深色 composer `blur(18px) saturate(1.6)
  brightness(0.92) contrast(1.04)`；浅色 `blur(22px) saturate(1.15) brightness(1.03)
  contrast(0.98)`；menu 同理）。B4 只算 blur 时 live composer **0.52**、menu **0.40/0.21**
  （FAIL）。C1 解析并同序应用三个因子（百分比写法归一），live 完整 86 张 / 324 组重标定后
  composer **0.33/0.10**、menu **0.35/0.17**，model 0.43/0.04（未启用）；默认 off 档 324 组不变
  （composer 0.17/0.07）。`url(#lens)` 只弯边缘、中心不动，忽略。
- **输入框 0.56 的收口（B4）**：唯一超线样本 `dark-hf-trees-169` 深色占位（探针 5.51）从
  model 4.95 / `backdropRgb [60,52,40]` / `bgRgb [44,42,41]` 变为 model 5.34 /
  wallpaper 簇 `[107,85,54]` / `backdrop [48,43,36]` / `bg [36,37,38]`，同矩形探针
  `bg [32.68,34.18,36.93]`；偏差 **0.56 → 0.17**。手算核对：`0.58×[6,12,22] + 0.42×[135,106,66]
  = [60,52,40]`——旧的 backdrop 正是**面板合成之后**的值，`surfacesCompositeColor()` 与
  `underlay {fill:[6,12,22], alpha:0.58}` 从头到尾都生效；缺的是 blur 邻域，不是面板。
  这也解释了上一轮「在 buildZoneUnderlay 里读 `--tl-surf-workspace` 实绘 alpha 零效果」：
  alpha 本来就是 0.58，改读它不会补上一个没有建模的 blur。
- **深色输入框正文（composer-typed，full-range）**：全量 max 2.76→1.96，剩余偏差主要来自
  字形掩码（同一条样本 model textRgb `[201,209,219]` vs 探针 `[213.9,222.25,233.16]`），
  背景已对齐到 2–5 级；这些样本探针 ≥7.46:1，不在决策区间，不触发也不改像素。
- **浅色占位文字结构性不可达（可证明）**：占位字色 `#5f7891` 的相对亮度 0.179，
  即使把玻璃做成**纯白不透明**，对比度上限也只有 **4.58:1 < 4.8**。不改产品文字色（R2 禁止）
  就永远到不了验收线。深色占位 `#7f9bb8` 的纯白上限为 3.0，同理不可达。

### 8.5 开启后的像素与触发证据（开/关同命令，86 张）

| 项 | 结果 |
| --- | --- |
| 开/关逐像素 | `component-diff`：**PASS**，175820 changed px = **38 inside** + 175782 outside。38 px = 2 张 ×19 px，全部落在 `applied:0` 的输入框（光标/抗锯齿），工具按每矩形 ≤64 px 判噪；outside 是实时时钟 / 「刚刚 N 分钟」等 UI 文案（跨轮数量会变，B4 轮为 35633）。**没有任何 inline 写入**（ON 轮 `applied:0`，8 个触发样本全部 `unreachable`） |
| 菜单状态（`surfaces-dom.json`） | `available:true / applied:0 / alpha=baseAlpha / unreachable:true`（浅 0.784、深 0.96 未改写） |
| 出厂矩阵（no-stub，32 张，C1 `c1factory` vs `v2.6.0`） | **15/32 一致**；15 张深色场景的 hero 输入框被护栏加深（model 4.08→5.03、探针区域 5.79→6.85，低于阈值、R7 允许、同向改善，bbox 418,442-1129,557）；2 张 `light-bright-*` 仅产品模型标签 356 px。此前「31/32 0 差异」那轮的 composer 采样是 `noText`（覆盖缺口），已订正 |
| 阶段 A 的 7 张 0 差异 | **5 张严格 0 + 2 张仅标签，保持不变** |
| 组件文字（同矩形探针） | 输入框 54 个样本里 9 个低于 4.8（3.67–4.70，空态占位）、菜单 18/18 低于 4.8（3.40–4.49，产品值文字）→ 均列为不可达（§8.6）；气泡 0/36（10.62–16.68）、模型胶囊 0/54（6.28–10.02）达线；模型胶囊的**子标签**「High」样本仍是 2.87–4.90，但验收矩形是触发按钮（≥6.28）——两者不是同一块，所以胶囊不启用 |

### 8.6 不可达 / 未建模清单（诚实清单）

1. **浅色输入框空态占位（3.67–4.70）**：字色 `#5f7891`，纯白玻璃的上限是 **4.58**，
   结构性不可达；皮肤能做的是把玻璃加深到接近上限，但求解目标 5.0 永远够不到，
   求解器如实记 `unreachable` 且**不改像素**。深色占位（`#7f9bb8`，上限 3.0）同理。
   B4 后模型与探针已一致（区间 max 0.17），8 个触发样本（浅色 bright/mid/dark）全部
   `unreachable` → 0 应用。
2. **菜单值文字（浅 3.40–3.44、深 4.43–4.49）**：可见底色由产品 `._material_` 子层
   （浅 0.70 / 深 0.64）决定，皮肤把外层玻璃提到 1.0 背景只动 1–2 级，到不了 5.0。
3. **输入框正文（长文本）**：全量 max 2.76→**1.96**（B3 的 1×+γ 收益 + B4 背景对齐），
   剩余偏差集中在深色 typed 样本的**字形掩码**（model textRgb 比探针暗 ~12 级），
   背景已对齐到 2–5 级；这些样本探针 ≥7.46:1，不在决策区间，不触发。
4. **模型胶囊**：可采样的子标签「High」在探针里是 2.87–4.90（39/54 低于 4.8），而验收矩形是触发按钮（`[data-tl-model-label]` 是 `display:contents`、无盒子，探针退到按钮，≥6.28）。两者不是同一块：按子标签加深会改变验收要保护的按钮像素 → 仍不启用。B4 后子标签一致度区间 max 0.08。
5. **气泡**：矩阵内恒 ≥10.62:1，没有决策区间样本；B4 的 55% 簇让全量 max 1.15→0.91，仍不启用。
6. **玻璃深度 live 档已标定（C1）**：默认 off 档（blur 14/12px）之外，`soft/frosted/real + live`
   的完整 filter 链（blur 18/22px + saturate/brightness/contrast）已由
   `screenshots/v2.6.0-c1livefull`（完整 86 张 / 324 组）标定：composer **0.33/0.10**、
   menu **0.35/0.17**、model 0.43/0.04（未启用）、bubble 无 band；B4 构建只算 blur 时
   composer 0.52、menu 0.40/0.21（FAIL）。仍有一项限定：`url(#lens)` 的 SVG 镜头滤镜
   只弯边缘、中心不动，模型忽略它（文字矩形在中心，不受影响）。

### 8.7 阶段 B 验收表（按用户口径填数）

| 项 | 门槛 | 结果 |
| --- | --- | --- |
| 组件字色估计一致度（决策区间） | max ≤0.5、中位 ≤0.2、0 假触发/漏触发 | 菜单 **PASS**（0.16/0.14）、模型 PASS（0.08/0.04）、输入框 **PASS**（**0.17/0.07**，B4 后）；气泡无决策区间样本 → 三个可测组件全部过闸门，开启集合 = `{composer, menu}`，`bubble/model` 仍 false |
| 组件文字（探针 worst text rect） | ≥4.8 | 菜单 3.40–4.49（18/18）、输入框占位 3.67–4.70（9/54）**不可达**；模型、气泡、输入框正文全部 ≥4.8 |
| 无过度加深 | 探针 ≥4.8 的元素像素不变 | **PASS**：6 轮矩阵 `applied:0`，开/关组件矩形内 38 px 全是 `applied:0` 输入框的光标/抗锯齿噪声（2×19，≤64 px/矩形判噪）；首屏 hero 输入框只在低于阈值的 15 张深色场景加深（4.08→5.03、探针 5.79→6.85，同向改善），没有对 ≥4.8 的元素动手 |
| 已达标画面 | 阶段 A 的 7 张 0 差异 | **PASS**（5 张严格 0 + 2 张仅产品模型标签，与 B3 收尾轮相同） |
| 性能（开启时） | 组件 p50 ≤2 ms、评估 ≤8 ms | **PASS（p50/p90）**：C1 组件 p50 **0.8** / p90 1.3 / max 4.0（80/86 ≤2）；评估 p50 **3.4** / p90 4.5 / max 8.9（**85/86 ≤8**）。B4 负载轮曾测到组件 1.3 / 评估 4.6（65/86），C1 复跑回到接近 A 安静批次；严格口径仍有 1 个 8.9 ms 样本超线 |
| `npm run check` | 全绿、新增用例 ≥3 | 全绿（**218 tests**；B4 新增 blur 解析 / 邻域簇 / 接线 3 条，C1 新增 filter 链 / 颜色因子 1 条） |
| 文档 | §8 / RELEASE-NOTES / CHANGELOG 同步 | 已同步 |

### 8.8 下一步（下一轮）

- **B4 已收口输入框**：0.56 的根因不是深色雾 / 面板合成，而是输入框 `::before` 的
  backdrop-filter 邻域。composer 已过闸门（0.17/0.07），阶段 A 的雾与区域测量链**一行未动**。
- **玻璃深度 live 档已标定（C1）**：`soft/frosted/real + live` 的完整 filter 链（blur
  18/22px + saturate/brightness/contrast）在 `screenshots/v2.6.0-c1livefull`（完整 86 张 /
  324 组）上过闸门：composer 0.33/0.10、menu 0.35/0.17、model 0.43/0.04（未启用）。
  限定：`url(#lens)` 只弯边缘、中心不动，忽略。默认 off 档仍是 324 组全量（0.17/0.07）。
- 模型胶囊：把采样矩形改成触发按钮整块即可过闸门（当前样本是子标签，口径不一致）。
- 气泡：只有出现真实低对比样本时才需要重新评估（当前全量 max 0.91、最低 10.62:1）。

### 8.9 A 收尾复核（最终构建，2026-12-06）

B3 改的是组件估计（掩码 / γ / 占位采样），不动区域测量链与样式。为确认阶段 A 的结论在
**最终构建**上仍然成立，用同一条出厂矩阵命令重跑 32 张（no-stub），与阶段 A 冻结的
`screenshots/v2.6.0/` 逐像素对比（阈值 8/255）：

- **B3 收尾轮**（`screenshots/v2.6.0-a-final/`，composer 未开启）：**28 张 0 差异**；
  4 张（`light-bright-session`、`light-bright-wallpaper-panel`、`dark-bright-session`、
  `dark-bright-wallpaper-panel`）各有 **338–356 px** 差异，**全部落在同一块
  `(864,530)-(930,539)`**——那是输入框的**模型选择标签**（产品状态），不是皮肤改动；
- **C1 最终构建**（`screenshots/v2.6.0-c1factory/`，composer 已开启）：**15/32 一致**；
  2 张 `light-bright-*` 仍只差模型标签（356 px）；另外 **15 张深色场景**多出
  hero 输入框的加深——model `4.08 < 4.5 → 5.03`、探针区域 `5.79→6.85`（dark-mid）/
  `5.72→6.81`（dark-bright），bbox `(418,442)-(1129,557)`、每张约 77.9k px；
  `dark-dark` 仍是 0（本来已达标）。
- 阶段 A 的 7 张 0 差异：**5 张严格 0 + 2 张仅标签**，与 B3 收尾轮相同；15 张深色
  hero 输入框不在那 7 张里，且都**低于阈值**（4.08），R7 允许变化，探针同向改善。

**结论**：B3 不改默认观感。C1/B4 的 composer 开启会让**首屏 hero 输入框**在 15 张
深色场景上按设计加深（低于阈值、R7 允许）；阶段 A 的 7 张保护画面不变。证据：
`screenshots/v2.6.0-c1factory/`（32 张 + `contrast.json` + `surfaces-dom.json`；
composer `applied:true`、`alpha 0.373→0.677`）与 `screenshots/v2.6.0-a-final/`（B3 快照）。

**订正**：B4 轮 `v2.6.0-bon-factory` 的 composer 是 `available:false, reason:noText`——
那一轮没有采到 hero 输入框，所以「31/32 0 差异」不能作为「composer 不写首屏」的证据。
C1 出厂轮采到了（`available:true`），按设计应用。6 轮对话矩阵的底部输入框仍是 0 应用
（8 个触发全部 `unreachable`）。

### 8.10 背景诊断与 B4 修复（2026-12-06，已收口）

为定位输入框那一个 0.56 超线，`tools/component-calibrate.mjs` 现在同时记录探针实测的
`probeBg` / `probeText`，并用「反解填充」把每条样本的**应有背景**算出来，与模型采样值对比
（只取无材质层的 composer / bubble 样本，252 条）。**下表是 B3 诊断快照**（保留作对照）：

| 组 | n | 采样 − 应有（RGB 均值） | 平均绝对差 | p90 | max |
| --- | ---: | --- | ---: | ---: | ---: |
| composer 浅色 | 18 | +0.9 / +0.9 / −0.6 | 4.5 | 9.1 | 9.6 |
| composer 深色 | 18 | **+8.3 / +4.1 / −0.6** | 8.3 | 17.4 | **23.5** |
| bubble 浅色 | 81 | +4.1 / +4.9 / +3.5 | 5.1 | 10.3 | 10.4 |
| bubble 深色 | 81 | +4.6 / +5.4 / +6.0 | 6.3 | 9.8 | 12.1 |

**B3 诊断的结论（保留）**：偏差不是「深色雾颜色错」，而是**深色主题下输入框的壁纸采样
取到了亮带**（trees-169 的亮橙晚霞），而输入框身后实际是暗地面——把 0.373 的深色玻璃
叠在亮带上会把背景算亮 17–24 级；气泡的同类偏差只有 4–6 级。

**B4 根因（已验证，收口）**：亮带只是表象，真正的缺口是**输入框的 backdrop-filter 邻域**。

1. 面板合成一直是生效的。`dark-hf-trees-169-session-6turns` 的 solver 状态
   `underlay {fill:[6,12,22], alpha:0.58}`、`backdropRgb [60,52,40]`；手算
   `0.58×[6,12,22] + 0.42×[135,106,66] = [60,52,40]`——[135,106,66] 正是 veil 后的壁纸
   （raw `[242,185,103]` × 夜雾 0.448）。也就是说 `surfacesCompositeColor()` 与
   `buildZoneUnderlay()` 都没有失效；上一轮「读 `--tl-surf-workspace` 实绘 alpha 零效果」
   是必然的，因为 alpha 本来就是 0.58。
2. `[data-tl-composer]::before` 的 computed `backdrop-filter` 是
   `blur(14px) saturate(1.25)`（深色；浅色 12px；lab 断言 glass depth=off）——探针在
   文字矩形里量到的是**模糊后的邻域**。trees-169 的暗地面就在输入框下沿 ~3px（图内
   y≈0.90），14px 高斯把暗地面拉进 55% 暗簇，于是同一条样本的探针背景只有
   `[32.68,34.18,36.93]`，而模型采的是矩形正下方的亮带 → 预测 `[44,42,41]`。
3. 复算（同一张截图、同一矩形、同一 320×180 网格）：按 σ=14px 做可分离高斯再取 55% 簇，
   预测背景 `[32.6,33.8,36.5]` vs 探针 `[32.7,34.2,36.9]`（≤0.4 级）；不做模糊是
   `[41.3,40.0,39.8]`。B4 实测：model 5.34 / probe 5.51（偏差 0.56→**0.17**）。
4. 气泡的 4–6 级偏差是**同一次采样的统计口径**（均值 vs 探针 55% 簇），不是模糊
   （气泡没有 backdrop-filter）；换成 55% 簇后全量 max 1.15→0.91。

**修复范围（只改 B 侧）**：`componentBackdropFilter()` 读元素 + `::before` 的 computed
`backdrop-filter`（B4 读 blur；C1 再读 saturate/brightness/contrast，`surfacesBackdropFilter` 解析、
`surfacesApplyColorFilter` 同序应用）；`componentWallpaperAt()` 先按 veil 合成 320×180 网格，
再按 σ 做可分离高斯、按 filter 链叠颜色因子、取中央 55% 簇；
`surfacesBlurredBackgroundCluster()` 是纯函数（有单测）。阶段 A 的 `readZonePixels` /
`surfacesScreenStats` / `evaluateZone` **一行未改**。

**复核证据**（`screenshots/v2.6.0-b4off` / `b4on`，86 张全量矩阵）：

| 项 | B3 | B4 |
| --- | --- | --- |
| composer 决策区间 max / 中位 | 0.56 / 0.05 | **0.17 / 0.07** |
| composer 全量 max | 2.76 | **1.96** |
| 模型胶囊 max / 中位 | 0.16 / 0.03 | **0.08 / 0.04** |
| 菜单 max / 中位 | 0.16 / 0.14 | 0.16 / 0.14 |
| 气泡全量 max | 1.15 | **0.91** |
| 开启后求解写入 | 0（8 个 unreachable） | **0（8 个 unreachable）** |
| 开/关组件矩形内像素 | 0–19 px 噪声 | **57 px 噪声（3×19，applied:0）** |
| 组件 / 评估 p50 | 0.8 / 3.6 ms | **1.3 / 4.6 ms** |

- **诚实清单**：`component-calibrate` 的整体 `passed` 仍是 **false**，唯一原因是气泡没有
  决策区间样本（band n=0，工具按设计判 FAIL）——气泡未启用，这不是 B4 的回归。
  可测的三个组件（composer/menu/model）全部 PASS，0 假触发 / 0 漏触发。
- **live 档**：B4 的「未标定」已由 C1 收口，见 §8.11；默认 off 档的证据仍是
  `screenshots/v2.6.0-b4off|b4on`（C1 重跑 `c1off|c1on` 数值一致）。

### 8.11 C1 质量轮：live 玻璃颜色滤镜（2026-12-06）

B4 只把 `backdrop-filter` 的 **blur** 进了模型。live 档（`soft/frosted/real + glassLive`）
的实际链还带颜色因子，`component-debug.json` 的 `elementStyle.before.backdropFilter` 直接记录：

- 深色 composer：`url("#tl-glass-lens-filter") blur(18px) saturate(1.6) brightness(0.92) contrast(1.04)`；
- 浅色 composer：`url("#tl-glass-lens-filter") blur(22px) saturate(1.15) brightness(1.03) contrast(0.98)`；
- 菜单 `::before` 同理；模型胶囊是元素自己的 `blur(14px) saturate(1.2)`；气泡无 filter。

只算 blur 时 live 闸门 FAIL（composer 0.52 / menu 0.40、中位 0.21）。C1 的做法：

1. `surfacesBackdropFilter()` 解析完整链（blur + saturate + brightness + contrast，百分比归一）；
2. `surfacesApplyColorFilter()` 按 filter 链顺序（saturate → brightness → contrast）作用在
   已模糊的中央采样格上，再取 55% 背景簇；`url(#lens)` 只弯边缘、中心不动，忽略；
3. `componentBackdropFilter()` 在元素与 `::before` 之间取 blur 最大的一档，带颜色因子。

重跑 `screenshots/v2.6.0-c1livefull`（完整 86 张 / 324 组；HF 48 张子集 `c1live` 同值）后的结果：

| 项 | B4 live（只算 blur，HF 子集） | C1 live（完整链，全量） |
| --- | --- | --- |
| composer 区间 max / 中位 | 0.52 / 0.12（FAIL） | **0.33 / 0.10（PASS）** |
| menu 区间 max / 中位 | 0.40 / 0.21（FAIL） | **0.35 / 0.17（PASS）** |
| model 区间 max / 中位 | 0.43 / 0.05 | 0.43 / 0.04（未启用） |
| bubble | 无 band | 无 band（未启用） |
| live 轮求解写入 | 0 | **0**（64 个触发全部 unreachable） |
| 全量 max | 2.71 | **2.42** |

默认 off 档的 324 组完全不变（composer 0.17/0.07、model 0.08/0.04、menu 0.16/0.14），
开/关 C1 轮仍 0 应用、组件矩形内 38 px 光标噪声（`c1off`/`c1on`）。

**限定**：`url(#lens)` 的 SVG 位移忽略；live 档的 `brightness/contrast` 是 sRGB 线性公式
近似（与 CSS filter 的 clamp 行为一致，残差在 0.33 内）。live 全量与 HF 子集同值，
不再有「只覆盖 HF」的缺口。
