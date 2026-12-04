# 天光 v2.4.0 —— 可读性表面：深色 × 亮壁纸不再看不清（issue #2 的正解）

一版只解决一件事：**深色主题 + 亮壁纸**时，侧栏与对话区的文字底色不够，实测侧栏只有 **2.47:1**
（issue #2）。之前的护栏只覆盖壁纸面板与排版浮层，侧栏和对话区根本不在作用域里，所以
「提亮面板」再准也救不到那两列。

这一版把同一套采样 / 阈值 / 滞回**扩到侧栏和对话区**，只改「文字底下那一层底色」的 alpha。
**默认外观与 2.3.1 逐像素一致**：只有夜雾已经拉满（深色 × 亮壁纸）时护栏才介入。

## 1. 用户看到什么

- 壁纸面板 →「可读性」分区（标题现在是独立的「可读性」，不再借用「排版增强」）多了三块：
  - **护栏**：自动 / 加强 / 关闭；
  - **表面厚度**：侧栏、对话区两条滑杆。默认显示「跟随壁纸」（= 出厂公式），拖动后变成百分比，
    并出现「恢复跟随」；`null` 永远不靠「拖到某个值」来猜；
  - **每区域一行真实对比度**：`侧栏 4.51:1 · 已加深` / `对话区 4.62:1 · 达标` / `护栏关闭`。
- **检查当前画面**：点一下立刻对侧栏、对话区、面板三处采样（不等 1.5 s 节流），给出真实比值；
  **按结果加深**：把没达标的两处一次性写到刚好达标 + 0.1 余量。没有壁纸帧、视频 `readyState < 2`、
  采样失败 → 显示「暂不可测：<原因>」，**不给假数字**。
- 出厂配方多一张 `presets/bright-wallpaper-dark.json`（深色 + 亮壁纸：护栏加强、侧栏 58%、对话区 54%）。

## 2. 数据模型（唯一真相）

```json
// tianlight.surfaces v1（配置，不是数据：不进 TL5_DATA_KEYS）
{ "v": 1, "guard": "auto", "sidebar": { "alpha": null }, "workspace": { "alpha": null } }
```

- `alpha: null` = 沿用现有公式（浅色侧栏 `0.80 + 0.20 * day-lift`，其余 0）——**默认观感零变化**；
- `alpha: 0..1` = 该区域厚度；护栏仍可把它抬高（`guard: off` 时完全不介入）；
- `guard`：`auto`（目标 = 既有阈值 4.5）/ `strong`（目标 +1.5，允许加深到上限 +0.08）/ `off`。
- 面板既有的「对比度不足时提亮面板」开关与 `surfaces.guard` 是**同一个决定**：`off` 同时关掉面板提亮。
- schema 升到 **v6**：坏值 → 默认（非 0–1 数值的 alpha → null，枚举外的 guard → auto），
  并进宿主镜像与恢复默认外观（`presets/tianlight-default.json` 与内嵌常量逐字节一致）。

## 3. 渲染契约

| 项 | 值 |
| --- | --- |
| CSS 变量 | `--tl-surf-sidebar` / `--tl-surf-workspace`（0–1）+ 派生填充 `--tl-surf-sidebar-fill` / `--tl-surf-workspace-fill`（只在明暗 token 块里声明）+ 总雾预算 `--tl-surf-fog-scale` |
| body 属性 | `data-tl-surf-guard="auto\|strong\|off"`、`data-tl-surf-boost~="sidebar\|workspace"`（空格列表） |
| 硬上限 | 侧栏 0.62、对话区 0.58、面板维持 `LEGIBILITY_FILL_ALPHA` 0.40；`strong` 各 +0.08，绝对天花板 0.72 |
| 禁止 | 任何常驻面上的新 `backdrop-filter` / `filter` / `transform` / `will-change`；设置页/中枢不加实时模糊 |
| 对话区宿主 | `src/65-bridge.js` 按 Slot 名打 `data-tl-conversation`（`conversation.view` → `conversation.session` → `conversation.content` → `main.conversation`），拒绝包含侧栏的节点，零尺寸 Slot 锚点会向下找真正有布局的元素 |

护栏算法（`src/58-legibility.js`，扩在既有实现上）：

1. 每区域取该区域背后的矩形（`getBoundingClientRect`，画布 64×36 按视口映射）做亮度聚类，
   取最亮/最暗 **8% 簇**（与 `tools/contrast-probe.mjs` 同口径）；
2. **先把壁纸雾算进去**：浅色按 `0.10 + 0.34 * day-lift`、深色按 `0.30 * night-lift` 合成，
   避免给「已经被雾救回来」的画面重复加压；
