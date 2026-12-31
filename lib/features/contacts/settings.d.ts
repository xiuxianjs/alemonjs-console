import type { Transaction } from 'sequelize';
export declare function get<T>(id: string, fallback: T, transaction?: Transaction): Promise<T>;
export declare function put(id: string, value: unknown, transaction?: Transaction): Promise<void>;
