# 通讯录与主动推送

[30 个适配器的推送格式与能力查询 API](push-formats.md)

### 多账号选择

同一 OneBot 12 连接上的账号按 `平台:用户ID` 区分，用户 ID 中的冒号会保留。适配器按 [OneBot 12 元事件规范](https://12.onebot.dev/interface/meta/events/) 处理首次状态和后续变化。只有连接明确报告支持按账号路由时，才开放多账号名单和发送。图片上传与发送沿用同一账号和连接。发送超时不能证明未送达，请核对记录后决定是否重发。

OneBot 11、Milky 无法区分多个来源时暂停远程读写。已报告名单的连接失去状态后，后台暂停使用旧账号，直到下次确认在线。本地历史仍可查看。

### 成员操作

对可设置管理员的账号，普通成员菜单提供设为管理员，管理员行仅提供取消管理员。账号自身、群主、已标记保护和身份未确认的成员不显示处罚菜单。成员角色来自本地名单。角色不明时先刷新列表，提交时服务器会再次查询成员身份，复核本群管理员和豁免名单。

### 平台能力

对照工作区 30 个适配器。下表表示有实现路径，账号是否在线、目标可达、授权范围、客服窗口和消息配额仍由平台决定。群聊列统计能拉取的群、服务器、房间、频道或订阅流。按 ID 发送无需先同步通讯录。

| 平台 | 联系人目录 | 群聊目录 | 成员同步 | 主动推送及限制 |
| --- | --- | --- | --- | --- |
| OneBot 11 / 12、Milky、ICQQ | 好友 | 群 | 有 | 用户、群。OneBot 和 Milky 多账号无法唯一定位时禁用写操作。Milky 和 ICQQ 可删除好友 |
| 微信 Wechaty | 好友 | 群 | 有 | 用户、群。依赖当前登录和底层驱动 |
| 抖音 douyin | 私聊会话 | 群会话 | 有 | 用户、群 |
| QQ 官方机器人 | 无 | 频道服务器 | 有 | 用户 OpenID、普通群 OpenID、文字子频道、已建立的频道私信。不会把服务器 ID 当成普通群 ID |
| Discord、KOOK | 无 | 服务器 | 有 | 用户、文字频道。选择服务器后还要选择文字频道 |
| Slack、Mattermost | 工作区成员 | 已加入频道 | 有 | 用户、频道。需要对应目录读取权限 |
| Zulip | 工作区成员 | 已订阅流 | 无 | 用户、订阅流。使用流名称，并指定话题或设置适配器默认话题 |
| 飞书、Google Chat | 无 | 聊天、空间 | 有 | 用户、群。飞书用户使用 Open ID，Google Chat 使用用户或空间资源名 |
| Matrix | 无 | 已加入房间 | 有 | 仅按房间 ID 发送。加密房间受适配器限制 |
| Heybox | 无 | 房间 | 有 | 用户、房间内文字频道，需要同时提供房间和频道 ID |
| Twitch | 无 | 当前加入频道 | 在线聊天用户 | 用户、频道，使用用户数字 ID |
| IRC | 无 | 本次连接已加入频道 | 无 | 昵称、频道。只确认客户端接受提交 |
| LINE | 关注者 | 无 | 无 | 用户、群。关注者接口需要平台许可 |
| 微信公众号 | 关注者 | 无 | 无 | 用户 OpenID，受客服窗口限制 |
| Telegram、钉钉、Teams、企业微信、Bubble | 无 | 无 | 无 | 用户、群或会话。Telegram 私聊用正数 ID，群聊用负数 ID。Teams 私聊需已知会话 |
| Instagram、Messenger、WhatsApp、微信客服、微信 ClawBot | 无 | 无 | 无 | 用户。需满足会话、上下文及平台授权要求 |
| 抖音 douyinbot | 无 | 无 | 无 | 仅支持带原始消息上下文的回复，不开放主动推送 |

10 个适配器提供联系人目录，17 个提供群聊目录，15 个提供相应成员同步。28 个有用户推送路径，23 个有群或频道推送路径。群管中心按需查询成员与后台批量同步分别判断。例如 Telegram 可按需查询管理员，但没有全量群及成员列表。

## 操作流程

好友管理、群聊管理从 SQL 读取本地快照。启动、定时或事件触发后台同步。对可能不完整的目录，保留历史条目并标记 partial，不能据此确认当前成员资格。总数超过实收条数、有未处理的后续游标、标为部分或 ID 重复时，按不完整名单处理。完整空名单允许清除平台快照。空回执、游标重复或分页失败时不覆盖旧快照。只支持主动发送的平台可以在好友管理或群聊管理中手动输入多个 ID。可选开启 recent 后，从最近会话选择目标。QQ 历史群会话缺少普通群与子频道的区分时，请从明确的群或频道入口选择。

## 跨插件调用

从 alemonjs-console/client 导入。listFriends、listGroups、listMembers、listRecent 读取快照。getSocialCapabilities 返回平台功能列表 features 和后台观察的账号状态。online 为 false 时请暂停远程操作。routingBlocked 为 true 表示已观察到多个在线账号且无法区分，离线与来源冲突也可能直接返回 online=false。syncContacts 要求 moderators 授权，listPushChannels 要求 moderators 或 pushers 授权。推送与回执只允许 pushers 中列出的插件。默认无人有推送权限，群管授权不会自动授予推送权限。

```yaml
alemonjs-console:
  pushers: [example-notifier]
```

```ts
import { getSocialCapabilities, listPushChannels, pushMessage, getPushReceipt } from 'alemonjs-console/client'

export async function notify(botId: string, guildId: string, channelId: string, requestId: string) {
  const bot = { platform: 'discord', botId }
  const caps = await getSocialCapabilities(bot)
  if (!caps.online || !caps.features.includes('sendGroup')) throw Error('账号不可用')
  const { items } = await listPushChannels({ ...bot, guildId })
  if (!items.some(x => x.id === channelId)) throw Error('未找到文字频道')
  await pushMessage({ ...bot, scope: 'channel', guildId, id: channelId,
    text: '本周活动已开放', requestId, confirm: true })
  return getPushReceipt({ ...bot, requestId })
}
```

pushMessage 接受单目标纯文字 1 到 4000 字符，scope 使用 user、group、channel 或 QQ 专用的 direct。Zulip 群消息可传 topic。每个业务通知提供稳定且唯一的 requestId。新任务由 SQL 保存进度。批量推送、定时和重试请使用 [createPush 及相关 API](push.md)。

框架层可直接从 alemonjs 导入 socialPlatforms、socialCapabilities、useSocial 和 useConnection。useSocial({ Platform, BotId })[0] 提供 capabilities、directory、members、deleteFriend、sendText 和 send。useConnection({})[0].accounts() 汇集连接状态。框架 Hook 不提供控制台的持久化、调用方授权及请求去重。SDK 和协议分页仅由对应适配器及框架处理。

## 好友申请与群邀请

「申请管理」查看 OneBot 11、Milky、ICQQ 已上报的好友申请和邀请机器人入群的请求。其他用户申请加入机器人所在群（含 Milky 受邀用户申请）由群管中心处理。仅安装配套核心和对应适配器才能正常识别事件。OneBot 12 未开放此审批入口。

无需打开控制台。收到事件后写入 SQL 表 `ac_social_requests`，按平台、账号、申请类型、群和平台标识去重。自本地收到起 24 小时后不再展示和审批。启动时和每小时清除过期记录。重启保留待处理记录，账号离线时允许查看，恢复连接后再审批。平台可能更早使申请失效。上游没有投递的事件无法补录。

面板查看使用 `view.requests`，操作需 `social.decide`。默认显示待处理、处理中和结果未确认，勾选「显示已处理申请」还可查看已同意和已拒绝。提交前复核授权并独占该申请，平台未确认或审批途中进程中断会标为未确认，需在平台核对，不会自动重放。平台审批标识仅在待处理和处理中保存，接口不返回该标识。请限制 SQL 数据库访问。

插件须在 `moderators` 中授权，并核实实际操作者身份。按以下方式调用。

```ts
import { listSocialRequests, decideSocialRequest } from 'alemonjs-console/client'

const account = { platform: 'milky', botId: '42' }
const { items, total } = await listSocialRequests({ ...account, offset: 0, limit: 50, history: true })

// 在确认操作者权限和明确选择的申请后调用
const decide = (id: string, approve: boolean) =>
  decideSocialRequest({ ...account, id, approve, confirm: true })
```

limit 允许 1–200，默认 50。申请 id 是本地编号，kind 为 friend 或 invitation，state 为 pending、processing、accepted、rejected 或 unconfirmed。只有 pending 能提交。接口成功代表适配器明确返回成功，失败后先重新查询状态。

## 最近会话计数

recent 默认开启。进入侧栏「聊天室」可读取近 30 天消息正文。机器人运行时即使管理网页关闭也会采集，关闭 recent 停止新增。聊天记录读取需要 view.recent 和 view.chat 权限。启用后按平台和机器人分别保留最近 500 个会话，群和私聊使用独立标识。已识别的机器人消息不计入。ac_recent_receipts 按账号保留最近一批去重摘要（最多 512 个），摘要包含会话、发送成员和消息 ID 的组合哈希。重复上报不更新次数，不以消息正文推断重复。上游未给消息 ID 或已超出窗口时按到达次数计数。

约每 3 秒在一个 SQL 事务内更新会话和摘要。写入失败时合并新增数据，在运行中自动重试。正常停机尝试刷新缓存。异常退出或停机时数据库仍不可用可能丢失尚未提交的事件。关闭采集不清除历史。listRecent 不返回消息正文或去重摘要。


## 从会话安全回复

使用带 socialConversation 的配套核心。控制台通过这个公开 Hook 识别可主动回复的会话。listRecent 的每一项保留兼容的 scope（user 或 group），可直接发送的记录另有 destination。请把完整 destination 传给 createPush，不要用 ID 拼接目标。缺少 destination 的记录只供查阅，包含旧数据库未记录类型的会话。收到新消息后可以获得明确目标。

- QQ 的 user 使用好友 OpenID，group 使用普通群 OpenID，channel 使用文字频道 ID，direct 使用频道私信会话 ID。direct 不能填写发送人的好友 ID。普通群与频道、好友与频道私信即便 ID 相同也分开存储。
- Discord、KOOK、Heybox 按频道定位，保留可用的 guildId。Heybox 需要房间 ID。Zulip 保存订阅流名称和 topic，在同一个流中按话题分开显示。缺少订阅流名称或话题时不推测。
- 勾选参考最近会话后，批量 ID 识别不会把频道或频道私信自动认作好友或普通群。已有名单优先。没有好友或群证据时标记为 conversation，需逐条核实。
- 目录 SQL 的 ac_contacts.destination 为可空 JSON 文本，旧表启动时补列。内容不包含原始事件、正文或平台凭据。重复计数摘要同时区分目标类型、归属和话题。缺少可靠目标的只读记录单独保存，避免覆盖同号的可回复会话。
