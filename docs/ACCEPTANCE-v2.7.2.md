# v2.7.2 验收报告：主题壁纸修复 + 四轮审计加固

> 基线：`main` @ `89b157c`（v2.7.0）→ 修复分支 `fix/theme-wallpaper-revert`（v2.7.1 热修 + v2.7.2 审计修复 + 3 个独立只读子代理复核）。
> 审计：`docs/AUDIT-v2.7.1.md`（§9 第二轮、§10 第三轮、§11 第四轮）。发布说明：`RELEASE-NOTES-v2.7.2.md`。

## 1. 验证矩阵

| # | 项目 | 命令/方法 | 结果 | 证据 |
|---|---|---|---|---|
| 1 | 改动前基线 | `npm.cmd run check` @ `d42ac5e` | **PASS**：build 44 fragments、**227 tests**、其余全 PASS | `D:\DeepSeek Harness(2)\check-baseline-v271.log` |
| 2 | 最终静态链 | `node tools/build.mjs` + `npm.cmd run check` | **PASS**：**234 tests passed**（build/structure/deps/audit/css/verify/i18n 全 PASS） | `D:\DeepSeek Harness(2)\check-v272-final.log` |
| 3 | 主题壁纸守卫（lab，最终构建） | `electron-as-node tools/smoke-dsh.mjs --dsh <0.2.2-rc.5> --appearance-transition off --skip-splash-film` | **PASS**：**26 条**守卫断言，38 PASS / 0 FAIL | `smoke-final-off-v272.log` |
| 4 | 旧 profile 升级（无 `enabled` 字段） | lab：宿主镜像 PUT 旧模型 → 删本地副本 → reload | **PASS**：升级后 `enabled=false`、槽位保留；light↔dark 壁纸不变 | 同上 |
| 5 | 开启后槽位生效 | lab：`enabled:true` → 切 light→dark | **PASS**：壁纸变为槽位条目 | 同上 |
| 6 | 断网/瞬时失败 | lab：`/_wallpapers` fetch 拒绝 → 切 light↔dark | **PASS**：槽位与壁纸都不变（不再误删） | 同上 |
| 7 | 缺条目 | lab：不存在的槽位 id + 切主题 | **PASS**：槽位保留、壁纸不重绘、每会话提示一次 | 同上 |
| 8 | 异步竞态 A | lab：`/_wallpapers` 延迟 700 ms，切主题后立即手选 | **PASS**：1.8 s 后壁纸=手选、槽位=手选 id | 同上 |
| 9 | 异步竞态 B（新修复） | lab：dark 槽位已配置、light 槽位为空，开启后立即切到 light（旧请求在途） | **PASS**：`rapid dark→light` 不把 dark 槽位画到浅色模式 | 同上 |
| 10 | 多窗口 | lab：`StorageEvent` + `tianlight:settings` 注入；**真实 `window.open` 第二窗口** | **PASS**：两条通道 + 真实窗口都采纳新模型 | 同上 |
| 11 | 睡眠/唤醒 + 低功耗 15 fps | lab：3 轮 hidden→visible + `data-tl-lowpower`/`data-tl-render-tier=15` | **PASS**：槽位仍正确应用，无错误 | 同上 |
| 12 | 8K 解码 | lab：7680×4320 PNG 生成 → `Image` 解码 | **PASS**：解码成功（本次 21–110 ms） | 同上 |
| 13 | 20 轮切换 soak | lab：20× light↔dark + 强制 GC 堆对比 | **PASS**：堆增量有界（本次 −17.5 MB） | 同上，`[SOAK]` |
| 14 | 可读性管线存活 | lab：切主题后等待 `tianlightSurfaces` 采样；插件 warning 计数 | **PASS**：zones 有采样、warning=0、无插件错误 | 同上 |
| 15 | **A9 像素裁判（6 轮会话）** | `--turns 6 --surfaces-guard auto` matrix + `model-vs-probe` `--dom surfaces-dom.json` | **PASS：172/172、max 0.18**（与 v2.7.0 基线一致） | `referee-on6-v272.log`、`screenshots/v2.7.2-on6/model-vs-probe.json` |
| 16 | 可读性 ON 矩阵 · contrast | `contrast-probe` | **PASS**（默认 off 矩阵不参与该门禁：off 即用户明确关闭自动护栏） | `contrast-on-v272.log` |
| 17 | 可读性 ON 矩阵 · component | `component-calibrate --enabled composer,menu` | **PASS**：270 组对比 / 54 张 | `component-on-v272.log` |
| 18 | 面板布局/可访问性 | `panel-lab.mjs`（3 视口 × 明暗 × 中英 = 12 状态） | **PASS**：0 失败；横向溢出/越界/文字裁切/console 全 0 | `panellab-v272.log`、`screenshots/v2.7.2-panellab/metrics.json` |
| 19 | 跨版本静态兼容 | `compat-matrix --dsh <root>` | **PASS**：0.2.0-rc.2 / 0.2.1-rc.5 / 0.2.2-rc.1 / 0.2.2-rc.5 / 0.2.3-alpha.3 全 COMPATIBLE | AUDIT §10.2 |
| 20 | 跨版本运行时 | 同版本 roots 上跑完整 smoke | **PASS**：0.2.0-rc.2、0.2.1-rc.5、0.2.2-rc.1、0.2.2-rc.5、0.2.3-alpha.3 | `smoke-{0215,020rc2,022rc1,alpha3}.log` |
| 21 | 升级/桥接 | `upgrade-check`、`hook-scan --self-check`（0.2.2-rc.5） | **PASS** | `upgrade-hook-v272.log` |
| 22 | 宿主加固 | 纹理解码上限 / 符号链接拒绝 / 非法请求目标 + 契约测试 | **PASS** | `tools/test.mjs` v2.7.2 用例、check 链 |
| 23 | 第四轮引擎/桌宠/开场修复 | 失败壁纸自动回退、暂停 kill switch、splash 时序、定格恢复、取景重放 + 契约测试 | **PASS（契约/静态）**；运行时复现未自动化（对应控制器未暴露全局） | `tools/test.mjs`、AUDIT §11 |
| 24 | i18n | `tools/i18n-audit.mjs` | **PASS**：zh/en 1517 键齐全 | `check-v272-final.log` |

