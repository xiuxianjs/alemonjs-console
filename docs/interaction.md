# 群聊互动

群聊互动使用 ALemonJS 路由 DSL，按应用的指令前缀匹配，默认前缀为 `/`。互动开关独立于聊天管理开关。自定义指令在中间件先匹配，命中后不再发送同名互动回复。统计和自动群管保留在中间件，查询、翻页和刷新按钮发送对应的 DSL 指令，群管理敏感操作及入群验证按钮通过 `interaction.create` 响应路由处理。

在「社交管理 → 群聊管理」找到目标群，打开「群管理 → 群管理设置 → 群聊互动」。默认关闭。勾选需要开放的指令，按需设置每页人数（3–10）和 UTC 整点偏移（默认 +8），保存并确认。KOOK 和 Discord 须指定文字频道，与通知共用，切换频道会切换统计范围。

| 群成员指令 | 群内公开回复 |
| --- | --- |
| /柠檬群年度报告 去年 | 去年全群发言、去重活跃人数和每月趋势 |
| /柠檬我的年度报告 | 今年本人的发言、连续活跃天数和峰值 |
| /柠檬互动 | 本群开放的互动查询与报表入口 |
| /柠檬活跃榜 | 近 7 天持续参与排行，可加周期和页码 |
| /柠檬我的群名片 | 本人的发言次数、活跃天数、最长连续发言天数、活跃时段与趋势 |
| /柠檬发言榜 | 今日公开排名，按发言次数降序 |
| /柠檬发言榜 本周 2 | 本周第 2 页 |
| /柠檬我的发言 近7天 | 本人次数、公开名次、占比和活跃天数 |
| /柠檬群概况 本月 | 消息量、活跃人数、人均发言、峰值时段和趋势 |
| /柠檬发言榜 退出、/柠檬发言榜 加入 | 隐藏或恢复本人在该群统计范围内的公开排名 |

发言榜、我的发言、群概况默认今日，群活跃榜和我的群名片默认近 7 天。这五项查询均支持今日、昨日、本周、本月、近7天、近30天。周一为周起点，近 N 天含今天。使用斜杠，不识别井号。无需管理员权限或开启聊天管理。原有的 /柠檬管理发言榜 等管理查询保持独立。发言榜与群活跃榜共用退出设置，亦可使用 /柠檬活跃榜 退出 或 /柠檬活跃榜 加入。退出只影响互动公开榜，不删除统计，也不影响有权限的插件查询个人计数。

图形卡片依赖服务端中文字体。发送前通过框架检查当前平台的图片、Markdown 和文字按钮组合能力。可用时支持切换周期、切换视图、翻页和刷新，支持按钮权限的平台会将回复按钮限定给原请求者，每次点击都会发送真实指令并重新检查当前权限和功能开关。不支持按钮时随图片列出可用指令。关闭卡片时使用文字，渲染失败时按平台能力保留查询按钮。平台发送结果不确定时不会重复发送。

## 互动菜单、活跃榜与个人群名片

在群管理设置 → 群聊互动单独启用三个开关。新开关默认关闭。菜单按群生成，包含已打开的互动查询和群聊报表，至少要启用一项实际查询或报表。管理指令不在菜单中。支持按钮的平台可直接选择入口、换周期、刷新及翻页。否则按卡片上的指令发送消息。

- `/柠檬活跃榜 本周 2` 查看本周第二页。先按有发言的自然日数排序，再按有发言的不同小时数排序，最后比较消息量，均为降序。同分时使用稳定的内部标识排序。不同日期的同一钟点分开计算。同一小时发多条消息只算一个活跃小时，小时数不代表在线时长。
- `/柠檬我的群名片 近30天` 展示最近 30 天的个人统计。最长连续天数只统计所选周期内的连续自然日，活跃时段按钟点汇总，次数相同取较早时段。发言榜名次仅在启用发言榜时显示。名片只允许本人通过聊天指令查询，回复在群内可见。退出公开榜后，名片隐藏昵称及名次。
- 与现有统计一样，查询指令本身也是入站消息。群活跃榜沿用每页排行人数和群时区。关闭某一排行榜不会自动关闭另一项。

### 开发者调用

