# 从 qq-group-admin 迁移到 alemonjs-console

## 插件调用变化

更新后，框架已加载的插件可直接调用控制台公开接口，包括群管操作、名单导入、消息推送和报表。旧的群数据读取、群管理、推送插件授权名单不再生效，升级前可检查已有插件设置的任务和通知。插件停用后，如需停止已创建的周期任务，请在控制台停用相应计划。面板账号角色、群内操作者权限和平台权限继续生效。

## 先确认切换范围

核对了旧项目 src/router.ts 的 34 个注册入口、src/expose.ts 的 16 个动作，以及面板、验证、群管和存储代码。下表列出对应入口和行为差异。覆盖按源码入口统计，多个别名指向同一项能力。平台在线权限仍需在目标账号确认。

| 旧指令（省略常用的 /群管 前缀） | 数量 | 控制台与行为 |
| --- | ---: | --- |
| 帮助、/群管、面板、我的openid | 4 | 文字帮助、卡片和个人 ID。聊天入口需开启 chat |
| 禁言、解禁、禁言状态、全员禁言、解除全员禁言 | 5 | 支持成员 ID、提及和已查看的成员编号。平台能力不足会提示失败 |
| 踢人、拉黑、解除拉黑、黑名单 | 4 | 普通拉黑维护本地名单并尝试移出。QQ 原生名单使用平台拉黑、平台解除拉黑、平台黑名单 |
| 成员、刷新成员、群信息、撤回 | 4 | 群概览提供实时资料和权限。撤回只接受本插件在当前群最近两分钟的最后一条有回执的回复 |
| 发言榜、潜水榜、查昵称 | 3 | 启用 activity 后持续采集，已导入记录可直接查看 |
| 入群申请、通过、同意、拒绝、自动审批 | 5 | SQL 申请队列，QQ 支持手动补录。申请编号绑定操作者和列表，补录不自动处理 |
| 开关、违禁词、刷屏设置 | 3 | 群内修改使用当前版本，清空词表需要五分钟内回复确认码 |
| 进群验证、开启验证、关闭验证、验证状态、重新验证、绕过验证 | 6 | 按群配置，支持等待发题、人工复核、重新发题和放行 |
| 合计 | 34 | 另有未发言成员清理、批次确认和取消 |

内置指令使用 `/柠檬` 前缀，发送 `/柠檬帮助` 或 `/柠檬管理帮助` 查看指令。旧按钮回调不跨插件复用。旧 web 管理口令和 Expose 授权不会自动转移。

## 旧 API 对照

使用 `alemonjs-console/client`，显式传入字符串 platform、botId、groupId。原插件协议名和参数不能直接替换使用。配置和执行操作前，调用插件必须校验实际操作者。

| 旧动作 | 新 SDK |
| --- | --- |
| help | getGroupHelp |
| group_info、bot_state | getGroupInfo、getGroupBotInfo |
| mute_state | getGroupMuteState |
| member_list、member_info | listMembers 读取同步目录，getGroupMember 获取实时资料 |
| ban_list | listPlatformBlacklist，本地名单用 getGroupAccess |
| join_requests | listJoinRequests，补录平台历史用 syncJoinRequests |
| stats | groupStats，合并旧版累计数和本插件已确认记录 |
| mute、unmute、kick | moderateMember，传 operation、requestId 和 confirm |
| ban、unban | platformAction，传 action、userId、requestId 和 confirm |
| approve_join、reject_join | decideJoinRequest，使用队列记录的 id 和 approve |

## 迁移流程

