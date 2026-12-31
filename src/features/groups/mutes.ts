import { hash } from '../../infrastructure/storage.js';
import { directory, type Group } from './rules.js';

// Shortcuts are process-local. Invalidate them before a newer moderation attempt reaches the platform.
const mutes = new Map<string, { identity: string; expires: number }>();
export function markMute(g: Group, u: string, identity = '', seconds = 0) {
  const id = hash(directory(g), u);
  if (!identity) {
    mutes.delete(id);
    return;
  }
  if (mutes.size >= 2000) mutes.delete(mutes.keys().next().value!);
  mutes.set(id, { identity, expires: Date.now() + Math.min(seconds, 300) * 1000 });
}
export function canUndo(g: Group, u: string, identity: string) {
  const active = mutes.get(hash(directory(g), u));
  return active?.identity === identity && Date.now() < active.expires;
}
export function expireMutes(now: number) {
  for (const [key, row] of mutes) if (row.expires <= now) mutes.delete(key);
}
