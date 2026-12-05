		//#region stylesheet
		const CSS = String.raw`
body[data-dsh-tianlight] {
	/* The app frame AND the conversation column both paint --dsw-alias-bg-base, so
	   their alphas COMPOUND: effective = 1-(1-a)^2. A high single-layer value here
	   makes the wallpaper vanish behind what looks like a solid panel. These are
	   tuned for the composited result (~48%), not for one layer. */
	/* 100% wallpaper: every surface layer is fully transparent. Text sits directly
	   on the video, so legibility is carried by ink colour and code-block fill only. */
	--tl-shell: rgba(252, 253, 255, 0);
	--tl-shell-strong: rgba(255, 255, 255, 0);
	--tl-shell-soft: rgba(250, 252, 255, 0);
	/* Menus get their own translucent fill: opaque 0.97 would hide the blur behind
	   them, so glass on a popover has to start with actual transparency. */
	/* v2.2.0 anti-white-cast pass: every white fill was re-tinted toward the cool
	   daylight hue and pulled down in alpha. The old recipe stacked ~0.30 white fill
	   + up to 0.52 white specular on the same pixel, which read as a grey/white veil
	   over the wallpaper ("整体泛白") instead of glass. The wallpapers stay the source
	   of colour; the glass only adds a thin, cool specular edge. */
	--tl-overlay: rgba(235, 245, 255, 0.14);
	/* Composer-only glass. Everything else stays fully transparent; this card is
	   the one surface that earns a frosted backdrop. */
	/* v2.2.2 "clear glass": the panel is a lens, not a white sheet. The fill is a
	   near-transparent cool tint; the visible body comes from the backdrop filter and
	   the 1px light/dark rim, so bright wallpapers stay coloured instead of milky. */
	--tl-glass-fill: rgba(250, 252, 255, calc(0.52 * var(--tl-glass-m, 1)));
	--tl-glass-line: rgba(255, 255, 255, 0);
	--tl-glass-blur: 12px;
	/* v2.2.9: real-glass recipe. The tint is a low-alpha colour wash on the HOST;
	   the blur lives on ::before. All values are final alphas, not stacked
	   color-mix percentages. The --tl-glass-m multiplier is the opacity slider. */
	/* v2.3.0 light «晴空»: white frosted glass, not a transparent hole. The tint carries
	   the panel identity (0.40 base), and --tl-day-lift raises it on a dark wallpaper so
	   the transcript keeps contrast. --tl-glass-m is still the user's opacity slider. */
	--tl-glass-tint: rgba(250, 252, 255, calc((0.40 + 0.20 * var(--tl-day-lift, 0)) * var(--tl-glass-m, 1)));
	--tl-glass-tint-menu: rgba(252, 253, 255, calc(0.66 * var(--tl-glass-m, 1)));
	--tl-glass-tint-static: rgba(248, 251, 255, 0.62);
	--tl-glass-tint-lowpower: rgba(248, 251, 255, 0.74);
	--tl-glass-blur-live: 22px;
	/* Saturation was the "刺眼的青→黄" defect: 1.8 amplified the wallpaper's own hue.
	   Light glass stays near-neutral (1.15) and slightly lowers contrast to read soft. */
	--tl-glass-sat-live: 1.15;
	--tl-glass-bright-live: 1.03;
	--tl-glass-contrast-live: 0.98;
	--tl-glass-menu-blur-live: 20px;
	--tl-glass-edge-hi: rgba(255, 255, 255, 0.80);
	--tl-glass-edge-mid: rgba(255, 255, 255, 0.20);
	--tl-glass-edge-lo: rgba(24, 52, 90, 0.10);
	/* v2.3.0: light shadows are cool and low-contrast; the inset pair is the white-glass
	   highlight (top) and a deep hairline (bottom) that separates white from bright paper. */
	--tl-shadow-panel: 0 10px 30px rgba(22, 46, 78, 0.10), 0 1px 2px rgba(22, 46, 78, 0.08);
	--tl-shadow-float: 0 6px 18px rgba(22, 46, 78, 0.10);
	--tl-shadow-drawer: 18px 0 44px rgba(22, 46, 78, 0.12);
	--tl-glass-shadow:
		inset 0 1px 0 rgba(255, 255, 255, 0.65),
		inset 0 -1px 0 rgba(24, 52, 90, 0.06),
		0 10px 30px rgba(22, 46, 78, 0.10);
	/* Top highlight of the small pills (model / rheostat / weather / scheme toggle). */
	--tl-pill-inset: inset 0 1px 0 rgba(255, 255, 255, 0.65);
	/* v2.3.0 canvas painters (zone mirror letterbox, ambient particles) read concrete
	   colours on a scheme flip; var() cannot cross into a 2D context. */
	--tl-letterbox: #e9f1f9;
	--tl-particle-rain-rgb: 120, 150, 190;
	--tl-particle-snow-rgb: 214, 228, 244;
	--tl-particle-snow-edge: rgba(40, 70, 110, 0.18);
	/* v2.3.0 light rail: frosted white like a macOS light sidebar. The depth recipes
	   only run when liquid glass is on; with depth off the rail would otherwise be a
	   transparent hole, and dark body text on a dark wallpaper is unreadable — so the
	   light theme carries its own base fill at every glass level. */
	/* v2.4.0 legibility surfaces: the sidebar alpha is the SHIPPED formula verbatim
	   (0.80 + 0.20 * day-lift) and the conversation column stays at 0 — the default
	   look is pixel-identical to 2.3.1. The guard only ever raises these two numbers
	   (src/58-legibility.js writes them on <body>), and the panel keeps its own
	   LEGIBILITY_FILL_ALPHA ceiling. Two tokens, one source of truth. */
	--tl-surf-sidebar: calc(0.80 + 0.20 * var(--tl-day-lift, 0));
	--tl-surf-workspace: 0;
	--tl-surf-sidebar-fill: rgba(252, 253, 255, var(--tl-surf-sidebar));
	--tl-surf-workspace-fill: rgba(250, 252, 255, var(--tl-surf-workspace));
	--tl-sidebar-fill: var(--tl-surf-sidebar-fill);
	/* Role-hub scrim/panel/shadow (dark values below are the shipped v2.2.x ones). */
	--tl-hub-mask: rgba(20, 40, 70, 0.10);
	--tl-hub-panel: rgba(250, 252, 255, 0.86);
	--tl-hub-shadow: 0 24px 64px rgba(22, 46, 78, 0.16);
	/* Modal-grade surface: a settings panel has to stay readable over the chat, so
	   it needs its own fill instead of the zeroed bg-layer tokens. The value is high
	   on purpose: the panel carries NO backdrop blur unless live mode is on (see
	   below), so its opacity is what does the legibility work there.
	   The glass slider may lower it, but only down to a legibility floor: at 0.30 the
	   panel was so transparent that the sidebar text behind it showed through, which
	   reads as "duplicate stacked UI". Data surfaces keep a hard floor.
	   v2.2.0: slightly less opaque and less pure-white; live mode lowers it further
	   because its own real backdrop blur carries the legibility. */
	--tl-panel-fill: rgba(246, 249, 253, max(0.74, calc(0.80 * var(--tl-glass-m, 1))));
	--tl-wall-tint: var(--tl-panel-fill);
	/* v2.2.13: DSH's OWN pages and popovers. The product paints those surfaces with
	   its own layer tokens (bg-layer-2 for the settings panel, bg-base for the
	   plugin manager / automation pages, specific-menu for popovers, the card
	   tokens for settings and onboarding cards). The skin zeroed those tokens on
	   purpose so the conversation column shows the wallpaper, which left every
	   native page fully transparent and its text sitting on the picture. These
	   three fills restore a smoked surface with a legibility floor: the glass
	   slider may lighten them, never dissolve them. Kept separate from the
	   conversation's own glass so the chat page stays immersive. */
	--tl-native-page: rgba(243, 248, 255, max(0.70, calc(0.70 * var(--tl-glass-m, 1))));
	--tl-native-card: rgba(249, 252, 255, max(0.76, calc(0.76 * var(--tl-glass-m, 1))));
	--tl-native-menu: rgba(247, 251, 255, max(0.78, calc(0.78 * var(--tl-glass-m, 1))));
	--tl-ink: #0d2136;
	--tl-ink-soft: #36536f;
	--tl-ink-faint: #5f7891;
	--tl-line: rgba(28, 62, 104, 0.08);
	--tl-line-strong: rgba(28, 62, 104, 0.14);
	--tl-accent: #2c6fd1;
	--tl-accent-soft: rgba(44, 111, 209, 0.10);
	--tl-code: rgba(255, 255, 255, 0.58);
	--tl-glow: rgba(150, 210, 255, 0.55);

	--dsw-alias-bg-base: var(--tl-shell) !important;
	--dsw-alias-bg-layer-1: var(--tl-shell-strong) !important;
	--dsw-alias-bg-layer-2: var(--tl-native-page) !important;
	--dsw-alias-bg-overlay: var(--tl-native-card) !important;
	--dsw-specific-sidebar-fill: var(--tl-shell-soft) !important;
	--dsw-alias-border-l1: var(--tl-line) !important;
	--dsw-alias-border-l2: var(--tl-line-strong) !important;
	--dsw-alias-border-l3: var(--tl-line) !important;
	--dsw-alias-border-l4: var(--tl-line-strong) !important;
	--dsw-alias-brand-primary: var(--tl-accent) !important;
	--dsw-alias-label-primary: var(--tl-ink) !important;
	--dsw-alias-label-secondary: var(--tl-ink-soft) !important;
	--dsw-alias-label-tertiary: var(--tl-ink-faint) !important;
	/* v2.3.0 light only: captions/placeholders are the faint tier; leaving the product's
	   own caption colour on a white glass card measured 2.85:1 (below the 3:1 floor). */
	--dsw-alias-label-caption: var(--tl-ink-faint) !important;
	--dsw-alias-state-error-primary: #c0392b !important;
	--dsw-alias-state-success-primary: #0e8a63 !important;
	--dsw-alias-state-warn-primary: #b4690e !important;
	--dsw-alias-interactive-bg-hover: var(--tl-accent-soft) !important;
	--dsw-alias-markdown-code-block: var(--tl-code) !important;
	/* Remaining surface tokens: bubbles, nested cards, menus, selectors. Left
	   opaque they read as the only solid blocks on a transparent interface. */
	/* Text-bearing surfaces keep a legibility floor: the anti-white pass lowers the
	   decorative veil, not the contrast the dark-ink transcript needs on a night
	   wallpaper. Bubbles/tips are the two the legibility guard does not cover. */
	--dsw-specific-bubble: rgba(236, 245, 255, 0.56) !important;
	--dsw-specific-tip: rgba(238, 247, 255, 0.60) !important;
	--dsw-specific-menu: var(--tl-native-menu) !important;
	--dsw-alias-bg-layer-3: rgba(236, 245, 255, 0.40) !important;
	--dsw-alias-bg-module-platform: rgba(236, 245, 255, 0.42) !important;
	--dsw-alias-interactive-bg-hover-solid: rgba(104, 156, 210, 0.22) !important;
	--dsw-alias-turn-trigger-bg: rgba(236, 245, 255, 0.42) !important;
	--dsw-alias-markdown-code-block-banner: rgba(226, 238, 250, 0.52) !important;
	/* Remaining large surfaces that 0.2.0 still paints opaque: terminal, settings
	   cards, document preview, masks, skeletons, selectors, nav items. Translucent
	   only — deliberately NO new backdrop-filter, so playback cost stays flat. */
	--dsw-alias-bg-document-preview: var(--tl-glass-fill) !important;
	--dsw-alias-bg-l1: var(--tl-glass-fill) !important;
	--dsw-alias-bg-layer-4: var(--tl-glass-fill) !important;
	/* v2.2.9: masks are focus cues, not curtains. The sidebar drawer may use the
	   drop mask (<= 0.12 in spirit); a true modal is capped at 0.20. No token and no
	   product rule may reintroduce a full-viewport blur. */
	--dsw-alias-bg-mask-1: rgba(236, 243, 251, 0.12) !important;
	--dsw-mask-blur: none !important;
	--dsw-alias-bg-mask-drop: rgba(236, 243, 251, 0.20) !important;
	--dsw-alias-bg-skeleton: var(--tl-line) !important;
	--dsw-alias-fill-l1: rgba(236, 245, 255, 0.48) !important;
	--dsw-alias-fill-l2: rgba(236, 245, 255, 0.40) !important;
	--dsw-alias-fill-tertiary: rgba(236, 245, 255, 0.42) !important;
	--dsw-alias-fill-tsp-secondary: rgba(236, 245, 255, 0.40) !important;
	--dsw-alias-interactive-bg-active: var(--tl-accent-soft) !important;
	--dsw-alias-interactive-bg-hover-danger: rgba(192, 57, 43, 0.16) !important;
	/* v1.6.1: the sidebar "new chat" button lives on an opaque product fill token
	   (light: pure white, dark: a neutral-750 block). The skin owns 100% wallpaper, so
	   these two tokens must be glass as well; the same tokens paint every product
	   "elevated" button, which fixes their dark blocks too. The per-surface rule for
	   the stamped button is in the v1.6.1 section at the end of this sheet. */
	--dsw-alias-button-elevated-fill: var(--tl-glass-fill) !important;
	--dsw-alias-button-floating-hover: var(--tl-accent-soft) !important;
	--dsw-alias-onboarding-card-fill: var(--tl-native-card) !important;
	--dsw-alias-onboarding-secondary-fill: rgba(236, 245, 255, 0.42) !important;
	--dsw-alias-settings-card-fill: var(--tl-native-card) !important;
	--dsw-specific-input-major: var(--tl-glass-fill) !important;
	--dsw-specific-selector: rgba(236, 245, 255, 0.56) !important;
	--dsw-specific-sidebar-nav-item-active: var(--tl-accent-soft) !important;
	--dsw-specific-sidebar-nav-item-active-accent: var(--tl-accent) !important;
	--dsw-specific-sidebar-nav-item-hover: var(--tl-accent-soft) !important;
	--dsw-alias-turn-trigger-bg-hover: var(--tl-accent-soft) !important;
}

body[data-dsh-tianlight][data-ds-dark-theme] {
	--tl-shell: rgba(10, 18, 32, 0);
	--tl-shell-strong: rgba(16, 27, 45, 0);
	--tl-shell-soft: rgba(10, 18, 32, 0);
	--tl-overlay: rgba(12, 22, 38, 0.30);
	--tl-glass-fill: rgba(16, 26, 42, calc(0.38 * var(--tl-glass-m, 1)));
	--tl-glass-line: rgba(150, 195, 250, 0);
	--tl-glass-blur: 14px;
	--tl-glass-tint: rgba(12, 18, 28, calc(0.20 * var(--tl-glass-m, 1)));
	--tl-glass-tint-menu: rgba(12, 18, 28, calc(0.30 * var(--tl-glass-m, 1)));
	--tl-glass-tint-static: rgba(8, 15, 26, 0.44);
	--tl-glass-tint-lowpower: rgba(8, 15, 26, 0.50);
	--tl-glass-blur-live: 18px;
	--tl-glass-sat-live: 1.6;
	--tl-glass-bright-live: 0.92;
	--tl-glass-contrast-live: 1.04;
	--tl-glass-menu-blur-live: 22px;
	--tl-glass-edge-hi: rgba(255, 255, 255, 0.28);
	--tl-glass-edge-mid: rgba(255, 255, 255, 0.10);
	--tl-glass-edge-lo: rgba(255, 255, 255, 0.16);
	--tl-panel-fill: rgba(10, 18, 32, max(0.96, calc(0.88 * var(--tl-glass-m, 1))));
	--tl-wall-tint: var(--tl-panel-fill);
	/* v2.2.13: smoked native-page surfaces for the dark theme (see the light block).
	   0.68/0.72/0.74 at the default glass level: the wallpaper outline stays
	   readable behind the surface, the text stays legible on top of it. */
	--tl-native-page: rgba(8, 15, 26, max(0.62, calc(0.68 * var(--tl-glass-m, 1))));
	--tl-native-card: rgba(12, 21, 35, max(0.66, calc(0.72 * var(--tl-glass-m, 1))));
	--tl-native-menu: rgba(10, 18, 31, max(0.68, calc(0.74 * var(--tl-glass-m, 1))));
	/* v2.3.0: dark shadows keep the shipped values exactly (moved into tokens so the
	   light theme can paint its own without touching these pixels). */
	--tl-shadow-panel: 0 10px 30px rgba(4, 10, 20, 0.45), 0 1px 2px rgba(4, 10, 20, 0.35);
	--tl-shadow-float: 0 6px 18px rgba(4, 10, 20, 0.38);
	--tl-shadow-drawer: 18px 0 44px rgba(4, 10, 20, 0.45);
	--tl-glass-shadow:
		inset 0 1px 1px rgba(255, 255, 255, 0.10),
		inset 0 -1px 1px rgba(0, 0, 0, 0.10),
		0 8px 32px rgba(0, 0, 0, 0.35);
	--tl-pill-inset: inset 0 1px 1px rgba(255, 255, 255, 0.10);
	/* v2.3.0 canvas painters: the shipped dark values (letterbox #0a1420, rain
	   196,218,255, white snow, no edge) — identical to the v2.2.x constants. */
	--tl-letterbox: #0a1420;
	--tl-particle-rain-rgb: 196, 218, 255;
	--tl-particle-snow-rgb: 255, 255, 255;
	--tl-particle-snow-edge: transparent;
	/* Declared for light/dark symmetry; the dark rail keeps its shipped transparent
	   look (the depth recipes paint it), so this token is never applied in the dark. */
	/* v2.4.0 legibility surfaces (dark): both zone alphas default to 0, so the fills
	   are fully transparent and the shipped dark look is untouched. The guard writes
	   a number on <body>; the fill token then composites a smoked underlay behind the
	   text without adding a blur layer. */
	--tl-surf-sidebar: 0;
	--tl-surf-workspace: 0;
	--tl-surf-sidebar-fill: rgba(9, 16, 28, var(--tl-surf-sidebar));
	--tl-surf-workspace-fill: rgba(6, 12, 22, var(--tl-surf-workspace));
	--tl-sidebar-fill: var(--tl-surf-sidebar-fill);
	--tl-hub-mask: rgba(6, 16, 28, 0.18);
	--tl-hub-panel: rgba(12, 22, 38, 0.30);
	--tl-hub-shadow: 0 28px 80px rgba(4, 14, 26, 0.45);
	--tl-ink: #eaf3ff;
	--tl-ink-soft: #a9c2dc;
	--tl-ink-faint: #7f9bb8;
	--tl-line: rgba(126, 178, 232, 0.06);
	--tl-line-strong: rgba(142, 194, 246, 0.12);
	--tl-accent: #7fb6ff;
	--tl-accent-soft: rgba(127, 182, 255, 0.16);
	--tl-code: rgba(10, 20, 34, 0.44);
	--tl-glow: rgba(120, 186, 255, 0.45);

	--dsw-alias-state-error-primary: #ff7b6b !important;
	--dsw-alias-state-success-primary: #4fe0a6 !important;
	--dsw-alias-state-warn-primary: #ffc46b !important;
	--dsw-specific-bubble: rgba(18, 30, 48, 0.42) !important;
	--dsw-specific-tip: rgba(18, 30, 48, 0.46) !important;
	--dsw-specific-menu: var(--tl-native-menu) !important;
	--dsw-alias-bg-layer-3: rgba(18, 30, 48, 0.36) !important;
	--dsw-alias-bg-module-platform: rgba(18, 30, 48, 0.34) !important;
	--dsw-alias-interactive-bg-hover-solid: rgba(70, 118, 170, 0.28) !important;
	--dsw-alias-turn-trigger-bg: rgba(18, 30, 48, 0.34) !important;
	--dsw-alias-markdown-code-block-banner: rgba(10, 20, 34, 0.46) !important;
	--dsw-alias-bg-document-preview: var(--tl-glass-fill) !important;
	--dsw-alias-bg-l1: var(--tl-glass-fill) !important;
	--dsw-alias-bg-layer-4: var(--tl-glass-fill) !important;
	--dsw-alias-bg-mask-1: rgba(3, 8, 16, 0.12) !important;
	--dsw-mask-blur: none !important;
	--dsw-alias-bg-mask-drop: rgba(3, 8, 16, 0.20) !important;
	--dsw-alias-bg-skeleton: var(--tl-line) !important;
	--dsw-alias-fill-l1: rgba(20, 34, 54, 0.46) !important;
	--dsw-alias-fill-l2: rgba(20, 34, 54, 0.36) !important;
	--dsw-alias-fill-tertiary: rgba(20, 34, 54, 0.32) !important;
	--dsw-alias-fill-tsp-secondary: rgba(20, 34, 54, 0.36) !important;
	--dsw-alias-interactive-bg-active: var(--tl-accent-soft) !important;
	--dsw-alias-interactive-bg-hover-danger: rgba(255, 120, 105, 0.18) !important;
	/* v1.6.1: same glass handover for the elevated button family in the dark theme. */
	--dsw-alias-button-elevated-fill: var(--tl-glass-fill) !important;
	--dsw-alias-button-floating-hover: var(--tl-accent-soft) !important;
	--dsw-alias-onboarding-card-fill: var(--tl-native-card) !important;
	--dsw-alias-onboarding-secondary-fill: rgba(18, 30, 48, 0.30) !important;
	--dsw-alias-settings-card-fill: var(--tl-native-card) !important;
	--dsw-specific-input-major: var(--tl-glass-fill) !important;
	--dsw-specific-selector: rgba(18, 30, 48, 0.46) !important;
	--dsw-specific-sidebar-nav-item-active: var(--tl-accent-soft) !important;
	--dsw-specific-sidebar-nav-item-active-accent: var(--tl-accent) !important;
	--dsw-specific-sidebar-nav-item-hover: var(--tl-accent-soft) !important;
	--dsw-alias-turn-trigger-bg-hover: var(--tl-accent-soft) !important;
}

body[data-dsh-tianlight] {
	background: transparent !important;
	/* Glass multiplier. installGlassOpacity() overwrites it from the saved level; the
	   declaration lives here so every var the stylesheet reads is also declared. */
	--tl-glass-m: 1;
}

/* ---- DSH's own pages are surfaces, not a hole in the wallpaper ----
   The plugin manager and the automation-task page paint --dsw-alias-bg-base on
   their own page root (the same token the conversation column uses), and the skin
   zeroes that token so the chat can be pure wallpaper. Inside a product PAGE that
   zero turned the picture into the page background: every native page read as
   transparent, its text sitting straight on the wallpaper.
   The two selectors below are class-name SEGMENTS in the same upgrade-proof style
   as the selector bridge (a hash-prefixed _page token on the root, _pageBody inside
   the plugin manager, _listPane inside the automation page) — never a build hash.
   The :has() gate is what keeps the document/PDF panes untouched: their _page nodes
   carry neither, so a rendered document never gets a dark sheet painted on it.
   The fill goes through the token as well, so the product's own headers and
   sticky rows that repaint bg-base follow the same colour. */
body[data-dsh-tianlight] [class*='_page']:has([class*='_pageBody']),
body[data-dsh-tianlight] [class*='_page']:has([class*='_listPane']) {
	--dsw-alias-bg-base: var(--tl-native-page);
	background-color: var(--tl-native-page) !important;
}

/* ---- wallpaper, painted strictly beneath the application ---- */
body[data-dsh-tianlight] [data-tl-scene] {
	/* Zone framing defaults. applyZones() overwrites these from the saved model; the
	   declarations live here so every var the stylesheet reads is also declared. */
	--tl-fit: cover;
	--tl-fit-size: cover;
	--tl-focal-x: 38%;
	--tl-focal-y: 50%;
	--tl-zone-dim: 0;
	--tl-overlay-opacity: 0.55;
	--tl-overlay-blend: normal;
	--tl-f-brightness: 1;
	--tl-f-contrast: 1;
	--tl-f-saturate: 1;
	position: fixed;
	inset: 0;
	z-index: 0;
	pointer-events: none;
	overflow: hidden;
	/* Own compositor layer + paint isolation: without these the whole page
	   recomposites whenever the video advances a frame. */
	contain: paint;
	transform: translateZ(0);
	/* v2.3.0 light sky: noon blue at the top, warm white at the horizon — the Shinkai
	   "sunny sky" the light mode is built around. Dark keeps its own radial below. */
	background:
		linear-gradient(180deg, #a9d3f5 0%, #cfe6fa 38%, #eef6fd 70%, #fbf4e8 100%);
}
body[data-dsh-tianlight][data-ds-dark-theme] [data-tl-scene] {
	/* Night sky, deliberately NOT near-black: this layer is what shows whenever the
	   video is missing or not yet decoded, and a #040a12 floor reads as a solid
	   black rectangle instead of a wallpaper. */
	background:
		radial-gradient(120% 90% at 22% 10%, #2b4f7d 0%, #1d3a5e 38%, #16294a 72%, #101d33 100%);
}
body[data-dsh-tianlight] [data-tl-scene] > video {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;	/* Zone-driven: fit and focal point come from the wallpaper settings, so a source
	   whose aspect ratio disagrees with the window can be cropped, letterboxed or
	   stretched, with the surviving region chosen by the user. */
	object-fit: var(--tl-fit, cover);
	object-position: var(--tl-focal-x, 38%) var(--tl-focal-y, 50%);
	/* No filter here on purpose. Even a zero-radius blur keeps the element on a
	   filter path that re-renders a full-screen surface every frame, which is what
	   made playback stutter. The tint now comes from the veil overlay instead. */
	transform: translateZ(0);
	backface-visibility: hidden;
	opacity: 0;
	transition: opacity 900ms ease;
}
body[data-dsh-tianlight] [data-tl-scene] > video[data-tl-ready] {
	opacity: 1;
}
/* Opt-in colour grading. The attribute gate matters: even neutral filter values
   would keep the element on a full-screen filter path, which is what made older
   builds stutter. Off by default, so the fast path has no filter at all. */
body[data-dsh-tianlight] [data-tl-scene][data-tl-filter] > video,
body[data-dsh-tianlight] [data-tl-scene][data-tl-filter] > [data-tl-photo] {
	filter: brightness(var(--tl-f-brightness, 1)) contrast(var(--tl-f-contrast, 1)) saturate(var(--tl-f-saturate, 1));
}
body[data-dsh-tianlight] [data-tl-scene] > [data-tl-veil] {
	position: absolute;
	inset: 0;
	/* v2.3.0 light «晨雾»: a white reading-area fog whose alpha follows --tl-day-lift
	   (0 on a bright wallpaper, up to ~0.44 in the centre on a dark one). The transition
	   makes a wallpaper swap fade the fog instead of jumping. */
	background:
		radial-gradient(70% 85% at 50% 52%, rgba(250, 252, 255, calc(0.10 + 0.34 * var(--tl-day-lift, 0))) 0%, rgba(250, 252, 255, 0) 100%),
		linear-gradient(180deg, rgba(246, 250, 255, calc(0.06 + 0.20 * var(--tl-day-lift, 0))) 0%, rgba(246, 250, 255, calc(0.04 + 0.14 * var(--tl-day-lift, 0))) 100%);
	transition: background 900ms ease;
}
body[data-dsh-tianlight][data-ds-dark-theme] [data-tl-scene] > [data-tl-veil] {
	/* v2.3.0: the shipped night gradient is kept verbatim as the second layer; the first
	   layer is the symmetric guard for a very bright wallpaper and is invisible
	   (alpha 0) until --tl-night-lift rises above 0.38 luma, so mid/dark wallpapers are
	   pixel-identical to the v2.2.x baseline.
	   v2.6.0: the old --tl-surf-fog-scale "total fog budget" is GONE. It shifted this
	   layer's alpha without telling the legibility model (which measured the full
	   strength), so the model over-estimated the veil and under-deepened, while the
	   top bar / composer / menus lost half their backing with nobody measuring them.
	   The veil now always paints its full value and the model uses the same number. */
	background:
		linear-gradient(180deg, rgba(4, 10, 20, calc(0.30 * var(--tl-night-lift, 0))) 0%, rgba(4, 10, 20, calc(0.30 * var(--tl-night-lift, 0))) 100%),
		linear-gradient(180deg, rgba(120, 180, 240, 0.06) 0%, transparent 42%, rgba(2, 8, 18, 0.30) 100%);
}
/* v1.6.2: the fixed top-left "dawn burst" corner artwork was removed on user feedback
   (it looked like a permanent little sun on every wallpaper). The veil above still
   supplies the sky-light tint; nothing else is pinned to the top-left corner. */

/* ---- model picker: same glass pill as the composer ----
   Targets are runtime-stamped attributes (selector bridge), never build hashes. */
body[data-dsh-tianlight] [data-tl-model] {
	background: var(--tl-glass-fill) !important;
	-webkit-backdrop-filter: blur(var(--tl-glass-blur)) saturate(1.2);
	backdrop-filter: blur(var(--tl-glass-blur)) saturate(1.2);
	border: 0.5px solid var(--tl-glass-line) !important;
	border-radius: 999px !important;
	height: 26px;
	padding-inline: 11px !important;
	transition: background 140ms ease, border-color 140ms ease;
}
body[data-dsh-tianlight] [data-tl-model]:hover {
	border-color: var(--tl-accent) !important;
}
body[data-dsh-tianlight] [data-tl-model-label] {
	font-weight: 500;
	letter-spacing: 0.01em;
}
body[data-dsh-tianlight] [data-tl-model-effort] {
	opacity: 0.85;
}

/* ---- reasoning rheostat: a chrome-less luminous fader ----
   No capsule shell on purpose: a hairline of light plus a glowing bead reads as
   part of the wallpaper instead of one more pill in the tool row. Position comes
   from a real spring in JS, so the left/width properties must stay
   transition-free here or the rAF integration and CSS easing would fight. */
body[data-dsh-tianlight] [data-tl-rheo] {
	position: relative;
	box-sizing: border-box;
	width: 152px;
	height: 34px;
	flex: none;
	background: transparent;
	border: 0;
	touch-action: none;
	cursor: pointer;
	user-select: none;
	-webkit-user-select: none;
	transition: opacity 160ms ease;
}
body[data-dsh-tianlight] [data-tl-rheo]:focus-visible {
	outline: none;
}
body[data-dsh-tianlight] [data-tl-rheo][data-tl-busy] {
	opacity: 0.55;
}
body[data-dsh-tianlight] [data-tl-rheo][data-tl-rheo-empty] {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
	width: auto;
	height: 26px;
	padding: 0 11px;
	border-radius: 999px;
	background: var(--tl-glass-fill);
	border: 0.5px solid var(--tl-glass-line);
	-webkit-backdrop-filter: blur(var(--tl-glass-blur)) saturate(1.2);
	backdrop-filter: blur(var(--tl-glass-blur)) saturate(1.2);
	cursor: default;
	opacity: 1;
}
body[data-dsh-tianlight] [data-tl-rheo-empty-text] {
	font-size: 11px;
	line-height: 1;
	letter-spacing: 0.04em;
	color: var(--tl-ink-faint);
	white-space: nowrap;
	max-width: 300px;
	overflow: hidden;
	text-overflow: ellipsis;
}
body[data-dsh-tianlight] [data-tl-rheo-track] {
	position: absolute;
	left: 12px;
	right: 40px;
	top: 50%;
	height: 2px;
	margin-top: -1px;
	border-radius: 999px;
	background: linear-gradient(90deg, transparent 0%, var(--tl-line-strong) 18%, var(--tl-line-strong) 100%);
}
body[data-dsh-tianlight] [data-tl-rheo-fill] {
	position: absolute;
	left: 12px;
	top: 50%;
	height: 2px;
	margin-top: -1px;
	border-radius: 999px;
	background: linear-gradient(90deg, color-mix(in srgb, var(--tl-accent) 25%, white), var(--tl-accent));
	box-shadow: 0 0 10px color-mix(in srgb, var(--tl-accent) 70%, transparent);
	width: calc((100% - 52px) * var(--tl-rheo-pos, 0));
}
body[data-dsh-tianlight] [data-tl-rheo-halo] {
	position: absolute;
	top: 50%;
	left: calc(12px + (100% - 52px) * var(--tl-rheo-pos, 0));
	width: 34px;
	height: 34px;
	margin: -17px 0 0 -17px;
	border-radius: 50%;
	background: radial-gradient(circle, color-mix(in srgb, var(--tl-accent) 40%, transparent) 0%, transparent 66%);
	pointer-events: none;
}
body[data-dsh-tianlight] [data-tl-rheo-bead] {
	position: absolute;
	top: 50%;
	left: calc(12px + (100% - 52px) * var(--tl-rheo-pos, 0));
	width: 11px;
	height: 11px;
	margin: -5.5px 0 0 -5.5px;
	border-radius: 50%;
	background: #ffffff;
	box-shadow:
		0 0 0 1.5px color-mix(in srgb, var(--tl-accent) 85%, white),
		0 0 14px 2px color-mix(in srgb, var(--tl-accent) 60%, transparent),
		0 1px 3px rgba(10, 30, 60, 0.30);
	pointer-events: none;
	transition:
		transform 240ms cubic-bezier(0.34, 1.7, 0.5, 1),
		box-shadow 200ms ease;
}
body[data-dsh-tianlight] [data-tl-rheo]:hover [data-tl-rheo-bead] {
	transform: scale(1.25);
}
body[data-dsh-tianlight] [data-tl-rheo][data-tl-drag] [data-tl-rheo-bead] {
	transform: scale(1.45);
}
/* one expanding ring per detent change; the element is keyed so it restarts */
body[data-dsh-tianlight] [data-tl-rheo-pulse] {
	position: absolute;
	top: 50%;
	left: calc(12px + (100% - 52px) * var(--tl-rheo-pos, 0));
	width: 12px;
	height: 12px;
	margin: -6px 0 0 -6px;
	border-radius: 50%;
	border: 1.5px solid color-mix(in srgb, var(--tl-accent) 75%, white);
	pointer-events: none;
	animation: tl-rheo-ring 620ms cubic-bezier(0.2, 0.7, 0.2, 1) forwards;
}
@keyframes tl-rheo-ring {
	0% {
		transform: scale(0.6);
		opacity: 0.85;
	}
	70% {
		opacity: 0.25;
	}
	100% {
		transform: scale(3.1);
		opacity: 0;
	}
}
body[data-dsh-tianlight] [data-tl-rheo-label] {
	position: absolute;
	right: 10px;
	top: 50%;
	transform: translateY(-50%);
	font-size: 11px;
	line-height: 1;
	letter-spacing: 0.05em;
	color: var(--tl-ink-soft);
	pointer-events: none;
	animation: tl-rheo-pop 420ms cubic-bezier(0.34, 1.6, 0.5, 1);
}
@keyframes tl-rheo-pop {
	0% {
		transform: translateY(-50%) translateY(3px) scale(0.86);
		opacity: 0.3;
	}
	60% {
		transform: translateY(-50%) translateY(-1px) scale(1.06);
		opacity: 1;
	}
	100% {
		transform: translateY(-50%) scale(1);
		opacity: 1;
	}
}
body[data-dsh-tianlight] [data-tl-rheo][data-tl-drag] [data-tl-rheo-label] {
	color: var(--tl-accent);
}
@media (prefers-reduced-motion: reduce) {
	body[data-dsh-tianlight] [data-tl-rheo-pulse],
	body[data-dsh-tianlight] [data-tl-rheo-label] {
		animation: none;
	}
}



`;
		//#endregion
