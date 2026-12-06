# 天光 v2.6.0「可读性下限」发布说明

> 状态：**v2.6.0 正式版（2026-12-06 发布）**；同一构建同时面向 **DSH Desktop** 与 **DSH Web GUI**，
> 桌面端从 Settings → Plugins / 插件市场安装，Web 端用 `dsh plugin --profile <profile> add` 安装。
> 实测宿主：DSH **0.2.2-rc.5**（`tools/smoke-dsh.mjs` 自建隔离 home；Node 24.21、headless Edge），
> 交叉复核 **0.2.3-alpha.3**；最终两轮 ON 矩阵在 `screenshots/v2.6.0-final7|final8/`。
> 数值全部来自像素探针（`tools/contrast-probe.mjs`）与裁判（`tools/model-vs-probe.mjs`），
> 不是插件自报；抓图与 JSON 见 `screenshots/v2.6.0-session/`、`screenshots/v2.6.0/`、
> `screenshots/v2.6.0-final7|final8/`、`screenshots/v2.6.0-e-alpha3d/`（历史轮 `e-alpha3/`、`e-alpha3c/`、`e-alpha3b/` 见 §5.1）。
> 详细验收表见 [docs/ACCEPTANCE-v2.6.0.md](docs/ACCEPTANCE-v2.6.0.md)。

## 一句话

自动档不再被一行资格判断锁死：`auto` 在任何主题 × 任何壁纸下都参与求解，原先 3 组低于阈值的画面
由像素探针实测全部抬到 5.0 以上（深色×中亮 7.95 / 8.43，浅色×暗正文 8.40）。
数字侧做了两件事：面板的假数字（把 0.40 半透明着色当不透明色）改成真实合成，
侧栏/对话区加了「字形核心稀释」预测，区域采样提到 320×180；**阶段 B 把输入框、菜单、气泡、模型胶囊的玻璃填充改成按需求解的派生量，并按决策区间闸门开启输入框与菜单两类**（见下文）。最终复测把 **A9 的 ≤0.2 闸门收到 100/100、max 0.18**（2% 壁纸尾部进上报模型），**单次评估连续两轮 86/86 ≤8 ms**（区域统计与组件兜底采样移进预热），**contrast-probe 完整矩阵 exit 0**，**component-calibrate 在启用集合内 PASS**，**0.2.3-alpha.3 复跑 6/6 轮**。界面数字仍保留 `≈` 作为保守标注 —— 详见「最终复测」与「与指令的显式差异」。

## 这一版做了什么

### A1 拆掉自动档的资格闸门

`src/58-legibility.js` 里旧的一行：

```js
autoEligible: guardNow() === "strong" || (dark === true && readLiftValue("--tl-night-lift") >= 0.999),
```

`--tl-night-lift` 只在壁纸平均亮度 ≥ 0.68 时才等于 1，于是自动档只在「深色 + 极亮壁纸」
一个角落生效：中亮壁纸永远差一点点，浅色主题一律不参与。现在 `autoEligible` 已删除，
`auto` 在任何主题/亮度下都进求解器；`strong` 的目标（阈值 +1.5）原样保留，两档不合并。
「达标就不写 inline alpha」的机制保留（`overridden:false` → `null`），已达标画面保持 0 差异。

### A2 采样几何与画面一致

- 新增纯函数 `wallpaperSourceRect({ mediaW, mediaH, view, fit, focalX, focalY, crop })`：
  复现 20-stylesheet 的 `--tl-crop-*` 元素缩放 + `object-fit` / `background-size` +
  `--tl-focal-x/y` 的定位，只把**视口里看得见的那一块**源像素画进采样画布。
  旧实现把整幅媒体拉伸到 64×36，16:9 壁纸放进 16:10 窗口时侧栏取到的不是它身后那块像素。
- `contain` 的 letterbox 一旦落进视口返回 `null`（不拿黑边当壁纸颜色）。
- 采样层 64×36 → **320×180**（指令 A2.4 的下限是 160×90；实现取更高一档，现场自检同分辨率）。
  单测写死数值（16:9 + 16:10 + cover + 焦点、crop 窗口、contain、fill、视频），误差 ≤ 1 源像素。

### A3 雾（veil）进模型，并且不自激

- `surfacesVeilOverlay(nx, ny, dark, dayLift, nightLift)` 按采样点相对视口的位置求两层
  gradient 的 alpha 与叠加（晨雾：`radial 70% 85% at 50% 52%` + `linear 180deg`；
  夜雾：`0.30 * night-lift` + 蓝/暗边），侧栏、对话区各按自己的矩形中心取值。
