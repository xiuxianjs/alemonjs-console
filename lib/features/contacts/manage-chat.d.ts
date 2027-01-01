import { type Address } from './chat.js';
type Change = {
    mode: 'edit' | 'recall' | 'erase';
    keys: string[];
    text?: string;
    confirm: boolean;
};
export declare function manageChat(address: Address, input: Change, authorize: () => void): Promise<{
    count: number;
}>;
export {};