## 2. 未取证 / 已知限制

| 项目 | 原因 | 影响 |
|---|---|---|
| macOS / Linux 原生壳 | 本机只有 Windows；跨平台静态由 CI 矩阵负责，浏览器半只用特性检测 | 无法在本会话取证 |
| 数小时级真实挂机 | 不实际等待数小时；用 20 轮切换 + 强制 GC、3 轮可见性循环、结构不变量替代 | 代理证据，非真实时长 |
| 第四轮修复的浏览器侧复现 | 失败壁纸回退/定格继续/暂停 kill switch/splash Esc 的运行时复现需要操作皮肤内部控制器（未暴露全局） | 以契约测试 + 代码路径复核为准；风险低 |
| dispose 后取消在途子进程 | ffmpeg/场景录制/weather/pet-chat 各有硬超时，只写 profile state；完整取消需跨模块 AbortController 与独立验收 | 已记录为后续可选加固 |
| 非 loopback 监听 / opaque-origin 沙箱资源 | DSH 宿主访问模型与既有设计（PNA 阻断公网页面）；改动属访问控制边界 | 已在 AUDIT §10.3 记录理由，不改 |
| macOS/Linux 渲染像素 | 无真机 | 同上 |

## 3. 根因与改动对照

| 问题 | 位置（修复前） | 修复 | 测试 |
|---|---|---|---|
| 槽位无开关、每次 scheme 变化都应用 | `src/56-appearance.js`（v2.7.0） | v2.7.1：`enabled` opt-in + 入口；v2.7.2：关闭不写、令牌、精确匹配 | 纯函数 + lab 26 条 |
| 瞬时失败被当“已删除” | `src/56-appearance.js:454-465`（2.7.1） | 三态解析；缺条目保留槽位、提示一次 | 纯函数 + lab 断网 |
| 异步旧结果覆盖新选择 | `src/56-appearance.js` | token 在函数入口（含早退）；手选/再次切主题作废旧请求 | 契约 + lab 两种竞态 |
| 配方/分享/转码清空槽位 | `src/70b`、`src/31-engine-extra.js` | `updateSlot:false`（系统写） | 契约 |
| 多窗口旧模型写回 | `src/56-appearance.js` 无外部监听 | `storage`/`tianlight:settings` 采纳 + 中枢订阅 | 契约 + lab 真实第二窗口 |
| “已应用”子串误判 | `src/56-appearance.js:471` | 精确 URL/路径匹配 | 纯函数 9 组 |
| WE 库写入不可解析槽位 id | `src/72-we-library.js:898` | 归一化 `we:<id>` | 契约 |
| 低功耗早于取景挂载 → rail 永久停帧 | `src/60-zones.js` | 挂载时 `lowPowerController.sync()` | 契约 |
| 区域缺失时重试无界 / 预热定时器未托管 / 组件覆盖泄漏 | `src/58-legibility.js` | 有界重试、`warmTimer` 托管、断开/稳定禁解还原（含 WeakMap 修复） | 契约 + lab 存活断言 |
| 纹理解码无上限 / 非法 URL / WE 符号链接 | 宿主 `host.mjs`、`index.js` | 256 MiB/16384 上限、try/catch→400、`realPathInside` | 契约 |
| 失败壁纸无回退 | `src/30b-wallpaper-scene.js` 视频/图片错误分支 | `recoverFromWallpaperFailure()` 统一回退 | 契约 |
| 暂停不拦职责气泡 | `src/40c`、`src/42`、`src/44b` | 桥暴露 paused；lifeGate 延后 interrupt、拒绝 speak；预算不消耗 | 契约 |
| 同伴 OFF 仍可 LLM/丢延迟提醒 | `src/44c`、`src/42-life.js` | chat 拒绝 companion-off；到期提醒保留队列 | 契约 |
| 开场 Esc 后音频/GL 泄漏 + shader 抢 GPU | `src/59c`、`src/59d`、`src/30b` | destroyed 守卫；`data-tl-splash-active` 暂停 shader 绘制 | 契约 |
| 视频定格后“继续”无效 / 取景重开丢失 | `src/30b`、`src/60-zones.js` | 用户 resume 清 still；zoneController.refresh 重放取景 | 契约 |

