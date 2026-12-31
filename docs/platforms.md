# 群管平台对照与接入

覆盖当前工作区 ALemonJS 适配器和本插件。配套框架构建与登录权限见[接入说明](boundary.md)，账号路由和成员身份检查见[社交管理](social.md)。表中“支持”表示存在对应调用路径，实际能否执行还取决于机器人身份、协议实现和群授权。

| 群管中心能力 | QQ 官方普通群 | OneBot 11 | Milky | ICQQ |
|---|---|---|---|---|
| 群资料、成员资料和成员刷新 | 支持 | 支持 | 支持 | 支持 |
| 机器人身份 | 专用接口，含接收模式、主动消息和授权 | 查自身成员 | 查自身成员 | 查自身成员 |
| 入群申请入库、同意或拒绝 | 可另行补录 | 收到事件后 | 收到事件后，过滤申请留在原平台 | 收到事件后 |
| 文字验证、欢迎语、防刷屏、违禁词、分群授权、本地名单、发言榜、昵称记录 | 支持 | 支持 | 支持 | 支持 |
| 成员禁言、解禁、移出、全员禁言开关 | 支持 | 支持 | 支持 | 支持 |
| 查询禁言 | 全员状态和成员 | 依赖禁言时间字段 | 依赖禁言时间字段 | 依赖禁言时间字段 |
| 清理不活跃成员 | 逐人复核 | 逐人复核 | 逐人复核 | 逐人复核 |
| 群管卡片、快捷操作 | 按媒体能力启用按钮 | 图片或文字 | 图片或文字 | 图片或文字 |
| 按钮验证期间临时禁言 | 仅在按钮送达且禁言可核实时 | 无 | 无 | 无 |
| 平台黑名单、平台自动审批、查询历史申请 | 支持 | 无 | 无 | 无 |
| 群名、名片、专属头衔、平台管理员变更 | 无 | 支持 | 支持 | 支持 |

- QQ 官方普通群按事件发现，已记录的普通群参与后台成员同步。QQ 的 guild.list 返回频道。已同步的频道不作为普通群开放群管，手填 ID 时请确认是普通群。QQ 适配器还提供原生批量禁言和移出，清理继续逐人复核，插件未开放直接批量处置。
- 成员禁言时间兼容 shut_up_timestamp、shutup_time、muted_until、mute_end_time。缺少字段、明确分页未完或空列表时返回错误。推算结果仅含尚未到期的成员，全员状态为 unknown。
- 代码核对入口为框架 packages/qq-bot/src/framework-actions.ts 和 register.ts、packages/onebot/src/index.ts、packages/milky/src/index.ts、packages/icqq/src/driver.ts，以及各平台事件转换。测试模拟框架 action 回执，未使用真实群账号。

## 0.8 新增平台能力

下表按群管中心实际开放的范围列出。已接入的群消息可以按群统计发言、记录昵称变化、匹配违禁词和刷屏规则。下列平台自动处置只发警告，入群验证失败转人工。管理操作由维护者在群概览中单独确认。只有当前适配器上报对应事件时才会触发规则。

