# alemonjs-console 1.0.0

运营插件负责自定义指令、事件气泡、定时任务和 Webhook，也提供群管理、联系人与消息统计。需要 Node.js 22.15+。此开发版的 Webhook 需配套使用已支持独立 Koa Webhook 路由的 ALemonJS 构建，已发布的 2.2.0、2.2.1 不含该路由。

**从框架 2.1.x 升级时，请先备份并停止旧实例。** 已有工作流会随插件启动，历史气泡需要管理员手动迁移。不要同时运行新旧实例。

[安装与回退](docs/independent-takeover.md) · [规则诊断与异常恢复](docs/operations-recovery.md) · [版本说明和发布检查](docs/release-1.0.0.md)

## 功能导航

[机器人运行状态](docs/runtime-status.md)支持主人私聊 `/柠檬状态`、工作台运行监控和插件只读 API。需要提供 `useRuntimeStatus` 的配套框架构建。

[长期路线图和功能验收](docs/roadmap.md)跟踪四个模块的 13 项功能、平台限制和待验证项目。历史记录供对照，本版范围见发布检查。

[消息、用户与指令统计](docs/statistics.md)支持按机器人、会话类型和 UTC 日期查询。采集默认开启。[工作流执行归档](docs/workflow-history.md)保留 90 天的步骤结果，支持按状态翻页、查看已删除任务和插件查询。
本版新增[报表归档与清理](docs/push.md#报表归档与清理)，减少批量文字推送的重复连接查询，并按平台能力展示离线账号的列表。参阅[本地验收清单](docs/follow-up.md)。

## 同步异常通知

从好友或群聊的「同步策略」展开「主动消息提醒」，指定接收异常和恢复通知的好友、群聊、文字频道或 QQ 频道私信。可[配置跨平台主备机器人](docs/push.md#跨平台发送与备用账号)，离线或明确失败时按顺序切换。自动提醒默认不外发。通知记录支持[跨平台筛选、统计、批量重试、CSV 导出和独立保留期](docs/push.md#通知记录筛选与维护)。可[测试发送、查看切换记录和重试失败通知](docs/push.md#通知测试记录与重试)。参阅[通知设置与插件 API](docs/push.md#同步异常主动通知)。

通知记录中的[发送趋势与统计报表](docs/push.md#发送趋势与统计报表)支持按天、周或月查看失败原因、平台与机器人成功率和主备切换路径，可下载 Excel 或 CSV 汇总报表。

可在「同步策略 → 定时报表与发送记录」分别配置[日报、周报和月报](docs/push.md#定时报表与发送记录)。发送时间、内容、接收对象和主备账号按计划独立保存，默认关闭。

## 联系人资料

在好友或群聊列表点击「本地资料」，可以单独固定名称和备注，恢复平台值，调整分组和标签。「同步差异」支持跨页核对、按名称和备注分别保留本地或恢复平台。在「同步记录」打开变更明细可撤销。参阅[批量核对与同步记录](docs/push.md#批量核对与同步记录)。默认保留人工资料，可按平台、机器人和目录配置[自动同步策略与异常提醒](docs/push.md#自动同步策略与异常提醒)。详见[合并规则和插件 API](docs/push.md#本地资料和同步差异)。

## 名单迁移

失败明细默认仅导出未解决的行，完整审计单独下载。Excel 公式或丢失精度的 ID 需要核对原始文本。导入记录、失败明细、修正和撤销均按插件与目标目录隔离。详见[失败行处理 API](docs/push.md#失败行处理与审计)。

导入前可以勾选「跳过错误行」，只导入通过校验的联系人。可在控制台勾选并修正失败行，也能导出 CSV 或 XLSX。1,000 条起默认后台执行，在「后台任务」可暂停、继续、重试或取消。详见[任务控制与在线修正](docs/push.md#暂停继续重试和在线修正)。参阅[后台导入与插件 API](docs/push.md#跳过错误行与后台导入)。

在「名单导入导出」保存映射模板，复用 Excel 和 CSV 的解析参数与列名。打开「导入记录」可查看导入来源、查看并导出失败明细、撤销本次导入实际改变的联系人和分组。详见[模板、记录与撤销 API](docs/push.md#模板记录与撤销)。

## 定向推送

通过「名单导入导出」可分别迁移完整好友和群聊名单，保留名称、备注、分组、标签及成员关系。支持 Excel、CSV 和 JSON。导入时可选工作表、表头行、编码和字段映射，导出时可自定义表头。支持预览冲突和选择备注策略。详见[名单迁移与插件 API](docs/push.md#名单导入导出)。

导入 QQ 导出的 CSV 时，请先选择导出名单的机器人账号。好友列表使用 `openid`，群列表使用 `group_openid`。系统根据表头识别名单类型，选错目录时会提示切换。默认不导入联合 ID 和时间列，未提供名称时以 ID 显示。

在「联系人」切换好友或群聊，点左侧头像查看资料和发送消息。点搜索框旁的「+」打开名单工具，可同步、导入、批量识别 ID 和推送。

「好友管理器」和「群聊管理器」支持添加、重命名和删除分组。勾选多行后选目标分组，核对已选对象再批量移动。移动会替换所选对象的分组，保留标签。分组按平台、机器人和好友或群聊目录隔离，使用 Console 的名单数据。删除分组保留联系人。


在「联系人」选择对象可直接发送。进入名单工具可勾选多条批量发送或按 ID 发送。在「消息推送」按运营任务保存草稿、定时或按周期发送、查看回执、重试失败目标或停止计划。

气泡列表支持「复制消息」和「粘贴消息」，可在好友、群聊、最近会话、指令、事件和工作流之间复用。粘贴单条指令或事件配置时只取消息内容，保留目标、定时和触发设置。确认替换后仍需手动发送或保存。本地图片按素材 ID 引用，需在当前服务中存在。

在「联系人 → 好友或群聊 → 名单工具 → 分组与标签」维护推送名单，选择「定向推送」组合筛选。全量推送中可通过「调整范围与排除」去掉指定对象。「推送频率」针对当前机器人账号设置最小发送间隔与滚动一分钟额度。详见[推送配置与插件 API](docs/push.md)。

## 从框架旧版控制台迁移气泡

框架与插件需配套升级。先备份配置、同名 `.console` 目录和运营数据库。新框架已移除内置回复引擎，未迁移的气泡暂不执行。请安排维护窗口，停掉旧实例再启用新版。

1. 管理员在「自定义指令」和「事件响应」分别点击「识别并迁移」。打开页面只检查旧文件是否存在。校验通过后，规则与记录分别写入 `operations/commands/` 和 `operations/events/`。解析失败、触发词重复、素材缺失或目标已存在时不会覆盖旧文件。
2. 插件只执行新目录中的规则。原 `rules.json` 和 `event-replies.json` 保留在原处，不再同步编辑。可从「迁移记录」二次确认删除对应旧文件。内容发生变化时拒绝删除。共用图片保留在 `assets/`。
3. 停用插件会停止指令、事件响应、定时调度与 Webhook 执行。既有工作流和令牌沿用 `workflows.json`、`hooks/`，随插件启动。回退前先停用新版，恢复匹配版本与备份。详见[升级计划](docs/independent-takeover.md)。

## 规则冲突与定时去重

事件、指令和群管配置页会提示可能的重复回复或拦截。继续传递会允许后续处理，阻止传递可能影响指令和入群验证。提示不会自动停用规则。可见范围取决于当前账号权限。

工作流按任务 ID 和分钟在本地登记执行权。同一配置重启后不会自动重发本分钟已登记的任务。可在「自动化工作流 → 定时执行台账」核对每条气泡，按[恢复说明](docs/operations-recovery.md)处理异常。

## 用剪贴板复用单条配置

- 在「自定义指令」找到要复用的指令，点「复制配置」。选择「新增指令 → 粘贴配置」，粘贴文本并点「校验并填入」。已输入的新触发词会保留。检查别名、权限和回复，再点「保存指令」。同名触发词或别名需要先修改。
- 在「事件响应」复制已配置的响应，编辑目标事件并粘贴。目标事件不变，回复、启用状态和传递设置随配置带入。保存前请核对「阻止传递」和静默拦截。替换已有响应需要确认。

配置是可编辑的单条 JSON，最多 32 MiB。可在不同控制台之间传递。文本可能包含权限名单和本地图片，请仅分享给可信的人。预览不会写入，保存时才导入仍在使用的新图片。指令和事件各自复用，不能混用。使用原有导出、导入和编辑权限，新增图片还需上传权限。浏览器不允许自动复制时可手动选择文本。

## 迁移事件响应

在「事件响应」页选择「导出」，默认选中当前筛选结果里已配置的事件，可以调整选择。JSON 保留每个事件的启用状态、传递设置、气泡顺序、按钮、Markdown、画布和所引用的本地图片。远程图片保留原链接。文件上限为 32 MiB，可分批导出。

在目标实例选择「导入」，核对新增、覆盖、跳过的数量和每个事件的传递设置。默认跳过同名事件，勾选覆盖后需再次确认。未选中的事件保持原样。启用的响应导入后立即生效，请注意「阻止传递」且没有气泡会静默拦截事件。迁移文件仅接受事件响应导出的格式。

成员需要查看事件响应及相应的导入或导出权限。导入还需编辑事件响应权限，写入新图片需上传素材权限。框架需提供 alemonjs/panel 的 validateEventReply 和 panelWriter(ctx).saveEventReplies。

[30 个适配器的推送格式与能力查询 API](docs/push-formats.md)

[群管平台对照与插件 API](docs/platforms.md) · 群概览可查看当前机器人的权限和可用操作。KOOK 和 Discord 请先选通知频道。其他平台的成员查询范围及限制见对照表。

ALemonJS 运营控制台插件。机器人启动后按平台能力同步通讯录，QQ 官方机器人按需刷新群成员，未打开网页也会运行。应用管理和共用素材仍由框架提供。

群内发送 `/柠檬帮助` 查看插件入口，发送 `/柠檬管理帮助` 查看群管理指令。

[群聊互动与插件 API](docs/interaction.md) · 分群开放 /柠檬互动、/柠檬活跃榜、/柠檬我的群名片、/柠檬发言榜、/柠檬我的发言、/柠檬群概况、/柠檬群年度报告、/柠檬我的年度报告，配置群日报、周报、月报与定时推送。
进入**社交管理 → 联系人 → 群聊**，在目标群点击**群管理**，按机器人和群配置入群通知、验证、欢迎语、违禁词和防刷屏。支持分群管理员、聊天管理指令、本地和 QQ 平台黑名单、长期未发言成员清理、发言与潜水榜、昵称历史、自动审批和带快捷操作的管理卡片。详见[群管配置与插件 API](docs/groups.md)。

从 qq-group-admin 切换时，先查看[功能复盘与迁移说明](docs/upgrade.md)。群管中心提供按群预览和一次性导入，旧文件保留在原位置。

## 从框架进入

登录框架后从侧栏「运营控制台」进入，或在同源浏览器中直接打开插件页。两种方式都继承框架会话。页面使用 Hash 路由，例如 `#/commands`，接口和静态资源使用相对路径。

运营操作使用插件自身的管理路由和框架公开的 alemonjs/panel 接口。运行 npm run test:operations 可检查编辑器、社交管理和布局。

脚本可使用[单应用页面和操作权限清单](docs/boundary.md#管理接口与最小授权)。

## 安装

使用 Node.js 22.15+。发布前使用本地配套构建。见[接入边界和安装说明](docs/boundary.md)。将 tgz 安装到机器人项目，保留原有配置并把 `alemonjs-console` 追加到 apps 列表，启动机器人。

```yaml
apps:
  - alemonjs-console
```

### 源码开发

前端开发与验收遵循[Console 前端交互与组件验收规范](docs/ui-detail-review.md)。所有页面和组件均须保持桌面应用式的稳定结构。

在项目根目录使用 Yarn Classic 运行 `yarn install`。控制台前后端共用根目录依赖。

- `yarn dev` 通过 lvyjs 启动 `app.ts`，直接加载 `src/index.ts`。
- `yarn view` 启动 jsxp 卡片预览，默认端口 8080。沿用 qq-group-admin 的卡片主题。访问 `/`、`/groups`、`/status` 查看 QQ 群互动、群管理和运行监控示例，访问 `/harbor`、`/harbor/groups`、`/harbor/status` 查看其他平台的海港主题。
- `yarn dev-fe` 启动 Vite 前端开发服务。
- `yarn typecheck` 严格检查插件、开发入口和 lvyjs 配置。
- `yarn build` 使用 lvyjs 将插件和客户端编译到 `lib`，同时生成类型声明。
- `yarn build-fe` 检查前端类型并将控制台页面构建到 `dist`。
- `yarn bundle` 构建前后端。运行 `npm pack` 时会自动执行完整构建。

不配置数据库时，插件在**宿主工作目录**创建 `data/alemonjs-console/console.sqlite`。已有框架默认连接不受影响。只需要后台同步和 SDK 时无需启用管理端口。

如已开启管理端口，例如 17117，可从应用管理页面进入 [运营控制台](http://127.0.0.1:17117/apps/alemonjs-console/)。请先在框架管理面板登录，再从同一来源打开插件。未登录直接访问会收到 401。反向代理应同源转发 /apps/ 和 /api/，保留 Cookie、Set-Cookie、Authorization、X-Panel-Session 和 X-Console-Revision。插件通过框架在进程内核验会话。旧运营接口已移除，客户端需改用插件下的 ./api/。原工作流回调地址保持不变。

## 可选配置

管理员可在「系统 → 插件配置」编辑以下选项。保存时仅更新宿主配置中 `alemonjs-console` 的改动字段。恢复默认值先填入表单，确认保存后才写入。遇到版本冲突时，请重新读取后再编辑。修改数据库实例名需重启服务，数据需自行迁移。修改补充同步账号或成员活跃度后请重载插件。

```yaml
alemonjs-console:
  syncSeconds: 1800
  recent: true
  statistics: true
  activity: true
  syncAccounts: []
  groupReaders: []
  moderators: []
  pushers: []
```

- 启动时发现账号，每 30 秒探测新增账号，默认每 30 分钟全量同步。syncSeconds 范围 60–86400 秒。收到连接就绪或首次消息时按目录检查同步计划。收到成员加入、离开、更新事件后合并刷新对应群。受前置拦截或适配器事件支持限制，缺失的事件靠定期刷新补齐。
- 账号来源包括连接状态、就绪事件、消息事件、已保存记录及 syncAccounts。通过 useConnection().accounts() 汇总各平台账号。无事件且未被发现的账号可填写 `syncAccounts: [{ platform: "icqq", botId: "123456" }]`。使用字符串 ID。OneBot、Milky 还需观察到实际账号，无法确定归属时暂停同步与写入。同一 OneBot 12 连接可按账号分流，见[多账号选择](docs/social.md)。
- 本版要求 ALemonJS 2.2.2 或更高版本。联系人及主动权限优先由框架的 `socialContacts` 管理，框架缺少该导出时由插件兼容处理，保存在宿主工作目录的 `data/alemonjs/contacts.sqlite`。首次启动只读迁入旧表 `ac_contact_reach`，不删除旧表。即使 Console 配置了外部数据库，也需要持久化该目录。人工备注、标签、同步快照与推送任务仍由 Console 管理。
- 好友和群聊按平台、机器人账号和目标类型分别累计，独立于 recent 开关和 500 条上限。默认保存可识别的私聊和普通群目标、名称、互动时间与次数，不记录消息正文。升级时补录现有名单、可判定类型的最近会话和 QQ 普通群记录，无法还原已淘汰的历史。频道和频道私信不计入普通群和好友。
- QQ 的好友增删、机器人进退群和主动消息开关分别更新关系和权限。群资料返回明确权限时也会更新。收到消息、发送成功均不会自动标为允许。批量预览跳过明确禁止或已解除关系的目标，发送前会再次检查。未知仍可尝试发送，纯历史记录不自动加入全选推送。
- recent 启用后每账号保留最近 500 个会话目标、时间和次数。activity 启用后按群记录成员发言次数、最近发言时间及昵称变化。两项均默认开启。最近会话开启时，Console 插件会在后台保存收到的消息文本和已确认的单目标推送正文，聊天窗口按近 30 天查询。正文保存在插件数据库中，按小时随新消息清理过期记录。框架账号需要 view.recent 和 view.chat 权限才能查看，发送另需 push.createPush 权限。关闭后停止新增，旧数据仍可查。正常卸载会刷新缓存，异常退出时最近一批可能丢失。
- groupReaders 可读分群设置、申请、验证和处置记录，默认空。
- moderators 是授权使用群管写 API 的插件名列表，默认空。配置变更后重载插件。只向可信插件授权，调用方必须先验证聊天操作者的管理权限。

## 数据库

插件通过 Sequelize 读写 SQL。默认 SQLite 使用独立连接，直接使用 Node.js 内置的 `node:sqlite`，无需安装 sqlite3。使用共享数据库时，配置 `@alemonjs/db` 的具名实例。数据库应预先创建，首次启动需要建表和索引权限。具名连接由宿主管理。配置错误直接报错，避免误写其他库。

```yaml
alemonjs-console:
  database: console
db:
  instances:
    console:
      dialect: mysql
      mysql:
        host: 127.0.0.1
        port: 3306
        user: console
        password: "替换为实际密码"
        database: console
```

PostgreSQL 将实例替换为以下配置。具名 SQLite 使用 `dialect: sqlite` 和 `sqlite: {storage: "data/console.sqlite"}`，需由宿主安装 sqlite3 驱动。外置 @alemonjs/db 或使用不同依赖布局时，请确保宿主可解析 mysql2、pg 或 sqlite3 对应驱动。

```yaml
db:
  instances:
    console:
      dialect: pgsql
      pgsql:
        host: 127.0.0.1
        port: 5432
        user: console
        password: "替换为实际密码"
        database: console
```

首次升级会从原 `@alemonjs/db` 文件命名空间导入尚无 SQL 记录的 v0.1 快照，原 JSON 保留。切换 SQL 实例不会自动迁移两个 SQL 库之间的数据。建议一个机器人实例独占一套表。备份时先停用插件，复制 SQLite 数据文件及关联日志，或使用数据库备份工具。限制联系人、群记录和备份的访问权限。

## 平台与列表

[通讯录、主动推送平台对照与插件 API](docs/social.md) 覆盖 30 个适配器。10 个可同步联系人，17 个可同步群聊或频道，15 个支持相应成员同步。28 个可向用户发送，23 个可向群或频道发送。各项有重叠，账号权限和平台限制会影响实际可用性。

同步失败保留旧数据；可能不完整的结果以 partial 标记并合并历史条目，不根据缺失记录删除。该标记为真时不能据此判断当前成员资格。完整快照会替换旧数据，已退出群聊的完整列表刷新后清理关联成员目录。updatedAt 表示最近一次成功同步时间，0 表示还没有数据。查询只读 SQL，不发起平台请求。

好友、群聊、群成员页面优先展示 SQL 数据，也可点「刷新列表」。[主动推送及 API](docs/push.md) 支持图文、按钮、批量目标、定时发送、推送记录和按目标重试。支持按 ID 推送，也可从最近会话进入。接收回执不代表已读。

## 插件开发

客户端入口不加载管理页面，也不打开数据库。调用方与提供方须在同一框架进程。

```ts
import { listFriends, listGroups, listMembers, listRecent } from 'alemonjs-console/client'

const account = { platform: 'onebot', botId: '42' }
const friends = await listFriends(account)
const groups = await listGroups(account)
const members = await listMembers({ ...account, groupId: '17', offset: 0, limit: 50 })
const recent = await listRecent(account)
```

四个查询动作支持 search、offset、limit，默认每页 50，最大 200。响应含 platform、botId、kind、updatedAt、partial、total、offset、limit 和 items。成员页另含 groupId，每项有 id、name、note，按平台能力和配置可提供 role、lastSeen。时间单位为毫秒。

无需依赖 SDK 的调用方式如下。

```ts
import { Expose } from 'alemonjs'
const result = await Expose.create().call(
  'alemonjs-console', 'alemonjs-console', 'listMembers',
  { platform: 'onebot', botId: '42', groupId: '17' }
)
if (result.ok) console.log(result.data)
else console.warn(result.error.code)
```

### 群管写操作

在 moderators 中填写可信调用插件的实际名称。SDK 和 Expose 的动作均为 `moderateMember`。仅从框架可识别调用者的插件上下文发起。下面定义函数，业务代码须在授权和二次确认后传入该次操作唯一的请求编号。

```ts
import { moderateMember } from 'alemonjs-console/client'

async function muteConfirmedMember(requestId: string, userId: string) {
  return moderateMember({
    platform: 'onebot', botId: '42', groupId: '17', userId,
    operation: 'mute', seconds: 600, requestId, confirm: true
  })
}
```

- 支持 mute、unmute、kick。禁言 1–2592000 秒。moderateMember 支持 OneBot 11、Milky、ICQQ 和 QQ 官方机器人普通群。此接口不操作 QQ 频道。最终权限由平台判定。目标须在本账号一小时内的完整成员快照中。拒绝处置机器人自身、主人、已识别的机器人、群主、管理员、分群管理员及豁免成员。listMembers 返回的 protected 标记来自平台上报的机器人或主人身份，不能单独用于判断处置权限。旧快照缺少标记时须先完成成员同步。提交前通过 useMember().profile() 再次核验当前身份。仅能对已核实的普通成员执行操作。调用方仍须校验自己的操作者权限。
- 同一调用插件、平台及机器人账号下，requestId 必须对应同一个目标和操作。并发重复请求会拒绝，后续同编号重试返回已有状态。confirmed 表示平台确认。skipped 表示未提交处置，例如无法确认目标仍是普通成员。原编号会返回相同结果。排查后确需重新操作时请重新确认并更换编号。pending 或 unconfirmed 需先核对实际结果，避免重复处罚。错误时 SDK 抛异常。调用记录写入 ac_moderation。原框架的网页手动管理操作仍走原服务。
- 通讯录只读接口对同一进程插件开放。群管读取另需 groupReaders 或 moderators 授权。不要通过公开 HTTP、普通聊天指令或 AI 工具直接公开通讯录或群管权限。

## 回归

`npm test` 构建并运行集成测试，`npm run test:browser` 检查本地 Chrome，`npm run test:local` 模拟未安装原生 SQLite 驱动，`npm run test:postgres` 使用独立临时 PostgreSQL 实例，可指定 PG_BINDIR。平台均使用隔离模拟，不会联系真实用户。详见[工程设计](docs/design.md)。
