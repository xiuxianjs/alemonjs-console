// src/features/groups/render.ts
let active = 0;
let drained;
let closing;
function closeRenderer() {
	if (closing) return closing;
	closing = (active ? new Promise((resolve) => {
		drained = resolve;
	}) : Promise.resolve()).finally(() => {
		closing = void 0;
	});
	return closing;
}
async function renderCard(card, footer = "群聊管理", type = "webp", platform) {
	while (closing) await closing;
	active++;
	try {
		const [{ renderComponentIsHtmlToBuffer }, { CardView }] = await Promise.all([import("jsxp"), import("./card-view.js")]);
		const image = await renderComponentIsHtmlToBuffer(CardView, {
			card,
			footer,
			platform
		}, {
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
		}
	}
}

export { closeRenderer, renderCard };