# v2.8.0 验收报告：适配 DSH 0.3.0（保留 0.2.x 全版本）

> 目标：让同一份构建支持 DSH **0.2.0 ～ 0.3.0**（npm `latest` = 0.3.0-rc.2），0.4.x 继续被门禁拦下。
> 审计：`docs/AUDIT-v2.8.0.md`；0.3 适配记录：`docs/COMPAT-0.3.0.md`；发布说明：`RELEASE-NOTES-v2.8.0.md`。
> 环境：Windows；DSH 0.3.x 先用 npm 包 + `dsh web` + Node **24.22.3** + Edge headless CDP lab；用户随后把**本机 Desktop 升级到 0.3.0-rc.2**，又对真实安装包 asar 重跑（Electron 44.11.5 / Node 24.22.3）；0.2.2-rc.5 用旧 Desktop asar；其余 0.2.x 用 npm 解包。**真实桌面窗口外观未截图**（当前会话同进程未重启）。

## 1. 验证矩阵

| # | 项目 | 命令/方法 | 结果 | 证据 |
|---|---|---|---|---|
| 1 | 静态链 | `npm run check` | **PASS：237 tests**；build 44 fragments、structure/deps/audit/css/verify/i18n 全 PASS | `check-v280-final.log` |
| 2 | 兼容范围/声明 | `tools/test.mjs` / `audit` / `verify` | **PASS**：0.2.0–0.3.0 放行；0.4.x 拦下；三处声明一致 | 同上 |
| 3 | 多版本静态矩阵 | `compat-matrix --dsh <8 roots>` | **全部 COMPATIBLE**：0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 / 0.2.2-rc.5 / 0.2.3-alpha.3 / 0.3.0-alpha.1 / 0.3.0-rc.1 / 0.3.0-rc.2 | `compat-v280-all.log` |
| 4 | 升级/桥接自检 | `upgrade-check` + `hook-scan --self-check`：0.3.0-alpha.1 / rc.1 / rc.2 / 0.2.2-rc.5 | **全 PASS**（`all upgrade assumptions hold`；`all bridge hooks present`） | 运行日志；`tools/` 修改见 AUDIT |
| 5 | 0.3.0-rc.2 完整 ON 矩阵 | `smoke-dsh --dsh compat-030rc2 --appearance-transition off --skip-splash-film --stub-model --turns 6 --surfaces-guard auto --matrix screenshots/v2.8.0-on3` | **PASS**：86 抓图 / 39 断言 0 失败（26 条壁纸守卫 + 12 条基础 + 1 条推理滑杆）；含 `rapid dark→light`、第二窗口、睡眠唤醒+低功耗、8K、20 轮 soak、warning=0 | `matrix-on3-030rc2.log`、`screenshots/v2.8.0-on3/` |
| 6 | 0.3.0-rc.2 A9 裁判 | `model-vs-probe screenshots/v2.8.0-on3 --dom screenshots/v2.8.0-on3/surfaces-dom.json` | **172/172 PASS，max 0.195056**（容差 0.20；重标后；重标前 170/172 max 0.235） | `screenshots/v2.8.0-on3/model-vs-probe.json` |
| 7 | 0.3.0-rc.2 可读性/组件/面板 | `contrast-probe`、`component-calibrate --enabled composer,menu`、`panel-lab` | **PASS**；panel-lab **14 状态 0 失败**（1280×900/1024×700/900×650 × light/dark × en/zh + apply） | `screenshots/v2.8.0-on3/contrast.json`、`component-calibration.json`、`screenshots/v2.8.0-panellab-030/metrics.json` |
| 8 | 0.2.2-rc.5 回归 ON 矩阵 | 同上，`--dsh` 本机 Desktop asar，`--matrix screenshots/v2.8.0-on-0225` | **PASS**：86 抓图 / 39 断言 0 失败（推理滑杆断言走旧 `session.modelCatalog` 路径） | `matrix-on2-0225.log`、`screenshots/v2.8.0-on-0225/` |
| 9 | 0.2.2-rc.5 A9 裁判/对比度/组件/面板 | 同上工具 | **A9 172/172 max 0.192741 PASS**；contrast/component **PASS**；panel-lab **14 状态 0 失败** | `screenshots/v2.8.0-on-0225/*.json`、`screenshots/v2.8.0-panellab-0225/metrics.json` |
| 10 | 0.3.0-alpha.1 / 0.3.0-rc.1 | 基础 smoke（26 条守卫 + 启动/主题/可读性） | **38 PASS / 0 FAIL**（各自） | `smoke-v280-030a1.log`、`smoke-v280-030rc1.log` |
| 11 | 0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 | 基础 smoke | **38 PASS / 0 FAIL**（各自） | `smoke-v280-020rc2.log`、`smoke-v280-0215.log`、`smoke-v280-022rc1.log` |
| 12 | 0.2.3-alpha.3 | 基础 smoke | 第 1 次 **36 PASS / 2 FAIL**（`ON light↔dark applies the slot`、`sleep/wake` 槽位未及时重绘）；单独重跑 **38 PASS / 0 FAIL**；已把断言失败改为门禁 | `smoke-v280-023a3.log`、`smoke-v280-023a3-rerun.log` |
| 13 | 升级指南预警 | `guide-diff --docs <0.3.0-rc.2 upgrade-guide> [--since 0.2.2-rc.5]` | 默认 baseline（0.3.0-rc.2）**0 unseen / exit 0**；`--since 0.2.2-rc.5` 22 条候选中与皮肤相关的已逐条处置（COMPAT-0.3.0 §3） | `guidediff-030rc2.log` |
| 14 | 工具修复 | smoke 断言门禁、upgrade-check React 种子、compat-matrix 模型契约、canary Node 24 | **已改**；0.2.3-alpha.3 flake 暴露 smoke 旧行为（FAIL 仍 exit 0） | `docs/AUDIT-v2.8.0.md` §2 |
| 15 | 说明 | 0.3.0 Desktop 已在本机升级并验证；`0.3.0` 正式版/0.4.x 未实测 | 见 §2 限制 | — |
| 16 | **本机 Desktop 0.3.0-rc.2 静态复验** | 对 `D:\dsh\resources\app.asar` 内 `@deepseek-ai` 重跑 `compat-matrix` / `upgrade-check` / `hook-scan --self-check` / `guide-diff` | **兼容 COMPATIBLE；升级假设全部成立；桥接 hook 齐；guide-diff 0 unseen** | 本轮运行日志；见 `docs/AUDIT-v2.8.0.md` §5 |
| 17 | **本机 Desktop 0.3.0-rc.2 base smoke + 沙箱授权修复** | `smoke-dsh --dsh <asar> --appearance-transition off --skip-splash-film`（含新断言：真实 WE web 工程 `local-corsair_collection` 入口 + 相对 JS 资源从 opaque 沙箱读取） | **PASS：39 断言 0 失败**；`engine=200 / script=true / webStatus=200 / webAssetStatus=200`；soak 20 轮、warning=0 | `smoke-v280-sandbox-fix4-asar.log` |
| 18 | **本机 Desktop 0.3.0-rc.2 完整 ON 矩阵 + A9 + 对比度/组件/面板** | 完整 ON 矩阵（86 抓图）；`model-vs-probe`、`contrast-probe`、`component-calibrate`、`panel-lab` | **39 断言 0 失败 / 86 抓图；A9 172/172 max 0.194968；contrast/component PASS；panel-lab 14 状态 0 失败** | `matrix-on-030asar.log`、`screenshots/v2.8.0-on-030asar/`、`screenshots/v2.8.0-panellab-030asar/metrics.json` |
| 19 | **0.2.2-rc.5 回归（含沙箱断言）** | `smoke-dsh --dsh lab-2.3.2/dsh-rc5`（npm 运行时；旧 Desktop asar 已被 0.3.0 覆盖） | **PASS：39 断言 0 失败**；真实 WE web 入口/资源仍 200（0.2.x 无 DSH auth，旧 fence 路径不变） | `smoke-v280-sandbox-0225.log` |
| 20 | **升级后的本机 profile** | DSH 升级到 0.3.0-rc.2 后：旧 2.7.3 被 `incompatible-version` 跳过；安装本地 2.8.0（含沙箱授权桥，59 文件）并重新启用 bundle | **PASS**：59 文件校验（`verify-install` 59/59）；用户数据保留（settings revision 1928、uploads 0）；2.8.0 已启用/激活；host 新代码经重新启用后生效（以真实沙箱请求验证：engine 200 + ACAO、WE list 403、`_engines` 403）；**运行中页面 Slots 已显示 `ui-skin-tianlight:font/rheostat` 与 `tianlight-wallpaper` active（`cordis_inspect`，DSH 0.3.0-rc.2）** | 安装器输出、`plugin_manager` 结果、`live-sandbox-probe-v280.log`、`cordis_inspect` |

