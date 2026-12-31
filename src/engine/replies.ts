import { ResultCode, logger, Format, Media, useMessage, type EventKeys, type Events } from 'alemonjs';
import {
  variableList as baseVariables,
  catalog,
  reportCommand,
  permissionReason,
  resolveValues,
  composeBubbles,
  assetFile,
  assetPattern
} from 'alemonjs/panel';
import { content, type Rule } from './storage.js';
export function variableList() {
  return [...baseVariables(), { key: 'help.commands', title: '可见指令目录', example: '' }];
}

type Event = Events[EventKeys];
type Entry = ReturnType<typeof catalog>[number];
const messages = ['message.create', 'private.message.create'];
export function matchReply(event: Event, select: EventKeys) {
  if (!messages.includes(select) || typeof event['MessageText'] !== 'string') {
    return;
  }
  if (('IsBot' in event && event.IsBot) || (event.BotId && event.BotId === event['UserId'])) return;
  try {
    const { lookup } = content();
    const text = event['MessageText'].trim();
    const rule = lookup.get(text);

    return rule;
  } catch {
    logger.error('[console] 无法载入自定义指令，已继续插件分发');
  }
}

export function helpText(rules: Rule[], entries: Entry[]) {
  const labels = new Map<string, string>();

  for (const r of rules) {
    if (r.enabled && !r.help) {
      labels.set(r.trigger, r.trigger);
    }
  }
  for (const e of entries) {
    if (!labels.has(e.trigger)) {
      labels.set(e.trigger, e.trigger + (e.description ? '  ' + e.description : ''));
    }
  }

  return [...labels.values()].join('\n') || '暂无可用指令';
}
export async function sendReply(rule: Rule, event: Event, select: EventKeys, signal: AbortSignal) {
  const report = (outcome: 'completed' | 'failed' | 'denied') => reportCommand(event, select, 'console', 'custom', rule.trigger, outcome);
  try {
    const blocked = permissionReason(rule.permission, event);

    if (blocked) {
      report('denied');
      return;
    }
    const format = Format.create();
    const directory = () =>
      helpText(
        content().rules.filter(r => r.trigger !== rule.trigger && !permissionReason(r.permission, event)),
        catalog(event, select)
      );
    const image = (source: string) => format.addImage(Media.image(assetPattern.test(source) ? { filePath: assetFile(source) } : { url: source }));

    if (rule.blocks) {
      const values = await resolveValues(rule.blocks, event as Events['message.create' | 'private.message.create'], { 'help.commands': directory });

      let supplemented = false;
      const messages = await composeBubbles(rule.blocks, values, {
        clippedCaption(keys) {
          if (supplemented || !keys.includes('help.commands')) return;
          supplemented = true;
          return values['help.commands'];
        },
        platform: event.Platform,
        userId: event['UserId'],
        fallback: () => {
          logger.warn('[console] 设计图生成失败，使用文字回复');
        }
      });
      for (const message of messages) {
        if (signal.aborted) return;
        const results = await useMessage(event)[0].send({ format: message.format });
        if (!results?.some(r => r.code === ResultCode.Ok)) throw new Error('发送失败');
      }
      report('completed');
      return;
    } else {
      const text = [rule.text, rule.automatic ? directory() : ''].filter(Boolean).join('\n');

      if (text) {
        format.addText(text);
      }
      if (rule.image) {
        image(rule.image);
      }
    }
    const results = await useMessage(event)[0].send({ format });
    report(results?.some(r => r.code === ResultCode.Ok) ? 'completed' : 'failed');
  } catch {
    report('failed');
    logger.error('[console] 自定义指令发送失败');
  }
}
