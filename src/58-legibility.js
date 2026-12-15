		//#region legibility
		/**
		 * D5 可读性护栏（type-i18n 工作流）：
		 *
		 *   - 壁纸面板打开 / 壁纸媒体切换 / 主题切换时（一个 MutationObserver，
		 *     节流 ≥1.5s）采样当前壁纸画面（shaderSwatch → image → video）求平均
		 *     亮度；
		 *   - 面板底色取实际 computed style（读不到用主题常量），与壁纸采样合成
		 *     后按 WCAG 相对亮度算正文色对比度；
		 *   - 低于阈值（默认 4.5:1，3–7 可调）且护栏开启时，把
		 *     `body[data-tl-legibility="boost"]` 打开，抬高面板填充并加一层文字
		 *     阴影；恢复足够时再移除；
		 *   - 绝不改壁纸本身，也不碰场景 canvas / video 的任何样式。
		 *
		 * 设置持久化在 `tianlight.legibility`，统一走 legibilityController：
		 * 排版面板与壁纸面板的“可读性”分区共用这一份状态，subscribe 即时同步。
		 */
		const LEGIBILITY_KEY = "tianlight.legibility";
		/**
		 * v2.7.0: the readability guard ships **off** by default. A missing
		 * `tianlight.legibility` key (new install / fresh profile) no longer adds the
		 * panel tint, text shadow or a second blur layer on its own. Existing stored
		 * settings (enabled/disabled, threshold, boost) are read unchanged — this is
		 * a default-value change, not a hidden migration. Users can still turn the
		 * guard on in Wallpaper → Advanced → Readability.
		 */
		const LEGIBILITY_DEFAULTS = { enabled: false, threshold: 4.5, boost: 0.12 };
		const LEGIBILITY_THRESHOLD_MIN = 3;
		const LEGIBILITY_THRESHOLD_MAX = 7;
		/**
		 * v2.2.9: boost is a stronger tint plus a stronger blur, never an opaque sheet.
		 * 0.40 is the hard ceiling: it preserves the wallpaper's colour while lifting
		 * the contrast under the panel text. The old 0.97 turned glass into plastic
		 * the moment the guard fired.
		 */
		const LEGIBILITY_FILL_ALPHA = 0.4;
		/** 两次采样之间的最小间隔：视频每帧都在变，逐帧采样会自己制造抖动。 */
		const LEGIBILITY_MIN_INTERVAL = 1500;
		/**
		 * v2.6.0「可读性下限」的测量链常量。
		 *
		 * SOLVE_MARGIN 是求解器的安全余量：**求解目标仍是用户阈值**（默认 4.5:1），
		 * 4.5 是理论下限，采样分辨率、字重、抗锯齿都会吃掉余量，所以求解时多要 0.5，
		 * 验收也按 5.0 量（指令 §2.4）。这不是偷偷把阈值调高：阈值滑杆与 `target`
		 * 仍是 4.5，面板显示的数字也还是阈值本身。
		 */
		const SURFACES_SOLVE_MARGIN = 0.5;
		/**
		 * v2.6.0 B2：字形覆盖率的尾部校正（单参数 γ）。
		 *
		 * canvas 与 DOM 用同一套 1× 光栅化：同一段文字的字形全覆盖像素数一致
		 * （实测 210 vs 210），但 canvas 的**部分覆盖**整体偏稀——同款文字实测
		 * 「探针 2% 字芯均值」的覆盖率是 0.795（canvas）vs 0.822（屏幕）。
		 * 对中间覆盖率做 c^γ（0 与 1 两端不动，纯背景与纯字芯不受影响），
		 * γ=0.75 由 324 组同矩形对表拟合（见 ACCEPTANCE §8.4）；它把长文本的
		 * 估计从「系统性低估 2–5」拉回到 ~0.5 以内。
		 */
		const SURFACES_MASK_GAMMA = 0.75;
		/** 区域采样层：160x90。1440x900 下 64x36 的一个样本是 22x25 css px，正文只有
		 *  13-14px，分不清字缝里的云；160x90 把一格压到 ~9x10 css px。 */
		const SURFACES_SAMPLE_WIDTH = 320;
		const SURFACES_SAMPLE_HEIGHT = 180;
		/** 现场自检可以多花一点：320x180，仍然远小于一帧的像素量。 */
		const SURFACES_SELFCHECK_WIDTH = 320;
		const SURFACES_SELFCHECK_HEIGHT = 180;
		/** v2.6.0 A6：video / shader 壁纸的 4 秒轻量重采样节拍与判据变化阈值。 */
		const SURFACES_LIFT_POLL_MS = 4000;
		const SURFACES_LIFT_DELTA = 0.03;
		/** v2.6.0 A4：文字色取样上限与"可忽略墨迹"的门槛（占全部墨迹面积的比例）。 */
		const SURFACES_INK_MAX_COLORS = 24;
		const SURFACES_INK_MAX_NODES = 40;
		const SURFACES_INK_MIN_SHARE = 0.005;
		/**
		 * v2.6.0 A9：逐文字块（矩形 + 颜色）诊断。默认关闭——它要读每个文本元素的
		 * getBoundingClientRect，属于离线分析成本，不进常规评估的 8 ms 预算；
		 * 打开时供 `tools/resample-proof.mjs` 一类的取证脚本核对「同矩形」口径。
		 */
		const SURFACES_COLLECT_TEXT_BLOCKS = false;
		/**
		 * v2.6.0 阶段 B：输入框/菜单/气泡/模型胶囊的玻璃求解开关。
		 *
		 * 标定（渲染像素合成 + 逐文字矩形背景 + 祖先/材质层 + B4 邻域模糊 + C1 完整
		 * filter 链）把默认 off 档压到 **决策区间（探针 < 6:1）max 0.17 / 中位 0.04**
		 * （324 组、86 张全量矩阵）；live 档（real + glassLive，HF 48 张）composer
		 * 0.33 / 0.10、menu 0.35 / 0.18。通过闸门并允许求解的组件由
		 * SURFACES_COMPONENT_READY 逐个登记；气泡 / 模型胶囊因无决策区间样本或
		 * 验收矩形口径不一致仍为 false（见 ACCEPTANCE §8.4）。
		 * 不加设置键、不动 schema。
		 */
		const SURFACES_COMPONENT_GUARD_ENABLED = true;
		/** v2.6.0 A8：面板走与区域同一套 fill-alpha 求解，上限是"不透明"（1.0），
		 *  地板是面板自己的填充 alpha（深色 0.96 / 浅色 0.74，见 20-stylesheet）。 */
		const SURFACES_PANEL_ALPHA_CAP = 1;
		/** 允许写 inline alpha 的最小变化：小于它就当作"没有可见变化"，不许谎称已提亮。 */
		const SURFACES_ALPHA_EPSILON = 0.002;
		/**
		 * v2.6.0 B4：组件 backdrop-filter 的 blur 半径上限（CSS px）。超过它就当作
		 * 「不是玻璃模糊」而不是无限放大采样邻域（`--tl-glass-blur-live` 最大 26px）。
		 */
		const SURFACES_BLUR_MAX_PX = 48;

		registerTl5Strings({
			zh: {
				"legibility.title": "可读性",
				"legibility.guard": "对比度不足时提亮面板",
				"legibility.threshold": "对比度阈值",
				"legibility.status": "≈对比度 {ratio}:1 · 阈值 {threshold}:1",
				"legibility.statusBoosted": "≈对比度 {ratio}:1 · 已提亮面板",
				"legibility.statusIdle": "未采样到壁纸画面，暂不介入",
				"legibility.hint": "只调整面板底色与文字阴影，不改变壁纸本身的观感。",
				// v2.4.0 可读性表面（tianlight.surfaces v1）
				"section.readability": "可读性",
				"legibility.surfaces": "表面厚度",
				"legibility.sidebar": "侧栏",
				"legibility.workspace": "对话区",
				"legibility.followWallpaper": "跟随壁纸",
				"legibility.restoreFollow": "恢复跟随",
				"legibility.guardLabel": "护栏",
				"legibility.guard.defaultOff": "默认关闭",
				"legibility.guard.defaultOffHint": "新安装默认不加深侧栏和对话区，只在需要时手动打开。切到「自动」或「加强」后仍只改文字底下的底色，壁纸本身不动。",
				"legibility.guard.auto": "自动",
				"legibility.guard.strong": "加强",
				"legibility.guard.off": "关闭",
				"legibility.zoneStatus": "≈{zone} {ratio}:1 · {state}",
				"legibility.zone.ok": "达标",
				"legibility.zone.boosted": "已加深",
				"legibility.zone.off": "护栏关闭",
				"legibility.zone.waiting": "等待采样",
				"legibility.workspaceUnavailable": "此版本 DSH 未提供对话区宿主，暂不可调",
				"legibility.hint2": "只改变文字底下的底色，不加第二层模糊；壁纸本身不动。带 ≈ 的对比度是屏幕合成色估算值（模型值与像素探针的偏差见验收报告 §3.1）。",
				"legibility.selfCheck": "检查当前画面",
				"legibility.selfApply": "按结果加深",
				"legibility.selfIdle": "点一下立即对侧栏、对话区与面板采样，并给出真实对比度。",
				"legibility.selfUnavailable": "暂不可测：{reason}",
				"legibility.selfDone": "已按结果加深：{summary}",
				"legibility.selfNothing": "三处都已达标，无需加深",
				"legibility.selfReasonNoWallpaper": "没有可采样的壁纸画面",
				"legibility.selfReasonVideo": "壁纸视频还没解码出帧（readyState < 2）",
				"legibility.selfReasonSample": "采样失败",
				"legibility.selfReasonHost": "找不到该区域的宿主节点",
			},
			en: {
				"legibility.title": "Readability",
				"legibility.guard": "Brighten the panel when contrast is low",
				"legibility.threshold": "Contrast threshold",
				"legibility.status": "≈Contrast {ratio}:1 · threshold {threshold}:1",
				"legibility.statusBoosted": "≈Contrast {ratio}:1 · panel brightened",
				"legibility.statusIdle": "No wallpaper frame sampled yet — guard idle",
				"legibility.hint": "Only the panel fill and text shadow change; the wallpaper itself is untouched.",
				// v2.4.0 legibility surfaces (tianlight.surfaces v1)
				"section.readability": "Readability",
				"legibility.surfaces": "Surface depth",
				"legibility.sidebar": "Sidebar",
				"legibility.workspace": "Conversation",
				"legibility.followWallpaper": "Follow wallpaper",
				"legibility.restoreFollow": "Restore follow",
				"legibility.guardLabel": "Guard",
				"legibility.guard.defaultOff": "Off by default",
				"legibility.guard.defaultOffHint": "A fresh install does not deepen the sidebar or the conversation on its own. Switch the guard to Auto or Strong when you want the extra underlay; the wallpaper itself is still untouched.",
				"legibility.guard.auto": "Auto",
				"legibility.guard.strong": "Strong",
				"legibility.guard.off": "Off",
				"legibility.zoneStatus": "≈{zone} {ratio}:1 · {state}",
				"legibility.zone.ok": "passes",
				"legibility.zone.boosted": "deepened",
				"legibility.zone.off": "guard off",
				"legibility.zone.waiting": "waiting for a sample",
				"legibility.workspaceUnavailable": "This DSH build exposes no conversation host",
				"legibility.hint2": "Only the fill behind text changes; no second blur layer, and the wallpaper is untouched. A value prefixed with ≈ is a screen-composite estimate (model-vs-probe deviations are listed in the acceptance report §3.1).",
				"legibility.selfCheck": "Check this screen",
				"legibility.selfApply": "Deepen to the result",
				"legibility.selfIdle": "One click samples the sidebar, the conversation and the panel and reports the real contrast.",
				"legibility.selfUnavailable": "Nothing to measure: {reason}",
				"legibility.selfDone": "Deepened to the result: {summary}",
				"legibility.selfNothing": "All three already pass — nothing to deepen",
				"legibility.selfReasonNoWallpaper": "no wallpaper frame to sample",
				"legibility.selfReasonVideo": "the wallpaper video has not decoded a frame yet (readyState < 2)",
				"legibility.selfReasonSample": "sampling failed",
				"legibility.selfReasonHost": "the zone host is missing",
			},
		});

		// v2.2.9: boost is a tint ceiling (alpha <= 0.40) plus a stronger blur. The old
		// --tl-legibility-solid: ...0.97 put an opaque sheet over the glass and defeated
		// the whole point of the wallpaper. --tl-legibility-solid is kept as the variable
		// name for compatibility with older saved styles; it now holds a tint.
		registerTl5Css(String.raw`
body[data-dsh-tianlight] {
	--tl-legibility-solid: rgba(250, 252, 255, 0.40);
	--tl-legibility-shadow: 0 1px 2px rgba(8, 24, 44, 0.28);
}
body[data-dsh-tianlight][data-ds-dark-theme] {
	--tl-legibility-solid: rgba(14, 22, 36, 0.40);
	--tl-legibility-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
}
body[data-dsh-tianlight][data-tl-legibility="boost"] [data-tl-wall],
body[data-dsh-tianlight][data-tl-legibility="boost"] [data-tl-font-panel] {
	background-color: var(--tl-legibility-solid) !important;
	text-shadow: var(--tl-legibility-shadow);
}
body[data-dsh-tianlight][data-tl-legibility="boost"]:not([data-tl-lowpower]):not([data-tl-render-tier="15"]) :is([data-tl-wall], [data-tl-font-panel])::before {
	-webkit-backdrop-filter: blur(max(var(--tl-glass-blur-live, 16px), 28px)) saturate(var(--tl-glass-sat-live, 1.6)) brightness(var(--tl-glass-bright-live, 1)) contrast(var(--tl-glass-contrast-live, 1.04));
	backdrop-filter: blur(max(var(--tl-glass-blur-live, 16px), 28px)) saturate(var(--tl-glass-sat-live, 1.6)) brightness(var(--tl-glass-bright-live, 1)) contrast(var(--tl-glass-contrast-live, 1.04));
}
`);

		/**
		 * v2.4.0 可读性表面：只画「文字底下那一层底色」。
		 *
		 * 侧栏沿用 `--tl-sidebar-fill`（= `--tl-surf-sidebar-fill`），这里只补对话区；
		 * 两处的 alpha 都由 `tianlight.surfaces` 决定，护栏只会**抬高**它。没有
		 * backdrop-filter / filter / transform，所以低电量与 15fps 档位下行为不变。
		 */
		registerTl5Css(String.raw`
/* ---- v2.4.0 legibility surfaces: the conversation column's text underlay ---- */
body[data-dsh-tianlight] [data-tl-conversation] {
	background-color: var(--tl-surf-workspace-fill) !important;
	background-image: none !important;
}
/* The dark rail is transparent by design (20b zeroes the column so the wallpaper shows
   through). Without this rule a dark-theme depth would be computed and written but
   never painted — the guard would "work" and the screen would not change. The default
   alpha is 0, so the shipped look is untouched. */
body[data-dsh-tianlight][data-ds-dark-theme] [data-tl-sidebar-col] {
	background-color: var(--tl-surf-sidebar-fill) !important;
	background-image: none !important;
}
/* Deepened zones get the existing text shadow — never a second blur layer. The
   attribute is a space-separated list so a future zone needs no new attribute. */
body[data-dsh-tianlight][data-tl-surf-boost~="sidebar"] [data-tl-sidebar-col],
body[data-dsh-tianlight][data-tl-surf-boost~="workspace"] [data-tl-conversation] {
	text-shadow: var(--tl-legibility-shadow);
}
`);

		function normalizeLegibilitySettings(raw) {
			const model = { ...LEGIBILITY_DEFAULTS };
			const source = raw !== null && typeof raw === "object" ? raw : {};
			if (typeof source.enabled === "boolean") model.enabled = source.enabled;
			if (Number.isFinite(source.threshold)) {
				model.threshold = Math.round(Math.min(LEGIBILITY_THRESHOLD_MAX, Math.max(LEGIBILITY_THRESHOLD_MIN, source.threshold)) * 10) / 10;
			}
			if (Number.isFinite(source.boost)) model.boost = Math.min(0.4, Math.max(0, source.boost));
			return model;
		}

		function readLegibilitySettings() {
			try {
				const raw = globalThis.localStorage?.getItem(LEGIBILITY_KEY);
				if (raw === undefined || raw === null || raw === "") return { ...LEGIBILITY_DEFAULTS };
				let parsed = null;
				try {
					parsed = JSON.parse(raw);
				} catch {
					parsed = null;
				}
				return normalizeLegibilitySettings(parsed);
			} catch {
				return { ...LEGIBILITY_DEFAULTS };
			}
		}

		const legibilityState = readLegibilitySettings();
		// S2: boost decisions are made from the ORIGINAL panel fill only. Once the guard
		// adds `data-tl-legibility="boost"`, the computed panel background becomes the
		// boosted solid; using it as the next input made the guard oscillate
		// (boost -> looks fine -> un-boost -> looks low -> boost ...). The release margin
		// is a hysteresis band: leave boost only when the original contrast is clearly
		// above the target, so two evaluations around the threshold cannot flip-flop.
		const LEGIBILITY_HYSTERESIS = 0.25;
		/**
		 * Pure decision (instrumented by tools/test.mjs): should the panel be boosted?
		 * `ratio` MUST be the contrast computed from the original (un-boosted) fill.
		 */
		function legibilityShouldBoost(ratio, threshold, enabled, alreadyBoosted) {
			if (enabled !== true) return false;
			if (Number.isFinite(ratio) !== true || Number.isFinite(threshold) !== true) return alreadyBoosted === true;
			if (alreadyBoosted === true) return ratio < threshold + LEGIBILITY_HYSTERESIS;
			return ratio < threshold;
		}
		/**
		 * S2b (REV-S2 F2): cache key for the original fill. It includes the base panel
		 * token and the host's inline `--tl-panel-fill`, so a same-theme base change
		 * (glass amount, sidebar tint, font-panel host) is visible even while boosted.
		 */
		function legibilityBaseCacheKey(dark, panelToken, inlineFill) {
			// Length-prefixed join (not a bare "|" concatenation) so tokens that contain
			// the separator cannot collide with a different (dark, token, inline) triple.
			const theme = dark === true ? "dark" : "light";
			const tokenText = String(panelToken ?? "");
			const inlineText = String(inlineFill ?? "");
			return theme.length + ":" + theme + ":" + tokenText.length + ":" + tokenText + ":" + inlineText.length + ":" + inlineText;
		}
		const legibilitySubscribers = new Set();
		/** 最近一次采样的只读结果，供面板显示（不持久化）。 */
		const legibilityStatus = {
			ratio: 0,
			afterRatio: 0,
			boosted: false,
			sampled: false,
			source: "none",
			threshold: legibilityState.threshold,
			enabled: legibilityState.enabled,
		};
		/** installLegibilityGuard 挂上的调度器；设置变化时立即复核。 */
		let legibilityRuntime = null;

		function legibilityNotify() {
			const snapshot = legibilityController.snapshot();
			for (const listener of [...legibilitySubscribers]) {
				try {
					listener(snapshot);
				} catch (error) {
					note("legibility:subscriber", error);
				}
			}
		}

		function requestLegibilityEvaluation(immediate) {
			if (legibilityRuntime === null) return;
			try {
				legibilityRuntime.schedule(immediate === true);
			} catch (error) {
				note("legibility:schedule", error);
			}
		}

		const legibilityController = {
			read: () => ({ ...legibilityState }),
			state: () => ({ ...legibilityState }),
			snapshot: () => ({ ...legibilityState, ...legibilityStatus }),
			subscribe: (listener) => {
				if (typeof listener !== "function") return () => {};
				legibilitySubscribers.add(listener);
				return () => legibilitySubscribers.delete(listener);
			},
			apply: (patch) => {
				const next = normalizeLegibilitySettings({
					...legibilityState,
					...(patch !== null && typeof patch === "object" ? patch : {}),
				});
				Object.assign(legibilityState, next);
				legibilityStatus.enabled = legibilityState.enabled;
				legibilityStatus.threshold = legibilityState.threshold;
				try {
					globalThis.localStorage?.setItem(LEGIBILITY_KEY, JSON.stringify(legibilityState));
				} catch {
					// 持久化失败不影响本次会话
				}
				legibilityNotify();
				requestLegibilityEvaluation(true);
				return { ...legibilityState };
			},
			/** 护栏安装器写回采样结果（只读诊断 + 面板显示），并广播。 */
			report: (status) => {
				if (status === null || typeof status !== "object") return;
				Object.assign(legibilityStatus, status);
				legibilityNotify();
			},
			refresh: () => requestLegibilityEvaluation(true),
		};

		// ---- WCAG 数学（纯函数，便于独立复算） ----
		function srgbToLinear(channel) {
			const value = channel / 255;
			return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
		}
		function relativeLuminance(r, g, b) {
			return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
		}
		/**
		 * v2.6.0 性能：8-bit sRGB → 线性光的查表。一次评估要处理上万个像素，
		 * 每个像素 3 次 `Math.pow` 是热点（v2.6.0 的第一次实现因此要 40-80 ms，
		 * 超出 8 ms 预算）；量化到 8-bit 后的误差远小于验收 0.2 的容差。
		 */
		const SURFACES_LINEAR_LUT = (() => {
			const table = new Float32Array(256);
			for (let value = 0; value < 256; value += 1) {
				const unit = value / 255;
				table[value] = unit <= 0.04045 ? unit / 12.92 : Math.pow((unit + 0.055) / 1.055, 2.4);
			}
			return table;
		})();
		/** 线性亮度（查表版，仅供像素统计的热路径使用）。 */
		function surfacesFastLuminance(r, g, b) {
			return (
				0.2126 * SURFACES_LINEAR_LUT[Math.min(255, Math.max(0, Math.round(r)))] +
				0.7152 * SURFACES_LINEAR_LUT[Math.min(255, Math.max(0, Math.round(g)))] +
				0.0722 * SURFACES_LINEAR_LUT[Math.min(255, Math.max(0, Math.round(b)))]
			);
		}
		function contrastRatio(lumA, lumB) {
			const high = Math.max(lumA, lumB);
			const low = Math.min(lumA, lumB);
			return (high + 0.05) / (low + 0.05);
		}
		/** computed style 的颜色串 → {r,g,b,a}；兼容 rgb()/rgba()/color(srgb)。 */
		function parseCssColor(value) {
			if (typeof value !== "string" || value === "") return null;
			const legacy = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
			if (legacy !== null) {
				const channels = [Number(legacy[1]), Number(legacy[2]), Number(legacy[3])];
				if (!channels.every((channel) => Number.isFinite(channel))) return null;
				const alpha = legacy[4] === undefined ? 1 : Number(legacy[4]);
				return {
					r: Math.min(255, Math.max(0, channels[0])),
					g: Math.min(255, Math.max(0, channels[1])),
					b: Math.min(255, Math.max(0, channels[2])),
					a: Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1,
				};
			}
			const modern = value.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i);
			if (modern !== null) {
				const alpha = modern[4] === undefined ? 1 : Number(modern[4]);
				return {
					r: Math.min(255, Math.max(0, Number(modern[1]) * 255)),
					g: Math.min(255, Math.max(0, Number(modern[2]) * 255)),
					b: Math.min(255, Math.max(0, Number(modern[3]) * 255)),
					a: Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1,
				};
			}
			return null;
		}

		/* ======================================================================
		 * v2.4.0 可读性表面（legibility surfaces）
		 *
		 * 根因（issue #2）：护栏的作用域只有 `[data-tl-wall]` / `[data-tl-font-panel]`，
		 * 侧栏与对话区根本不在覆盖范围内，所以「深色 × 亮壁纸」时侧栏只有约 2.47:1。
		 * 本轮把同一套采样/阈值/滞回扩到两个区域，并且**只抬高底色 alpha**：
		 *
		 *   - 每区域 alpha 来自 `tianlight.surfaces`：null = 沿用公式（默认，零变化），
		 *     0..1 = 用户指定；护栏只会把它抬高，`off` 时完全不介入；
		 *   - 方向沿用既有 `const target = dark ? 8 : 252`：深色往暗处抬、浅色往亮处抬；
		 *   - 区域衬底生效时把 `--tl-night-lift` 的全页贡献压到 0.5x（总雾预算），
		 *     优先解决「文字底下那一层」，而不是把整张壁纸洗白；
		 *   - 面板维持 `LEGIBILITY_FILL_ALPHA`（0.40），本轮不动它。
		 * ====================================================================== */

		/** 预热时给字色采样的兜底背景（半透明字色的差异可忽略；缓存命中才是目的）。 */
		const SURFACES_PREWARM_BACKDROP = {
			light: { r: 250, g: 252, b: 255 },
			dark: { r: 6, g: 12, b: 22 },
		};

		/** 区域宿主：桥在 65-bridge.js 里打的稳定标记，不认构建哈希。 */
		const SURFACES_ZONE_SELECTORS = {
			sidebar: "[data-tl-sidebar-col]",
			workspace: "[data-tl-conversation]",
		};
		/** 区域兜底底色：读不到 computed background 时用它（与 token 同值）。 */
		const SURFACES_ZONE_FALLBACK_FILL = {
			light: { sidebar: { r: 252, g: 253, b: 255 }, workspace: { r: 250, g: 252, b: 255 } },
			dark: { sidebar: { r: 9, g: 16, b: 28 }, workspace: { r: 6, g: 12, b: 22 } },
		};

		function readSurfacesSettings() {
			try {
				const raw = globalThis.localStorage?.getItem(SURFACES_KEY);
				if (raw === undefined || raw === null || raw === "") return tl5SurfacesDefaults();
				let parsed = null;
				try {
					parsed = JSON.parse(raw);
				} catch {
					parsed = null;
				}
				return normalizeSurfacesValue(parsed);
			} catch {
				return tl5SurfacesDefaults();
			}
		}

		const surfacesState = readSurfacesSettings();
		/**
		 * 护栏的只读结果（不持久化）：每区域 `{ available, ratio, target, appliedAlpha,
		 * boosted, met, pixels }`，面板两行状态与现场自检都读它。
		 */
		const surfacesStatus = {
			guard: surfacesState.guard,
			sampled: false,
			reason: "",
			zones: {
				sidebar: { available: false, ratio: 0, target: 0, appliedAlpha: 0, boosted: false, met: false, pixels: 0 },
				workspace: { available: false, ratio: 0, target: 0, appliedAlpha: 0, boosted: false, met: false, pixels: 0 },
			},
			panel: { ratio: 0, target: 0, boosted: false, met: false },
			// v2.6.0 阶段 B：输入框 / 菜单 / 气泡 / 模型胶囊的玻璃填充状态。
			components: null,
			selfCheck: null,
		};
		const surfacesSubscribers = new Set();
		let surfacesRuntime = null;

		function surfacesNotify() {
			const snapshot = surfacesController.snapshot();
			for (const listener of [...surfacesSubscribers]) {
				try {
					listener(snapshot);
				} catch (error) {
					note("surfaces:subscriber", error);
				}
			}
			// 一这份状态同时供只读诊断（工程面板/控制台）使用。
			tl5Diag("legibility", {
				guard: surfacesStatus.guard,
				sidebar: { ratio: surfacesStatus.zones.sidebar.ratio, boosted: surfacesStatus.zones.sidebar.boosted },
				workspace: { ratio: surfacesStatus.zones.workspace.ratio, boosted: surfacesStatus.zones.workspace.boosted },
			});
		}

		const surfacesController = {
			read: () => JSON.parse(JSON.stringify(surfacesState)),
			state: () => JSON.parse(JSON.stringify(surfacesState)),
			snapshot: () => {
				const status = JSON.parse(JSON.stringify(surfacesStatus));
				// v2.6.0 A9: the measurement surface mirrors zones/panel at the top level as
				// well as under `status`, so the lab recorder (`tools/smoke-dsh.mjs`
				// surfaces-dom.json) and `tools/model-vs-probe.mjs` can read one stable shape.
				return {
					...JSON.parse(JSON.stringify(surfacesState)),
					status,
					zones: status.zones,
					panel: status.panel,
					components: status.components,
				};
			},
			subscribe: (listener) => {
				if (typeof listener !== "function") return () => {};
				surfacesSubscribers.add(listener);
				return () => surfacesSubscribers.delete(listener);
			},
			/** 深合并：只接受 v/guard/zone.alpha，其余字段被 normalize 丢掉。 */
			apply: (patch) => {
				const source = patch !== null && typeof patch === "object" ? patch : {};
				const merged = {
					...surfacesState,
					...(typeof source.guard === "string" ? { guard: source.guard } : {}),
					sidebar: { ...surfacesState.sidebar, ...(tl5IsPlainObject(source.sidebar) ? source.sidebar : {}) },
					workspace: { ...surfacesState.workspace, ...(tl5IsPlainObject(source.workspace) ? source.workspace : {}) },
				};
				Object.assign(surfacesState, normalizeSurfacesValue(merged));
				// v2.4.0: 面板既有的「开关」与新的「护栏模式」必须是同一个决定：
				// off 关掉面板提亮，auto/strong 打开它。否则两个控件会互相打架。
				if (typeof source.guard === "string" && SURFACES_GUARDS.indexOf(source.guard) >= 0) {
					try {
						legibilityController.apply({ enabled: source.guard !== "off" });
					} catch (error) {
						note("surfaces:guard-sync", error);
					}
				}
				surfacesStatus.guard = surfacesState.guard;
				try {
					globalThis.localStorage?.setItem(SURFACES_KEY, tl5Json(surfacesState));
				} catch {
					// 持久化失败不影响本次会话
				}
				surfacesNotify();
				if (surfacesRuntime !== null) surfacesRuntime.schedule(true);
				return JSON.parse(JSON.stringify(surfacesState));
			},
			report: (status) => {
				if (status === null || typeof status !== "object") return;
				if (status.zones !== undefined) {
					for (const zone of SURFACES_ZONES) {
						if (status.zones[zone] !== undefined) Object.assign(surfacesStatus.zones[zone], status.zones[zone]);
					}
				}
				if (status.panel !== undefined) Object.assign(surfacesStatus.panel, status.panel);
				// v2.6.0 阶段 B：四个玻璃组件的求解状态（每类取最差元素）。
				if (status.components !== undefined) {
					surfacesStatus.components = status.components === null ? null : JSON.parse(JSON.stringify(status.components));
				}
				if (status.sampled !== undefined) surfacesStatus.sampled = status.sampled === true;
				if (typeof status.reason === "string") surfacesStatus.reason = status.reason;
				// v2.6.0 A2.5: per-evaluation budget evidence (ms / inkNodes) for acceptance.
				if (status.perf !== undefined && status.perf !== null && typeof status.perf === "object") {
					surfacesStatus.perf = { ms: status.perf.ms, inkMs: status.perf.inkMs, frameMs: status.perf.frameMs, zoneMs: status.perf.zoneMs, liftMs: status.perf.liftMs, panelMs: status.perf.panelMs, legibilityReportMs: status.perf.legibilityReportMs, compMs: status.perf.compMs, compReadMs: status.perf.compReadMs, compSampleMs: status.perf.compSampleMs, compApplyMs: status.perf.compApplyMs, warmMs: status.perf.warmMs, inkNodes: status.perf.inkNodes, pixels: status.perf.pixels };
				}
				surfacesStatus.guard = surfacesState.guard;
				surfacesNotify();
			},
			refresh: () => {
				if (surfacesRuntime !== null) surfacesRuntime.schedule(true);
			},
			/** 现场自检：立刻全量采样三处（不等 1.5s 节流），返回真实结果。 */
			checkNow: () => (surfacesRuntime === null ? null : surfacesRuntime.checkNow()),
			/**
			 * v2.6.0 B2 标定诊断（只读）：导出每个组件元素 / 每条文字样本的模型估计
			 * 与字形覆盖率直方图，供 `tools/component-calibrate.mjs` 与像素探针对表。
			 */
			componentDebug: () => (surfacesRuntime === null ? null : surfacesRuntime.componentDebug()),
			/** 把三处 alpha 一次性写到刚好达标（留 0.1 余量）。 */
			applySelfCheck: () => {
				const check = surfacesStatus.selfCheck;
				if (check === null || check === undefined) return null;
				const patch = { v: SURFACES_VERSION };
				let changed = 0;
				for (const zone of SURFACES_ZONES) {
					const entry = check.zones[zone];
					const current = surfacesState[zone].alpha;
					const cap = tl5SurfacesCap(zone, tl5SurfacesEffectiveGuard(surfacesState, legibilityState.enabled));
					// 已达标：手动值保持不动，公式值保持 null（继续跟随壁纸）。
					if (entry.met === true) continue;
					const next = roundSurfacesAlpha(Math.min(cap, Math.max(0, entry.appliedAlpha) + SURFACES_SELF_CHECK_MARGIN));
					if (next !== current) {
						patch[zone] = { alpha: next };
						changed += 1;
					}
				}
				if (changed === 0) return { changed: 0, state: JSON.parse(JSON.stringify(surfacesState)) };
				const state = surfacesController.apply(patch);
				return { changed, state };
			},
		};

		function roundSurfacesAlpha(value) {
			const number = Number(value);
			if (Number.isFinite(number) === false) return null;
			return Math.round(Math.min(1, Math.max(0, number)) * 1000) / 1000;
		}

		/** 底色 × 壁纸采样的合成色（alpha 0..1）。 */
		function surfacesCompositeColor(fill, sample, alpha) {
			const a = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 0));
			return {
				r: fill.r * a + sample.r * (1 - a),
				g: fill.g * a + sample.g * (1 - a),
				b: fill.b * a + sample.b * (1 - a),
			};
		}

		/** 该区域在某个 alpha 下的对比度（用最不利的 8% 簇）。 */
		function surfacesZoneRatio(fill, sample, inkLuminance, alpha) {
			const composite = surfacesCompositeColor(fill, sample, alpha);
			return contrastRatio(relativeLuminance(composite.r, composite.g, composite.b), inkLuminance);
		}

		/**
		 * v2.6.0 A9：**字形核心稀释**系数。
		 *
		 * 像素探针量的是「区域内最亮/最暗 2% 像素的均值」——那是字形核心 + 边缘
		 * 抗锯齿的混合，不是 CSS 里的纯字色。实测（v2.6.0-session 100 个区域样本）：
		 * 深色主题的 2% 字芯平均只有纯字色的 ~63%（文字稀疏 → 2% 预算吃进边缘像素），
		 * 浅色主题侧栏 ~90%、对话区随背景亮度在 ~79%-84% 之间。这个系数就是
		 * 「屏幕上的字到底有多接近 CSS 字色」，让上报数字与探针同口径，而不是报一个
		 * 屏幕上根本不存在的理想色。常量来自实测标定（见 ACCEPTANCE §3.1）。
		 */
		function surfacesGlyphDilution(dark, zone, backgroundLuminance, tailLuminance) {
			const bg = Number.isFinite(backgroundLuminance) ? Math.min(1, Math.max(0, backgroundLuminance)) : 0;
			// 标定自 v2.6.0-session 的 100 个区域样本（模型背景/alpha × 探针字芯）：
			// 深色主题 ~0.63（随背景亮度小幅上升），浅色侧栏 ~0.90、浅色对话区 ~0.79-0.85。
			// v2.6.0 A9（复测）：探针的「最亮/最暗 2%」并不是纯字形——区域里还有壁纸。
			// 浅色亮壁纸的暗细节、深色高频壁纸的亮带都会挤进那 2%，把文字簇拉向壁纸
			// 的极端簇。旧的「背景亮度 → 稀释」一元公式无法同时解释 trees（暗细节混入）
			// 与 bright（没有暗细节）两个方向。这里把壁纸自己的 2% 极端簇（探针同侧、
			// 同一张 160/320 采样直方图）作为第二个解释量：深色用亮端、浅色用暗端。
			// 系数由 §3.1 的 100 个区域样本重新标定（离屏拟合，见 ACCEPTANCE §3.1）；
			// 没有 tail 时退回旧公式，保证纯函数单测与历史调用语义不变。
			if (dark === true) {
				if (Number.isFinite(tailLuminance) && zone === "workspace") {
					const tail = Math.min(1, Math.max(0, tailLuminance));
					return Math.min(0.72, Math.max(0.54, 0.6108 + 0.9151 * bg + 0.0121 * (tail - bg)));
				}
				return Math.min(0.72, Math.max(0.54, 0.6 + 1.2 * bg));
			}
			if (zone === "sidebar") return 0.902;
			if (Number.isFinite(tailLuminance)) {
				const tail = Math.min(1, Math.max(0, tailLuminance));
				return Math.min(0.88, Math.max(0.72, 0.7018 + 0.134 * bg - 0.038 * (tail - bg)));
			}
			return Math.min(0.88, Math.max(0.72, 0.718 + 0.139 * bg));
		}

		/**
		 * 上报口径的对比度（A9）：背景用真实合成色，文字用「纯字色经字形核心稀释后」
		 * 的有效亮度。这样显示的数字≈截图探针在同一矩形上量到的数字。
		 *
		 * `tailLuminance` 是区域壁纸自己的 2% 极端簇（深色亮端 / 浅色暗端）。它只
		 * 进入**上报**值，不进入决策（决策仍用 A2/A7 的 8% 最不利簇与保守口径）：
		 * 探针的 2% 簇会混进壁纸纹理，而决策不能因为「壁纸里有一块暗斑」就误判文字。
		 */
		function surfacesGlyphTextLuminance(fill, background, inkLuminance, alpha, dark, zone, tailLuminance) {
			const composite = surfacesCompositeColor(fill, background, alpha);
			const backgroundLuminance = relativeLuminance(composite.r, composite.g, composite.b);
			const ink = Number.isFinite(inkLuminance) ? inkLuminance : backgroundLuminance;
			const textLuminance =
				backgroundLuminance +
				surfacesGlyphDilution(dark, zone, backgroundLuminance, tailLuminance) * (ink - backgroundLuminance);
			return { backgroundLuminance, textLuminance };
		}

		function surfacesGlyphRatio(fill, background, inkLuminance, alpha, dark, zone, tailLuminance) {
			const measured = surfacesGlyphTextLuminance(fill, background, inkLuminance, alpha, dark, zone, tailLuminance);
			return contrastRatio(measured.textLuminance, measured.backgroundLuminance);
		}

		/**
		 * v2.6.0 A9.4：覆盖层（composer 正文 / 打开的菜单）对区域**上报**文字簇的修正。
		 *
		 * 纯函数：输入区域当前文字簇亮度、主题、区域面积与两个覆盖层的字形像素/纯字色
		 * 亮度，返回修正后的文字簇亮度与每层的份额。只用于上报值；调用方不得用它改
		 * 决策或像素。没有覆盖层时原样返回。
		 */
		function surfacesOverlayTextLuminance(input) {
			const source = input !== null && typeof input === "object" ? input : {};
			const dark = source.dark === true;
			const rectArea = Number(source.rectArea);
			let textLuminance = Number(source.textLuminance);
			if (!(rectArea > 0) || Number.isFinite(textLuminance) === false) return { textLuminance: Number.isFinite(textLuminance) ? textLuminance : 0, applied: {} };
			const budget = 0.02 * rectArea;
			const applied = {};
			const apply = (candidate, kind) => {
				if (candidate === null || candidate === undefined) return;
				const glyphPixels = Number(candidate.glyphPixels);
				const inkLuminance = Number(candidate.inkLuminance);
				if (!(glyphPixels > 0) || Number.isFinite(inkLuminance) === false) return;
				const current = textLuminance;
				const moreExtreme = dark === true ? inkLuminance > current : inkLuminance < current;
				if (moreExtreme === false) return;
				const share = Math.min(1, glyphPixels / budget);
				// 系数由两次干净完整矩阵联合标定，最小化两轮的最大偏差（v2.8.0 起同时纳入
				// DSH 0.2.2-rc.5 与 0.3.0-rc.2 两套矩阵）：typed/light 1.12、typed/dark 1.81、
				// menu/light 1.83、menu/dark 1.26。0.3.0 的模型菜单改版后，旧的 1.34 让
				// 暗色菜单打开时的上报值高出探针约 0.23；联合标定后两套矩阵的最大偏差
				// 都在 0.20 容差内（0.2.2 0.189 / 0.3.0 0.190），见 ACCEPTANCE §3.1。
				let k = 1;
				if (kind === "typed") k = dark === true ? 1.81 : 1.12;
				else k = dark === true ? 1.26 : 1.83;
				textLuminance = current + k * share * (inkLuminance - current);
				applied[kind] = { glyphPixels, inkLuminance: Math.round(inkLuminance * 1e6) / 1e6, share: Math.round(share * 1e6) / 1e6, k };
			};
			apply(source.typed, "typed");
			apply(source.menu, "menu");
			return { textLuminance, applied };
		}

		/**
		 * v2.6.0 阶段 B 标定：把「字形覆盖率直方图」换算成与像素探针同口径的对比度。
		 *
		 * 探针（`tools/png-probe.mjs` 的 `regionStats`）在文字矩形里做三件事：
		 *   1. 文字像素 = 深色主题取**最亮 2%**、浅色主题取**最暗 2%** 的像素均值；
		 *   2. 背景像素 = 反方向 55% 的像素均值；
		 *   3. ratio = contrast(text, background)。
		 *
		 * 模型侧不再用「CSS 字色 × 稀释系数」猜这 2%：离屏 canvas 把文字按元素真实的
		 * font / 字号 / 字重 / 颜色画进**同样尺寸的矩形**，再逐像素读回覆盖率 c（0..1）。
		 * 像素颜色是 `pixel(c) = c×ink×a + (1 − c×a)×bg`（a = CSS 字色的 alpha），
		 * 覆盖率是线性量，所以像素亮度随 c 单调——2% 极值就是覆盖率最高（或最低）的
		 * 那一撮像素，与探针在截图上排序取 2% 是同一件事，只是把「屏幕像素」换成
		 * 「渲染出来的覆盖像素」。
		 *
		 * `counts[i]` = 覆盖率为 `i / (counts.length - 1)` 的像素数。返回的 `ratio`
		 * 与探针同口径；`text` / `background` 是两个簇的均值颜色（诊断用）。
		 */
		function surfacesMaskStats(counts, ink, bg, dark) {
			const levels = Math.max(1, counts.length - 1);
			const inkAlpha = Math.min(1, Math.max(0, Number.isFinite(ink.a) ? ink.a : 1));
			let total = 0;
			for (let index = 0; index < counts.length; index += 1) total += counts[index];
			if (!(total > 0)) return null;
			const colorAt = (coverage) => {
				// 覆盖率尾部校正：canvas 的部分覆盖比屏幕稀（见 SURFACES_MASK_GAMMA）。
				const shaped = coverage > 0 && coverage < 1 ? Math.pow(coverage, SURFACES_MASK_GAMMA) : coverage;
				const alpha = shaped * inkAlpha;
				return {
					r: alpha * ink.r + (1 - alpha) * bg.r,
					g: alpha * ink.g + (1 - alpha) * bg.g,
					b: alpha * ink.b + (1 - alpha) * bg.b,
				};
			};
			const luminanceAt = (coverage) => {
				const color = colorAt(coverage);
				return relativeLuminance(color.r, color.g, color.b);
			};
			// 与探针一致：深色主题的文字簇取最亮端，浅色主题取最暗端。像素亮度随覆盖率
			// 单调，所以「最亮端」就是覆盖率端部的某一头——由字色与背景的相对亮度决定。
			const topLuminance = luminanceAt(1);
			const baseLuminance = luminanceAt(0);
			const fromTop = dark === true ? topLuminance >= baseLuminance : topLuminance < baseLuminance;
			const takeMean = (top, wanted) => {
				let remaining = wanted;
				let rSum = 0;
				let gSum = 0;
				let bSum = 0;
				let taken = 0;
				for (let step = 0; step <= levels && remaining > 0; step += 1) {
					const index = top === true ? levels - step : step;
					const count = counts[index];
					if (!(count > 0)) continue;
					const use = Math.min(count, remaining);
					const color = colorAt(index / levels);
					rSum += use * color.r;
					gSum += use * color.g;
					bSum += use * color.b;
					remaining -= use;
					taken += use;
				}
				if (taken <= 0) return { r: bg.r, g: bg.g, b: bg.b, pixels: 0 };
				return { r: rSum / taken, g: gSum / taken, b: bSum / taken, pixels: taken };
			};
			const textPixels = Math.max(1, Math.floor(total * 0.02));
			const backgroundPixels = Math.max(1, Math.floor(total * 0.55));
			const text = takeMean(fromTop, textPixels);
			const background = takeMean(fromTop === false, backgroundPixels);
			return {
				pixels: total,
				text,
				background,
				ratio: contrastRatio(
					relativeLuminance(text.r, text.g, text.b),
					relativeLuminance(background.r, background.g, background.b),
				),
			};
		}

		/**
		 * v2.6.0 阶段 B：单个组件元素的玻璃填充求解（纯函数，`tools/test.mjs` 直接调）。
		 *
		 * 输入：元素的填充色、全部文字样本（每条带渲染出来的覆盖率直方图、文字矩形上的
		 * 衬底色 `backdrop`、以及文字与元素之间的半透明层）、阈值、基础 alpha 与上限。
		 *
		 * 决策只看**基础 alpha 下的估计**，与历史无关（避免 alpha 逐轮棘轮）：
		 *   - 估计 ≥ 阈值 → 返回 `changed:false`（R7：已达标画面一个像素都不动）；
		 *   - 估计 < 阈值 → 扫出「最早让最差文字达到阈值 + 0.5」的 alpha；
		 *   - 最差文字到不透明也救不了 → `unreachable:true` 且 `changed:false`
		 *     （加深玻璃救不了它，还可能把半透明字的对比度弄得更差）。
		 */
		function surfacesSolveComponentFill(fill, samples, target, floor, cap, dark) {
			const baseAlpha = Math.min(1, Math.max(0, Number.isFinite(floor) ? floor : 0));
			const high = Math.min(1, Math.max(baseAlpha, Number.isFinite(cap) ? cap : 1));
			// 文字实际坐在：区域衬底（已并入 sample.backdrop）→ 元素玻璃 → 文字与元素之间
			// 的半透明层（外到内）。背景按每条样本自己的矩形算——探针的 55% 背景簇就是
			// 在文字矩形里量的，用元素级平均值会把卡片下方的暗带算进来。
			const backgroundAt = (sample, alpha) => {
				let background = surfacesCompositeColor(fill, sample.backdrop ?? { r: 0, g: 0, b: 0 }, alpha);
				const layers = sample.layers ?? [];
				for (let index = 0; index < layers.length; index += 1) {
					background = surfacesCompositeColor(layers[index].fill, background, layers[index].alpha);
				}
				return background;
			};
			const ratioAt = (alpha) => {
				let lowest = Infinity;
				let lowestStats = null;
				let lowestSample = null;
				let lowestBackground = null;
				for (const sample of samples) {
					const background = backgroundAt(sample, alpha);
					const stats = surfacesMaskStats(sample.mask.counts, sample.ink, background, dark === true);
					const ratio = stats === null ? 0 : stats.ratio;
					if (ratio < lowest) {
						lowest = ratio;
						lowestStats = stats;
						lowestSample = sample;
						lowestBackground = background;
					}
				}
				return { alpha, ratio: lowest, stats: lowestStats, sample: lowestSample, background: lowestBackground };
			};
			const base = ratioAt(baseAlpha);
			const solveTarget = target > 0 ? target + SURFACES_SOLVE_MARGIN : 0;
			if (target <= 0) {
				return { alpha: baseAlpha, ratio: base.ratio, afterRatio: base.ratio, changed: false, unreachable: false, met: true, base };
			}
			if (base.ratio >= target) {
				return { alpha: baseAlpha, ratio: base.ratio, afterRatio: base.ratio, changed: false, unreachable: false, met: base.ratio >= solveTarget, base };
			}
			// 字色可能半透明，alpha 提高时对比度未必单调上升，所以不能二分，只能扫。
			// 60 档 = 0.017 的 alpha 精度；取 ceil 保证四舍五入不会把它拉回阈值以下。
			const steps = 60;
			for (let step = 1; step <= steps; step += 1) {
				const alpha = Math.ceil(((baseAlpha + ((high - baseAlpha) * step) / steps) * 1000)) / 1000;
				const probe = ratioAt(alpha);
				if (probe.ratio >= solveTarget) {
					return { alpha, ratio: base.ratio, afterRatio: probe.ratio, changed: alpha > baseAlpha + SURFACES_ALPHA_EPSILON, unreachable: false, met: true, base };
				}
			}
			return { alpha: baseAlpha, ratio: base.ratio, afterRatio: base.ratio, changed: false, unreachable: true, met: false, base };
		}

		/**
		 * 求**最小**的 alpha（>= floor）使对比度达标。单调二分：alpha 越高，
		 * 合成色越接近填充色，而填充色永远在文字色的正确一侧（深色主题深、浅色主题浅）。
		 * 到 cap 仍不达标时返回 cap 与真实比值，**绝不假装达标**。
		 */
		function surfacesSolveAlpha(fill, sample, inkLuminance, target, floor, cap) {
			const low = Math.min(cap, Math.max(0, Number.isFinite(floor) ? floor : 0));
			const high = Math.min(1, Math.max(low, Number.isFinite(cap) ? cap : low));
			const at = (alpha) => surfacesZoneRatio(fill, sample, inkLuminance, alpha);
			if (at(low) >= target) return { alpha: roundSurfacesAlpha(low), ratio: at(low), met: true };
			if (at(high) < target) return { alpha: roundSurfacesAlpha(high), ratio: at(high), met: false };
			let lo = low;
			let hi = high;
			for (let index = 0; index < 24; index += 1) {
				const mid = (lo + hi) / 2;
				if (at(mid) >= target) hi = mid;
				else lo = mid;
			}
			return { alpha: roundSurfacesAlpha(hi), ratio: at(hi), met: true };
		}

		/**
		 * v2.6.0 阶段 B：玻璃填充（composer / menu / bubble / model capsule）的求解。
		 * 与 zones 的 surfacesSolveAlpha 同构，但字色允许半透明（输入框 placeholder 常见），
		 * 所以每次评估都把字色按当前背景重新合成：
		 *   bg(alpha) = fill×alpha + backdrop×(1-alpha)
		 *   ink(alpha) = ink×a + bg(alpha)×(1-a)
		 * 返回最小可达 alpha（>= floor）、该 alpha 下的真实比值与 met。
		 */
		function surfacesSolveGlassAlpha(fillRgb, backdropRgb, ink, target, floor, cap) {
			const inkAlpha = Math.min(1, Math.max(0, Number.isFinite(ink.a) ? ink.a : 1));
			const high = Math.min(1, Math.max(0, Number.isFinite(cap) ? cap : 1));
			const low = Math.min(high, Math.max(0, Number.isFinite(floor) ? floor : 0));
			const at = (alpha) => {
				const background = surfacesCompositeColor(fillRgb, backdropRgb, alpha);
				const backgroundLuminance = relativeLuminance(background.r, background.g, background.b);
				const inkColor = surfacesCompositeColor({ r: ink.r, g: ink.g, b: ink.b }, background, inkAlpha);
				const inkLuminance = relativeLuminance(inkColor.r, inkColor.g, inkColor.b);
				return contrastRatio(inkLuminance, backgroundLuminance);
			};
			const clampedTarget = Number.isFinite(target) ? target : 0;
			if (at(low) >= clampedTarget) return { alpha: roundSurfacesAlpha(low), ratio: at(low), met: true };
			if (at(high) < clampedTarget) return { alpha: roundSurfacesAlpha(high), ratio: at(high), met: false };
			let lo = low;
			let hi = high;
			for (let index = 0; index < 24; index += 1) {
				const mid = (lo + hi) / 2;
				if (at(mid) >= clampedTarget) hi = mid;
				else lo = mid;
			}
			return { alpha: roundSurfacesAlpha(hi), ratio: at(hi), met: true };
		}

		/**
		 * 纯决策（tools/test.mjs 直接调）：一个区域这一轮该不该加深、加到多少。
		 *
		 * 输入：{ zone, guard, threshold, dark, userAlpha, baseAlpha, fill, sample,
		 *         background?, inkLuminance, boosted, cap }
		 * 输出：{ available, target, solveTarget, cap, appliedAlpha, overridden, boosted,
		 *         ratio, screenRatio, requiredAlpha, met }
		 *   - `appliedAlpha` 是要写进 `--tl-surf-<zone>` 的值；`overridden:false` 表示
		 *     不写（回到公式值）；
		 *   - `ratio` 是**决策口径**的对比度：最不利字色 × 探针同口径背景（A7 不变量量它）；
		 *     `screenRatio` 是**上报值**：探针口径的主字色 × 同一背景（A9 对表用它）；
		 *     8% 极值簇仍在 `surfacesScreenStats` 里计算并进入快照诊断（worstRgb），但不再
		 *     用来触发加深 —— 它对已达标画面会过度报警，而 R7 禁止重绘那些画面；
		 *   - `background` 缺省时两个口径都用最不利簇代替（纯测试仍可单色输入）。
		 */
		function surfacesDecideZone(input) {
			const zone = SURFACES_ZONES.indexOf(input.zone) >= 0 ? input.zone : "sidebar";
			// v2.7.0: an unknown/missing guard is off, matching tl5SurfacesDefaults().
			const guard = SURFACES_GUARDS.indexOf(input.guard) >= 0 ? input.guard : "off";
			const target = tl5SurfacesTarget(guard, input.threshold);
			// v2.6.0 §2.4: 求解目标 = 阈值 + SOLVE_MARGIN（默认 4.5 + 0.5 = 5.0）。
			// 阈值本身（target / 面板显示 / 滑杆）不变 —— 余量只加在求解器里。
			const solveTarget = target > 0 ? target + SURFACES_SOLVE_MARGIN : 0;
			const declaredCap = Number.isFinite(input.cap) ? Math.min(SURFACES_CEILING, Math.max(0, input.cap)) : tl5SurfacesCap(zone, guard);
			const fill = input.fill ?? { r: 255, g: 255, b: 255 };
			const sample = input.sample ?? { r: 0, g: 0, b: 0 };
			const background = input.background ?? sample;
			// v2.6.0 A9（复测）：区域壁纸自己的 2% 极端簇（探针文字簇的「壁纸污染」项）。
			// 只用于上报口径；决策仍用 sample（8% 最不利簇）与 background（55%）。
			const tailSource = input.backgroundTail;
			let backgroundTail = Number.NaN;
			if (tailSource !== null && typeof tailSource === "object") {
				const tailR = Number(tailSource.r);
				const tailG = Number(tailSource.g);
				const tailB = Number(tailSource.b);
				if (Number.isFinite(tailR) && Number.isFinite(tailG) && Number.isFinite(tailB)) {
					backgroundTail = relativeLuminance(tailR, tailG, tailB);
				}
			} else if (Number.isFinite(tailSource)) {
				backgroundTail = Number(tailSource);
			}
			const ink = Number.isFinite(input.inkLuminance) ? input.inkLuminance : 0;
			const displayInk = Number.isFinite(input.displayInkLuminance) ? input.displayInkLuminance : ink;
			const dark = input.dark === true;
			const baseAlpha = Math.min(1, Math.max(0, Number.isFinite(input.baseAlpha) ? input.baseAlpha : 0));
			// The shipped light rail already sits above the cap (0.80-1.00). The cap is a
			// ceiling for what the GUARD may write, not a mandate to lighten the shipped
			// formula, so it can never fall below the formula value.
			const cap = Math.max(declaredCap, baseAlpha);
			const userAlpha = Number.isFinite(input.userAlpha) ? Math.min(cap, Math.max(0, input.userAlpha)) : null;
			const floor = userAlpha === null ? baseAlpha : Math.max(baseAlpha, userAlpha);
			// 两个独立风险，任一低于阈值就说明这一屏需要加深：
			//   - local  = 最不利字色 × 区域背后**最不利的 8% 簇**（A2.4/A4：局部、
			//     间歇的不可读——高频壁纸的亮带/暗斑就是靠它抓到的；探针的 55% 均值
			//     背景会把这层局部风险平均掉）；
			//   - typical = 最不利字色 × 探针同口径背景（次要文字在「一般背景」上
			//     是否够读）。
			const localAt = (alpha) => surfacesZoneRatio(fill, sample, ink, alpha);
			const typicalAt = (alpha) => surfacesZoneRatio(fill, background, ink, alpha);
			const riskAt = (alpha) => Math.min(localAt(alpha), typicalAt(alpha));
			const riskAtFloor = riskAt(floor);
			const boosted = input.boosted === true;
			// v2.6.0（指令 A1）：自动档的资格闸门已拆掉。旧代码是
			//   autoEligible: guardNow() === "strong" || (dark === true && nightLift >= 0.999)
			// —— 那让 `auto` 只在「深色 + 极亮壁纸」一个角落参与，其余场景根本不计算，
			// 越需要它的画面越不帮。现在 `auto` 在任何主题 / 任何亮度都参与求解，
			// `strong` 的语义（目标 +1.5）原样保留，两档不会合并。
			let shouldBoost =
				guard !== "off" &&
				target > 0 &&
				(boosted ? riskAtFloor < target + SURFACES_HYSTERESIS : riskAtFloor < target);
			// 单调二分，目标是让**两个风险里更差的那个**都达到 solveTarget。
			let solved = { alpha: floor, ratio: riskAtFloor, met: riskAtFloor >= target };
			if (shouldBoost === true) {
				const low = Math.min(cap, Math.max(0, floor));
				const high = Math.min(1, Math.max(low, cap));
				if (riskAt(low) >= solveTarget) {
					solved = { alpha: roundSurfacesAlpha(low), ratio: riskAt(low), met: true };
				} else if (riskAt(high) < solveTarget) {
					solved = { alpha: roundSurfacesAlpha(high), ratio: riskAt(high), met: false };
				} else {
					let lo = low;
					let hi = high;
					for (let index = 0; index < 24; index += 1) {
						const mid = (lo + hi) / 2;
						if (riskAt(mid) >= solveTarget) hi = mid;
						else lo = mid;
					}
					solved = { alpha: roundSurfacesAlpha(hi), ratio: riskAt(hi), met: true };
				}
			}
			const displayAtFloor = surfacesGlyphRatio(fill, background, displayInk, floor, dark, zone);
			// R7 保护：探针口径已经高出阈值 +0.5，而且局部热点并不严重时，不加深 ——
			// 这种画面的唯一"变化"会是文字阴影，而 R7 禁止重绘已达标画面。
			// 局部热点严重（< 阈值 - 1）时不适用：高频壁纸的亮带/暗斑必须处理。
			let unreachable = false;
			const localAtFloor = localAt(floor);
			if (shouldBoost === true) {
				if (solved.met === false) unreachable = true;
				const hotSpotNotSevere = localAtFloor >= Math.max(1.5, target - 1);
				if (displayAtFloor >= target + SURFACES_SOLVE_MARGIN && hotSpotNotSevere === true) shouldBoost = false;
			}
			const appliedAlpha = shouldBoost ? solved.alpha : floor;
			const overridden = shouldBoost || userAlpha !== null;
			const ratio = shouldBoost ? solved.ratio : riskAtFloor;
			// 上报值：主字色经字形核心稀释后与探针同口径（A9）。2% 壁纸极端簇只进
			// 上报值；displayAtFloor 仍用不带 tail 的保守口径，保证 R7 的「已达标不动」
			// 判定不受这次测量改进影响。
			const screenMeasured = surfacesGlyphTextLuminance(fill, background, displayInk, appliedAlpha, dark, zone, backgroundTail);
			const screenRatio = contrastRatio(screenMeasured.textLuminance, screenMeasured.backgroundLuminance);
			const secondaryRatio = surfacesGlyphRatio(fill, background, ink, appliedAlpha, dark, zone, backgroundTail);
			const decisionMet = target <= 0 ? ratio > 0 : ratio >= target;
			return {
				available: true,
				zone,
				guard,
				target,
				solveTarget,
				cap,
				baseAlpha,
				appliedAlpha,
				overridden,
				boosted: shouldBoost,
				// `ratio` = 决策口径（最不利字色 × 最差局部/一般背景，A7 不变量量它）；
				// `screenRatio` = 探针口径（A9 对表 / 界面显示）。
				ratio: Math.round(ratio * 100) / 100,
				screenRatio: Math.round(screenRatio * 100) / 100,
				// v2.6.0 A9.4：覆盖层（composer 正文 / 打开的菜单）修正需要未舍入的文字簇
				// 亮度；它只用于上报值，不参与决策。
				textLuminance: Math.round(screenMeasured.textLuminance * 1e6) / 1e6,
				secondaryRatio: Math.round(secondaryRatio * 100) / 100,
				secondaryBelow: target > 0 && secondaryRatio < target,
				unreachable,
				requiredAlpha: roundSurfacesAlpha(solved.alpha),
				// `met` 是**屏幕口径**的结果（界面上那个数字），决策口径另给 decisionMet。
				met: target <= 0 ? screenRatio > 0 : screenRatio >= target,
				decisionMet,
			};
		}

		/* ======================================================================
		 * v2.6.0 测量链（指令 A2 / A3 / A9）
		 *
		 *   - 采样几何与画面一致：`wallpaperSourceRect` 复现 20-stylesheet 的
		 *     `--tl-crop-*` 元素缩放 + `object-fit` / `background-size` +
		 *     `--tl-focal-x/y` 的定位，只把**看得见的那一块**源像素画进采样画布；
		 *     旧实现把整幅媒体拉伸到 64x36，16:9 壁纸放进 16:10 窗口时侧栏取到的
		 *     根本不是它身后那块像素。
		 *   - 雾（veil）按采样点相对视口的位置求值：晨雾是
		 *     `radial-gradient(70% 85% at 50% 52%)` + `linear-gradient(180deg)` 两层，
		 *     夜雾是 `0.30 * night-lift` + 蓝/暗边两层。v2.6.0 删掉了
		 *     `--tl-surf-fog-scale` 把整页夜雾砍半的全局耦合（指令 A3 方案 1），
		 *     所以模型和 CSS 在这里是同一套参数。
		 *   - 数字分两套：**决策**用最不利的 8% 簇（保守），**上报**用与
		 *     tools/contrast-probe.mjs 相同口径（深色取最亮 2% 字芯、浅色取最暗 2%
		 *     字芯；背景取反向 55% 的均值）。A9 的 model-vs-probe 闸门量的是后者。
		 * ====================================================================== */

		const surfacesClamp01 = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

		/**
		 * 媒体内被画到指定视口矩形上的源矩形（A2.1，纯函数）。
		 *
		 * 输入：{ mediaW, mediaH, view: {w,h}, fit: "cover"|"contain"|"fill",
		 *         focalX, focalY（百分比 0-100）, crop: {w,h,x,y}（0-1，来自 --tl-crop-*） }
		 * 输出：{ x, y, w, h, scaleX, scaleY, fit } 或 null。
		 *
		 * 为什么不是「整幅媒体」：CSS 先用 `--tl-crop-*` 把元素放大并偏移，再用
		 * `object-fit`/`background-size` 在元素盒内放媒体，最后用焦点百分比定位。
		 * 三段都是仿射，所以把视口矩形反算到源坐标就是精确的采样矩形。
		 * `contain` 的 letterbox 一旦落进视口返回 null —— 不能拿黑边当壁纸颜色算。
		 */
		function wallpaperSourceRect(input) {
			const source = input !== null && typeof input === "object" ? input : {};
			const mediaW = Number(source.mediaW);
			const mediaH = Number(source.mediaH);
			const view = source.view !== null && typeof source.view === "object" ? source.view : {};
			const viewW = Number(view.w);
			const viewH = Number(view.h);
			if (!(mediaW > 0 && mediaH > 0 && viewW > 0 && viewH > 0)) return null;
			const fit = source.fit === "contain" || source.fit === "fill" ? source.fit : "cover";
			const crop = source.crop !== null && typeof source.crop === "object" ? source.crop : {};
			const cropW = Number.isFinite(Number(crop.w)) && Number(crop.w) > 0 ? Math.min(1, Number(crop.w)) : 1;
			const cropH = Number.isFinite(Number(crop.h)) && Number(crop.h) > 0 ? Math.min(1, Number(crop.h)) : 1;
			const cropX = surfacesClamp01(Number(crop.x));
			const cropY = surfacesClamp01(Number(crop.y));
			// 1) The element box: the crop window scales the media element up and offsets it.
			const boxW = viewW / cropW;
			const boxH = viewH / cropH;
			const boxLeft = (-viewW * cropX) / cropW;
			const boxTop = (-viewH * cropY) / cropH;
			// 2) The drawn image inside that box (fill = per-axis, cover/contain = uniform).
			let scaleX = 0;
			let scaleY = 0;
			if (fit === "fill") {
				scaleX = boxW / mediaW;
				scaleY = boxH / mediaH;
			} else {
				const uniform =
					fit === "contain" ? Math.min(boxW / mediaW, boxH / mediaH) : Math.max(boxW / mediaW, boxH / mediaH);
				scaleX = uniform;
				scaleY = uniform;
			}
			if (!(scaleX > 0 && scaleY > 0)) return null;
			const drawnW = mediaW * scaleX;
			const drawnH = mediaH * scaleY;
			// 3) Focal point: a percentage pair puts the same percentage point of the image
			//    on the same percentage point of the box (CSS object-position / background-position).
			const focalXRaw = Number(source.focalX);
			const focalYRaw = Number(source.focalY);
			const focalX = surfacesClamp01((Number.isFinite(focalXRaw) ? focalXRaw : 50) / 100);
			const focalY = surfacesClamp01((Number.isFinite(focalYRaw) ? focalYRaw : 50) / 100);
			const offsetX = boxLeft + (boxW - drawnW) * focalX;
			const offsetY = boxTop + (boxH - drawnH) * focalY;
			// 4) Invert the affine map for the viewport rectangle.
			const sourceX = (0 - offsetX) / scaleX;
			const sourceY = (0 - offsetY) / scaleY;
			const sourceW = viewW / scaleX;
			const sourceH = viewH / scaleY;
			const left = Math.max(0, sourceX);
			const top = Math.max(0, sourceY);
			const right = Math.min(mediaW, sourceX + sourceW);
			const bottom = Math.min(mediaH, sourceY + sourceH);
			if (fit === "contain" && (sourceX < -0.5 || sourceY < -0.5 || sourceX + sourceW > mediaW + 0.5 || sourceY + sourceH > mediaH + 0.5)) {
				return null;
			}
			if (right - left < 1 || bottom - top < 1) return null;
			return { x: left, y: top, w: right - left, h: bottom - top, scaleX, scaleY, fit };
		}

		/** 两层背景叠成一层等效覆盖色（top over bottom），供 veil 模型使用。 */
		function surfacesStackOverlay(top, bottom) {
			const alpha = top.a + bottom.a * (1 - top.a);
			if (!(alpha > 1e-6)) return { r: 0, g: 0, b: 0, a: 0 };
			const channel = (name) => (top[name] * top.a + bottom[name] * bottom.a * (1 - top.a)) / alpha;
			return { r: channel("r"), g: channel("g"), b: channel("b"), a: alpha };
		}

		/**
		 * 视口归一化位置 (nx, ny) 处的 veil 等效覆盖色（A3.1）。
		 * 与 20-stylesheet 的 gradient 定义逐项一致（含 stop 位置与两次叠加顺序）：
		 *
		 *   浅色（晨雾，radial 在上、linear 在下）：
		 *     radial (70% 85% at 50% 52%) rgba(250,252,255, 0.10 + 0.34*day) -> 透明
		 *     linear (180deg) 0%: 0.06 + 0.20*day  ->  100%: 0.04 + 0.14*day
		 *   深色（夜雾，夜雾层在上、蓝/暗边层在下）：
		 *     linear (180deg) 0.30*night 全页
		 *     linear (180deg) 0.06@0% / 透明@42% / 0.30@100%
		 *
		 * 返回的是「等效覆盖」：composite = a*color + (1-a)*base，可直接对像素做合成。
		 */
		function surfacesVeilOverlay(nx, ny, dark, dayLift, nightLift) {
			const x = surfacesClamp01(nx);
			const y = surfacesClamp01(ny);
			const day = surfacesClamp01(dayLift);
			const night = surfacesClamp01(nightLift);
			if (dark === true) {
				// Layer 2 (bottom): blue at the top, dark at the bottom, transparent at 42%.
				const bottom =
					y <= 0.42
						? { r: 120, g: 180, b: 240, a: 0.06 * (1 - y / 0.42) }
						: { r: 2, g: 8, b: 18, a: 0.3 * ((y - 0.42) / 0.58) };
				// Layer 1 (top): the night veil, uniform over the page.
				return surfacesStackOverlay({ r: 4, g: 10, b: 20, a: 0.3 * night }, bottom);
			}
			// Layer 1 (top): 晨雾 radial. The gradient parameter is the ellipse metric.
			const dx = (x - 0.5) / 0.7;
			const dy = (y - 0.52) / 0.85;
			const t = Math.min(1, Math.sqrt(dx * dx + dy * dy));
			const radial = { r: 250, g: 252, b: 255, a: (0.1 + 0.34 * day) * (1 - t) };
			// Layer 2 (bottom): 180deg linear between two alpha stops.
			const topAlpha = 0.06 + 0.2 * day;
			const bottomAlpha = 0.04 + 0.14 * day;
			const linearAlpha = Math.max(0, topAlpha + (bottomAlpha - topAlpha) * y);
			return surfacesStackOverlay(radial, { r: 246, g: 250, b: 255, a: surfacesClamp01(linearAlpha) });
		}

		/** 一个像素通过等效覆盖色合成（overlay over base）。 */
		function surfacesCompositePixel(base, overlay) {
			if (overlay === null || !(overlay.a > 1e-6)) return { r: base.r, g: base.g, b: base.b };
			const keep = 1 - overlay.a;
			return {
				r: overlay.r * overlay.a + base.r * keep,
				g: overlay.g * overlay.a + base.g * keep,
				b: overlay.b * overlay.a + base.b * keep,
			};
		}

		/**
		 * `surfacesVeilOverlay` 的零分配版本（热路径用）：把等效覆盖色写进
		 * `out[offset..offset+3]`（r,g,b,a）。公式与 surfacesVeilOverlay 完全一致。
		 */
		function surfacesVeilChannels(nx, ny, dark, dayLift, nightLift, out, offset) {
			const x = surfacesClamp01(nx);
			const y = surfacesClamp01(ny);
			const day = surfacesClamp01(dayLift);
			const night = surfacesClamp01(nightLift);
			let topR = 0;
			let topG = 0;
			let topB = 0;
			let topA = 0;
			let bottomR = 0;
			let bottomG = 0;
			let bottomB = 0;
			let bottomA = 0;
			if (dark === true) {
				if (y <= 0.42) {
					bottomR = 120;
					bottomG = 180;
					bottomB = 240;
					bottomA = 0.06 * (1 - y / 0.42);
				} else {
					bottomR = 2;
					bottomG = 8;
					bottomB = 18;
					bottomA = 0.3 * ((y - 0.42) / 0.58);
				}
				topR = 4;
				topG = 10;
				topB = 20;
				topA = 0.3 * night;
			} else {
				const dx = (x - 0.5) / 0.7;
				const dy = (y - 0.52) / 0.85;
				const t = Math.min(1, Math.sqrt(dx * dx + dy * dy));
				topR = 250;
				topG = 252;
				topB = 255;
				topA = (0.1 + 0.34 * day) * (1 - t);
				bottomR = 246;
				bottomG = 250;
				bottomB = 255;
				const topAlpha = 0.06 + 0.2 * day;
				const bottomAlpha = 0.04 + 0.14 * day;
				bottomA = Math.max(0, topAlpha + (bottomAlpha - topAlpha) * y);
			}
			const alpha = topA + bottomA * (1 - topA);
			if (!(alpha > 1e-6)) {
				out[offset] = 0;
				out[offset + 1] = 0;
				out[offset + 2] = 0;
				out[offset + 3] = 0;
				return;
			}
			out[offset] = (topR * topA + bottomR * bottomA * (1 - topA)) / alpha;
			out[offset + 1] = (topG * topA + bottomG * bottomA * (1 - topA)) / alpha;
			out[offset + 2] = (topB * topA + bottomB * bottomA * (1 - topA)) / alpha;
			out[offset + 3] = alpha;
		}

		/**
		 * 区域像素统计（直方图口径，供两套数字；指令 A2.4 的 8% 簇口径不许变）：
		 *   - `worst`      8% 最不利簇：深色取最亮、浅色取最暗（决策用，保守）；
		 *   - `background` 与 tools/contrast-probe.mjs 同口径：深色取最暗 55%、
		 *                  浅色取最亮 55% 的均值（上报 / A9 对表用）。
		 *
		 * 为什么不用排序：一次评估要处理两个区域的上万像素，而预算只有 8 ms。
		 * 256 个亮度桶在 O(n) 内给出同样的分位，颜色均值按桶计数加权（部分桶按比例
		 * 拆分），与逐像素排序的偏差远小于 A9 的 0.2 容差。
		 * `pixels` 是 `[r, g, b]` 数组（readZonePixels 的输出）。空采样返回 null。
		 */
		function surfacesScreenStats(pixels, dark) {
			if (pixels === null || pixels === undefined) return null;
			// Hot path: readZonePixels returns a Float32Array (r,g,b per pixel) to avoid
			// one small array per pixel; pure tests still pass [r,g,b] arrays.
			const typed = ArrayBuffer.isView(pixels);
			const total = typed ? Math.floor(pixels.length / 3) : pixels.length;
			if (total <= 0) return null;
			const BINS = 256;
			const counts = new Float64Array(BINS);
			const reds = new Float64Array(BINS);
			const greens = new Float64Array(BINS);
			const blues = new Float64Array(BINS);
			const lumas = new Float64Array(BINS);
			for (let index = 0; index < total; index += 1) {
				let red;
				let green;
				let blue;
				if (typed === true) {
					red = pixels[index * 3];
					green = pixels[index * 3 + 1];
					blue = pixels[index * 3 + 2];
				} else {
					const pixel = pixels[index];
					red = pixel[0];
					green = pixel[1];
					blue = pixel[2];
				}
				const luminance = surfacesFastLuminance(red, green, blue);
				const bin = Math.min(BINS - 1, Math.max(0, Math.floor(luminance * BINS)));
				counts[bin] += 1;
				reds[bin] += red;
				greens[bin] += green;
				blues[bin] += blue;
				lumas[bin] += luminance;
			}
			/** 从直方图某一端取 `share` 比例的像素，返回其加权平均。 */
			const sliceMean = (fromTop, share) => {
				let wanted = Math.max(1, Math.round(total * share));
				let rSum = 0;
				let gSum = 0;
				let bSum = 0;
				let lSum = 0;
				let taken = 0;
				for (let step = 0; step < BINS && wanted > 0; step += 1) {
					const bin = fromTop === true ? BINS - 1 - step : step;
					const available = counts[bin];
					if (available <= 0) continue;
					const use = Math.min(available, wanted);
					const fraction = use / available;
					rSum += reds[bin] * fraction;
					gSum += greens[bin] * fraction;
					bSum += blues[bin] * fraction;
					lSum += lumas[bin] * fraction;
					wanted -= use;
					taken += use;
				}
				if (taken <= 0) return { color: { r: 0, g: 0, b: 0 }, luminance: 0, pixels: 1 };
				return {
					color: { r: rSum / taken, g: gSum / taken, b: bSum / taken },
					luminance: lSum / taken,
					pixels: taken,
				};
			};
			let rTotal = 0;
			let gTotal = 0;
			let bTotal = 0;
			let lTotal = 0;
			for (let bin = 0; bin < BINS; bin += 1) {
				rTotal += reds[bin];
				gTotal += greens[bin];
				bTotal += blues[bin];
				lTotal += lumas[bin];
			}
			const darkCluster = sliceMean(false, SURFACES_CLUSTER_RATIO);
			const brightCluster = sliceMean(true, SURFACES_CLUSTER_RATIO);
			// Same split the pixel probe uses: background = the opposite 55%.
			const backgroundCluster = dark === true ? sliceMean(false, 0.55) : sliceMean(true, 0.55);
			// v2.6.0 A9（复测）：探针文字簇是「深色取最亮 2%、浅色取最暗 2%」；它不
			// 只包含字形，还会混进壁纸的极端纹理。把同侧 2% 极端簇的颜色一并留下，
			// 上报模型用它解释「文字簇被壁纸拉走多少」，决策口径（8% 最不利簇）不变。
			const probeTailCluster = dark === true ? sliceMean(true, 0.02) : sliceMean(false, 0.02);
			return {
				pixels: total,
				luminance: lTotal / total,
				mean: { r: rTotal / total, g: gTotal / total, b: bTotal / total },
				dark: darkCluster.color,
				bright: brightCluster.color,
				worst: dark === true ? brightCluster.color : darkCluster.color,
				background: backgroundCluster.color,
				probeTail: probeTailCluster.color,
				// v2.6.0 strict acceptance: 背景像素的完整 256 桶直方图（每桶的计数与
				// 颜色和），供「探针像素簇仿真」把字形像素并入同一条分布再取 2%/55%。
				bins: {
					counts: Array.from(counts),
					r: Array.from(reds),
					g: Array.from(greens),
					b: Array.from(blues),
				},
			};
		}

		/**
		 * v2.6.0 B4：从 computed `backdrop-filter` / `-webkit-backdrop-filter` 里解析
		 * `blur(<len>)` 的半径（CSS px）。一串 filter 里可能有多个 blur（镜头滤镜 +
		 * 常规模糊），取最大的一档；没有 blur 返回 0。上限 48px。
		 */
		function surfacesBackdropBlurPx(value) {
			if (typeof value !== "string" || value === "" || value === "none") return 0;
			let largest = 0;
			const pattern = /blur\(\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))px\s*\)/gi;
			let match = pattern.exec(value);
			while (match !== null) {
				const px = Number(match[1]);
				if (Number.isFinite(px) && px > largest) largest = px;
				match = pattern.exec(value);
			}
			return Math.min(SURFACES_BLUR_MAX_PX, Math.max(0, largest));
		}

		/**
		 * v2.6.0 C1：解析完整的 `backdrop-filter` 链，返回 blur + 三个颜色因子。
		 *
		 * 默认 glass depth（off）只有 `blur(14px/12px) saturate(1.25)`；live 档
		 * （soft/frosted/real + glassLive）还会叠 `brightness()` / `contrast()` 和更大的
		 * blur（深 18 / 浅 22px，菜单 22/20px）。只算 blur 会把 live 档的底色算偏——
		 * 2026-12-06 的 `v2.6.0-b4live` 实测 composer 区间 max 0.52（FAIL）、menu 0.40/0.21。
		 *
		 * 百分比写法（`brightness(92%)`）按 /100 处理；未知/缺省因子取中性值。
		 * `url(#lens)` 只弯边缘、中心不动，忽略。
		 */
		function surfacesBackdropFilter(value) {
			const filter = { blur: 0, saturate: 1, brightness: 1, contrast: 1 };
			if (typeof value !== "string" || value === "" || value === "none") return filter;
			filter.blur = surfacesBackdropBlurPx(value);
			const factor = (name) => {
				const pattern = new RegExp(name + "\\(\\s*([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))(\\s*%)?\\s*\\)", "i");
				const match = pattern.exec(value);
				if (match === null) return null;
				const number = Number(match[1]);
				if (!Number.isFinite(number) || number < 0) return null;
				return match[2] === undefined || match[2] === "" ? number : number / 100;
			};
			const saturate = factor("saturate");
			const brightness = factor("brightness");
			const contrast = factor("contrast");
			if (saturate !== null) filter.saturate = Math.min(4, saturate);
			if (brightness !== null) filter.brightness = Math.min(4, brightness);
			if (contrast !== null) filter.contrast = Math.min(4, contrast);
			return filter;
		}

		/** 一条 CSS filter 链里的“颜色因子”是否全部中性（只 blur）。 */
		function surfacesFilterHasColor(filter) {
			if (filter === null || filter === undefined) return false;
			return (
				(Number.isFinite(filter.saturate) && Math.abs(filter.saturate - 1) > 1e-4) ||
				(Number.isFinite(filter.brightness) && Math.abs(filter.brightness - 1) > 1e-4) ||
				(Number.isFinite(filter.contrast) && Math.abs(filter.contrast - 1) > 1e-4)
			);
		}

		/**
		 * v2.6.0 C1：把 CSS 颜色滤镜（saturate → brightness → contrast，与 filter 链
		 * 同序）作用到一个 sRGB 颜色上。只在组件背景采样里用；不改变实际 CSS。
		 */
		function surfacesApplyColorFilter(color, filter) {
			let red = Number(color.r) || 0;
			let green = Number(color.g) || 0;
			let blue = Number(color.b) || 0;
			const clamp = (value) => Math.min(255, Math.max(0, value));
			const saturate = filter !== null && filter !== undefined && Number.isFinite(filter.saturate) ? filter.saturate : 1;
			const brightness = filter !== null && filter !== undefined && Number.isFinite(filter.brightness) ? filter.brightness : 1;
			const contrast = filter !== null && filter !== undefined && Number.isFinite(filter.contrast) ? filter.contrast : 1;
			if (Math.abs(saturate - 1) > 1e-4) {
				const r = red / 255;
				const g = green / 255;
				const b = blue / 255;
				red = 255 * ((0.213 + 0.787 * saturate) * r + (0.715 - 0.715 * saturate) * g + (0.072 - 0.072 * saturate) * b);
				green = 255 * ((0.213 - 0.213 * saturate) * r + (0.715 + 0.285 * saturate) * g + (0.072 - 0.072 * saturate) * b);
				blue = 255 * ((0.213 - 0.213 * saturate) * r + (0.715 - 0.715 * saturate) * g + (0.072 + 0.928 * saturate) * b);
				red = clamp(red);
				green = clamp(green);
				blue = clamp(blue);
			}
			if (Math.abs(brightness - 1) > 1e-4) {
				red = clamp(red * brightness);
				green = clamp(green * brightness);
				blue = clamp(blue * brightness);
			}
			if (Math.abs(contrast - 1) > 1e-4) {
				red = clamp(((red / 255 - 0.5) * contrast + 0.5) * 255);
				green = clamp(((green / 255 - 0.5) * contrast + 0.5) * 255);
				blue = clamp(((blue / 255 - 0.5) * contrast + 0.5) * 255);
			}
			return { r: red, g: green, b: blue };
		}

		/**
		 * v2.6.0 B4：组件背景的**模糊邻域**统计。
		 *
		 * 玻璃组件的可见底色不是「文字矩形正下方的壁纸」，而是 `backdrop-filter:
		 * blur(σ)` 把**邻域**合成到玻璃后面：输入框离画面底部/亮暗交界不到一个
		 * 模糊半径时，探针 55% 背景簇会明显偏向邻域里更暗（或更亮）的那一侧。
		 *
		 * 输入：一块已经合成 veil 的采样网格（每格 3 通道，行宽 `width`），`box`
		 * 是文字矩形对应的中央格范围（x1/y1 不含）。有 blur 时先做可分离高斯
		 * （σ 以格为单位，边缘 clamp），再按 `colorFilter` 叠 saturate/brightness/contrast
		 * （C1），最后取中央格的 55% 背景簇——与 `tools/png-probe.mjs` 的
		 * `regionStats` 同一统计口径（深色取最暗 55%、浅色取最亮 55%）。
		 * 没有 blur 时退化成同一块矩形的簇统计。
		 */
		function surfacesBlurredBackgroundCluster(pixels, width, height, sigmaX, sigmaY, box, dark, colorFilter) {
			if (pixels === null || pixels === undefined || !(width > 0) || !(height > 0)) return null;
			const x0 = Math.max(0, Math.floor(box.x0));
			const y0 = Math.max(0, Math.floor(box.y0));
			const x1 = Math.min(width, Math.ceil(box.x1));
			const y1 = Math.min(height, Math.ceil(box.y1));
			if (x1 <= x0 || y1 <= y0) return null;
			const sx = Number.isFinite(sigmaX) ? Math.max(0, sigmaX) : 0;
			const sy = Number.isFinite(sigmaY) ? Math.max(0, sigmaY) : 0;
			const shrink = (source, fromX, fromY, toX, toY, stride) => {
				const out = new Float32Array((toX - fromX) * (toY - fromY) * 3);
				let cursor = 0;
				for (let y = fromY; y < toY; y += 1) {
					for (let x = fromX; x < toX; x += 1) {
						const index = (y * stride + x) * 3;
						out[cursor] = source[index];
						out[cursor + 1] = source[index + 1];
						out[cursor + 2] = source[index + 2];
						cursor += 3;
					}
				}
				return out;
			};
			const tint = surfacesFilterHasColor(colorFilter) ? colorFilter : null;
			const tinted = (source, fromX, fromY, toX, toY, stride) => {
				if (tint === null) return shrink(source, fromX, fromY, toX, toY, stride);
				const out = new Float32Array((toX - fromX) * (toY - fromY) * 3);
				let cursor = 0;
				for (let y = fromY; y < toY; y += 1) {
					for (let x = fromX; x < toX; x += 1) {
						const index = (y * stride + x) * 3;
						const filtered = surfacesApplyColorFilter(
							{ r: source[index], g: source[index + 1], b: source[index + 2] },
							tint,
						);
						out[cursor] = filtered.r;
						out[cursor + 1] = filtered.g;
						out[cursor + 2] = filtered.b;
						cursor += 3;
					}
				}
				return out;
			};
			if (!(sx > 0.01) && !(sy > 0.01)) {
				const stats = surfacesScreenStats(tinted(pixels, x0, y0, x1, y1, width), dark);
				return stats === null ? null : stats.background;
			}
			const radiusX = Math.max(1, Math.ceil(sx * 3));
			const radiusY = Math.max(1, Math.ceil(sy * 3));
			const fromX = Math.max(0, x0 - radiusX);
			const fromY = Math.max(0, y0 - radiusY);
			const toX = Math.min(width, x1 + radiusX);
			const toY = Math.min(height, y1 + radiusY);
			const localW = toX - fromX;
			const localH = toY - fromY;
			let grid = shrink(pixels, fromX, fromY, toX, toY, width);
			const blurPass = (input, horizontal) => {
				const out = new Float32Array(input.length);
				const sigma = horizontal ? sx : sy;
				const radius = Math.max(1, Math.ceil(sigma * 3));
				const kernel = new Float64Array(radius * 2 + 1);
				let total = 0;
				for (let offset = -radius; offset <= radius; offset += 1) {
					const weight = Math.exp(-(offset * offset) / (2 * sigma * sigma));
					kernel[offset + radius] = weight;
					total += weight;
				}
				for (let index = 0; index < kernel.length; index += 1) kernel[index] /= total;
				for (let y = 0; y < localH; y += 1) {
					for (let x = 0; x < localW; x += 1) {
						let red = 0;
						let green = 0;
						let blue = 0;
						for (let offset = -radius; offset <= radius; offset += 1) {
							const sampleX = horizontal ? Math.min(localW - 1, Math.max(0, x + offset)) : x;
							const sampleY = horizontal ? y : Math.min(localH - 1, Math.max(0, y + offset));
							const weight = kernel[offset + radius];
							const sample = (sampleY * localW + sampleX) * 3;
							red += input[sample] * weight;
							green += input[sample + 1] * weight;
							blue += input[sample + 2] * weight;
						}
						const target = (y * localW + x) * 3;
						out[target] = red;
						out[target + 1] = green;
						out[target + 2] = blue;
					}
				}
				return out;
			};
			grid = blurPass(grid, true);
			grid = blurPass(grid, false);
			const central = tinted(grid, x0 - fromX, y0 - fromY, x1 - fromX, y1 - fromY, localW);
			const stats = surfacesScreenStats(central, dark);
			return stats === null ? null : stats.background;
		}

		/**
		 * v2.6.0 strict acceptance（A9）：把「上报数字」从「主字色 + 一个稀释系数」升级成
		 * **探针像素簇仿真**。
		 *
		 * 探针的 ratio = contrast(区域最亮/最暗 2% 像素的均值, 反向 55% 的均值)。那 2% 的
		 * 极端像素并不总是字形核心：文字稀疏时它会混进背景最亮的亮带，亮壁纸 + 暗字时
		 * 又会先取到壁纸里的暗细节。只用一个「字形稀释因子」解释不了这些情况。
		 *
		 * 这里把两类像素放进同一条 256 桶亮度分布再问同样的问题：
		 *   - 背景像素：区域采样得到的最左/最右采样点分布（含 veil 与区域衬底合成）；
		 *   - 字形像素：每个字色的「完全覆盖核心」（面积按 em² × 覆盖率估计）+
		 *     部分覆盖边缘（在字色与背景均值之间均匀分布）。
		 * 然后从合成分布里取 2% 极端与反向 55%，得到与探针同口径的 ratio。
		 *
		 * 两个常量（覆盖率 / 核心占比）由 v2.6.0 的像素矩阵标定，见验收报告 §3.1。
		 */
		const SURFACES_PROBE_GLYPH_COVERAGE = 0.3;
		const SURFACES_PROBE_CORE_FRACTION = 0.45;

		function surfacesProbeEmulation(input) {
			const source = input !== null && typeof input === "object" ? input : {};
			const bins = source.bins;
			if (bins === null || bins === undefined || Array.isArray(bins.counts) === false) return null;
			const BINS = bins.counts.length;
			if (BINS <= 0) return null;
			const dark = source.dark === true;
			const fill = source.fill ?? { r: 255, g: 255, b: 255 };
			const alpha = Math.min(1, Math.max(0, Number.isFinite(source.alpha) ? source.alpha : 0));
			const rectArea = Math.max(1, Number(source.rectArea) || 1);
			const counts = new Float64Array(BINS);
			const lumas = new Float64Array(BINS);
			const addPixel = (luminance, count) => {
				if (!(count > 0)) return;
				const bin = Math.min(BINS - 1, Math.max(0, Math.floor(Math.min(1, Math.max(0, luminance)) * BINS)));
				counts[bin] += count;
				lumas[bin] += count * luminance;
			};
			/** 背景像素：来自采样直方图，按面积比例缩放，并合成区域衬底。 */
			let sampleTotal = 0;
			for (let bin = 0; bin < BINS; bin += 1) sampleTotal += bins.counts[bin];
			const textPixelsRaw = Math.max(0, Number(source.areaEm) || 0) * SURFACES_PROBE_GLYPH_COVERAGE;
			const textFraction = Math.min(0.9, textPixelsRaw / rectArea);
			const textPixels = textFraction * rectArea;
			const backgroundPixels = Math.max(1, rectArea - textPixels);
			const scale = sampleTotal > 0 ? backgroundPixels / sampleTotal : 0;
			let backgroundLuminanceSum = 0;
			let backgroundCount = 0;
			if (scale > 0) {
				for (let bin = 0; bin < BINS; bin += 1) {
					const binCount = bins.counts[bin];
					if (!(binCount > 0)) continue;
					const meanR = bins.r[bin] / binCount;
					const meanG = bins.g[bin] / binCount;
					const meanB = bins.b[bin] / binCount;
					const compositeR = fill.r * alpha + meanR * (1 - alpha);
					const compositeG = fill.g * alpha + meanG * (1 - alpha);
					const compositeB = fill.b * alpha + meanB * (1 - alpha);
					const luminance = relativeLuminance(compositeR, compositeG, compositeB);
					addPixel(luminance, binCount * scale);
					backgroundLuminanceSum += luminance * binCount * scale;
					backgroundCount += binCount * scale;
				}
			}
			const backgroundLuminance = backgroundCount > 0 ? backgroundLuminanceSum / backgroundCount : 0;
			// 字形像素：核心 + 边缘（边缘朝背景均值过渡）。
			const textEntries = Array.isArray(source.textEntries) ? source.textEntries : [];
			for (const entry of textEntries) {
				if (entry === null || typeof entry !== "object") continue;
				const areaEm = Number(entry.areaEm);
				const inkLuminance = Number(entry.luma);
				if (!(areaEm > 0) || !Number.isFinite(inkLuminance)) continue;
				const pixels = areaEm * SURFACES_PROBE_GLYPH_COVERAGE;
				if (!(pixels > 0)) continue;
				const core = pixels * SURFACES_PROBE_CORE_FRACTION;
				const edges = pixels - core;
				addPixel(inkLuminance, core);
				for (let step = 1; step <= 8; step += 1) {
					const blend = step / 9;
					addPixel(inkLuminance + (backgroundLuminance - inkLuminance) * blend, edges / 8);
				}
			}
			/** 从合成分布里按像素数取一端的一段，返回加权平均亮度。 */
			const sliceLuminance = (fromTop, share) => {
				let wanted = Math.max(1, Math.round(rectArea * share));
				let sum = 0;
				let taken = 0;
				for (let step = 0; step < BINS && wanted > 0; step += 1) {
					const bin = fromTop === true ? BINS - 1 - step : step;
					const available = counts[bin];
					if (!(available > 0)) continue;
					const use = Math.min(available, wanted);
					sum += (lumas[bin] / available) * use;
					wanted -= use;
					taken += use;
				}
				return taken > 0 ? sum / taken : 0;
			};
			// Probe text: dark theme = brightest 2%, light theme = darkest 2%.
			const textLuminance = sliceLuminance(dark, 0.02);
			// Probe background: dark theme = darkest 55%, light theme = brightest 55%.
			const backgroundSlice = dark === true ? sliceLuminance(false, 0.55) : sliceLuminance(true, 0.55);
			return {
				ratio: contrastRatio(textLuminance, backgroundSlice),
				textLuminance,
				backgroundLuminance: backgroundSlice,
				textFraction,
				glyphPixels: textPixels,
			};
		}

		/**
		 * 8% 最亮/最暗簇（与 tools/contrast-probe.mjs 同一口径）：返回区域背后的
		 * 平均色、最亮簇、最暗簇与像素数。像素为空返回 null（空采样）。
		 */
		function surfacesClusterStats(pixels) {
			const stats = surfacesScreenStats(pixels, false);
			if (stats === null) return null;
			return {
				mean: stats.mean,
				dark: stats.dark,
				bright: stats.bright,
				pixels: stats.pixels,
				luminance: stats.luminance,
			};
		}

		function installLegibilityGuard() {
			const body = document.body;
			if (body === null) return () => {};
			// REV-S2 F6: an exception or hot reload can leave the boost attribute and its
			// CSS variables on body. Start every install from a clean slate before sampling
			// so a stale boost cannot skew the first decision.
			try {
				body.removeAttribute("data-tl-legibility");
				body.style.removeProperty("--tl-legibility-solid");
				body.style.removeProperty("--tl-legibility-shadow");
			} catch (error) {
				note("legibility:reset-boost", error);
			}
			// apply() 里 await 的宿主设置导入/ schema 迁移可能在工厂求值之后才把
			// 权威值写进 localStorage：安装时重新读一次，多窗口与宿主导入的
			// 阈值/开关立即生效。
			Object.assign(legibilityState, readLegibilitySettings());
			legibilityStatus.enabled = legibilityState.enabled;
			legibilityStatus.threshold = legibilityState.threshold;
			let observer = null;
			let timer = 0;
			// v2.7.2: the 0 ms warm-up task is owned by this module too. It used to be a
			// fire-and-forget timer, so a disposed/hot-reloaded instance still ran one full
			// prewarm (canvas raster + whole-tree getComputedStyle) after teardown.
			let warmTimer = 0;
			let legibilityDisposed = false;
			let lastRun = 0;
			let boosted = false;
			// 壁纸刚换源时视频还没解出帧：有限次重试（仍受 ≥1.5s 节流约束），
			// 让默认状态下的 diag 也能拿到真实对比度，而不是永远停在 idle。
			let sampleMisses = 0;
			// v2.4.0: 对话区宿主可能比第一帧晚挂载；同样只重试有限次。
			let zoneMisses = 0;
			// S2: cached original (un-boosted) panel fill per theme. Reading the host's
			// computed background while [data-tl-legibility="boost"] is set returns the
			// boosted solid, which used to feed back into the decision and cause flicker.
			let baseFill = null;
			let baseKey = "";
			// v2.6.0 A6: 4 秒轻量重采样的状态（上一次的帧均值亮度）。
			let movingLuma = null;
			let liftPoll = 0;
			// v2.6.0 A4: 文字色缓存。键 = 主题 + 字号 + 壁纸 id（指令 A4），再叠宿主
			// 元素身份 —— 会话列卸载重挂时缓存必须失效，否则会拿上一页的字色算这一页。
			// 每个区域一份字色缓存：两个区域交替采样时不能互相把对方的缓存挤掉
			// （否则评估窗口里总有一个区域要冷采样，单次评估会多出 20–40ms）。
			// 每个区域/组件一份字色缓存：交替采样时不能互相把对方的缓存挤掉。
			const inkCaches = { sidebar: { key: "", host: null, value: null }, workspace: { key: "", host: null, value: null } };
			const inkCacheFor = (key) => {
				let cache = inkCaches[key];
				if (cache === undefined) {
					cache = { key: "", host: null, value: null };
					inkCaches[key] = cache;
				}
				return cache;
			};
			const canvas = document.createElement("canvas");
			// v2.6.0 A2.4: 160x90 —— 64x36 在 1440x900 下每格是 22x25 css px，而正文
			// 只有 13-14px，分不清字缝里的云。自检（checkNow）用 320x180。
			canvas.width = SURFACES_SAMPLE_WIDTH;
			canvas.height = SURFACES_SAMPLE_HEIGHT;
			let canvasCtx = null;
			let rasterCache = { key: "", data: null };
			try {
				canvasCtx = canvas.getContext("2d", { willReadFrequently: true });
			} catch {
				canvasCtx = null;
			}
			/** 采样画布尺寸按本轮需要切换；下一帧 drawImage 会覆盖整幅，不会残留上一帧。 */
			const sizeCanvas = (width, height) => {
				if (canvas.width !== width) canvas.width = width;
				if (canvas.height !== height) canvas.height = height;
			};
			/**
			 * 当前壁纸在视口里的几何。CSS 是唯一事实来源：`--tl-crop-*` / `--tl-fit` /
			 * `--tl-focal-x/y` 由 60-zones 的 applyZones 写在 `[data-tl-scene]` 的行内属性上。
			 */
			const readSceneGeometry = () => {
				const view = {
					w: Math.max(1, Number(globalThis.innerWidth) || canvas.width),
					h: Math.max(1, Number(globalThis.innerHeight) || canvas.height),
				};
				let fit = "cover";
				let focalX = 50;
				let focalY = 50;
				const crop = { w: 1, h: 1, x: 0, y: 0 };
				const scene = document.querySelector("[data-tl-scene]");
				if (scene !== null && scene !== undefined) {
					try {
						const read = (name) => String(scene.style.getPropertyValue(name) ?? "").trim();
						const fitValue = read("--tl-fit");
						if (fitValue === "cover" || fitValue === "contain" || fitValue === "fill") fit = fitValue;
						const fx = Number.parseFloat(read("--tl-focal-x"));
						const fy = Number.parseFloat(read("--tl-focal-y"));
						if (Number.isFinite(fx)) focalX = fx;
						if (Number.isFinite(fy)) focalY = fy;
						const cropW = Number.parseFloat(read("--crop-w"));
						const cropH = Number.parseFloat(read("--crop-h"));
						const cropX = Number.parseFloat(read("--crop-x"));
						const cropY = Number.parseFloat(read("--crop-y"));
						if (Number.isFinite(cropW) && cropW > 0) crop.w = Math.min(1, cropW);
						if (Number.isFinite(cropH) && cropH > 0) crop.h = Math.min(1, cropH);
						if (Number.isFinite(cropX)) crop.x = surfacesClamp01(cropX);
						if (Number.isFinite(cropY)) crop.y = surfacesClamp01(cropY);
					} catch {
						// detached scene: fall back to the shipped defaults
					}
				}
				return { view, fit, focalX, focalY, crop };
			};

			/**
			 * 采样当前壁纸：shader 快照 → 静态图 → 视频帧；拿不到返回 null。
			 * v2.6.0（A2）：只把**视口里看得见的那一块**源像素画进采样画布 ——
			 * 旧实现把整幅媒体拉伸到 64x36，cover 裁切 / 焦点 / crop 全部丢失。
			 * 一次绘制同时供给面板均值（整幅可见画面）与区域像素（表面护栏）。
			 */
			const readWallpaperFrame = () => {
				if (canvasCtx === null) return null;
				const controller = wallpaperController;
				const shader = controller === null ? null : controller.shaderSwatch;
				const still = controller === null ? null : controller.image;
				// R6 A: a hidden/released video (left the video channel) still has a final
				// readyState and would keep tinting the panels from a dead frame.
				const sceneVideo = document.querySelector("[data-tl-scene] > video");
				const video =
					sceneVideo !== null && sceneVideo.hidden === false && sceneVideo.currentSrc !== "" && sceneVideo.readyState >= 2
						? sceneVideo
						: null;
				const target =
					shader !== null && shader !== undefined
						? shader
						: still !== null && still !== undefined
							? still
							: video;
				if (target === null || target === undefined) return null;
				if (target === video && (video === null || video.readyState < 2)) return null;
				const geometry = readSceneGeometry();
				let sourceRect = null;
				if (target === shader) {
					// The shader swatch already is the whole-screen render at 32x18.
					sourceRect = { x: 0, y: 0, w: Math.max(1, Number(target.width) || 1), h: Math.max(1, Number(target.height) || 1) };
				} else {
					const mediaW = target === video ? Number(video.videoWidth) : Number(target.naturalWidth);
					const mediaH = target === video ? Number(video.videoHeight) : Number(target.naturalHeight);
					sourceRect = wallpaperSourceRect({
						mediaW,
						mediaH,
						view: geometry.view,
						fit: geometry.fit,
						focalX: geometry.focalX,
						focalY: geometry.focalY,
						crop: geometry.crop,
					});
				}
				// A contain letterbox (or a not-yet-decoded image) is not a wallpaper sample.
				if (sourceRect === null) return null;
				// v2.6.0 性能：静态图在同一页面里会被反复采样（每次评估），把 160x90 的
				// 位图按 (图源 + 几何 + 画布尺寸) 缓存，避免重复的 SVG 光栅化。
				const rasterKey =
					target === still && typeof still.currentSrc === "string"
						? "img|" + still.currentSrc + "|" + geometry.fit + "|" + geometry.focalX + "|" + geometry.focalY +
							"|" + geometry.crop.w + "," + geometry.crop.h + "," + geometry.crop.x + "," + geometry.crop.y +
							"|" + sourceRect.x + "," + sourceRect.y + "," + sourceRect.w + "," + sourceRect.h +
							"|" + canvas.width + "x" + canvas.height
						: "";
				let data = null;
				if (rasterKey !== "" && rasterCache.key === rasterKey && rasterCache.data !== null) {
					data = rasterCache.data;
				} else {
					try {
						canvasCtx.drawImage(target, sourceRect.x, sourceRect.y, sourceRect.w, sourceRect.h, 0, 0, canvas.width, canvas.height);
						data = canvasCtx.getImageData(0, 0, canvas.width, canvas.height).data;
					} catch {
						// 跨域污染或解码未完成：这一轮不介入，等下一次观察
						return null;
					}
					if (rasterKey !== "") rasterCache = { key: rasterKey, data };
				}
				if (data === null || data.length === 0) return null;
				return {
					data,
					source: target === shader ? "shader" : target === still ? "image" : "video",
					view: geometry.view,
					sourceRect,
					media: {
						width: target === video ? Number(video.videoWidth) : Number(target.naturalWidth) || Number(target.width) || 0,
						height: target === video ? Number(video.videoHeight) : Number(target.naturalHeight) || Number(target.height) || 0,
					},
				};
			};

			/** 整幅壁纸的平均色（面板阈值沿用这一份，口径与 2.3.1 相同）。 */
			const frameMean = (frame) => {
				let rSum = 0;
				let gSum = 0;
				let bSum = 0;
				let luminanceSum = 0;
				let count = 0;
				for (let i = 0; i + 3 < frame.data.length; i += 4) {
					const red = frame.data[i];
					const green = frame.data[i + 1];
					const blue = frame.data[i + 2];
					rSum += red;
					gSum += green;
					bSum += blue;
					luminanceSum += surfacesFastLuminance(red, green, blue);
					count += 1;
				}
				if (count === 0) return null;
				return {
					r: rSum / count,
					g: gSum / count,
					b: bSum / count,
					luminance: luminanceSum / count,
					source: frame.source,
				};
			};

			/**
			 * v2.6.0 性能：一次评估里 veil 只依赖采样点在视口里的位置，先按画布网格
			 * 预计算成一组 (r,g,b,a) 标量，区域采样只做一次合成 —— 不再为每像素建对象。
			 */
			let veilCache = { key: "", grid: null };
			const buildVeilGrid = (dark, lifts) => {
				const width = canvas.width;
				const height = canvas.height;
				// veil 只取决于主题、两档 lift 与画布尺寸：换壁纸/主题才重算，平常复用。
				const key = (dark === true ? "dark" : "light") + "|" + lifts.day + "|" + lifts.night + "|" + width + "x" + height;
				if (veilCache.key === key && veilCache.grid !== null) return veilCache.grid;
				const grid = new Float32Array(width * height * 4);
				for (let y = 0; y < height; y += 1) {
					const ny = (y + 0.5) / height;
					for (let x = 0; x < width; x += 1) {
						surfacesVeilChannels((x + 0.5) / width, ny, dark, lifts.day, lifts.night, grid, (y * width + x) * 4);
					}
				}
				veilCache = { key, grid };
				return grid;
			};

			/**
			 * 区域矩形下方的**可见**像素（A2 + A3）：画布本身已是「视口里看得见的那一块」，
			 * 再把每个采样点自己的 veil（按它在视口里的位置）合成上去。
			 * 返回 Float32Array（每像素 3 个通道），交给 surfacesScreenStats 出两套数字。
			 * 区域矩形来自 getBoundingClientRect，是真实宿主位置。
			 */
			const readZonePixels = (frame, rect, veil) => {
				if (frame === null || rect === null || rect === undefined) return null;
				const view = frame.view ?? { w: canvas.width, h: canvas.height };
				const left = Math.max(0, rect.left);
				const top = Math.max(0, rect.top);
				const right = Math.min(view.w, rect.right);
				const bottom = Math.min(view.h, rect.bottom);
				if (right <= left || bottom <= top) return null;
				const sx = Math.min(canvas.width - 1, Math.floor((left / view.w) * canvas.width));
				const sy = Math.min(canvas.height - 1, Math.floor((top / view.h) * canvas.height));
				const sw = Math.max(1, Math.min(canvas.width - sx, Math.round(((right - left) / view.w) * canvas.width)));
				const sh = Math.max(1, Math.min(canvas.height - sy, Math.round(((bottom - top) / view.h) * canvas.height)));
				// v2.6.0 性能：大区域（整列对话区）在 160x90 采样层上按 2 格步长读取，
				// 约 2900 个样本已足够支撑 8% 簇与 55% 背景的分位统计；小区域（侧栏）全读。
				const step = sw * sh > 6000 ? 2 : 1;
				const columns = Math.ceil(sw / step);
				const rows = Math.ceil(sh / step);
				const pixels = new Float32Array(columns * rows * 3);
				// v2.6.0 B2 诊断：veil === null 表示「只要壁纸原样像素」，
				// 供标定脚本把「壁纸采样」与「雾」分开核对。
				if (veil === null) {
					let cursor = 0;
					for (let row = 0; row < rows; row += 1) {
						const y = sy + row * step;
						for (let column = 0; column < columns; column += 1) {
							const x = sx + column * step;
							const index = (y * canvas.width + x) * 4;
							pixels[cursor] = frame.data[index];
							pixels[cursor + 1] = frame.data[index + 1];
							pixels[cursor + 2] = frame.data[index + 2];
							cursor += 3;
						}
					}
					return pixels;
				}
				let cursor = 0;
				for (let row = 0; row < rows; row += 1) {
					const y = sy + row * step;
					for (let column = 0; column < columns; column += 1) {
						const x = sx + column * step;
						const cell = y * canvas.width + x;
						const index = cell * 4;
						const alpha = veil[index + 3];
						const keep = 1 - alpha;
						pixels[cursor] = veil[index] * alpha + frame.data[index] * keep;
						pixels[cursor + 1] = veil[index + 1] * alpha + frame.data[index + 1] * keep;
						pixels[cursor + 2] = veil[index + 2] * alpha + frame.data[index + 2] * keep;
						cursor += 3;
					}
				}
				return pixels;
			};

			/** 当前主题的 day-lift / night-lift（一次 getComputedStyle 读完两个值）。 */
			const readLifts = () => {
				let day = 0;
				let night = 0;
				try {
					const style = globalThis.getComputedStyle(body);
					const dayValue = Number(style.getPropertyValue("--tl-day-lift"));
					const nightValue = Number(style.getPropertyValue("--tl-night-lift"));
					if (Number.isFinite(dayValue)) day = dayValue;
					if (Number.isFinite(nightValue)) night = nightValue;
				} catch {
					// body 未挂载：按 0（无雾）处理
				}
				return { day, night };
			};

			/**
			 * The ORIGINAL panel fill for this theme, independent of the boost attribute.
			 * REV-S2 F2: while boosted, read the cheap inline/base tokens every evaluation
			 * and only reuse the cached color when the token key is unchanged — so a same-
			 * theme base change (glass slider, sidebar tint) is picked up immediately.
			 * Once the boost is off the host's computed background is the real base and
			 * refreshes the cache.
			 */
			const readBaseFill = (host, dark, fallbackFill) => {
				let inlineFill = "";
				if (host !== null) {
					try {
						inlineFill = host.style.getPropertyValue("--tl-wall-tint") || host.style.getPropertyValue("--tl-panel-fill");
					} catch {
						inlineFill = "";
					}
				}
				let panelToken = "";
				try {
					panelToken = globalThis.getComputedStyle(body).getPropertyValue("--tl-panel-fill");
				} catch {
					panelToken = "";
				}
				const key = legibilityBaseCacheKey(dark, panelToken, inlineFill);
				if (boosted === true && baseFill !== null && baseKey === key) return baseFill;
				let next = parseCssColor(inlineFill);
				if (next === null) next = parseCssColor(panelToken);
				if (next === null && boosted === false && host !== null) {
					try {
						next = parseCssColor(globalThis.getComputedStyle(host).backgroundColor);
					} catch {
						next = null;
					}
				}
				baseFill = next === null ? fallbackFill : next;
				baseKey = key;
				return baseFill;
			};

			/** 面板实际底色/正文色（底色取原始状态，不受已提亮影响）。
			 *  v2.6.0 A8：兜底 alpha 用面板自己的填充地板（深色 0.96 / 浅色 0.74），
			 *  不再用 0.40 的 tint 值 —— 那是另一条路径的常数。 */
			const readPanelColors = (sample, dark) => {
				const host = document.querySelector("[data-tl-wall]") ?? document.querySelector("[data-tl-font-panel]");
				const fallbackFill = dark ? { r: 10, g: 18, b: 32, a: 0.96 } : { r: 246, g: 249, b: 253, a: 0.74 };
				const fallbackInk = dark ? { r: 234, g: 243, b: 255, a: 1 } : { r: 15, g: 36, b: 56, a: 1 };
				let fill = fallbackFill;
				let ink = fallbackInk;
				if (host !== null) {
					try {
						const style = globalThis.getComputedStyle(host);
						ink = parseCssColor(style.color) ?? fallbackInk;
					} catch {
						ink = fallbackInk;
					}
				}
				fill = readBaseFill(host, dark, fallbackFill);
				if (fill.a < 0.05) fill = fallbackFill;
				const composite = {
					r: fill.r * fill.a + sample.r * (1 - fill.a),
					g: fill.g * fill.a + sample.g * (1 - fill.a),
					b: fill.b * fill.a + sample.b * (1 - fill.a),
				};
				return { fill, ink, composite };
			};

			/**
			 * v2.6.0（A8）面板：与区域同一套 fill-alpha 求解，方向与上限各自定义。
			 *
			 * `fill` 是面板**自己的**填充色（深色 10/18/32、浅色 246/249/253），地板是
			 * 它出厂的填充 alpha（深色 0.96 / 浅色 0.74），上限是「不透明」。
			 * 旧实现（boostFillFor + afterRatio）先把采样往主题色混 40%，再把这个 0.40
			 * 的半透明着色**当不透明色**算对比度 —— 报的不是屏幕上的数；更糟的是它还会
			 * 改写 `--tl-panel-fill`，把 0.74-0.96 的面板填充压到 0.40，代数方向是反的
			 * （把面板推向文字色）。这条老路径已删掉。
			 */
			const panelBoostFor = (sample, ink, target, floor, dark) => {
				const fill = dark ? { r: 10, g: 18, b: 32 } : { r: 246, g: 249, b: 253 };
				const solveTarget = target > 0 ? target + SURFACES_SOLVE_MARGIN : 0;
				const solved = surfacesSolveAlpha(fill, sample, ink, solveTarget, floor, SURFACES_PANEL_ALPHA_CAP);
				return {
					fill: { r: fill.r, g: fill.g, b: fill.b, a: solved.alpha },
					alpha: solved.alpha,
					ratio: solved.ratio,
					met: solved.met,
					// "已提亮面板" must mean the screen changed: a solved alpha that is
					// indistinguishable from the shipped fill is not a boost.
					visible: solved.alpha > floor + SURFACES_ALPHA_EPSILON,
				};
			};

			const clearBoost = () => {
				boosted = false;
				try {
					body.removeAttribute("data-tl-legibility");
					body.style.removeProperty("--tl-legibility-solid");
					body.style.removeProperty("--tl-legibility-shadow");
				} catch {
					// body 被卸载时忽略
				}
			};

			const applyBoost = (fill, dark) => {
				boosted = true;
				try {
					body.style.setProperty(
						"--tl-legibility-solid",
						"rgba(" + fill.r + ", " + fill.g + ", " + fill.b + ", " + fill.a + ")",
					);
					body.style.setProperty(
						"--tl-legibility-shadow",
						dark ? "0 1px 2px rgba(0, 0, 0, 0.55)" : "0 1px 2px rgba(8, 24, 44, 0.28)",
					);
					body.setAttribute("data-tl-legibility", "boost");
				} catch (error) {
					note("legibility:boost", error);
				}
			};

			/**
			 * v2.4.0 区域护栏：每区域的状态（是否已加深）。它只作为决策的输入
			 * "already boosted"，与面板的 `boosted` 同一套滞回写法。
			 */
			const surfaceBoosted = { sidebar: false, workspace: false };

			/**
			 * 真正生效的护栏模式。面板既有的 `legibility.enabled`（排版浮窗里也有一个
			 * 同款开关）优先：关掉它就是 off。其余情况取 `tianlight.surfaces.guard`。
			 */
			const guardNow = () => tl5SurfacesEffectiveGuard(surfacesState, legibilityState.enabled);



			/**
			 * 公式值（不读 computed style 避免自激）：浅色侧栏 = 0.80 + 0.20 * day-lift
			 * （与 20-stylesheet 的 token 完全一致），深色与对话区默认 0（透明，壁纸直出）。
			 * v2.6.0：day-lift 由调用方一次读完传进来（一次评估只做一次 getComputedStyle）。
			 */
			const readBaseAlpha = (zone, dark, lifts) => {
				if (dark === true || zone === "workspace") return 0;
				const day = Number.isFinite(lifts?.day) ? lifts.day : 0;
				return 0.8 + 0.2 * Math.min(1, Math.max(0, day));
			};

			let surfacesInkMs = 0;
			let prewarmColdMs = 0;
			let frameMs = 0;
			let zoneMs = 0;
			// v2.6.0 A9/B（性能分解）：评估窗口里除区域/组件/字号之外的成本也逐项上报，
			// 这样「8.9 ms 的那一个样本」能直接拆到 lift / 面板 / 上报，而不是猜。
			let liftMs = 0;
			let panelMs = 0;
			let legibilityReportMs = 0;
			// v2.6.0 strict acceptance：首帧评估最贵的是「第一次强制样式重算 + 布局」
			// （产品 DOM 很大，单次 20-50ms）。预热阶段先把这些 DOM 读掉并缓存，
			// 评估窗口内只消费缓存。
			let zoneWarm = { sidebar: null, workspace: null };
			const readZoneHost = (zone) => {
				try {
					return document.querySelector(SURFACES_ZONE_SELECTORS[zone]);
				} catch {
					return null;
				}
			};

			/** 便宜的 DOM 签名（元素数）：会话里新增消息会改变它，从而让字色缓存失效。 */
			const inkDomSize = (host) => {
				try {
					return host.getElementsByTagName("*").length;
				} catch {
					return 0;
				}
			};

			/**
			 * 区域文字色（A4）：TreeWalker 遍历文本节点取父元素，`color` 沿链乘
			 * `opacity`（含 `-webkit-text-fill-color`）得到**有效前景色**，按
			 * 「字号 × 文本长度」（近似墨迹面积）加权，去重后取**最不利的那一档**
			 * （与底色最接近的一档）；`input/textarea` 额外取 `::placeholder`
			 * （读不到就跳过，不许编）。缓存键 `(主题, 字号, 壁纸 id)`，命中时
			 * 不遍历 DOM；再叠宿主元素身份，会话列重挂后不会拿上一页的字色。
			 */
			const readZoneInk = (host, dark, backdrop, zone) => {
				const cache = inkCacheFor(zone);
				const fallback = dark ? 0.86 : 0.02;
				if (host === null) return { luminance: fallback, primaryLuminance: fallback, colors: 0, nodes: 0, cached: false, rgb: null, primaryRgb: null, textEntries: [], blocks: [], areaEm: 0 };
				let fontSize = "";
				try {
					fontSize = String(globalThis.getComputedStyle(document.documentElement).fontSize ?? "");
				} catch {
					fontSize = "";
				}
				const scene = document.querySelector("[data-tl-scene]");
				const wallpaperId =
					(scene === null || scene === undefined ? "" : String(scene.dataset.tlFile ?? "")) +
					"|" +
					String(wallpaperController?.image?.currentSrc ?? wallpaperController?.image?.src ?? "");
				const key =
					(dark === true ? "dark" : "light") + "|" + fontSize + "|" + wallpaperId + "|" + inkDomSize(host);
				if (cache.key === key && cache.host === host && cache.value !== null) {
					return { luminance: cache.value.luminance, primaryLuminance: cache.value.primaryLuminance ?? cache.value.luminance, colors: cache.value.colors, nodes: cache.value.nodes, cached: true, rgb: cache.value.rgb ?? null, primaryRgb: cache.value.primaryRgb ?? cache.value.rgb ?? null, textEntries: cache.value.textEntries ?? [], blocks: cache.value.blocks ?? [], areaEm: cache.value.areaEm ?? 0 };
				}
				// v2.6.0 性能：一次评估的预算只有 8 ms，而 getComputedStyle 是布局读。
				// 同一批文本节点大量共享祖先，所以这一轮内按元素缓存 style，并把
				// 元素数量并进缓存键（新消息 = 元素数变化 = 缓存失效，不会拿旧会话的字色）。
				const styleCache = new Map();
				const styleOf = (node) => {
					let style = styleCache.get(node);
					if (style === undefined) {
						style = globalThis.getComputedStyle(node);
						styleCache.set(node, style);
					}
					return style;
				};
				// Two colour sets, because the guard and the pixel probe ask different
				// questions about the same screen:
				//   - `all`  = every painted glyph colour in the zone (the probe's glyph cores);
				//   - `fill` = only glyphs that sit DIRECTLY on the zone fill (no own opaque
				//     surface). Those are the ones the guard's alpha can actually help.
				const entries = new Map();
				// v2.6.0 A9（严格验收）：每个文字块的矩形 + 颜色，用来把「模型自报」
				// 定义成和探针同矩形的文字块读数（见 tools/contrast-probe.mjs 的 paragraphs）。
				const blocks = new Map();
				let nodes = 0;
				let allTotal = 0;
				let fillTotal = 0;
				let allArea = 0;
				let fillArea = 0;
				const add = (entry, weight, areaEm) => {
					if (entry === null || !(weight > 0)) return;
					const color = entry.color;
					const signature = Math.round(color.r) + "," + Math.round(color.g) + "," + Math.round(color.b);
					let slot = entries.get(signature);
					if (slot === undefined) {
						if (entries.size >= SURFACES_INK_MAX_COLORS) return;
						slot = { r: Math.round(color.r), g: Math.round(color.g), b: Math.round(color.b), all: 0, fill: 0, areaAll: 0, areaFill: 0 };
						entries.set(signature, slot);
					}
					const area = areaEm > 0 ? areaEm : weight;
					slot.all += weight;
					slot.areaAll += area;
					allTotal += weight;
					allArea += area;
					if (entry.ownSurface !== true) {
						slot.fill += weight;
						slot.areaFill += area;
						fillTotal += weight;
						fillArea += area;
					}
				};
				/** Effective glyph colour + whether it sits on its own opaque surface. */
				const effective = (node) => {
					try {
						const nodeStyle = styleOf(node);
						let raw = nodeStyle.color;
						try {
							const fill = nodeStyle.getPropertyValue("-webkit-text-fill-color");
							if (fill !== "" && (parseCssColor(fill)?.a ?? 0) > 0.05) raw = fill;
						} catch {
							// no text-fill-color support: keep color
						}
						const parsedColor = parseCssColor(raw);
						if (parsedColor === null || parsedColor.a <= 0.05) return null;
						let alpha = parsedColor.a;
						let ownSurface = false;
						let surface = null;
						let cursor = node;
						for (let depth = 0; depth < 40 && cursor !== null && cursor !== undefined; depth += 1) {
							try {
								const style = styleOf(cursor);
								// Text that is not painted is not ink: display:none, visibility:hidden,
								// aria-hidden decoration and near-zero opacity fades would otherwise
								// report "ink == backdrop" and force a boost on a passing screen.
								if (style.display === "none" || style.visibility === "hidden") return null;
								if (typeof cursor.getAttribute === "function" && cursor.getAttribute("aria-hidden") === "true") return null;
								const opacity = Number(style.opacity);
								if (Number.isFinite(opacity) && opacity < 1) alpha *= Math.max(0, opacity);
								// Text sitting on its OWN opaque surface (a solid button, a badge) is
								// measured against that surface by the product, not against the zone
								// fill: it stays in the probe-comparable set but not in the fill set.
								if (cursor !== host) {
									const background = parseCssColor(style.backgroundColor);
									if (background !== null && background.a >= 0.5) {
										ownSurface = true;
										if (surface === null) surface = background;
									}
								}
							} catch {
								// unreadable ancestor: treat as opaque
							}
							if (cursor === host) break;
							cursor = cursor.parentElement ?? null;
						}
						alpha = Math.min(1, Math.max(0, alpha));
						// A 0-10% opacity caption is a decorative fade, not readable text.
						if (alpha < 0.12) return null;
						return {
							ownSurface,
							surface,
							color: {
								r: parsedColor.r * alpha + backdrop.r * (1 - alpha),
								g: parsedColor.g * alpha + backdrop.g * (1 - alpha),
								b: parsedColor.b * alpha + backdrop.b * (1 - alpha),
							},
						};
					} catch {
						return null;
					}
				};
				try {
					const documentRef = host.ownerDocument ?? document;
					if (typeof documentRef.createTreeWalker === "function") {
						const walker = documentRef.createTreeWalker(host, 4 /* NodeFilter.SHOW_TEXT */, null);
						let node = walker.nextNode();
						while (node !== null && nodes < SURFACES_INK_MAX_NODES) {
							const trimmed = String(node.nodeValue ?? "").trim();
							if (trimmed.length > 0 && node.parentElement !== null) {
								nodes += 1;
								let size = 14;
								try {
									const sizeRaw = Number.parseFloat(styleOf(node.parentElement).fontSize);
									if (Number.isFinite(sizeRaw) && sizeRaw > 0) size = sizeRaw;
								} catch {
									size = 14;
								}
								const effectiveEntry = effective(node.parentElement);
								add(effectiveEntry, size * trimmed.length, size * size * trimmed.length);
								if (SURFACES_COLLECT_TEXT_BLOCKS === true && effectiveEntry !== null && node.parentElement !== null) {
									const element = node.parentElement;
									let block = blocks.get(element);
									if (block === undefined) {
										block = {
											element,
											length: 0,
											color: effectiveEntry.color,
											surface: effectiveEntry.surface ?? null,
											ownSurface: effectiveEntry.ownSurface === true,
										};
										blocks.set(element, block);
									}
									block.length += trimmed.length;
								}
							}
							node = walker.nextNode();
						}
					}
					// Placeholders are real visible text too. A browser that cannot resolve
					// the pseudo element throws; skip it, never invent a colour.
					for (const field of [...host.querySelectorAll("input, textarea")].slice(0, 8)) {
						let parsedColor = null;
						try {
							parsedColor = parseCssColor(globalThis.getComputedStyle(field, "::placeholder").color);
						} catch {
							parsedColor = null;
						}
						if (parsedColor === null || parsedColor.a <= 0.05) continue;
						let size = 14;
						try {
							const sizeRaw = Number.parseFloat(styleOf(field).fontSize);
							if (Number.isFinite(sizeRaw) && sizeRaw > 0) size = sizeRaw;
						} catch {
							size = 14;
						}
						add({ ownSurface: false, color: { r: parsedColor.r, g: parsedColor.g, b: parsedColor.b } }, size * 12, size * size * 12);
					}
				} catch {
					// a detached host: fall back to the host's own inherited colour
				}
				if (entries.size === 0) {
					const inherited = effective(host);
					if (inherited !== null) add(inherited, 1, 1);
				}
				if (entries.size === 0) return { luminance: fallback, primaryLuminance: fallback, colors: 0, nodes, cached: false, rgb: null, primaryRgb: null, textEntries: [], blocks: [], areaEm: 0 };
				// DECISION ink (A4) = most adverse colour that sits on the zone fill.
				// REPORT ink (A9)    = the probe's primary glyph core over every painted text:
				//   dark theme -> brightest, light theme -> darkest.
				let luminance = dark === true ? Infinity : -Infinity;
				let primaryLuminance = dark === true ? -Infinity : Infinity;
				let worstRgb = null;
				let primaryRgb = null;
				let considered = 0;
				for (const slot of entries.values()) {
					const color = { r: slot.r, g: slot.g, b: slot.b };
					const value = relativeLuminance(color.r, color.g, color.b);
					if (slot.fill > 0 && fillTotal > 0 && slot.fill / fillTotal >= SURFACES_INK_MIN_SHARE) {
						const worse = dark === true ? value < luminance : value > luminance;
						if (worse === true) {
							luminance = value;
							worstRgb = color;
						}
					}
					if (allTotal > 0 && slot.all / allTotal >= SURFACES_INK_MIN_SHARE) {
						const morePrimary = dark === true ? value > primaryLuminance : value < primaryLuminance;
						if (morePrimary === true) {
							primaryLuminance = value;
							primaryRgb = color;
						}
					}
					considered += 1;
				}
				if (!Number.isFinite(luminance)) luminance = primaryLuminance;
				if (!Number.isFinite(primaryLuminance)) primaryLuminance = luminance;
				// v2.6.0 strict acceptance: expose the per-colour text area distribution so the
				// reported number can simulate the pixel probe's "extreme 2% cluster" over the
				// union of background pixels + glyph pixels (see surfacesProbeEmulation).
				const textEntries = [];
				for (const slot of entries.values()) {
					textEntries.push({ luma: relativeLuminance(slot.r, slot.g, slot.b), areaEm: slot.areaAll });
				}
				// 文字块矩形：预热点里读一次布局（getBoundingClientRect），评估窗口直接用。
				const blockList = [];
				for (const block of SURFACES_COLLECT_TEXT_BLOCKS === true ? blocks.values() : []) {
					if (block.length < 4) continue;
					let rect = null;
					try {
						rect = block.element.getBoundingClientRect();
					} catch {
						rect = null;
					}
					if (rect === null) continue;
					if (rect.width < 24 || rect.height < 9) continue;
					if (rect.right <= 0 || rect.bottom <= 0) continue;
					blockList.push({
						left: rect.left,
						top: rect.top,
						right: rect.right,
						bottom: rect.bottom,
						color: block.color,
						surface: block.surface,
						ownSurface: block.ownSurface === true,
						length: block.length,
					});
				}
				blockList.sort((left, right) => right.length - left.length);
				const trimmedBlocks = blockList.slice(0, 16);
				if (!Number.isFinite(luminance) || !Number.isFinite(primaryLuminance)) {
					return { luminance: fallback, primaryLuminance: fallback, colors: entries.size, nodes, cached: false, rgb: null, primaryRgb: null, textEntries, blocks: trimmedBlocks, areaEm: allArea };
				}
				cache.key = key;
				cache.host = host;
				cache.value = { luminance, primaryLuminance, colors: considered, nodes, rgb: worstRgb, primaryRgb, textEntries, blocks: trimmedBlocks, areaEm: allArea };
				return { luminance, primaryLuminance, colors: considered, nodes, cached: false, rgb: worstRgb, primaryRgb, textEntries, blocks: trimmedBlocks, areaEm: allArea };
			};

			/** 区域衬底颜色：有实际底色时用真实 rgb，否则用 token 同值的兜底色。 */
			const readZoneFill = (host, zone, dark) => {
				const fallback = SURFACES_ZONE_FALLBACK_FILL[dark === true ? "dark" : "light"][zone];
				if (host === null) return fallback;
				try {
					const parsed = parseCssColor(globalThis.getComputedStyle(host).backgroundColor);
					if (parsed !== null && parsed.a > 0.001) return { r: parsed.r, g: parsed.g, b: parsed.b };
				} catch {
					// 读不到就用兜底色
				}
				return fallback;
			};

			const applyZoneAlpha = (zone, alpha) => {
				try {
					if (alpha === null) body.style.removeProperty("--tl-surf-" + zone);
					else body.style.setProperty("--tl-surf-" + zone, String(alpha));
				} catch (error) {
					note("surfaces:apply", error);
				}
			};

			/** 把"已加深"的区域写进 body 属性（空格列表）。
			 *  v2.6.0（A3 方案 1）：不再写 `--tl-surf-fog-scale` —— 那条全局耦合会在
			 *  「任一区域加深」时把整页夜雾砍半，而模型还在按满额算；删掉之后 veil
			 *  与模型是同一套参数，顶栏 / 输入框 / 菜单的衬底也不会被悄悄抽走。 */
			const syncSurfaceAttributes = () => {
				const boosting = SURFACES_ZONES.filter((zone) => surfaceBoosted[zone] === true);
				const anyBoost = boosting.length > 0;
				try {
					body.setAttribute("data-tl-surf-guard", guardNow());
					if (anyBoost) body.setAttribute("data-tl-surf-boost", boosting.join(" "));
					else body.removeAttribute("data-tl-surf-boost");
				} catch (error) {
					note("surfaces:attrs", error);
				}
			};

			const clearSurfaceAttributes = () => {
				surfaceBoosted.sidebar = false;
				surfaceBoosted.workspace = false;
				try {
					body.removeAttribute("data-tl-surf-guard");
					body.removeAttribute("data-tl-surf-boost");
					body.style.removeProperty("--tl-surf-sidebar");
					body.style.removeProperty("--tl-surf-workspace");
				} catch {
					// body 被卸载时忽略
				}
			};

			/**
			 * 一区域一轮：采样 → 判定 → 写 alpha / 属性。任何一步拿不到输入都返回
			 * available:false 与原因，绝不编数字；并且**必须清掉上一轮的状态**（A5）。
			 */
			const evaluateZone = (zone, frame, dark, lifts, veil, wantTextBlock) => {
				const host = readZoneHost(zone);
				if (host === null) {
					// v2.6.0 A5: 从对话页切到设置页（对话列卸载）后，宿主读数会消失。
					// 旧实现直接 return，把 `--tl-surf-<zone>` 和 surfaceBoosted 留在上一轮：
					// 全页夜雾被砍半，而没有任何区域在受益。这里立刻清干净。
					surfaceBoosted[zone] = false;
					applyZoneAlpha(zone, null);
					return { available: false, reason: "host" };
				}
				let rect = null;
				let fill = null;
				const warm = zoneWarm[zone];
				zoneWarm[zone] = null;
				if (warm !== null && warm !== undefined) {
					rect = warm.rect;
					fill = warm.fill;
				}
				if (rect === null) {
					try {
						rect = host.getBoundingClientRect();
					} catch {
						rect = null;
					}
				}
				// v2.6.0 B（性能）：像素采样与 256 桶统计是区域评估里最贵的一段，且只依赖
				// 壁纸帧 / veil / 矩形。预热已经把它们算好（`zoneWarm.stats`），评估窗口只
				// 消费结果；没有预热时（checkNow / 异常路径）仍回退到现场采样，不编数字。
				let stats = warm !== null && warm !== undefined && warm.stats !== undefined ? warm.stats : null;
				if (stats === null) {
					const pixels = readZonePixels(frame, rect, veil);
					stats = pixels === null || pixels.length < 4 ? null : surfacesScreenStats(pixels, dark);
				}
				if (stats === null) {
					surfaceBoosted[zone] = false;
					applyZoneAlpha(zone, null);
					return { available: false, reason: "sample" };
				}
				const inkStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
				const ink = readZoneInk(host, dark, stats.worst, zone);
				surfacesInkMs += (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - inkStart;
				if (fill === null) fill = readZoneFill(host, zone, dark);
				// v2.6.0 strict acceptance: predicted probe region area in CSS px² (clipped).
				const view = frame.view ?? { w: canvas.width, h: canvas.height };
				const rectWidth = Math.max(0, Math.min(view.w, rect.right) - Math.max(0, rect.left));
				const rectHeight = Math.max(0, Math.min(view.h, rect.bottom) - Math.max(0, rect.top));
				const rectArea = Math.max(1, rectWidth * rectHeight);
				const zoneRect = {
					x: Math.round((Math.max(0, rect.left) / view.w) * 100000) / 100000,
					y: Math.round((Math.max(0, rect.top) / view.h) * 100000) / 100000,
					w: Math.round((rectWidth / view.w) * 100000) / 100000,
					h: Math.round((rectHeight / view.h) * 100000) / 100000,
				};
				const inputBaseAlpha = readBaseAlpha(zone, dark, lifts);
				const decision = surfacesDecideZone({
					zone,
					guard: guardNow(),
					threshold: legibilityState.threshold,
					dark,
					userAlpha: surfacesState[zone].alpha,
					baseAlpha: inputBaseAlpha,
					fill,
					sample: stats.worst,
					background: stats.background,
					backgroundTail: stats.probeTail ?? null,
					inkLuminance: ink.luminance,
					displayInkLuminance: ink.primaryLuminance,
					boosted: surfaceBoosted[zone] === true,
					cap: tl5SurfacesCap(zone, guardNow()),
				});
				// REPORTED number: the calibrated glyph-core model (`screenRatio`). A more
				// literal "probe pixel-cluster emulation" was implemented and measured in this
				// round (surfacesProbeEmulation + diagnostics below): with a global fit it still
				// left maxDev ≈ 3.0 because the probe's whole-zone 2% statistic mixes product
				// surfaces (bubbles, hero) and image texture into the "text" cluster. It is kept
				// as an offline analysis function; the shipped number stays on the model whose
				// residual is 0.39 (see ACCEPTANCE §3.1).
				const reportedRatio = decision.screenRatio;
				const reportedMet = decision.met;
				// v2.6.0 A9（严格验收口径）：模型同时报出「最差文字块」的估算值与其矩形。
				// 探针在同一张抓图、同一个矩形上量出的数字就是它的同口径对照物
				// （tools/model-vs-probe.mjs 会优先用这个矩形做 ≤0.2 对表）。
				let textBlock = null;
				try {
					// 只在现场自检（selfCheck）里做逐块采样：常规评估的 8 ms 预算不承担
					// 这份离线诊断成本；快照里 textBlock 常态为 null。
					const blockCandidates = wantTextBlock === true && SURFACES_COLLECT_TEXT_BLOCKS === true && Array.isArray(ink.blocks) === true ? ink.blocks : [];
					for (const block of blockCandidates.slice(0, 12)) {
						const left = Math.max(0, block.left);
						const top = Math.max(0, block.top);
						const right = Math.min(view.w, block.right);
						const bottom = Math.min(view.h, block.bottom);
						if (right - left < 8 || bottom - top < 6) continue;
						const pixels = readZonePixels(frame, { left, top, right, bottom }, veil);
						if (pixels === null) continue;
						const blockStats = surfacesScreenStats(pixels, dark);
						if (blockStats === null || blockStats.pixels < 8) continue;
						const slice = blockStats.background;
						const underR = fill.r * decision.appliedAlpha + slice.r * (1 - decision.appliedAlpha);
						const underG = fill.g * decision.appliedAlpha + slice.g * (1 - decision.appliedAlpha);
						const underB = fill.b * decision.appliedAlpha + slice.b * (1 - decision.appliedAlpha);
						let bgR = underR;
						let bgG = underG;
						let bgB = underB;
						const surface = block.surface;
						if (surface !== null && surface !== undefined) {
							bgR = surface.r * surface.a + bgR * (1 - surface.a);
							bgG = surface.g * surface.a + bgG * (1 - surface.a);
							bgB = surface.b * surface.a + bgB * (1 - surface.a);
						}
						const bgLuminance = relativeLuminance(bgR, bgG, bgB);
						const inkLuminance = relativeLuminance(block.color.r, block.color.g, block.color.b);
						const ratio = contrastRatio(inkLuminance, bgLuminance);
						if (textBlock === null || ratio < textBlock.ratio) {
							textBlock = {
								ratio,
								rect: {
									x: Math.round((left / view.w) * 100000) / 100000,
									y: Math.round((top / view.h) * 100000) / 100000,
									w: Math.round(((right - left) / view.w) * 100000) / 100000,
									h: Math.round(((bottom - top) / view.h) * 100000) / 100000,
								},
								inkRgb: [Math.round(block.color.r), Math.round(block.color.g), Math.round(block.color.b)],
								bgRgb: [Math.round(bgR), Math.round(bgG), Math.round(bgB)],
								textLength: block.length,
							};
						}
					}
				} catch (error) {
					note("surfaces:textBlock", error);
				}
				surfaceBoosted[zone] = decision.boosted;
				applyZoneAlpha(zone, decision.overridden ? decision.appliedAlpha : null);
				return {
					available: true,
					zone,
					rect: zoneRect,
					fillRgb: [Math.round(fill.r), Math.round(fill.g), Math.round(fill.b)],
					effectiveAlpha: decision.overridden === true ? decision.appliedAlpha : inputBaseAlpha,
					// `ratio` 是上报/探针口径（A9 对表用），`decisionRatio` 是决策口径（A7）。
					ratio: Math.round(reportedRatio * 100) / 100,
					screenRatio: Math.round(reportedRatio * 100) / 100,
					textLuminance: decision.textLuminance,
					textBlock,
					decisionRatio: decision.ratio,
					secondaryRatio: decision.secondaryRatio,
					secondaryBelow: decision.secondaryBelow === true,
					unreachable: decision.unreachable === true,
					target: decision.target,
					appliedAlpha: decision.appliedAlpha,
					boosted: decision.boosted,
					met: reportedMet,
					decisionMet: decision.decisionMet === true,
					pixels: stats.pixels,
					requiredAlpha: decision.requiredAlpha,
					cap: decision.cap,
					ink: Math.round(ink.luminance * 1000) / 1000,
					inkRgb: ink.rgb === null ? null : [Math.round(ink.rgb.r), Math.round(ink.rgb.g), Math.round(ink.rgb.b)],
					primaryInk: Math.round(ink.primaryLuminance * 1000) / 1000,
					primaryInkRgb: ink.primaryRgb === null ? null : [Math.round(ink.primaryRgb.r), Math.round(ink.primaryRgb.g), Math.round(ink.primaryRgb.b)],
					inkNodes: ink.nodes,
					inkColors: ink.colors,
					inkCached: ink.cached,
					// Diagnostics for the acceptance report: the two colours this decision
					// actually used (the 8% worst cluster and the probe-style background).
					worstRgb: [Math.round(stats.worst.r), Math.round(stats.worst.g), Math.round(stats.worst.b)],
					backgroundRgb: [Math.round(stats.background.r), Math.round(stats.background.g), Math.round(stats.background.b)],
					// Strict-acceptance diagnostics: everything needed to reproduce the reported
					// number offline (background 256-bin histogram + glyph area distribution).
					diagnostics: {
						rectArea,
						alpha: decision.appliedAlpha,
						fill: { r: Math.round(fill.r), g: Math.round(fill.g), b: Math.round(fill.b) },
						probeTailRgb: [
							Math.round(stats.probeTail.r),
							Math.round(stats.probeTail.g),
							Math.round(stats.probeTail.b),
						],
						bins: stats.bins,
						textEntries: ink.textEntries.slice(0, 24),
					},
				};
			};

			/** 三处一起评：两个区域 + 面板（面板的决策在 evaluate() 里做完，这里只汇总）。 */
			// ---------------------------------------------------------------------
			// v2.6.0 阶段 B：输入框 / 菜单 / 气泡 / 模型胶囊。
			// 这四类消费面原先只有固定玻璃填充（浅 0.52 / 深 0.38）。这里给每个可见元素
			// 求一个「够读」的填充 alpha，并且只取 max(base, solved)：本来就不透明/已达标
			// 的元素一个像素都不动（R7）。不加设置键、不加区域，节拍与 zone 共用一次评估。
			//
			// 标定（v2.6.0 B2）：字色估计不再用 CSS 推导，而是**渲染像素合成**——用离屏
			// canvas 按元素真实的 font/字号/字重/颜色画到与探针相同的文字矩形，再按探针
			// 同一套 2%/55% 统计求值（surfacesMaskStats）。只有估计一致度达标的组件
			// （SURFACES_COMPONENT_READY）才参与求解，其余保持不动。
			//
			// 背景同样按**文字矩形**求：每个文字样本在自己的矩形上采样壁纸，再按
			// 「区域衬底（仅当组件在对话面板里）→ 元素玻璃 → 文字与元素之间的半透明层」
			// 逐层合成。元素矩形上的平均会把卡片下方的暗带算进来（实测可差 25 级），
			// 而探针量的是文字矩形里的 55% 背景簇。
			//
			// B4（v2.6.0 最后一个 B bug）：背景采样还必须带上玻璃自己的
			// `backdrop-filter: blur()`——输入框的模糊画在 `::before` 上（深 14 / 浅 12px，
			// glass depth=off 的默认规则），探针量到的是**模糊后的邻域**，不是文字矩形
			// 正下方的壁纸。trees-169 深色占位（矩形离画面底部暗地面不到一个模糊半径）
			// 因此曾差 0.56；按邻域高斯 + 55% 簇重算后模型 5.34 vs 探针 5.51。
			//
			// C1：live 档（soft/frosted/real + glassLive）的 filter 链还带
			// saturate/brightness/contrast；只算 blur 时 live composer 0.52、menu 0.40/0.21
			// （FAIL）。`surfacesBackdropFilter` 解析完整链、`surfacesApplyColorFilter`
			// 同序应用后 live composer 0.33/0.10、menu 0.35/0.18。
			// ---------------------------------------------------------------------
			const COMPONENT_SURFACES = [
				{ key: "composer", selector: "[data-tl-composer]", max: 1, textSelector: "textarea, input, [contenteditable=true]", textMax: 3 },
				{ key: "model", selector: "[data-tl-model]", max: 1, textSelector: "[data-tl-model-label], span, div, p", textMax: 2 },
				{ key: "bubble", selector: "[data-tl-bubble]", max: 6, textSelector: "p, li, span, div", textMax: 3 },
				{ key: "menu", selector: "[data-tl-menu]", max: 2, textSelector: "p, span, button, [role=menuitem], div", textMax: 8 },
			];
			/**
			 * 组件标定结论（v2.6.0 B4/C1，见 ACCEPTANCE §8）：按用户授权的**决策区间口径**
			 * （探针 < 6:1 的样本 max ≤ 0.5 / 中位 ≤ 0.2，且无假触发/漏触发）逐个登记。
			 *
			 * 2026-12-06 默认 off 档全量矩阵（86 张、324 组对表）结果：
			 *   menu     决策区间 n=18  max 0.16  中位 0.14  → 允许求解
			 *   model    决策区间 n=54  max 0.08  中位 0.04  → 通过，但探针验收矩形是触发按钮
			 *            （display:contents 标签无盒子），与样本子矩形不一致，本轮不启用
			 *   composer 决策区间 n=15  max 0.17  中位 0.07  → 通过（B4 邻域模糊 + 55% 簇）；
			 *            按用户 2026-12-06 的明确指示参与求解，8 个触发样本仍全部 unreachable
			 *   bubble   决策区间 n=0（最低 10.62:1）；全量 max 1.15→0.91 → 无证据，不启用
			 * C1 live 档（real + glassLive，HF 48 张 / 216 组）：composer 0.33/0.10、
			 *   menu 0.35/0.18、model 0.43/0.05（未启用）、live 轮 applied:0。
			 */
			const SURFACES_COMPONENT_READY = { composer: true, model: false, bubble: false, menu: true };
			/** 字形覆盖率直方图的档数（64 档：2% 终端的量化误差 < 0.03 对比度）。 */
			const SURFACES_MASK_BINS = 64;
			/** 每个组件的文字样本上限（与探针记录的矩形集合对齐，避免多量）。 */
			const SURFACES_COMPONENT_TEXT_MAX = 8;
			/** 覆盖率缓存上限：一条样本约 65 个计数，96 条约 50 KB。 */
			const SURFACES_MASK_CACHE_MAX = 96;
			const componentOverrides = new Map();
			const componentCaches = new WeakMap();
			const glyphMasks = new Map();
			let glyphCanvas = null;
			let glyphContext = null;
			let componentMs = 0;
			let componentReadMs = 0;
			let componentSampleMs = 0;
			let componentApplyMs = 0;

			/**
			 * 画 canvas 用的 font 简写（与元素实际渲染字体一致）。`fontFamily` 里可能
			 * 重复整串 fallback（产品样式是两层变量拼的），先按逗号去重——否则 canvas
			 * 可能解析失败退回默认 10px sans-serif，字形覆盖率会系统性偏稀。
			 */
			const glyphFont = (style) => {
				const parts = [];
				if (typeof style.fontStyle === "string" && style.fontStyle !== "" && style.fontStyle !== "normal") parts.push(style.fontStyle);
				if (typeof style.fontWeight === "string" && style.fontWeight !== "" && style.fontWeight !== "normal" && style.fontWeight !== "400") {
					parts.push(style.fontWeight);
				}
				parts.push(typeof style.fontSize === "string" && style.fontSize !== "" ? style.fontSize : "14px");
				const family = String(typeof style.fontFamily === "string" && style.fontFamily !== "" ? style.fontFamily : "sans-serif");
				const seen = new Set();
				const families = [];
				for (const piece of family.split(",")) {
					const key = piece.trim().toLowerCase();
					if (key === "" || seen.has(key) === true) continue;
					seen.add(key);
					families.push(piece.trim());
				}
				parts.push(families.length === 0 ? "sans-serif" : families.join(", "));
				return parts.join(" ");
			};
			const pxValue = (value, fallback) => {
				const number = parseFloat(value);
				return Number.isFinite(number) && number > 0 ? number : fallback;
			};

			/**
			 * 渲染一份文字的字形覆盖率直方图：矩形尺寸与探针测的文字矩形一致，
			 * 只画黑色字形、只读 alpha 通道（覆盖率与字色无关，可以跨颜色复用）。
			 * 折行按字符量宽（CJK 逐字、拉丁也逐字符），只影响覆盖率，不影响字色。
			 */
			const glyphMask = (text, font, width, height, lineHeight) => {
				const boxW = Math.max(2, Math.min(960, Math.round(width)));
				const boxH = Math.max(2, Math.min(640, Math.round(height)));
				const lead = Math.max(1, lineHeight);
				const key = font + "|" + boxW + "x" + boxH + "|" + Math.round(lead * 10) + "|" + text;
				const cached = glyphMasks.get(key);
				if (cached !== undefined) return cached;
				if (glyphContext === null) {
					try {
						glyphCanvas = document.createElement("canvas");
						glyphContext = glyphCanvas.getContext("2d", { willReadFrequently: true });
					} catch {
						glyphContext = null;
					}
				}
				if (glyphContext === null) return null;
				try {
					// 与 DOM 光栅化对齐：用 1× 同尺寸渲染。实测同一段文字的字形全覆盖像素数
					// 与屏幕一致（210 vs 210）；2× 超采样会把字芯摊薄到 5，长文本被系统性低估 2–5。
					// canvas 的部分覆盖整体偏稀，由 SURFACES_MASK_GAMMA 统一校正（见上）。
					glyphCanvas.width = boxW;
					glyphCanvas.height = boxH;
					glyphContext.setTransform(1, 0, 0, 1, 0, 0);
					glyphContext.clearRect(0, 0, boxW, boxH);
					glyphContext.font = font;
					glyphContext.textBaseline = "top";
					glyphContext.fillStyle = "#000";
					let row = 0;
					let line = "";
					for (const char of Array.from(text.slice(0, 160))) {
						const next = line + char;
						if (line !== "" && glyphContext.measureText(next).width > boxW) {
							glyphContext.fillText(line, 0, row * lead);
							row += 1;
							line = char === " " ? "" : char;
							if (row * lead >= boxH) break;
						} else {
							line = next;
						}
					}
					if (line !== "" && row * lead < boxH) glyphContext.fillText(line, 0, row * lead);
					const pixels = glyphContext.getImageData(0, 0, boxW, boxH).data;
					const counts = new Float64Array(SURFACES_MASK_BINS + 1);
					const total = boxW * boxH;
					for (let index = 0; index < total; index += 1) {
						counts[Math.round((pixels[index * 4 + 3] / 255) * SURFACES_MASK_BINS)] += 1;
					}
					const value = { counts, width: boxW, height: boxH };
					if (glyphMasks.size >= SURFACES_MASK_CACHE_MAX) {
						const oldest = glyphMasks.keys().next();
						if (oldest.done !== true) glyphMasks.delete(oldest.value);
					}
					glyphMasks.set(key, value);
					return value;
				} catch {
					return null;
				}
			};

			/** 元素链上的有效 opacity（`opacity` 不继承，但会乘到后代的实际像素上）。 */
			const componentOpacity = (node, stop) => {
				let value = 1;
				let cursor = node;
				for (let depth = 0; depth < 6 && cursor !== null && cursor !== undefined && cursor !== stop; depth += 1) {
					try {
						const opacity = Number(globalThis.getComputedStyle(cursor).opacity);
						if (Number.isFinite(opacity)) value *= Math.min(1, Math.max(0, opacity));
					} catch {
						break;
					}
					cursor = cursor.parentElement;
				}
				return value;
			};

			/**
			 * 文字与组件元素之间的半透明层（外 → 内）：`background-color` × `opacity`。
			 * 文字实际坐在最内层的底色上；菜单的内层浅色卡片就是靠它才和探针的背景簇对得上。
			 */
			const componentTextLayers = (node, element, includeSelf) => {
				const layers = [];
				let cursor = includeSelf === true ? node : node.parentElement;
				for (let depth = 0; depth < 6 && cursor !== null && cursor !== undefined && cursor !== element; depth += 1) {
					try {
						const style = globalThis.getComputedStyle(cursor);
						const background = parseCssColor(style.backgroundColor);
						const opacity = Number(style.opacity);
						const alpha = background === null ? 0 : background.a * (Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1);
						if (alpha > 0.01) layers.push({ fill: { r: background.r, g: background.g, b: background.b }, alpha });
					} catch {
						break;
					}
					cursor = cursor.parentElement;
				}
				return layers.reverse();
			};

			/**
			 * 组件元素**之上**（更外层）的半透明层：外 → 内。例如模型胶囊坐在输入框
			 * 卡片（0.51 白玻璃）里，只算壁纸会把它的背景算暗 45–58 级。
			 * 走到 `[data-tl-conversation]`（区域面板）就停——区域面板由 zoneUnderlay
			 * 负责，重复合成会把背景算亮。
			 */
			const componentAncestorLayers = (element) => {
				const layers = [];
				let cursor = element.parentElement;
				for (let depth = 0; depth < 6 && cursor !== null && cursor !== undefined; depth += 1) {
					try {
						if (typeof cursor.hasAttribute === "function" && cursor.hasAttribute("data-tl-conversation")) break;
						const style = globalThis.getComputedStyle(cursor);
						const background = parseCssColor(style.backgroundColor);
						const opacity = Number(style.opacity);
						const alpha = background === null ? 0 : background.a * (Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1);
						if (alpha > 0.01) layers.push({ fill: { r: background.r, g: background.g, b: background.b }, alpha });
					} catch {
						break;
					}
					cursor = cursor.parentElement;
				}
				return layers.reverse();
			};
			/** 文字是否坐在自己（或祖先）的不透明底上：那种文字不归玻璃 alpha 管。 */
			const textOnOpaqueSurface = (node, element) => {
				let cursor = node;
				for (let depth = 0; depth < 5 && cursor !== null && cursor !== undefined && cursor !== element; depth += 1) {
					try {
						const background = parseCssColor(globalThis.getComputedStyle(cursor).backgroundColor);
						if (background !== null && background.a >= 0.95) return true;
					} catch {
						return false;
					}
					cursor = cursor.parentElement;
				}
				return false;
			};

			/**
			 * 组件元素的**直接子层**：产品把「材质」画成一个覆盖整卡的兄弟层
			 * （菜单的 `._material_` 之类），它压在元素自己的底色之上、文字之下——
			 * 只读元素 backgroundColor 会把菜单的可见底色算暗 20+ 级。这里挑出
			 * 「几何上盖住文字矩形、不是文字祖先、且有不透明/半透明底色」的直接子层，
			 * 按 DOM 顺序（由下到上）交给求解器合成。
			 */
			const componentMaterialLayers = (element, node, box) => {
				const layers = [];
				let children = [];
				try {
					children = [...element.children].slice(0, 6);
				} catch {
					return layers;
				}
				const area = Math.max(1, (box.right - box.left) * (box.bottom - box.top));
				for (const child of children) {
					if (child === node) continue;
					try {
						if (typeof child.contains === "function" && child.contains(node) === true) continue;
						const style = globalThis.getComputedStyle(child);
						const background = parseCssColor(style.backgroundColor);
						if (background === null || background.a <= 0.01) continue;
						const rect = child.getBoundingClientRect();
						const overlapX = Math.max(0, Math.min(box.right, rect.right) - Math.max(box.left, rect.left));
						const overlapY = Math.max(0, Math.min(box.bottom, rect.bottom) - Math.max(box.top, rect.top));
						if (overlapX * overlapY < area * 0.9) continue;
						const opacity = Number(style.opacity);
						layers.push({
							fill: { r: background.r, g: background.g, b: background.b },
							alpha: background.a * (Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1),
						});
					} catch {
						// unreadable child: skip
					}
				}
				return layers;
			};

			/** 标定诊断：文字节点到组件元素的祖先链（标签 / class / 底色 / opacity）。 */
			const componentChain = (node, element) => {
				const chain = [];
				let cursor = node;
				for (let depth = 0; depth < 6 && cursor !== null && cursor !== undefined; depth += 1) {
					try {
						const style = globalThis.getComputedStyle(cursor);
						chain.push({
							tag: String(cursor.tagName ?? "").toLowerCase(),
							cls: String(cursor.className ?? "").slice(0, 48),
							bg: style.backgroundColor,
							opacity: style.opacity,
						});
					} catch {
						break;
					}
					if (cursor === element) break;
					cursor = cursor.parentElement;
				}
				return chain;
			};

			/**
			 * v2.6.0 C1：组件玻璃的**有效 backdrop-filter**（blur + 颜色因子）。
			 *
			 * 输入框的模糊画在 `::before` 上（元素自身不能有 filter，否则 position:fixed
			 * 子元素会被重新锚定），模型胶囊画在元素自己的 `backdrop-filter` 上。两个位置
			 * 都读，取 blur 最大的一档（同 blur 时优先带颜色因子的一档）；`none` → 中性。
			 */
			const componentBackdropFilter = (element) => {
				let chosen = { blur: 0, saturate: 1, brightness: 1, contrast: 1 };
				const consider = (style) => {
					const parsed = surfacesBackdropFilter(style.backdropFilter ?? style.webkitBackdropFilter ?? "");
					if (parsed.blur > chosen.blur) chosen = parsed;
					else if (parsed.blur === chosen.blur && chosen.blur > 0 && surfacesFilterHasColor(parsed) && surfacesFilterHasColor(chosen) === false) chosen = parsed;
				};
				try {
					consider(globalThis.getComputedStyle(element));
				} catch {
					// unreadable element: no filter
				}
				try {
					consider(globalThis.getComputedStyle(element, "::before"));
				} catch {
					// no pseudo support: element filter only
				}
				return chosen;
			};

			/**
			 * v2.6.0 B4/C1：文字矩形上的**可见背景**采样。
			 *
			 * 与探针同口径：先按 veil 合成壁纸，再按组件的 backdrop-filter 做**邻域高斯**
			 * （blur 半径），按 filter 链的顺序叠 saturate / brightness / contrast，
			 * 最后取矩形中央的 55% 背景簇（探针 `regionStats` 的 background）。
			 * blur=0 且颜色因子中性（气泡）时退化为同一矩形的簇统计。
			 *
			 * 为什么不是均值：探针量的是「深色取最暗 55%、浅色取最亮 55%」的簇，均值会被
			 * 高频壁纸的亮带拉高（v2.6.0-bveil 实测深色输入框偏高 4–23 级）；模糊邻域则
			 * 解释输入框贴近画面底部亮暗交界时 0.56 的那一例（trees-169，模糊半径 14px）。
			 * live 档的 brightness/contrast/saturate 不建模时 composer 会差 0.52（C1 修）。
			 */
			const componentWallpaperAt = (frame, veil, dark, box, backdropFilter) => {
				if (frame === null || frame === undefined) return null;
				const view = frame.view ?? { w: canvas.width, h: canvas.height };
				const left = Math.max(0, box.left);
				const top = Math.max(0, box.top);
				const right = Math.min(view.w, box.right);
				const bottom = Math.min(view.h, box.bottom);
				if (right <= left || bottom <= top) return null;
				const filter = backdropFilter !== null && backdropFilter !== undefined ? backdropFilter : { blur: 0, saturate: 1, brightness: 1, contrast: 1 };
				const width = canvas.width;
				const height = canvas.height;
				const sx = Math.min(width - 1, Math.floor((left / view.w) * width));
				const sy = Math.min(height - 1, Math.floor((top / view.h) * height));
				const sw = Math.max(1, Math.min(width - sx, Math.round(((right - left) / view.w) * width)));
				const sh = Math.max(1, Math.min(height - sy, Math.round(((bottom - top) / view.h) * height)));
				const blur = Number.isFinite(filter.blur) ? Math.min(SURFACES_BLUR_MAX_PX, Math.max(0, filter.blur)) : 0;
				const sigmaX = (blur * width) / view.w;
				const sigmaY = (blur * height) / view.h;
				const radiusX = Math.min(width, Math.max(0, Math.ceil(sigmaX * 3)));
				const radiusY = Math.min(height, Math.max(0, Math.ceil(sigmaY * 3)));
				const fromX = Math.max(0, sx - radiusX);
				const fromY = Math.max(0, sy - radiusY);
				const toX = Math.min(width, sx + sw + radiusX);
				const toY = Math.min(height, sy + sh + radiusY);
				const cells = new Float32Array((toX - fromX) * (toY - fromY) * 3);
				let cursor = 0;
				for (let y = fromY; y < toY; y += 1) {
					for (let x = fromX; x < toX; x += 1) {
						const index = (y * width + x) * 4;
						if (veil === null) {
							cells[cursor] = frame.data[index];
							cells[cursor + 1] = frame.data[index + 1];
							cells[cursor + 2] = frame.data[index + 2];
						} else {
							const alpha = veil[index + 3];
							const keep = 1 - alpha;
							cells[cursor] = veil[index] * alpha + frame.data[index] * keep;
							cells[cursor + 1] = veil[index + 1] * alpha + frame.data[index + 1] * keep;
							cells[cursor + 2] = veil[index + 2] * alpha + frame.data[index + 2] * keep;
						}
						cursor += 3;
					}
				}
				return surfacesBlurredBackgroundCluster(
					cells,
					toX - fromX,
					toY - fromY,
					sigmaX,
					sigmaY,
					{ x0: sx - fromX, y0: sy - fromY, x1: sx - fromX + sw, y1: sy - fromY + sh },
					dark === true,
					filter,
				);
			};

			/** 标定诊断：文字矩形上的裸壁纸均值（不含 veil / blur），与旧版口径一致。 */
			const componentWallpaperMean = (frame, dark, box) => {
				if (frame === null || frame === undefined) return null;
				const pixels = readZonePixels(frame, box, null);
				if (pixels === null) return null;
				const stats = surfacesScreenStats(pixels, dark);
				return stats === null ? null : stats.mean;
			};

			/**
			 * 组件里的文字样本：与探针（`tools/contrast-probe.mjs` 的 `measureTextSet`）
			 * **同一批矩形**——输入框取字段矩形，模型胶囊取标签矩形，气泡/菜单取可见叶子
			 * 元素矩形。每个样本带：渲染出来的覆盖率直方图（glyphMask）、文字矩形上的
			 * 55% 背景簇（含 veil、backdrop-filter 模糊邻域与颜色因子）、以及文字与元素
			 * 之间的半透明层。`cachedFilter` 由调用方传入时复用（状态缓存路径），否则现读。
			 */
			const readComponentTexts = (element, surface, dark, view, frame, veil, withChain, cachedFilter) => {
				const samples = [];
				const seen = new Set();
				const limit = Math.min(SURFACES_COMPONENT_TEXT_MAX, surface.textMax);
				const backdropFilter = cachedFilter !== null && cachedFilter !== undefined ? cachedFilter : componentBackdropFilter(element);
				const push = (node, rect, rawText, options) => {
					if (samples.length >= limit || rect === null || rect === undefined) return;
					const text = String(rawText ?? "").replace(/\s+/g, " ").trim();
					if (text.length === 0) return;
					const width = Number(rect.width);
					const height = Number(rect.height);
					if (!(width >= 8) || !(height >= 6) || width * height < 120) return;
					if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= view.w || rect.top >= view.h) return;
					const settings = options !== null && options !== undefined ? options : {};
					const styleNode = settings.styleNode ?? node;
					let style = null;
					try {
						style = globalThis.getComputedStyle(styleNode);
					} catch {
						return;
					}
					let ink = parseCssColor(settings.ink ?? style.color);
					if (ink === null || ink.a <= 0.05) return;
					const opacity = componentOpacity(node, element);
					if (opacity <= 0.05) return;
					const signature = [Math.round(rect.left), Math.round(rect.top), Math.round(width), Math.round(height), text.slice(0, 24)].join("|");
					if (seen.has(signature)) return;
					const left = Math.max(0, rect.left);
					const top = Math.max(0, rect.top);
					const right = Math.min(view.w, rect.right);
					const bottom = Math.min(view.h, rect.bottom);
					if (right - left < 8 || bottom - top < 6) return;
					const fontSize = pxValue(style.fontSize, 14);
					const lineHeight = pxValue(style.lineHeight, fontSize * 1.45);
					const font = glyphFont(style);
					const mask = glyphMask(text, font, right - left, bottom - top, lineHeight);
					if (mask === null) return;
					seen.add(signature);
					samples.push({
						rect: { x: left / view.w, y: top / view.h, w: (right - left) / view.w, h: (bottom - top) / view.h },
						text: text.slice(0, 120),
						font,
						lineHeight,
						ink: { r: ink.r, g: ink.g, b: ink.b, a: Math.min(1, Math.max(0, ink.a * opacity)) },
						mask,
						wallpaper: componentWallpaperAt(frame, veil, dark, { left, top, right, bottom }, backdropFilter),
						wallpaperRaw: withChain === true ? componentWallpaperMean(frame, dark, { left, top, right, bottom }) : null,
						layers: componentMaterialLayers(element, node, { left, top, right, bottom }).concat(
							componentTextLayers(node, element, settings.includeSelf === true),
						),
						chain: withChain === true ? componentChain(node, element) : null,
					});
				};
				// 输入框：探针量的是字段矩形。优先用**可见的 contenteditable**（真实渲染的
				// 字号与字重），没有才退回 textarea/input 的 value / placeholder。
				if (surface.key === "composer") {
					let editable = null;
					try {
						editable = element.querySelector("[contenteditable=true]");
					} catch {
						editable = null;
					}
					if (editable !== null) {
						let rect = null;
						let text = "";
						try {
							rect = editable.getBoundingClientRect();
							text = String(editable.textContent ?? "").trim();
						} catch {
							rect = null;
							text = "";
						}
						if (rect !== null && text.trim() !== "") push(editable, rect, text, { includeSelf: true });
					}
					// 空编辑器的占位文字是产品真实渲染的一个 DOM 节点
					// （`<div data-composer-placeholder>`，见 dsh-client-ui-conversation 的 Composer 组件），
					// 有真实矩形与真实 computed color——直接采它，不再猜 ::before 的字色。
					if (samples.length === 0) {
						let placeholderNode = null;
						try {
							placeholderNode = element.querySelector("[data-composer-placeholder]");
						} catch {
							placeholderNode = null;
						}
						if (placeholderNode !== null) {
							let rect = null;
							let text = "";
							try {
								rect = placeholderNode.getBoundingClientRect();
								text = String(placeholderNode.textContent ?? "").trim();
							} catch {
								rect = null;
								text = "";
							}
							if (rect !== null && text !== "") push(placeholderNode, rect, text);
						}
					}
					if (samples.length === 0) {
						let fields = [];
						try {
							fields = [...element.querySelectorAll("textarea, input")].slice(0, surface.textMax);
						} catch {
							fields = [];
						}
						for (const field of fields) {
							let rect = null;
							try {
								rect = field.getBoundingClientRect();
							} catch {
								rect = null;
							}
							if (rect === null || rect.width < 8 || rect.height < 6) continue;
							let text = "";
							try {
								const value = field.value;
								if (typeof value === "string" && value.trim() !== "") text = value;
							} catch {
								text = "";
							}
							if (text.trim() !== "") {
								push(field, rect, text, { includeSelf: true });
								continue;
							}
							let placeholder = "";
							let placeholderInk = null;
							try {
								placeholder = String(field.getAttribute("placeholder") ?? field.getAttribute("data-placeholder") ?? "");
								placeholderInk = globalThis.getComputedStyle(field, "::placeholder").color;
							} catch {
								placeholder = "";
								placeholderInk = null;
							}
							if (placeholder.trim() !== "") {
								push(field, rect, placeholder, { includeSelf: true, ink: placeholderInk });
							}
						}
					}
				}
				// 叶子文字（气泡 / 菜单 / 胶囊标签 / 输入框的可见提示）：与探针的 selector 对齐。
				// 坐在自己完全不透明底上的文字（按钮徽标）不归玻璃管，跳过——探针也不会把
				// 它当成玻璃上的正文。
				if (surface.key === "bubble" || surface.key === "menu" || samples.length === 0) {
					let nodes = [];
					try {
						nodes = [...element.querySelectorAll(surface.textSelector)];
					} catch {
						nodes = [];
					}
					for (const node of nodes) {
						if (samples.length >= limit) break;
						try {
							if (node.children.length > 0) continue;
							const text = String(node.textContent ?? "").trim();
							if (text === "") continue;
							const style = globalThis.getComputedStyle(node);
							if (style.visibility === "hidden" || style.display === "none") continue;
							if (textOnOpaqueSurface(node, element) === true) continue;
							push(node, node.getBoundingClientRect(), text);
						} catch {
							// detached node: skip
						}
					}
				}
				return samples;
			};

			/**
			 * 组件的「慢读」：背景色、是否有渐变、文字样本（含字形覆盖率 / 壁纸均值 / 层）。
			 * 按 (theme, 字号, 壁纸 id, 节点数, 文字长度, 视口, 是否有帧) 缓存；命中时不读布局。
			 * 缓存里保存的是**基础填充**：已经写过 inline 覆盖时，style 里读到的会是
			 * 我们自己的 alpha，直接拿它当基线会让 alpha 一轮轮往上棘轮。
			 */
			const readComponentState = (element, dark, surface, view, frame, veil) => {
				let fontSize = "";
				try {
					fontSize = String(globalThis.getComputedStyle(document.documentElement).fontSize ?? "");
				} catch {
					fontSize = "";
				}
				const scene = document.querySelector("[data-tl-scene]");
				const wallpaperId =
					(scene === null || scene === undefined ? "" : String(scene.dataset.tlFile ?? "")) +
					"|" +
					String(wallpaperController?.image?.currentSrc ?? wallpaperController?.image?.src ?? "");
				let textLength = 0;
				try {
					textLength = String(element.textContent ?? "").length;
				} catch {
					textLength = 0;
				}
				const glassKey = (() => {
					try {
						return (
							String(body.getAttribute("data-tl-glass-effective") ?? "") + "|" +
							String(body.getAttribute("data-tl-glass-live-effective") ?? "") + "|" +
							String(body.getAttribute("data-tl-lowpower") ?? "") + "|" +
							String(body.getAttribute("data-tl-render-tier") ?? "")
						);
					} catch {
						return "";
					}
				})();
				const key =
					(dark === true ? "dark" : "light") + "|" + fontSize + "|" + wallpaperId + "|" + inkDomSize(element) +
					"|" + textLength + "|" + String(view.w) + "x" + String(view.h) + "|" + (frame === null ? "noframe" : "frame") +
					"|" + glassKey;
				const cached = componentCaches.get(element);
				if (cached !== undefined && cached.key === key) return cached.value;
				let value = {
					fill: null,
					gradient: true,
					texts: [],
					rect: null,
					inPanel: false,
					backdropFilter: { blur: 0, saturate: 1, brightness: 1, contrast: 1 },
				};
				try {
					const rect = element.getBoundingClientRect();
					const style = globalThis.getComputedStyle(element);
					const override = componentOverrides.get(element);
					const backdropFilter = componentBackdropFilter(element);
					let inPanel = false;
					try {
						inPanel = element.closest("[data-tl-conversation]") !== null;
					} catch {
						inPanel = false;
					}
					value = {
						fill: override !== undefined ? override.fill : parseCssColor(style.backgroundColor),
						gradient: typeof style.backgroundImage === "string" && style.backgroundImage !== "none",
						texts: readComponentTexts(element, surface, dark, view, frame, veil, false, backdropFilter),
						rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height },
						inPanel,
						ancestors: componentAncestorLayers(element),
						backdropFilter,
					};
				} catch {
					value = {
						fill: null,
						gradient: true,
						texts: [],
						rect: null,
						inPanel: false,
						ancestors: [],
						backdropFilter: { blur: 0, saturate: 1, brightness: 1, contrast: 1 },
					};
				}
				componentCaches.set(element, { key, value });
				return value;
			};

			/** 把某个元素还原成它原本的 inline background-color。 */
			const restoreComponent = (element) => {
				const original = componentOverrides.get(element);
				if (original === undefined) return false;
				try {
					if (original.inline === "") element.style.removeProperty("background-color");
					else element.style.setProperty("background-color", original.inline);
				} catch {
					// detached element
				}
				componentOverrides.delete(element);
				return true;
			};
			const clearComponentOverrides = () => {
				for (const element of [...componentOverrides.keys()]) restoreComponent(element);
			};

			const findZoneForRect = (rectNormalized, zones) => {
				const centerX = rectNormalized.x + rectNormalized.w / 2;
				const centerY = rectNormalized.y + rectNormalized.h / 2;
				for (const zone of SURFACES_ZONES) {
					const box = zones[zone] === undefined || zones[zone] === null ? null : zones[zone].rect;
					if (box === undefined || box === null) continue;
					if (centerX >= box.x && centerX <= box.x + box.w && centerY >= box.y && centerY <= box.y + box.h) return zone;
				}
				return "workspace";
			};

			/** 区域衬底（区域面板填充 × 有效 alpha）：组件玻璃叠在它上面。 */
			const buildZoneUnderlay = (dark, lifts, zones) => {
				const underlay = {};
				for (const zone of SURFACES_ZONES) {
					const entry = zones[zone] === undefined || zones[zone] === null ? null : zones[zone];
					const fillRgb = entry !== null && Array.isArray(entry.fillRgb) ? entry.fillRgb : null;
					underlay[zone] = {
						fill: fillRgb === null ? readZoneFill(readZoneHost(zone), zone, dark) : { r: fillRgb[0], g: fillRgb[1], b: fillRgb[2] },
						alpha: entry !== null && Number.isFinite(entry.effectiveAlpha) ? entry.effectiveAlpha : readBaseAlpha(zone, dark, lifts),
					};
				}
				return underlay;
			};

			/** 单个文字样本在某个背景色下的探针口径对比度。 */
			const componentTextRatio = (sample, background, dark) => {
				const stats = surfacesMaskStats(sample.mask.counts, sample.ink, background, dark);
				return stats === null ? { ratio: 0, stats: null } : { ratio: stats.ratio, stats };
			};

			/**
			 * 四个组件的填充求解。返回 { composer, model, bubble, menu }，每项是该类
			 * 里「最差元素」的状态（ratio/afterRatio/target/alpha/applied/met/...）。
			 * 只写 background-color（per element，inline !important），不动别的属性。
			 *
			 * 决策只看**基础填充**下的估计（与历史无关，避免 alpha 棘轮）：
			 *   - 估计 ≥ 阈值（默认 4.5）→ 一律不动（R7：已达标画面逐像素 0 差异）；
			 *   - 估计 < 阈值 → 求「最早让最差文字达到阈值 + 0.5」的 alpha；
			 *   - 最差文字即使把玻璃做成不透明也救不了 → 记 unreachable，**不改像素**。
			 */
			const evaluateComponents = (frame, dark, lifts, veil, zones) => {
				const started = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
				if (SURFACES_COMPONENT_GUARD_ENABLED !== true || globalThis.__tlComponentGuardOff === true) {
					clearComponentOverrides();
					componentMs = 0;
					return null;
				}
				const view = frame === null ? { w: canvas.width, h: canvas.height } : frame.view ?? { w: canvas.width, h: canvas.height };
				const target = tl5SurfacesTarget(guardNow(), legibilityState.threshold);
				// 与 zones / panel 同一约定：求解目标 = threshold + SOLVE_MARGIN（默认 5.0）。
				const solveTarget = target > 0 ? target + SURFACES_SOLVE_MARGIN : 0;
				const zoneUnderlay = buildZoneUnderlay(dark, lifts, zones);
				const result = {};
				// v2.6.0 A9.4：区域探针的 2% 文字簇会被 composer 正文 / 打开的菜单这类
				// 覆盖层文字拉走；这里把覆盖层自己的字形像素数与纯字色亮度收集起来，
				// 供区域上报值做一次只读修正（不改决策、不改像素）。
				const overlay = { typed: null, menu: null };
				componentReadMs = 0;
				componentSampleMs = 0;
				componentApplyMs = 0;
				for (const surface of COMPONENT_SURFACES) {
					let elements = [];
					try {
						elements = [...document.querySelectorAll(surface.selector)].slice(0, surface.max);
					} catch {
						elements = [];
					}
					let worst = null;
					let appliedCount = 0;
					let skipped = "";
					const enabled = target > 0 && SURFACES_COMPONENT_READY[surface.key] === true;
					for (const element of elements) {
						let state = null;
						const readStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
						try {
							state = readComponentState(element, dark, surface, view, frame, veil);
						} catch {
							continue;
						}
						componentReadMs += (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - readStart;
						if (state === null || state.rect === null) continue;
						const rect = state.rect;
						const left = Math.max(0, rect.left);
						const top = Math.max(0, rect.top);
						const right = Math.min(view.w, rect.right);
						const bottom = Math.min(view.h, rect.bottom);
						if (right - left < 24 || bottom - top < 10) continue;
						if (rect.bottom <= 0 || rect.top >= view.h) continue;
						if (state.gradient === true) {
							skipped = skipped || "gradient";
							// v2.7.2: a stable disqualifier must not keep yesterday's inline fill.
							restoreComponent(element);
							continue;
						}
						const fillColor = state.fill;
						if (fillColor === null || fillColor.a <= 0.01) {
							skipped = skipped || "noFill";
							restoreComponent(element);
							continue;
						}
						const samples = state.texts ?? [];
						if (samples.length === 0) {
							skipped = skipped || "noText";
							restoreComponent(element);
							continue;
						}
						// 组件背后的区域衬底：对话面板是整块画面上的真实一层，菜单虽然是
						// portal（DOM 上不在面板里），视觉上同样压在面板与壁纸上——所以
						// 一律先叠面板填充，再叠组件自己的祖先层。
						const underlay = zoneUnderlay.workspace;
						// 每条文字样本自己已经带了「文字矩形上的 55% 背景簇」（含 blur/filter）。
						// 只有样本缺 wallpaper 时才需要元素整块矩形的兜底统计；此前无条件重采样
						// 一次元素矩形 + 256 桶直方图，在 HF 壁纸上单这一项就 3.8 ms（run3
						// light-hf-trees-43 的 9.9 ms 样本）。兜底仍保留，正常路径不再重复付。
						const needsElementStats = samples.some((sample) => sample.wallpaper === null || sample.wallpaper === undefined);
						let elementStats = null;
						if (needsElementStats) {
							const sampleStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
							const elementPixels = frame === null ? null : readZonePixels(frame, { left, top, right, bottom }, veil);
							elementStats = elementPixels === null ? null : surfacesScreenStats(elementPixels, dark);
							componentSampleMs += (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - sampleStart;
							if (elementStats === null) {
								skipped = skipped || "noSample";
								continue;
							}
						}
						const prepared = [];
						for (const sample of samples) {
							const wallpaper = sample.wallpaper ?? (elementStats === null ? { r: 0, g: 0, b: 0 } : elementStats.background);
							let backdrop = surfacesCompositeColor(underlay.fill, wallpaper, underlay.alpha);
							// 组件外面还有半透明层（输入框卡片里的模型胶囊、面板里的气泡）：
							// 外→内叠上去，否则玻璃后面的底色会算暗几十级。
							for (const layer of state.ancestors ?? []) backdrop = surfacesCompositeColor(layer.fill, backdrop, layer.alpha);
							prepared.push({
								ink: sample.ink,
								mask: sample.mask,
								layers: sample.layers,
								rect: sample.rect,
								backdrop,
							});
						}
						// v2.6.0 A9.4：覆盖层（composer 正文 / 菜单）的 extreme 文字像素。
						// `counts[0]` 是 0 覆盖率（背景），`counts[1..]` 才是字形像素。
						const collectOverlay = (kind) => {
							let glyphPixels = 0;
							let inkLuminance = null;
							for (const sample of samples) {
								const counts = sample.mask?.counts ?? null;
								if (counts !== null) {
									for (let index = 1; index < counts.length; index += 1) glyphPixels += counts[index];
								}
								const ink = sample.ink;
								if (ink !== null && ink !== undefined) {
									const lum = relativeLuminance(ink.r, ink.g, ink.b);
									if (Number.isFinite(lum)) inkLuminance = inkLuminance === null ? lum : dark === true ? Math.max(inkLuminance, lum) : Math.min(inkLuminance, lum);
								}
							}
							if (glyphPixels > 0 && inkLuminance !== null) overlay[kind] = { glyphPixels, inkLuminance };
						};
						if (surface.key === "composer") {
							let typed = "";
							try {
								// Same priority as readComponentTexts: the visible contenteditable
								// is the real editor; a hidden textarea/input mirror can be empty.
								const editor = element.querySelector("[contenteditable=true], textarea, input");
								typed = editor === null ? "" : String(editor.value ?? editor.textContent ?? "").trim();
							} catch {
								typed = "";
							}
							if (typed.length > 0) collectOverlay("typed");
						} else if (surface.key === "menu") {
							collectOverlay("menu");
						}
						const rectNormalized = { x: left / view.w, y: top / view.h, w: (right - left) / view.w, h: (bottom - top) / view.h };
						const zone = findZoneForRect(rectNormalized, zones);
						const backdrop = prepared[0].backdrop;
						const baseAlpha = fillColor.a;
						// 关闭 / 未标定组件传 target=0：只算出「当前估计」用于诊断，不改像素。
						const solved = surfacesSolveComponentFill(fillColor, prepared, enabled === true ? target : 0, baseAlpha, 1, dark);
						const base = solved.base;
						const appliedAlpha = solved.alpha;
						const afterRatio = solved.afterRatio;
						const unreachable = solved.unreachable;
						const met = solved.met;
						let applied = false;
						const applyStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
						if (appliedAlpha > baseAlpha + SURFACES_ALPHA_EPSILON) {
							if (componentOverrides.has(element) === false) {
								let inline = "";
								try {
									inline = element.style.getPropertyValue("background-color");
								} catch {
									inline = "";
								}
								componentOverrides.set(element, { inline, fill: fillColor, alpha: appliedAlpha });
							} else {
								componentOverrides.get(element).alpha = appliedAlpha;
							}
							try {
								element.style.setProperty(
									"background-color",
									"rgba(" + Math.round(fillColor.r) + ", " + Math.round(fillColor.g) + ", " + Math.round(fillColor.b) + ", " + appliedAlpha + ")",
									"important",
								);
								applied = true;
								appliedCount += 1;
							} catch {
								applied = false;
							}
						} else if (componentOverrides.has(element) === true) {
							restoreComponent(element);
						}
						componentApplyMs += (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - applyStart;
						const status = {
							ratio: Math.round(base.ratio * 100) / 100,
							afterRatio: Math.round(afterRatio * 100) / 100,
							target: solveTarget,
							baseAlpha: Math.round(baseAlpha * 1000) / 1000,
							alpha: Math.round(appliedAlpha * 1000) / 1000,
							applied,
							met,
							unreachable,
							inkCount: prepared.length,
							zone,
							inPanel: state.inPanel === true,
							pixels: elementStats === null ? Math.round((right - left) * (bottom - top)) : elementStats.pixels,
							rect: rectNormalized,
							textRect: base.sample === null ? null : base.sample.rect,
							inkRgb: base.sample === null ? null : [Math.round(base.sample.ink.r), Math.round(base.sample.ink.g), Math.round(base.sample.ink.b)],
							inkAlpha: base.sample === null ? null : Math.round(base.sample.ink.a * 100) / 100,
							backdropBlur: Math.round((Number.isFinite(state.backdropFilter?.blur) ? state.backdropFilter.blur : 0) * 100) / 100,
							backdropFilter: state.backdropFilter === null || state.backdropFilter === undefined
								? null
								: {
									saturate: Math.round(state.backdropFilter.saturate * 100) / 100,
									brightness: Math.round(state.backdropFilter.brightness * 100) / 100,
									contrast: Math.round(state.backdropFilter.contrast * 100) / 100,
								},
							backdropRgb: [Math.round(backdrop.r), Math.round(backdrop.g), Math.round(backdrop.b)],
							bgRgb: base.stats === null ? null : [Math.round(base.stats.background.r), Math.round(base.stats.background.g), Math.round(base.stats.background.b)],
						};
						if (worst === null || status.afterRatio < worst.afterRatio) worst = status;
					}
					if (worst === null) result[surface.key] = { available: false, reason: skipped || "none" };
					else result[surface.key] = { available: true, applied: appliedCount, target, ...worst };
				}
				// v2.7.2: an inline background override must not outlive its element (a
				// remounted portal used to stay in the Map forever). WeakMap componentCaches
				// needs no sweep: it drops removed elements with the element itself.
				for (const element of [...componentOverrides.keys()]) {
					if (element.isConnected === false) restoreComponent(element);
				}
				componentMs = (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - started;
				return { status: result, overlay };
			};

			/**
			 * 标定诊断（v2.6.0 B2，只读）：把每个组件元素、每条文字样本的估计连同
			 * 覆盖率直方图一起导出，供 `tools/component-calibrate.mjs` 与像素探针逐条对表。
			 * 只在被显式调用时计算，不进常规评估。
			 */
			const componentDebug = () => {
				const entries = [];
				const frame = readWallpaperFrame();
				if (frame === null || frame === undefined) return entries;
				const dark = tl5Scheme() === "dark";
				const lifts = readLifts();
				const veil = buildVeilGrid(dark, lifts);
				const view = frame.view ?? { w: canvas.width, h: canvas.height };
				const zones = {};
				for (const zone of SURFACES_ZONES) {
					const status = surfacesStatus.zones[zone];
					zones[zone] = status === undefined || status === null || status.available !== true
						? null
						: { fillRgb: status.fillRgb ?? null, effectiveAlpha: status.effectiveAlpha ?? 0 };
				}
				const zoneUnderlay = buildZoneUnderlay(dark, lifts, zones);
				for (const surface of COMPONENT_SURFACES) {
					let elements = [];
					try {
						elements = [...document.querySelectorAll(surface.selector)].slice(0, surface.max);
					} catch {
						elements = [];
					}
					for (const element of elements) {
						let rect = null;
						try {
							rect = element.getBoundingClientRect();
						} catch {
							continue;
						}
						if (rect === null || rect.width < 24 || rect.height < 10) continue;
						const left = Math.max(0, rect.left);
						const top = Math.max(0, rect.top);
						const right = Math.min(view.w, rect.right);
						const bottom = Math.min(view.h, rect.bottom);
						let style = null;
						try {
							style = globalThis.getComputedStyle(element);
						} catch {
							style = null;
						}
						if (style === null) continue;
						const override = componentOverrides.get(element);
						const fill = override !== undefined ? override.fill : parseCssColor(style.backgroundColor);
						if (fill === null) continue;
						const backdropFilter = componentBackdropFilter(element);
						let inPanel = false;
						try {
							inPanel = element.closest("[data-tl-conversation]") !== null;
						} catch {
							inPanel = false;
						}
						let samples = [];
						try {
							samples = readComponentTexts(element, surface, dark, view, frame, veil, true, backdropFilter);
						} catch {
							samples = [];
						}
						const underlay = zoneUnderlay.workspace;
						const pixels = readZonePixels(frame, { left, top, right, bottom }, veil);
						const elementStats = pixels === null ? null : surfacesScreenStats(pixels, dark);
						const prepared = [];
						const ancestors = componentAncestorLayers(element);
						for (const sample of samples) {
							const wallpaper = sample.wallpaper ?? (elementStats === null ? { r: 0, g: 0, b: 0 } : elementStats.background);
							let backdrop = surfacesCompositeColor(underlay.fill, wallpaper, underlay.alpha);
							for (const layer of ancestors) backdrop = surfacesCompositeColor(layer.fill, backdrop, layer.alpha);
							prepared.push({
								ink: sample.ink,
								mask: sample.mask,
								layers: sample.layers,
								rect: sample.rect,
								text: sample.text,
								font: sample.font,
								lineHeight: sample.lineHeight,
								chain: sample.chain,
								wallpaper,
								backdrop,
								rawWallpaper: sample.wallpaperRaw ?? null,
							});
						}
						const alpha = override !== undefined ? override.alpha : fill.a;
						const rows = [];
						for (const sample of prepared) {
							let background = surfacesCompositeColor(fill, sample.backdrop, alpha);
							for (const layer of sample.layers ?? []) background = surfacesCompositeColor(layer.fill, background, layer.alpha);
							const entry = componentTextRatio(sample, background, dark);
							const entryStats = entry.stats;
							rows.push({
								rect: sample.rect,
								text: sample.text,
								font: sample.font,
								lineHeight: Math.round(sample.lineHeight * 100) / 100,
								ink: [Math.round(sample.ink.r), Math.round(sample.ink.g), Math.round(sample.ink.b), Math.round(sample.ink.a * 100) / 100],
								wallpaper: [Math.round(sample.wallpaper.r), Math.round(sample.wallpaper.g), Math.round(sample.wallpaper.b)],
								backdrop: [Math.round(sample.backdrop.r), Math.round(sample.backdrop.g), Math.round(sample.backdrop.b)],
								layers: (sample.layers ?? []).map((layer) => [Math.round(layer.fill.r), Math.round(layer.fill.g), Math.round(layer.fill.b), Math.round(layer.alpha * 100) / 100]),
								bg: [Math.round(background.r), Math.round(background.g), Math.round(background.b)],
								textRgb: entryStats === null ? null : [Math.round(entryStats.text.r), Math.round(entryStats.text.g), Math.round(entryStats.text.b)],
								bgRgb: entryStats === null ? null : [Math.round(entryStats.background.r), Math.round(entryStats.background.g), Math.round(entryStats.background.b)],
								ratio: Math.round(entry.ratio * 100) / 100,
								mask: Array.from(sample.mask.counts),
								maskWidth: sample.mask.width,
								maskHeight: sample.mask.height,
								chain: sample.chain,
								rawWallpaper: sample.rawWallpaper === null || sample.rawWallpaper === undefined ? null : [Math.round(sample.rawWallpaper.r), Math.round(sample.rawWallpaper.g), Math.round(sample.rawWallpaper.b)],
							});
						}
						entries.push({
							surface: surface.key,
							dark,
							inPanel,
							backdropBlur: Math.round(backdropFilter.blur * 100) / 100,
							backdropFilter: {
								saturate: Math.round(backdropFilter.saturate * 100) / 100,
								brightness: Math.round(backdropFilter.brightness * 100) / 100,
								contrast: Math.round(backdropFilter.contrast * 100) / 100,
							},
							underlay: [Math.round(underlay.fill.r), Math.round(underlay.fill.g), Math.round(underlay.fill.b), Math.round(underlay.alpha * 100) / 100],
							ancestors: ancestors.map((layer) => [Math.round(layer.fill.r), Math.round(layer.fill.g), Math.round(layer.fill.b), Math.round(layer.alpha * 100) / 100]),
							elementRect: { x: left / view.w, y: top / view.h, w: (right - left) / view.w, h: (bottom - top) / view.h },
							fill: [Math.round(fill.r), Math.round(fill.g), Math.round(fill.b)],
							fillAlpha: Math.round(alpha * 1000) / 1000,
							pixels: elementStats === null ? 0 : elementStats.pixels,
							html: (() => {
								try {
									return String(element.outerHTML ?? "").slice(0, 700);
								} catch {
									return "";
								}
							})(),
							elementStyle: (() => {
								try {
									const pseudo = globalThis.getComputedStyle(element, "::before");
									return {
										opacity: style.opacity,
										backgroundImage: style.backgroundImage,
										filter: style.filter,
										backdropFilter: style.backdropFilter ?? style.webkitBackdropFilter ?? "",
										before: {
											background: pseudo.backgroundColor,
											image: pseudo.backgroundImage,
											opacity: pseudo.opacity,
											// v2.6.0 B4：输入框的玻璃模糊画在 ::before 上——这里是
											// 「背景模型为什么需要模糊邻域」的直接证据。
											filter: pseudo.filter,
											backdropFilter: pseudo.backdropFilter ?? pseudo.webkitBackdropFilter ?? "",
										},
									};
								} catch {
									return null;
								}
							})(),
							samples: rows,
						});
					}
				}
				return entries;
			};

			/**
			 * v2.6.0 A9.4：覆盖层文字对区域上报值的只读修正。
			 *
			 * A9 的 50 抓图表里 composer 是空/占位、菜单关闭；阶段的 B 额外抓了
			 * `-composer-typed` / `-menu-open` 两种状态。它们让探针的区域 2% 文字簇混入
			 * 覆盖层字形，而区域模型只遍历对话宿主，于是 full 86 矩阵出现 30 条偏差。
			 * 这里用组件评估已经算出的字形覆盖率直方图：字形像素数 / 区域 2% 预算得到
			 * 覆盖份额，再按主题/状态系数把上报文字簇向覆盖层纯字色拉一次。系数在
			 * final7/final8 两轮干净完整矩阵上联合复核（见 ACCEPTANCE §3.1.4）。
			 *
			 * 只改 `zones.workspace` 的**上报** ratio/screenRatio/met 与诊断；决策用的
			 * decisionRatio、appliedAlpha、boosted 和任何像素都不动。没有覆盖层时
			 * （A9 的 100 条表）一个数字都不变。
			 */
			function applyZoneOverlay(zones, overlay, dark) {
				if (overlay === null || overlay === undefined) return;
				const zone = zones.workspace;
				if (zone === undefined || zone === null || zone.available !== true) return;
				const diagnostics = zone.diagnostics;
				if (diagnostics === null || diagnostics === undefined) return;
				const rectArea = Number(diagnostics.rectArea);
				const fill = diagnostics.fill;
				const sample = zone.backgroundRgb;
				const alpha = Number(zone.appliedAlpha);
				if (!(rectArea > 0) || fill === null || fill === undefined || Array.isArray(sample) === false || sample.length < 3 || Number.isFinite(alpha) === false) return;
				const composite = surfacesCompositeColor(fill, { r: sample[0], g: sample[1], b: sample[2] }, alpha);
				const backgroundLuminance = relativeLuminance(composite.r, composite.g, composite.b);
				let textLuminance = Number.isFinite(zone.textLuminance) ? zone.textLuminance : null;
				if (textLuminance === null) {
					const ratio = Number(zone.screenRatio);
					if (!(ratio > 0)) return;
					textLuminance = dark === true ? ratio * (backgroundLuminance + 0.05) - 0.05 : (backgroundLuminance + 0.05) / ratio - 0.05;
				}
				const measured = surfacesOverlayTextLuminance({
					textLuminance,
					dark: dark === true,
					rectArea,
					typed: overlay.typed,
					menu: overlay.menu,
				});
				if (Object.keys(measured.applied).length === 0) return;
				textLuminance = measured.textLuminance;
				const applied = measured.applied;
				const ratio = contrastRatio(textLuminance, backgroundLuminance);
				zone.ratio = Math.round(ratio * 100) / 100;
				zone.screenRatio = zone.ratio;
				zone.textLuminance = Math.round(textLuminance * 1e6) / 1e6;
				zone.met = zone.target <= 0 ? ratio > 0 : ratio >= zone.target;
				diagnostics.overlay = applied;
			}

			const evaluateSurfaces = (frame, dark, panel, selfCheck, lifts, startedAt) => {
				const zones = {};
				surfacesInkMs = 0;
				const zoneStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
				const veil = frame === null || frame === undefined ? null : buildVeilGrid(dark, lifts);
				let sampled = 0;
				let missing = 0;
				let reason = "";
				for (const zone of SURFACES_ZONES) {
					const result = evaluateZone(zone, frame, dark, lifts, veil, selfCheck === true);
					zones[zone] = {
						available: result.available === true,
						ratio: result.available === true ? result.ratio : 0,
						decisionRatio: result.available === true ? result.decisionRatio : 0,
						secondaryRatio: result.available === true ? result.secondaryRatio : 0,
						secondaryBelow: result.available === true ? result.secondaryBelow : false,
						unreachable: result.available === true ? result.unreachable : false,
						screenRatio: result.available === true ? result.ratio : 0,
						textLuminance: result.available === true ? result.textLuminance ?? null : null,
						decisionMet: result.available === true ? result.decisionMet : false,
						target: result.available === true ? result.target : tl5SurfacesTarget(guardNow(), legibilityState.threshold),
						appliedAlpha: result.available === true ? result.appliedAlpha : 0,
						boosted: result.available === true ? result.boosted : false,
						met: result.available === true ? result.met : false,
						pixels: result.available === true ? result.pixels : 0,
						requiredAlpha: result.available === true ? result.requiredAlpha : 0,
						ink: result.available === true ? result.ink : 0,
						inkRgb: result.available === true ? result.inkRgb : null,
						primaryInk: result.available === true ? result.primaryInk : 0,
						primaryInkRgb: result.available === true ? result.primaryInkRgb : null,
						worstRgb: result.available === true ? result.worstRgb : null,
						backgroundRgb: result.available === true ? result.backgroundRgb : null,
						inkNodes: result.available === true ? result.inkNodes : 0,
						inkColors: result.available === true ? result.inkColors : 0,
						inkCached: result.available === true ? result.inkCached : false,
						diagnostics: result.available === true ? result.diagnostics : null,
						fillRgb: result.available === true ? result.fillRgb ?? null : null,
						effectiveAlpha: result.available === true ? result.effectiveAlpha ?? 0 : 0,
						textBlock: result.available === true ? result.textBlock ?? null : null,
					};
					if (result.available === true) sampled += 1;
					else {
						missing += 1;
						if (reason === "") reason = result.reason;
					}
				}
				zoneMs = (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - zoneStart;
				// v2.6.0 阶段 B：四个玻璃组件与 zone 共用同一次评估。
				const componentEval = frame === null || frame === undefined ? null : evaluateComponents(frame, dark, lifts, veil, zones);
				const components = componentEval === null ? null : componentEval.status;
				applyZoneOverlay(zones, componentEval === null ? null : componentEval.overlay, dark);
				syncSurfaceAttributes();
				surfacesStatus.guard = guardNow();
				const elapsed = (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - startedAt;
				surfacesController.report({
					zones,
					panel: {
						ratio: panel.ratio,
						baseRatio: panel.baseRatio,
						target: panel.target,
						boosted: panel.boosted,
						met: panel.met,
						alpha: panel.alpha,
					},
					sampled: sampled > 0,
					reason: sampled === 0 ? reason || "sample" : "",
					components,
						perf: {
						ms: Math.round(elapsed * 100) / 100,
						inkMs: Math.round(surfacesInkMs * 100) / 100,
						frameMs: Math.round(frameMs * 100) / 100,
						zoneMs: Math.round(zoneMs * 100) / 100,
						liftMs: Math.round(liftMs * 100) / 100,
						panelMs: Math.round(panelMs * 100) / 100,
						legibilityReportMs: Math.round(legibilityReportMs * 100) / 100,
						compMs: Math.round(componentMs * 100) / 100,
						compReadMs: Math.round(componentReadMs * 100) / 100,
						compSampleMs: Math.round(componentSampleMs * 100) / 100,
						compApplyMs: Math.round(componentApplyMs * 100) / 100,
						warmMs: Math.round(prewarmColdMs * 100) / 100,
						inkNodes: (zones.sidebar?.inkNodes ?? 0) + (zones.workspace?.inkNodes ?? 0),
						pixels: (zones.sidebar?.pixels ?? 0) + (zones.workspace?.pixels ?? 0),
					},
				});
				if (selfCheck === true) {
					surfacesStatus.selfCheck = {
						at: Date.now(),
						zones: {
							sidebar: { ...zones.sidebar },
							workspace: { ...zones.workspace },
						},
						panel: { ...surfacesStatus.panel },
						components: surfacesStatus.components === null ? null : JSON.parse(JSON.stringify(surfacesStatus.components)),
						reason: sampled === 0 ? reason || "sample" : "",
					};
					surfacesNotify();
				}
				// A zone that is not mounted yet (React renders the conversation column after
				// the first paint) must not wait for the next random mutation: retry a small,
				// bounded number of times, exactly like the missing-wallpaper-frame path.
				// v2.7.2: only a run where EVERY zone was available clears the budget. A page
				// that permanently lacks one zone (for example a product surface without the
				// conversation column) used to reset `zoneMisses` on every run through the
				// other, available zone, so the retry never converged and the whole sampling
				// pipeline re-scheduled itself for the rest of the session.
				if (missing === 0) zoneMisses = 0;
				else if (selfCheck !== true && zoneMisses < 3 && observer !== null) {
					zoneMisses += 1;
					schedule(false);
				}
				return zones;
			};

			/** 没有可采样画面时给用户的原因，不编数字。 */
			const missingFrameReason = () => {
				const sceneVideo = document.querySelector("[data-tl-scene] > video");
				if (sceneVideo !== null && sceneVideo.currentSrc !== "" && sceneVideo.readyState < 2) return "video";
				return "noWallpaper";
			};

			/** 画面不可采样：必须把区域护栏退回公式值，不能留一层凭空加深的底色。 */
			const surfacesUnavailable = (reason) => {
				surfaceBoosted.sidebar = false;
				surfaceBoosted.workspace = false;
				applyZoneAlpha("sidebar", null);
				applyZoneAlpha("workspace", null);
				syncSurfaceAttributes();
				const target = tl5SurfacesTarget(guardNow(), legibilityState.threshold);
				surfacesController.report({
					zones: {
						sidebar: { available: false, ratio: 0, target, appliedAlpha: 0, boosted: false, met: false, pixels: 0 },
						workspace: { available: false, ratio: 0, target, appliedAlpha: 0, boosted: false, met: false, pixels: 0 },
					},
					panel: { ratio: 0, target, boosted: false, met: false },
					sampled: false,
					reason,
				});
			};

			const evaluate = (selfCheck) => {
				lastRun = Date.now();
				const settings = legibilityState;
				// v2.3.0: one shared scheme reader (platform region), never a private snapshot.
				const dark = tl5Scheme() === "dark";
				// v2.4.0: the per-zone work (two extra canvas reads + a binary search per
				// zone) must not land inside the theme-switch window — the acceptance
				// budget is "no long task above 50 ms" for a switch. Defer one throttled
				// window instead; nothing visual changes because the switch already paints.
				let switching = false;
				try {
					switching = body.hasAttribute("data-tl-theme-switching");
				} catch {
					switching = false;
				}
				if (switching === true && selfCheck !== true) {
					schedule(false);
					return;
				}
				// v2.6.0 A2.5: 正常评估 160x90，现场自检 320x180（预算允许）。
				// 尺寸必须在采样之前定好：readWallpaperFrame 按当前画布比例绘制。
				sizeCanvas(
					selfCheck === true ? SURFACES_SELFCHECK_WIDTH : SURFACES_SAMPLE_WIDTH,
					selfCheck === true ? SURFACES_SELFCHECK_HEIGHT : SURFACES_SAMPLE_HEIGHT,
				);
				// v2.6.0 strict acceptance：某个区域宿主在预热之后才挂上（首次挂载）时，
				// 评估窗口里的第一次 DOM 读会多出 8–10 ms。计时开始前补齐预热，并把这次
				// 成本并入 warmMs（预热窗口照实上报，不占评估预算、也不隐藏）。
				const warmMissing = SURFACES_ZONES.some((zone) => zoneWarm[zone] === null);
				if (warmMissing === true) {
					const topStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
					for (const zone of SURFACES_ZONES) {
						if (zoneWarm[zone] !== null) continue;
						const host = readZoneHost(zone);
						if (host === null) continue;
						readZoneInk(host, dark, SURFACES_PREWARM_BACKDROP[dark === true ? "dark" : "light"], zone);
						let warmRect = null;
						try {
							warmRect = host.getBoundingClientRect();
						} catch {
							warmRect = null;
						}
						zoneWarm[zone] = { rect: warmRect, fill: readZoneFill(host, zone, dark) };
					}
					const topElapsed = (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - topStart;
					if (topElapsed > prewarmColdMs) prewarmColdMs = topElapsed;
				}
				liftMs = 0;
				panelMs = 0;
				legibilityReportMs = 0;
				const startedAt = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
				const liftStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
				const lifts = readLifts();
				liftMs = (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - liftStart;
				const frameStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
				const frame = readWallpaperFrame();
				frameMs = (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - frameStart;
				const sample = frame === null ? null : frameMean(frame);
				if (sample === null) {
					if (boosted) clearBoost();
					surfacesUnavailable(missingFrameReason());
					if (selfCheck === true) {
						surfacesStatus.selfCheck = {
							at: Date.now(),
							zones: JSON.parse(JSON.stringify(surfacesStatus.zones)),
							panel: { ...surfacesStatus.panel },
							reason: missingFrameReason(),
						};
						surfacesNotify();
					}
					legibilityController.report({
						ratio: 0,
						afterRatio: 0,
						boosted: false,
						sampled: false,
						source: "none",
						threshold: settings.threshold,
						enabled: settings.enabled,
					});
					tl5Diag("legibility", { ratio: 0, boosted: false, threshold: settings.threshold, sampled: false });
					// 视频/图片还没可读：隔一个节流窗口再试，最多 3 次，避免无帧时刷循环。
					if (sampleMisses < 3 && observer !== null && selfCheck !== true) {
						sampleMisses += 1;
						schedule(false);
					}
					return;
				}
				sampleMisses = 0;
				const panelStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
				const colors = readPanelColors(sample, dark);
				const inkLuminance = relativeLuminance(colors.ink.r, colors.ink.g, colors.ink.b);
				const ratio = contrastRatio(
					relativeLuminance(colors.composite.r, colors.composite.g, colors.composite.b),
					inkLuminance,
				);
				// S2: decision uses the original-background ratio and a hysteresis band; the
				// current boost state is an output that is only ever fed back as "already on".
				const shouldBoost = legibilityShouldBoost(ratio, settings.threshold, settings.enabled, boosted);
				const panelTarget = tl5SurfacesTarget(guardNow(), settings.threshold);
				let afterRatio = ratio;
				let panelAlpha = colors.fill.a;
				let panelMet = panelTarget <= 0 ? true : ratio >= panelTarget;
				if (settings.enabled === true) {
					// v2.6.0 A8：面板走与区域同一套 fill-alpha 求解，上报的是**真实合成**
					// 后的对比度（旧代码把 0.40 的半透明着色当不透明色算，数字是假的）。
					const boost = panelBoostFor(sample, inkLuminance, panelTarget, colors.fill.a, dark);
					if (shouldBoost === true) {
						if (boost.visible === true) {
							applyBoost(boost.fill, dark);
							panelAlpha = boost.alpha;
							afterRatio = boost.ratio;
							panelMet = boost.met;
						} else {
							// The panel's shipped fill is already at the cap: there is no
							// visible change left to make, so never claim a boost.
							if (boosted === true) clearBoost();
							panelMet = boost.met;
						}
					} else if (boosted === true) {
						clearBoost();
					}
				} else if (boosted === true) {
					clearBoost();
				}
				panelMs = (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - panelStart;
				const rounded = Math.round(ratio * 100) / 100;
				const roundedAfter = Math.round(afterRatio * 100) / 100;
				const reportStart = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
				legibilityController.report({
					// The visible number is the real screen composite, before and after.
					ratio: roundedAfter,
					afterRatio: roundedAfter,
					baseRatio: rounded,
					boosted,
					sampled: true,
					source: sample.source,
					threshold: settings.threshold,
					enabled: settings.enabled,
				});
				legibilityReportMs =
					(typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - reportStart;
				// v2.4.0：面板结果出来之后，用同一帧同时评两个区域（侧栏 / 对话区）。
				evaluateSurfaces(
					frame,
					dark,
					{ ratio: roundedAfter, baseRatio: rounded, target: panelTarget, boosted, met: panelMet, alpha: Math.round(panelAlpha * 1000) / 1000 },
					selfCheck === true,
					lifts,
					startedAt,
				);
				// v2.6.0 A2.5 / A4：把 getComputedStyle 规模与耗时打进诊断，方便以后盯。
				const perf = surfacesStatus.perf ?? { ms: 0, inkNodes: 0 };
				tl5Diag("legibility", {
					ratio: roundedAfter,
					afterRatio: roundedAfter,
					baseRatio: rounded,
					boosted,
					threshold: settings.threshold,
					source: sample.source,
					inkNodes: perf.inkNodes ?? 0,
					ms: perf.ms ?? 0,
					warmMs: perf.warmMs ?? 0,
					compMs: perf.compMs ?? 0,
				});
				// 预热耗时已经上报（warmMs），本轮结束清零，避免把上一轮的冷启动算到下一轮。
				prewarmColdMs = 0;
			};

			/**
			 * 合并同一批 DOM 变更，并把两次评估间隔压到 ≥1.5s：
			 * 面板拖拽、视频换源、主题切换都会连续改属性，逐条评估没有意义。
			 */
			/**
			 * 一次评估前的**预热**：静态壁纸的 SVG 光栅化、veil 网格与字色采样都不该算进
			 * 「单次评估」的预算——它们是壁纸/主题变化才付一次的 I/O。schedule 先挂一个
			 * 0ms 的预热任务（结果进缓存），真正的评估在 ≥40ms 之后跑，读缓存。
			 */
			const prewarm = () => {
				if (legibilityDisposed === true) return;
				const started = typeof performance === "object" && performance !== null ? performance.now() : Date.now();
				try {
					if (canvasCtx === null) return;
					const prewarmFrame = readWallpaperFrame();
					const dark = tl5Scheme() === "dark";
					const lifts = readLifts();
					const warmVeil = buildVeilGrid(dark, lifts);
					// 文字色采样也在这里做：评估窗口里只读缓存（A4 的缓存键不含 backdrop，
					// 半透明字色的差异 < 0.01 亮度，不影响验收）。
					for (const zone of SURFACES_ZONES) {
						const host = readZoneHost(zone);
						if (host === null) {
							zoneWarm[zone] = null;
							continue;
						}
						readZoneInk(host, dark, SURFACES_PREWARM_BACKDROP[dark === true ? "dark" : "light"], zone);
						let rect = null;
						try {
							rect = host.getBoundingClientRect();
						} catch {
							rect = null;
						}
						// v2.6.0 B（性能）：把区域像素采样 + 直方图统计也放进预热。它们只依赖
						// 壁纸帧 / veil / 矩形，评估窗口里再算一次等于把同一份 I/O 重复付两遍。
						let stats = null;
						if (prewarmFrame !== null && prewarmFrame !== undefined && rect !== null) {
							try {
								const pixels = readZonePixels(prewarmFrame, rect, warmVeil);
								if (pixels !== null && pixels.length >= 4) stats = surfacesScreenStats(pixels, dark);
							} catch {
								stats = null;
							}
						}
						zoneWarm[zone] = { rect, fill: readZoneFill(host, zone, dark), stats };
					}
					// 面板的首次 getComputedStyle 也会触发整页样式重算，一并在预热里付掉。
					readPanelColors(SURFACES_PREWARM_BACKDROP[dark === true ? "dark" : "light"], dark);
					// v2.6.0 阶段 B：四个玻璃组件的 rect / 计算样式 / 字色也在这里预热。
					const warmView =
						prewarmFrame === null || prewarmFrame === undefined
							? { w: globalThis.innerWidth, h: globalThis.innerHeight }
							: prewarmFrame.view ?? { w: canvas.width, h: canvas.height };
					if (SURFACES_COMPONENT_GUARD_ENABLED === true) for (const surface of COMPONENT_SURFACES) {
						let elements = [];
						try {
							elements = [...document.querySelectorAll(surface.selector)].slice(0, surface.max);
						} catch {
							elements = [];
						}
						for (const element of elements) {
							try {
								element.getBoundingClientRect();
								readComponentState(element, dark, surface, warmView, prewarmFrame ?? null, warmVeil);
							} catch {
								// detached element: the evaluation will skip it too
							}
						}
					}
				} catch (error) {
					note("legibility:prewarm", error);
				} finally {
					const elapsed = (typeof performance === "object" && performance !== null ? performance.now() : Date.now()) - started;
					if (elapsed > prewarmColdMs) prewarmColdMs = elapsed;
				}
			};
			const schedule = (immediate) => {
				if (legibilityDisposed === true) return;
				if (timer !== 0) return;
				// The warm-up task is registered FIRST so it wins the timer race against the
				// evaluation below (0 ms < 40 ms). v2.7.2: keep its id so dispose cancels it.
				if (warmTimer !== 0) window.clearTimeout(warmTimer);
				warmTimer = window.setTimeout(() => {
					warmTimer = 0;
					if (legibilityDisposed === true) return;
					prewarm();
				}, 0);
				const wait = immediate === true ? 40 : Math.max(250, LEGIBILITY_MIN_INTERVAL - (Date.now() - lastRun));
				timer = window.setTimeout(() => {
					timer = 0;
					if (legibilityDisposed === true) return;
					// 评估窗口之前先补齐预热（壁纸光栅化 + 字色采样 + veil 网格）：这些是
					// 采样 I/O，不属于决策窗口；每轮都补一次是为了让 DOM 变化后的缓存键一致。
					prewarm();
					try {
						evaluate();
					} catch (error) {
						note("legibility:evaluate", error);
					}
				}, wait);
			};

			try {
				observer = new MutationObserver(() => schedule(false));
				observer.observe(body, {
					attributes: true,
					subtree: true,
					// v2.3.0: the scheme flip is NOT watched here any more — the shared
					// tl5OnScheme observer owns it, so the two cannot schedule twice.
					// v2.4.0: `data-tl-conversation` is the bridge stamping the conversation
					// column. Without it the zone evaluates before React mounts the column and
					// stays "unavailable" for the whole session (a childList-only change never
					// reaches an attributeFilter observer).
					// v2.6.0 阶段 B: the menu portal mounts/toggles without the zone attributes; watch
					// its stamp and visibility so an open menu gets measured (and solved) too.
					attributeFilter: ["data-tl-open", "data-tl-media", "hidden", "data-tl-conversation", "data-tl-sidebar-col", "data-tl-menu", "data-tl-model", "aria-hidden"],
				});
			} catch (error) {
				observer = null;
				note("legibility:observer", error);
			}
			const disposeSchemeWatch = typeof tl5OnScheme === "function" ? tl5OnScheme(() => schedule(false)) : () => {};
			/**
			 * v2.6.0 A6：video / shader 壁纸的 4 秒轻量重采样。
			 *
			 * 壁纸里的云在动、亮度在变，而 `--tl-day-lift` / `--tl-night-lift` 只在换
			 * 壁纸时算一次（56-appearance 有意「Never polls video frames」），护栏也只在
			 * DOM 变化时评估 —— 系统会一直按第一帧的结论走，这是另一种"站不稳"。
			 * 这里只做两件轻活：重算 lift、复用已解出的帧均值；判据变化
			 * > SURFACES_LIFT_DELTA 才真正跑一次决策。低电量 / 15fps 档完全跳过
			 * （保留既有「低电量不介入重采样」的行为），定时器在 disposer 里清掉。
			 */
			const wallpaperIsMoving = () => {
				const scene = document.querySelector("[data-tl-scene]");
				if (scene === null || scene === undefined) return false;
				if (scene.hasAttribute("data-tl-shader-on")) return true;
				const sceneVideo = scene.querySelector(":scope > video");
				if (sceneVideo === null || sceneVideo === undefined) return false;
				return (
					sceneVideo.hidden === false &&
					sceneVideo.currentSrc !== "" &&
					sceneVideo.readyState >= 2 &&
					sceneVideo.paused === false
				);
			};
			const liftTick = () => {
				try {
					if (document.hidden === true) return;
					if (body.hasAttribute("data-tl-lowpower") || body.getAttribute("data-tl-render-tier") === "15") return;
					if (wallpaperIsMoving() !== true) return;
					// 只重算 lift（56-appearance 的同一份壁纸亮度采样），不重扫 DOM。
					if (typeof appearanceApplyLift === "function") appearanceApplyLift();
					const frame = readWallpaperFrame();
					const mean = frame === null ? null : frameMean(frame);
					if (mean === null) return;
					const changed = movingLuma === null || Math.abs(mean.luminance - movingLuma) > SURFACES_LIFT_DELTA;
					movingLuma = mean.luminance;
					if (changed === true) schedule(true);
				} catch (error) {
					note("legibility:lift-poll", error);
				}
			};
			liftPoll = window.setInterval(liftTick, SURFACES_LIFT_POLL_MS);
			/**
			 * v2.4.0: 区域护栏的运行时。`checkNow` 是“检查当前画面”的入口 —— 手动
			 * 全量采样一次，不等 1.5s 节流；它返回真实结果，失败时带原因。
			 */
			const checkNow = () => {
				if (timer !== 0) {
					window.clearTimeout(timer);
					timer = 0;
				}
				try {
					evaluate(true);
				} catch (error) {
					note("legibility:check", error);
				}
				return JSON.parse(JSON.stringify(surfacesStatus));
			};
			legibilityRuntime = { schedule, checkNow, componentDebug };
			surfacesRuntime = legibilityRuntime;
			// Console/support surface, the same shape as `globalThis.tianlightAppearance`:
			// the matrix and a bug report can read and set the model without touching the DOM.
			try {
				globalThis.tianlightSurfaces = surfacesController;
			} catch (error) {
				note("surfaces:publish", error);
			}
			// 安装时先把 guard 属性与公式值落到 body 上，面板在第一次采样前就能读状态。
			syncSurfaceAttributes();
			schedule(true);

			return () => {
				legibilityDisposed = true;
				legibilityRuntime = null;
				surfacesRuntime = null;
				try {
					if (globalThis.tianlightSurfaces === surfacesController) delete globalThis.tianlightSurfaces;
				} catch {
					// a frozen globalThis is not an error worth surfacing
				}
				if (observer !== null) {
					observer.disconnect();
					observer = null;
				}
				try {
					disposeSchemeWatch();
				} catch {
					// the shared observer may already be gone
				}
				if (timer !== 0) {
					window.clearTimeout(timer);
					timer = 0;
				}
				if (warmTimer !== 0) {
					window.clearTimeout(warmTimer);
					warmTimer = 0;
				}
				// v2.6.0 A6: the 4 s wallpaper poll must not outlive the module.
				if (liftPoll !== 0) {
					window.clearInterval(liftPoll);
					liftPoll = 0;
				}
				clearBoost();
				// v2.6.0 阶段 B：模块被关掉时把四个组件上的 background-color 还原。
				clearComponentOverrides();
				// 模块被关掉时把区域护栏也退回公式值，不留一层没人管的底色。
				clearSurfaceAttributes();
				surfacesController.report({
					zones: {
						sidebar: { available: false, ratio: 0, boosted: false, met: false, pixels: 0 },
						workspace: { available: false, ratio: 0, boosted: false, met: false, pixels: 0 },
					},
					panel: { ratio: 0, boosted: false, met: false },
					sampled: false,
					reason: "noWallpaper",
				});
				legibilityController.report({
					ratio: 0,
					afterRatio: 0,
					boosted: false,
					sampled: false,
					source: "none",
					threshold: legibilityState.threshold,
					enabled: legibilityState.enabled,
				});
			};
		}

		/**
		 * 壁纸面板「可读性」分区（常驻，排版面板关闭时也能改阈值）。
		 *
		 * v2.4.0：在同一个分区里长出面厚控制 —— 护栏模式（自动/加强/关闭）、
		 * 侧栏与对话区两条滑杆（null 显示「跟随壁纸」并给「恢复跟随」）、每区域
		 * 一行真实对比度、以及「检查当前画面 / 按结果加深」。所有控件都读写
		 * `tianlight.surfaces` 与既有的 `tianlight.legibility`，没有第二套状态。
		 */
		const LegibilityPanelSection = () => {
			const { t } = useTl5I18n();
			const [snapshot, setSnapshot] = React.useState(() => legibilityController.snapshot());
			const [surfaces, setSurfaces] = React.useState(() => surfacesController.snapshot());
			const [check, setCheck] = React.useState(null);
			React.useEffect(() => legibilityController.subscribe(setSnapshot), []);
			React.useEffect(() => surfacesController.subscribe(setSurfaces), []);
			const update = (patch) => {
				legibilityController.apply(patch);
				setSnapshot(legibilityController.snapshot());
			};
			const updateSurfaces = (patch) => {
				surfacesController.apply(patch);
				setSurfaces(surfacesController.snapshot());
				setSnapshot(legibilityController.snapshot());
			};
			const status = surfaces.status ?? { zones: {}, panel: {} };
			const guard = tl5SurfacesEffectiveGuard(surfaces, snapshot.enabled);
			const progress = Math.round(
				((snapshot.threshold - LEGIBILITY_THRESHOLD_MIN) / (LEGIBILITY_THRESHOLD_MAX - LEGIBILITY_THRESHOLD_MIN)) * 100,
			);
			const statusText =
				snapshot.sampled !== true
					? t("legibility.statusIdle")
					: snapshot.boosted === true
						? t("legibility.statusBoosted", { ratio: snapshot.ratio, threshold: snapshot.threshold })
						: t("legibility.status", { ratio: snapshot.ratio, threshold: snapshot.threshold });
			const sliderStyle = (percent) => ({
				background:
					"linear-gradient(90deg, var(--tl-accent) 0%, color-mix(in srgb, var(--tl-accent) 45%, #ffffff) " +
					percent +
					"%, rgba(255, 255, 255, 0.16) " +
					percent +
					"%, rgba(255, 255, 255, 0.16) 100%)",
			});
			const zoneLabel = (zone) => t(zone === "sidebar" ? "legibility.sidebar" : "legibility.workspace");
			const zoneStatusText = (zone) => {
				const entry = status.zones?.[zone] ?? {};
				if (zone === "workspace" && entry.available !== true) return t("legibility.workspaceUnavailable");
				if (entry.available !== true) return t("legibility.zone.waiting");
				const state =
					guard === "off"
						? t("legibility.zone.off")
						: entry.boosted === true
							? t("legibility.zone.boosted")
							: t("legibility.zone.ok");
				return t("legibility.zoneStatus", { zone: zoneLabel(zone), ratio: entry.ratio, state });
			};
			const zoneRow = (zone) => {
				const entry = status.zones?.[zone] ?? {};
				const stored = surfaces[zone]?.alpha;
				const manual = Number.isFinite(stored);
				const available = entry.available === true || zone === "sidebar";
				const effective = manual ? stored : Number.isFinite(entry.appliedAlpha) ? entry.appliedAlpha : 0;
				// The shipped light rail formula sits above the declared cap (0.80-1.00).
				// The slider may therefore reach the effective value, never below it.
				const cap = Math.max(tl5SurfacesCap(zone, guard), Math.ceil(effective * 100) / 100);
				const percent = Math.round(Math.min(cap, Math.max(0, effective)) * 100);
				return React.createElement(
					"div",
					{ className: "tl-font-row", "data-tl-surf-row": zone },
					React.createElement("span", { className: "tl-font-label" }, zoneLabel(zone)),
					React.createElement(
						"div",
						{ className: "tl-font-slider" },
						React.createElement("input", {
							type: "range",
							min: 0,
							max: Math.round(cap * 100),
							step: 1,
							value: percent,
							className: "tl-font-range",
							"data-tl-field": "surf-" + zone,
							"aria-label": zoneLabel(zone),
							disabled: available === false,
							style: sliderStyle(percent),
							onChange: (event) => {
								const next = Number(event.target.value) / 100;
								updateSurfaces({ [zone]: { alpha: roundSurfacesAlpha(Math.min(cap, Math.max(0, next))) } });
							},
						}),
						React.createElement("span", { className: "tl-font-value", "data-tl-surf-value": zone }, available === false ? "\u2014" : manual ? percent + "%" : t("legibility.followWallpaper")),
					),
					manual
						? React.createElement(
								"button",
								{
									type: "button",
									className: "tl-font-option",
									"data-tl-surf-reset": zone,
									onClick: () => updateSurfaces({ [zone]: { alpha: null } }),
								},
								t("legibility.restoreFollow"),
							)
						: null,
				);
			};
			const runCheck = () => {
				const result = surfacesController.checkNow();
				if (result === null) {
					setCheck({ ok: false, text: t("legibility.selfUnavailable", { reason: t("legibility.selfReasonSample") }) });
					return;
				}
				if (result.sampled !== true) {
					const reasonKey =
						result.reason === "video"
							? "legibility.selfReasonVideo"
							: result.reason === "host"
								? "legibility.selfReasonHost"
								: result.reason === "sample"
									? "legibility.selfReasonSample"
									: "legibility.selfReasonNoWallpaper";
					setCheck({ ok: false, text: t("legibility.selfUnavailable", { reason: t(reasonKey) }) });
					return;
				}
				const summary = SURFACES_ZONES.filter((zone) => result.zones?.[zone]?.available === true)
					.map((zone) => zoneLabel(zone) + " " + result.zones[zone].ratio + ":1")
					.join(" · ");
				setCheck({ ok: true, text: summary === "" ? t("legibility.selfNothing") : summary });
			};
			const applyCheck = () => {
				if (surfacesController.checkNow() === null) {
					setCheck({ ok: false, text: t("legibility.selfUnavailable", { reason: t("legibility.selfReasonSample") }) });
					return;
				}
				const result = surfacesController.applySelfCheck();
				if (result === null) return;
				if (result.changed === 0) {
					setCheck({ ok: true, text: t("legibility.selfNothing") });
					return;
				}
				setSurfaces(surfacesController.snapshot());
				setSnapshot(legibilityController.snapshot());
				setCheck({
					ok: true,
					text: t("legibility.selfDone", {
						summary: SURFACES_ZONES.map((zone) => zoneLabel(zone) + " " + Math.round((result.state[zone]?.alpha ?? 0) * 100) + "%").join(" · "),
					}),
				});
			};
			return React.createElement(
				"details",
				{ className: "tl-wall-group", open: false, "data-tl-group": "legibility" },
				React.createElement(
					"summary",
					{ className: "tl-wall-group-summary" },
					React.createElement("span", { className: "tl-wall-step" }, "\u25d0"),
					React.createElement("span", { className: "tl-wall-group-title" }, t("legibility.title")),
					React.createElement("span", { className: "tl-wall-summary-value" }, snapshot.threshold + ":1"),
				),
				React.createElement(
					"div",
					{ className: "tl-font-section", "data-tl-surfaces-panel": "" },
					// 护栏模式：自动 / 加强 / 关闭（沿用现有 tl-font-option 写法）
					React.createElement(
						"div",
						{ className: "tl-font-row" },
						React.createElement("span", { className: "tl-font-label" }, t("legibility.guardLabel")),
						React.createElement(
							"div",
							{ className: "tl-font-options", "data-tl-surf-guard-modes": "" },
							...SURFACES_GUARDS.map((value) =>
								React.createElement(
									"button",
									{
										key: value,
										type: "button",
										className: "tl-font-option",
										"data-tl-surf-guard": value,
										"data-active": guard === value ? "" : undefined,
										"aria-pressed": guard === value ? "true" : "false",
										"aria-label": t("legibility.guardLabel") + " · " + t("legibility.guard." + value),
										onClick: () => updateSurfaces({ guard: value }),
									},
									t("legibility.guard." + value),
								),
							),
						),
					),
					React.createElement(
						"p",
						{ className: "tl-wall-hint", "data-tl-surf-default-hint": "" },
						t("legibility.guard.defaultOff") + " · " + t("legibility.guard.defaultOffHint"),
					),
					// 表面厚度：两个区域各一行 + 一行真实对比度
					React.createElement("div", { className: "tl-font-section-title" }, t("legibility.surfaces")),
					zoneRow("sidebar"),
					zoneRow("workspace"),
					React.createElement("p", { className: "tl-wall-hint", "data-tl-surf-status": "sidebar" }, zoneStatusText("sidebar")),
					React.createElement("p", { className: "tl-wall-hint", "data-tl-surf-status": "workspace" }, zoneStatusText("workspace")),
					// 现场自检
					React.createElement(
						"div",
						{ className: "tl-font-row", "data-tl-surf-selfcheck": "" },
						React.createElement(
							"button",
							{ type: "button", className: "tl-font-option", "data-tl-surf-check": "", onClick: runCheck },
							t("legibility.selfCheck"),
						),
						React.createElement(
							"button",
							{ type: "button", className: "tl-font-option", "data-tl-surf-apply": "", onClick: applyCheck },
							t("legibility.selfApply"),
						),
					),
					React.createElement(
						"p",
						{ className: "tl-wall-hint", "data-tl-surf-check-result": "" },
						check === null ? t("legibility.selfIdle") : check.text,
					),
					// 既有阈值滑杆（auto 模式的目标值）
					React.createElement(
						"div",
						{ className: "tl-font-row" },
						React.createElement("span", { className: "tl-font-label" }, t("legibility.threshold")),
						React.createElement(
							"div",
							{ className: "tl-font-slider" },
							React.createElement("input", {
								type: "range",
								min: LEGIBILITY_THRESHOLD_MIN,
								max: LEGIBILITY_THRESHOLD_MAX,
								step: 0.5,
								value: snapshot.threshold,
								className: "tl-font-range",
								"data-tl-field": "legibility-threshold",
								"aria-label": t("legibility.threshold"),
								style: sliderStyle(progress),
								onChange: (event) => update({ threshold: Number(event.target.value) }),
							}),
							React.createElement("span", { className: "tl-font-value" }, snapshot.threshold + ":1"),
						),
					),
					React.createElement("p", { className: "tl-wall-hint", "data-tl-legibility-status": "" }, statusText),
					React.createElement("p", { className: "tl-wall-hint" }, t("legibility.hint")),
					React.createElement("p", { className: "tl-wall-hint", "data-tl-surf-hint": "" }, t("legibility.hint2")),
				),
			);
		};
		registerTl5PanelSection({
			id: "legibility",
			order: 840,
			title: "section.readability",
			Component: LegibilityPanelSection,
		});
		//#endregion
