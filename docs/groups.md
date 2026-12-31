# 群管中心与插件 API

插件启动后接收事件，每 5 秒处理到期任务。网页可随时关闭。默认本地 SQLite，具名数据库沿用 [安装说明](../README.md)。同一套群管表使用单个运行实例，避免多个进程同时提醒和恢复任务。

从旧群管插件迁移请看[逐项复盘和导入步骤](upgrade.md)。

[逐平台能力与操作权限](platforms.md)

## 启用顺序

1. 进入「社交管理 → 群聊管理」，在目标群点击「群管理」。默认打开群概览，可切换到群管理设置、入群申请、成员管理、活跃统计或处置记录。展开「切换群聊」可以查找其他已知群或手填 ID。历史记录中的群可能已经退出。
2. 入群申请自动入库。按群开启 notify 可以发送提醒。先在测试群开启 verify，保留默认人工复核。欢迎语 welcome 和离群语 leave 支持 `{user}` 和 `{id}`。空文本关闭对应消息。
3. 开启 guard 后配置违禁词和刷屏阈值。建议首次将两种禁言时长设为 0，仅警告。检查处置记录后再增加时长。切换前关闭 qq-group-admin 和全局事件响应中重复的规则。旧配置、旧申请不会自动导入。

OneBot 11、Milky、ICQQ 和 QQ 官方普通群按适配器上报的事件处理。平台需要提供对应事件、发言、成员查询和管理权限。除 QQ 官方普通群支持按平台现存申请补录外，安装前、离线期间或被上游拦截的申请无法补录。邀请和好友申请仍走原入口。申请本地有效期为 24 小时，平台可能提前失效。已过滤申请不可审批。平台回执不明确时先去平台核对，避免重复操作。数据库含申请说明、审批凭据和验证内容，请限制文件和数据库访问，历史记录需按运营要求自行归档。

## 复用 API

在宿主配置中按插件名授权，重载控制台插件生效。默认两项均为空。moderators 包含读取权限，授权范围覆盖全部群。调用插件需要自行校验聊天操作者及其管理范围。

```yaml
alemonjs-console:
  groupReaders: [example-reader]
  moderators: [example-admin]
```

在插件运行上下文中调用，身份由框架提供。下面的写操作需由管理员确认后执行。

```ts
import { listManagedGroups, getGroupRules, updateGroupRules, listJoinRequests } from 'alemonjs-console/client'

const account = { platform: 'onebot', botId: '42' }
const groups = await listManagedGroups(account)
const group = { ...account, groupId: '901' }
const pending = await listJoinRequests({ ...group, state: 'pending' })
const { revision } = await getGroupRules(group)
await updateGroupRules({
  ...group, revision, confirm: true,
  patch: { verify: true, timeout: 300, attempts: 3, reminder: 60, penalty: 'review' }
})
```

ID 用字符串。列表返回 `{ total, items }`，支持 offset 和 limit，默认从 0 取 30 条，每页最多 100 条。申请、验证和处置列表可传 state。记录操作传列表行的 id。版本冲突时重新读取并核对修改。

| 方法 | 参数和行为 |
| --- | --- |
| listManagedGroups | 传 platform 和 botId，返回群名、群 ID 和 pending 数量 |
| getGroupRules / updateGroupRules | 读出 rules 和 revision，提交部分 patch、原 revision 及 confirm 为 true |
| listJoinRequests / decideJoinRequest | 审批 pending 申请，传群、id、approve、confirm 为 true 和可选 reason，approve 为 false 表示拒绝 |
| listVerifications / reviewVerification | 处理 pending 或 review，传群、id、accept 和 confirm 为 true，accept 为 false 只取消验证，成员留群 |
| listGuardLogs | 查看自动处置动作、时长、原因和回执，unconfirmed 需人工核实 |

## 规则与恢复

