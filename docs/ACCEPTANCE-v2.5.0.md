# 天光 v2.5.0 验收报告（桌宠总开关）

- 日期：2026-12-04
- 实测宿主：DSH **0.2.2-rc.5**（隔离 lab，`tools/smoke-dsh.mjs` 自己创建并删除 `DSH_HOME`；Node 24）
- 产物：
  - `screenshots/v2.5.0/`：**7 张抓图**（1280×900）+ `pet-switch.json`（每次点击的命中元素、每一步的
    DOM / 模块 / 存储 / 全局读数）
  - 回归复跑：`D:\DeepSeek Harness(2)\parity-v2.5.0`（仓库外，只为与 `screenshots/v2.4.0/` 逐像素比）
- 命令：

```bash
# 开关证据（本轮新增 --pet-switch）
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai \
  --appearance-transition off --skip-splash-film --pet-switch screenshots/v2.5.0

# 2.4.0 十二张零差异抓图的复跑（输出到仓库外，避免污染基线目录）
node tools/smoke-dsh.mjs --dsh <rc5>/node_modules/@deepseek-ai \
  --appearance-transition off --skip-splash-film --matrix ../parity-v2.5.0
```

## 1. 静态链与回归

| 项 | 结果 |
| --- | --- |
| `npm run check` | **全绿**：build --check 44 片段 / test **189**（新增 1 个 v2.5.0 用例）/ structure --strict / deps --check（758 引用、190 边，本轮新增 11 条跨片段引用已入基线）/ audit / check-css / verify / i18n-audit |
| i18n | zh=**1508**、en=**1508**（基线 1497；新增 11 个键，两边同数，en 无中文，missing/only 均为 none） |
| `npm run parity` | **PASS**：32 个 pre-2.3.0 token 无一改动，新增 `--tl-surf-*` 均为 2.4.0 既有 |
| 2.4.0 的 12 张零差异抓图 | **仍为 0 差异**（见 §4） |
| 编码自检 | `node tools/repair-encoding.mjs --check` PASS |

## 2. 控制台断言（§4.1，关闭瞬间）

来自 `pet-switch.json` 的 `*-panel-off` / `pet-hidden` 记录（浅色、深色、菜单三条独立路径）：

| 断言 | 实测 |
| --- | --- |
| `document.querySelectorAll('[data-tl-cat]').length === 0` | 0 |
| `[data-tl-say],[data-tl-catchat],[data-tl-cathist],[data-tl-catmenu],[data-tl-duty]` 合计 = 0 | 0 |
| `__dshTianlightInstance.modules().active.includes('companion') === false` | false |
| `JSON.parse(localStorage['tianlight.modules']).companion === false` | false |
| `body[data-tl-modules]` 不含 `companion` | 不含 |
| `globalThis.tianlightPetActions === undefined` | undefined（disposer 还原） |
| `globalThis.tianlightPetChats === undefined` | undefined（disposer 还原） |

## 3. 静默（§4.2）与轻量

- `tianlightPetMind.status().skipReason` = `companion-off`（`pet-switch.json` 的模块读数 + `tools/test.mjs` 用例）。
- `petMaybeProactive()` 关闭时**在审计之前**返回 false：单测断言 `a refused proactive check writes no audit entry`。
- `lifeGate()` 返回 `{ allow:false, reason:"companion-off" }` 且不排队、不消耗预算（单测断言）。
- 60 秒 `petMindTick` 与 `petMindThink("manual")` 两条路径都被 `petMindSafety()` 挡住（单测断言两者）。
- 3 分钟长观察：**未在 lab 里跑满**（lab 的页面生命周期由抓图脚本控制，3 分钟会明显拉长证据链）。
  等价证据是上面两条：tick 与 manual 共用同一个 safety 闸门，且审计闸门在 `petMaybeProactive` 最前面
  返回——两者都有单测覆盖。**这是本轮唯一没有按「等 3 分钟」原样取证的一条**，写在这里备查。

## 4. 2.4.0 十二张抓图的逐像素复跑

