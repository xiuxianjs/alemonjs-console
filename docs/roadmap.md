# alemonjs-console 长期功能路线图

> 当前以 [1.0.0 冻结范围和验收台账](release-1.0.0.md) 为准。下文保留历史规划与验证记录。

起点为 0.33.0。以原始四个模块、十三项能力及后续需求为验收范围。[历史验收](follow-up.md)记录每次交付，版本变更不清空未完成项。每项均需核对页面、服务、权限、公开 API、后台行为和测试，缺证据的项目不标为完整。

## 原始需求矩阵

| 模块 | 能力 | 当前状态 | 入口、接口和权限 | 证据与待办 |
| --- | --- | --- | --- | --- |
| 社交 | 好友管理 | 已实现，平台受限 | Social、ContactImport、ContactSyncPolicy，listFriends、syncContacts，view.friends、contacts.sync | test/push.mjs、sync-policy.mjs。覆盖自动同步、人工备注和导入三方冲突，逆序撤销见 test/sync-history.mjs |
| 社交 | 群聊管理 | 已实现，平台受限 | Social、GroupAdmin，listGroups、listMembers、群管 API，view.groups、view.moderation | test/groups.mjs、legacy.mjs。旧插件 34 个注册入口、16 个动作对照见 [迁移说明](upgrade.md) |
| 社交 | 申请管理 | 已实现，真机待验 | Social、群管中心，view.requests、social.decide、listSocialRequests、decideSocialRequest、listJoinRequests | [申请说明](social.md#好友申请与群邀请)。test/social-requests.mjs、lifecycle.test.mjs、operations-browser.mjs 覆盖 SQL 恢复、重复事件、并发、撤权、审批状态和有效期 |
| 社交 | 最近会话 | 本地联测通过，待真机验证 | 最近会话，listRecent、view.recent | src/app/lifecycle.ts 按账号保存 500 条，默认关闭。test/contacts.test.mjs 验证同号群和私聊、事务失败后合并重试。test/browser.mjs 验证 OneBot 同号私聊和群、QQ 同号四种会话、Discord 频道、Zulip 话题和旧记录只读。test/worker.test.mjs 验证关闭采集、同账号重启去重，QQ 四类目标和 Zulip 多话题隔离。test/recent-upgrade.test.mjs 验证旧表升级，缺目标的历史记录仅供查看 |
| 内容 | 自定义指令 | 本地联测通过，待真机验证 | Commands、CommandTransfer，view.commands、rules、rules-import/export | test/runtime.test.mjs 验证真实分发、别名和损坏保护。listConsoleCatalog 已支持目录查询，test/runtime.test.mjs 覆盖别名冲突、旧版本、损坏素材，test/lifecycle.test.mjs 覆盖导入导出权限 |
| 内容 | 事件响应 | 本地联测通过，待真机验证 | EventReplies，view.events、event-reply、events-import/export | test/runtime.test.mjs 覆盖多气泡、画布、素材、静默拦截和迁移。已验证按事件跳过或替换、损坏素材、过期版本及授权 |
| 内容 | 主动推送 | 已实现，平台受限 | DirectMessage、PushAudience，createPush、createDirectoryPush、getPushCapabilities，push.createPush | test/push.mjs、push-benchmark.mjs。覆盖全量、标签、排除、定时、频率和格式能力，平台边界见 [推送格式](push-formats.md) |
| 内容 | 推送记录 | 本地联测通过，待真机验证 | PushHistory，listPushes、getPush、retryPush、cancelPush，push.history | test/push.mjs、sync-restart.test.mjs。覆盖调用方隔离、排队及查询期间撤权、失败续发、未确认目标单项风险确认。test/browser.mjs 核对取消范围和数量 |
| 自动化 | 工作流 | 本地联测通过，待真机验证 | Workflows，view.workflows、workflows、flow-preview、listConsoleCatalog | test/runtime.test.mjs 覆盖定时、Webhook、分支和试运行。框架 panel.ts 在删除或切换触发器时清理密钥，console/api.ts 在读取请求前后复验令牌。test/runtime.test.mjs 覆盖密钥轮转、禁用与删除，listConsoleCatalog 只提供元数据 |
| 自动化 | 执行记录 | 本地联测通过，待真机验证 | Workflows → 执行记录，flow-history、getWorkflowHistory | [归档说明](workflow-history.md)，test/runtime.test.mjs 验证真实触发、预览隔离和关库重开，test/browser.mjs 覆盖状态筛选和返回实时记录，test/statistics.mjs 验证三种 SQL 下授权、去重和分页 |
| 分析 | 消息统计 | 本地路由联测通过，待真机验证 | 数据分析 → 消息统计，view.statistics、listStatisticsAccounts、getMessageStatistics | [统计说明](statistics.md)，test/statistics-routing.test.mjs、test/statistics.mjs、test/browser.mjs 和 test/lifecycle.test.mjs |
| 分析 | 用户统计 | 本地路由联测通过，待真机验证 | 数据分析 → 用户统计，view.statistics、listStatisticsAccounts、getMessageStatistics | [统计说明](statistics.md)，test/statistics-routing.test.mjs、test/statistics.mjs、test/browser.mjs 和 test/lifecycle.test.mjs |
| 分析 | 指令统计 | 本地路由联测通过，待真机验证 | 数据分析 → 指令统计，view.statistics、listStatisticsAccounts、getMessageStatistics | onCommandFinished → ac_message_stats，test/runtime.test.mjs 覆盖自定义别名、精确、前缀、正则、DSL 与权限，test/statistics-routing.test.mjs 验证入库，test/statistics.mjs 覆盖四种结果和账号隔离 |

## 推进顺序

1. P0 处理申请队列、越权、数据丢失和重复操作风险。验证重启、并发审批、撤权、回执不明与跨账号隔离。平台能力在框架 Hook 层补齐。
2. P1 完成消息、用户、指令三类独立统计。明确数据源、时间范围、隐私、保留和查询权限。复核最近会话。补工作流执行历史和插件复用。无需打开页面即可运行。
3. P1 对照同级 qq-group-admin 的 features、response、expose 和 docs/upgrade.md，覆盖自动群管、清理、申请、审核策略、验证、欢迎、群权限、黑名单、成员、统计、昵称、卡片按钮和旧数据迁移。逐项记录等价能力、明确差异和测试。
4. P1 回查名单同步和导入、差异处理、撤销、通知主备、统计报表、推送和迁移。复核 SQL 多数据库、插件 API、角色权限和平台能力展示。新发现的 P0 随时优先。
5. P2 复查控件可发现性、移动端、空状态和异常说明。各阶段运行对应回归，最终执行跨数据库、浏览器权限、布局、平台边界、打包及总复盘。仅将确需真实账号和外部平台的验证留在真机清单中。

## 跟进日志

- 从 0.33.0 工作树核对 App.tsx、api-router.ts、operations.ts、client.ts、运行时工作流、社交申请和测试目录。首项进入申请管理。未改动框架内置控制台，未外发。
- 申请管理阶段完成。新建 ac_social_requests，好友与机器人入群邀请脱离内存队列，24 小时有效，支持离线查看、历史筛选和插件审批。Milky 的群邀请独立走 request.guild.invitation，受邀成员入群仍由群管处理。配套包在 releases/framework-requests-0.34.0。测试发现 runtime.test.mjs 在临时目录切换前触发 SQL 初始化，已修正并连续复跑两次，确认项目目录没有生成测试库。
- 申请阶段证据为框架 Hook 和适配器 13 项、npm test 101 项、SQLite 63 项、隔离 MySQL 及 PostgreSQL 各 62 项、浏览器权限和 72 种布局。平台请求使用模拟回执，真机验收仍需各适配器测试账号。
- 数据分析阶段开始。现有框架 metrics.ts 是分钟级运行指标，sendReply、DSL 路由和普通响应链的执行结果在不同位置产生。先补公开的事件与执行结果观察接口，不采集消息正文或调用参数。
- 框架已有 onEventFinished 生命周期，且 dispatchEventFinished 会跳过被屏蔽的事件和未授权的插件。消息与活跃用户统计优先沿用这条路径。指令部分需补实际执行信号，区分自定义回复、普通响应路由和 DSL，避免把路由枚举、帮助目录生成或试运行当作执行。
- 数据分析首轮已接入 onEventFinished 和 ac_message_stats。统计默认关闭，启用 statistics 后按账号采集，原始正文、昵称和消息 ID 不落表。getMessageStatistics 目前限 moderators，传 platform、botId、from、until（毫秒，左闭右开），可选 scope 为 group 或 private。UTC 日趋势与全区间用户分别去重，后台每小时清理超过 90 天的记录。无消息 ID 时无法判别重复投递。test/statistics.mjs 随后台测试通过，默认 SQLite 与兼容驱动各 64 项，临时 PostgreSQL、MySQL 各 63 项。下一步补只读面板、统计入口、指令结果与真实生命周期集成验证。
- 数据分析页面已接入账号、会话、UTC 周期筛选和趋势。主测试 102 项通过。单独复跑角色测试，验证统计与好友名单权限双向隔离。浏览器实际切换用户统计、私聊和 360 像素视口。下一步进入框架命令执行信号和真实生命周期集成。统计数据表新增账号字段后还需重新验证三种数据库。
- 统计与工作流联测核心更新到 releases/framework-analysis-0.34.0，保留申请 Hook。框架 tests/command-statistics.test.mjs 验证无关消息、参数错误与执行异常。test/runtime.test.mjs 真实处理五种指令定义和两类工作流触发，验证预览隔离、关库恢复和执行 ID。test/contacts.test.mjs 强制最近会话写入失败，重试保留次数和最新名称。test/browser.mjs 验证同号好友和群聊的模拟发送目标。
- 群管对照复查 src/router.ts 的 34 个 reg 入口和 src/expose.ts 的 16 个动作，对照清单见 [迁移说明](upgrade.md)。补齐旧版 features/join-request/notify.ts 的模板字段、空行规则、分群配置及提示。旧报告补空模板，不覆盖当前配置。黑名单和审批白名单在 SQL 排队后检查当前策略，变更时不调用平台。test/groups.mjs、test/legacy.mjs 回归通过，含模板去重、审批撤销和旧报告兼容。本地 SQLite 65 项，隔离 MySQL、PostgreSQL 各 64 项。平台回执为模拟。
- 后续逐项复核权限和平台受限原因，以及推送重试和迁移异常。避免在未确认机器人权限时自动扩大管理范围。
- 欢迎提及已通过 getPushFormats 区分平台，测试覆盖 OneBot 提及新成员、管理员保护与不支持时的能力隐藏。最近会话使用 ac_recent_receipts 每账号最多 512 个摘要，和会话写入同一事务。主套件 105 项通过，备用本地驱动 66 项、隔离 PostgreSQL 和 MySQL 各 65 项通过。浏览器场景和角色切换已改用独立 Chrome 实例，避免 CLI 会话干扰。
- 新增 [listConsoleCatalog](boundary.md#查询运营目录)，仅 moderators 可查命令、事件和工作流元数据。主套件复测 105 项通过。隔离目录将工作树打包，使用配套核心安装，通过客户端类型检查、无原生二进制的本地 SQLite 启停和三项新 API 调用。未发布，未使用真实机器人。
- 指令和事件响应的导入预览及提交校验同名本地素材内容，拒绝损坏、超限或符号链接素材，匹配的已有文件无需重复上传。test/runtime.test.mjs 共 18 项通过。
- 推送记录调整重试入口。通知和报表按来源提示对应记录，普通推送保留按目标重试。历史读取和变更授权在写入时一并复查，取消未确认目标前告知送达风险。test/lifecycle.test.mjs 覆盖仅有写权限及仅有记录权限时拒绝。主套件 105 项通过。

- 框架 releases/framework-recent-0.34.0 新增 socialConversation，框架 social 系列 12 项测试通过。控制台主套件 106 项通过。工作流归档支持显式 all 查询，保留 flow-history 和 moderators 权限校验，缺少范围或混用范围时拒绝。
- 工作流「全部归档」覆盖已删除任务，角色浏览器检查、操作编辑器与 72 个布局场景通过。推送历史中的单项操作明确显示目标类型、归属和话题。插件推送调用重新检查执行前、提交前和结果返回前的授权，主套件 107 项通过。隔离安装验证 SDK 和前端入口。

## 最近会话与归档验收

- 最近会话的只读记录与同号可回复记录分别计数，群管处理异常不阻断会话采集。test/contacts.test.mjs 覆盖新旧记录、失败重试和重复上报。test/worker.test.mjs 覆盖重启和同号目标。该阶段主套件 107/107，通过平台边界扫描，隔离安装包验证 client、panel、socialConversation 和前端入口。
- 撤权回归完成后，备用本地驱动 67/67，隔离 PostgreSQL 和 MySQL 各 66/66。只读记录隔离调整晚于该批次启动，以最后主套件为准。浏览器使用模拟投递，未向真实账号发送。

## 迁移、撤销与告警复核

| 优先级 | 场景 | 已验证行为和入口 |
| --- | --- | --- |
| P0 | 旧群管迁移 | 群管中心 → 旧版迁移。previewLegacyGroup、importLegacyGroup 返回 actor。test/legacy.mjs 在写入报告后撤权，确认规则、成员及报告一同回滚。并发相同请求返回同一报告，不同指纹拒绝。test/browser.mjs 检查操作者及移动端 |
| P0 | 名单撤销 | undoContactSync 仅恢复本地快照。test/sync-history.mjs 在原实现上复现好友、群聊逆序恢复错误。新记录保存必要的原位置并校验 beforeDigest。损坏时拒绝写入，恢复有效明细后可重试。旧记录缺失的顺序无法补推 |
| P0 | 主备发送 | test/reports.mjs、test/sync-restart.test.mjs 验证离线切换和回执不明时停止。QQ 频道私信对通知和定时报表开放，listContactSyncSenders 返回 capabilities.direct。test/browser.mjs 验证切换 ICQQ 清空会话并隐藏该选项 |
| P1 | 安装与复用 | npm run test:consumer 在隔离项目编译调用方并检查实际导出和前端入口。test/package-consumer.mts 覆盖授权查询的输入类型、目标类型和迁移报告。全新目录指定本地核心安装 427 个依赖，package.json 未改变。详见[安装说明](boundary.md) |

本地核心 2.1.150 主套件 108/108，备用 SQLite 68/68，临时 PostgreSQL、MySQL 各 67/67。浏览器主流程、权限和 72 个布局场景通过。工作区 2.1.151 另做安装包联测，受测客户端类型、导出、前端入口和 68 项后台回归通过。所有发送均模拟，未验证真实账号权限。下一阶段核对统计在多平台下的事件身份、归档保留和大数据量表现，并逐项复核四个模块的实机依赖。


## 统计与保留期复核

- 消息统计通过框架 socialConversation 区分同号 QQ 群和频道、好友和频道私信、Zulip 不同话题。缺少发言人时不以频道私信会话 ID 计活跃用户。test/statistics.mjs 验证重复事件、UTC 边界、命令大小写、匿名消息和保留期外数据。历史合并数据无法追溯拆分。
- 统计账号查询 listStatisticsAccounts 与 getMessageStatistics 共用 moderators 授权，返回前再次检查。超过 90 天的数据在后台清理前也不可见。test/browser.mjs 使用 22 条指令验证分页、关键词、应用名与空结果。前端权限套件通过。
- test/statistics-benchmark.mjs 在独立 SQLite 库写入 9 万条模拟消息。90 天查询由 181 条 SQL 减至 1 条。旧版单次 624 毫秒，新版五次中位数 216 毫秒（199–275），备用驱动 203 毫秒（194–263）。7 天查询由 15 条减至 1 条，中位数分别为 17、16 毫秒。时间随负载变化，测试只约束查询次数和统计结果。
- 主套件 110/110、本地备用 SQLite 70/70、临时 PostgreSQL 和 MySQL 各 69/69。2.1.151 隔离安装客户端类型和运行时导出通过，后台 70/70。后续继续检查平台能力表与真实适配器注册的一致性、生命周期及跨账号路由，真机依赖独立列出。

## 账号隔离与平台路由复核

- P0 已修复。OneBot 12 同一连接内多账号通过公开 useConnection().accounts()、useSocial() 和 connectionSnapshot 传递路由能力。首次状态、增量、整体故障、账号下线、ID 含冒号、替换连接和跨连接回执见框架 packages/onebot/tests/ws.integration.mjs。上传中换连接会中止发送。超时不能作为成功回执。OneBot 11 与 Milky 不确定归属时停止远程操作。
- P0 已修复。已报告过名单的适配器失去状态时撤销旧账号的可用性。晚到成员事件不能解除离线状态。主备通知、按名单推送、手动同步和素材预估检查账号。插件 getSocialCapabilities 增加 routingBlocked 字段，online 为 false 时不应调用远程操作。前端 Social、Directory 保留本地记录。见 test/account-routing.test.mjs、test/runtime.test.mjs、框架 tests/social.test.mjs。
- 框架 tests/social-adapters.test.mjs 覆盖 29 个主动发送适配器和仅回复的 douyinbot。核对目录、成员和发送注册点，逐个检查私聊、群、频道、频道私信共 120 种组合的能力与 Hook 路由。未支持的组合不能触发发送。静态注册检查和本地模拟均不证明平台授权或实际送达。
- 本地验证通过。配套框架 2.1.151，插件 111/111，独立安装包类型、运行时导出、前端入口与后台 70/70。备用 SQLite 70/70，临时 PostgreSQL、MySQL 各 69/69。浏览器主流程、权限及 72 个布局通过。公开 API 字段追加后再次运行主套件与安装包检查通过。未向真实账号发送。
- 继续核对名单分页不完整时的持久化、异常分支和重复数据，尤其是局部列表不能删除未返回的本地联系人。真机待验包括多账号真实登录、素材与消息回执、平台授权和限流。

## 名单完整性与成员保护

- P0。框架 useSocial().directory()、members() 对截断、重复 ID 和跨页总数进行检查。useMember().list() 收到空回执返回失败，合法的空数组仍表示空名单。test/worker.test.mjs 通过真实 Hook 与本地模拟回执，校验群、成员和原更新时间。框架 tests/social*.test.mjs 和 tests/milky-requests.test.mjs 共 17 项通过。
- P0。ac_contacts 增加可空 memberProtected。listMembers 透出可选 protected。旧版快照无标记时 moderateMember 拒绝执行，新快照保留机器人、主人标识，落库认领后再次检查分群管理员和豁免名单。保护字段不代表调用者有处置权限，权限仍由 moderators、平台角色及目标状态共同决定。测试同时检查内部拒绝原因、客户端拒绝及未产生踢人请求。
- 接入边界。社交 API 只返回必要的账号和路由字段，避免带出框架健康诊断。独立进程读取快照的回归用例使用异步子进程，避免阻塞本地 HTTP 服务。
- 回归结果。成员保护变更后插件 113/113，独立安装后台和备用 SQLite 各 72/72，PostgreSQL、MySQL 各 71/71。旧版 ac_contacts 表升级与重启后读取另在原生和备用 SQLite 都已验证。浏览器主流程、角色权限与 72 个布局均通过。
- P0。test/lifecycle.test.mjs 在 SQL 查询期间注销会话，修复前账号目录仍返回 200，修复后返回 401。账号目录和名单分页、全量读取、手动同步在响应前复核权限。test/sync-restart.test.mjs 验证历史群仍可查询，但后台仅为本批平台返回的群拉取成员，普通 QQ 群仍沿用独立事件来源。与 test/contacts.test.mjs 联测 11/11。
- 最新完整回归 114/114，独立安装客户端、前端入口与后台 72/72。下一项持续复核群管各入口的授权一致性、平台角色不明时的保护和群成员变更期间的操作竞态，按风险优先补测试与修复。

## 群管执行权限与成员角色

- P0。moderateMember 在请求认领后使用公开 useMember().profile() 重新核对成员。身份升为管理员、未知角色、机器人、主人、ID 不符、查询失败和调用插件撤权均不发出处置请求。未提交返回 skipped，已提交但无确认保留 unconfirmed。见 test/worker.test.mjs 和 [接口说明](groups.md)。
- P0。test/groups.mjs 对配置写入事务、处置日志创建与入群审批认领注入撤权。验证分群授权回滚、操作记为 skipped、未发出审批且申请回到 pending。API 调用传递验权函数到配置写入、审批、清理、卡片、验证、撤回和平台管理等实际执行点。聊天指令区分操作者和目标身份，测试主人禁言普通成员、豁免分群管理员和执行前失去管理资格。
- 社交管理对 OneBot 11、Milky、ICQQ 通过成员 Hook 复核身份。test/runtime.test.mjs 覆盖群主、管理员、未知成员、错群与机器人身份，取消管理员仅对已核实的管理员执行。其他平台按现有适配器能力和角色字段限制，不推断为 QQ 群角色。
- 上述服务端回归 116/116。独立包联测及备用 SQLite 各 74/74，PostgreSQL 与 MySQL 各 73/73。账号与平台回执使用隔离模拟，真实权限和送达仍待真机验证。
- 成员管理页根据角色与保护标记区分普通成员、管理员、群主、机器人自身、受保护成员和未知身份。requiresMemberRole 从平台能力生成，不随登录者的管理员编辑权限一起被过滤。test/operations-browser.mjs 验证菜单、键盘操作与 72 个布局，主流程和权限浏览器回归通过。
- 群管重启恢复将 ac_moderation 中遗留的 pending 转为 unconfirmed，保留已确认和跳过记录。test/worker.test.mjs 重启插件后分别以原编号查询三类回执，验证未重复移出成员。
- QQ 历史入群申请补录在翻页和事务提交前复核授权。test/groups.mjs 分别在首页请求中和 bulkCreate 后撤权，验证不继续翻页、事务回滚、恢复后正常补录两条且重复补录为零。
- 当前主测试 117/117，独立安装后台、备用 SQLite 各 75/75，PostgreSQL 与 MySQL 各 74/74。下一项按风险复核 Discord、KOOK、QQ 频道等社交管理与群管中心的目标保护差异、权限撤销及角色和频道变更时的操作边界。
