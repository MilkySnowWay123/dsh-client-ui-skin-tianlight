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
		const LEGIBILITY_DEFAULTS = { enabled: true, threshold: 4.5, boost: 0.12 };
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

		registerTl5Strings({
			zh: {
				"legibility.title": "可读性",
				"legibility.guard": "对比度不足时提亮面板",
				"legibility.threshold": "对比度阈值",
				"legibility.status": "对比度 {ratio}:1 · 阈值 {threshold}:1",
				"legibility.statusBoosted": "对比度 {ratio}:1 · 已提亮面板",
				"legibility.statusIdle": "未采样到壁纸画面，暂不介入",
				"legibility.hint": "只调整面板底色与文字阴影，不改变壁纸本身的观感。",
				// v2.5.0 可读性表面（tianlight.surfaces v1）
				"section.readability": "可读性",
				"legibility.surfaces": "表面厚度",
				"legibility.sidebar": "侧栏",
				"legibility.workspace": "对话区",
				"legibility.followWallpaper": "跟随壁纸",
				"legibility.restoreFollow": "恢复跟随",
				"legibility.guardLabel": "护栏",
				"legibility.guard.auto": "自动",
				"legibility.guard.strong": "加强",
				"legibility.guard.off": "关闭",
				"legibility.zoneStatus": "{zone} {ratio}:1 · {state}",
				"legibility.zone.ok": "达标",
				"legibility.zone.boosted": "已加深",
				"legibility.zone.off": "护栏关闭",
				"legibility.zone.waiting": "等待采样",
				"legibility.workspaceUnavailable": "此版本 DSH 未提供对话区宿主，暂不可调",
				"legibility.hint2": "只改变文字底下的底色，不加第二层模糊；壁纸本身不动。",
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
				"legibility.status": "Contrast {ratio}:1 · threshold {threshold}:1",
				"legibility.statusBoosted": "Contrast {ratio}:1 · panel brightened",
				"legibility.statusIdle": "No wallpaper frame sampled yet — guard idle",
				"legibility.hint": "Only the panel fill and text shadow change; the wallpaper itself is untouched.",
				// v2.5.0 legibility surfaces (tianlight.surfaces v1)
				"section.readability": "Readability",
				"legibility.surfaces": "Surface depth",
				"legibility.sidebar": "Sidebar",
				"legibility.workspace": "Conversation",
				"legibility.followWallpaper": "Follow wallpaper",
				"legibility.restoreFollow": "Restore follow",
				"legibility.guardLabel": "Guard",
				"legibility.guard.auto": "Auto",
				"legibility.guard.strong": "Strong",
				"legibility.guard.off": "Off",
				"legibility.zoneStatus": "{zone} {ratio}:1 · {state}",
				"legibility.zone.ok": "passes",
				"legibility.zone.boosted": "deepened",
				"legibility.zone.off": "guard off",
				"legibility.zone.waiting": "waiting for a sample",
				"legibility.workspaceUnavailable": "This DSH build exposes no conversation host",
				"legibility.hint2": "Only the fill behind text changes; no second blur layer, and the wallpaper is untouched.",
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
	--tl-wall-tint: var(--tl-legibility-solid) !important;
	--tl-panel-fill: var(--tl-legibility-solid) !important;
	background-color: var(--tl-legibility-solid) !important;
	text-shadow: var(--tl-legibility-shadow);
}
body[data-dsh-tianlight][data-tl-legibility="boost"]:not([data-tl-lowpower]):not([data-tl-render-tier="15"]) :is([data-tl-wall], [data-tl-font-panel])::before {
	-webkit-backdrop-filter: blur(max(var(--tl-glass-blur-live, 16px), 28px)) saturate(var(--tl-glass-sat-live, 1.6)) brightness(var(--tl-glass-bright-live, 1)) contrast(var(--tl-glass-contrast-live, 1.04));
	backdrop-filter: blur(max(var(--tl-glass-blur-live, 16px), 28px)) saturate(var(--tl-glass-sat-live, 1.6)) brightness(var(--tl-glass-bright-live, 1)) contrast(var(--tl-glass-contrast-live, 1.04));
}
`);

		/**
		 * v2.5.0 可读性表面：只画「文字底下那一层底色」。
		 *
		 * 侧栏沿用 `--tl-sidebar-fill`（= `--tl-surf-sidebar-fill`），这里只补对话区；
		 * 两处的 alpha 都由 `tianlight.surfaces` 决定，护栏只会**抬高**它。没有
		 * backdrop-filter / filter / transform，所以低电量与 15fps 档位下行为不变。
		 */
		registerTl5Css(String.raw`
/* ---- v2.5.0 legibility surfaces: the conversation column's text underlay ---- */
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
		 * v2.5.0 可读性表面（legibility surfaces）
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
			snapshot: () => ({ ...JSON.parse(JSON.stringify(surfacesState)), status: JSON.parse(JSON.stringify(surfacesStatus)) }),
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
				// v2.5.0: 面板既有的「开关」与新的「护栏模式」必须是同一个决定：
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
				if (status.sampled !== undefined) surfacesStatus.sampled = status.sampled === true;
				if (typeof status.reason === "string") surfacesStatus.reason = status.reason;
				surfacesStatus.guard = surfacesState.guard;
				surfacesNotify();
			},
			refresh: () => {
				if (surfacesRuntime !== null) surfacesRuntime.schedule(true);
			},
			/** 现场自检：立刻全量采样三处（不等 1.5s 节流），返回真实结果。 */
			checkNow: () => (surfacesRuntime === null ? null : surfacesRuntime.checkNow()),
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
		 * 纯决策（tools/test.mjs 直接调）：一个区域这一轮该不该加深、加到多少。
		 *
		 * 输入：{ zone, guard, threshold, dark, userAlpha, baseAlpha, fill, sample,
		 *         inkLuminance, boosted, cap }
		 * 输出：{ available, target, cap, appliedAlpha, overridden, boosted, ratio,
		 *         requiredAlpha, met }
		 *   - `appliedAlpha` 是要写进 `--tl-surf-<zone>` 的值；`overridden:false` 表示
		 *     不写（回到公式值）；
		 *   - `ratio` 是**应用后**的真实对比度，状态行直接显示它。
		 */
		function surfacesDecideZone(input) {
			const zone = SURFACES_ZONES.indexOf(input.zone) >= 0 ? input.zone : "sidebar";
			const guard = SURFACES_GUARDS.indexOf(input.guard) >= 0 ? input.guard : "auto";
			const target = tl5SurfacesTarget(guard, input.threshold);
			const declaredCap = Number.isFinite(input.cap) ? Math.min(SURFACES_CEILING, Math.max(0, input.cap)) : tl5SurfacesCap(zone, guard);
			const fill = input.fill ?? { r: 255, g: 255, b: 255 };
			const sample = input.sample ?? { r: 0, g: 0, b: 0 };
			const ink = Number.isFinite(input.inkLuminance) ? input.inkLuminance : 0;
			const baseAlpha = Math.min(1, Math.max(0, Number.isFinite(input.baseAlpha) ? input.baseAlpha : 0));
			// The shipped light rail already sits above the cap (0.80-1.00). The cap is a
			// ceiling for what the GUARD may write, not a mandate to lighten the shipped
			// formula, so it can never fall below the formula value.
			const cap = Math.max(declaredCap, baseAlpha);
			const userAlpha = Number.isFinite(input.userAlpha) ? Math.min(cap, Math.max(0, input.userAlpha)) : null;
			const floor = userAlpha === null ? baseAlpha : Math.max(baseAlpha, userAlpha);
			const ratioAtFloor = surfacesZoneRatio(fill, sample, ink, floor);
			const boosted = input.boosted === true;
			// v2.5.0: the AUTOMATIC guard is the dark theme's counterpart of 夜雾 — it only
			// intervenes where that fog is already saturated (a bright wallpaper in the dark
			// theme, i.e. the issue #2 case). The light theme's 晨雾 already does this job and
			// the shipped light look must stay pixel-identical, so `auto` never deepens it.
			// `strong` is an explicit user choice and applies in both themes.
			const autoEligible = input.autoEligible !== false;
			// 与既有 legibilityShouldBoost 同一口径的滞回：只有明确高过阈值才退出。
			const shouldBoost =
				guard !== "off" &&
				target > 0 &&
				autoEligible === true &&
				(boosted ? ratioAtFloor < target + SURFACES_HYSTERESIS : ratioAtFloor < target);
			const solved = shouldBoost
				? surfacesSolveAlpha(fill, sample, ink, target, floor, cap)
				: { alpha: floor, ratio: ratioAtFloor, met: ratioAtFloor >= target };
			const appliedAlpha = shouldBoost ? solved.alpha : floor;
			const overridden = shouldBoost || userAlpha !== null;
			const ratio = shouldBoost ? solved.ratio : ratioAtFloor;
			return {
				available: true,
				zone,
				guard,
				target,
				cap,
				baseAlpha,
				appliedAlpha,
				overridden,
				boosted: shouldBoost,
				ratio: Math.round(ratio * 100) / 100,
				requiredAlpha: roundSurfacesAlpha(solved.alpha),
				met: target <= 0 ? ratioAtFloor > 0 : ratio >= target,
			};
		}

		/**
		 * 壁纸雾已经在「文字底下」做了一层工作：浅色是白雾（`0.10 + 0.34 * day-lift`
		 * 的径向中心），深色是夜雾（`0.30 * night-lift`）。区域护栏必须先把这一层算进去，
		 * 否则会给「已经被雾救回来」的画面再压一层 —— 那就是默认观感被改掉。
		 * 采样是区域背后最不利的簇，所以取雾的中心强度（最有利的一侧）做保守估计：
		 * 宁可少加深，也不要为了一个假数字把浅色×暗壁纸整片洗白。
		 */
		function surfacesFogSample(sample, dark, dayLift, nightLift) {
			const base = sample ?? { r: 0, g: 0, b: 0 };
			const clamp = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
			if (dark === true) {
				const alpha = clamp(0.3 * clamp(nightLift));
				return {
					r: base.r * (1 - alpha) + 4 * alpha,
					g: base.g * (1 - alpha) + 10 * alpha,
					b: base.b * (1 - alpha) + 20 * alpha,
				};
			}
			const alpha = clamp(0.1 + 0.34 * clamp(dayLift));
			return {
				r: base.r * (1 - alpha) + 250 * alpha,
				g: base.g * (1 - alpha) + 252 * alpha,
				b: base.b * (1 - alpha) + 255 * alpha,
			};
		}

		/**
		 * 8% 最亮/最暗簇（与 tools/contrast-probe.mjs 同一口径）：返回区域背后的
		 * 平均色、最亮簇、最暗簇与像素数。像素为空返回 null（空采样）。
		 */
		function surfacesClusterStats(pixels) {
			if (Array.isArray(pixels) === false || pixels.length === 0) return null;
			const measured = pixels.map((pixel) => ({
				r: pixel[0],
				g: pixel[1],
				b: pixel[2],
				luminance: relativeLuminance(pixel[0], pixel[1], pixel[2]),
			}));
			const sorted = measured.slice().sort((left, right) => left.luminance - right.luminance);
			const take = Math.max(1, Math.round(sorted.length * SURFACES_CLUSTER_RATIO));
			const average = (list) => ({
				r: list.reduce((sum, entry) => sum + entry.r, 0) / list.length,
				g: list.reduce((sum, entry) => sum + entry.g, 0) / list.length,
				b: list.reduce((sum, entry) => sum + entry.b, 0) / list.length,
			});
			const mean = average(measured);
			return {
				mean,
				dark: average(sorted.slice(0, take)),
				bright: average(sorted.slice(-take)),
				pixels: measured.length,
				luminance: measured.reduce((sum, entry) => sum + entry.luminance, 0) / measured.length,
			};
		}

		/** 该主题下"文字色"最不利的采样簇：深色主题怕亮处，浅色主题怕暗处。 */
		function surfacesWorstSample(sample, dark) {
			if (sample === null || sample === undefined) return null;
			return dark === true ? sample.bright : sample.dark;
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
			let lastRun = 0;
			let boosted = false;
			// 壁纸刚换源时视频还没解出帧：有限次重试（仍受 ≥1.5s 节流约束），
			// 让默认状态下的 diag 也能拿到真实对比度，而不是永远停在 idle。
			let sampleMisses = 0;
			// v2.5.0: 对话区宿主可能比第一帧晚挂载；同样只重试有限次。
			let zoneMisses = 0;
			// S2: cached original (un-boosted) panel fill per theme. Reading the host's
			// computed background while [data-tl-legibility="boost"] is set returns the
			// boosted solid, which used to feed back into the decision and cause flicker.
			let baseFill = null;
			let baseKey = "";
			const canvas = document.createElement("canvas");
			// v2.5.0: 64x36 而不是 32x18 —— 区域采样要对「侧栏/对话区背后的那一块」
			// 取 8% 簇，32x18 上一块区域只剩十几个像素，簇就没有意义了。
			canvas.width = 64;
			canvas.height = 36;
			let canvasCtx = null;
			try {
				canvasCtx = canvas.getContext("2d", { willReadFrequently: true });
			} catch {
				canvasCtx = null;
			}

			/**
			 * 采样当前壁纸：shader 快照 → 静态图 → 视频帧；拿不到返回 null。
			 * v2.5.0：一次绘制同时供给整幅均值（面板阈值）与区域簇（表面护栏）。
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
				if (target === video && video.readyState < 2) return null;
				let data = null;
				try {
					canvasCtx.drawImage(target, 0, 0, canvas.width, canvas.height);
					data = canvasCtx.getImageData(0, 0, canvas.width, canvas.height).data;
				} catch {
					// 跨域污染或解码未完成：这一轮不介入，等下一次观察
					return null;
				}
				if (data === null || data.length === 0) return null;
				return {
					data,
					source: target === shader ? "shader" : target === still ? "image" : "video",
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
					luminanceSum += relativeLuminance(red, green, blue);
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
			 * 区域矩形背后的像素（画布坐标按视口比例映射）。返回 8% 簇统计，或 null
			 * （区域不可见 / 没有像素）。区域矩形来自 getBoundingClientRect，与
			 * tools/contrast-probe.mjs 的固定矩形不同：这是真实宿主位置。
			 */
			const readZonePixels = (frame, rect) => {
				if (frame === null || rect === null || rect === undefined) return null;
				const width = Math.max(1, Number(globalThis.innerWidth) || canvas.width);
				const height = Math.max(1, Number(globalThis.innerHeight) || canvas.height);
				const left = Math.max(0, rect.left);
				const top = Math.max(0, rect.top);
				const right = Math.min(width, rect.right);
				const bottom = Math.min(height, rect.bottom);
				if (right <= left || bottom <= top) return null;
				const sx = Math.min(canvas.width - 1, Math.floor((left / width) * canvas.width));
				const sy = Math.min(canvas.height - 1, Math.floor((top / height) * canvas.height));
				const sw = Math.max(1, Math.min(canvas.width - sx, Math.round(((right - left) / width) * canvas.width)));
				const sh = Math.max(1, Math.min(canvas.height - sy, Math.round(((bottom - top) / height) * canvas.height)));
				const pixels = [];
				for (let y = sy; y < sy + sh; y += 1) {
					for (let x = sx; x < sx + sw; x += 1) {
						const index = (y * canvas.width + x) * 4;
						pixels.push([frame.data[index], frame.data[index + 1], frame.data[index + 2]]);
					}
				}
				return surfacesClusterStats(pixels);
			};

			const readWallpaperSample = () => {
				const frame = readWallpaperFrame();
				return frame === null ? null : frameMean(frame);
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

			/** 面板实际底色/正文色（底色取原始状态，不受已提亮影响）。 */
			const readPanelColors = (sample, dark) => {
				const host = document.querySelector("[data-tl-wall]") ?? document.querySelector("[data-tl-font-panel]");
				const fallbackFill = dark ? { r: 10, g: 18, b: 32, a: 0.4 } : { r: 250, g: 252, b: 255, a: 0.4 };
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

			const boostFillFor = (sample, dark) => {
				const target = dark ? 8 : 252;
				// A tint, not a replacement: 40% of the way to the theme's contrast
				// colour, capped at alpha 0.40. The stronger backdrop blur above does the
				// rest of the legibility work.
				const amount = dark ? 0.4 : 0.4;
				return {
					r: Math.round(sample.r + (target - sample.r) * amount),
					g: Math.round(sample.g + (target - sample.g) * amount),
					b: Math.round(sample.b + (target - sample.b) * amount),
					a: LEGIBILITY_FILL_ALPHA,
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
			 * v2.5.0 区域护栏：每区域的状态（是否已加深）。它只作为决策的输入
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
			 */
			/** body 上的数值型自定义属性（`--tl-day-lift` / `--tl-night-lift`）。 */
			const readLiftValue = (name) => {
				try {
					const value = Number(globalThis.getComputedStyle(body).getPropertyValue(name));
					return Number.isFinite(value) ? value : 0;
				} catch {
					return 0;
				}
			};
			const readBaseAlpha = (zone, dark) => {
				if (dark === true || zone === "workspace") return 0;
				return 0.8 + 0.2 * Math.min(1, Math.max(0, readLiftValue("--tl-day-lift")));
			};

			const readZoneHost = (zone) => {
				try {
					return document.querySelector(SURFACES_ZONE_SELECTORS[zone]);
				} catch {
					return null;
				}
			};

			/**
			 * 区域文字色：取最不利的那一档，而不是宿主继承色。
			 * 侧栏导航用的是二级/三级字色，比列的继承色更暗；只看继承色会低估需求，
			 * 让护栏「以为达标」而画面仍然读不清（2.5.0 实测：0.40 时模型说 4.5、
			 * 截图只有 3.92）。只取有文字的叶子节点，最多 40 个。
			 */
			const readZoneInkLuminance = (host, dark) => {
				const fallback = dark ? 0.86 : 0.02;
				if (host === null) return fallback;
				const luminances = [];
				const push = (node) => {
					try {
						const parsed = parseCssColor(globalThis.getComputedStyle(node).color);
						if (parsed !== null && parsed.a > 0.05) luminances.push(relativeLuminance(parsed.r, parsed.g, parsed.b));
					} catch {
						// 读不到就跳过这个节点
					}
				};
				push(host);
				try {
					const leaves = [...host.querySelectorAll("a, button, span, div, li, p, label, summary")].filter(
						(node) => node.children.length === 0 && String(node.textContent ?? "").trim().length > 0,
					);
					for (const node of leaves.slice(0, 40)) push(node);
				} catch {
					// querySelector may fail on a detached node
				}
				if (luminances.length === 0) return fallback;
				// 深色主题文字在亮的一侧：最暗的字最危险；浅色主题文字在暗的一侧：最亮的字最危险。
				return dark === true ? Math.min(...luminances) : Math.max(...luminances);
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

			/** 把"已加深"的区域写进 body 属性（空格列表），并同步总雾预算。 */
			const syncSurfaceAttributes = () => {
				const boosting = SURFACES_ZONES.filter((zone) => surfaceBoosted[zone] === true);
				const anyBoost = boosting.length > 0;
				try {
					body.setAttribute("data-tl-surf-guard", guardNow());
					if (anyBoost) body.setAttribute("data-tl-surf-boost", boosting.join(" "));
					else body.removeAttribute("data-tl-surf-boost");
					body.style.setProperty("--tl-surf-fog-scale", anyBoost ? "0.5" : "1");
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
					body.style.removeProperty("--tl-surf-fog-scale");
				} catch {
					// body 被卸载时忽略
				}
			};

			/**
			 * 一区域一轮：采样 → 判定 → 写 alpha / 属性。`report` 收集自检结果。
			 * 任何一步拿不到输入都返回 available:false 与原因，绝不编数字。
			 */
			const evaluateZone = (zone, frame, dark) => {
				const host = readZoneHost(zone);
				if (host === null) return { available: false, reason: "host" };
				let rect = null;
				try {
					rect = host.getBoundingClientRect();
				} catch {
					rect = null;
				}
				const stats = readZonePixels(frame, rect);
				// 一个像素都没有 / 区域是纯色（方差为 0 且像素极少）视为无效采样。
				if (stats === null || stats.pixels < 4) return { available: false, reason: "sample" };
				// 先把壁纸雾算进采样：雾已经在文字底下做过工作，不重复加压。
				const worst = surfacesFogSample(surfacesWorstSample(stats, dark), dark, readLiftValue("--tl-day-lift"), readLiftValue("--tl-night-lift"));
				const decision = surfacesDecideZone({
					zone,
					guard: guardNow(),
					threshold: legibilityState.threshold,
					dark,
					// `auto` only deepens where 夜雾 is already saturated (dark theme × bright
					// wallpaper). `strong` is explicit and works everywhere.
					autoEligible: guardNow() === "strong" || (dark === true && readLiftValue("--tl-night-lift") >= 0.999),
					userAlpha: surfacesState[zone].alpha,
					baseAlpha: readBaseAlpha(zone, dark),
					fill: readZoneFill(host, zone, dark),
					sample: worst,
					inkLuminance: readZoneInkLuminance(host, dark),
					boosted: surfaceBoosted[zone] === true,
					cap: tl5SurfacesCap(zone, guardNow()),
				});
				surfaceBoosted[zone] = decision.boosted;
				applyZoneAlpha(zone, decision.overridden ? decision.appliedAlpha : null);
				return {
					available: true,
					zone,
					ratio: decision.ratio,
					target: decision.target,
					appliedAlpha: decision.overridden ? decision.appliedAlpha : roundSurfacesAlpha(decision.appliedAlpha),
					boosted: decision.boosted,
					met: decision.met,
					pixels: stats.pixels,
					requiredAlpha: decision.requiredAlpha,
					cap: decision.cap,
				};
			};

			/** 三处一起评：两个区域 + 面板（面板沿用既有 boost，不改它的上限）。 */
			const evaluateSurfaces = (frame, dark, panelRatio, selfCheck) => {
				const zones = {};
				let sampled = 0;
				let missing = 0;
				let reason = "";
				for (const zone of SURFACES_ZONES) {
					const result = evaluateZone(zone, frame, dark);
					zones[zone] = {
						available: result.available === true,
						ratio: result.available === true ? result.ratio : 0,
						target: result.available === true ? result.target : tl5SurfacesTarget(guardNow(), legibilityState.threshold),
						appliedAlpha: result.available === true ? result.appliedAlpha : 0,
						boosted: result.available === true ? result.boosted : false,
						met: result.available === true ? result.met : false,
						pixels: result.available === true ? result.pixels : 0,
						requiredAlpha: result.available === true ? result.requiredAlpha : 0,
					};
					if (result.available === true) sampled += 1;
					else {
						missing += 1;
						if (reason === "") reason = result.reason;
					}
				}
				syncSurfaceAttributes();
				surfacesStatus.guard = guardNow();
				surfacesController.report({
					zones,
					panel: {
						ratio: Math.round(panelRatio * 100) / 100,
						target: tl5SurfacesTarget(guardNow() === "off" ? "auto" : guardNow(), legibilityState.threshold),
						boosted,
						met: panelRatio >= tl5SurfacesTarget(guardNow(), legibilityState.threshold),
					},
					sampled: sampled > 0,
					reason: sampled === 0 ? reason || "sample" : "",
				});
				if (selfCheck === true) {
					surfacesStatus.selfCheck = {
						at: Date.now(),
						zones: {
							sidebar: { ...zones.sidebar },
							workspace: { ...zones.workspace },
						},
						panel: { ...surfacesStatus.panel },
						reason: sampled === 0 ? reason || "sample" : "",
					};
					surfacesNotify();
				}
				// A zone that is not mounted yet (React renders the conversation column after
				// the first paint) must not wait for the next random mutation: retry a small,
				// bounded number of times, exactly like the missing-wallpaper-frame path.
				if (missing > 0 && selfCheck !== true && zoneMisses < 3 && observer !== null) {
					zoneMisses += 1;
					schedule(false);
				}
				if (sampled > 0) zoneMisses = 0;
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
				// v2.5.0: the per-zone work (two extra canvas reads + a binary search per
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
				const frame = readWallpaperFrame();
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
				const colors = readPanelColors(sample, dark);
				const ratio = contrastRatio(
					relativeLuminance(colors.composite.r, colors.composite.g, colors.composite.b),
					relativeLuminance(colors.ink.r, colors.ink.g, colors.ink.b),
				);
				// S2: decision uses the original-background ratio and a hysteresis band; the
				// current boost state is an output that is only ever fed back as "already on".
				const shouldBoost = legibilityShouldBoost(ratio, settings.threshold, settings.enabled, boosted);
				let afterRatio = ratio;
				let solid = null;
				if (settings.enabled === true) {
					// F4: only report an "after" ratio when a boost is actually active or
					// would be applied; otherwise it would be a hypothetical number.
					if (shouldBoost === true || boosted === true) {
						solid = boostFillFor(sample, dark);
						afterRatio = contrastRatio(
							relativeLuminance(solid.r, solid.g, solid.b),
							relativeLuminance(colors.ink.r, colors.ink.g, colors.ink.b),
						);
					}
					if (shouldBoost === true) applyBoost(solid, dark);
					else if (boosted === true) clearBoost();
				} else if (boosted === true) {
					clearBoost();
				}
				const rounded = Math.round(ratio * 100) / 100;
				const roundedAfter = Math.round(afterRatio * 100) / 100;
				legibilityController.report({
					ratio: rounded,
					afterRatio: roundedAfter,
					boosted,
					sampled: true,
					source: sample.source,
					threshold: settings.threshold,
					enabled: settings.enabled,
				});
				tl5Diag("legibility", {
					ratio: rounded,
					afterRatio: roundedAfter,
					boosted,
					threshold: settings.threshold,
					source: sample.source,
				});
				// v2.5.0: 面板结果出来之后，用同一帧同时评两个区域（侧栏 / 对话区）。
				evaluateSurfaces(frame, dark, ratio, selfCheck === true);
			};

			/**
			 * 合并同一批 DOM 变更，并把两次评估间隔压到 ≥1.5s：
			 * 面板拖拽、视频换源、主题切换都会连续改属性，逐条评估没有意义。
			 */
			const schedule = (immediate) => {
				if (timer !== 0) return;
				const wait = immediate === true ? 0 : Math.max(250, LEGIBILITY_MIN_INTERVAL - (Date.now() - lastRun));
				timer = window.setTimeout(() => {
					timer = 0;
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
					// v2.5.0: `data-tl-conversation` is the bridge stamping the conversation
					// column. Without it the zone evaluates before React mounts the column and
					// stays "unavailable" for the whole session (a childList-only change never
					// reaches an attributeFilter observer).
					attributeFilter: ["data-tl-open", "data-tl-media", "hidden", "data-tl-conversation", "data-tl-sidebar-col"],
				});
			} catch (error) {
				observer = null;
				note("legibility:observer", error);
			}
			const disposeSchemeWatch = typeof tl5OnScheme === "function" ? tl5OnScheme(() => schedule(false)) : () => {};
			/**
			 * v2.5.0: 区域护栏的运行时。`checkNow` 是“检查当前画面”的入口 —— 手动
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
			legibilityRuntime = { schedule, checkNow };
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
				clearBoost();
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
		 * v2.5.0：在同一个分区里长出面厚控制 —— 护栏模式（自动/加强/关闭）、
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
										onClick: () => updateSurfaces({ guard: value }),
									},
									t("legibility.guard." + value),
								),
							),
						),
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
