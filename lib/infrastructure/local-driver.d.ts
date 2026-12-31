import { type SQLInputValue } from 'node:sqlite';
type Params = SQLInputValue[] | Record<string, SQLInputValue>;
type Callback = (error: unknown, rows?: unknown[]) => void;
export declare const OPEN_CREATE = 4, OPEN_READWRITE = 2;
export declare class Database {
    readonly filename: string;
    private db;
    constructor(filename: string, _flags: number, done: Callback);
    serialize(run: () => void): void;
    close(done?: Callback): void;
    all(sql: string, args: Params | Callback, done?: Callback): void;
    run(sql: string, args?: Params, done?: Callback): void;
}
export {};
