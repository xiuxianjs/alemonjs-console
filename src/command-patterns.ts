// Shared by the DSL, button dispatch and the browser's conflict checker.
const commands = {
  帮助: '查看群管理帮助，可加「文字」',
  我的openid: '查看自己的 OpenID',
  统计: '查看本群统计',
  群信息: '查看群资料',
  撤回: '撤回机器人回复',
  开关: '设置自动群管',
  进群验证: '查看或设置入群验证',
  开启验证: '开启入群验证',
  关闭验证: '关闭入群验证',
  违禁词: '管理本群违禁词',
  刷屏设置: '配置刷屏检测',
  验证状态: '查询入群验证状态',
  重新验证: '重新发起入群验证',
  绕过验证: '人工放行入群验证',
  面板: '查看群管理面板',
  发言榜: '查看发言排行',
  潜水榜: '查看不活跃成员排行',
  自动审批: '管理入群自动审批',
  查昵称: '查询成员昵称历史',
  管理员: '查看本群管理员',
  黑名单: '查看本群黑名单',
  平台黑名单: '查看平台黑名单',
  禁言状态: '查询成员禁言状态',
  刷新成员: '刷新群成员列表',
  成员: '查看群成员列表',
  入群申请: '查看入群申请',
  同意: '同意入群申请',
  通过: '通过入群申请',
  拒绝: '拒绝入群申请',
  确认清理: '确认清理不活跃成员',
  取消清理: '取消清理计划',
  全员禁言: '开启全员禁言',
  解除全员禁言: '关闭全员禁言',
  授权: '授权本群管理员',
  撤权: '撤销本群管理员权限',
  拉黑: '加入本群黑名单',
  解除拉黑: '移出本群黑名单',
  平台拉黑: '加入平台黑名单',
  平台解除拉黑: '移出平台黑名单',
  禁言: '禁言指定成员',
  解禁: '解除成员禁言',
  踢人: '移出指定成员'
};
export const managementRoutes = [
  { path: '柠檬帮助', cmd: '总帮助', description: '查看柠檬插件帮助' },
  ...Object.entries(commands).map(([cmd, description]) => ({ path: '柠檬管理' + cmd, cmd, description }))
];
export const shortGroupRoute = new RegExp('^群管(?:' + Object.keys(commands).join('|') + ')?(?:\\s+.*)?$', 'u');
const paths = new Map(managementRoutes.map(({ path, cmd }) => [path, cmd]));
export const cleanupCommand = /^(?:查看|清理)(从未|\d+天未)发言的人$/;
export const cleanupRoute = /^(?:群管|柠檬管理)(?:查看|清理)(?:从未|\d+天未)发言的人(?:\s+.*)?$/u;
export const helpCommand = /^\/(?:柠檬帮助|群管|(?:柠檬管理|群管)帮助(?:\s+文字)?)$/u;
export const statusCommand = /^\/柠檬状态(?:\s+(概览|账号|应用|今日|异常))?$/;

export function commandFromRoute(path: string, args: string[]) {
  if (path === '群管') path = '群管帮助';
  if (path.startsWith('群管')) path = '柠檬管理' + path.slice(2);
  const cmd = paths.get(path) ?? (cleanupRoute.test(path) ? path.slice('柠檬管理'.length) : undefined);
  if (!cmd || (cmd === '总帮助' && args.length)) return;
  if (cmd === '帮助' && args.length && (args.length !== 1 || args[0] !== '文字')) return;
  return { cmd, args, raw: ['/' + path, ...args].join(' ') };
}

export function groupCommand(text: string) {
  const raw = text.trim();
  if (!raw.startsWith('/柠檬') && !raw.startsWith('/群管')) return;
  const [path, ...args] = raw.slice(1).split(/\s+/);
  return commandFromRoute(path, args);
}
