# 天光 v2.3.2 —— DSH 0.2.3-alpha.3 兼容实测（只登记证据，不改功能）

这是一次**纯补丁**：没有任何运行时逻辑变化，只把「已在一版真实 DSH 上跑过全套验证」这件事
写进仓库。上一版 2.3.1 的登记停在 `0.2.2-rc.5`，alpha 线（0.2.3-alpha.3）此前没有实测。

按 2026-12-04 的范围与版本更正：桌宠开关不在本轮范围（它将是后续的 2.5.0），本轮从兼容验证直接开始，
所以这一版是纯补丁 **2.3.2**，基线是线上 2.3.1。

## 1. 做了什么

| 文件 | 变化 |
| --- | --- |
| `package.json` | `version` 2.3.1 → **2.3.2**（门禁 `engines.dsh` 未动） |
| `src/10-constants.js` | `TL_BUILD_VERSION` 同步 2.3.2（开机长片标题与单测比对） |
| `skin.json` | `version` 2.3.2；`dshCompatibilityTested` 追加 `"0.2.3-alpha.3"`；tagline/description 改成「兼容 0.2.0–0.2.2，已在 0.2.3-alpha.3 验证」 |
| `docs/COMPAT-EVIDENCE.md` | 新增：一行一个版本的实测登记表 + 差异表 + lab 限制 |
| `tools/smoke-dsh.mjs` | 新增 `--appearance-transition`、`--dom`、`--send` 三个 lab 选项（只影响验证，不影响产品） |

**没有**改 `engines.dsh`、两个 optional peer、`skin.json.dshCompatibilityRange`。0.3 的门禁
仍然是 `<0.3.0-0`，`docs/COMPAT-0.3.0.md` 的结论不变。

### 一处与指令不一致的地方（有意为之）

指令 §2.5 说「`dshCompatibility` 字段同步」。实际做不到：`tools/verify.mjs` 的 manager 目录规则
要求这个单串匹配 `^\d+\.\d+\.\d+rc\d+$`（例如 `0.2.2rc5`），alpha 版本号写不进去。
所以本版的做法是：

- `dshCompatibilityTested` 追加 `"0.2.3-alpha.3"` —— 这是真正记录「验证过哪些版本」的字段；
- `dshCompatibility` 保持 `"0.2.2rc5"`（最新的 rc 线）；
- 对外口径（tagline / description / 本文 / `docs/COMPAT-EVIDENCE.md`）统一写「已在 0.2.3-alpha.3 验证」。

没有为了让一个字母更好看而去放宽目录校验（那会让所有皮肤都能写任意版本串）。如果后续希望
在目录里显示 alpha，应该改的是目录规则的版本表示法，不是这一条数据。

## 2. 实测结果（0.2.2-rc.5 基线 ↔ 0.2.3-alpha.3）

| 维度 | rc.5 | alpha.3 | 结论 |
| --- | --- | --- | --- |
| Node / DSH | 24.23.0 / 0.2.2-rc.5（`>=24.9.0`） | 24.23.0 / 0.2.3-alpha.3（`^24.22.3 \|\| >=26.13.1`） | 变：Node 下限抬高，24.23.0 满足 |
| bundle 数 | 89 | 103 | 变：+14 |
| bridge hook 命中 | 18/18 | 18/18 | 同 |
| slot 契约 | `sidebar`、`conversation.input.model`、`conversation.input.right`、`main.conversation` 均渲染 | 同 | 同 |
| 会话气泡钩子 | 静态 `data-message-bubble` 命中 | 同 | 同：2.4.0 用本地 stub 模型补了真实 6 轮对话，两版都渲染 6 个 `data-tl-bubble`（`screenshots/v2.4.0-session/`、`screenshots/v2.4.0-alpha3-session/`） |
| 输入卡 / 模型胶囊 | `data-tl-composer` / `data-tl-model` / `-label` / `-effort` | 同 | 同 |
| 设置页结构 | `settings.*` slot、`sidebar.footer.action`、`data-tl-settings=0` | 同 | 同 |
| `--dsw-*` token（抽查 10 个） | 10/10 非空 | 10/10 非空 | 同 |
| 主题服务 | `slots`/`theme`/`locale` 全在 | 同 | 同 |
| 外观：浅/深切换 | PASS，无插件报错 | PASS，多 1 个 53 ms 长任务 | 变（边缘） |
| 桌宠 | 安装、拖动、右键开中枢（开关属后续版本，本次不验证）：`pet()` 非空、`tianlightRoleHub` 已发布 | 同 | 同 |
| 对比度探针 | PASS（侧栏 6.21:1 / composer 6.18:1） | PASS（composer 占位 **4.36:1**，产品侧占位色变浅） | 变（仍达标） |

细节、截图目录与逐项工具输出见 `docs/COMPAT-EVIDENCE.md`。

## 3. 工具链

- `npm run check` 全绿（44 片段、186 个单测、结构 / deps / audit / CSS / verify / i18n）。
- `node tools/compat-matrix.mjs --dsh <rc.5> --dsh <alpha.3>`：两版都 `COMPATIBLE`。
- `node tools/hook-scan.mjs --self-check`：两版 18 行全 OK。
- `node tools/upgrade-check.mjs`：两版全 PASS。
- `node tools/smoke-dsh.mjs --matrix`：两版各 15 张抓图 + 切换计时。
- `node tools/contrast-probe.mjs`：两版 PASS。

## 4. 边界与已知 lab 限制

1. **外观 reveal 动效**：headless Edge 在 `startViewTransition` 全页快照上会死锁（CDP 30 s 超时），
   与皮肤无关，两版一致。证据用 `--appearance-transition off` 跑，模式切换本身仍实测；
   reveal 的视觉由矩阵 mid-transition 抓图负责。
2. **本版取证时没有模型凭据**：隔离 home 里发消息不产生 transcript，所以这一版的兼容表只核对了
   静态气泡钩子。真实 6 轮对话后来在 2.4.0 用本地 stub 模型补上
   （`--stub-model --turns 6`，`screenshots/v2.4.0-session/` 与 `screenshots/v2.4.0-alpha3-session/`），
   两版都是 6 个 `data-tl-bubble`，结论升级为「实测一致」。
3. **409 噪音**：隔离 home 首次启动的并发写会走一次乐观并发冲突（设计行为），Chromium 会把它记成
   一条 console error，可能让 `smoke-dsh` 的「无插件报错」断言变成偶发失败。
4. **本版没有在 0.2.3 的 rc/正式版上验证**——它们还没发布。对外只说「已在 0.2.3-alpha.3 验证」。