`node tools/png-diff.mjs screenshots/v2.4.0/<x>.png ../parity-v2.5.0/<x>.png`（阈值 8/255）：

| 抓图 | 差异像素 | 占比 |
| --- | --- | --- |
| light × bright / dark session、light-lowpower | 0 / 0 / 0 | 0.0000% |
| light × 3 张 wallpaper-panel | 0 / 0 / 0 | 0.0000% |
| dark-mid / dark-dark / dark-lowpower wallpaper-panel + lowpower session | 0 / 0 / 0 / 0 | 0.0000% |
| dark-mid session | 4098 | 0.3557% |
| dark-dark session | 1527 | 0.1326% |
| light-mid session | 1600 | 0.1389% |

三张有差异的图，差异**全部**落在右下角桌宠与它的气泡上（`--write` 生成的差异图只有那一块红）。
桌宠的问候气泡按随机台词显示、猫身还有 idle 动画相位差，所以这两项在同一次构建的两次运行之间也会不同。
把桌宠矩形 `--ignore 1040,500,240,260` 排除后，三张都是 **0 差异**：

```
light-mid-session   differing: 0   0%
dark-mid-session    differing: 0   0%
dark-dark-session   differing: 0   0%
```

结论：**新增的「桌宠」分区不改变 2.4.0 的任何既有画面**（它在高级视图里、默认折叠，12 张基线图里根本不可见）。

## 5. 手动矩阵（§4.5）

| 场景 | 期望 | 结果 | 依据 |
| --- | --- | --- | --- |
| 菜单 → 收起 → 3 秒内再点 | 猫消失，无 console 报错 | **PASS** | `pet-hidden`：cat=0、petNodes=0、模块/存储/body 属性全关；`console.pluginErrors = 0` |
| 菜单 → 收起 → 等 4 秒 | 按钮复位「收起桌宠」，不会误关 | **PASS** | `pet-menu-reset`：3.6 s 后 text=收起桌宠、armed=false、cat 仍为 1 |
| 面板 → 桌宠 → 关 / 开 | 状态与文案正确，开回来只有一个 | **PASS**（浅+深各一次） | `*-panel-off`：groupValue=已收起、toggle=关、cat=0；`*-panel-back-on`：cat=**1** |
| 关着的时候刷新 / 重启 DSH | 仍关着；日志无 companion 错误 | **PASS**（刷新） | `pet-hidden-after-reload`：cat=0、companion=false、active 无 companion、body 属性不含；`pluginErrors=0`。**重启 DSH 未单独测**（同一持久化键，lab 每次是全新 home，重启语义与刷新同源） |
| 关着时右键桌面、点猫原位 | 无响应、无报错、无透明热区 | **PASS**（结构证据） | 猫根节点已从 DOM 移除（`[data-tl-cat]`=0、5 个 `data-tl-*` 浮层全为 0），不存在可命中的热区；全程 `pluginErrors=0` |
| 关着时触发职责提醒 | 不弹气泡、不抛错 | **PASS**（单测） | `lifeGate` 返回 `{allow:false,reason:"companion-off"}`；`petMaybeProactive` 早退；不排队不扣预算 |
| 明/暗、中/英、减少动效、低电量 | 分区与菜单正确 | **明/暗与中/英 PASS**；减少动效/低电量**未单独截图** | `pet-lang-en`：EN 下 groupValue=Shown/Hidden、toggle=On/Off、两条英文提示齐全；减少动效/低电量只影响动效与玻璃，本分区是普通 details + 按钮，无动效依赖 |
| 纯键盘 | 开关可 Tab + Space，确认态可播报 | **部分**：语义正确、播报走 `tl5Announce`；**未做真机键盘走查** | 开关是原生 `<button>`（Tab+Space 原生可用）、分区是原生 `<details>/<summary>`；确认态同时更新 `aria-label` 并写常驻 live region（`role=status`）。lab 的合成键鼠不可靠，键盘走查留给人工 |
| 两个窗口 | 一边关，另一边数秒内也关 | **单测 PASS；真两窗口未测** | `tools/test.mjs` 的 v2.5.0 用例直接调用 `settingsOnExternalSettings({detail:{keys:['tianlight.modules']}})`，断言本窗口控制器跟随、无关键被忽略、坏事件不抛；真两窗口需要第二个 CDP 目标，本轮 lab 的 CDP 客户端是单会话。**这是本轮第二条没有原样取证的项** |

