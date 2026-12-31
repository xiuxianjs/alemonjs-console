import type { ReportTable } from './sheets.js';
import type { NotificationFilter, NotificationResults } from './notification-history.js';
export type NotificationReportQuery = NotificationFilter & { format: 'xlsx' | 'csv' };
export type NotificationStatistics = NotificationResults['statistics'];
export function notificationReportTables(q: NotificationReportQuery, s: NotificationStatistics) {
  const period = { day: '日', week: '周', month: '月' }[s.period];
  const endpoint = (a: { platform: string; botId: string; role: number }) =>
    (a.role ? '备用 ' + a.role : '主账号') + ' · ' + a.platform + ' / ' + a.botId;
  const labels = ['尝试', '成功', '失败', '未确认', '处理中', '取消', '成功率'];
  const counts = (x: typeof s.primary) => [x.attempts, x.confirmed, x.failed, x.unconfirmed, x.pending, x.cancelled, x.successRate];
  const tables: ReportTable[] = [
    {
      name: '统计概览',
      columns: ['统计项', '数值'],
      rows: [
        ['周期', period],
        ['时区', s.timeZone],
        ['目录', q.kind === 'friends' ? '好友' : '群聊'],
        ['来源平台', q.allSources ? q.sourcePlatform || '全部' : q.platform],
        ['来源机器人', q.allSources ? q.sourceBotId || '全部' : q.botId],
        ['发送平台', q.senderPlatform || '全部'],
        ['发送机器人', q.senderBotId || '全部'],
        ['类型', q.type || '全部'],
        ['结果', q.state || '全部'],
        ['起始时间 UTC', q.from === undefined ? '不限' : new Date(q.from).toISOString()],
        ['结束时间 UTC（不含）', q.until === undefined ? '不限' : new Date(q.until).toISOString()],
        ['通知', s.total],
        ['成功', s.confirmed],
        ['失败', s.failed],
        ['未确认', s.unconfirmed],
        ['处理中', s.pending],
        ['取消', s.cancelled],
        ['通知成功率', s.successRate],
        ['发送尝试', s.attempts],
        ['尝试成功率', s.delivery.successRate],
        ['重试', s.retries],
        ['切换次数', s.switches],
        ['发生切换的通知', s.switchedNotifications],
        ['切换后成功', s.rescued],
        ['成功率口径', '成功 /（成功 + 失败）'],
        ['趋势口径', '按通知创建时间分组，周一开始'],
        ['空白周期', s.sparse ? '省略' : '补零']
      ]
    },
    {
      name: '发送趋势',
      columns: [period + '起始', '通知', ...labels, '切换', '重试'],
      rows: s.trend.map((x) => [x.start, x.notifications, ...counts(x), x.switches, x.retries])
    },
    { name: '失败原因', columns: ['失败原因', '失败次数', '占比'], rows: s.failureReasons.map((x) => [x.reason, x.count, x.share]) },
    {
      name: '发送平台',
      columns: ['平台', ...labels, '主账号', '备用账号', '切入次数'],
      rows: s.platforms.map((x) => [x.platform, ...counts(x), x.primary, x.backup, x.switches])
    },
    {
      name: '发送机器人',
      columns: ['平台', '机器人 ID', ...labels, '主账号', '备用账号', '切入次数'],
      rows: s.senders.map((x) => [x.platform, x.botId, ...counts(x), x.primary, x.backup, x.switches])
    },
    {
      name: '主备账号',
      columns: ['角色', ...labels],
      rows: [
        ['主账号', ...counts(s.primary)],
        ['备用账号', ...counts(s.backup)]
      ]
    },
    {
      name: '切换路径',
      columns: ['原账号', '切换至', ...labels],
      rows: s.routes.map((x) => [endpoint(x.from), endpoint(x.to), ...counts(x)])
    }
  ];
  return { tables, total: s.total };
}
