# 天光 v2.5.1 —— 文档补丁：把 v2.5.0 的发布事实写进 README

v2.5.1 **没有任何功能或观感改动**，只修文档。发布 v2.5.0 之后才发现有三处文字停在发布前的状态，
而 `main` 的 HEAD 必须正好是已发布 tag 的提交，所以按仓库规则用一个新的 patch 版本把它们带上。

## 改了什么

- **README**
  - 顶部版本块改成真实发布状态：GitHub Release **v2.5.0** 已发布（4 个附件，CI 在干净环境重跑
    `npm run check` 后打包，与本机构建**逐字节一致**，两个 tgz 都是 `17dbef82…`）；本机 profile
    `desktop` 已装 2.5.0（58/58 文件与 `SHA256SUMS.txt` 一致，需完全退出 DSH 再打开 + Ctrl+F5）；
    npm 一栏写清「最近一版仍是 2.3.0，2.5.0 的 npm 发布需要本机凭据，步骤见 PUBLISH.md §6」。
  - 开头那段版本叙事补上 v2.4.0（可读性表面）与 v2.5.0（桌宠总开关）。
  - 「v2.5.0 · 桌宠总开关」一节补两张验收抓图（浅色收起态、深色菜单二段确认）。
- **PUBLISH.md 新增 §6.1「怎么拿到 npm 凭据」**：`npm login`（含 `npm.cmd` 绕 PowerShell 执行策略、
  发布时 `--otp`）与 Automation token（npmjs.com 生成、写进 `%USERPROFILE%\.npmrc`、用完 revoke）
  两条路；发布后怎么验证（`npm view` / `npm pack` 对 `SHA256SUMS.txt`）；`E401`、`E403 + 2FA`、
  `EPUBLISHCONFLICT` 三个常见错误的处理。
- **docs/ACCEPTANCE-v2.5.0.md §7** 换成发布后的真实五处状态（main / tag+Release / 本机 profile /
  dsh-market PR / npm），并记下「SSH 不可用、改用 HTTPS + 一次性凭据」「先推分支再推 tag 会让
  `main-is-released` 守卫先红一次、tag 推上后 rerun 为绿」这两条操作事实。

## 验证

- `npm run check` 全绿：build --check 44 片段、test 189、structure --strict、deps --check、audit、
  check-css、verify、i18n-audit（zh=en=1508）、`tools/repair-encoding.mjs --check` 无乱码。
- 只改 Markdown，`lib/client.js` 与 `assets/` 无变化；包内文件数与 2.5.0 相同（58）。
- npm：2.5.1 用本机 npm 凭据发布（`node tools/npm-publish.mjs`，先 `--dry-run`）。
