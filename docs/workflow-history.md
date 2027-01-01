# 工作流执行记录

在「自动化工作流」选中任务，点「运行记录」查看运行中和最近结束的记录。实时记录由插件维护，所有任务共用最近 100 条。点「查看历史归档」查询当前任务的 SQL 历史，可按状态筛选。向下滚动时自动续读，每批 20 条。读取失败会保留已显示的记录，点「重新读取记录」重试失败的批次。页面需 view.workflows 和 flow-history 权限。旧版空请求仍返回实时数组。

插件启动后订阅本地工作流执行结果，无需打开页面。模拟运行、等待中的任务不写归档，异常退出前还没执行完或还没写入数据库的任务不会自动补录。

ac_flow_runs 保存执行 UUID、工作流 ID 和名称、开始时间、结果、步骤编号、步骤状态与耗时。不记录步骤标题、错误原文、消息、Webhook 正文或动作输入输出。工作流名称会展示给获授权的调用方，请勿在名称中填写敏感信息。查询仅包含最近 90 天，启动后和每小时清理过期数据。

定时任务另有[执行台账](operations-recovery.md)，用于排队、去重和恢复。SQL 历史仅供查询，不作为补发依据。

## 插件调用

仅允许已获 moderators 授权的插件。传入工作流 ID，或显式传入 `{ all: true }` 查询所有任务（含已删除任务），两种方式互斥。页面的「全部归档」提供相同范围。page 从 1 开始，可省略 status 或选择 success、failed、skipped。

```ts
import { getWorkflowHistory } from 'alemonjs-console/client'

const { records, page, more, active } = await getWorkflowHistory({
  flowId, page: 1, status: 'failed'
})
```

active 表示归档模块已订阅插件本地工作流结果，more 表示还有下一页。按开始时间倒序排列，开始时间相同时按执行 UUID 倒序。翻页时有新执行到达可能发生偏移，汇总时可按 executionId 去重。
