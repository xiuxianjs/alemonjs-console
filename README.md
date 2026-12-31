# alemonjs-console 0.21.0

## 名单迁移

导入前可以勾选「跳过错误行」，只导入通过校验的联系人。可在控制台勾选并修正失败行，也能导出 CSV 或 XLSX。1,000 条起默认后台执行，在「后台任务」可暂停、继续、重试或取消。详见[任务控制与在线修正](docs/push.md#暂停继续重试和在线修正)。参阅[后台导入与插件 API](docs/push.md#跳过错误行与后台导入)。

在「名单导入导出」保存映射模板，复用 Excel 和 CSV 的解析参数与列名。打开「导入记录」可查看导入来源、查看并导出失败明细、撤销本次导入实际改变的联系人和分组。详见[模板、记录与撤销 API](docs/push.md#模板记录与撤销)。

## 定向推送

通过「名单导入导出」可分别迁移完整好友和群聊名单，保留名称、备注、分组、标签及成员关系。支持 Excel、CSV 和 JSON。导入时可选工作表、表头行、编码和字段映射，导出时可自定义表头。支持预览冲突和选择备注策略。详见[名单迁移与插件 API](docs/push.md#名单导入导出)。

在「消息推送」「好友管理」「群聊管理」选择「批量识别 ID」，粘贴旧名单并核对分类。没有平台列表时也可人工归类和保存，导入不会发送消息。

在「好友管理」或「群聊管理」维护分组和标签，在「消息推送」选择「分组与标签」组合筛选。全量推送中可通过「调整范围与排除」去掉指定对象。「推送频率」针对当前机器人账号设置最小发送间隔与滚动一分钟额度。详见[推送配置与插件 API](docs/push.md)。

## 迁移事件响应

在「事件响应」页选择「导出」，默认选中当前筛选结果里已配置的事件，可以调整选择。JSON 保留每个事件的启用状态、传递设置、气泡顺序、按钮、Markdown、画布和所引用的本地图片。远程图片保留原链接。文件上限为 32 MiB，可分批导出。

在目标实例选择「导入」，核对新增、覆盖、跳过的数量和每个事件的传递设置。默认跳过同名事件，勾选覆盖后需再次确认。未选中的事件保持原样。启用的响应导入后立即生效，请注意「阻止传递」且没有气泡会静默拦截事件。迁移文件仅接受事件响应导出的格式。

成员需要查看事件响应及相应的导入或导出权限。导入还需编辑事件响应权限，写入新图片需上传素材权限。框架需提供 alemonjs/panel 的 validateEventReply 和 panelWriter(ctx).saveEventReplies。

[30 个适配器的推送格式与能力查询 API](docs/push-formats.md)

[群管平台对照与插件 API](docs/platforms.md) · 群概览可查看当前机器人的权限和可用操作。KOOK 和 Discord 请先选通知频道。其他平台的成员查询范围及限制见对照表。

ALemonJS 运营控制台插件。机器人启动后自动同步好友、群聊及群成员，未打开网页也会运行。框架的插件管理、指令、事件响应、素材和工作流继续使用原有服务。

进入**社交管理 → 群管中心**，按机器人和群配置入群通知、验证、欢迎语、违禁词和防刷屏。支持分群管理员、聊天管理指令、本地和 QQ 平台黑名单、长期未发言成员清理、发言与潜水榜、昵称历史、自动审批和带快捷操作的管理卡片。详见[群管配置与插件 API](docs/groups.md)。

从 qq-group-admin 切换时，先查看[功能复盘与迁移说明](docs/upgrade.md)。群管中心提供按群预览和一次性导入，旧文件保留在原位置。

## 从框架进入

登录框架后从侧栏「运营控制台」进入，或在同源浏览器中直接打开插件页。两种方式都继承框架会话。页面使用 Hash 路由，例如 `#/commands`，接口和静态资源使用相对路径。

运营操作使用插件自身的管理路由和框架公开的 alemonjs/panel 接口。运行 npm run test:operations 可检查编辑器、社交管理和布局。

脚本可使用[单应用页面和操作权限清单](docs/boundary.md#管理接口与最小授权)。

## 安装

使用 Node.js 22.15+。本版依赖工作区 ALemonJS 2.1.150 的新增公开 Hook，安装时请使用配套本地框架包及实际使用的适配器。版本号相同的其他构建未必包含这些改动。见[接入边界和安装说明](docs/boundary.md)。将 tgz 安装到机器人项目，保留原有配置并把 `alemonjs-console` 追加到 apps 列表，启动机器人。源码开发使用 `npm ci` 和 `npm run build`。

```yaml
apps:
  - alemonjs-console
```

不配置数据库时，插件在**宿主工作目录**创建 `data/alemonjs-console/console.sqlite`。已有框架默认连接不受影响。只需要后台同步和 SDK 时无需启用管理端口。

如已开启管理端口，例如 17117，可从应用管理页面进入 [运营控制台](http://127.0.0.1:17117/apps/alemonjs-console/)。请先在框架管理面板登录，再从同一来源打开插件。未登录直接访问会收到 401。反向代理应同源转发 /apps/ 和 /api/，保留 Cookie、Set-Cookie、Authorization、X-Panel-Session 和 X-Console-Revision。插件通过框架在进程内核验会话。旧运营接口已移除，客户端需改用插件下的 ./api/。原工作流回调地址保持不变。

## 可选配置

```yaml
alemonjs-console:
  syncSeconds: 1800
  recent: false
  activity: false
  syncAccounts: []
  groupReaders: []
  moderators: []
  pushers: []
```

- 启动时发现账号，每 30 秒探测新增账号，默认每 30 分钟全量同步。syncSeconds 范围 60–86400 秒。收到连接就绪或首次消息会触发同步。收到成员加入、离开、更新事件后合并刷新对应群。受前置拦截或适配器事件支持限制，缺失的事件靠定期刷新补齐。
- 账号来源包括连接状态、就绪事件、消息事件、已保存记录及 syncAccounts。框架连接查询一次可能只返回一个平台。无事件且未被发现的账号可填写 `syncAccounts: [{ platform: "icqq", botId: "123456" }]`。使用字符串 ID。OneBot、Milky 还需观察到实际账号，同平台多账号无法确定归属时暂停同步与写入。
- recent 启用后每账号保留最近 500 个会话目标、时间和次数。activity 启用后按群记录成员发言次数、最近发言时间及昵称变化。两项均默认关闭，不保存聊天正文。关闭后停止新增，旧数据仍可查。正常卸载会刷新缓存，异常退出时最近一批可能丢失。
- groupReaders 可读分群设置、申请、验证和处置记录，默认空。
- moderators 是授权使用群管写 API 的插件名列表，默认空。配置变更后重载插件。只向可信插件授权，调用方必须先验证聊天操作者的管理权限。

## 数据库

插件通过 Sequelize 读写 SQL。默认 SQLite 使用独立连接，优先使用 sqlite3 原生驱动，应用市场禁用安装脚本导致驱动不可用时，使用 Node 内置 SQLite。使用共享数据库时，配置 `@alemonjs/db` 的具名实例。数据库应预先创建，首次启动需要建表和索引权限。具名连接由宿主管理。配置错误直接报错，避免误写其他库。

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

PostgreSQL 将实例替换为以下配置。具名 SQLite 使用 `dialect: sqlite` 和 `sqlite: {storage: "data/console.sqlite"}`，需可用的 sqlite3 驱动。外置 @alemonjs/db 或使用不同依赖布局时，请确保宿主可解析 mysql2、pg 或 sqlite3 对应驱动。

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

- 支持 mute、unmute、kick。禁言 1–2592000 秒。支持 OneBot、Milky、ICQQ、QQ 频道，最终权限由平台判定。限制目标为本账号一小时内完整成员快照中的成员，拒绝机器人自身和角色字段中识别出的群主、管理员。平台角色字段可能不完整，调用方仍须执行自身权限策略。
- 同一调用插件、平台及机器人账号下，requestId 必须对应同一个目标和操作。并发重复请求会拒绝，后续同编号重试返回已有状态。confirmed 表示平台确认，pending 或 unconfirmed 需先核对实际结果，避免重复处罚。错误时 SDK 抛异常。调用记录写入 ac_moderation。原框架的网页手动管理操作仍走原服务。
- 通讯录只读接口对同一进程插件开放。群管读取另需 groupReaders 或 moderators 授权。不要通过公开 HTTP、普通聊天指令或 AI 工具直接公开通讯录或群管权限。

## 回归

`npm test` 构建并运行集成测试，`npm run test:browser` 检查本地 Chrome，`npm run test:local` 模拟未安装原生 SQLite 驱动，`npm run test:postgres` 使用独立临时 PostgreSQL 实例，可指定 PG_BINDIR。平台均使用隔离模拟，不会联系真实用户。详见[工程设计](docs/design.md)。
