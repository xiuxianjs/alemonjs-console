# 平台调用边界与配套安装

框架负责管理会话、插件访问鉴权和运行时指令权限。控制台负责 SQL 数据、群管业务规则、审批策略、去重、确认和审计。机器人操作必须通过 ALemonJS 公开 Hook。协议参数、SDK 调用、接口地址和原始响应格式由框架与适配器处理。若缺少能力，先扩展框架的类型和 Hook，再实现相应适配器并验证，最后在控制台开放入口。不允许通过伪造原始事件、调用客户端或手写平台请求补位。

## 本地安装

开发版使用配套的 ALemonJS 本地构建。先在框架包目录构建 lib 和 dist，再从插件目录执行 `ALEMONJS_CORE=/path/to/alemonjs/packages/alemonjs yarn test:paired`。脚本在临时目录安装并核验框架包，运行构建、回归和迁移页面检查，不改写本项目依赖。旧版框架不能转发新版 Webhook。

本地候选包请按[配套安装和回退](independent-takeover.md)操作。框架正式发布后，源码构建可运行 `yarn install` 和 `npm pack`，打包会执行 `yarn bundle`。上线前请完成[发布检查](release-1.0.0.md)。

## 管理接口与最小授权

在框架控制台打开「系统 → 角色与权限」，创建角色后勾选「运营控制台」，按需勾选额外操作，在「成员」中创建账号并分配角色。成员使用「成员登录」进入，只能访问授权范围内的应用。操作清单由本插件的 `src/api-router.ts` 注册，群管写操作沿用 `groupActions` 的描述和读写分类。新增写操作不会自动加入已保存的角色。


管理员浏览器沿用框架登录态。需要限制脚本时，由管理员调用框架的 `POST /api/console/auth-delegate`，正文可用 `{"app":"alemonjs-console","actions":["view.friends","contacts.sync"],"minutes":15}`。客户端仅在请求插件 `/apps/alemonjs-console/api/` 下的接口时使用返回的 Bearer 令牌。受限令牌不提供网页登录权限。

| 操作 | 所需授权 |
| --- | --- |
| 应用基础访问 | 仅会话、空概览和版本号。首次读取和写入后的状态都按页面过滤 |
| 指令、应用指令、事件、工作流、素材 | 分别为 `view.commands`、`view.app-commands`、`view.events`、`view.workflows`、`view.assets`。读取图片与画布预览需素材权限 |
| 工作流试运行、执行记录 | 分别为 `flow-preview`、`flow-history` |
| 好友、群聊与成员、申请、最近会话 | 分别为 `view.friends`、`view.groups`、`view.requests`、`view.recent` |
| 通讯录推送、推送记录 | 好友和群聊名单分别要求 `view.friends` 和 `view.groups`。仅有 `view.push` 和发送或频率管理权限时，只开放相应操作，不显示名单。记录要求 `push.history`，重试与取消另需操作权限。 |
| 群管中心 | `view.moderation` 开放群列表与平台能力。各查询还需 `groups.` 加方法名，例如 `groups.listJoinRequests`。卡片预览需 `groups.getGroupCard` 及对应来源权限 |
| 事件导出、导入 | `view.events` 加 `events-export` 或 `events-import`。导入还需 `event-reply`，新增素材需 `upload` |
| 通讯录同步 | `contacts.sync` 加对应列表的读取权限 |
| 指令、素材、事件、工作流、回调令牌、指令权限 | 分别为 `rules`、`upload`、`event-reply`、`workflows`、`rotate-hook`、`permission` |
| 导出、导入 | `rules-export` 或 `rules-import`，导入还需 `rules`，写入素材时还需 `upload` |
| 社交写入 | `social.` 加操作名，例如 `social.mute`、`social.decide` |
| 全量名单预览与推送 | `push.createDirectoryPush`、`push.createPush` 和对应的 `view.friends` 或 `view.groups` |
| 创建、取消、重试推送 | `push.createPush`、`push.cancelPush`、`push.retryPush`，取消和重试还需 push.history，写入前会重新校验。旧版单发入口也校验创建权限 |
| 群管写入 | `groups.` 加方法名，例如 `groups.updateGroupRules`，与插件公开方法共用读写分类 |

升级时请为已有角色和脚本补选需要的页面读取权限。仅勾选应用不会授予业务数据。页面内的写操作需要同时勾选页面和操作，例如仅查看并导出指令需要 `view.commands` 和 `rules-export`。只授予导出的旧脚本仍可按指定指令导出。群管平台与社区操作支持单独授权，例如 `groups.platformAction.rename` 仅修改群名。原有 `groups.platformAction` 和 `groups.communityAction` 各自包含整组操作，按需选择。

动作授权不替代平台权限、确认参数和版本校验。已提交的定时任务由后台继续执行。受限授权随签发它的管理会话或插件实例失效。切换账号或应用重载后重新授权。

