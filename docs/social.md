# 通讯录与主动推送

[30 个适配器的推送格式与能力查询 API](push-formats.md)

0.12.0 对照工作区 30 个适配器。下表表示有实现路径，账号是否在线、目标可达、授权范围、客服窗口和消息配额仍由平台决定。群聊列统计能拉取的群、服务器、房间、频道或订阅流。按 ID 发送无需先同步通讯录。

| 平台 | 联系人目录 | 群聊目录 | 成员同步 | 主动推送及限制 |
| --- | --- | --- | --- | --- |
| OneBot 11 / 12、Milky、ICQQ | 好友 | 群 | 有 | 用户、群。OneBot 和 Milky 多账号无法唯一定位时禁用写操作。Milky 和 ICQQ 可删除好友 |
| 微信 Wechaty | 好友 | 群 | 有 | 用户、群。依赖当前登录和底层驱动 |
| 抖音 douyin | 私聊会话 | 群会话 | 有 | 用户、群 |
| QQ 官方机器人 | 无 | 频道服务器 | 有 | 用户 OpenID、普通群 OpenID、文字子频道。不会把服务器 ID 当成普通群 ID |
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

好友管理、群聊管理从 SQL 读取本地快照。启动、定时或事件触发后台同步。对可能不完整的目录，保留历史条目并标记 partial，不能据此确认当前成员资格。游标重复或分页失败时不覆盖旧快照。只支持主动发送的平台可以在消息推送中手动输入多个 ID。可选开启 recent 后，从最近会话选择目标。QQ 历史群会话缺少普通群与子频道的区分时，请从明确的群或频道入口选择。

## 跨插件调用

从 alemonjs-console/client 导入。listFriends、listGroups、listMembers、listRecent 读取快照。getSocialCapabilities 查询账号在线状态和功能列表。syncContacts 要求 moderators 授权，listPushChannels 要求 moderators 或 pushers 授权。推送与回执只允许 pushers 中列出的插件。默认无人有推送权限，群管授权不会自动授予推送权限。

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

pushMessage 接受单目标纯文字 1 到 4000 字符，scope 使用 user、group 或 channel。Zulip 群消息可传 topic。每个业务通知提供稳定且唯一的 requestId。新任务由 SQL 保存进度。批量推送、定时和重试请使用 [createPush 及相关 API](push.md)。

框架层可直接从 alemonjs 导入 socialPlatforms、socialCapabilities、useSocial 和 useConnection。useSocial({ Platform, BotId })[0] 提供 capabilities、directory、members、deleteFriend、sendText 和 send。useConnection({})[0].accounts() 汇集连接状态。框架 Hook 不提供控制台的持久化、调用方授权及请求去重。SDK 和协议分页仅由对应适配器及框架处理。
