# alemonjs-console 1.0.0 验收台账

本版配套 alemonjs 2.2.0。发布候选阶段仅做本地验收。安装前请阅读[接管与回退](independent-takeover.md)，处理异常时参考[执行台账](operations-recovery.md)。

## 范围与验收

冻结已有 11 条成员查询、管理指令和主人状态指令。群聊互动继续放在群管中心。通用帮助、娱乐、业务指令、应用市场、远程主机操作及新报表不纳入。各平台只通过框架公开 Hook 访问，按真实能力显示。

| 板块 | 核对入口与调用链 | 验收证据 | 剩余重点 |
| --- | --- | --- | --- |
| 工作台 | App、RuntimeStatus → runtime-status → robotStatus，主人私聊状态 | robot-status.test、lifecycle、operations-browser | 统计关闭、账号离线、角色裁剪、卡片降级 |
| 社交管理 | Social、Directory、ContactImport、ContactSyncPolicy → contacts 与 social，好友、群、申请、最近会话 | contacts.test、social-requests、sync-policy、recent-upgrade | 对照群管中心核对服务器目标保护，防止切群时错用历史选择 |
| 群聊管理 | GroupAdmin、Community → groupActions → communityAction、verifyServerTarget | groups、legacy、worker、platform-boundary | Discord、KOOK、QQ 频道身份未知时的权限边界需明确，不能假设能识别所有管理员 |
| 群聊互动 | GroupAdmin、InteractionStats、AnnualStats、ReportDelivery → groups/engine、annual、reports | interaction、annual、group-reports、browser | 保证跨年归档、重试、时区切换和菜单开关，平台按钮回执需注明验证环境 |
| 消息推送 | DirectMessage、PushAudience、PushHistory → createPush、createDirectoryPush、retryPush | push、sync-restart、notification-stats | 兼容直接发送入口，复核异步提交期间撤权和多账号目标隔离 |
| 消息响应 | Commands、EventReplies、CommandTransfer → rules、events、rule-transfer → 框架公开 panel | runtime、lifecycle、operations-browser | 已有气泡和导入导出。保留单独授予指令导出权限的兼容约定，核对预览结束时的授权 |
| 自动化 | Workflows → flow-preview、flow-history、插件执行引擎、定时台账与 SQL 归档 | runtime、lifecycle、workflow-history 文档 | 插件调度定时任务，框架验签 Webhook。复核重载、回执和补偿范围 |
| 数据分析 | Statistics → statistics → statisticsAccounts、messageStats | statistics、statistics-routing、statistics-benchmark | 消息、活跃用户、指令口径，关闭统计、跨平台筛选、数据隔离 |

## 本地复验

使用 Node.js 22.15+、Yarn Classic 和 Chrome。先在框架仓库构建 `alemonjs` 与 `@alemonjs/core-frontend`，然后在本仓库运行以下命令，将路径替换为实际框架包目录。

```sh
ALEMONJS_CORE=/path/to/alemonjs/packages/alemonjs CONSOLE_RELEASE_CHECK=1 sh test/paired-core.sh
```

脚本在隔离目录安装本地框架，检查配套版本、类型、前后端构建、回归、迁移、运营布局与独立消费。测试时不会替换源仓库的依赖或锁文件。独立消费使用 npm 安装两个本地包并检查导出、类型、前端和备用 SQLite 驱动。

## 发布顺序

1. 核对框架 npm 包，确认正式的 `alemonjs@2.2.0` 可安装。不要将测试生成的本地文件路径写进正式锁文件。
2. 在插件仓库执行 `yarn install`，检查并提交生成的 `yarn.lock`。随后使用 `yarn install --frozen-lockfile`、`yarn test` 和 `yarn test:consumer` 复验。发布器使用冻结锁文件，旧的 2.1.154 锁项不能代替 2.2.0。
3. 确认最新源码已提交至 main。通过手动工作流明确填写版本 `1.0.0`，核对 Git release 分支的版本、入口、前端及独立安装。不向 npm 额外发布同名插件。
4. 生产环境先备份和停旧实例，再配套切换。验证后再决定是否清理旧副本。

## 验收边界

本地模拟覆盖热重载、多进程抢占、延时与中断、回执不明、迁移与管理员二次确认。真实平台的多账号隔离、卡片展示、消息顺序和重连仍待验证。生产数据库和远端 release 产物需在目标环境另行核对。