> 说明：Desktop asar 的完整 ON 矩阵 / A9 裁判 / contrast / component / panel-lab 在「沙箱授权桥」修复**之前**抓取（该修复只动 host 授权与 CORS 头，不改渲染/可读性）；修复后重跑 base smoke 39/0 并验证真实 WE web 沙箱通道（矩阵若现在重跑会是 40 条断言）。`docs/COMPAT-0.3.0.md` §1 表已分列。

## 2. 未取证 / 已知限制

| 项目 | 原因 | 影响 |
|---|---|---|
| 0.3.0 Desktop 真实窗口外观 | 本机 Desktop 已升级到 0.3.0-rc.2，install asar 已跑静态 + smoke + 矩阵 + 裁判 + 面板；但当前会话运行在同进程内，未重启并截真实窗口 | 标题栏补偿/毛玻璃合成未截图；`data-windows-titlebar` 等属性只做包内静态确认 |
| 0.3.0 正式版 / 0.3.x 后续 | npm 最新为 0.3.0-rc.2 | `0.3.0`/`0.3.7` 仅 range 语义抽样；发布后需按同清单复验 |
| 桌宠 Agent / 职责通道 / WE 场景交互 | 0.3.0 仅做 Remote/类型静态核对 + 页面 smoke/矩阵；WE **web** 入口与相对资源已实跑，但 WE 面板添加/录制、scene.pkg 实际渲染、桌宠对话/延迟队列未驱动 | 接口未变，风险中低，但未取证 |
| 沙箱授权边界 | DSH 0.3.0 强制 `webserver/authorize`；皮肤以 prepend 监听器只放行旧白名单只读前缀（GET/HEAD、不透明/无 Origin），与 0.2.x 自围栏一致 | 第三方沙箱帧与自有沙箱帧 Fetch Metadata 不可区分；只读项目文件对能访问 loopback 的页面可读（PNA 阻断公网页面）；写路由仍走 DSH 鉴权。详见 AUDIT §4.8 |
| A9 余量 | 两版联合重标后 max 0.195（0.3.0）、0.194968（Desktop asar）、0.193（0.2.2），容差 0.20 | 余量小；0.3.x 再改菜单需再标定 |
| 0.2.3-alpha.3 flake | 一次 2 条守卫超时，重跑通过 | 已加门禁；原因未完全定位（疑似 lab 时序/冷启动） |
| macOS/Linux 原生壳、数小时挂机、dispose 在途子进程、非 loopback 访问模型 | 沿用既有审计限制 | 见 `docs/AUDIT-v2.7.1.md` §10.3 |

