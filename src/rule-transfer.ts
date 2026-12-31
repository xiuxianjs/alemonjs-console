import { existsSync, readFileSync, lstatSync } from 'node:fs';
import {eventNames,validateEventReply} from './engine/event-replies.js';
import type {panelWriter} from './engine/writer.js';
import {validateRules,type Rule} from './engine/storage.js';
import { imagesIn, type ReplyBlock } from 'alemonjs/panel';
import { assetFile, assetId, assetPattern, check } from 'alemonjs/panel';

const maxFile = 32 * 1024 * 1024;
const maxImage = 5 * 1024 * 1024;
const stored = (id: string) => existsSync(assetFile(id));

function checkedAsset(id: string) {
  const path = assetFile(id);
  const info = lstatSync(path);
  check(info.isFile() && info.size <= maxImage, '已有素材文件类型或大小异常，请先检查素材库');
  const data = readFileSync(path);
  check(assetId(data) === id, '素材内容与编号不一致，请先恢复原素材');
  return data;
}

function checkReferences(ids: Set<string>, files: Map<string, Buffer>) {
  for (const id of files.keys()) check(ids.has(id), '文件包含未引用的素材');
  for (const id of ids) {
    if (stored(id)) {
      checkedAsset(id);
      files.delete(id);
    } else check(files.has(id), '缺少引用素材');
  }
}

type Content = { image?: string; blocks?: ReplyBlock[] };
function referenced(rules: Content[]) {
  const ids = new Set<string>();
  for (const rule of rules) {
    if (rule.image && assetPattern.test(rule.image)) ids.add(rule.image);
    for (const block of rule.blocks ?? []) {
      for (const part of imagesIn(block)) {
        if (part.type === 'image') {
          if (assetPattern.test(part.image)) ids.add(part.image);
        } else {
          for (const layer of part.canvas.layers) if (layer.type === 'image' && layer.asset !== '@avatar') ids.add(layer.asset);
        }
      }
    }
  }
  return ids;
}

export function exportRules(current: Rule[], triggers: unknown) {
  check(Array.isArray(triggers) && triggers.length && triggers.length <= current.length, '请选择要导出的指令');
  const selected = new Set(triggers);
  const rules = current.filter((rule) => selected.has(rule.trigger));
  check(rules.length === triggers.length, '指令已变化，请刷新后重试');
  return pack({ version: 1, rules }, rules);
}

function pack<T extends object>(body: T, rules: Content[]) {
  const assets: Record<string, string> = {};
  const bundle = { ...body, assets };
  let bytes = Buffer.byteLength(JSON.stringify(bundle));
  check(bytes <= maxFile, '文件超过 32 MiB，请分批导出');
  for (const id of referenced(rules)) {
    const image = checkedAsset(id);
    const size = image.length;
    bytes += 4 * Math.ceil(size / 3) + id.length + 6;
    check(size <= maxImage && bytes <= maxFile, '文件超过 32 MiB，请分批导出');
    assets[id] = image.toString('base64');
  }
  return bundle;
}

export function planImport(current: Rule[], bundle: { version?: unknown; rules?: unknown; assets?: unknown }) {
  check(bundle?.version === 1, '请选择版本 1 的自定义指令 JSON 文件');
  check(Buffer.byteLength(JSON.stringify(bundle)) <= maxFile, '文件超过 32 MiB');
  const files = unpack(bundle.assets);
  return planRules(current, bundle.rules, files);
}

function unpack(input: unknown) {
  const assets = input ?? {};
  check(typeof assets === 'object' && !Array.isArray(assets), '素材列表无效');
  const files = new Map<string, Buffer>();
  for (const [id, encoded] of Object.entries(assets)) {
    check(assetPattern.test(id) && typeof encoded === 'string' && encoded.length <= 4 * Math.ceil(maxImage / 3), '素材编号或大小无效');
    const data = Buffer.from(encoded, 'base64');
    check(data.length <= maxImage && data.toString('base64') === encoded && assetId(data) === id, '素材内容校验失败');
    files.set(id, data);
  }
  return files;
}

