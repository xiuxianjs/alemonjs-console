import { AppConfig, getConfig } from 'alemonjs';
import { check } from 'alemonjs/panel';
import { account, hash } from '../infrastructure/storage.js';
import { historyDefaults, collectionDefaults, type Options } from './config.js';

const name = 'alemonjs-console';
export const defaults: Required<Options> = {
  database: '', legacyRoot: '', syncSeconds: 1800, syncAccounts: [],
  ...historyDefaults, ...collectionDefaults
};

function normalize(key: string, value: unknown) {
  check(Object.prototype.hasOwnProperty.call(defaults, key), '未知配置项');
  if (key === 'chatDays' || key === 'workflowDays') {
    check(typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3650, '保留期限须为 1–3650 天的整数');
    return value;
  }
  if (key === 'syncSeconds') {
    check(typeof value === 'number' && Number.isInteger(value) && value >= 60 && value <= 86400, '同步间隔须为 60–86400 的整数');
    return value;
  }
  if (key === 'database' || key === 'legacyRoot') {
    check(typeof value === 'string' && value.length <= 1024 && !/[\x00-\x1f]/.test(value), '请检查实例名或目录');
    return value.trim();
  }
  if (key === 'syncAccounts') {
    check(Array.isArray(value) && value.length <= 1000, '列表最多支持 1000 项');
    const rows = value.map(account);
    check(new Set(rows.map(row => JSON.stringify(row))).size === rows.length, '同步账号重复');
    return rows;
  }
  check(typeof value === 'boolean', '开关值无效');
  return value;
}

export function pluginSettings(input: Record<string, unknown>, revision: string, core = getConfig()) {
  void core.storedValue;
  check(core.path, '未找到宿主配置文件');
  core.reload();
  const read = () => {
    const raw = core.storedValue[name] ?? {};
    check(typeof raw === 'object' && !Array.isArray(raw), '请先检查宿主中的插件配置格式');
    return raw as Record<string, unknown>;
  };
  const current = read();
  if (input.op === 'save') {
    check(revision === hash(current), '配置已更新，请重新读取后再保存', 409);
    const patch = input.patch;
    check(patch && typeof patch === 'object' && !Array.isArray(patch), '缺少配置修改');
    const next = { ...current };
    for (const [key, value] of Object.entries(patch)) next[key] = normalize(key, value);
    new AppConfig(name, core).saveValue(next);
  } else check(input.op === 'read', '无效操作');
  const saved = read();
  const values = Object.fromEntries(Object.entries(defaults).map(([key, fallback]) =>
    [key, normalize(key, saved[key] ?? fallback)])) as Required<Options>;
  return { values, defaults, revision: hash(saved) };
}
