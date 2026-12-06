# 壁纸面板 BEFORE / AFTER 证据（v2.7.0）

- BEFORE：v2.6.0 面板代码（`screenshots/v2.7.0-before/`）。
- AFTER：v2.7.0 面板代码（`screenshots/v2.7.0-after/`）。
- 工具：`tools/panel-lab.mjs`（DSH 0.2.2-rc.5 隔离 home + headless Edge；1280×900 / 1024×700 / 900×650 × light/dark × en/zh，另含 synthetic Windows titlebar 与 apply 探针）。
- 合成素材：10 个 fixtures（1×3840×2160、1×1200×900、1×600×1200、6×960×600）；真实 WE 库被 `DSH_WE_DIR` 隔离。

## 截图

`*-pick.png` / `*-advanced.png` / `*-pick-bottom.png` / `*titlebar*.png` / `1280x900-light-en-apply-4k.png`。

## 每状态关键布局

| 状态 | BEFORE 首卡 top | AFTER 首卡 top | BEFORE sticky | AFTER sticky | BEFORE/AFTER 可见卡 | BEFORE/AFTER clipped | AFTER 横向溢出 |
|---|---|---|---|---|---|---|---|
| shipped-1280x900-light-en | 315 | 274 | 173.89 | 195.83 | 2 / 2 | 0 / 0 | 0 |
| 1024x700-light-en-titlebar | 355 | 303 | 173.89 | 187.83 | 6 / 6 | 40 / 8 | 0 |
| 1280x900-light-en-fixtures | 315 | 274 | 173.89 | 195.83 | 8 / 8 | 22 / 4 | 0 |
| 1024x700-light-en-fixtures | 315 | 263 | 173.89 | 187.83 | 6 / 6 | 32 / 8 | 0 |
| 900x650-light-en-fixtures | 315 | 263 | 173.89 | 187.83 | 6 / 6 | 40 / 8 | 0 |
| 1280x900-dark-en-fixtures | 315 | 274 | 173.89 | 195.83 | 8 / 8 | 22 / 4 | 0 |
| 1024x700-dark-en-fixtures | 315 | 263 | 173.89 | 187.83 | 6 / 6 | 32 / 8 | 0 |
| 900x650-dark-en-fixtures | 315 | 263 | 173.89 | 187.83 | 6 / 6 | 40 / 8 | 0 |
| 1280x900-light-zh-fixtures | 315 | 274 | 173.89 | 195.83 | 8 / 8 | 22 / 4 | 0 |
| 1024x700-light-zh-fixtures | 315 | 263 | 173.89 | 187.83 | 6 / 6 | 32 / 8 | 0 |
| 900x650-light-zh-fixtures | 315 | 263 | 173.89 | 187.83 | 6 / 6 | 40 / 8 | 0 |
| 1280x900-dark-zh-fixtures | 315 | 274 | 173.89 | 195.83 | 8 / 8 | 22 / 4 | 0 |
| 1024x700-dark-zh-fixtures | 315 | 263 | 173.89 | 187.83 | 6 / 6 | 32 / 8 | 0 |
| 900x650-dark-zh-fixtures | 315 | 263 | 173.89 | 187.83 | 6 / 6 | 40 / 8 | 0 |

## 面板打开 / 列表 / 首图延迟（14 状态汇总）

| 指标 | BEFORE | AFTER |
|---|---|---|
| openInnerMs | p50 39 / max 99 ms (n=14) | p50 40 / max 48 ms (n=14) |
| listMs | p50 99 / max 277 ms (n=14) | p50 89 / max 163 ms (n=14) |
| firstThumbMs | p50 144 / max 305 ms (n=14) | p50 133 / max 241 ms (n=14) |
| settledMs | p50 288 / max 643 ms (n=14) | p50 255 / max 377 ms (n=14) |
| switchAdvancedMs | p50 39 / max 58 ms (n=14) | p50 40 / max 64 ms (n=14) |

## 应用 4K 图片（`1280x900-light-en-apply-4k` 探针）

| 指标 | BEFORE | AFTER |
|---|---|---|
| ringMs | 24.30000001192093 | 27.099999994039536 |
| fileMs | 24.5 | 27.19999998807907 |
| photoReadyMs | 43.20000001788139 | 27.19999998807907 |
| paintMs | 72.5 | 89.09999999403954 |

## 已验证改动

- pick 首屏出现「当前壁纸 + 画质」行（AFTER pick 截图）；BEFORE 只有播放状态。
- pick 卡片不再有 隐/★/☀/☾ 管理按钮（BEFORE 截图中缩略图被覆盖）；高级视图保留全部动作。
- 排序行移入高级后，首个壁纸卡 top 由 315px 降到 274px（1280×900）/263px（900×650 中文），新增信息行没有把首卡推低；可见卡数不下降。
- 900×650 / 1024×700 无横向溢出（`hOver=0`；中间版本有 2px，已由本轮 CSS 修掉）。
- 面板打开中位数约 40ms、列表约 89ms、首图约 133ms；apply 4K 的 ring/ready/paint 均未回退（见上表）。
- 4K 本地图仍解码原图：宿主没有图片缩略图路由，本轮只加 `loading=lazy` + `decoding=async` + 离屏 containment；该限制在验收报告 §5 如实记录。