好友申请和机器人入群邀请由插件中间件收集，存入 SQL 表 `ac_social_requests`。有效期为 24 小时，每次查询最多返回 200 条。重启后保留未过期记录，将处理中断的申请标为未确认，避免重复审批。群管记录与推送任务使用原 SQL 数据库。历史指令、事件、权限、素材、Webhook 和工作流继续使用原配置旁的 `.console` 目录。

## 公开接口

[好友、群聊与主动推送](social.md) 使用 useSocial、socialCapabilities 和 useConnection。网页继承框架管理会话。插件通过 alemonjs/panel 的 requirePanelSession 校验权限，通过公开 Hook 处理社交操作。[推送队列](push.md) 复用 useSocial 的 prepare 和 send，图片配额查询复用同一账号的能力快照。

| 需求 | 从 alemonjs 导入的接口 |
| --- | --- |
| 平台可用动作 | guildCapabilities(platform) 查询静态能力，useGuild(ctx)[0].capabilities() 核实 OneBot 12 改名和 Telegram 全员禁言。平台权限仍以实际回执为准 |
| 同步账号和通讯录 | useConnection、useMe、useGuild、useMember 配合 connectionAccounts 和 contactRows。插件保留分页、快照完整性检查和入库逻辑 |
| 事件和审批 | guildMemberSubjects、guildEventDetails、guildRequestDetails、useRequest(ctx)[0].guild({guildId,flag,subType,filtered,approve,reason})。QQ 官方审批使用 decide |
| 资料和通讯录 | useGuildDirectory(ctx)[0] 的 info、members、channels 和 roles，useMember(ctx)[0].profile。partial 列表不得作为清理依据 |
| 管理操作 | useGuild 的 mute、muteState 和 update，useMember 的 voiceMute，useChannel 的 createText。KOOK 麦克风开关单独处理 |
| 复用插件数据 | 从 alemonjs-console/client 调用 getGroupCapabilities、platformAction、communityAction 等。沿用 Expose 调用方权限、请求 ID 和确认检查，详见 [平台说明](platforms.md) |

能力来源 native 表示有框架支持的平台操作。derived 表示依据框架返回值推导，local 表示本地功能。群管入口根据能力和在线状态展示，写入时仍执行后端校验。Telegram 解除全员禁言会开放普通成员的消息和媒体发送权限，不会还原历史自定义设置。

## 验证范围

npm test 中的 test/platform-boundary.test.mjs 检查前后端源码的依赖、常见客户端调用和 fetch 路径。服务端调用公开面板接口，前端使用插件管理路由。静态检查用于识别回归，不能覆盖所有运行时行为。测试中的模拟机器人和本地 WebSocket 服务不代表生产账号已经授权。

### 验证实际安装包

先执行 `yarn bundle`，再执行 `npm run test:consumer`。测试打包当前 lib 和 dist，在独立临时目录安装，检查前端入口、公开导出，以及外部 TypeScript 项目对客户端的调用。使用 strict 检查调用代码，跳过第三方声明内部检查。默认使用 devDependencies 指定的 npm 正式版核心包。

设置 `ALEMONJS_CORE` 可改用已有的核心 tgz 或已完成构建的核心包目录，无需替换工作区依赖。设置 `CONSOLE_TEST_WORKER=1` 会在临时安装包中额外执行后台回归，使用本地 SQLite 备用驱动和模拟机器人。以下示例使用当前工作区的相对路径。

```sh
ALEMONJS_CORE=../../alemon-workspace/alemonjs/packages/alemonjs CONSOLE_TEST_WORKER=1 npm run test:consumer
```

## 查询运营目录

已获得 moderators 授权的插件可通过 listConsoleCatalog 找到自定义命令、事件响应、工作流 ID。查询只读取运营插件本地规则，不触发指令或试运行，也不返回回复内容、权限名单、工作流目标、动作参数和 Webhook 密钥。不要将目录或统计结果直接作为普通用户帮助列表，目录包含未启用和受权限限制的条目。

```ts
import { listConsoleCatalog, getWorkflowHistory } from 'alemonjs-console/client'

const page = await listConsoleCatalog({
  kind: 'workflows', search: '天气', enabled: true, offset: 0, limit: 20
})
for (const item of page.items) {
  if (item.kind !== 'workflows') continue
  const failed = await getWorkflowHistory({ flowId: item.id, status: 'failed' })
  console.log(item.name, failed.records.length, failed.more)
}
```

kind 必填。commands 返回 trigger、aliases 和 enabled，events 返回 event、enabled 和 forward，workflows 返回 id、name、enabled、trigger 和顶层步骤数 steps。search 匹配触发词、别名、事件名、工作流 ID 或名称。分页从 offset 0 开始，默认每页 50 条，最多 200 条。旧框架未提供工作流完成订阅时仍可查目录，归档结果的 active 为 false。