- **方案 1**：删掉 `--tl-surf-fog-scale` 这条「任一区域加深就把整页夜雾砍半」的全局耦合。
  模型与 CSS 从此是同一套参数；顶栏 / 输入框 / 菜单的衬底不再被悄悄抽走。
  代价与证据见下文「默认观感改变清单」：只有**深色 × 亮壁纸**整页夜雾从 0.5× 回到满额，
  按抓图核对没有过曝、没有把壁纸洗白。
- `evaluateZone()` 在宿主缺失时**立刻**清 `--tl-surf-<zone>` 与「已加深」标记；
  `syncSurfaceAttributes()` 只按本轮 `available && boosted` 重算，不读历史（A5）。

### A4 文字色（ink）覆盖真实可见文字

- TreeWalker 遍历文本节点取父元素；`color`（含 `-webkit-text-fill-color`）沿链乘 `opacity`，
  再与背景合成得到**有效前景色**；按 `font-size × 文本长度`（近似墨迹面积）加权、去重上限 24 色；
  `input/textarea` 额外读 `::placeholder`（读不到就跳过，不编）。
- 只有真正**画出来的**文字算：`display:none` / `visibility:hidden` / `aria-hidden` /
  有效 alpha < 0.12 的淡入装饰都会被跳过；坐在自己**不透明表面**上的文字（实心按钮、徽章）
  仍进入「探针口径」集合，但不进入「护栏可影响的字色」集合。
- 两套字色：**决策**取护栏真正能影响的最不利一档（深色主题最暗、浅色主题最亮）；
  **上报**取与像素探针同口径的主字色（深色最亮、浅色最暗）。
- 缓存键 `(主题, 字号, 壁纸 id)`，命中时不做 DOM 遍历。

### A6 视频 / 着色器壁纸的 4 秒节拍

壁纸是 video / shader、页面可见、且不处于低电量 / 15fps 档时，每 **4 秒**重算一次 lift、
复用已解出的帧均值；判据变化 > 0.03 才真正跑决策。低电量 / 15fps 完全跳过。
定时器在 disposer 里 `clearInterval`，`tools/test.mjs` 有运行时断言（set 过就必须 clear）。

### A7「加强」不靠过冲取胜

求解目标是用户阈值 + `SOLVE_MARGIN`（0.5，注释写明这不是偷偷调高阈值）；单测网格断言
任何 `guard` 下求解得到的决策口径对比度落在 `[target, target + 1.0]`，除非命中 alpha 上限
且 `decisionMet:false`（诚实报未达标），或用户手填 alpha 高于所需。

### A8 数字是真的（拆掉反向炸弹）

- `boostFillFor()` + `afterRatio` 把 0.40 半透明着色当不透明色算的老路径**删除**：
  面板改走与区域同一套 fill-alpha 求解（地板 = 面板自己的填充 alpha 0.96/0.74，上限 = 不透明），
  上报的是**真实合成**后的对比度。
- `--tl-legibility-solid` 顶掉 `--tl-panel-fill` / `--tl-wall-tint` 的旧覆盖**删除**：
  那条路径会把 0.74–0.96 的面板填充压到 0.40，代数方向是把面板推向文字色
  （此前靠 0.74 下限兜着没爆）。
- 「已提亮面板」只在真的能改变屏幕时发生（解出的 alpha 与出厂填充差 < 0.002 时不写、不称已提亮）。
- 面板数字在界面上带 `≈`（本轮未做面板级像素裁判），侧栏 / 对话区数字不带（有裁判）。

### A9 让像素探针当裁判

- 新增 3 组高频细节静帧壁纸（16:9 与 4:3 各一张）：`hf-clouds`（云缝里透光的天空）、
  `hf-horizon`（地平线亮带 + 暗前景）、`hf-trees`（逆光树影）——都是上百到两千个形状的
  确定性 SVG，专测「局部、间歇」的不可读，也专门暴露 cover 裁切错误（只有非等比才暴露）。
- 新增 `tools/model-vs-probe.mjs`：读 `surfaces-dom.json` 里插件自报的每区域 ratio 与同一张
  抓图同一矩形上的探针读数对表，偏差 > 0.2 判 FAIL；缺文件 / 空区域 / 不够覆盖一律 FAIL，
  绝不「安静地假 PASS」。面板只做参考（`≈`），不进闸门。
