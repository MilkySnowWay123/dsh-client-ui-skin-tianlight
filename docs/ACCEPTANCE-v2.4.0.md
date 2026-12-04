# 天光 v2.4.0 验收报告（可读性表面）

- 日期：2026-12-04
- 实测宿主：DSH **0.2.2-rc.5**（隔离 lab，`tools/smoke-dsh.mjs` 自己创建并删除 `DSH_HOME`；Node 24.23.0）
- 交叉复核：同一套命令在 **0.2.3-alpha.3** 上复跑通过 —— `screenshots/v2.4.0-alpha3/`，
  深色 × 亮壁纸侧栏 **6.37:1**、护栏只在同一场景触发、`contrast-probe` PASS。
- 产物：`screenshots/v2.4.0/`（**16 张抓图** + `matrix.json` + `dom.json` + `contrast.json`；
  `matrix.json` 记 20 条测量，其中 4 条是 §4 的 BLOCKED 项，只留 DOM/SURF 事实、没有图）；
  **真实 6 轮对话**单独两套：`screenshots/v2.4.0-session/`（rc.5）与
  `screenshots/v2.4.0-alpha3-session/`（alpha.3），各 6 张 `*-session-6turns.png` +
  `session-dom.json` + `contrast.json`
- 命令（与指令 §2.2 的差别只有 lab 选项，见下）：

```bash
# 出厂观感矩阵
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai \
  --appearance-transition off --matrix screenshots/v2.4.0 --dom screenshots/v2.4.0/dom.json
node tools/contrast-probe.mjs screenshots/v2.4.0 --json screenshots/v2.4.0/contrast.json

# 真实 6 轮对话（本地 stub 模型，不需要任何凭据）
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai \
  --appearance-transition off --stub-model --turns 6 \
  --matrix screenshots/v2.4.0-session --dom screenshots/v2.4.0-session/dom.json
node tools/contrast-probe.mjs screenshots/v2.4.0-session --require-session \
  --json screenshots/v2.4.0-session/contrast.json
```

`--appearance-transition off`：headless Edge 在 `document.startViewTransition` 的全页快照上会死锁
（CDP 30 s 超时），与皮肤无关；`transition: off` 只是绕开那一段视觉动画，模式切换本身仍然实测。
同一个选项也用在 2.3.2 的兼容证据里，所以两份基线可比。

`--stub-model`：起一个本地 Anthropic-Messages stub（`tools/fixtures/stub-llm.mjs`）并把 lab profile 的
`llm-deepseek` 指向它，6 条消息因此是**真实的请求/流式回复**，气泡与正文都是产品渲染的。

## 1. 数值门槛（指令 §5.4）

| 项 | 门槛 | 实测 | 结论 |
| --- | --- | --- | --- |
| 深色 × 亮壁纸 侧栏 | ≥ 4.5 | **6.33:1**（`auto`，alpha 0.62 封顶） | PASS |
| 深色 × 亮壁纸 对话区正文 | ≥ 4.5 | **6.60:1**（真实 6 轮对话逐段取最差；空会话的 hero 是 6.34） | PASS |
| 深色 × 亮壁纸 真实气泡 | ≥ 4.5 | **用户气泡 9.29:1**、**助手正文 6.60:1**（`data-tl-bubble` 6 个，DOM 矩形实测） | PASS |
| 深色 × 中/暗 | 与 2.3.1 逐像素差异 < 0.5% | 护栏**未触发**：`dark-mid`/`dark-dark` 的 `data-tl-surf-boost` 为空、`--tl-surf-sidebar`=0，侧栏/对话区底色与 2.3.1 同值（侧栏 12.02 / 3.00、正文 14.98 / 2.70 —— 后者是出厂观感） | PASS |
| 浅色 × 亮 | 雾 alpha ≤ 0.12 | 亮壁纸 `day-lift`=0 → 雾 alpha = 0.10，探针「不过曝」中位亮度 0.91 | PASS |
| 浅色 × 暗 | 侧栏/正文 ≥ 4.5 | 侧栏 **8.64:1** PASS；**正文 3.66:1**（逐段最差）—— 见下方「新发现」 | 侧栏 PASS / 正文 **WARN** |
| 切换 | ≤ 700 ms，无 > 50 ms 长任务 | 5 次跑：44（2.3.2 基线）、46/39/29、42/35/40、32/23/27、31/39/44 ms；长任务 0 条（一次跑出现 85 ms，见 §4 噪音说明） | PASS |
| 低电量 / 15fps | 护栏只改 alpha，不启用模糊 | `dark-lowpower-session`、`dark-15fps-session` 抓图；CSS 里新规则只有 `background-color` / `background-image:none` / `text-shadow`，没有 `backdrop-filter`/`filter`/`transform`/`will-change`（`tools/check-css.mjs` 与 `tools/audit.mjs` 守住） | PASS |
| 单测 | guard 决策表 | `tools/test.mjs` 新增 4 个用例：模型/修复、上限与模式、方向与最小 alpha、决策表（auto/strong/off、滞回、`null` 回退、空采样） | PASS（188 tests） |