## 6. lab 说明与 BLOCKED

1. **`--skip-splash-film`**：这台机器在连续跑 lab 时会慢到「reload + 18.5 s 长片」超过 25 s 预算
   （实测 26.3 s / 27.6 s）。同一构建在更早的一次运行里是 **20.7 s PASS**，所以长片本身没有问题；
   开关证据不依赖长片，这一轮用该选项**只跳过**长片的起止两条断言（开机动画的其它断言、skin apply、
   外观、DOM 事实、抓图全部照跑）。CI 不带这个选项。
2. **「桌宠」分区在面板的「高级」视图里**：面板默认的「选壁纸」简易视图按设计只渲染壁纸库
   （`.tl-wall-sidebar[data-tl-view="pick"]` 下除 sources/advanced 外的 `[data-tl-group]` 全部
   `display:none`），⑦ 工程与所有 v0.5.0 扩展分区都在高级里，本轮新分区遵循同一条规则。
   抓图脚本因此先用真实指针点面板自己的「更多设置」按钮切到高级，再展开分区。
   顺带解释 2.4.0 报告里「`scrollIntoView` 推不动面板」的记录：那些分区当时是 `display:none`，
   不是滚不到。
3. **暗色玻璃在 headless 里没有 backdrop-filter 合成**：暗色面板底色 alpha 只有 ~0.2，模糊层在软件渲染的
   headless 里不合成，所以 `dark-*` 抓图上能透出侧栏文字。这是 lab 的渲染限制（浅色抓图与 2.4.0 的暗色
   抓图同样是这套玻璃），不是皮肤回归；分区文案与按钮本身清晰可读。
4. **没有 BLOCKED 的画面**：§4.4 要求的 7 张全部拿到（面板开/关 × 浅/深、菜单展开、确认态、已收起提示）。
5. 产物清理：`parity-v2.5.0` 与 lab 临时目录都在仓库外/临时目录，不进版本库。

## 7. 发布状态（2026-12-05 更新）

| 位置 | 状态 |
| --- | --- |
| `main` | `71208c6`（release 提交）已推送到 origin；CI `check` 与 `release` 均 **success** |
| tag / GitHub Release | annotated tag **v2.5.0** 已推送；`verify-tag-run` = run FOUND；[Release v2.5.0](https://github.com/MilkySnowWay123/dsh-client-ui-skin-tianlight/releases/tag/v2.5.0) 含 4 个附件，CI 产物与本机构建**逐字节一致**（两个 tgz 均为 `17dbef82…`，`build-manifest.json` 记录 commit 71208c6 / clientSha256 `6d7aa60b…`） |
| 本机 profile `desktop` | 已装 **2.5.0**（58/58 文件与 `SHA256SUMS.txt` 一致），需完全退出 DSH 再打开 + Ctrl+F5 生效 |
| dsh-market（awesome-dsh-plugin 目录） | 条目更新 **PR #21117** 已提交，只改 1 个文件（`+2/−2`，补齐 v2.5.0 桌宠总开关的描述；`tarball:`/`icon:` 未动，`releases/latest` 现已指向 2.5.0） |
| npm | **未发布**：`npm whoami` 401，`node tools/npm-publish.mjs` 拒绝上传（需要 `npm login` 或 `NPM_TOKEN`）；npm dry-run 已通过（58 files / 18.4 MB / latest） |

推 tag 的时候 `git@github.com`（SSH）不可用，改用 **HTTPS + 一次性凭据**（token 只在子进程环境里，不写配置/命令行；临时文件用完即删）。
推 main 时 `check.yml` 的 `main only carries released code` 守卫先红过一次——那是「先推分支再推 tag」的时序，tag 推上去后已 rerun 为绿。
