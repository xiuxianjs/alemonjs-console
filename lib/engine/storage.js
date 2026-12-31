import { atomic } from "./files.js";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ConsoleError, assetFile, check, home, validateBlocks, validateImage, validatePermission } from "alemonjs/panel";

// src/engine/storage.ts
const storedAsset = (id) => existsSync(assetFile(id));
function string(value, max) {
	check(typeof value === "string" && value.length <= max, "文本无效或过长");
	return value;
}
function validateRules(input, hasAsset = storedAsset) {
	check(Array.isArray(input) && input.length <= 300, "最多保存 300 条指令");
	const names = /* @__PURE__ */ new Set();
	let hasHelp = false;
	const result = input.map((item) => {
		check(item && Array.isArray(item.aliases) && item.aliases.length <= 20, "请检查别名，最多 20 个");
		const [trigger, ...aliases] = [item.trigger, ...item.aliases].map((value) => {
			const name = string(value, 100).trim();
			check(name && !/[\r\n]/.test(name) && !names.has(name), "触发词不能为空、重复或换行");
			names.add(name);
			return name;
		});
		const permission = item.permission === null || item.permission === void 0 ? {} : { permission: validatePermission(item.permission) };
		const text = string(item.blocks !== void 0 ? "" : item.text, 4e3);
		const image = string(item.blocks !== void 0 ? "" : item.image, 2048);
		validateImage(image, hasAsset);
		const { enabled, help } = item;
		const automatic = item.blocks !== void 0 ? false : item.automatic;
		check([
			enabled,
			help,
			automatic
		].every((x) => typeof x === "boolean") && (!automatic || help) && (!help || !hasHelp), "帮助设置无效");
		if (help) hasHelp = true;
		if (item.blocks !== void 0) {
			const blocks = validateBlocks(item.blocks, hasAsset);
			return {
				...permission,
				trigger,
				aliases,
				text: "",
				image: "",
				enabled,
				help,
				automatic: false,
				blocks
			};
		}
		check(text.trim() || image || automatic, "请添加文字或图片");
		return {
			...permission,
			trigger,
			aliases,
			text,
			image,
			enabled,
			help,
			automatic
		};
	});
	check(Buffer.byteLength(JSON.stringify(result)) < 9e5, "内容超过总容量限制");
	return result;
}
const rulesFile = () => join(home(), "operations", "commands", "rules.json");
let cache;
function index(file, rules) {
	const lookup = /* @__PURE__ */ new Map();
	for (const rule of rules) if (rule.enabled) for (const name of [rule.trigger, ...rule.aliases]) lookup.set(name, rule);
	return cache = {
		file,
		rules,
		lookup
	};
}
function content(refresh = false) {
	const file = rulesFile();
	if (!refresh && cache?.file === file) return cache;
	if (!existsSync(file)) return index(file, []);
	try {
		const stored = JSON.parse(readFileSync(file, "utf8"));
		check(stored.version === 1, "未知版本");
		return index(file, validateRules(stored.rules));
	} catch {
		index(file, []);
		throw new ConsoleError("规则文件异常，请检查 rules.json，已禁止覆盖", 409);
	}
}
function saveRules(input) {
	const file = rulesFile();
	const rules = validateRules(input);
	atomic(file, JSON.stringify({
		version: 1,
		rules
	}, null, 2));
	index(file, rules);
}

export { content, saveRules, validateRules };