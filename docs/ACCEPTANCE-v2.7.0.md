# 天光 v2.7.0 验收报告

> 宿主：DSH **0.2.2-rc.5**（Desktop，`tools/smoke-dsh.mjs` 自建隔离 home；Node 24.21.0、headless Edge）。
> 构建：`main` 上的 v2.7.0 发布构建（`lib/client.js` 由 `src/` 片段拼装；`package.json` / `skin.json` / `TL_BUILD_VERSION` / host `BUILD` 均为 2.7.0）。
> 基线：`v2.6.0`（tag `v2.6.0` / commit `bf1bac1`）。**tag 未移动、未重打。**
> 本报告只写实测数字；每个数字标出证据文件。未测/未取证的项写「未取证」与原因，不补 0。
> 审计：[AUDIT-v2.7.0.md](AUDIT-v2.7.0.md)、[AUDIT-WALLPAPER-UI-v2.7.0.md](AUDIT-WALLPAPER-UI-v2.7.0.md)。

## 0. 结论摘要

| 项 | 结果 | 证据 |
|---|---|---|
| `npm run check` | **PASS** | 225 tests；build/structure/deps/audit/check-css/verify/i18n 全绿 |
| 可读性默认关闭（新装/缺键/恢复默认外观） | **PASS** | `screenshots/v2.7.0-off-default/`（32 张，全部 `guard=off`、`boosted=false`） |
| 显式 auto/strong/off 保留（无迁移、无新键） | **PASS** | `tools/test.mjs` v2.7.0 default 系列 |
| 默认 off 后不再出现大面积深色块 | **PASS** | §2：dark×bright/mid/HF 侧栏 alpha 0.62→0，背景亮度 +0.118…+0.2007 |
| A9 表 100/100、full 86 172/172 | **PASS** | on1/on2 `model-vs-probe*.json`，max dev 0.18 |
| 连续两轮完整 ON 矩阵 86/86 ≤8 ms | **PASS** | on1 p50 1.1 / max 4.7；on2 p50 1.1 / max 2.9；>8ms = 0 |
| contrast-probe 完整矩阵 exit 0 | **PASS** | on1/on2 `contrast.json` |
| component-calibrate 启用集合（composer/menu）PASS | **PASS** | on1/on2 `component-calibration.json` |
| 主题切换 0 条 >50 ms 长任务 | **PASS** | on1 26/25/16 ms、on2 24/25/17 ms（`matrix.json`） |
| 壁纸面板 before/after | **PASS** | `screenshots/v2.7.0-before|after/` + `metrics.json` + `after/README.md` |

## 1. 静态闸门

```text
npm run check
- build --check: 44 fragments match lib/client.js
- test.mjs: 225 passed, 0 failed
- structure --strict / deps --check / audit / check-css / verify / i18n-audit: ALL PASSED
```

v2.6.0 为 221 tests；v2.7.0 新增 4 个默认值/面板契约测试：默认 off、显式值保留、pick 信息行、48 张单页、sr-only file input、chips `aria-pressed`、alive/abort 守卫。

## 2. 可读性默认关闭

### 2.1 默认值证据

- `src/12-schema.js` 的 `TL5_DEFAULT_APPEARANCE_JSON` 与 `presets/tianlight-default.json`：`tianlight.legibility.enabled=false`、`tianlight.surfaces.guard="off"`。
- `tl5SurfacesDefaults()` / `tl5SurfacesEffectiveGuard()` / `surfacesDecideZone()`：缺失/非法 guard 均回退 `off`。
- normalizer 先读显式值：已有 `auto` / `strong` / `off` / `enabled` 原样保留；无迁移、无隐藏标记、无新增设置键；阈值仍 4.5（3–7）。
- 默认 off 矩阵（`--surfaces-guard off`，32 张）：全部 shot `guard=off`、`boosted=false`；dark-bright / dark-mid / dark-hf-clouds 的 sidebar `appliedAlpha=0`。

### 2.2 「深色块消失」像素证据

`screenshots/v2.7.0-off-default/off-vs-on.json` 用同一组矩形、同一张图尺寸，对 ON（显式 auto）与 OFF（默认）同一 shot 的区域背景做 WCAG 亮度比较：

