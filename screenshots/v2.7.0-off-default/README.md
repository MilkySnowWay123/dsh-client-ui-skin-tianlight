# 默认关闭（guard=off）证据

- 运行：v2.7.0 构建，`tools/smoke-dsh.mjs --matrix screenshots/v2.7.0-off-default --surfaces-guard off`（无 stub；32 张矩阵）。
- 全部 32 个 shot：`surfaces.guard = off`、`boosted = false`；dark-bright / dark-mid / dark-hf 的 sidebar `appliedAlpha = 0`。
- `off-vs-on.json`：ON（显式 auto）与 OFF（默认）同一 shot、同一组矩形、同一图尺寸的像素测量：
  - dark-bright-session：侧栏 alpha 0.62 → 0，背景亮度 **+0.2007**
  - dark-mid-session：0.62 → 0，**+0.1667**
  - dark-hf-clouds-169-session：0.62 → 0，**+0.1181**
  - light-dark-session：1 → 1（浅色侧栏出厂白色公式，不是护栏）
- 保留的 PNG：dark-bright / dark-mid（session + wallpaper-panel）、dark-hf-clouds / dark-hf-trees、light-dark、dark-dark、hub、settings；完整矩阵数字在 `surfaces-dom.json` + `off-vs-on.json`。
- 说明：默认关闭不承诺低对比画面仍 ≥4.5；护栏开启时的 A9 / contrast / 8ms 验收在 on1/on2 目录。
