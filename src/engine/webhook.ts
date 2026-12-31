import Router from 'koa-router';
import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { check, ConsoleError, hash } from 'alemonjs/panel';
import { activeSignal } from './index.js';
import { flows, hookFile } from './workflow-store.js';
import { runHook } from './workflow.js';

const limit = 16384;
export const webhookRouter = new Router();
webhookRouter.post('alemonjs.public-webhook', '/api/console/hooks/:hookId', async ctx => {
  try {
    const signal = activeSignal();
    check(signal && !signal.aborted, 'Webhook 接收方未启用', 403);
    const id = ctx.params.hookId;
    const file = hookFile(id);
    const digest = Buffer.from(hash(ctx.get('Authorization')));
    const valid = () => {
      if (signal.aborted || !existsSync(file)) return false;
      const stored = readFileSync(file);
      return stored.length === digest.length && timingSafeEqual(stored, digest);
    };
    check(valid(), 'Webhook 令牌无效', 401);
    check((ctx.request.length ?? 0) <= limit, '请求过大', 413);
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of ctx.req) {
      size += chunk.length;
      check(size <= limit, '请求过大', 413);
      chunks.push(chunk);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      throw new ConsoleError('需要 JSON 对象');
    }
    check(valid(), '凭据已更新或插件已停用', 403);
    const job = flows().find(w => w.id === id && w.trigger.kind === 'webhook' && w.enabled);
    check(job, '任务未启用', 403);
    runHook(job, payload);
    ctx.status = 202;
    ctx.body = { code: 202, message: '已接收' };
  } catch (error) {
    ctx.status = error instanceof ConsoleError ? error.status : 500;
    ctx.body = { code: ctx.status, message: error instanceof ConsoleError ? error.message : 'Webhook 处理失败' };
  }
});
