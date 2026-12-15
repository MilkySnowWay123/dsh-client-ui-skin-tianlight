		//#region reasoning rheostat
		// v0.5.0：滑杆的所有可见文案走 i18n；组件内用 useTl5I18n()，语言变化即时重渲染。
		registerTl5Strings({
			zh: {
				"rheo.label": "推理等级",
				"rheo.slider": "推理等级",
				"rheo.titleValue": "推理等级：{label}",
				"rheo.empty": "推理 · 未就绪",
				"rheo.emptyTitle": "推理等级：未读取到当前会话的模型选择",
				"rheo.faultTitle": "推理等级：{reason}",
				"rheo.emptyReason": "推理 · {reason}",
				"rheo.fault.noEfforts": "无档位",
				"rheo.fault.loading": "读取中",
				"rheo.fault.noRemote": "未连接",
				"rheo.fault.error": "读取失败",
				"rheo.fault.rejected": "被拒绝",
				"rheo.level.minimal": "极简",
				"rheo.level.low": "低",
				"rheo.level.medium": "中",
				"rheo.level.high": "高",
				"rheo.level.max": "最高",
				"rheo.level.none": "关闭",
				"rheo.error.notMounted": "模型目录尚未挂载",
			},
			en: {
				"rheo.label": "Reasoning level",
				"rheo.slider": "Reasoning level",
				"rheo.titleValue": "Reasoning level: {label}",
				"rheo.empty": "Reasoning · not ready",
				"rheo.emptyTitle": "Reasoning level: no model selection for this session",
				"rheo.faultTitle": "Reasoning level: {reason}",
				"rheo.emptyReason": "Reasoning · {reason}",
				"rheo.fault.noEfforts": "No levels",
				"rheo.fault.loading": "Loading",
				"rheo.fault.noRemote": "Not connected",
				"rheo.fault.error": "Read failed",
				"rheo.fault.rejected": "Rejected",
				"rheo.level.minimal": "Minimal",
				"rheo.level.low": "Low",
				"rheo.level.medium": "Medium",
				"rheo.level.high": "High",
				"rheo.level.max": "Max",
				"rheo.level.none": "Off",
				"rheo.error.notMounted": "model catalog is not mounted yet",
			},
		});

		/**
		 * A draggable detent rail for the session's reasoning effort, mounted beside
		 * the composer's existing controls.
		 *
		 * It is strictly additive and fail-safe: it reads the live selection from the
		 * `modelSelection` projection, writes through the same `session.selectModel`
		 * remote the shipped picker uses, and renders `null` when any of that is
		 * unavailable. A missing hook or a failed catalog never disturbs the composer.
		 */
		function installEffortRheostat(ctx) {
			if (React === null) {
				note("rheostat:react-missing");
				return () => {};
			}
			if (typeof ctx.inject !== "function") {
				note("rheostat:no-inject");
				return () => {};
			}
			// `slots` is published by a plugin that activates AFTER this one, so an eager
			// ctx.get('slots') during apply() is undefined on every boot and the control
			// silently never registered. Wait for the service instead of probing once.
			return ctx.inject(["slots"], (scoped) => {
				const slots = scoped.get("slots");
				if (slots === undefined) {
					note("rheostat:slots-missing");
					return () => {};
				}
				return registerRheostat(scoped, slots);
			});
		}

		function registerRheostat(ctx, slots) {
			// `remote` is a guarded context property, and ctx.inject(["remote"]) never fires
			// for it. The legal ways in: the loader injection declared in package.json
			// (dsh.client.inject -> api-remotes), a dotted "remote.session" service key, or
			// a guarded get(). Probe every path and use whichever answers.
			let remoteScope = null;
			let sessionScope = null;
			const disposeRemote = ctx.inject(["remote"], (scoped) => {
				remoteScope = scoped;
				return () => {
					remoteScope = null;
				};
			});
			const disposeSession = ctx.inject(["remote.session"], (scoped) => {
				sessionScope = scoped;
				return () => {
					sessionScope = null;
				};
			});
			// DSH 0.3.0 moved the model catalog off the Session Remote: `remote.session.
			// modelCatalog()` no longer exists, the catalog is `remote.models.catalog()`.
			// Keep both behind one resolver so one build serves 0.2.x and 0.3.x.
			let modelsScope = null;
			const disposeModels = ctx.inject(["remote.models"], (scoped) => {
				modelsScope = scoped;
				return () => {
					modelsScope = null;
				};
			});
			/** The session remote namespace: the object carrying modelCatalog/selectModel. */
			const resolveRemoteSession = () => {
				if (sessionScope !== null) {
					try {
						const direct = sessionScope.get("remote.session");
						if (direct !== undefined) return direct;
					} catch {
						// fall through to the next path
					}
				}
				if (remoteScope !== null) {
					try {
						const viaScope = remoteScope.remote;
						if (viaScope?.session !== undefined) return viaScope.session;
					} catch {
						// fall through
					}
				}
				for (const key of ["remote.session", "remote"]) {
					try {
						const value = ctx.get(key);
						if (value?.modelCatalog !== undefined) return value;
						if (value?.session?.modelCatalog !== undefined) return value.session;
					} catch {
						// guarded access; keep probing
					}
				}
				return undefined;
			};
			/** The models remote namespace (DSH 0.3.0+): the object carrying catalog(). */
			const resolveRemoteModels = () => {
				if (modelsScope !== null) {
					try {
						const direct = modelsScope.get("remote.models");
						if (direct !== undefined) return direct;
					} catch {
						// fall through to the next path
					}
				}
				if (remoteScope !== null) {
					try {
						const viaScope = remoteScope.remote;
						if (viaScope?.models !== undefined) return viaScope.models;
					} catch {
						// fall through
					}
				}
				for (const key of ["remote.models", "remote"]) {
					try {
						const value = ctx.get(key);
						if (typeof value?.catalog === "function") return value;
						if (typeof value?.models?.catalog === "function") return value.models;
					} catch {
						// guarded access; keep probing
					}
				}
				return undefined;
			};

			/** Rail insets in px; must match [data-tl-rheo-track] in the stylesheet. */
			const RAIL_LEFT = 12;
			const RAIL_RIGHT = 40;
			// 失败原因 / 档位标签都存 key，渲染时再翻译（语言切换无需重建组件）。
			const FAULT_KEYS = {
				loading: "rheo.fault.loading",
				"no-remote": "rheo.fault.noRemote",
				error: "rheo.fault.error",
				rejected: "rheo.fault.rejected",
				"no-efforts": "rheo.fault.noEfforts",
			};
			const LABEL_KEYS = {
				minimal: "rheo.level.minimal",
				low: "rheo.level.low",
				medium: "rheo.level.medium",
				high: "rheo.level.high",
				max: "rheo.level.max",
				none: "rheo.level.none",
			};

			/**
			 * Effort levels for the selected model, read from the host catalog.
			 * @returns `{ ids, names, defaultEffort }`, or null when this model declares none.
			 *
			 * The catalog is NOT a flat group list: every entry is `{ kind, group }`, and
			 * the value to send back is `effort.id` (not a guessed label). Both mistakes
			 * made the control write values the host rejected, so the level never changed.
			 */
			const readEfforts = (catalog, selection) => {
				const groups = catalog?.groups;
				if (!Array.isArray(groups) || selection === null) return null;
				const collect = (model) => {
					const efforts = model?.reasoning?.efforts;
					if (!Array.isArray(efforts) || efforts.length < 2) return null;
					const ids = [];
					const names = {};
					for (const effort of efforts) {
						if (typeof effort === "string") {
							ids.push(effort);
							continue;
						}
						if (typeof effort?.id !== "string") continue;
						ids.push(effort.id);
						if (typeof effort.name === "string" && effort.name !== "") names[effort.id] = effort.name;
					}
					if (ids.length < 2) return null;
					const defaultEffort =
						typeof model.reasoning?.defaultEffort === "string" ? model.reasoning.defaultEffort : null;
					return { ids, names, defaultEffort };
				};
				const flat = [];
				for (const entry of groups) {
					const group = entry?.group === undefined ? entry : entry.group;
					for (const model of group?.models ?? []) flat.push({ group, model });
				}
				// Exact provider+model first...
				for (const { group, model } of flat) {
					if (group?.id !== selection.provider || model?.id !== selection.model) continue;
					const found = collect(model);
					if (found !== null) return found;
				}
				// ...then model alone: a provider id may be aliased between the settings
				// file and the live registry, and refusing the match hid a valid scale.
				for (const { model } of flat) {
					if (model?.id !== selection.model) continue;
					const found = collect(model);
					if (found !== null) return found;
				}
				return null;
			};

			function Rheostat(props) {
				const { t } = useTl5I18n();
				const sessionId = props.sessionId;
				const useProjection = props.useProjection;
				const snapshot = typeof useProjection === "function" ? useProjection("modelSelection") : null;
				const selection = snapshot?.next ?? snapshot?.lastUsed ?? null;

				// Empty until the host catalog answers. Sending guessed effort ids was exactly
				// what made the control look alive while the level never changed.
				const [levels, setLevels] = React.useState([]);
				const [labels, setLabels] = React.useState({});
				const [defaultEffort, setDefaultEffort] = React.useState(null);
				// Some conversations have no explicit selection yet. The catalog carries the
				// default one, which is what the host would use anyway — falling back to it
				// is why this no longer renders "未就绪" in a fresh chat.
				const [catalogDefault, setCatalogDefault] = React.useState(null);
				// Why the scale is missing, surfaced in the placeholder so the failure names
				// itself instead of needing devtools.
				const [fault, setFault] = React.useState("loading");
				const [busy, setBusy] = React.useState(false);
				// The continuous position is written straight to the DOM node. Driving it
				// through React state re-rendered the component every frame, which is what
				// made the motion stutter; React now re-renders only on discrete changes.
				const dragRef = React.useRef(null);
				// `draggingRef` is the ONLY authority for whether pointer moves count.
				const draggingRef = React.useRef(false);
				const [held, setHeld] = React.useState(false);
				// Seeded lazily inside the effect: committedPos is declared further down, so
				// referencing it in a useRef initializer would hit the temporal dead zone.
				const springRef = React.useRef(null);
				const railRef = React.useRef(null);
				const applyPos = React.useCallback((value) => {
					const node = railRef.current;
					if (node === null) return;
					// A non-finite value invalidates `left: calc(...)`, which collapses the rail
					// into a distorted layout — sanitize before it reaches the stylesheet.
					const safe = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
					node.style.setProperty("--tl-rheo-pos", String(safe));
				}, []);

				const active = selection ?? catalogDefault;
				const provider = active?.provider;
				const model = active?.model;

				// Switching conversations reuses the same component instance. Without this
				// reset the previous session's scale, fault text and drag state leak into
				// the new one, which is exactly how the control "breaks in another chat".
				const sessionRef = React.useRef(sessionId);
				React.useEffect(() => {
					if (sessionRef.current === sessionId) return;
					sessionRef.current = sessionId;
					setLevels([]);
					setLabels({});
					setDefaultEffort(null);
					setFault("loading");
					setDragIndex(null);
					setBusy(false);
					springRef.current = null;
				}, [sessionId]);

				React.useEffect(() => {
					let alive = true;
					let attempt = 0;
					let timer = 0;

					const run = async () => {
						if (!alive) return;
						try {
							const session = resolveRemoteSession();
							const models = resolveRemoteModels();
							// `remote.session` / `remote.models` are mounted asynchronously by the
							// api-remotes plugin: running once was a race that always lost, and the
							// failure looked final. DSH 0.2.x exposes the catalog on session; 0.3.0
							// exposes it on the models Remote (same {ok,value:{default,groups}} shape).
							const loadCatalog =
								typeof session?.modelCatalog === "function"
									? () => session.modelCatalog()
									: typeof models?.catalog === "function"
										? () => models.catalog()
										: null;
							if (loadCatalog === null) {
								throw new Error(TL_T("rheo.error.notMounted"));
							}
							const response = await loadCatalog();
							if (!alive) return;
							if (response?.ok !== true) {
								setFault("rejected");
								return;
							}
							const def = response.value?.default;
							const defaultSelection =
								def !== undefined && typeof def.provider === "string" && typeof def.model === "string"
									? {
											provider: def.provider,
											model: def.model,
											// The host also reports which effort it would apply; dropping it
											// made the knob guess between the model default and the highest.
											reasoningEffort: typeof def.reasoningEffort === "string" ? def.reasoningEffort : undefined,
										}
									: null;
							if (alive) setCatalogDefault(defaultSelection);
							const chosen = selection !== null ? selection : defaultSelection;
							const found =
								chosen === null ? null : readEfforts(response.value, { provider: chosen.provider, model: chosen.model });
							if (found === null) {
								setFault("no-efforts");
								return;
							}
							setFault(null);
							setLevels(found.ids);
							setLabels(found.names);
							setDefaultEffort(found.defaultEffort);
						} catch (error) {
							if (!alive) return;
							attempt += 1;
							if (attempt <= 12) {
								timer = window.setTimeout(run, 500);
								return;
							}
							const message = error instanceof Error ? error.message : String(error);
							setFault("err:" + message);
						}
					};

					void run();
					return () => {
						alive = false;
						if (timer !== 0) window.clearTimeout(timer);
					};
				}, [provider, model, sessionId]);

				// Null-safe derivation so every hook below runs on every render: a component
				// may not return before its hooks, or React rejects the changing count.
				const currentIndex =
					active === null || levels.length === 0
						? 0
						: Math.max(
								0,
								levels.indexOf(
									active.reasoningEffort ?? defaultEffort ?? levels[levels.length - 1],
								),
							);
				const steps = levels.length - 1;
				const committedPos = steps > 0 ? currentIndex / steps : 0;
				const dragging = held;
				// Only the detent index re-renders (label + aria); the continuous position
				// lives in the node's custom property.
				const [dragIndex, setDragIndex] = React.useState(null);
				const nearest = dragIndex === null ? currentIndex : dragIndex;
				const [pulse, setPulse] = React.useState(0);
				React.useEffect(() => {
					setPulse((n) => n + 1);
				}, [nearest]);
				React.useEffect(() => {
					if (dragging) return undefined;
					if (springRef.current === null) springRef.current = { pos: committedPos, vel: 0 };
					// Paint the seeded position before the first frame so the bead never
					// appears at the left edge and then jump into place.
					applyPos(springRef.current.pos);
					let raf = 0;
					// Near-critical damping (zeta ~0.96): a short overshoot, then settle.
					// Lower damping / higher stiffness is what made it wobble violently.
					const stiffness = 170;
					const damping = 25;
					const dt = 1 / 60;
					let pos = springRef.current.pos;
					let vel = 0;
					const step = () => {
						const target = committedPos;
						vel += ((target - pos) * stiffness - vel * damping) * dt;
						pos += vel * dt;
						const settled = Math.abs(target - pos) < 0.001 && Math.abs(vel) < 0.001;
						springRef.current = { pos: settled ? target : pos, vel: settled ? 0 : vel };
						applyPos(settled ? target : pos);
						if (!settled) raf = requestAnimationFrame(step);
					};
					raf = requestAnimationFrame(step);
					return () => cancelAnimationFrame(raf);
				}, [committedPos, dragging, applyPos]);

				// All hooks are above this line: an early return before any hook would make
				// the hook count change when the selection arrives, which React rejects.
				// Every non-working state renders something legible: a hairline at low
				// opacity is invisible on a bright wallpaper, which is how the control
				// appeared to "not exist" instead of reporting why.
				const faultReason = () => {
					if (typeof fault === "string" && fault.startsWith("err:")) return fault.slice(4);
					const key = fault === null || fault === undefined ? undefined : FAULT_KEYS[fault];
					return key === undefined ? t("rheo.fault.noEfforts") : t(key);
				};
				if (active === null || sessionId === undefined) {
					return React.createElement(
						"div",
						{ "data-tl-rheo": "", "data-tl-rheo-empty": "", title: t("rheo.emptyTitle") },
						React.createElement("span", { "data-tl-rheo-empty-text": "" }, t("rheo.empty")),
					);
				}
				if (levels.length < 2) {
					const reason = faultReason();
					return React.createElement(
						"div",
						{ "data-tl-rheo": "", "data-tl-rheo-empty": "", title: t("rheo.faultTitle", { reason }) },
						React.createElement("span", { "data-tl-rheo-empty-text": "" }, t("rheo.emptyReason", { reason })),
					);
				}

				const commit = (target) => {
					if (busy || target === currentIndex) return;
					const session = resolveRemoteSession();
					if (typeof session?.selectModel !== "function") {
						note("rheostat:write-unavailable");
						return;
					}
					setBusy(true);
					Promise.resolve(
						session.selectModel({
							sessionId,
							provider: active.provider,
							model: active.model,
							reasoningEffort: levels[target],
						}),
					)
						.catch(() => {})
						.finally(() => setBusy(false));
				};

				const ratioAt = (clientX) => {
					const rail = railRef.current;
					if (rail === null) return committedPos;
					const rect = rail.getBoundingClientRect();
					const usable = rect.width - RAIL_LEFT - RAIL_RIGHT;
					if (usable <= 0) return committedPos;
					return Math.min(1, Math.max(0, (clientX - rect.left - RAIL_LEFT) / usable));
				};

				const onPointerDown = (event) => {
					if (event.button !== undefined && event.button !== 0) return;
					draggingRef.current = true;
					setHeld(true);
					railRef.current?.setPointerCapture?.(event.pointerId);
					const ratio = ratioAt(event.clientX);
					dragRef.current = ratio;
					applyPos(ratio);
					setDragIndex(steps > 0 ? Math.round(ratio * steps) : 0);
					event.preventDefault();
				};
				const onPointerMove = (event) => {
					// Only the held pointer moves the control; after release the spring owns it.
					if (!draggingRef.current) return;
					const ratio = ratioAt(event.clientX);
					dragRef.current = ratio;
					applyPos(ratio);
					const index = steps > 0 ? Math.round(ratio * steps) : 0;
					setDragIndex((current) => (current === index ? current : index));
				};
				const onPointerUp = (event) => {
					railRef.current?.releasePointerCapture?.(event.pointerId);
					const wasHeld = draggingRef.current;
					draggingRef.current = false;
					setHeld(false);
					const releasePos = dragRef.current;
					dragRef.current = null;
					setDragIndex(null);
					if (!wasHeld || releasePos === null) return;
					const target = steps > 0 ? Math.round(Math.min(1, Math.max(0, releasePos)) * steps) : 0;
					// Hand the exact release point to the spring so the settle starts where the
					// finger left off instead of snapping first.
					springRef.current = { pos: releasePos, vel: 0 };
					applyPos(releasePos);
					if (target !== currentIndex) commit(target);
				};

				const effortLabel = (id) => {
					const name = labels[id];
					if (typeof name === "string" && name !== "") return name;
					const key = LABEL_KEYS[id];
					return key === undefined ? String(id) : t(key);
				};
				const label = effortLabel(levels[currentIndex]);
				const activeLabel = effortLabel(levels[nearest]);
				return React.createElement(
					"div",
					{
						ref: railRef,
						"data-tl-rheo": "",
						"data-tl-busy": busy ? "" : undefined,
						"data-tl-drag": dragging ? "" : undefined,
						role: "slider",
						tabIndex: 0,
						"aria-label": t("rheo.slider"),
						"aria-valuemin": 0,
						"aria-valuemax": steps,
						"aria-valuenow": nearest,
						"aria-valuetext": activeLabel,
						title: t("rheo.titleValue", { label }),
						onPointerDown,
						onPointerMove,
						onPointerUp,
						onPointerCancel: onPointerUp,
						onKeyDown: (event) => {
							if (event.key === "ArrowRight" || event.key === "ArrowUp") {
								event.preventDefault();
								commit(Math.min(steps, currentIndex + 1));
							} else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
								event.preventDefault();
								commit(Math.max(0, currentIndex - 1));
							}
						},
					},
					React.createElement("span", { "data-tl-rheo-track": "" }),
					React.createElement("span", { "data-tl-rheo-fill": "" }),
					React.createElement("span", { "data-tl-rheo-halo": "" }),
					React.createElement("span", { "data-tl-rheo-bead": "" }),
					React.createElement("span", { key: "p" + pulse, "data-tl-rheo-pulse": "" }),
					React.createElement("span", { key: "l" + nearest, "data-tl-rheo-label": "" }, activeLabel),
				);
			}

			const disposeSlots = slots.inject("conversation.input.right", () => {
				return slots.register(
					{ name: "conversation.input.right", id: "ui-skin-tianlight:rheostat", order: -10 },
					Rheostat,
				);
			});
			// Both scopes are owned by this activation; leaking either leaves a stale
			// remote scope or a registered cell behind after the skin is switched off.
			return () => {
				if (typeof disposeSlots === "function") disposeSlots();
				if (typeof disposeRemote === "function") disposeRemote();
				if (typeof disposeSession === "function") disposeSession();
				if (typeof disposeModels === "function") disposeModels();
			};
		}
		//#endregion
