# v2.7.0 审计与最小改动方案（根因 → 改动 → 验证）

> 基线：`main` @ `bf1bac1` = tag `v2.6.0`。本文件是**改动前**的根因/审计与方案记录；改动只落在 `src/`（`lib/client.js` 为构建产物），不改宿主、schema、默认壁纸素材与用户数据。
> 壁纸面板的逐项审计（结构图、问题表、P0/P1/P2 计划、需求追溯）另见 [AUDIT-WALLPAPER-UI-v2.7.0.md](AUDIT-WALLPAPER-UI-v2.7.0.md)。

## 一、可读性/护栏默认关闭

### 1. 根因（不是 CSS 玄学，是三处默认值）

| 层 | 位置 | v2.6.0 的值 | 运行结果 |
|---|---|---|---|
| schema 默认外观 | `src/12-schema.js` `TL5_DEFAULT_APPEARANCE_JSON` | `tianlight.legibility = {enabled:true,...}`、`tianlight.surfaces = {guard:"auto", alpha:null}` | 新装 / 缺键时把「可读性开 + 自动护栏」写进设置 |
| 作者默认预设 | `presets/tianlight-default.json` | 同上 | 新安装与「恢复默认外观」都回到开启态 |
| 常量 | `src/10-constants.js` `tl5SurfacesDefaults()` | `guard:"auto"` | 任何缺键/坏键都回落到 auto |
| 控制器默认 | `src/58-legibility.js` `LEGIBILITY_DEFAULTS` | `{enabled:true,...}` | 没有 `tianlight.legibility` 时面板提亮逻辑默认工作 |
| 生效回退 | `tl5SurfacesEffectiveGuard` / `surfacesDecideZone` | 未知/缺失 guard → `auto` | 旧数据缺字段时仍自动加深 |

`guard:"auto"` 的行为是：任何主题 × 任何壁纸下都按采样求解，对比度不足时给侧栏/对话区写入更高的填充 alpha（深色主题下就是半透明深色底），并在区域上打 `data-tl-surf-boost`。这就是「大面积深色块」的来源；它和夜雾/晨雾（主题自身的全页渐变）不是同一层东西。

### 2. 最小改动（不迁移、不覆盖旧选择、不加键）

1. `tl5SurfacesDefaults()`：`guard: "auto"` → `"off"`。
2. `tl5SurfacesEffectiveGuard()`：缺失/无法识别的 guard → `"off"`（与默认同口径；显式 `auto` / `strong` / `off` 原样保留）。
3. `surfacesDecideZone()`：非法的 `guard` 入参 → `"off"`（纯函数与运行期同口径）。
4. `LEGIBILITY_DEFAULTS.enabled`：`true` → `false`（面板提亮/文字阴影也不再默认工作）。
5. `TL5_DEFAULT_APPEARANCE_JSON` 与 `presets/tianlight-default.json`：`legibility.enabled=false`、`surfaces.guard="off"`。
6. **没有迁移**：normalizer 仍然先读存储值（`enabled` 布尔、`guard` 枚举）再回退默认；已有安装里的 `auto`/`strong`/`off` 不被覆盖，也不会写隐藏标记。
7. 只改默认：阈值仍是 4.5（3–7 可调）、boost 0.12、alpha 上限/求解器/组件护栏代码全部不动。

### 3. 一并检查过的「还会不会出现深色块」

- `src/20-stylesheet.js`：浅色侧栏公式 `0.80 + 0.20*day-lift` 是出厂浅色轨，不是护栏；深色侧栏/对话区默认 alpha 仍为 0。
- 区域 CSS 只在 `data-tl-surf-boost~="sidebar|workspace"` 时加文字阴影；guard off 时不会写该属性。
- 面板/浮窗的 `--tl-panel-fill` 仍按各自出厂 alpha（浅 0.74+ / 深 0.96），属于面板自身材质，不是新增的整块深色覆盖。
- 夜雾/晨雾（`--tl-night-lift` / `--tl-day-lift`）仍按主题与壁纸亮度工作，这是 v2.3.0 起的主题观感，没有在本轮改动，也不随 guard 关闭而额外加深。
- 组件护栏（composer/menu 玻璃）在 guard off 时目标为 0：只测量、不写像素（`target > 0` 才求解），因此不会留下深色/提亮补丁。
- 默认截图（见 `screenshots/v2.7.0-off-default/`）与 v2.6.0 同条件截图对比，确认「深色块」消失；对比数据写入 `docs/ACCEPTANCE-v2.7.0.md`。

### 4. 兼容性取舍

- 已有安装：显式 `auto/strong/off` 保留（**不偷偷改用户选择**）；如果旧安装里只是 2.6.0 默认种子写入的 `auto`，升级后也会保留该值——这是「不覆盖旧选择」的代价，用户可在「壁纸 → 高级 → 可读性」一键切到「关闭」。
- 新安装 / 清空设置 / 恢复默认外观：默认 off。
- 功能仍可用：面板「高级 → 可读性」保留自动/加强/关闭、阈值、区域滑杆、现场自检；`auto`/`strong` 的求解与像素效果未改。

## 二、壁纸面板 UI（先审计，后改动）

完整审计见 [AUDIT-WALLPAPER-UI-v2.7.0.md](AUDIT-WALLPAPER-UI-v2.7.0.md)。本轮只做「小 diff、可回滚」的 P0/P1：

| 类别 | 改动 | 位置 |
|---|---|---|
| 信息架构 | pick 首屏补「当前壁纸 + 画质」一行；卡片管理按钮（隐/★/☀/☾）移回高级；高级隐藏时排序行不占首屏 | `src/70b-...panel.js` |
| 性能 | 缩略图 `loading=lazy`（本地图分支）+ `decoding=async`；列表一次渲染 48 张、按需「显示更多」；`content-visibility` 跳过离屏卡；列表请求可 abort / 旧响应不覆盖新列表；重探测忙态；点击当前壁纸不再重复应用 | 同上 + `src/30-wallpaper.js` |
| 状态 | 高级视图应用失败可见；返回 pick 统一清筛选（消灭幽灵筛选）；上传空库在 pick 可见；异步探测在面板关闭后不再切壁纸 | 同上 |
| 响应式 | 1024×700 / 900×650 压缩 sticky 与内边距；面板 ≤1100 宽降到 300px；头/排序英文换行不再挤掉首屏 | `src/70-sidebar.js` CSS |
| 可访问性 | 上传/导入 file input 从 `display:none` 改为 sr-only 可聚焦 + `:focus-within` 焦点环；来源 chips / 视图切换 `aria-pressed`；异步提示 `role=status`；选中态不只靠颜色（下划线+字重）；补输入框 aria-label | 同上 |
| 安全边界 | 不改宿主路由/`_wallpapers` 形状、上传/WE 协议、默认壁纸、设置键、关闭即卸载、浮层栈与焦点陷阱；无新依赖 | — |

## 三、发布决策

- 版本：**v2.7.0（minor）**。默认观感变更 + 用户可见 UI 优化属于 minor；不是纯修复，因此不用 v2.6.1。
- 不移动 v2.6.0 tag。
- 验证顺序：`npm run check` → 默认 off 截图 → ON 矩阵两轮（contrast/A9/full/性能/component）→ Release 产物 → 本机 desktop profile 升级。