| 平台 | 群管范围 | 边界 |
|---|---|---|
| OneBot 12 | 群和成员资料、成员进退、欢迎语、文字验证、警告、群管卡片和撤回。连接声明支持群改名时开放改名 | 由框架读取协议配置。适配器查询 get_supported_actions，只有明确包含 set_group_name 才开放 platformAction 的 rename，写入前再次核对。审批、踢人和禁言保持关闭 |
| KOOK | 成员进退、文字验证、搜索成员、昵称、移出、封禁、解封、身份组和文字频道管理 | 麦克风禁言只影响语音，须手动解除。没有限时文字禁言 |
| Discord | 同上，另支持服务器改名、限时禁言、解除、消息置顶、取消置顶和删除 | 限时禁言传 1 到 2419200 秒，不提供麦克风禁言 |
| 抖音 | 成员进退、验证、搜索、群名、申请入库、通过、拒绝、本地白名单审批及黑名单拒绝 | 自动匹配申请短 ID 与群会话 ID。匹配失败按短 ID 留待人工处理。拒绝原因只记在本地 |
| Telegram | 管理员列表、单人资料、群名、移出、封禁、解封、限时禁言、管理员升降和头衔、置顶、取消置顶、删除消息、进退群及验证 | 成员列表只有管理员。使用负数群 ID。限时禁言按本插件保守限制为 60 到 2419200 秒。配套适配器确认支持后开放全员禁言。解除时开放发送权限，无法恢复此前的自定义权限 |
| 飞书 | 频道资料、成员、改名、移出、进退群及验证 | 使用 chat_id 和 open_id |
| Slack | 频道资料、成员、改名、移出、置顶、取消置顶、删除消息、进退及验证 | 按频道 ID 操作 |
| Matrix | 房间成员、改名、移出、封禁、解封、删除消息 | 使用房间 ID |
| Mattermost | 频道资料、成员、改名、移出 | 团队和频道 ID 分开处理，未开放只凭全局帖子 ID 删除或置顶 |
| LINE | 群资料、成员、单人资料、进退群及验证 | 受平台成员可见范围限制 |
| Teams | 会话成员、单人资料、删除消息 | 使用 conversation ID |
| Google Chat | 空间资料、成员 | 使用空间 ID |
| Twitch | 频道资料、当前聊天用户、封禁、解封、删除消息 | 仅返回当前可见用户 |

这里的成员列表与通讯录后台同步分开。Telegram、飞书、Slack、Matrix、Mattermost、LINE、Teams、Google Chat 和 Twitch 可从事件发现群，按需读取最多 100 名成员并标记 partial。部分列表不得用作长期未发言清理依据。IRC 的昵称身份、Heybox 的房间和频道路由、Zulip 的全站用户列表没有接入统一处置。仅出现同名事件或通用结果转换的适配器不会自动开放操作。

### KOOK 与 Discord 的频道

按服务器 ID 建立分群规则。聊天回复发回原文字频道，欢迎、离群、主动卡片、验证及提醒使用分群配置中的 channelId。启用欢迎语、离群提示或验证前须先选择通知频道。保存时核验新选频道归属和类型。没有通知频道时，不猜测默认频道。删除通知频道前请先改选。角色或频道列表带 partial 时，页面仅操作本次查询可见的对象。

平台权限通常需要提交时核验。群概览以 unknown 显示这类操作，实际授权和角色层级由平台执行。本地白名单只管入群审批。插件的 admins 只授予本群聊天管理权限。身份组变更以及平台封禁等操作只通过控制台或 moderators 授权的插件执行。

### 新增插件 API

所有方法使用相同的 platform、botId、groupId。以下查询由 groupReaders 或 moderators 调用，写操作仅限 moderators。HTTP 入口与 SDK 共用校验。

| 方法 | 参数与返回 |
|---|---|
| listGroupChannels | KOOK、Discord。返回 items 和 partial，条目含 id、name、text |
| listGroupRoles | KOOK、Discord。条目含 id、name、locked。托管角色和默认身份组不可改 |
| searchGroupMembers | KOOK、Discord、抖音。传 keyword，最多返回 50 个 id 与 name |
| listCommunityMembers | 上面列明的九个按需查询平台。返回 items 和 partial，Telegram 只列管理员 |
| updateGroupRules | 新增 patch.channelId，仍需 revision 和 confirm |
| communityAction | 传 action、requestId、confirm 和对应操作参数。返回处置 id 和 state |