| shot | guard | 侧栏 appliedAlpha | 侧栏背景亮度变化（OFF−ON） |
|---|---|---|---|
| `dark-bright-session` | auto → off | 0.62 → 0 | **+0.2007** |
| `dark-mid-session` | auto → off | 0.62 → 0 | **+0.1667** |
| `dark-hf-clouds-169-session` | auto → off | 0.62 → 0 | **+0.1181** |
| `light-dark-session` | auto → off | 1 → 1 | 0（浅色侧栏的出厂白色公式，不是护栏；见 §5） |

截图对照：`screenshots/v2.7.0-on1/dark-bright-session.png`（侧栏/对话区被 0.62/0.58 深色底覆盖）vs `screenshots/v2.7.0-off-default/dark-bright-session.png`（壁纸直出，无深色块）。默认 off 矩阵里没有 `boost=sidebar/workspace` 的 shot。

## 3. A9 / full / 性能 / contrast / component（显式 ON）

两轮完整矩阵都通过 host `_settings` PUT 显式 seed `tianlight.surfaces.guard=auto`（`--surfaces-guard auto`），因为历史验收线是「护栏开启时」的读数；默认 off 的行为由 §2 单独证明。

| 证据 | on1 | on2 |
|---|---|---|
| 矩阵 shot 数 | 86 | 86 |
| A9 表（50 shot / 100 区域） | **100/100，max dev 0.18** | **100/100，max dev 0.18** |
| full 86（含 typed/menu） | **172/172，max dev 0.18** | **172/172，max dev 0.18** |
| 单次评估 `perf.ms` | p50 **1.1** / p90 2.4 / max **4.7**，86/86 ≤8 ms | p50 **1.1** / p90 2.2 / max **2.9**，86/86 ≤8 ms |
| 区域评估 `zoneMs` | p50 0.1 / max 0.8 | p50 0.1 / max 0.5 |
| `contrast-probe` | **PASS（exit 0）** | **PASS（exit 0）** |
| `component-calibrate --enabled composer,menu` | **PASS**：decision band 87 样本 max 0.17 / median 0.04；composer max 0.17、menu max 0.16、false/missed triggers 0 | 同命令 **PASS** |
| 主题切换（3 次 flip） | 26 / 25 / 16 ms，long tasks **0** | 24 / 25 / 17 ms，long tasks **0** |

命令（均为 v2.7.0 构建）：

```powershell
# 需要 Electron-as-node 才能读 DSH 桌面 app.asar
$env:ELECTRON_RUN_AS_NODE='1'
& 'D:\dsh\DeepSeek Harness.exe' --expose-internals tools/smoke-dsh.mjs `
  --dsh 'D:\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai' `
  --appearance-transition off --skip-splash-film --stub-model --turns 6 `
  --matrix screenshots/v2.7.0-on1 --dom screenshots/v2.7.0-on1/dom.json --surfaces-guard auto
# on2：同一条命令，输出到 screenshots/v2.7.0-on2

node tools/a9-table.mjs screenshots/v2.7.0-on1 --json screenshots/v2.7.0-on1/surfaces-dom-a9.json
node tools/model-vs-probe.mjs screenshots/v2.7.0-on1 --dom screenshots/v2.7.0-on1/surfaces-dom-a9.json --json screenshots/v2.7.0-on1/model-vs-probe.json
node tools/model-vs-probe.mjs screenshots/v2.7.0-on1 --dom screenshots/v2.7.0-on1/surfaces-dom.json --json screenshots/v2.7.0-on1/model-vs-probe-full.json
node tools/contrast-probe.mjs screenshots/v2.7.0-on1 --json screenshots/v2.7.0-on1/contrast.json
node tools/component-calibrate.mjs screenshots/v2.7.0-on1 --enabled composer,menu --json screenshots/v2.7.0-on1/component-calibration.json
```

默认 off 矩阵（无 stub，32 张）：

```powershell
& 'D:\dsh\DeepSeek Harness.exe' --expose-internals tools/smoke-dsh.mjs `
  --dsh 'D:\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai' `
  --appearance-transition off --skip-splash-film `
  --matrix screenshots/v2.7.0-off-default --dom screenshots/v2.7.0-off-default/dom.json --surfaces-guard off
```

## 4. 壁纸面板 before/after

BEFORE：v2.6.0 面板代码；AFTER：v2.7.0。工具 `tools/panel-lab.mjs`；完整表与截图说明见 `screenshots/v2.7.0-after/README.md`。

