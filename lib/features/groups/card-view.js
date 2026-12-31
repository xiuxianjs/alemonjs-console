import { Harbor, Icon, topics } from "../../img/views/Harbor.js";
import { QQ, QQBadge, QQIcon, qqStyles } from "../../img/qq/QQ.js";
import { css } from "../../img/views/style.js";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";

// src/features/groups/card-view.tsx
const layout = `
html,body{width:820px}
body>div{width:1000px;zoom:.82}
.tool>div,.score{min-width:0}
.score{max-width:44%}
main>section+section{margin-top:20px}
.chart{display:flex;align-items:end;gap:6px;height:120px;padding-bottom:14px}
.chart i{flex:1;background:var(--sky);border-radius:5px}
`;
const aliases = new Map(Object.entries({
	群管统计: "发言榜",
	管理员: "群成员",
	平台黑名单: "黑名单",
	授权: "群成员",
	撤权: "群成员",
	刷新成员: "群成员",
	重新验证: "验证状态",
	绕过验证: "验证放行",
	踢人: "移出成员",
	平台拉黑: "拉黑成员",
	平台解除拉黑: "解除拉黑",
	解除全员禁言: "全员解禁",
	禁言: "成员禁言",
	解禁: "解除禁言",
	撤回消息: "群管面板",
	柠檬帮助: "群管帮助",
	返回帮助: "群管帮助",
	指令列表: "群信息",
	管理帮助: "群管帮助",
	管理面板: "群管面板",
	群聊互动: "群管面板",
	机器人状态: "群管面板",
	群活跃榜: "发言榜",
	发言排行榜: "发言榜",
	我的群名片: "我的标识",
	我的发言: "成员身份",
	已禁言: "成员禁言",
	已加入本地黑名单: "拉黑成员",
	本地黑名单: "黑名单",
	本群管理员: "群成员",
	查看群状态: "群信息",
	按成员管理: "成员禁言",
	查看申请: "入群申请",
	发言统计: "发言榜",
	昵称历史: "群成员"
}));
function topic(title) {
	const name = title.replace(/^\//, "").split(" · ").at(-1);
	return aliases.get(name) ?? (Object.prototype.hasOwnProperty.call(topics, name) ? name : "群信息");
}
function Badge({ label, qq }) {
	const key = topic(label);
	const [icon, tone] = topics[key];
	return qq ? /* @__PURE__ */ jsx(QQBadge, { title: key }) : /* @__PURE__ */ jsx("span", {
		className: "badge " + tone,
		children: /* @__PURE__ */ jsx(Icon, { name: icon })
	});
}
function Tools({ card, qq }) {
	const help = card.title === "管理帮助" && card.layout !== "navigation";
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		help && /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx("h2", { children: "常用查询" }), /* @__PURE__ */ jsx("div", {
			className: "tiles",
			children: [
				["发言榜", "/柠檬管理发言榜 7"],
				["潜水榜", "/柠檬管理潜水榜 7"],
				["管理面板", "/柠檬管理面板"]
			].map(([label, cmd]) => /* @__PURE__ */ jsxs("section", { children: [
				/* @__PURE__ */ jsx(Badge, {
					label,
					qq
				}),
				/* @__PURE__ */ jsx("b", { children: label }),
				/* @__PURE__ */ jsx("small", { children: cmd })
			] }, label))
		})] }),
		/* @__PURE__ */ jsx("h2", { children: card.layout === "navigation" ? "快捷入口" : help ? "管理指令" : card.title === "群聊互动" ? "互动指令" : "管理工具" }),
		/* @__PURE__ */ jsx("section", {
			className: "grid",
			children: card.rows.map(({ label, value }, i) => /* @__PURE__ */ jsxs("div", {
				className: "tool",
				children: [/* @__PURE__ */ jsx(Badge, {
					label,
					qq
				}), /* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx("b", { children: label }), /* @__PURE__ */ jsx("small", { children: value })] })]
			}, i))
		})
	] });
}
function Fields({ rows }) {
	return /* @__PURE__ */ jsx("section", { children: rows.map(({ label, value }, i) => /* @__PURE__ */ jsxs("div", {
		className: "row field" + (value.length > 18 || label.length > 14 ? " stacked" : ""),
		children: [/* @__PURE__ */ jsx("strong", { children: label }), [
			"已开启",
			"已关闭",
			"开",
			"关",
			"是",
			"否"
		].includes(value) ? /* @__PURE__ */ jsxs("em", {
			className: [
				"关",
				"否",
				"已关闭"
			].includes(value) ? "off" : "",
			children: ["●　", value]
		}) : /* @__PURE__ */ jsx("span", { children: value })]
	}, i)) });
}
function Ranking({ card }) {
	const plain = card.title === "发言排行榜";
	const rest = [];
	const entries = card.rows.flatMap((row, i) => {
		const match = plain ? null : /^(\d+)\. (.*)$/s.exec(row.label);
		if (!plain && !match) {
			rest.push(row);
			return [];
		}
		const [count, ...detail] = row.value.split(" · ");
		return [{
			name: match?.[2] ?? row.label,
			rank: match ? Number(match[1]) : (card.offset ?? 0) + i + 1,
			count,
			detail: detail.join(" · "),
			score: parseInt(count, 10) || 0
		}];
	});
	const max = Math.max(1, ...entries.map((x) => x.score));
	const top = entries.filter((r) => r.rank <= 3);
	const list = entries.filter((r) => r.rank > 3);
	const face = (name) => /* @__PURE__ */ jsx("div", {
		className: "avatar",
		children: Array.from(name)[0]
	});
	return /* @__PURE__ */ jsxs(Fragment, { children: [
		!!top.length && /* @__PURE__ */ jsx("div", {
			className: "podium",
			children: top.map((r) => /* @__PURE__ */ jsxs("section", { children: [
				/* @__PURE__ */ jsxs("strong", { children: ["NO. ", r.rank] }),
				face(r.name),
				/* @__PURE__ */ jsx("b", { children: r.name }),
				/* @__PURE__ */ jsx("div", {
					className: "count",
					children: r.count
				}),
				/* @__PURE__ */ jsx("small", { children: r.detail })
			] }, r.rank))
		}),
		!!list.length && /* @__PURE__ */ jsx("section", { children: list.map((r) => /* @__PURE__ */ jsxs("div", {
			className: "row",
			children: [
				/* @__PURE__ */ jsx("strong", { children: r.rank }),
				face(r.name),
				/* @__PURE__ */ jsxs("div", {
					className: "grow",
					children: [/* @__PURE__ */ jsx("b", { children: r.name }), /* @__PURE__ */ jsx("div", {
						className: "track",
						children: /* @__PURE__ */ jsx("div", { style: { width: r.score * 100 / max + "%" } })
					})]
				}),
				/* @__PURE__ */ jsxs("div", {
					className: "score",
					children: [/* @__PURE__ */ jsx("b", { children: r.count }), /* @__PURE__ */ jsx("small", { children: r.detail })]
				})
			]
		}, r.rank)) }),
		!!rest.length && /* @__PURE__ */ jsx(Fields, { rows: rest })
	] });
}
function Board({ card, qq }) {
	if (card.layout === "result") {
		const result = card.rows.at(-1)?.value ?? "";
		return /* @__PURE__ */ jsxs("section", {
			className: "report " + (/未确认|核实|跳过/.test(result) ? "orange" : "blue"),
			children: [/* @__PURE__ */ jsxs("div", {
				className: "row subject",
				children: [/* @__PURE__ */ jsx(Badge, {
					label: card.title,
					qq
				}), /* @__PURE__ */ jsx("b", {
					className: "grow",
					children: result
				})]
			}), card.rows.slice(0, -1).map(({ label, value }, i) => /* @__PURE__ */ jsxs("div", {
				className: "row field",
				children: [/* @__PURE__ */ jsx("strong", { children: label }), /* @__PURE__ */ jsx("span", { children: value })]
			}, i))]
		});
	}
	if (card.layout === "words" && card.rows.length) return /* @__PURE__ */ jsx("section", {
		className: "words",
		children: card.rows.map((x, i) => /* @__PURE__ */ jsx("em", { children: x.label }, i))
	});
	if (card.layout === "cleanup" && card.rows.length) return /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsxs("div", {
		className: "alert",
		children: [qq ? /* @__PURE__ */ jsx(QQIcon, { name: "error-triangle" }) : /* @__PURE__ */ jsx(Icon, { name: "warn" }), "五分钟内有效，确认后将复核成员身份和发言记录。"]
	}), /* @__PURE__ */ jsx("section", {
		className: "grid roster",
		children: card.rows.map((row, i) => /* @__PURE__ */ jsxs("div", {
			className: "row",
			children: [/* @__PURE__ */ jsx("strong", { children: i + 1 }), /* @__PURE__ */ jsxs("div", {
				className: "grow",
				children: [/* @__PURE__ */ jsx("b", { children: row.label }), /* @__PURE__ */ jsx("small", { children: row.value })]
			})]
		}, i))
	})] });
	if (["已禁言", "已加入本地黑名单"].includes(card.title) && card.rows[0]?.label === "成员") return /* @__PURE__ */ jsxs("section", {
		className: "report orange",
		children: [/* @__PURE__ */ jsxs("div", {
			className: "row subject",
			children: [/* @__PURE__ */ jsx(Badge, {
				label: card.title,
				qq
			}), /* @__PURE__ */ jsx("b", {
				className: "grow",
				children: card.rows[0].value
			})]
		}), card.rows.slice(1).map(({ label, value }, i) => /* @__PURE__ */ jsxs("div", {
			className: "row field",
			children: [/* @__PURE__ */ jsx("strong", { children: label }), /* @__PURE__ */ jsx("span", { children: value })]
		}, i))]
	});
	if (!card.rows.length) return /* @__PURE__ */ jsx("section", { children: /* @__PURE__ */ jsx("div", {
		className: "row",
		children: "暂无记录"
	}) });
	if (card.layout === "navigation" || [
		"管理帮助",
		"管理面板",
		"群聊互动"
	].includes(card.title)) return /* @__PURE__ */ jsx(Tools, {
		card,
		qq
	});
	if (card.title === "发言排行榜" || /(群活跃榜|发言榜)$/.test(card.title)) return /* @__PURE__ */ jsx(Ranking, { card });
	if (card.layout === "list" || card.title === "入群申请" || card.title === "潜水榜") return /* @__PURE__ */ jsx("section", {
		className: [
			"群成员",
			"管理员",
			"黑名单",
			"平台黑名单"
		].includes(card.title) ? "grid roster" : "",
		children: card.rows.map((row, i) => /* @__PURE__ */ jsxs("div", {
			className: "row apply",
			children: [/* @__PURE__ */ jsx("strong", { children: String((card.offset ?? 0) + i + 1).padStart(2, "0") }), /* @__PURE__ */ jsxs("div", {
				className: "grow",
				children: [/* @__PURE__ */ jsx("b", { children: row.label }), /* @__PURE__ */ jsx("small", { children: row.value })]
			})]
		}, i))
	});
	return /* @__PURE__ */ jsx(Fields, { rows: card.rows });
}
function CardView({ card, footer, platform }) {
	const qq = platform === "qq-bot";
	const Frame = qq ? QQ : Harbor;
	const key = footer === "运行监控" ? "群管面板" : topic(card.title);
	const trend = card.trend;
	const peak = trend ? Math.max(0, ...trend.counts) : 0;
	return /* @__PURE__ */ jsxs("html", {
		lang: "zh-CN",
		children: [/* @__PURE__ */ jsxs("head", { children: [/* @__PURE__ */ jsx("meta", { charSet: "utf-8" }), /* @__PURE__ */ jsx("style", { children: css + (qq ? qqStyles : "") + layout })] }), /* @__PURE__ */ jsx("body", { children: /* @__PURE__ */ jsxs(Frame, {
			title: key,
			heading: card.title,
			subtitle: card.subtitle,
			children: [/* @__PURE__ */ jsxs("main", { children: [/* @__PURE__ */ jsx(Board, {
				card,
				qq
			}), trend && /* @__PURE__ */ jsxs("section", { children: [/* @__PURE__ */ jsxs("div", {
				className: "row field",
				children: [/* @__PURE__ */ jsx("strong", { children: trend.label }), /* @__PURE__ */ jsxs("span", { children: [
					"峰值 ",
					peak,
					" 条"
				] })]
			}), /* @__PURE__ */ jsx("div", {
				className: "chart",
				children: trend.counts.map((n, i) => /* @__PURE__ */ jsx("i", { style: {
					height: Math.max(4, n * 100 / Math.max(1, peak)),
					background: !n ? "var(--pale)" : n === peak ? "var(--deep)" : "var(--mid)"
				} }, i))
			})] })] }), /* @__PURE__ */ jsxs("footer", { children: [/* @__PURE__ */ jsxs("span", { children: [qq ? /* @__PURE__ */ jsx(QQIcon, {
				name: "logo-qq",
				size: 27
			}) : /* @__PURE__ */ jsx(Icon, {
				name: "check",
				size: 27
			}), footer] }), /* @__PURE__ */ jsx("span", { children: card.title.endsWith("年度报告") ? "按本群时区汇总 · 仅含已记录的发言" : "ALemonJS Console" })] })]
		}) })]
	});
}

export { CardView };