- verify 默认关闭。开启后由新成员发送“入群验证 XXXX”，支持 QQ 按钮时还可按顺序点选字符，默认四个。默认限时 300 秒，提前 60 秒提醒，允许 3 次。timeout 范围 30–86400 秒，reminder 小于 timeout，0 关闭提醒。attempts 范围 1–20。penalty 默认 review，明确选择 kick 才尝试移出。
- 未过期题目重启后继续。停机期间过期、发题失败和处置不明转人工复核。离群结束当前验证，关闭验证会取消本群待答和待复核记录。
- words 为不区分大小写的子串列表。默认 10 秒内超过 8 条文字消息触发防刷屏，使用 floodSeconds 和 floodCount 调整，floodCount 为 0 关闭。wordMute 和 floodMute 单位秒，默认 600，0 仅警告。同群同人冷却 60 秒。计数和冷却在内存中，重启或修改配置后重置。
- exempt 填成员 ID 列表。已识别的主人、机器人、群主和管理员豁免。禁言或移出前再查实时角色，无法确认是普通成员时跳过。

## 执行前的身份和权限检查

- 插件通过 `moderateMember` 处置成员时，先检查近期完整快照，再用 `useMember().profile()` 查询当前身份。机器人、主人、管理员、本群授权成员和豁免成员受到保护。身份不符、无法核实或处置前账号下线时不会调用禁言、解禁或踢人接口。
- `skipped` 表示本次未提交，原请求编号不会重新执行。只有 `confirmed` 表示平台已确认。遇到 `pending` 或 `unconfirmed` 先核实结果。重启时，上次中断的 `pending` 群管请求转为 `unconfirmed`，不会自动再次提交。调用方失去权限后读取回执也会被拒绝。
- OneBot 11、Milky、ICQQ 在社交管理页操作成员前查询当前角色。取消管理员权限仅对已核实的管理员开放。聊天指令分开核对发令者与目标成员，主人发令时仍检查目标的保护状态。
- 群管授权变更在数据库事务提交前复核权限。QQ 历史申请补录在每页查询前后、分批写入时和提交前复核账号与权限。中途撤权会停止补录并回滚本次写入。审批已经认领、尚未提交时失去权限，申请恢复为待处理。已向平台提交但结果不明的审批保留未确认状态，不会自动重新提交。

## 分群授权和黑名单

固定群管指令和机器人状态使用 ALemonJS 路由 DSL 注册，可在应用指令目录中查看路径和说明。内置指令统一使用 `/柠檬` 前缀，群内发送 `/柠檬帮助` 查看入口。天数嵌在指令名中的成员清理请求使用动态匹配。自定义指令先在中间件执行，同名规则可能覆盖这些路由。

聊天管理指令（chat）默认开启，管理操作仍需授权，不接管旧插件无前缀指令。群内发送 `/群管`、`/群管帮助` 或 `/柠檬帮助` 直接打开常用操作。原有 `/柠檬管理` 前缀继续有效。默认收到图片，支持快捷按钮的平台会随图发送按钮。可发送 `/群管帮助 文字` 查看指令列表。已保存的关闭设置继续生效，关闭后，已识别的管理指令只提示开启位置并提供帮助入口，不执行操作。授权名单 admins 和本地黑名单 blacklist 按平台、机器人、群分别持久化，每份最多 200 个 ID。已豁免或授权的成员不能同时列入本地黑名单。

- 群主和机器人主人可授权、撤权。平台管理员和已授权的本群成员可以执行日常管理。授权不修改平台身份。除机器人主人事件外，执行管理指令需要平台提供可核实的成员身份。
- 修改本地名单只改变后续处理。在线并收到申请时自动尝试拒绝，已在名单中的成员重新入群时尝试移出。聊天拉黑还会立即尝试移出当前成员。移出失败时本地规则仍生效。
- QQ 官方普通群支持另行操作平台黑名单。平台拉黑会移出并拉黑。两份名单独立，解除一处不会删除另一处。旧插件的名单和授权不会自动导入。