```ts
import {
  getGroupRules, updateGroupRules, getGroupInteractionMenu,
  getGroupActivityRanking, getGroupMemberProfile,
  getInteractionCard, renderInteractionCard
} from 'alemonjs-console/client'

const g = { platform: 'onebot', botId: '42', groupId: '901' }
const { revision } = await getGroupRules(g)
await updateGroupRules({
  ...g, revision, confirm: true,
  patch: { interaction: true, interactionMenu: true, activityRanking: true, memberProfile: true }
})
const menu = await getGroupInteractionMenu(g)
const list = await getGroupActivityRanking({ ...g, period: 'week', page: 1 })
const profile = await getGroupMemberProfile({ ...g, userId: '701', period: '7d' })
const card = await getInteractionCard({ ...g, view: 'activity', period: 'week' })
const png = await renderInteractionCard({ ...g, view: 'profile', userId: '701' })
```

卡片 view 新增 menu、activity、profile。getGroupActivityRanking 返回 items、page、size 和 total，公开条目包含 rank、name、activeDays、activeHours、messages，不含用户 ID。getGroupMemberProfile 返回本人的逐日和逐小时计数、longestStreak、peakHour 等，未发言时 peakHour 为 -1。授权插件可以指定 userId，向群成员开放时须绑定事件发送者。查询类型为 GroupActivityQuery 和 GroupMemberProfileQuery。

## 年度报告与长期统计

在「群管理设置 → 群聊互动」按群开启「群聊年度报告」或「我的年度报告」，默认都关闭。两项分别控制可用的查询，开启任一项即启用该群的长期汇总。保存后，拥有年度查询权限的面板用户可以切换年份查看全群趋势，前提是本群已开放全群报告。个人报告仅允许发言人查询自己，回复在群内可见。

- `/柠檬群年度报告` 和 `/柠檬我的年度报告` 默认按本群时区查询今年。支持空格加「今年」「去年」「前年」或范围内的四位年份。例如 `/柠檬我的年度报告 去年`。本年数据随消息更新。年度报告为按需查询，不会自动向群里推送。
- 卡片包含每月消息量、活跃天数、最长连续活跃天数、单日峰值、发言高峰时段和最活跃月份。全群报告的活跃成员按发言者去重，不列出成员姓名或排名。按钮按本群开关提供切换年份、全群和个人报告、返回互动菜单与刷新。
- 机器人后台定期把已结束 UTC 日的小时计数按成员归档，保留成员散列标识和有发言的小时计数，不归档昵称、平台账号明文或聊天正文。按群、机器人、平台及适用的文字频道隔离。切换时区会重新划分自然日。已归档与尚未归档的统计按时间分界合并，不会重复累加。
- 本年和前两个自然年可查，清理时保留时区边界所需的少量缓冲。开启后会回填仍在库的小时数据，通常最多 90 天。已清理的数据、停机或未获平台下发的消息无法恢复。卡片日期为首末有发言记录的日期，不保证中间所有日期都采集完整。关闭两项后停止新增长期归档，旧汇总按保留期清理。普通统计与历史报表补发仍沿用原有 90 天范围。

### 年度插件 API

```ts
import {
  getGroupRules, updateGroupRules, getGroupAnnualReport,
  getGroupAnnualCard, renderGroupAnnualCard, type GroupAnnualQuery
} from 'alemonjs-console/client'

const group = { platform: 'onebot', botId: '42', groupId: '901' }
const { revision } = await getGroupRules(group)
await updateGroupRules({
  ...group, revision, confirm: true,
  patch: { interaction: true, annualGroup: true, annualPersonal: true }
})
const annual = await getGroupAnnualReport(group)
const q: GroupAnnualQuery = { ...group, year: annual.currentYear - 1, userId: '701' }
const card = await getGroupAnnualCard(q)
const png = await renderGroupAnnualCard(q)
```

省略 userId 获取全群报告，指定 userId 读取对应成员数据。插件需要群管读取授权，面向普通成员时请绑定当前事件发送者。year 省略时为本群当前年份。monthly 是 1 至 12 月的计数，hourly 是当地 0 至 23 时跨日汇总。没有数据时 peakHour 为 -1，firstDate、lastDate 和 peakDate 为空字符串。修改开关需要管理权限和当前配置版本。

## 数据口径

只统计启用后机器人实际收到的群消息，包括查询指令、非文本消息，不回填旧累计数据。平台只下发部分消息时，数字也只反映可见部分。排除私聊、自身、已标记的机器人和过期事件。消息 ID 用于去重，缺少 ID 时按事件计数。导航按钮发出的指令按群消息计数，交互回调不计数。群活跃人数按发言者去重，峰值时段按当地小时跨日合计。