## 4. 发布产物（本地已生成，按用户选择暂缓对外发布）

- 本地 release commit：`fix/theme-wallpaper-revert` HEAD（完整 sha 以 `dist/release/build-manifest.json` 的 `commit` 为准）。
- `node tools/pack.mjs` → `dist/dsh-client-ui-skin-tianlight-2.7.2/`：58 files / 20.3 MiB；包内 `build-info.json` 的 `commit` 与 `build-manifest.json` 一致（打包在最终 commit 之后进行）。
- `node tools/release-artifacts.mjs --version 2.7.2 --commit <full sha>` → `dist/release/`：两个同字节 `.tgz`、`SHA256SUMS.txt`（58 个包内文件 + 2 个 tgz）、`build-manifest.json`。**具体哈希以 `dist/release/build-manifest.json` 与 `SHA256SUMS.txt` 为准**（写死哈希会被 commit 本身改变）。
- `verify-install`：**完全一致 58/58**。
- **未执行**（用户选择「先不发布，只交付代码与报告」）：GitHub main 推送/tag `v2.7.2`/Release 4 附件、npm publish、dsh-market PR、本机 desktop profile 升级。恢复发布时需提供 `D:\DeepSeek Harness(2)\tokens.txt`（GITHUB_TOKEN / NPM_TOKEN）。
