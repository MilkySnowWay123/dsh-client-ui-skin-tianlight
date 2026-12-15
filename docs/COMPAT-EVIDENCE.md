# 兼容性实测证据（一行一个版本，只加行不改历史）

本文件记录天光皮肤在真实 DSH 构建上的**实测**结论。口径：

- 只登记**跑过全套命令**的版本；静态推断不登记。
- 截图与工具产物在 `screenshots/v2.3.2-<tag>/`，`matrix.json` 是抓图清单，`dom.json` 是运行时 DOM 事实，
  `contrast.json` 是对比度探针结果。
- 隔离 lab：每个 DSH 版本装在自己的临时 `node_modules` 里，`DSH_HOME` 是
  一次性目录（`tools/smoke-dsh.mjs` 自己创建并删除），**从不**在用户正在使用的
  `D:\dsh` 或用户 profile 上安装 alpha。
- 「bundle 数」=`tools/compat-matrix.mjs` 扫描到的客户端/前端 bundle 数；
  「hook 命中」=`tools/hook-scan.mjs --self-check` 的必需钩子行数（全 OK 才算命中）。

| DSH 版本 | 实测日期 | Node | bundle 数 | hook 命中 | 截图目录 | 工具输出摘要 | 结论 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0.2.2-rc.5 | 2026-12-03 | 24.23.0（lab；包内 `engines.node: >=24.9.0`） | 89 | 18/18 | `screenshots/v2.3.2-rc5/` | `compat-matrix` COMPATIBLE、`upgrade-check` 全 PASS、`smoke-dsh` PASS（15 张抓图 + 切换 52 ms）、`contrast-probe` PASS | 基线通过 |
| 0.2.3-alpha.3 | 2026-12-03 | 24.23.0（lab；包内 `engines.node: ^24.22.3 \|\| >=26.13.1`，本机 24.23.0 满足） | 103 | 18/18 | `screenshots/v2.3.2-alpha3/` | `compat-matrix` COMPATIBLE、`upgrade-check` 全 PASS、`smoke-dsh` PASS（15 张抓图 + 切换 53 ms）、`contrast-probe` PASS | 已实测通过 |
| 0.2.2-rc.5（**2.4.0 构建复跑**） | 2026-12-04 | 24.23.0 | 89 | 18/18 | `screenshots/v2.4.0/` | `smoke-dsh` PASS（16 张抓图 + 6 张真实 6 轮对话；切换 46/39/29 ms，长任务 0）、`contrast-probe` PASS（深色×亮壁纸侧栏 6.33:1、用户气泡 9.29:1） | 2.4.0 通过 |
| 0.2.3-alpha.3（**2.4.0 构建复跑**） | 2026-12-04 | 24.23.0 | 103 | 18/18 | `screenshots/v2.4.0-alpha3/` | `smoke-dsh` PASS（16 张抓图 + 6 张真实 6 轮对话；切换 59/59/48 ms，两次 60–62 ms 长任务）、`contrast-probe` PASS（深色×亮壁纸侧栏 6.37:1、用户气泡 9.27:1） | 2.4.0 通过 |

## 0.2.2-rc.5（基线复跑）

- 安装：`@deepseek-ai/dsh@0.2.2-rc.5` → `lab-2.3.2/dsh-rc5/node_modules/@deepseek-ai`（677 packages）。
- `node tools/compat-matrix.mjs`：`COMPATIBLE`；hook 层 = slot + product-data + class-segments；
  `_sidebarCol/_card/_trigger/_bubble/_menu/_panel` 全 yes；`data-message-bubble`、`data-chat-running` 命中。
- `node tools/hook-scan.mjs --dsh … --self-check`：18 行全 `[OK]`，`src/65-bridge.js mentions every hook`。
- `node tools/upgrade-check.mjs`（`DSH_PKGS_ROOT` 指向该 tree）：全部 `[PASS]`，含
  `__ModuleLoader__`、`__DSH_BOOT__`、`react`/`react-dom/client` 静态种子、两个 remote 契约、`slots`/`theme`/`locale` 服务。
