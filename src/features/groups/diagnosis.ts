import { matchInteraction } from './interaction-chat.js';
import { support } from './support.js';
import { inScope } from './interaction.js';
import { exempt } from './guard.js';
import { settings } from './rules.js';
import { diagnoseGroup } from '../../reply-conflicts.js';
type Args = Parameters<typeof diagnoseGroup>;
export function diagnoseSavedGroup(data: Args[0], events: Args[1], commands: Args[2]) {
  const g = { platform: data.platform, botId: data.botId, groupId: data.groupId };
  const current = settings(g);
  const profile = support(g.platform);
  const rules = current.rules;
  const member = data.userId || '';
  const immune = data.master === true || (!!member && !!exempt(g, member));
  const blocked = !!member && rules.blacklist.includes(member);
  const interactive = inScope(g, data.channelId || rules.channelId || g.groupId) && !blocked;
  const active = profile.events && !!current.revision && member !== g.botId;
  const scoped = {
    ...rules,
    chat: profile.events && member !== g.botId && rules.chat,
    interaction:
      active &&
      interactive &&
      (rules.publicRanking ||
        rules.activityRanking ||
        rules.memberProfile ||
        rules.personalStats ||
        rules.groupOverview ||
        rules.interactionMenu ||
        rules.annualGroup ||
        rules.annualPersonal ||
        rules.daily.enabled ||
        rules.weekly.enabled ||
        rules.monthly.enabled),
    guard: active && !immune && rules.guard,
    verify: active && !immune && !(blocked && profile.managed) && rules.verify,
    welcome: active && !(blocked && profile.managed) ? rules.welcome : '',
    leave: active ? rules.leave : ''
  };

  const result = diagnoseGroup(data, events, commands, scoped, trigger => !!matchInteraction(trigger, rules));
  if (current.revision && !profile.events) result.warnings.push('平台不支持当前群管事件，仅检查全局指令和事件响应。');
  if (profile.guild && !data.channelId) result.warnings.push('未指定频道，按默认频道检查。其他频道的权限可能不同。');
  return { ...result, configured: !!current.revision };
}
