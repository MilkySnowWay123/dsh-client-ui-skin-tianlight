		//#region constants
		/** Asset prefix owned by this skin's host half (`lib/index.js`). */
		const ASSET_BASE = "/skin-tianlight";
		/** Body attribute that both scopes the stylesheet and drives teardown. */
		const BODY_ATTR = "data-dsh-tianlight";
		/** The product marks the dark theme on <body>; several rules and the wallpaper
		 *  palette sample key off it. */
		const DARK_ATTR = "data-ds-dark-theme";
		const PLUGIN_ID = "dsh-client-ui-skin-tianlight";
		const CSS_TAG_ID = "ui-skin-tianlight/tianlight.css";
		const STORAGE_KEY = "dsh-tianlight:cat:v1";
		/**
		 * Host/client route-contract handshake. The browser half is cached
		 * independently from the host half (Ctrl+F5 reloads the page, not the
		 * process), so after updating the plugin the page can run the new client
		 * against an old host whose routes changed shape. The host compares this
		 * value and reports `stale: true`, which the panel turns into a visible
		 * "restart DSH" hint instead of a mystery network error. Change it ONLY
		 * when the `lib/` route contract changes; the build number is diagnostic
		 * (`BUILD` in lib/index.js) and must not force a restart. Keep in sync with
		 * `HOST_API` in lib/index.js.
		 */
		const HOST_API = "3";

		/**
		 * Shipped skin version. The long film prints it in the landing title, so it
		 * must equal `package.json` `version`; tools/test.mjs fails the chain when the
		 * two drift (the 2.1.0-2.1.3 builds printed a stale "2.0.4").
		 */
		const TL_BUILD_VERSION = "2.7.2";

		/**
		 * Host identity last reported by `_engines`: `build` is the host's
		 * diagnostic build number, `api` the route-contract version it speaks. The
		 * wallpaper panel's engine probe writes it; the role hub's feedback payload
		 * reads it. It lives in the constants region because every fragment shares
		 * this closure and the two features must not read each other's private state.
		 */
		const hostIdentity = { build: "", api: "" };
		function rememberHostIdentity(payload) {
			if (payload === null || typeof payload !== "object") return;
			if (typeof payload.build === "string" && payload.build !== "") hostIdentity.build = payload.build;
			if (typeof payload.api === "string" && payload.api !== "") hostIdentity.api = payload.api;
		}

		/**
		 * Render budget tiers, shared by the shader wallpaper, the rail mirror and the
		 * performance panel. Kept in constants because three regions consume it; the
		 * low-power supervisor still wins and freezes everything regardless of tier.
		 * "auto"/"30" use 30fps, "60" opts into 60fps, "15" halves both.
		 */
		const FPS_KEY = "tianlight.fps";
		const FPS_TIERS = ["auto", "60", "30", "15"];
		/** Mirrors the host's upload cap default; the panel prefers the host's live value. */
		const UPLOAD_LIMIT = 512 * 1024 * 1024;
		let renderTier = "auto";
		try {
			const saved = globalThis.localStorage?.getItem(FPS_KEY);
			if (FPS_TIERS.includes(saved)) renderTier = saved;
		} catch {
			renderTier = "auto";
		}
		function readRenderTier() {
			return renderTier;
		}
		function effectiveShaderFps() {
			return renderTier === "60" ? 60 : renderTier === "15" ? 15 : 30;
		}
		function railFrameStep() {
			return renderTier === "60" ? 3 : renderTier === "15" ? 10 : 5;
		}
		/**
		 * v2.2.0: publish the tier on <body> as well as in memory. The live-glass
		 * controller observes this attribute, so switching to 15fps really flattens the
		 * per-frame sampling immediately instead of waiting for the next low-power or
		 * DOM mutation. The attribute is descriptive only; `readRenderTier()` remains the
		 * single source of truth.
		 */
		function publishRenderTier() {
			try {
				if (typeof document !== "undefined" && document !== null && document.body !== null) {
					document.body.setAttribute("data-tl-render-tier", renderTier);
				}
			} catch (error) {
				// a stripped harness has no body; the in-memory tier still applies
			}
		}
		const renderTierController = {
			read: readRenderTier,
			set: (next) => {
				renderTier = FPS_TIERS.includes(next) ? next : "auto";
				try {
					globalThis.localStorage.setItem(FPS_KEY, renderTier);
				} catch {
					// persistence is optional; this session still uses the new tier
				}
				publishRenderTier();
				return renderTier;
			},
			publish: publishRenderTier,
		};

		/**
		 * Wallpaper preference order. An entry may declare the codec MIME the
		 * browser must decode; HEVC is tried first, but an H.264 file stays behind
		 * it so an unsupported codec can never leave the page with no wallpaper.
		 */
		const VIDEO_CANDIDATES = [
			// Broad container/codec family only: a fully qualified profile string can
			// report "unsupported" on browsers that do decode HEVC, which would skip
			// the uploaded wallpaper for no reason.
			{ file: "bg-main.mp4", codec: 'video/mp4; codecs="hvc1"' },
			{ file: "bg-4k.mp4" },
			{ file: "bg-1080.mp4" },
		];
		/** Horizontal focal point of the character, per the composition brief. */
		const FOCAL_X = "38%";

		/**
		 * Developer-facing note. Deliberately NOT a network beacon: posting diagnostics
		 * to a route the running host has not loaded produced a 405 on every page load,
		 * which is noise in the user's console for no information.
		 */
		function note(stage, detail) {
			try {
				console.warn("[ui-skin-tianlight] " + stage, detail ?? "");
			} catch {
				// logging must never affect the page
			}
		}

		/**
		 * Shared React runtime. Optional: if the host does not expose it the skin
		 * still applies, it simply registers no extra controls.
		 */
		let React = null;
		try {
			React = require("react");
		} catch (error) {
			React = null;
			note("react-missing", { message: String(error?.message ?? error) });
		}

		/**
		 * v2.4.0 可读性表面（legibility surfaces）。
		 *
		 * 侧栏与对话区可以**分别**调底色的“厚度”，护栏（legibility guard）在
		 * 不够清楚时自动加深。这里只有一处状态：`tianlight.surfaces`。它进 schema
		 * 迁移与宿主同步（配置，不是数据），不进 `TL5_DATA_KEYS`。
		 *
		 * 三条硬约束（本文件只是常量，执行在 58-legibility.js）：
		 *   - 只动文字底下的底色 alpha 与既有文字阴影，绝不新增模糊层；
		 *   - 每区域有硬上限，`strong` 模式只加 0.08，绝对天花板 0.72；
		 *   - 默认值（`alpha: null`）必须与 2.3.1 的公式逐像素一致。
		 */
		const SURFACES_KEY = "tianlight.surfaces";
		const SURFACES_VERSION = 1;
		const SURFACES_GUARDS = ["auto", "strong", "off"];
		/** 可单独调厚度的区域；面板（壁纸/排版浮层）沿用 LEGIBILITY_FILL_ALPHA。 */
		const SURFACES_ZONES = ["sidebar", "workspace"];
		/**
		 * 每区域硬上限（§3.3）：侧栏 ≤ 0.62、工作区 ≤ 0.58，面板 ≤ 1.0。
		 *
		 * v2.6.0：面板不再用 `LEGIBILITY_FILL_ALPHA`（0.40）当上限 —— 那个数字是
		 * 「着色 tint」的透明度，却被当成面板填充写进 `--tl-panel-fill`，把 0.74-0.96
		 * 的面板填充压到 0.40，方向是反的。现在面板和区域一样做 fill-alpha 求解：
		 * 地板是面板自己的填充 alpha，上限是「不透明」，求解目标仍是阈值。
		 */
		const SURFACES_CAPS = { sidebar: 0.62, workspace: 0.58, panel: 1 };
		/** `strong` 模式每区域 +0.08，绝对天花板 0.72。 */
		const SURFACES_STRONG_BONUS = 0.08;
		const SURFACES_CEILING = 0.72;
		/** `strong` 模式的目标对比度 = 阈值 + 1.5。 */
		const SURFACES_STRONG_MARGIN = 1.5;
		/** 抬升/释放的滞回带：与既有 LEGIBILITY_HYSTERESIS 同一口径。 */
		const SURFACES_HYSTERESIS = 0.25;
		/** 现场自检“按结果加深”留的余量。 */
		const SURFACES_SELF_CHECK_MARGIN = 0.1;
		/** 区域采样：每个区域取背后矩形的 8% 最亮/最暗簇（与 contrast-probe 同口径）。 */
		const SURFACES_CLUSTER_RATIO = 0.08;

		/**
		 * 新的表面默认值（每次调用都是新对象，避免共享可变状态）。
		 *
		 * v2.7.0: 缺省护栏是 **off**，不再自动给侧栏/对话区加深色底。这是有意的
		 * 默认观感变更，不是偷偷迁移：已有安装里存过的 auto/strong/off 原样保留，
		 * 只有「没有这个键 / 键坏了」的新安装与全新会话才落到 off。用户仍可在
		 * 壁纸面板「高级 → 可读性」里手动切回 auto/strong。
		 */
		function tl5SurfacesDefaults() {
			return { v: SURFACES_VERSION, guard: "off", sidebar: { alpha: null }, workspace: { alpha: null } };
		}

		/** 区域上限；`strong` 模式的加成与天花板都在这里收口。 */
		function tl5SurfacesCap(zone, guard) {
			const cap = SURFACES_CAPS[zone];
			if (cap === undefined) return SURFACES_CAPS.panel;
			if (guard !== "strong") return cap;
			// 0.58 + 0.08 is 0.6599999999999999 in floating point; the cap is a promise
			// shown in the panel, so round it to the thousandth like every other alpha.
			return Math.round(Math.min(SURFACES_CEILING, cap + SURFACES_STRONG_BONUS) * 1000) / 1000;
		}

		/** 护栏目标对比度：`auto` 用用户阈值，`strong` 加 1.5，`off` 不介入。 */
		function tl5SurfacesTarget(guard, threshold) {
			const base = Number.isFinite(threshold) ? threshold : 4.5;
			if (guard === "off") return 0;
			if (guard === "strong") return base + SURFACES_STRONG_MARGIN;
			return base;
		}

		/**
		 * 生效的护栏模式。面板既有的 `tianlight.legibility.enabled` 开关（排版浮窗里
		 * 也有一个同款）优先：关掉它就是 off；其余情况取 `tianlight.surfaces.guard`。
		 * 两个控件因此永远不会互相打架。
		 *
		 * v2.7.0: 缺失或无法识别的 guard 也回退到 **off**（与
		 * `tl5SurfacesDefaults()` 同一口径）。旧安装里明确存过的 auto/strong 不受
		 * 影响；只有「没有值」才不再自动加深。
		 */
		function tl5SurfacesEffectiveGuard(state, enabled) {
			if (enabled === false) return "off";
			const guard = state !== null && typeof state === "object" ? state.guard : null;
			return SURFACES_GUARDS.indexOf(guard) >= 0 ? guard : "off";
		}
		//#endregion

