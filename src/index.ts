import { webhookRouter } from './engine/webhook.js';
import { defineChildren } from 'alemonjs';
import { lifecycle } from './app/lifecycle.js';
import { expose } from './expose.js';
import { responseRouter, middlewareRouter } from './router.js';
import { koaRouter } from './api-router.js';
export default defineChildren({
  register() {
    return { responseRouter, middlewareRouter, expose, koaRouter: [koaRouter, webhookRouter], panelTitle: '运营控制台' };
  },
  ...lifecycle
});
export type { Query } from './features/contacts/index.js';
export type { Contact, Snapshot, Account } from './infrastructure/storage.js';