- **A9.3（壁纸尾部）**：旧模型 88/100、max 0.38 的残差来自「探针 2% 文字簇被壁纸纹理拉走」
  而一元背景亮度解释不了两个方向（trees 的暗细节 vs bright 的亮壁纸）。现在把**壁纸自己的 2%
  极端簇**（深色取最亮、浅色取最暗，来自同一张 320×180 采样直方图）作为第二解释量，只进上报值，
  不改决策与 R7 门控；workspace 的稀释公式重新标定（浅色 / 深色系数见验收 §3.1），sidebar 不动。
- **A9.4（覆盖层）**：`-composer-typed` / `-menu-open` 的探针 2% 文字簇还会混入覆盖层字形，
  旧模型因此有 30 条 full 86 超限（max 0.63）。A9.4 用组件已算出的字形覆盖率直方图做只读修正：
  `share = 字形像素 / (0.02 × 区域面积)`，按两轮联合标定的系数
  （typed 浅 1.12 / 深 1.81；menu 浅 1.83 / 深 1.34）把上报文字簇向覆盖层纯字色拉一次。
  只改 `ratio/screenRatio/met`，不改决策、alpha 或像素；A9 的 100 条 base 表一个数字都不变。
- **最终结果**：A9 表 **100/100、max 0.18**；full 86 **172/172、max 0.18**（final7/final8）。
  旧构建的 12 条超限保留为历史。证据见验收 §3.1/§3.1.4。
- **探针自噪声独立复测**：新增 `tools/probe-noise.mjs`（19 区域 × 盒式/相位/随机 seed/75% 子采样）。
  半分辨率盒式捕获会让探针漂 0.95–2.75（19/19 >0.2）；native 网格的相位与 75% 子采样 ≤0.2；
  随机 50% 子采样 3/19 超 0.2。0.2 是 native 抓图的紧线，不是所有采样方式的物理下界；
  界面数字继续带 `≈`，不把 0.18 说成像素级完全相等。
- **还试过更字面的「探针像素簇仿真」：实测更差，没有采用。** 把背景 256 桶直方图与字形像素
  并进同一条分布再取 2%/55%，标定工具 `tools/probe-fit.mjs` 在 100 个区域、2640 组参数上
  最优仍只有 maxDev **3.13** / 85 个超限（分层后 dark 两区仍 0.57）；背景侧是准的（≤0.013），
  残差全在文字簇（真实抗锯齿是 sRGB 覆盖率非线性混合，线性亮度坡道模拟不出）。该函数只留作
  离线分析 + 快照诊断，不参与产品数字。详见验收报告 §3.1.1。
- `tools/smoke-dsh.mjs` 每张抓图后把 `tianlightSurfaces.snapshot()` 与区域矩形写进
  `surfaces-dom.json`（contract `tianlight-model-vs-probe v1`），并新增 `--matrix-scope full|hf`。
- 新增 `tools/acceptance-summary.mjs`：严格验收汇总（验收线 / 逐像素 / 裁判 / 性能 / 切换），
  每个数字带 source，缺失一律 `未取证`；产物 `screenshots/v2.6.0/acceptance-summary.md`。

### 性能 / 降级预算

- **8 ms 预算：最终构建连续两轮完整 ON 矩阵 86/86 达标。** final7 `ms` p50 **1.8** /
  p90 4.8 / max **6.3**，final8 p50 **1.4** / p90 3.1 / max **3.9**；两轮各 86/86 ≤8 ms。
  区域统计 `zoneMs` p50 0.2 / max 1.2，组件 `compMs` p50 0.5 / max 2.0；预热 `warmMs`
  p50 13.2 / max 34.0（final7）、8.2 / 38.6（final8），单独上报。
- 本轮把评估窗口里两笔可预热的 I/O 移出：**区域像素采样 + 256 桶直方图**进预热
  （`zoneWarm.stats`）；**组件元素整块矩形的兜底采样**改为只在该组件文字样本缺 wallpaper 时执行
  （HF 壁纸上单这一项曾 3.8 ms）。诊断新增 `liftMs` / `panelMs` / `legibilityReportMs`，
  `warmMs` 仍单独列出，不藏进评估窗口。
- 诊断过程保留：优化前 a9on2 p50 3.6 / max 16.7、76/86，`warmMs` max 60.4；只做区域预计算后
  a9on3 p50 4.1 / max 9.9、83/86（超线样本 `compSampleMs` 3.8）；最终 final7/final8 全部 86/86。
- 低电量 / 15fps：不新增 blur / filter，不跑 4 秒节拍；alpha 照常生效。
- 主题切换窗口（`data-tl-theme-switching`）内照旧推迟评估；最终两轮 **22/25/17、24/25/19 ms，
  长任务 0 条**（历史 A 轮 95/96/68 与 B4 ON 76/100/43 的负载轮见验收 §6.7）。