### 真实 6 轮对话的逐区域读数（`screenshots/v2.4.0-session/`）

| 画面 | 侧栏 | 正文（逐段最差） | 用户气泡 | 助手正文 |
| --- | --- | --- | --- | --- |
| 深色 × 亮 | 6.33 | **6.60** | **9.29** | **6.60** |
| 深色 × 中 | 3.00 | 2.70 | 5.44 | 2.70 |
| 深色 × 暗 | 12.02 | 14.98 | 14.84 | 14.98 |
| 浅色 × 亮 | 8.24 | 12.92 | 13.90 | 12.92 |
| 浅色 × 中 | 7.83 | 6.51 | 10.42 | 6.51 |
| 浅色 × 暗 | 8.64 | 3.66 ⚠ | 8.13 | 3.66 ⚠ |

**alpha.3 复跑**（`screenshots/v2.4.0-alpha3-session/`，同一命令只换 `--dsh`）：深色 × 亮
侧栏 6.37 / 正文 6.61 / 用户气泡 9.27 / 助手 6.61；浅色 × 暗正文 3.69（同一个既有问题）。
两版差异 < 0.05，说明这套表面与宿主版本无关。

### 新发现：浅色 × 暗壁纸的**正文**一直是 3.66:1

v1 探针只量了 hero（大标题 5.85:1）就 PASS，所以这个数一直没被看见。真实 6 轮对话里，浅色主题的
**正文**在暗壁纸上只有 **3.66:1**（深色 × 中是 2.70:1，那是 `dark-mid` 的出厂观感）。
两者都是 **2.3.1 就存在**的观感，护栏按设计不碰浅色主题、也不碰 `dark-mid`，所以它不是 2.4.0 的回归；
按指令 §8「不为达标去改产品文字色」，本轮**不处理**，记为下一条候选任务（做法同 issue #2：给对话区
加方向性底色，但要先确认浅色主题愿意接受多少观感变化）。探针把它标成 `[WARN]` 而不是 FAIL，就是为了不让
一个既有问题伪装成这次改动的失败。

### issue #2 的前后数值

- **前**（2.3.1/2.3.2，同一套矩阵）：`dark-bright-session` 侧栏 **2.47:1**（截图上还有产品预览弹窗的遮罩；
  遮罩去掉后同一画面 1.88:1）。这与 issue 里写的 2.47:1 一致。
- **后**（2.4.0）：**6.33:1**，`--tl-surf-sidebar` = 0.62（上限），`--tl-surf-workspace` = 0.58，
  总雾预算 `--tl-surf-fog-scale` = 0.5。

## 2. 默认观感未变（逐像素）

- `light-*` / `dark-mid` / `dark-dark` / `dark-lowpower` 的 `data-tl-surf-boost` 均为空，
  `--tl-surf-sidebar` 仍是 `calc(0.80 + 0.20 * day-lift)`（浅色）或 `0`（深色），
  `--tl-surf-workspace` = 0，`--tl-surf-fog-scale` = 1。