| 聊天指令示例 | 作用 |
| --- | --- |
| `/群管管理员`、`/群管授权 123`、`/群管撤权 123` | 查看和维护本群授权 |
| `/群管成员 1`、`/群管刷新成员`、`/群管我的openid` | 查成员和本人的标识 |
| `/群管禁言 123 10m`、`/群管解禁 123`、`/群管踢人 123` | 指定成员，默认禁言 10 分钟，支持秒、分钟、小时、天 |
| `/群管禁言状态`、`/群管全员禁言`、`/群管解除全员禁言` | 查询或更改群禁言，取决于平台能力 |
| `/群管黑名单`、`/群管拉黑 123`、`/群管解除拉黑 123` | 本地名单 |
| `/群管平台黑名单`、`/群管平台拉黑 123`、`/群管平台解除拉黑 123` | QQ 平台名单 |
| `/群管入群申请`、`/群管同意 1`、`/群管拒绝 2 理由` | 按本人在本群查看的申请编号审批 |
| `/群管清理30天未发言的人`、`/群管清理从未发言的人` | 仅生成预览，按回复中的预览码确认或取消 |

成员操作优先使用完整 ID，也支持单个提及、唯一中文昵称和成员列表中的 `#3` 等编号。成员及申请编号只对应本人最近查看的该页，五分钟有效。群内展示的列表包含 ID 和昵称，请按需开放。

## 未发言清理

宿主配置启用 `alemonjs-console.activity: true` 后重载插件，按群从首次观察到群事件开始积累记录。启动时关闭统计会重置统计起点。不会自动定时踢人。平台离线、事件被拦截等情况会让统计漏记，确认前请人工核对。

清理只考虑统计开始后加入的普通成员。缺少角色、入群时间或完整名单时跳过成员或中止。天数 0 表示从未发言，包含新入群成员。预览每批最多 20 人，五分钟后失效，重启或重新预览会使旧预览失效。确认前再次拉取成员并逐人核对角色、入群时间和发言变化。取消不会移出任何成员。请求超时时先查处置记录。

## 新增 SDK 接口

从 `alemonjs-console/client` 导入。读取需 groupReaders 或 moderators，写入及生成清理预览需 moderators。插件授权覆盖所有群，与聊天管理员名单独立。调用插件必须使用可信的消息发送者 ID 核对权限。清理预览按调用插件和群绑定，转给聊天用户时还要绑定发起人，避免让另一名操作者使用该编号。

| 接口 | 除群标识外的参数 |
| --- | --- |
| getGroupAccess | 返回 admins、blacklist、chat、revision |
| checkGroupPermission | userId，返回平台角色 role、是否授权 delegated、canManage 和 canGrant。身份未知时拒绝 |
| setGroupAccess | list 取 admins 或 blacklist，传 userId、enabled、revision、confirm |
| listPlatformBlacklist | 可选 after，下一页传上次的 next |
| getGroupMuteState | 返回 mode、members |
| getGroupCapabilities | 查询本群支持的操作、来源和机器人权限 |
| platformAction | 黑名单、全员禁言、群名、名片、头衔、平台管理员。详见[参数表](platforms.md) |
| previewCleanup | days 取 0–3650，返回 id、since、expiresAt、total、items |
| resolveCleanup | 传预览 id、execute 和 confirm。execute 为 false 取消，为 true 逐人复核并移出 |

```ts
import { getGroupAccess, setGroupAccess, previewCleanup, resolveCleanup } from 'alemonjs-console/client'

const group = { platform: 'onebot', botId: '42', groupId: '901' }
const { revision } = await getGroupAccess(group)
// 仅在群主已核对授权对象并确认后调用
await setGroupAccess({ ...group, list: 'admins', userId: '123', enabled: true, revision, confirm: true })

const plan = await previewCleanup({ ...group, days: 30 })
// 示例仅预览并取消。执行前要再次确认操作者、目标群及原名单
await resolveCleanup({ ...group, id: plan.id, execute: false, confirm: true })
```

## 发言与昵称

发言统计和昵称历史默认开启。配置 `activity: false` 并重载可停用。按平台、机器人和群分别存储。升级后从首次采集开始，旧版的最后发言时间不足以推算发言总数。关闭统计后可以继续读取旧记录。