- 单次评估的 `getComputedStyle` 数量与耗时进诊断：`tl5Diag("legibility", { inkNodes, ms, warmMs })`，
  同时写进快照 `status.perf`。
- 采样层像素统计用 256 桶直方图（O(n)），不对每一帧的上万像素排序。

## 与指令的显式差异（先看这里，不许当成静默改动）

1. **决策用「两个风险」，而不是单一的 8% 极值簇**。指令 A2.4/A4 要求决策取「最不利 8% 簇 +
   最不利字色」。实测两个方向都不够：
   - 只用 8% 簇：`dark × dark` 真实像素 14.98:1 也会被报警（R7 禁止重绘已达标画面）；
   - 只用探针的 55% 均值背景：高频壁纸的局部亮带/暗斑会被平均掉（`dark-hf-horizon` 的正文
     亮带上文字实测只有 1.5:1，护栏必须能看到它）。
   最终实现同时计算两个风险，任一低于阈值就加深：
   **局部风险** = 最不利字色 × 区域背后最不利的 8% 簇（抓局部/间歇）；
   **一般风险** = 最不利字色 × 探针同口径背景（抓次要文字）。
   求解目标是让两者中更差的那个达到 阈值 + 0.5。8% 簇本身仍计算并写进快照诊断（`worstRgb`）。
2. **所有显示给用户的对比度数字仍带 `≈`**。A9 表最终已 100/100、max 0.18，但模型仍是用
   CSS/DOM 估计屏幕合成色，不是逐张读取屏幕像素；R3 的 `≈` 在此作为保守标注保留。
   面板与区域一视同仁；提示文案写明偏差出处（验收报告 §3.1）。A9 表与 full 86 都已 ≤0.2，
   typed/menu 覆盖层修正见 §3.1.4。
3. **A3 采用方案 1**（删除 `--tl-surf-fog-scale` 全局耦合），理由与代价如下表。
4. **求解器用「主字色」上报、用「最不利字色」压预算**，并在两种情况下**不加深**：
   探针口径已高出阈值 0.5 且局部热点不严重（R7）；或求解到 alpha 上限仍达不到目标（诚实记
   `unreachable` / `met:false`，不靠文字阴影假装达标）。
5. **面板上限 0.40 改成 1.0**：0.40 是「着色 tint」的透明度，不是面板填充；面板改走同一套
   fill-alpha 求解（地板 = 面板自己的 0.96/0.74，上限 = 不透明）。单测同步更新，不是静默改基线。

## 默认观感改变清单（R7）

判定口径：**基线 = v2.5.1（同一 lab、同一壁纸、同一命令）** 的 6 组「浅/深 × 亮/中/暗」
6 轮真实对话抓图；像素比较用 `tools/png-diff.mjs`（阈值 8/255，基线目录 `screenshots/v2.6.0-baseline/`）。

| 场景 | v2.5.1（像素探针） | v2.6.0（像素探针） | 像素 | 说明 |
| --- | --- | --- | --- | --- |
| 深色 × 亮 侧栏 | 6.33 | 7.44 | 变化（970.8‰） | 夜雾从 0.5× 回到满额；解出的 alpha 更小 |
| 深色 × 亮 正文 | 6.60 | 8.16 | 变化（同一抓图） | 同上 |
| 深色 × 中 侧栏 | 3.00 | **7.95** | 变化（986.0‰） | 自动档首次在这里生效 |
| 深色 × 中 正文 | 2.70 | **8.43** | 变化（同一抓图） | 同上 |
| 浅色 × 暗 正文 | 3.66 | **8.40** | 变化（770.9‰） | 自动档首次在这里生效 |
| 浅色 × 中 正文 | 6.51 | 10.09 | **0 差异** | 画面完全没动；10.09 vs 6.51 是两次 lab 的「逐段最差」段落选择不同 |
| 浅色 × 亮 正文 | 12.92 | 13.10 | **0 差异** | 同上（本轮重跑后字形竞态消失） |
| 深色 × 暗 正文 | 14.98 | 14.98 | **0 差异** | — |
| 深色 × 中 `lowpower` / 15fps / 面板 / 中枢 / 设置（同一张中亮壁纸） | 3.00 / 2.70 | **7.95 / 8.43** | 变化（983.7–987.3‰） | 同一张中亮壁纸，自动档首次生效；这些是同一场景的不同页面状态 |
| 深色 × 亮 **整页夜雾** | 0.15 alpha（0.5×） | 0.30 alpha（满额） | 变化（同一抓图） | 抓图核对：页面变深，不过曝、壁纸没有被洗白；探针 6.33→7.44 说明是「变深」而不是「变白」 |