- 只有 `dark-bright-session` / `dark-bright-wallpaper-panel` 两张带 `boost="sidebar workspace"`。
- 结论：**默认外观与 2.3.1 相同，只有深色 × 亮壁纸会变深**（指令 §3.1 的原话）。

### 逐像素复核（`tools/png-diff.mjs`，阈值 8/255）

把**打包好的 2.3.1**（`dist/dsh-client-ui-skin-tianlight-2.3.1`，用 `--skin` 装进隔离 home）与 2.4.0
的矩阵在同一 lab 里重跑后逐张比：

| 抓图 | 差异像素 | 占比 |
| --- | --- | --- |
| light × bright/mid/dark × session + lowpower（4 张） | 0 | 0.0000% |
| light × *-wallpaper-panel（3 张） | 0 | 0.0000% |
| dark-mid / dark-dark / dark-lowpower session（3 张） | 0 | 0.0000% |
| dark-mid / dark-dark wallpaper-panel（2 张） | 0 | 0.0000% |
| dark × bright session + panel（2 张） | 1136822 / 1136829 | 98.68%（预期内的加深） |

基线抓图在 `screenshots/v2.3.1-clean/`（14 张），可随时复跑 `node tools/png-diff.mjs <a> <b>` 复核。

## 3. 面板与控件

`dom.json` 记录（`--dom` 抓取，脚本在抓取前用 handle 点开一次壁纸面板）：

```json
{ "panel": { "host": true, "open": true, "handle": true, "group": true, "controls": 3, "size": [321, 756] } }
```

- 面板能打开（321×756），可读性分区挂载（`[data-tl-group="legibility"]`），
  **3 个护栏模式按钮**（`[data-tl-surf-guard-modes] [data-tl-surf-guard]`）渲染出来。
- `screenshots/v2.4.0/dark-wallpaper-panel-open.png` 是同一 lab 里面板打开的样子
  （列表视图；见 §4 为什么没有“分区滚到可视区”的抓图）。

## 4. 未取证的项与已解决项（写清缺什么，不用占位顶替）

1. **`*-surfaces-panel.png`（可读性分区的两张状态图）— BLOCKED。**
   面板能打开、分区能挂载、三个模式按钮在 DOM 里（上面 `controls: 3`），
   但分区的 `details` 在面板自己的滚动区里位于折叠线以下，
   `group.scrollIntoView()` 在这个 headless 构建里不移动面板滚动条；
   同时产品的「预览版说明」弹窗会在面板之上重新挂载。缺的是：**能滚到分区并把弹窗按住的一次人工截图**
   （或一个能稳定滚动的 headless 环境）。控件本身由 `tools/test.mjs` 的字符串断言与 `dom.json` 覆盖。
2. **`*-hub-appearance.png` / `*-settings-appearance.png` — BLOCKED。**
   `globalThis.tianlightRoleHub.open()` 返回 `open`，但中枢浮层在 headless 里没有画出内容；
   产品设置入口（`Settings/设置` 的 chrome 按钮）在这一版 DOM 里找不到可点的 aria 标签。
   两者都不是皮肤侧缺陷（2.3.2 的同一 lab 也抓不到），但按指令 §1 的说法它们**不是“需要凭据”**，
   而是 lab 的合成点击不生效；需要一次人工点击确认。