| 指令 | 口径 |
| --- | --- |
| `/群管发言榜` | 近 7 天发过言的人按累计次数降序排列，默认显示前 10 人 |
| `/群管潜水榜` | 曾发言但近 7 天没发言的人，按最后发言时间从早到晚排列 |
| `/群管查昵称 123` | 从新到旧显示该群成员最近 10 条昵称记录 |
| `/群管面板`、`/群管帮助`、`/群管帮助 文字` | 管理概览、图形帮助、纯文字帮助 |

天数是以当前时刻为终点的连续 24 小时窗口，范围为 1 到 3650，默认 7 天。统计收到的成员群消息，包括非文字消息和指令，跳过已识别的机器人。每人保留最近 64 个消息 ID 的摘要用于去重，缺少 ID 时按事件计次。离线、上游拦截和旧消息重放可能影响统计。榜单可能包含已离群成员，不能据此直接执行清理。

成员列表同步及成员、消息事件都可更新昵称。连续同名合并，每人保留最近 50 条。时间表示机器人观察到变化的时刻，平台返回的群名片和昵称可能不同。

[发言榜卡片示例（模拟数据）](ranking-example.png)

## 自动审批

- **本地审批**在分群配置中填写 allow 名单，并打开 autoApprove。默认关闭。收到新的待审批申请后先核对本地黑名单，再对明确在白名单内、没有风险提示或机器人标记的申请尝试通过。已过滤、过期、不明确的申请不会自动通过。不会追溯处理旧申请。
- **QQ 平台审批**在 QQ 官方普通群的「平台审批」中读取或调整。聊天中使用 `/群管自动审批` 查看，群主或机器人主人可用 `/群管自动审批 开启` 和 `/群管自动审批 关闭`。平台策略可能在机器人收到事件之前生效，修改本地名单不会变更平台规则。平台策略标识不一致或绑定多个群时停止修改。机器人需有对应管理权限。

## 管理卡片和快捷按钮

在「群概览」展开「手动发送群消息」，选择面板、帮助、发言榜、潜水榜、入群申请或审批策略。预览不会发消息。确认发送时按最新数据生成，群内所有人都能看见，请注意成员信息的可见范围。

启用聊天指令 chat 后，cards 默认开启。框架报告支持图片或 Markdown 配按钮时，面板提供查询入口。QQ 群管理端主动发送的申请卡片为前 5 项提供同意和拒绝按钮，聊天禁言和本地拉黑结果提供解禁或解除拉黑。查询、刷新（包括刷新成员）和翻页按钮发送带应用前缀的指令，走普通 DSL 路由。审批、修改设置、确认清理、撤销操作等使用交互回调。敏感操作绑定原群，个人操作还绑定发起人。点击时重新核验权限和记录状态，单次使用、五分钟过期，重启或修改本群规则后失效。后续经本插件执行的禁言会使先前解禁按钮失效。平台外部操作可能无法获知。

聊天中可从 `/群管面板` 进入统计、成员和群管设置。发言榜和潜水榜的参数依次为天数、页码，例如 `/群管发言榜 7 2`。成员和名单可直接指定页码，例如 `/群管成员 2`。成员编号跨页连续，按编号操作前请先查看对应页。违禁词使用 `/群管违禁词 列表 2`。QQ 群聊开启申请快捷按钮后，`/群管入群申请` 每页显示 3 项，每对同意和拒绝按钮绑定对应申请。

查询名单、榜单和配置时显示图片。空榜、空名单和单次操作结果用文字，快捷按钮直接指向相关操作。QQ 支持 Markdown 时使用文字配键盘。按钮只显示动作，审批和撤销等操作仍会验证群、用户和有效期。

`/群管查看30天未发言的人` 只查名单，可翻页。选择「预览清理」后才生成清理计划，图片列出本批名单，正文说明执行后果与有效期。清理预览提供确认和取消操作。客户端无法显示按钮时，可复制随图发送的完整指令，预览码仅限发起人在原群使用。为便于复制，`/群管我的openid`、`/群管帮助 文字` 和违禁词清空确认码保留文字回复。

