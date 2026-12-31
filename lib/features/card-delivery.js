import { renderCard } from "./groups/render.js";
import { Format, ResultCode, useMedia, useMessage } from "alemonjs";
import { imageSize } from "image-size";

// src/features/card-delivery.ts
function replyTarget(event) {
	if (event.name === "interaction.create" || event.name === "private.interaction.create") return { eventId: event.EventId || event.MessageId };
	return event.Platform === "qq-bot" && event.MessageId ? { replyId: event.MessageId } : {};
}
const titles = /* @__PURE__ */ new Map([
	["我的群名片", "群名片"],
	["群聊年度报告", "群年报"],
	["我的年度报告", "我的年报"]
]);
function cardButtons(buttons, actor, issue) {
	const group = Format.createButtonGroup();
	const columns = buttons.every((b) => Array.from(b.title).length <= 2) ? 3 : 2;
	buttons.slice(0, columns * 5).forEach((button, index) => {
		if (index % columns === 0) group.addRow();
		group.addButton(titles.get(button.title) ?? button.title, issue(button), {
			type: "call",
			style: index < columns ? "blue" : "gray",
			rawData: {},
			permission: actor ? {
				type: 0,
				userIds: [actor]
			} : { type: 1 }
		});
	});
	return group;
}
const retryReasons = /* @__PURE__ */ new Set([
	"MESSAGE_COMBINATION_UNSUPPORTED",
	"MEDIA_QUOTA_EXCEEDED",
	"MEDIA_USAGE_UNSUPPORTED"
]);
async function deliverCard(options) {
	const { source, card, footer, actor, issue, commands, authorize, direct, delivered } = options;
	const media = source.Platform === "qq-bot" && issue && card.buttons.length ? useMedia(source)[0] : void 0;
	const [image, capabilities] = await Promise.all([renderCard(card, footer, "webp", source.Platform).catch(() => void 0), media?.capabilities().catch(() => null)]);
	const caps = capabilities?.data?.combinations;
	const keyboard = media && !caps?.buttonGroup?.asText && (caps?.image?.buttonGroup !== false || caps?.markdown?.buttonGroup === true);
	if (!image) return;
	const message = useMessage(source)[0];
	for (const buttons of keyboard ? [true, false] : [false]) {
		const format = Format.create();
		if (buttons && media && caps?.image?.buttonGroup === false) {
			const md = Format.createMarkdown();
			const { width, height } = imageSize(image);
			md.addImage(media.create({ data: image.toString("base64") }), {
				width,
				height
			});
			format.addMarkdown(md);
		} else {
			format.addImage(image);
			if (!buttons && (media || card.layout === "cleanup") && commands.length) format.addText(commands.join("\n"));
		}
		if (buttons && issue) format.addButtonGroup(cardButtons(card.buttons, actor, issue));
		const mode = buttons ? "buttons" : "image";
		authorize?.();
		let receipts;
		try {
			receipts = direct ? await direct(format) : await message.send({
				format,
				...replyTarget(source),
				strategy: "strict"
			});
		} catch {
			return {
				state: "unconfirmed",
				mode,
				code: void 0
			};
		}
		delivered?.(receipts);
		if (receipts.some((r) => r.code === ResultCode.Ok)) return {
			state: "confirmed",
			mode
		};
		const first = receipts.length === 1 ? receipts[0] : void 0;
		if (!(first && (first.media?.stage === "prepare" || first.media?.rejectedBeforeDelivery === true || first.message === "媒体上传失败"))) return {
			state: "unconfirmed",
			mode,
			code: first?.code
		};
		if (!buttons || !retryReasons.has(first.media?.reason ?? "")) return;
	}
}

export { cardButtons, deliverCard, replyTarget };