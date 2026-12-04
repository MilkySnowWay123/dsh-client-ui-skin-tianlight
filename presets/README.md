# 精选配方（presets/）

## 作者默认外观（`tianlight-default.json`，v2.0.1）

`tianlight-default.json` 是**作者自己的外观设置**导出后筛出来的快照（`format: tianlight-default-appearance`，`version: 1`），
只保留外观键：`tianlight.wallpaper`（指向随包自带的 `assets/bg-4k.mp4`，不是任何本机/WE 库路径）、
`tianlight.zones`、`tianlight.layers`、`tianlight.glass`、`tianlight.glassDepth`、`tianlight.font.family`、
`tianlight.effects`、`tianlight.context`、`tianlight.legibility`、`tianlight.playback`、`tianlight.petMedia.v1`（null = 默认 cat.png 形象）。

- 聊天记录、念头、生活记忆、权限、天气坐标、本机路径、你上传的壁纸与 WE 库条目**都不在其中**。
- 插件在**首次安装且没有任何已保存设置**时自动应用它；已有设置时绝不覆盖。
- 想恢复它：角色中枢 →「液态玻璃」卡片 →「恢复默认外观」（两次点击确认，只覆盖上述外观键，不删除任何文件）。
- 这份 JSON 与客户端内嵌的 `TL5_DEFAULT_APPEARANCE_JSON` 必须逐字节一致（`npm run check` 里的 test/audit 会强制校验）。

## 面板「⑥ 保存/分享」里的内置卡片是**规范来源**（`src/70-sidebar.js` 的 `CURATED_PRESETS`，不联网）；
这里的 JSON 是可直接复制/分享的配方副本。把文件内容粘贴进面板的「导入配方」文本框，或生成分享链接
（`#tl=…`）发给别人即可。所有配方都不联网、不上传、不收集数据。

## v0.4.0 配方（`tianlight-preset` v1）

| 文件 | 内容 |
|---|---|
| `cinema-grain.json` | 保留当前壁纸，只叠加颗粒 + 暗角 |
| `night-glow.json` | 保留当前壁纸，叠加冷色光晕 + 扫描线 |
| `clean.json` | 清空两层叠加，回到干净壁纸 |

## v0.5.0 配方（`tianlight-preset` v2）

v2 在 v1 字段（`zones` / `glass` / `lowPower` / `wallpaper` / `shader` / `layers` / `playback` / `rotation`）之外，
增加 `effects` / `context` / `legibility` / `typography` 四个可选段；导入端只按各控制器的默认字段
**逐键同类型校验**后应用，非法字段忽略，不会把坏值写进设置。

| 文件 | 内容 | 依赖的新能力 |
|---|---|---|
| `cinema-night.json` | 夜晚电影感：雨声氛围（视觉雨幕）、dissolve 转场、颗粒+暗角、固定夜间外观 | B3 氛围 / B4 转场 / C1 时段 |
| `dawn-light.json` | 清晨天光：光斑氛围、轻微视差、暖色光晕、固定黎明外观 | B1 视差 / B3 氛围 / C1 时段 |
| `focus-quiet.json` | 专注安静：生成中压暗+模糊场景（专注联动）、清空叠加、更高的可读性阈值 | C2 专注 / D5 可读性 |
| `tech-scan.json` | 科技扫描：火花点击特效、扫描线+光晕、zoom 转场 | B2 点击 / B4 转场 |
| `paper-reading.json` | 纸感阅读：衬线阅读字体、12 号以上正文、较宽内容栏与段距、轻暗角 | D4 排版增强 / D5 可读性 |

## v2.5.0 配方（`tianlight-preset` v3）

v3 在 v2 之外只多一个**可选** `surfaces` 段（`tianlight.surfaces` v1）：

```json
{ "v": 1, "guard": "auto", "sidebar": { "alpha": null }, "workspace": { "alpha": null } }
```

- `alpha: null` = 跟随壁纸（沿用公式，默认观感与 2.3.1 一致）；`0..1` = 该区域底色厚度。
- 导入端逐键同类型校验：`guard` 只接受 `auto` / `strong` / `off`，每个区域的 `alpha` 只接受数字或 `null`，
  **非法字段直接忽略**，不会把坏值写进设置。
- v1 / v2 老配方导入行为完全不变（没有 `surfaces` 段就跳过）。

| 文件 | 内容 | 依赖的新能力 |
|---|---|---|
| `bright-wallpaper-dark.json` | 深色主题 + 亮壁纸：`guard: strong`、侧栏 58%、对话区 54% | 2.5.0 可读性表面 |

## 使用与兼容

- 面板「⑥ 保存/分享 → 导入配方」粘贴 JSON；或把整个文件内容存成自己的配方副本。
- `format` 接受 `tianlight-preset` 与 `tianlight-recipe`（分享链接用的格式），`version` 1–3。
- **v0.4.0 面板**导入 v2 配方时会忽略不认识的 `effects` / `context` / `legibility` / `typography` 段，
  其余（叠加层、玻璃、省电等）照常应用；不会报错。
- **2.4.x 及更早的面板**导入 v3 配方时会忽略 `surfaces` 段，其余照常应用。
- `manualPeriod` 只在 `context.timeOfDay=true` 时生效：非 `auto` 表示固定该时段外观，不再随时钟变化。
- 配方只写配置，不包含任何壁纸/媒体文件；分享链接也不含文件，只含配置。