- `node tools/smoke-dsh.mjs --appearance-transition off --matrix screenshots/v2.3.2-rc5`：
  皮肤属性、`#root`、composer、玻璃默认 off、外观控制器与浅/深切换、长片开机、无插件 console error 全 PASS；
  14 张矩阵抓图 + 1 张 mid-transition 计时；切换 `flipMs=44 / settledMs=44 / 无 >50 ms 长任务`。
- `node tools/contrast-probe.mjs`：`PASS`（浅色深壁纸侧栏 6.21:1、hero 5.85:1、composer 6.18:1；亮壁纸不过曝 0.912）。

## 0.2.3-alpha.3（新增实测）

- 安装：`@deepseek-ai/dsh@0.2.3-alpha.3` → `lab-2.3.2/dsh-alpha3/node_modules/@deepseek-ai`（647 packages）。
- `node tools/compat-matrix.mjs`：`COMPATIBLE`；bundle 数 89 → 103；钩子层与 rc.5 完全同构。
- `node tools/hook-scan.mjs --dsh … --self-check`：18 行全 `[OK]`。
- `node tools/upgrade-check.mjs`：全部 `[PASS]`。
- `node tools/smoke-dsh.mjs --appearance-transition off --matrix screenshots/v2.3.2-alpha3`：
  同一套断言全 PASS；切换 `flipMs=52 / settledMs=53 / 1 个 53 ms 长任务`（见下方「差异」）。
- `node tools/contrast-probe.mjs`：`PASS`；composer 占位文字对比度 6.88/6.18 → **4.69/4.36**（产品侧占位色变浅，仍高于探针 3.0 门槛）。

## 实测差异（rc.5 → alpha.3）

| 维度 | rc.5 | alpha.3 | 结论 |
| --- | --- | --- | --- |
| Node / DSH 版本 | 24.23.0 / 0.2.2-rc.5（`>=24.9.0`） | 24.23.0 / 0.2.3-alpha.3（`^24.22.3 \|\| >=26.13.1`） | 变：alpha 的 Node 下限抬高，24.23.0 满足 |
| bundle 数 | 89 | 103 | 变：+14 个包，钩子层未变 |
| bridge hook 命中 | 18/18 | 18/18 | 同 |
| slot 契约 | `sidebar`×1、`conversation.input.model`×1、`conversation.input.right`×1、`main.conversation`×1、`conversation.view` 未渲染（空会话页） | 同 rc.5（`conversation.view` 同样未在空会话页渲染） | 同 |
| 会话气泡钩子 | 静态 `data-message-bubble` 命中 | 同 rc.5 | 同：真实 6 轮对话两版都渲染气泡（rc.5 6 个、alpha.3 5 个可视——虚拟列表只保留在视口内的节点），载体 `screenshots/v2.4.0-session/`、`screenshots/v2.4.0-alpha3-session/`，本地 stub 模型，无需凭据 |
| 输入卡 / 模型胶囊 | `data-tl-composer` 1、`data-tl-model` 1、`data-tl-model-label` 1 | 同 | 同 |
| 设置页结构 | `settings.*` slot 3、`sidebar.footer.action` 1、`data-tl-settings` 0 | `settings.*` slot 4、`sidebar.footer.action` 1、`data-tl-settings` 0 | 同（alpha 多一个 `settings.*` 槽位，皮肤不依赖它） |
| `--dsw-*` token | 抽查 10 个全部非空 | 10/10 非空 | 同 |
| 主题服务 | `slots`/`theme`/`locale` 服务均在，外观控制器可读写 | 同 | 同 |
| 外观：浅/深切换 | 属性切换 PASS、无插件报错 | PASS | 同（alpha 多一个 53 ms 长任务，>50 ms 门槛边缘，重跑需观察） |
| 桌宠 | 安装、拖动、右键开中枢（开关属后续版本，本次不验证）：`__dshTianlightInstance.pet()` 非空、`tianlightRoleHub` 已发布 | 同 | 同 |

### 已知 lab 限制（不影响结论，但要写明）

