export const titles = { daily: '群日报', weekly: '群周报', monthly: '群月报' };
export type ReportKind = keyof typeof titles;
export const kinds = Object.keys(titles) as ReportKind[];
export function reportDefaults() {
  return { enabled: false, automatic: false, time: '09:00', day: 1, summary: true, peak: true, trend: true, ranking: false };
}
export type ReportPlan = ReturnType<typeof reportDefaults>;
export function validateReport(kind: ReportKind, p: ReportPlan) {
  const keys = Object.keys(reportDefaults()) as (keyof ReportPlan)[];
  if (
    !p ||
    typeof p !== 'object' ||
    Object.keys(p).length !== keys.length ||
    keys.some(k => typeof p[k] !== typeof reportDefaults()[k]) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) ||
    !Number.isInteger(p.day) ||
    p.day < 1 ||
    p.day > (kind === 'monthly' ? 31 : kind === 'weekly' ? 7 : 1)
  )
    throw Error(titles[kind] + '配置或时间无效');
  if (p.enabled && !p.summary && !p.peak && !p.trend && !p.ranking) throw Error(titles[kind] + '至少选择一项内容');
  return { ...p };
}