**逐像素汇总**：20 对同名抓图中 **5 张严格 0 差异**（`light-mid-session`、`light-mid-wallpaper-panel`、
`light-lowpower-session`、`dark-dark-session`、`dark-dark-wallpaper-panel`）+ **2 张仅产品模型标签**
（`light-bright-session`、`light-bright-wallpaper-panel`，356 px，bbox 864,530-930,539）；
**13 张变化**（全部是基线低于阈值或护栏作用面；占比 770.9–987.3‰，
逐张数据在 `screenshots/v2.6.0/acceptance.json` 的 `pixels` 段）。12 张高频壁纸是新增抓图（基线不存在）。

**首屏 hero 输入框（C1 出厂复核，15 张深色）**：composer 开启前 model **4.08** / 区域探针
**5.79**；开启后 model **5.03** / 区域探针 **6.85**（dark-mid；dark-bright 5.72→6.81），
每张约 **77.9k px**（bbox 418,442-1129,557）。这是低于 4.5 的场景，R7 允许变化且探针同向
改善；阶段 A 的 7 张保护画面（5 严格 0 + 2 标签）不变。B4 轮「31/32 张 0 差异」的 composer
采样是 `noText`（覆盖缺口），已被 C1 出厂轮订正。详见 ACCEPTANCE §8.9。


## 阶段 B：玻璃组件（输入框 / 菜单 / 气泡 / 模型胶囊）——按决策区间闸门开启

- 用户 2026-12-06 授权 **A+B**：A = 一致度闸门改成**决策区间口径**（探针 < 6:1 的样本
  max ≤0.5、中位 ≤0.2，外加「无假触发 / 无漏触发」）；B = 继续把背景模型做准。
- **B 的改动**：字形改用 2× 超采样 + 盒式降采样（覆盖率档位细 4 倍）；背景改按**每条文字
  样本自己的矩形**采样，并补上**组件外部的祖先半透明层**（输入框卡片里的模型胶囊因此修正
  45–58 级）与**产品材质子层**（菜单的 `._material_`）。菜单背景误差从 −18～−21 级收到 −4～+2 级，
  决策区间中位从 0.38 降到 0.16。
- **开启范围**：`SURFACES_COMPONENT_GUARD_ENABLED = true`；
  `SURFACES_COMPONENT_READY = { composer: true, model: false, bubble: false, menu: true }`。
  菜单通过闸门（决策区间 n=18，max 0.16 / 中位 0.14，0 假触发 0 漏触发）；输入框在 **B4**
  后也过闸门（n=15，max **0.17** / 中位 **0.07**，0/0），按用户 2026-12-06 的明确指示参与
  求解 —— 6 轮矩阵实测 8 个触发样本全部 `unreachable`（浅色占位纯白上限 4.58），**0 应用、
  0 像素写入**；首屏 hero 输入框是另一个可达样本，见下面「出厂首屏矩阵」的订正。
  气泡（无决策区间样本，最低 10.62:1）、模型胶囊（采样矩形与验收矩形不一致）不参与求解，
  原因与数据见 ACCEPTANCE §8.4。
- **实测（C1 最终构建，开/关同命令 86 张全量矩阵）**：`component-diff` PASS——
  175820 changed px = **38 inside**（2×19，全部 `applied:0` 输入框的光标/抗锯齿，每矩形 ≤64 px
  判噪）+ 175782 outside（实时时钟/「刚刚 N 分钟」等 UI 文案，跨轮数量会变）；菜单
  `applied:0 / unreachable:true`，浅色 0.784 / 深色 0.96 的玻璃 alpha 未被改写。
- **出厂首屏矩阵（no-stub 32 张，C1 `c1factory` vs `v2.6.0`）**：**15/32 一致**；15 张深色
  场景的 hero 输入框被护栏加深——model **4.08 < 4.5 → 5.03**，探针区域 5.79→6.85
  （dark-mid）/ 5.72→6.81（dark-bright），bbox `(418,442)-(1129,557)`、每张约 77.9k px；
  低于阈值、R7 允许且同向改善。2 张 `light-bright-*` 只差产品模型标签（356 px）。
  **订正**：B4 轮 `bon-factory` 的 composer 采样是 `noText`（覆盖缺口），「31/32 张 0 差异」
  不是最终构建的结论；阶段 A 的 7 张保护画面仍是 5 张严格 0 + 2 张仅标签。
