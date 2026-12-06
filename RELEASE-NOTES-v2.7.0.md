# 天光 v2.7.0「安静的默认」发布说明

> 状态：**v2.7.0 正式版（2026-12-06）**；同一构建面向 **DSH Desktop** 与 **DSH Web GUI**。
> 桌面端从 Settings → Plugins / 插件市场安装；Web 端用 `dsh plugin --profile <profile> add` 安装。
> 实测宿主：DSH **0.2.2-rc.5**（`tools/smoke-dsh.mjs` 自建隔离 home；Node 24.21、headless Edge）。
> 验收见 [docs/ACCEPTANCE-v2.7.0.md](docs/ACCEPTANCE-v2.7.0.md)，审计见 [docs/AUDIT-v2.7.0.md](docs/AUDIT-v2.7.0.md)。

## 一句话

这一版把「可读性自动护栏」的**默认值改为关闭**：新安装、清空设置、恢复默认外观时，侧栏和对话区不再被自动压上一块半透明深色底；主题 × 壁纸的默认观感回到壁纸本身。功能本身完整保留（高级 → 可读性可手动开 auto/strong），已有设置原样保留、没有隐藏迁移。同时完成一轮壁纸面板 UX/性能/可访问性优化。

## 为什么改默认

v2.6.0 的自动档在**任何主题 × 任何壁纸**下参与求解，这对「深色 × 亮壁纸」是必需的，但对大多数默认场景是过度介入：深色主题 + 中亮/亮壁纸时，侧栏与对话区被写入 0.5+ 的深色填充，视觉上就是大块深色玻璃压在壁纸上。用户要的是「需要时才加深」，而不是「默认先加深」。

v2.7.0 的选择：

- **默认 off**：`tianlight.legibility.enabled=false`、`tianlight.surfaces.guard="off"`；新装/缺键/恢复默认外观都落到这里。
- **不覆盖已有选择**：normalizer 先读存储的显式 `auto` / `strong` / `off` / `enabled`，读不到才回退 off。没有迁移、没有隐藏标记、不改阈值（仍是 4.5，3–7 可调）与求解器。
- **功能仍完整**：壁纸面板 → 高级 → 可读性：自动/加强/关闭、侧栏/对话区厚度、对比度阈值、现场自检全部保留；`auto`/`strong` 的像素行为与 v2.6.0 一致。

## 可读性默认关闭：具体改了什么

| 位置 | 旧默认 | 新默认 |
|---|---|---|
| `TL5_DEFAULT_APPEARANCE_JSON`（schema） | `legibility.enabled=true`、`surfaces.guard="auto"` | `false`、`"off"` |
| `presets/tianlight-default.json`（作者默认外观） | 同上 | 同上 |
| `tl5SurfacesDefaults()` | `guard:"auto"` | `guard:"off"` |
| `tl5SurfacesEffectiveGuard()` 缺失/坏值回退 | `auto` | `off` |
| `surfacesDecideZone()` 非法 guard 回退 | `auto` | `off` |
| `LEGIBILITY_DEFAULTS.enabled` | `true` | `false` |
| 已存储的显式设置 | — | **原样保留**（不迁移） |

并逐项检查了「默认关闭后还会不会有深色块」：侧栏/对话区 fill alpha 默认 0（浅色侧栏保持出厂 0.80+0.20·day-lift 公式，不是护栏）、区域阴影只在 `data-tl-surf-boost` 时出现、guard off 时组件护栏目标为 0 只测量不写像素、面板/浮窗使用自己的出厂填充、夜雾/晨雾仍按主题与壁纸亮度工作（v2.3.0 起的观感，本轮未改）。默认截图与像素对比见验收报告。

## 壁纸面板：审计后的小步优化

先出审计（[docs/AUDIT-WALLPAPER-UI-v2.7.0.md](docs/AUDIT-WALLPAPER-UI-v2.7.0.md)），再按 P0/P1 做可独立回滚的小 diff：

