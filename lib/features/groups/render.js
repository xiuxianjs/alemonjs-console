// src/features/groups/render.ts
let picture;
let idle;
let active = 0;
let drained;
let closing;
function closeRenderer() {
	if (closing) return closing;
	clearTimeout(idle);
	closing = (active ? new Promise((resolve) => {
		drained = resolve;
	}) : Promise.resolve()).then(async () => {
		const current = picture;
		picture = void 0;
		await current?.dispose();
	}).finally(() => {
		closing = void 0;
	});
	return closing;
}
async function renderCard(card, footer = "群聊管理", type = "webp", platform) {
	while (closing) await closing;
	clearTimeout(idle);
	active++;
	try {
		const [{ Picture }, { CardView }, { createElement }] = await Promise.all([
			import("jsxp"),
			import("./card-view.js"),
			import("react")
		]);
		const image = await (picture ??= new Picture()).screenshot({ component: createElement(CardView, {
			card,
			footer,
			platform
		}) }, {
			preferredEngine: "shotium",
			shotium: {
				viewport: {
					width: 820,
					height: 300
				},
				scale: 1
			},
			selector: "body",
			screenshot: { type },
			timeoutMs: 1e4
		});
		if (!image?.length) throw Error("控制台卡片渲染失败");
		return image;
	} finally {
		active--;
		if (!active && drained) {
			drained();
			drained = void 0;
		} else if (!active && picture) idle = setTimeout(() => void closeRenderer().catch(() => {}), 15e3).unref();
	}
}

export { closeRenderer, renderCard };