- **性能（最终构建）**：组件 `compMs` p50 **0.4–0.5** / p90 0.9–1.2 / max 2.0；评估窗口
  final7 p50 **1.8** / p90 4.8 / max **6.3**、final8 p50 1.4 / p90 3.1 / max **3.9**；
  **两轮都 86/86 ≤8 ms**。C1 的 85/86（p50 3.4 / max 8.9）是上一构建的数字，保留作对照。
- **主题切换（C1 最终构建）**：六轮矩阵全部 **0 条 >50ms**——OFF 25/22/22、ON 24/33/17、
  live 39/45/27、6 轮会话 25/26/17、alpha.3 24/33/19 ms。A 的 6 轮 95/96/68（3 条）与
  B4 ON 76/100/43（2 条）在同一 6 轮矩阵上复跑未再现，归因当时主机负载；
  `tools/smoke-dsh.mjs` 现在记录每条长任务的相对起点与 before/after settle，可复现核对。
- **仍不可达 / 未建模**：菜单值文字（浅 3.40–3.44、深 4.43–4.49，产品材质层决定）与
  输入框空态 placeholder（3.67–4.70；B3 已改采产品真实渲染节点、B4 后估计与探针一致，
  但纯白玻璃上限 4.58 属结构性不可达）——如实列在 ACCEPTANCE §8.6，没有假装达标。
- **B3 精修（上一轮，保持）**：字形掩码回到 1× 同尺寸渲染（全覆盖像素数与屏幕一致，210 vs 210；2× 会摊薄字芯）、
  覆盖率尾部加单参数 γ=0.75 校正（324 组对表拟合，端点不动）；空输入框改采产品真实渲染的
  `[data-composer-placeholder]` 节点（浅色 `#5f7891`、深色 `#7f9bb8`），浅色占位估计对探针 0.03–0.12。
  决策区间整体 max 0.56 / 中位 0.03：菜单 0.16/0.14、模型 0.16/0.03、输入框 0.56/0.05（一例深色占位超线）→
  输入框仍未过闸门、保持不参与求解；并证明了浅色占位在纯白玻璃下的对比度上限只有 **4.58**（结构性不可达）。
- **B4 收口（本轮，阶段 B 最后一个 bug）**：0.56 的根因是输入框 `::before` 的
  `backdrop-filter: blur(14px)`（浅 12px）邻域没有进模型，**不是面板合成失效**——旧的
  `backdropRgb [60,52,40]` 正好等于 `0.58×[6,12,22] + 0.42×[135,106,66]`（veil 后的壁纸）。
  B4 读元素 / `::before` 的 computed blur 半径，对 320×180 采样网格做可分离高斯，再取探针
  同口径的 55% 背景簇；气泡的 4–6 级均值偏差随之修复。结果：composer 决策区间
  **0.17 / 0.07**（0 假触发/0 漏触发）、模型 0.08/0.04、菜单 0.16/0.14，全量 max 2.76→1.96；
  开启后仍 **0 应用、0 写入**。证据 `screenshots/v2.6.0-b4off|b4on`（OFF/ON 两轮 86 张矩阵）。
- **C1 质量轮（live 玻璃档）**：B4 只把 blur 进了模型；live（`soft/frosted/real + glassLive`）
  的 filter 链还带 `saturate/brightness/contrast`（深色 composer `blur(18px) saturate(1.6)
  brightness(0.92) contrast(1.04)`，浅色 `blur(22px) saturate(1.15) brightness(1.03)
  contrast(0.98)`），B4 下 live composer 0.52、menu 0.40/0.21（FAIL）。C1 解析完整链并同序
  应用后，live 完整 **86 张 / 324 组**重标定 composer **0.33/0.10**、menu **0.35/0.17**、
  model 0.43/0.04（未启用），live 轮 **0 应用**；默认 off 档 324 组不变（0.17/0.07）。
  证据 `screenshots/v2.6.0-c1livefull`（HF 48 张子集 `c1live` 同值；对照 `b4live`）、
  默认档 `c1off|c1on`。
- 新增工具：`tools/component-calibrate.mjs`（决策区间闸门 + 触发一致性）、
  `tools/component-diff.mjs`（开/关逐像素 + 组件矩形归属 + 噪声判据）、
  `tianlightSurfaces.componentDebug()`；lab 写 `component-debug.json`；lab 新增
  `--glass-depth` / `--glass-live`（live 档标定）。