1. **外观 reveal 动画**：headless Edge（无 GPU）在 `document.startViewTransition` 全页快照上会死锁，
   CDP `Runtime.evaluate` 30 s 超时。两份证据都用 `--appearance-transition off` 跑（等价于用户把
   「揭开动效」设为关闭），**模式切换本身仍然实测**；reveal 的视觉与计时由矩阵的 mid-transition 抓图负责。
   这是浏览器/环境限制，与皮肤无关（rc.5 与 alpha.3 表现一致）。
2. **会话气泡（已解决）**：2.3.2 取证时隔离 home 没有模型凭据，发消息不产生 transcript，只核对了静态钩子。
   2.4.0 用**本地 stub 模型**（`tools/fixtures/stub-llm.mjs` + `--stub-model`）补上了真实 6 轮对话：
   两版都渲染 6 个 `data-tl-bubble`，载体是 `screenshots/v2.4.0-session/` 与
   `screenshots/v2.4.0-alpha3-session/`，不需要任何凭据或联网。
3. **`_settings` 409**：隔离 home 首次启动时两个并发写会走一次乐观并发冲突（设计行为，客户端合并后重推），
   Chromium 会把这次 409 记成一条 console error。抓图运行未触发；若复现，`smoke-dsh` 的
   「no console error」断言会把它算作插件错误。
4. **2.3.2 的抓图里有产品「预览版说明」弹窗**：那批矩阵跑在 `dismissProductModals` 改用真实指针坐标之前，
   产品弹窗（及其全屏遮罩）压在界面上。它不改变兼容结论（钩子/DOM 事实来自 `dom.json`），
   但对比度读数会被遮罩影响（深色 × 亮壁纸侧栏读到 2.47:1 而不是 1.88:1）。
   2.4.0 的矩阵已修好这一点（弹窗被关掉），`screenshots/v2.4.0/` 里没有遮罩。
5. **连续跑多个 lab 会留下僵尸 Edge**：一次 alpha.3 复跑连续两次「long film never started」，
   实际是 18 个残留 `msedge` 进程把 boot 拖到 10 s 预算之外；清掉后同一命令 3.8 s 通过。
   跑矩阵前先 `Get-Process msedge | Stop-Process`，否则会把机器负载误读成产品回归。

## v2.8.0（2026-12-15）：DSH 0.3.0 适配实测

口径：0.3.x 用 npm 解包（`compat-030a1` / `compat-030rc1` / `compat-030rc2`），Node **24.22.3**，`dsh web` + Edge headless CDP lab；0.2.2-rc.5 用旧 Desktop asar；其余 0.2.x 用 npm 解包。**用户随后把本机 DSH Desktop 升级到 0.3.0-rc.2**（Electron 44.11.5 / Node 24.22.3）：又用真实安装包 asar 做了静态/运行时复验（见下表）。真实桌面窗口外观未截图。

| DSH 版本 | 实测日期 | Node | compat-matrix | upgrade/hook | smoke / 矩阵 | 结论 |
| --- | --- | --- | --- | --- | --- | --- |
| 0.2.0-rc.2 | 2026-12-15 | 24.22.3 | COMPATIBLE | — | 38 PASS / 0 FAIL | 回归通过 |
| 0.2.1-rc.5 | 2026-12-15 | 24.22.3 | COMPATIBLE | — | 38 PASS / 0 FAIL | 回归通过 |
| 0.2.2-rc.1 | 2026-12-15 | 24.22.3 | COMPATIBLE | — | 38 PASS / 0 FAIL | 回归通过 |
| 0.2.2-rc.5（Desktop asar 矩阵 + npm 运行时 smoke） | 2026-12-15 | 24.21.0（Electron）/ 24.22.3（npm） | COMPATIBLE | upgrade + hook 全 PASS（asar） | ON 矩阵（Desktop asar）86 抓图 / 39 断言 0 失败；A9 172/172 max **0.192741**；contrast/component PASS；panel-lab 14 状态 0 失败；base smoke（npm，含沙箱断言）**39/0**（真实 WE web 入口/资源 200） | 回归通过；旧 asar 已被 DSH 更新覆盖，沙箱断言改在 npm 0.2.2-rc.5 复跑 |
| 0.2.3-alpha.3 | 2026-12-15 | 24.22.3 | COMPATIBLE | — | 第 1 次 36 PASS / 2 FAIL（槽位未及时重绘，lab 时序 flake）；重跑 **38/0** | 重跑通过；smoke 已加断言门禁 |
| 0.3.0-alpha.1 | 2026-12-15 | 24.22.3 | COMPATIBLE | upgrade + hook 全 PASS | 38 PASS / 0 FAIL | 通过 |
| 0.3.0-rc.1 | 2026-12-15 | 24.22.3 | COMPATIBLE | upgrade + hook 全 PASS | 38 PASS / 0 FAIL | 通过 |
| 0.3.0-rc.2（npm） | 2026-12-15 | 24.22.3 | COMPATIBLE | upgrade + hook 全 PASS | ON 矩阵 86 抓图 / 39 断言 0 失败（含推理滑杆走 `remote.models.catalog`）；A9 172/172 max **0.195056**；contrast/component PASS；panel-lab 14 状态 0 失败 | **主验收通过** |
| **0.3.0-rc.2（本机 Desktop asar，升级后）** | 2026-12-15 | 24.22.3（Electron 44.11.5） | COMPATIBLE | upgrade + hook + guide-diff（0 unseen）全 PASS | base smoke **39/0**（含真实 WE web 工程沙箱入口/JS 资源 200）；ON 矩阵 86 抓图 / 39 断言 0 失败；A9 172/172 max **0.194968**；contrast/component PASS；panel-lab 14 状态 0 失败 | **升级真机通过**；新增 webserver 授权桥 |

