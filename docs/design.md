# 工程边界与群管能力

插件独立挂载前端，复用框架登录和公开运行时接口。src/engine 负责运营规则存储、事件响应、自定义指令、定时任务和 Webhook 执行。前端构建仅写本项目 dist。

## 同步与存储

1. src/app/lifecycle.ts 初始化连接和旧版导入。src/features/contacts/worker.ts 在启动时探测账号。src/router.ts 接收就绪、消息及群成员事件，调度刷新后继续传递事件。
2. src/infrastructure/platform.ts 通过 useConnection、useMe、useGuild、useMember 读取适配器，按平台规范化数据。成员分页异常直接中止。按账号和目录合并重复请求，串行处理群，群间留出间隔。
3. src/infrastructure/sql.ts 负责本地 SQLite 独立连接或 @alemonjs/db 具名连接。ac_directories 记录归属、列表种类、时间、摘要及完整性。ac_contacts 每个联系人或成员一行，目录和顺序索引支持分页。ac_activity 按群及成员记录最后发言，ac_moderation 保留写操作状态。
4. 目录元数据和明细在同一事务提交，分批写入，摘要相同跳过明细重写。只读 API 不依赖在线平台。停止时撤销轮询和待执行队列，等待已开始的请求与缓存写入。
5. src/client.ts 只依赖 Expose，src/expose.ts 定义输入输出契约和写操作授权。授权使用框架传入的 callerApp，不采信客户端自报身份。

## 对照 qq-group-admin

| 参考模块 | 已实现 | 后续范围 |
| --- | --- | --- |
| router 和成员存储 | 群成员独立 SQL 目录、角色、可选最近发言、生命周期事件刷新、昵称历史、发言榜和潜水榜 | 角色变更记录 |
| moderation | 禁言、解禁、移出，来源授权、目标保护、幂等请求、回执记录、黑名单、分群授权和聊天管理指令 | 多级权限模板 |
| join-request | 入群申请持久化、审批去重、过期、分群提醒、本地白名单、QQ 平台审批与历史申请补录 | 跨平台申请状态对账 |
| verification 和 welcome | 分群验证、延迟发题、自定义题面和字符、临时禁言、按钮和文字答题、超时复核或移出、欢迎和离群消息 | 自定义题库 |
| auto-guard 和 cleanup | 违禁词、防刷屏、豁免、警告、禁言、处置记录及清理预览和二次复核 | 跨周期活跃趋势 |

群管模块入口见 [配置与插件 API](groups.md)。规则以平台、账号、群为作用域。ac_group_index 保存事件发现的群，ac_group_rules 保存规则和版本号，ac_join_requests 保存申请，ac_verifications 保存题目进度，ac_guard_log 保存自动和聊天处置结果，ac_activity_since 保存分群发言统计起点，ac_speakers 保存发言累计值、最近去重标识和昵称历史。控制台与已加载的插件调用同一批服务。重启时对中断的写操作标记结果未知，避免重放。

cards.ts 构造卡片和五分钟的快捷操作，render.ts 使用可选 Canvas 组件输出 PNG。客户端可通过 Expose 读取结构化卡片并在调用方渲染，图片无需经 Expose 传输。

旧文件迁移由 legacy.ts 实现，ac_qq_imports 按目标群保留导入报告和旧版统计。详见[升级说明](upgrade.md)。切换时应关闭同群重复启用的规则。
