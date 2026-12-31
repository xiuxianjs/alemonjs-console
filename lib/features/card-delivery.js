import { renderCard } from "./groups/render.js";
import { Format, ResultCode, getConfigValue, useMedia, useMessage } from "alemonjs";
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
function commandText(text) {
	const apps = getConfigValue().apps;
	const app = apps && !Array.isArray(apps) && apps["alemonjs-console"];
	const policy = app && typeof app === "object" && app.command;
	return policy && text.startsWith("/") ? policy.prefix + (policy.space ? " " : "") + text.slice(1) : text;
}
const platformCallbacks = (platform) => platform === "qq-bot";
function layoutButtons(buttons, keyboard, limits = {}) {
	const seen = /* @__PURE__ */ new Set();
	const rows = [];
	const overflow = [];
	const columns = Math.min(5, limits.maxColumns ?? 5);
	const maxRows = Math.min(5, limits.maxRows ?? 5);
	const maxButtons = Math.min(columns * maxRows, limits.maxButtons ?? 25);
	let used = 0;
	let width = 0;
	let previous;
	for (const button of buttons) {
		const { type } = button;
		if (type === "call" && (!keyboard.issue || limits.permissions === false || (limits.callbackBytes ?? Infinity) < 40)) continue;
		const value = type === "command" ? commandText(keyboard.command(button)) : button.command;
		const key = type + ":" + value;
		if (!value.trim() || seen.has(key)) continue;
		seen.add(key);
		const label = titles.get(button.title) ?? button.title;
		const size = Array.from(label).length + 1;
		const last = rows.at(-1);
		const newRow = !last || type !== previous || last.length >= Math.min(columns, type === "call" ? 2 : 3) || type === "command" && width + size > 12;
		if (used >= maxButtons || newRow && rows.length >= maxRows || type === "command" && Buffer.byteLength(value) > (limits.callbackBytes ?? Infinity)) {
			if (type === "command") overflow.push(value);
			continue;
		}
		if (newRow) {
			rows.push([]);
			width = 0;
		}
		const data = type === "command" ? value : keyboard.issue(button);
		rows[rows.length - 1].push([
			label,
			data,
			type
		]);
		previous = type;
		width += size;
		used++;
	}
	return {
		rows,
		overflow
	};
}
function cardButtons(buttons, actor, keyboard) {
	return buttonGroup(layoutButtons(buttons, keyboard).rows, actor);
}
function buttonGroup(rows, actor) {
	const group = Format.createButtonGroup();
	rows.forEach((row, index) => {
		group.addRow();
		for (const [title, data, type] of row) group.addButton(title, data, {
			type,
			commandTarget: false,
			autoEnter: type === "command",
			style: index === 0 ? "blue" : "gray",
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
	const { source, card, footer, actor, keyboard: actions, commands, authorize, direct, delivered } = options;
	const media = actions && card.buttons.length ? useMedia(source)[0] : void 0;
	const [image, capabilities] = await Promise.all([card.text ? void 0 : renderCard(card, footer, "webp", source.Platform).catch(() => void 0), media?.capabilities().catch(() => null)]);
	const caps = capabilities?.data?.combinations;
	const limits = caps?.buttonGroup;
	const native = actions && !limits?.asText && limits?.placement !== "text";
	const nativeImage = caps?.image?.buttonGroup === true || source.Platform === "qq-bot" && !caps;
	const imageKeys = native && nativeImage && !limits?.textFor?.includes("image") && limits?.maxImages !== 0;
	const markdownKeys = native && !imageKeys && caps?.markdown?.buttonGroup === true;
	const message = useMessage(source)[0];
	const plainCommands = [...new Set(commands.map(commandText))];
	const attempts = [];
	if (image) {
		if (imageKeys || markdownKeys) attempts.push("imageKeys");
		attempts.push("image");
	}
	const textKeyboard = caps?.text?.buttonGroup === true;
	const markdownReply = card.text && !textKeyboard && caps?.markdown?.buttonGroup === true;
	if (native && (textKeyboard || markdownReply || card.text && !caps && source.Platform === "qq-bot")) attempts.push("textKeys");
	let skipImage = false;
	for (const attempt of attempts) {
		if (skipImage && attempt === "image") continue;
		const text = attempt === "textKeys";
		const format = Format.create();
		const layout = attempt !== "image" && actions ? layoutButtons(card.buttons, text && !card.text ? { command: actions.command } : actions, limits) : void 0;
		if (layout && !layout.rows.length) continue;
		if (text) {
			const missing = layout?.overflow.filter((command) => !options.fallback.split("\n").includes(command)) ?? [];
			const content = [card.text && layout?.rows.flat().length === card.buttons.length ? card.text : options.fallback, ...missing].join("\n");
			if (markdownReply) {
				const md = Format.createMarkdown();
				md.addContent(content);
				format.addMarkdown(md);
			} else format.addText(content);
		} else if (layout && markdownKeys && media && image) {
			const md = Format.createMarkdown();
			const { width, height } = imageSize(image);
			md.addImage(media.create({ data: image.toString("base64") }), {
				width,
				height
			});
			const body = [card.caption, ...layout.overflow].filter(Boolean);
			if (body.length) md.addContent("\n" + body.join("\n"));
			format.addMarkdown(md);
		} else if (image) {
			format.addImage(image);
			const hints = layout ? layout.overflow : media || card.layout === "cleanup" ? plainCommands : [];
			const body = [card.caption, ...hints].filter(Boolean);
			if (body.length) format.addText(body.join("\n"));
		}
		if (layout) format.addButtonGroup(buttonGroup(layout.rows, limits?.permissions === false ? "" : actor));
		const mode = text ? "text" : layout ? "buttons" : "image";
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
		if (attempt === "imageKeys") skipImage = !retryReasons.has(first.media?.reason ?? "");
	}
}

export { buttonGroup, cardButtons, commandText, deliverCard, layoutButtons, platformCallbacks, replyTarget };