### v2.8.0 差异与处置（相对 0.2.2-rc.5）

| 维度 | 0.2.2-rc.5 | 0.3.0-rc.2 | 处置 |
| --- | --- | --- | --- |
| 模型目录 Remote | `remote.session.modelCatalog()` | `remote.models.catalog()`（`session.selectModel` 不变） | 滑杆双路径解析；运行时断言两版均通过 |
| React 来源 | 壳内静态种子表 | `dsh-client-ui-react`（`immediately: true`）`provides` | 插件只用 `require("react")` / `createRoot`；`upgrade-check` 接受提供方 |
| 宿主路由 | `handler` 分支 | `handler` 分支仍保留；新增 webserver 授权层（`auth` + `webserver/authorize`） | 不改路由分派；新增 `lib/sandbox-auth.js` 只读沙箱授权桥（写路由仍鉴权） |
| 沙箱 iframe 资源 | 自围栏放行只读前缀 | DSH 在 handler 前 403 跨站/`Origin: null` | `auth: sandboxAuthPolicy` + prepend `webserver/authorize` + CORS 头；真实 WE web 入口/资源 200（0.2.2/0.3.0 均验） |
| 桌面/窗口 chrome | 已实测（Desktop） | 安装包 asar 已完整复验；真实窗口外观未截图 | **限制**：未重启截真实窗口；窗口属性静态确认 |
| 新模型菜单 | 末行「启用智能体团队协作 + 开关」 | 末行「智能体团队协作 关闭 >」 | `menu/dark` 覆盖层系数 1.34 → 1.26（两版矩阵联合标定） |
| `--dsw-*` token | 52 个里 4 个不存在（no-op） | 同样 4 个不存在 | 既有 no-op，无动作 |
| A9 裁判 | 172/172 max 0.192741（v2.8.0 旧系数 0.177） | 重标前 170/172 max 0.235 → 重标后 npm **172/172 max 0.195056**、Desktop asar **0.194968** | 0.2.2 重跑 max 0.192741；余量 0.005，记入限制 |
| 指南预警 | — | `guide-diff` baseline 0.3.0-rc.2 = 0 unseen；`--since 0.2.2-rc.5` 22 候选已处置 | 见 `COMPAT-0.3.0.md` §3 与 `AUDIT-v2.8.0.md` §3 |
| 升级后本地 profile | 2.7.3（旧 `engines`） | DSH 0.3.0 以 `incompatible-version` 跳过 2.7.3 | 安装本地 2.8.0（59 文件、数据保留）；bundle 已重新启用，运行中页面已加载天光插槽（`cordis_inspect`）；host 新代码经真实沙箱请求验证；npm 发布后应用 registry 版覆盖 |