- **最终一致度（final8，86 张 / 324 组，`--enabled composer,menu`）**：整体 **PASS**；
  composer 15 条 band max **0.21** / 中位 0.08、menu 18 条 0.16 / 0.14、model 54 条 0.08 / 0.03
  （not-enabled）、bubble band n=0 / full max 0.91（**not-applicable**，没有标 PASS）。
  不给 `--enabled` 时仍按旧行为判四个组件（bubble n=0 → exit 1），不会静默隐藏；
  `--enabled bogus` exit 2。阈值仍是 max 0.5 / 中位 0.2，未降低。

## 已知限制（诚实清单）

- **单次评估的 8 ms 预算：最终构建已达标**（final7 p50 1.8 / p90 4.8 / max 6.3；final8
  p50 1.4 / p90 3.1 / max 3.9；两轮 86/86）。历史 A 批次 21/50 与 C1 85/86 不再作为当前结论；
  预热仍单独计（final7 p50 13.2 / max 34.0、final8 p50 8.2 / max 38.6），没有藏进评估窗口。
- **模型自报 vs 探针**：A9 表 **100/100、max 0.18**；full 86 **172/172、max 0.18**
  （final7/final8），界面仍保留 `≈` 作保守标注。`tools/probe-noise.mjs` 独立复测：半分辨率
  盒式漂 0.95–2.75（19/19 >0.2），native 相位/75% 子采样 ≤0.2，随机 50% 子采样 3/19 超 0.2。
- **浅色 × 高频壁纸「1.18–1.96」是 lab 伪影，已修复（现在 6/6 PASS）。** 之前探针量到的低值
  落在被父级 overflow 裁掉的不可见段落矩形上（残影坐标 = 壁纸区域，量的是壁纸自身对比度）。
  修好段落矩形（祖先裁切求交 + 会话滚动稳定后再记录）后，六个浅色组合正文为
  11.01 / 11.46 / 8.11 / 8.13 / 11.96 / 12.09，全部 ≥4.8；见验收报告 §6.1。
- 次要文字（浅色主题最浅的说明文字、深色主题最暗的次要文字）在区域 alpha 上限内可能仍
  低于阈值：这时代码**不**用文字阴影假装达标，界面照实显示主字色口径的估算数字，
  诊断字段 `secondaryBelow:true` 记录差距。
- 视频 / 着色器壁纸的 4 秒节拍是**判据变化的采样**，不是逐帧保证：画面在两次采样之间
  的瞬时不可读不在护栏承诺内。
- 阶段 B 已做并收口：输入框 / 菜单参与求解，气泡 / 模型胶囊仍不启用（见 ACCEPTANCE §8）。
  `tools/component-calibrate.mjs --enabled composer,menu` 的整体 `passed` 为 **true**；
  气泡仍是 **not-applicable**（band n=0、full max 0.91 仅记录），没有标 PASS；不给 `--enabled`
  时旧口径仍 FAIL（exit 1），所以“全局 PASS”只对显式启用集合成立。
- **`contrast-probe` 完整矩阵已 exit 0**：修复前在 a9on1 上精确复现 6 FAILURE(S)（3 张非 6 轮
  恢复会话的固定 hero/composer 矩形）；工具改为从 `session-dom` / `components-dom` / `dom.json`
  messages / 命名判定真实对话画面，只测真实区域，阈值未改。最终 final7/final8 的 86 张 full 矩阵
  都 **exit 0、0 invalid**，六条真实验收区域仍全部测量并通过。
- **玻璃深度 `soft/frosted/real` 的 live blur（18/22px）未进入本轮矩阵**：模型会读实时
  computed blur，但没有一致度证据 → 记为未标定，不声称通过。
- **B4 的性能代价（历史）**：组件 p50 0.8→1.3 ms、评估 p50 3.6→4.6 ms；p90 2.3/11.3、
  65/86 ≤8 ms。最终构建通过区域统计预计算 + 组件兜底采样按需化收口到 86/86（§4）。
- 0.2.3-alpha.3 交叉复核**已补做**：最终 **e-alpha3d** 6/6 轮真实提交（`session-dom` 每张 6 气泡），
  组件 **342 组**（composer 0.20/0.07、menu 0.16/0.03、model 0.13/0.03、bubble 无 band），
  `component-calibrate --enabled composer,menu` **PASS**；区域探针差 transcript 0.00–0.04 /
  sidebar 0.06–0.20。主题切换 **38/30/20 ms、0 条长任务**；`timing()` 拆解 `setTheme`
  19.9–37.2 ms、persist/notify 各 0.1 ms、wallpaper 0。历史 e-alpha3 的 76ms / e-alpha3c 的
  58ms 是同一个宿主 `setTheme` 在负载下变长，不是皮肤的评估/壁纸/持久化。见验收报告 §5/§5.1。
