type Kind = 'commands' | 'events';
type RecordInfo = {
    id: string;
    count: number;
    time: number;
    removed: boolean;
};
export declare function migrationState(kind: Kind): {
    pending: boolean;
    record: RecordInfo | undefined;
};
export declare function migrateReplies(kind: Kind): void;
export declare function removeLegacy(kind: Kind, id: unknown): void;
export {};