- **首屏更「选壁纸」**：默认视图补「当前壁纸 + 画质/裁切」一行；排序行移入高级；隐藏/收藏/明暗槽四个管理按钮移回高级（不再遮挡缩略图、每卡 Tab 停靠从 5 个降到 1 个）。
- **长列表**：一次渲染 48 张 + 「显示更多」（`PANEL_LIST_PAGE`），筛选/语言/视图变化自动重置；离屏卡片 `content-visibility` 跳过布局/绘制。
- **缩略图**：本地/上传图片补 `loading=lazy` + `decoding=async`；场景/网页无预览时用可读占位 tile，不再渲染空 `<img src="">`。
- **请求与状态**：`_wallpapers` 请求可 abort，旧响应不会覆盖新列表；`_engines` 重探测有 busy/防连点；URL 探测 / 取帧在面板关闭后不再继续切壁纸；高级视图的应用失败现在可见；返回默认视图统一清筛选（不再出现幽灵筛选）。
- **响应式**：1024×700 / 900×650 压缩 sticky 间距与内边距，首个壁纸卡顶部上移（数据见验收报告），中文/英文都不溢出；Desktop 标题栏避让逻辑保持。
- **可访问性**：上传/导入的 file input 改为 sr-only 可聚焦（Tab 可达、`:focus-within` 焦点环）；来源 chips / 视图切换补 `aria-pressed`；状态/上传/URL/取帧结果补 `role=status`；选中态以下划线/字重辅助，不再只靠颜色；补齐输入框 `aria-label`。

不改宿主路由、`_wallpapers` item 形状、上传/WE 协议、默认壁纸素材、设置键、关闭即卸载、浮层栈/焦点陷阱；无新依赖。

## 验证（最终数字）

- `npm run check`：全绿（225 tests；build / structure / deps / audit / check-css / verify / i18n 全部 PASS）。
- **默认关闭**：`screenshots/v2.7.0-off-default/`（32 张）全部 `guard=off`、`boosted=false`；dark×bright / dark×mid / dark-HF 的侧栏 appliedAlpha **0.62 → 0**，侧栏背景亮度 **+0.2007 / +0.1667 / +0.1181**；对照 ON 截图见 `screenshots/v2.7.0-on1/`。
- **A9 / full**：两轮完整 ON 矩阵（on1 / on2）均 **A9 100/100、full 86 172/172，max dev 0.18**。
- **8 ms**：on1 p50 1.1 / max 4.7 ms，on2 p50 1.1 / max 2.9 ms；两轮 **86/86 ≤8 ms**。
- **contrast-probe**：on1 / on2 完整矩阵 **exit 0**；`component-calibrate --enabled composer,menu` **PASS**（decision band 87 样本 max 0.17，0 假/漏触发）。
- **主题切换**：on1 26/25/16 ms、on2 24/25/17 ms，**0 条 >50 ms** 长任务。
- **壁纸面板 before/after**：首个壁纸卡 top **315 → 274 px**（1280×900）、**315 → 263 px**（900×650 中文）；可见卡数不下降；1024×700/900×650 横向溢出 0；打开/列表/首图中位 40 / 89 / 133 ms；pick 卡片管理按钮 4→0；截图与 `metrics.json` 见 `screenshots/v2.7.0-before|after/`，对照表见 `screenshots/v2.7.0-after/README.md`。
- 详细表格、边界与限制见 [docs/ACCEPTANCE-v2.7.0.md](docs/ACCEPTANCE-v2.7.0.md)。

## 升级与兼容

- 桌面端：装完**完全退出 DSH（含托盘）再打开**，页面按 Ctrl+F5。
- 已有安装保留你显式保存的护栏设置；想体验新默认，可在 高级 → 可读性 把护栏切到「关闭」，或使用「恢复默认外观」。
- 未移动/未重打 `v2.6.0` tag；v2.6.0 仍可按原 tag 安装。
- DSH 兼容范围不变：0.2.0 / 0.2.1 / 0.2.2（含 rc.5）。