沿用插件 SQL 数据库。按平台、机器人、群及适用的频道隔离，按小时保存成员计数 90 天，去重凭据保留两天。保留显示名和散列标识，不在互动表中保存消息正文。关闭后停止计数和查询，已有统计按保留期清理，退出标记保留。修改时区会重新划分日期。

## 插件调用

将可信插件加入 groupReaders 或授予群管理权限。按群修改配置仍要求管理权限和最新 revision。查询个人信息时，调用方应从当前事件获取 userId，避免允许成员代查他人。

```ts
import {
  getGroupRules, updateGroupRules, getGroupInteraction,
  getInteractionCard, renderInteractionCard
} from 'alemonjs-console/client'

const group = { platform: 'onebot', botId: '42', groupId: '901' }
const { revision } = await getGroupRules(group)
await updateGroupRules({
  ...group, revision, confirm: true,
  patch: {
    interaction: true, publicRanking: true, personalStats: true,
    groupOverview: true, interactionCards: true, rankingSize: 10, interactionZone: 8
  }
})
const stats = await getGroupInteraction({ ...group, period: 'week', page: 1, userId: '701' })
const card = await getInteractionCard({ ...group, view: 'personal', userId: '701', period: '7d' })
const png = await renderInteractionCard({ ...group, view: 'overview', period: 'month' })
```

period 可用 today、yesterday、week、month、7d、30d。from 含起点，until 不含终点，均为毫秒时间戳。messages、active 为全群汇总，days 为逐日序列，hourly、mineHourly 按当地 0–23 时汇总。items 仅含名次、显示名和次数，total 为可公开的发言人数。mine、rank 为指定成员次数和公开名次，0 名表示没有公开名次。关闭个人查询后个人计数归零，关闭排行后不返回榜单。卡片 view 可选 ranking、personal、overview。结构化卡片含按钮指令，渲染接口只返回 PNG。

## 日报、周报和月报

在「群聊互动 → 群聊报表」分别启用以下各项。默认都关闭。保存后可以预览上一完整周期的实际卡片，预览不会发送到群内。关闭互动总开关会暂停所有报表。

| 成员查询 | API kind | 覆盖时间 | 自动推送日期 |
| --- | --- | --- | --- |
| /柠檬群日报 | daily | 昨天 | 每天 |
| /柠檬群周报 | weekly | 上周一到上周日 | 周一至周日任选 |
| /柠檬群月报 | monthly | 上一个自然月 | 每月 1 至 31 日，短月取最后一天 |

每种报表独立配置消息与活跃人数、活跃高峰、发言趋势、公开排名。趋势按小时或按日绘制。排名最多展示一页，遵守退出设置和公开排名开关。统计中途启用、机器人离线或平台只下发部分消息时，报表也仅包含已记录的消息。没有记录的时段按零显示。

- 自动推送需单独开启。使用群时区、当前机器人及本群目标，服务器型平台沿用选定文字频道。开启后如刚好在补发窗口内，也可能立即发送。
- 后台按分钟检查，离线或重启后仅补发到期不足 15 分钟的任务。以计划时刻所在日期计算周期，跨午夜补发仍使用原周期。
- 自动发送前在 SQL 中登记群、频道、周期及报表起始日期，记录保留 90 天。同一报表不会因改时间或重启而重复自动推送。提交后结果不明时不自动重发，避免重复。人工调用发送 API 会单独发送。
- 发送依赖机器人拥有主动发言权限及平台额度。图形开关、按钮能力沿用群聊互动设置。主动推送的按钮允许群成员使用，可重复点击查询，后续回复按钮绑定点击者。个人查询仍在群内可见。

### 插件复用

通过 getGroupRules、updateGroupRules 读取并替换单个周期的完整配置，保留其他周期。getGroupReport 和 renderGroupReport 需要群管读取权限，sendGroupReport 和修改配置需要群管写入权限。类型从 alemonjs-console/client 导出，包括 GroupReportQuery、GroupReportKind 和 GroupReportPlan。