群管理、群互动和运行监控卡片使用 jsxp 1.5.1 与 Shotium，需安装平台对应的可选原生包和中文字体，如 Noto Sans CJK。聊天图片使用 WebP，预览接口与客户端渲染方法仍返回 PNG。事件响应自定义画布独立渲染。缺少渲染条件时聊天退回文字，PNG 预览和直接渲染会报错。优先使用平台支持的图片与按钮组合，其次使用 Markdown 图片与按钮。按钮按操作去重，按平台行列及数量限制排列，放不下的查询指令随图列出。只有具备对应交互路由的平台才会收到敏感操作按钮。明确拒绝组合时，保留原图和可公开的查询指令，不显示审批凭据。渲染失败或图片明确未投递时回退文字，支持文字和按钮组合时保留普通指令按钮，超时或投递结果不明确时不补发。发送回执不代表阅读。

### 插件调用

以下方法从 `alemonjs-console/client` 导入。读取需 groupReaders 或 moderators。修改平台策略、修改本群规则和发送消息需 moderators，调用插件必须校验实际操作者。

| 方法 | 群标识之外的参数或返回值 |
| --- | --- |
| listSpeakers | days、inactive、offset、limit 可选，返回 enabled、total、items。每行包含 userId、name、messages、lastSeen |
| getNicknameHistory | userId，返回 enabled、userId 和由 name、at 组成的 items |
| getJoinPolicy | 读取 QQ 群策略，返回 id、enabled、shared、remark、expiresAt、whitelistCount |
| setJoinPolicy | 传刚读取的 id、enabled 和 confirm 为 true。尚无策略时 id 为空字符串 |
| getGroupCard | 传 view 和可选 days，返回 title、subtitle、rows、buttons |
| renderGroupCard | 参数同 getGroupCard，SDK 在调用端渲染并返回 PNG Buffer |
| sendGroupCard | 另传 confirm 为 true，返回 state 和 mode，模式为 buttons、image 或 text |

本地审批通过已有 getGroupRules 和 updateGroupRules 读取和修改 autoApprove、allow。卡片 view 可选 panel、help、ranking、inactive、requests、policy。

```ts
import { listSpeakers, getNicknameHistory, renderGroupCard } from 'alemonjs-console/client'

const group = { platform: 'onebot', botId: '42', groupId: '901' }
const ranking = await listSpeakers({ ...group, days: 7, limit: 10 })
const history = await getNicknameHistory({ ...group, userId: '123' })
const png = await renderGroupCard({ ...group, view: 'ranking', days: 7 })
```

## 入群申请通知模板

在群管中心启用「收到申请时在群内通知」，或由获授权的插件通过 updateGroupRules 设置 patch.notify 和 patch.requestTemplate。使用 getGroupRules 读取当前 revision，保存时传 confirm 和该版本。留空沿用原通知，关闭 notify 后不发送。

模板最长 2000 字符，支持 {name}、{openid}、{openid8}（前八位）、{verify}（申请说明）、{qa}（最多三组问答）、{source}、{risk}、{bot}。只使用框架公开的申请详情。变量都为空的行自动省略，替换后的内容不再解析。整段为空回退默认提示。文本最多 3500 个字符，QQ 按钮卡片保留成员 ID 和前十个非空模板行。申请标识 flag 不能用于模板。

注意群内所有人都能看到通知。建议仅填写「新申请：{name}」，由管理员在群管中心查看申请说明。旧模板里的敏感字段会随模板一起生效，请在确认迁移前核对。

## 欢迎提及和管理员保护

新群默认关闭 welcomeMention。通过 getGroupCapabilities 查询 welcomeMention，平台和目标支持时，可在群管中心勾选「欢迎或验证成功时提及新成员」，或通过 updateGroupRules 设置同名布尔值。发送前重新查询框架 getPushFormats，缺少提及能力时只发文字。旧配置 welcome.mention 随欢迎语迁移，沿用旧版默认开启行为，已有分群规则不被覆盖。

入群事件识别到机器人主人、群主、群管理员、本群授权管理员或豁免成员时，跳过自动验证。旧配置 blockAdmins 关闭时也不会移除该保护。