| communityAction 的 action | 额外参数 |
|---|---|
| rename | value 为群、服务器或频道的新名称 |
| card | userId、value，修改服务器昵称 |
| kick、ban、unban | userId。前两项分别为移出、封禁 |
| timeout、clearTimeout | userId。timeout 另传 seconds |
| voiceMute、voiceUnmute | userId，KOOK 麦克风开关 |
| muteAll、unmuteAll | Telegram 群，要求 roomMuteAll 可用，不需要 userId |
| promote、demote、adminTitle | Telegram 的 userId。adminTitle 另传 value |
| createRole、renameRole、deleteRole | 创建和重命名传 value。重命名和删除传身份组 resourceId |
| assignRole、removeRole | userId 和身份组 resourceId |
| createChannel、renameChannel、deleteChannel | 创建和重命名传 value。重命名和删除传文字频道 resourceId |
| pin、unpin、deleteMessage | messageId。Discord 另传本服务器文字频道的 resourceId |

~~~ts
import { getGroupCapabilities, listGroupChannels, communityAction } from 'alemonjs-console/client'

const g = { platform: 'discord', botId: '42', groupId: '901' }
const caps = await getGroupCapabilities(g)
if (caps.online && caps.items.some(x => x.key === 'channels')) {
  const channels = await listGroupChannels(g)
  console.log(channels.items.filter(x => x.text))
}

// 调用插件完成操作者鉴权和二次确认后，传入本次业务请求的固定编号。
async function timeoutMember(userId: string, requestId: string) {
  return communityAction({ ...g, action: 'timeout', seconds: 600,
    userId, requestId, confirm: true })
}
~~~

同一请求重复提交会被拒绝。收到 unconfirmed 时核实平台结果。频道和身份组删除具有破坏性，请核对目标。各平台入口依据当前工作区 packages 下的 index.ts、driver.ts、adapter.ts 和公开 hook 核对。回归使用模拟平台回执和真实浏览器，未在真实群执行操作。

## 供插件复用

将调用插件名加入 groupReaders 可读，加入 moderators 可读写。授权给插件后，调用方仍须校验发起人的权限。群管中心使用同一套方法和登录校验，HTTP 入口为 POST ./api/groups/方法名。

~~~ts
import { getGroupCapabilities, platformAction } from 'alemonjs-console/client'
import { randomUUID } from 'node:crypto'

const group = { platform: 'milky', botId: '42', groupId: '901' }
const caps = await getGroupCapabilities(group)
const card = caps.items.find(item => item.key === 'card')
if (card?.status === 'available' && operatorConfirmed) {
  const result = await platformAction({
    ...group, action: 'card', userId: '111', value: '新名片',
    requestId: randomUUID(), confirm: true
  })
  console.log(result.state)
}
~~~

示例中 operatorConfirmed 由调用方完成鉴权和用户确认后提供。GroupCapabilities 和 GroupCapability 类型可从同一入口导入。返回 protocol、online、role 和 items。缺少某个 key 表示当前不提供该能力。source 的 native、derived、local 分别表示平台接口、资料推算、插件本地。status 的 available、offline、denied、unknown 分别表示当前可用、离线或账号不唯一、身份权限不足、需进一步核实。能力查询不会试发消息或尝试管理操作。

| platformAction 的 action | 参数和限制 |
|---|---|
| rename | value 为非空群名，需管理员或群主 |
| card | userId 和 value，普通管理员仅可改普通成员 |
| title | userId 和 value，需群主 |
| grantAdmin / revokeAdmin | userId，需群主，目标分别为普通成员和管理员 |
| muteAll / unmuteAll | 开启或关闭全员禁言 |
| ban / unban | QQ 官方普通群平台黑名单，需 userId |

新增编辑动作要求有效数字 ID，禁止编辑机器人自身，名片和头衔显式传空字符串可清除。每次业务操作传唯一 requestId 和 confirm 为 true。重试复用原编号，重复提交会被拒绝。confirmed 表示框架收到成功回执，unconfirmed 或 processing 时先核实平台结果。分群插件授权仍使用 setGroupAccess，与平台管理员互不替代。