```ts
import {
  getGroupRules, updateGroupRules, getGroupReport,
  renderGroupReport, sendGroupReport
} from 'alemonjs-console/client'

const group = { platform: 'onebot', botId: '42', groupId: '901' }
const { rules, revision } = await getGroupRules(group)
await updateGroupRules({
  ...group, revision, confirm: true,
  patch: {
    interaction: true,
    weekly: {
      ...rules.weekly, enabled: true, automatic: true,
      day: 1, time: '09:00', summary: true, peak: true, trend: true, ranking: false
    }
  }
})
const query = { ...group, kind: 'weekly' as const }
const report = await getGroupReport(query)
const png = await renderGroupReport(query)
// 在调用方确认需要额外发送时调用
const sendNow = () => sendGroupReport({ ...query, revision: report.revision, confirm: true })
```

day 在日报固定为 1，周报从 1（周一）到 7（周日），月报为 1 至 31。time 使用 24 小时制 HH:mm。report 返回 kind、from、until、zone、revision 和 card。时间范围左闭右开。card 含 rows、buttons 及可选 trend。手动发送结果包含 state 和 mode，仅 confirmed 表示已获成功回执。

### 推送记录、测试与补发

在「群管理设置 → 群聊互动 → 报表推送」使用页面上方的平台、机器人和群选择器限定范围。停止报表或关闭群聊互动后仍可查看已有记录。报表预览不发消息，**测试发送会实际向当前群发送上一完整周期的报表**，带【测试】标记。测试、补发和重试都需要确认。测试不占用定时发送名额。

记录按发送开始时间倒序排列。筛选条件可组合报表类型、结果和时间范围，时间输入使用浏览器时区，报表所属日期使用本群时区。旧版定时记录没有的字段不做猜测。聊天指令的被动回复不计入主动推送记录。

| 状态 | 含义与处理 |
| --- | --- |
| pending | 已登记，尚未收到最终结果。启动时将遗留的发送中记录标为未确认 |
| confirmed | 框架返回发送成功，不代表成员已阅读 |
| failed | 明确未发送或被拒绝，例如机器人离线、授权或参数错误。修复原因后可以重试 |
| unconfirmed | 未取得明确回执或发送中断。先在群内核对，不会自动重发 |

- 定时推送在到期后 15 分钟内对明确失败最多再试两次，相邻尝试至少间隔一分钟。账号离线期间等待恢复。中途取消自动推送或关闭报表会停止调度。
- 每条明确失败的记录只能派生一次直接重试。重试失败后在新记录继续操作。重试使用原周期和当前报表内容，保留测试标记。频道或时区变化、原周期已超出保留期时拒绝重试。
- 手动补发可选择某天、某周内任一天或某月内任一天。整个周期必须已结束且仍在 90 天数据保留期内。会按当前群配置和现有统计重新生成，可能重复发送。需要补发已有记录时，点击「填入补发日期」，核对后再确认。旧记录缺少周期时可自行选日期。
- 发送结果记录不存聊天正文、原始平台错误对象或图片。每条记录有独立 id，parent 关联上一条尝试。记录保留 90 天。

插件读取需要群管读取权限，实际发送均需要写入权限。面板可分别授予记录查询、测试、重试和补发权限。类型 GroupReportRun、GroupReportHistoryQuery 及以下方法均从 alemonjs-console/client 导出。

```ts
import {
  getGroupRules, listGroupReportRuns, testGroupReport,
  retryGroupReport, resendGroupReport
} from 'alemonjs-console/client'

const group = { platform: 'onebot', botId: '42', groupId: '901' }
const { revision } = await getGroupRules(group)
const action = { ...group, revision, confirm: true }
const history = await listGroupReportRuns({
  ...group, kind: 'weekly', state: 'failed',
  from: Date.now() - 7 * 86400000, until: Date.now(),
  limit: 20, offset: 0
})
// 以下函数仅在调用方完成确认后执行
const test = () => testGroupReport({ ...action, kind: 'weekly' })
const retry = (id: string) => retryGroupReport({ ...action, id })
const resend = (date: string) => resendGroupReport({ ...action, kind: 'weekly', date })
```

筛选 from 含起点、until 不含终点，均为毫秒时间戳。limit 为 1–100。返回 total 与 items，列表项 retryable 表示明确失败且未派生重试，实际操作还会复核当前配置和权限。补发 date 格式为 YYYY-MM-DD。发送方法返回记录，检查 state、mode 和 reason 判断结果。配置 revision 过期时重新读取并核对目标，不能直接重复提交。