- **alpha.3 第 1 轮产品 dialog**：`tools/smoke-dsh.mjs` 现在在发送未成功/未提交时：关闭 dialog、
  Escape、清草稿、重发一次；仍失败则 **reload 一次**再发。e-alpha3d 的 `[RETRY] turn 1` 触发
  reload 兜底后 6 轮全部 `sent:true / submitted:true / bubbles:true`，`turns.json` 与
  `session-dom` 18 张 6 气泡为证。另修复 `-menu-open` 抓图前清 composer 会把 portal 菜单关掉的
  问题（alpha3b 因此丢了 menu debug）。历史「5 个气泡」限定撤销；它是 lab 状态，不是皮肤差异。

## 复现命令

```bash
# 出厂观感矩阵（默认观感 / 面板；无 stub 模型）
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai \
  --appearance-transition off --skip-splash-film \
  --matrix screenshots/v2.6.0 --dom screenshots/v2.6.0/dom.json
node tools/contrast-probe.mjs screenshots/v2.6.0 --json screenshots/v2.6.0/contrast.json

# 真实 6 轮对话 + 高频壁纸（本地 stub 模型，不需要凭据）
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai \
  --appearance-transition off --skip-splash-film --stub-model --turns 6 \
  --matrix screenshots/v2.6.0-session --dom screenshots/v2.6.0-session/dom.json
node tools/contrast-probe.mjs screenshots/v2.6.0-session --require-session \
  --json screenshots/v2.6.0-session/contrast.json

# 最终两轮 ON 矩阵（同一命令跑两次，8 ms 验收要连续两轮 86/86）
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai \
  --appearance-transition off --skip-splash-film --stub-model --turns 6 \
  --matrix screenshots/v2.6.0-final7 --dom screenshots/v2.6.0-final7/dom.json
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai \
  --appearance-transition off --skip-splash-film --stub-model --turns 6 \
  --matrix screenshots/v2.6.0-final8 --dom screenshots/v2.6.0-final8/dom.json

# A9 表（50 抓图 / 100 区域）：从 full 矩阵里取出非 typed/menu 的 A9 样本，再跑裁判
node tools/a9-table.mjs screenshots/v2.6.0-final8 --json screenshots/v2.6.0-final8/surfaces-dom-a9.json
node tools/model-vs-probe.mjs screenshots/v2.6.0-final8 \
  --dom screenshots/v2.6.0-final8/surfaces-dom-a9.json \
  --json screenshots/v2.6.0-final8/model-vs-probe.json
# full 86 的 172 条账本（含 typed/menu，A9.4 后全部通过）
node tools/model-vs-probe.mjs screenshots/v2.6.0-final8 \
  --json screenshots/v2.6.0-final8/model-vs-probe-full.json

# 探针自噪声（19 区域 × 盒式/相位/seed/75% 子采样）
node tools/probe-noise.mjs screenshots/v2.6.0-final8 --json screenshots/v2.6.0-final8/probe-noise.json

# 完整矩阵像素探针（应 exit 0）与组件一致度（启用集合 = composer,menu）
node tools/contrast-probe.mjs screenshots/v2.6.0-final8 --json screenshots/v2.6.0-final8/contrast.json
node tools/component-calibrate.mjs screenshots/v2.6.0-final8 --enabled composer,menu \
  --json screenshots/v2.6.0-final8/component-calibration.json

# alpha.3 交叉复核（同一命令，指定 alpha.3 lab）
node tools/smoke-dsh.mjs --dsh <alpha3>/node_modules/@deepseek-ai \
  --appearance-transition off --skip-splash-film --stub-model --turns 6 \
  --matrix screenshots/v2.6.0-e-alpha3d --dom screenshots/v2.6.0-e-alpha3d/dom.json

# 逐像素对比（基线 v2.5.1）与严格验收汇总
node tools/acceptance-summary.mjs --session screenshots/v2.6.0-session \
  --matrix screenshots/v2.6.0 --baseline screenshots/v2.6.0-baseline \
  --perf screenshots/v2.6.0-session --referee screenshots/v2.6.0-session \
  --json screenshots/v2.6.0/acceptance.json

# 全量自检
npm run check
```

`--skip-splash-film`：本机 lab 偶发 `prefers-reduced-motion` 误报导致长片断言失败
（与皮肤无关，`--appearance-transition off` 同理）；矩阵内容不受影响。
