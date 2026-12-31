import { randomInt } from 'node:crypto';
import type { Rules } from './rules.js';
export const sets = {
  lower: 'abcdefghjkmnpqrstuvwxyz',
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  digit: '0123456789',
  cn: '山水春夏秋冬云海风雨日月星河松竹梅兰'
};
export function pool(r: Rules) {
  return r.choiceSets.map((k) => sets[k as keyof typeof sets]).join('');
}
export function draw(r: Rules) {
  const chars = [...pool(r)];
  return Array.from({ length: r.choiceTargets }, () => chars.splice(randomInt(chars.length), 1)[0]).join('');
}
export function message(
  template: string,
  c: { name: string; userId: string; groupId: string; expiresAt: number; answer: string; remaining: number },
  seconds: number
) {
  const values: Record<string, string> = {
    user: c.name,
    id: c.userId,
    group: c.groupId,
    answer: c.answer,
    title: '入群验证 ' + c.answer,
    time: seconds + ' 秒',
    left: Math.max(0, Math.ceil((c.expiresAt - Date.now()) / 1000)) + ' 秒',
    remaining: String(c.remaining)
  };
  return template.replace(/\{(user|id|group|answer|title|time|left|remaining)\}/g, (_, k) => values[k]);
}
