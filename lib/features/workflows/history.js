import { onWorkflowFinished } from "../../engine/workflow.js";
import { sql, write } from "../../infrastructure/sql.js";
import { Op } from "sequelize";
import { check } from "alemonjs/panel";

// src/features/workflows/history.ts
const retention = 7776e6;
function archiveFlow(r) {
	return write(async () => {
		await (await sql()).flowRuns.bulkCreate([{
			id: r.executionId,
			flowId: r.id,
			started: r.time,
			status: r.status,
			body: JSON.stringify(r)
		}], { ignoreDuplicates: true });
	});
}
let unsubscribe;
let timer;
function stopHistory() {
	unsubscribe?.();
	unsubscribe = void 0;
	clearInterval(timer);
}
async function startHistory() {
	stopHistory();
	if (typeof onWorkflowFinished !== "function") return;
	const prune = () => write(async () => (await sql()).flowRuns.destroy({ where: { started: { [Op.lt]: Date.now() - retention } } }));
	await prune();
	unsubscribe = onWorkflowFinished(archiveFlow);
	timer = setInterval(() => void prune().catch(() => console.warn("[alemonjs-console] 执行记录清理失败")), 36e5).unref();
}
async function workflowHistory({ flowId, all = false, status, page = 1 }, ids) {
	check(typeof all === "boolean", "无效归档范围");
	check(all ? flowId === void 0 : typeof flowId === "string" && flowId.length > 0 && flowId.length <= 256, "请选择工作流");
	check(status === void 0 || [
		"success",
		"failed",
		"skipped"
	].includes(status), "无效执行状态");
	check(Number.isInteger(page) && page >= 1 && page <= 1e6, "无效页码");
	const limit = 20;
	const rows = await (await sql()).flowRuns.findAll({
		where: {
			...ids ? { flowId: { [Op.in]: ids.filter((id) => all || id === flowId) } } : all ? {} : { flowId },
			started: { [Op.gte]: Date.now() - retention },
			...status ? { status } : {}
		},
		order: [["started", "DESC"], ["id", "DESC"]],
		offset: (page - 1) * limit,
		limit: 21
	});
	return {
		page,
		more: rows.length > limit,
		active: !!unsubscribe,
		records: rows.slice(0, limit).map((row) => JSON.parse(String(row.get("body"))))
	};
}

export { archiveFlow, startHistory, stopHistory, workflowHistory };