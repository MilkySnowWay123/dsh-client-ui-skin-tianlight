# v2.7.3 验收报告（热修：WE 槽位 id 兼容）

> 基线：v2.7.2（已发布，完整证据见 `docs/ACCEPTANCE-v2.7.2.md`）。本版只增加一个只读兼容解析。

## 1. 改动

| 位置 | 改动 | 测试 |
|---|---|---|
| `src/56-appearance.js:appearanceModeWallpaperResolution` | 精确 id 未命中且槽位为纯数字时，再匹配 `we:<数字>`；不修改存储值 | 纯函数 3 组（兼容命中/前导零不猜/非数字不归一化） |
| `package.json` / `skin.json` / `src/10-constants.js` / `lib/index.js` | 版本 2.7.3 | build --check |
| 文档 | `RELEASE-NOTES-v2.7.3.md`、CHANGELOG、README、AUDIT §12 | — |

## 2. 验证

| 项目 | 结果 | 证据 |
|---|---|---|
| `npm run check` | **PASS：234 tests**；build 44 fragments、structure/deps/audit/css/verify/i18n 全 PASS | `D:\DeepSeek Harness(2)\check-v273-final.log` |
| 真实用户数据兼容 | 本机 profile：`wallpapers.dark="3283673017"`（v2.7.1 遗留裸数字）→ 解析器可映射到目录 `we:3283673017`；`enabled=false` 仍不应用，槽位保留 | 纯函数测试 + profile 数据核对 |
| 回归面 | v2.7.2 的 lab 26 条守卫、A9 裁判 172/172、panel-lab 12 状态、跨版本矩阵/运行时 smoke 均不涉及本解析函数的行为变化；本版未改 UI/默认值/设置键 | `docs/ACCEPTANCE-v2.7.2.md` |

## 3. 发布产物（本地与 CI 同源）

- GitHub Release `v2.7.3`：4 个附件，由 `release.yml` 从 tag 构建；资产 sha256 与本地 `dist/release` 对照核验。
- npm `dsh-client-ui-skin-tianlight@2.7.3`。
- dsh-market PR 更新（复用 #21468 分支，仅 1 个文件）。
- 本机 desktop profile 升级到 2.7.3。

## 4. 限制

同 v2.7.2（macOS/Linux、数小时挂机、dispose 在途子进程、非 loopback 宿主模型）；本版不新增未取证项。