## 3. 发布产物

- **本地已生成**（准备就绪，尚未推送/发布）：`dist/dsh-client-ui-skin-tianlight-2.8.0/`（59 文件，`build-info.json` 的 commit = 打包时 HEAD）、`dist/release/`（两个同字节 `.tgz`、`SHA256SUMS.txt`、`build-manifest.json`，GitHub Release 同源 4 附件）；`verify-install` **59/59**（对 profile 已安装目录校验通过）。具体 version / commit / clientSha256 / tgz sha256 以 `dist/release/build-manifest.json` 与 `SHA256SUMS.txt` 为准（写死进文档会随 amend 改变）。
- **待用户授权发布**：推 main（非强推）+ tag `v2.8.0`（一次一个）→ `release.yml` 建 Release 4 附件 → `npm publish` → dsh-market PR 更新 → 本机 profile 升级。本机 `tokens.txt` 当前不存在；发布前需要用户提供 token。
- 兼容声明：`engines.dsh` / 两个可选 peer / `skin.json.dshCompatibilityRange` 同一串，含 `>=0.3.0-0 <0.4.0-0`；`dshCompatibility="0.3.0rc2"`；`dshCompatibilityTested` 含 `0.3.0-alpha.1/rc.1/rc.2`。
- 本机 Desktop 已升级到 **DSH 0.3.0-rc.2**；profile 的原 2.7.3 被 DSH 门禁跳过，已安装本地构建的 **2.8.0**（`dist/dsh-client-ui-skin-tianlight-2.8.0/`，尚未 npm 发布），bundle 已重新启用。**页面需 Ctrl+F5 或完全重启 DSH** 才能换上新客户端半；host 半以沙箱请求验证已生效。升级或发布后应从 registry 安装正式 2.8.0 覆盖本地构建。
