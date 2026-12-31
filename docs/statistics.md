# 数据分析

在 alemonjs-console 配置里启用 `statistics: true`，重启后开始记录。默认关闭。仅列出保留期内有消息或指令统计的机器人。使用框架的事件完成回调，采集无需打开页面。统计不补录开启前的消息。

管理员可以单独授予 `view.statistics`。此权限可查询全部有数据的机器人统计，不附带联系人列表读取、发送消息或群管理权限。插件调用需 moderators 授权。

## 消息与用户

按 UTC 自然日展示今天、最近 7、30 或 90 天，支持按群聊、私聊筛选。每条收到的消息只计一次回复成功，即使回复了多个气泡。处理异常与回复失败可重叠。忽略标记为机器人发送的消息和被过滤事件。活跃人数按机器人和用户标识去重，区间人数不能按日相加。缺失用户标识时只算消息量。

SQL 表 ac_message_stats 记录接收时间、机器人、会话类型、处理与回复结果和散列后的去重标识。不会写入消息正文和用户昵称。散列值可用于关联同一账号下的用户，应限制数据库访问。无消息 ID 时每次回调视为独立消息。统计账号和统计结果都排除超过 90 天的记录，即使后台每小时执行的物理清理尚未开始。

```ts
import { getMessageStatistics, listStatisticsAccounts } from 'alemonjs-console/client'

const accounts = await listStatisticsAccounts()
console.log(accounts.map(a => [a.platform, a.botId]))

const until = Date.now()
const stats = await getMessageStatistics({
  platform: 'onebot', botId: '42', scope: 'group',
  from: until - 7 * 86400000, until
})
```

时间戳为毫秒，包含 from，不含 until，最大查询跨度 91 天。省略 scope 查询全部会话。返回 messages、group、private、users、errors、replied、replyFailed 及按天的 trend。每日 date 为 UTC 零点毫秒数。

### 去重范围

同步投递同一条消息时，机器人、会话类别、群与频道、发言人、消息 ID 一致才会去重。QQ 频道和频道私信、Zulip 订阅流话题通过框架 socialConversation 区分。频道私信会话 ID 不充当活跃用户标识。无用户标识时只增加消息量。旧数据不含完整的会话信息，不能拆分此前合并的计数。升级时重投旧版已处理过的特殊会话消息可能额外计一次。

## 指令统计

需要支持 `onCommandFinished` 的框架（使用 alemonjs ^2.1.152）。旧框架没有此回调时，消息统计仍可用，指令页无新增数据。授予 view.statistics 或 moderators 前请确认允许查看应用名和指令定义。

同一查询返回 commands，按应用 app、类型 kind 和声明的指令 command 汇总。completed 表示处理完成，不能证明消息送达。failed、denied、invalid 分别记录执行失败、权限拒绝和参数错误。一次消息可触发多条指令，指令记录不增加消息量或活跃人数。不保存实参。类型包含自定义回复 custom、DSL 路由 dsl，以及 regular、prefix、exact。统计范围以框架发出的回调为准，无法识别在普通处理函数内部自行解析的命令。


控制台可以按应用或指令名称搜索，忽略大小写，每页显示 20 项。统计查询仍返回全部匹配时间与会话范围的指令，不把同名但大小写不同的指令合并。

## 本地性能复测

构建后执行 `npm run test:statistics`。脚本在临时 SQLite 数据库写入 9 万条消息，分 90 个 UTC 日、1 万个用户，每天 1000 条使用相同时间戳。分别核对 7 天和 90 天的区间人数、每日人数、消息总数和回复数。每个范围运行五次并报告中位耗时，断言每次只执行一条聚合查询。数据库仍需扫描时间范围内的数据。使用 `node --import ./test/no-addon.mjs test/statistics-benchmark.mjs` 可复测备用驱动。
