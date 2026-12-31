import { sql } from "../../infrastructure/sql.js";

// src/features/contacts/settings.ts
async function get(id, fallback, transaction) {
	const row = await (await sql()).pushSettings.findByPk(id, { transaction });
	return row ? JSON.parse(String(row.get("payload"))) : fallback;
}
async function put(id, value, transaction) {
	await (await sql()).pushSettings.upsert({
		id,
		payload: JSON.stringify(value)
	}, { transaction });
}

export { get, put };