3. 区域文字色取**最不利的那一档**（列内叶子文本里最暗/最亮的字色），不是宿主继承色；
4. 低于目标就二分求最小 alpha（`auto` 只在夜雾拉满时介入），到上限仍不达标就显示真实比值；
   滞回沿用 0.25 带，避免 4.5 附近来回跳；
5. 区域衬底生效时 `--tl-surf-fog-scale` = 0.5，把全页夜雾压到一半——优先解决文字底下那一层。

## 4. 实测（同一 lab，DSH 0.2.2-rc.5）

| 画面 | 2.3.1 / 2.3.2 | 2.4.0 |
| --- | --- | --- |
| 深色 × 亮壁纸 侧栏 | **2.47:1** | **6.33:1** |
| 深色 × 亮壁纸 对话区正文 | 3.80:1（hero） | **6.34:1**（空会话）/ **6.60:1**（真实 6 轮对话逐段最差） |
| 深色 × 亮壁纸 用户气泡 | 未测（没有真实会话） | **9.29:1** |
| 深色 × 亮壁纸 助手正文 | 未测 | **6.60:1** |
| 深色 × 中壁纸 侧栏 | 3.00:1 | 3.00:1（护栏不介入） |
| 浅色 × 暗壁纸 侧栏 | 8.24:1 | 8.24:1 |
| 切换（3 次采样） | 44 ms / 无长任务 | 46/39/29 ms、42/35/40 ms、32/23/27 ms，长任务 0 条 |

六轮对话是本地 stub 模型跑出来的真回合（`--stub-model --turns 6`）：用户气泡与助手正文都由产品渲染，
区域矩形从 DOM 取，正文逐段测量取最差一段。产物在 `screenshots/v2.4.0-session/`。

### 默认态的逐像素差异（`tools/png-diff.mjs`，阈值 8/255）

同一个 lab、同一套合成壁纸，把打包好的 **2.3.1**（`dist/dsh-client-ui-skin-tianlight-2.3.1`，
`--skin` 装进隔离 home）与 **2.4.0** 的矩阵逐张比：

| 抓图 | 差异像素 | 占比 |
| --- | --- | --- |
| `light-bright-session` / `light-mid-session` / `light-dark-session` / `light-lowpower-session` | 0 | **0.0000%** |
| `light-*-wallpaper-panel`（3 张） | 0 | **0.0000%** |
| `dark-mid-session` / `dark-dark-session` / `dark-lowpower-session` | 0 | **0.0000%** |
| `dark-mid-wallpaper-panel` / `dark-dark-wallpaper-panel` | 0 | **0.0000%** |
| `dark-bright-session` / `dark-bright-wallpaper-panel` | 1136822 / 1136829 | **98.68%**（maxDelta 82，预期内的加深） |

即：**12 张非"深色 × 亮壁纸"的抓图与 2.3.1 完全一致（0 像素差）**，只有 issue #2 的那两张变了。
基线抓图留在 `screenshots/v2.3.1-clean/`。

完整逐项门槛、BLOCKED 项与原因见 [docs/ACCEPTANCE-v2.4.0.md](docs/ACCEPTANCE-v2.4.0.md)；
兼容证据见 [docs/COMPAT-EVIDENCE.md](docs/COMPAT-EVIDENCE.md)。

## 5. 配方（`tianlight-preset` v3）

v3 在 v2 之外只多一个可选 `surfaces` 段，逐键同类型校验（`guard` 只认三个枚举，
每区域 `alpha` 只认数字或 `null`），非法字段忽略；v1/v2 老配方导入行为不变。

## 6. 边界

- **没有**动 0.3 门禁、`tianlight.glass` / `layers` / `playback` 的语义、`LEGIBILITY_FILL_ALPHA`（0.40）。
- **没有**给侧栏/对话区加实时模糊或 `backdrop-filter`；低电量与 15fps 档位下护栏只改 alpha。
- 面板分区截图、中枢/设置页截图仍是 lab 的合成点击/滚动限制（见验收报告 §4 前两条，写清了缺什么）；
  **6 轮真实气泡已经补上**（本地 stub 模型，`screenshots/v2.4.0-session/`），不再缺项。
- 一条既有问题被这次的真实会话暴露出来：**浅色主题 × 暗壁纸的正文只有 3.66:1**（深色 × 中壁纸 2.70:1）。
  两者都是 2.3.1 就存在的观感，护栏按设计不碰浅色主题、也不碰 `dark-mid`，所以不是本版回归；
  按「不为了达标改产品文字色」的约束，本轮只记录、不处理，见验收报告 §1 末尾。
- `auto` 模式的自动加深只在**深色 × 亮壁纸**（夜雾拉满）时发生；浅色主题的晨雾已覆盖同类问题，
  所以浅色画面保持 2.3.1 观感。这是「默认不变」与 issue #2 之间唯一自洽的取舍。