1. 先确认旧机器人账号和数据目录。默认按顺序寻找宿主目录下的 node_modules/qq-group-admin、apps/qq-group-admin 和 plugins/qq-group-admin。多个副本或独立数据目录请显式指定根目录。目标数据库沿用 console 的 SQL 配置。备份旧文件和目标库，确认由同一实例运行。
2. 旧插件停止写入后，在「群聊管理」找到对应的群，点击「群管理 → 群管理设置 → 高级设置 → 旧版迁移」。检测到旧群文件后才会显示迁移入口。未找到文件时请检查插件配置中的旧插件根目录。旧文件不含机器人身份，需要核对账号及群 ID。不同机器人下的 QQ openid 不可直接互换。
3. 选择旧群，点击「预览当前群」，检查数量、规则、冲突和处置统计。确认后按群写入。未配置过的群会立即应用预览中的入群通知、欢迎、验证和自动群管规则。已有分群配置完整保留。
4. 成功后核对群概览、分群配置、发言与昵称。相同预览指纹重试时返回原报告和原操作者 actor，不重复累计。若另一份预览已先提交，当前提交会被拒绝，请用 previewLegacyGroup 读取已保存的报告。如果扫描后源数据或分群版本改变，请重新预览。排队后重新读取来源，在批量写入期间及事务提交前复核授权。提交前失败会回滚本群写入，其他群不受影响。完成后按需开启 chat 和 activity，关闭旧插件的重复规则。

```yaml
alemonjs-console:
  legacyRoot: /path/to/qq-group-admin
  activity: true
```

源目录只读。每个文件上限 64 MiB，目录内部不跟随文件链接。只导入明确映射的字段。SDK 不接受任意文件路径。

| 来源 | 处理 |
| --- | --- |
| config/config.yaml 或 config/default_config/config.yaml | 提取群管、申请、欢迎、离群、验证设置。群文件中显式的开关优先 |
| data/groups/群ID.json | auto 规则、verify.enabled、六项累计统计，保留已存在的新规则 |
| data/speak.json | 同一成员累计次数和最近发言时间分别取较大值，避免重复累加。不会提前本地清理统计起点 |
| data/nickname.json | 兼容字符串和带 name 的对象，保留当前昵称，补充旧昵称。原数据没有时间，显示为旧版导入 |
| data/roles.json | 报告跳过的角色缓存数量，不授予权限 |

重叠统计采用保守合并，无法从旧版累计数推断两段数据中不重叠的发言数量。旧版头像、角色缓存、运行中验证和清理会话、网页凭据、旧按钮和平台名单不写入新库。平台黑名单、平台策略仍由 QQ 管理。旧版全局配置按本次目标群展开，不持续同步。首次迁移默认人工复核，临时禁言、聊天指令、本地白名单自动审批默认关闭。旧卡片素材不迁移。joinRequest.template 支持字符串和逐行字符串数组，迁入 requestTemplate，预览列出将启用的模板。原有规则优先，已导入过的群不会重复导入。

### SDK 示例

```ts
import { listLegacyGroups, previewLegacyGroup, importLegacyGroup } from 'alemonjs-console/client'

const account = { platform: 'qq-bot', botId: 'BOT_ID' }
const groups = await listLegacyGroups(account)
const target = { ...account, groupId: 'GROUP_OPENID' }
const preview = await previewLegacyGroup(target)

// 仅在操作者核对目标和预览并明确确认后调用
async function confirmedImport() {
  return importLegacyGroup({ ...target, fingerprint: preview.fingerprint, confirm: true })
}
```

## 新增操作与验证参数

- refreshGroupMembers 接收群标识并发起后台刷新，queued 表示已排队。syncJoinRequests 仅适用于在线 QQ 官方普通群，返回 total 和 inserted。会遍历平台可见页，不覆盖已处理记录。
- restartVerification 和 bypassVerification 接收群标识、userId 和 confirm。重新发题需已开启验证且能确认是普通成员。旧题随新题创建一起失效。放行仅结束当前验证。
- recallGroupReply 接收群标识和 confirm，不允许调用者传任意消息 ID。重启后旧回执失效。
- updateGroupRules 继续使用 revision、patch、confirm。ownerApproval 限制聊天审批人，requestButtons 控制申请通知和列表按钮。管理端及已加载的插件仍应按自己的操作者权限校验。
- choiceCount 为 4–12，choiceTargets 为 1–4，choiceSets 支持 lower、upper、digit、cn，字符总量必须足够。delaySeconds 为 0–300 秒，后台每五秒扫描，人工重新出题立即执行。模板支持 choicePrompt、successText、timeoutText、failKickText、remindText。验证次数范围为 1–20。
- muteDuring 只用于具备按钮能力的 QQ 普通群。发送题目成功、可查禁言状态且明确没有已有禁言时才尝试。解禁前再次核对到期时刻。无法确认时依赖平台自然到期。停机期间超时的验证交给人工复核。
