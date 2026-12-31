import { sql } from '../../infrastructure/sql.js';
import type { Transaction } from 'sequelize';
export async function get<T>(id: string, fallback: T, transaction?: Transaction): Promise<T> {
  const row = await (await sql()).pushSettings.findByPk(id, { transaction });
  return row ? JSON.parse(String(row.get('payload'))) : fallback;
}
export async function put(id: string, value: unknown, transaction?: Transaction) {
  await (await sql()).pushSettings.upsert({ id, payload: JSON.stringify(value) }, { transaction });
}
