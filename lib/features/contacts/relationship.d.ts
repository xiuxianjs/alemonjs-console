import type { SocialDestination } from 'alemonjs';
import { type Account } from '../../infrastructure/storage.js';
type Evidence = 'removed' | 'active' | 'denied' | 'allowed';
type Target = Pick<SocialDestination, 'scope' | 'id' | 'topic'>;
export declare function receiptSignal(a: Account, target: Target, result: unknown): Evidence | undefined;
export declare function applyEvidence(a: Account, target: Target, evidence: Evidence, at: number): void;
export declare function observeRelationship(a: Account, e: Record<string, unknown>): void;
export {};