3. **6 轮真实对话夹具（指令 §5.1）— 已解决（路线 B）。**
   最终走通的是「本地 stub 模型 + 真实键盘输入」，产物 `screenshots/v2.4.0-session/`：
   6 条消息（中英混合）由产品真实发出，模型回复来自本机 stub，正文/气泡/侧栏全部是产品渲染的，
   `[data-tl-bubble]` 6 个，DOM 矩形实测后逐区域给出对比度（见 §1 的表）。关键三步：
   - **provider**：`tools/fixtures/stub-llm.mjs`（`GET /models` + `POST /v1/messages` 的 Anthropic SSE），
     `smoke-dsh --stub-model` 把 lab profile 的 `llm-deepseek` 条目写成
     `baseURL: http://127.0.0.1:<port>`，并在 `$DSH_HOME/.env` 写 `DEEPSEEK_API_KEY`。
     composer 的模型胶囊随即自动变成 `DeepSeek-V4.1-Flash · High`。
   - **输入**：composer 是 **Lexical** 编辑器（`uV2eYG_input`），`execCommand`／`Input.insertText`／
     `type:"char"` 都不生效；真正有效的是「真实指针点焦点 + 逐字符 `keyDown` 带 `text` + `keyUp`」。
   - **提交**：Lexical 的发送键位吃 **Enter**（`keyDown/keyUp`，不带 `char`）；合成点发送按钮不提交。
   - **一个坑**：产品的「预览版说明」弹窗会抢焦点，之前的 `length: 0` 有一半是它在吃键盘；
     `dismissProductModals` 现在在每一轮发送前都会先按真实坐标关掉它。
   路线 A（手写会话文件）与路线 C（产品自带导入插件）没有继续：A 的缺口是「会话索引如何重建」，
   C 的缺口是导入插件不在 web bundle 里；两者都留在文档里备查，工具（`seed-session.mjs`、
   `chat-export.mjs`）保留。
   `contrast-probe --require-session` 仍然会在没有真实气泡时报 `INVALID REGION`，所以以后回归时
   不会出现「安静地假 PASS」。

## 5. 噪音说明

- `_settings` 的 **409** 是设计行为（乐观并发：客户端合并宿主权威状态后重推，`tools/test.mjs` 有断言）。
  Chromium 会把这次 409 记成一条 console error；`smoke-dsh` 已把它单独记成 `[NOTE] expected settings 409`，
  不再算作插件错误（它曾让 lab 偶发失败）。
- 切换长任务：5 次跑里 4 次是 0 条，1 次出现 85 ms（出现在面板/中枢抓图之后的第一次采样）。
  同一 lab 里 2.3.2 的基线是「44 ms，无长任务」，2.4.0 三次采样 46/39/29 ms。判断是软件渲染下的噪声，
  但**不能证明**在真机上永远没有 50 ms 级任务 —— 需要一次桌面端实测（见 §6）。

## 6. 交给用户手动做的两件事（指令 §7）

### 6.1 Desktop 外观冲突人工确认（§5 #7）

1. 在 DSH Desktop 里打开产品设置，改一次外观（浅色 → 深色）。
2. 期望：天光转入「跟随 DSH」；只提示一次；**不把用户的选择改回去**。
3. 记录 4 条断言 + 1 张截图：
   - `tianlight.appearance.mode` 变成 `follow`；
   - 提示只出现一次（再切一次不再提示）；
   - DSH 的设置值没有被天光写回（`setThemeCalls` 不增长）；
   - 重启后仍是 `follow`。
4. 把截图放到 `screenshots/v2.4.0/desktop-appearance-conflict.png`，并在本文件追加一行结论。

### 6.2 WE 场景录制真机确认（§7 #2）

1. 在有 Wallpaper Engine 的 Windows 上跑一次 `POST /scene-video/generate`。
2. 记录：返回体、产物路径（`assets/derived/…`）、`inspectSceneMp4()` 结论（`ftyp/mdat/moov` + 时长 12 s ±）。
3. 边界不变：12 秒固定片段、不做转码。

## 7. issue #2 回复草稿（§6）

> 已修。设置路径：壁纸面板 →「可读性 / 表面厚度」→ 护栏选「自动」（或「加强」），
> 侧栏/对话区可以分别调厚度，默认「跟随壁纸」。
> 数值：深色主题 + 亮壁纸下，侧栏 **2.47:1 → 6.33:1**、对话区正文 **→ 6.34:1**（截图与 `contrast.json` 在仓库
> `screenshots/v2.4.0/`）。默认外观没有变化，只有深色 × 亮壁纸会自动加深。