| 指标（14 状态） | BEFORE | AFTER |
|---|---|---|
| 首个壁纸卡 top（1280×900） | 315 px | **274 px** |
| 首个壁纸卡 top（900×650 / 中文） | 315 px | **263 px** |
| sticky 高度 | 173.89 px | 187.83 / 195.83 px（新增当前壁纸行，仍低于修正后的首卡位置） |
| 可见卡数 | 2/6/8 | 2/6/8（不下降） |
| 横向溢出 | 0 | **0**（中间版本曾 2px，已修） |
| 面板打开 `openInnerMs` | p50 39 / max 99 ms | p50 40 / max 48 ms |
| 列表 `listMs` | p50 99 / max 277 ms | p50 89 / max 163 ms |
| 首图 `firstThumbMs` | p50 144 / max 305 ms | p50 133 / max 241 ms |
| 4K apply ring / ready / paint | 24.3 / 43.2 / 72.5 ms | 20.1 / 74.3 / 85.5 ms（未回退，单次样本波动） |
| console errors | 0 | 0 |

同时验证：pick 卡片 `隐/★/☀/☾` 数量为 0（高级视图保留）；file input 在焦点序列内（sr-only，非 `display:none`）；来源 chips / 视图切换 `aria-pressed` 与实际选中一致；返回默认视图清空筛选；1024×700 / 900×650 / synthetic Windows titlebar 截图均无面板溢出（`scrim`/`panel`/`handle` 同基准）。

## 5. 已知边界与未取证项

1. **默认 off 不承诺低对比画面可读**：这是本次默认变更的直接结果——深色 × 亮壁纸等场景不再自动加深，对比度会低于 4.5。可读性功能本身的验收线仍按「显式 ON」在 §3 证明；默认 off 的验收目标是「不再出现自动深色块」，不是「所有画面仍 ≥4.5」。
2. **浅色主题的侧栏不是深色块**：出厂浅色轨公式为 `0.80 + 0.20 × day-lift`（`src/20-stylesheet.js`），guard off 时仍为不透明浅色白轨；`light-dark-session` 的 `appliedAlpha=1` 来自该公式，不是护栏加深。
3. **4K 本地图缩略图仍按原图解码**：宿主没有图片缩略图路由；本轮给本地/上传图片补了 `loading=lazy` + `decoding=async`，并在网格卡上启用 `content-visibility`，但不改变“原图解码一次”的限制。`panel-lab` 的 `thumbnail-over-decode` finding 如实保留。
4. **面板证据使用合成壁纸**：`panel-lab` 的 10 个 fixtures 是确定性合成图（含一张 3840×2160），真实 WE 库被 `DSH_WE_DIR` 隔离，避免把开发机私人壁纸带进证据；真实本地/上传数据链路由 `npm run check` 的宿主路由测试覆盖。
5. **旧安装保留旧设置**：v2.6.0 默认种子的 `auto` 不会被迁移覆盖（有意）；升级后在新默认观感与「不覆盖用户旧选择」之间，后者优先。可在面板手动切到「关闭」或恢复默认外观。
6. **未取证**：`tools/acceptance-summary.mjs` 的完整报告未单独生成（本次直接使用其各数据源：contrast-probe / model-vs-probe / matrix perf / switch timing；数字均已在 §3）；不作为发布门禁。
7. **未取证**：组件 `bubble` 仍为 not-enabled/not-applicable（与 v2.6.0 相同，本轮未改组件护栏代码）；未把 panel 像素级对表纳入门禁。

## 6. 复现与本地安装

```powershell
cd 'D:\DeepSeek Harness(2)\github-upload'
npm.cmd run check
node tools/build.mjs
node tools/pack.mjs
node tools/release-artifacts.mjs --version 2.7.0
```

面板 before/after：

```powershell
$env:ELECTRON_RUN_AS_NODE='1'
& 'D:\dsh\DeepSeek Harness.exe' --expose-internals tools/panel-lab.mjs `
  --dsh 'D:\dsh\resources\app.asar\dsh\node_modules\@deepseek-ai' `
  --out screenshots/v2.7.0-before   # 基线用 --skin <v2.6.0 packed dir>；AFTER 用 v2.7.0 构建
```

本机 Desktop profile 升级：发布后用 `npx dsh-client-ui-skin-tianlight@2.7.0`（安装 `desktop` profile），然后**完全退出 DSH（含托盘）再打开**，页面 Ctrl+F5。用户数据（`<profile>/tianlight/`）不删不改。