function planRules(current: Rule[], input: unknown, files: Map<string, Buffer>) {
  const rules = validateRules(input, (id) => files.has(id) || stored(id));
  check(rules.length, '文件中没有指令');
  const used = referenced(rules);
  checkReferences(used, files);
  const owners = new Map<string, string>();
  for (const rule of current) for (const name of [rule.trigger, ...rule.aliases]) owners.set(name, rule.trigger);
  const help = current.find((rule) => rule.help);
  const entries = rules.map((rule) => {
    const { trigger, aliases, enabled } = rule;
    const name = [trigger, ...aliases].find((key) => owners.has(key) && owners.get(key) !== trigger);
    const reason = name
      ? '「' + name + '」已由「' + owners.get(name) + '」使用'
      : rule.help && help && help.trigger !== trigger
      ? '已有旧版帮助指令'
      : '';
    const status = reason ? 'skip' : owners.has(trigger) ? 'replace' : 'add';
    return { trigger, aliases, enabled, scope: rule.permission?.scope ?? 'all', status, reason };
  });
  return { rules, entries, files };
}

export function commitImport(
  current: Rule[],
  bundle: Parameters<typeof planImport>[1],
  replace: unknown,
  writer: ReturnType<typeof panelWriter>
) {
  check(typeof replace === 'boolean', '请指定同名指令处理方式');
  const { rules, entries, files } = planImport(current, bundle);
  const accepted = rules.filter((_, i) => entries[i].status === 'add' || (replace && entries[i].status === 'replace'));
  check(accepted.length, '没有可以导入的指令');
  const merged = new Map(current.map((rule) => [rule.trigger, rule]));
  for (const rule of accepted) merged.set(rule.trigger, rule);
  const next = validateRules([...merged.values()], (id) => files.has(id) || stored(id));
  for (const id of referenced(accepted)) {
    const data = files.get(id);
    if (data) writer.upload(data);
  }
  writer.saveRules(next);
}

type EventRule = ReturnType<typeof validateEventReply>;
type EventBundle = { version?: unknown; kind?: unknown; responses?: unknown; assets?: unknown };
export function exportEvents(current: EventRule[], events: unknown) {
  check(Array.isArray(events) && events.length && events.length <= current.length, '请选择已配置的事件响应');
  const selected = current.filter((r) => events.includes(r.event));
  check(selected.length === events.length, '事件重复或已变化，请刷新');
  return pack({ version: 1, kind: 'alemonjs.event-replies', responses: selected }, selected);
}

export function planEvents(current: EventRule[], bundle: EventBundle) {
  check(bundle?.version === 1 && bundle.kind === 'alemonjs.event-replies', '请选择版本 1 的事件响应 JSON 文件');
  check(Buffer.byteLength(JSON.stringify(bundle)) <= maxFile, '文件超过 32 MiB');
  const input = bundle.responses;
  check(Array.isArray(input) && input.length > 0 && input.length <= Object.keys(eventNames).length, '无效事件响应列表');
  const files = unpack(bundle.assets);
  const responses = input.map((r) => validateEventReply(r, (id) => files.has(id) || stored(id)));
  const seen = new Set<string>();
  const entries = responses.map((r) => {
    check(!seen.has(r.event), '重复事件 ' + r.event);
    seen.add(r.event);
    const bubbles = r.blocks.reduce((n, b, i) => n + Number(!i || b.newBubble === true), 0);
    return {
      event: r.event,
      enabled: r.enabled,
      forward: r.forward,
      bubbles,
      status: current.some((old) => old.event === r.event) ? 'replace' : 'add'
    };
  });
  const used = referenced(responses);
  checkReferences(used, files);
  return { responses, entries, files };
}

export function commitEvents(current: EventRule[], bundle: EventBundle, replace: unknown, writer: ReturnType<typeof panelWriter>) {
  check(typeof replace === 'boolean', '请指定同名事件处理方式');
  const { responses, entries, files } = planEvents(current, bundle);
  const accepted = responses.filter((_, i) => replace || entries[i].status === 'add');
  check(accepted.length, '没有可以导入的事件响应');
  for (const id of referenced(accepted)) {
    const data = files.get(id);
    if (data && !stored(id)) writer.upload(data);
  }
  writer.saveEventReplies(accepted);
}
