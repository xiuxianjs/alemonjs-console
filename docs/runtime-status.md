# 机器人运行状态

仅接受框架确认的机器人主人（IsMaster 严格为 true）。群主、群管理员和控制台委派账号不会自动获得此聊天权限。插件不占用 /状态、/帮助、/关于。

主人在一对一私聊发送 `/柠檬状态`。平台支持时显示账号、应用、今日、异常和刷新按钮。平台支持按钮权限时仅限原请求者使用，点击发送对应的状态指令，每次查询都重新检查主人身份和私聊目标。不支持按钮时使用 `/柠檬状态 账号`、`/柠檬状态 应用`、`/柠檬状态 今日`、`/柠檬状态 异常`。字体或媒体准备失败时可降级为文字。群内仅确认机器人可响应，详细数据不回发到群。无法确认私聊目标时不返回详情。

工作台「运营概览」可展开账号与应用明细，支持手动刷新和页面可见时每 15 秒更新。管理员可单独委派 view.runtime，该权限可看整个实例的账号标识、应用名称和统计汇总。不会授予统计明细、群管或消息发送权限。

## 插件复用

使用配套框架（见 package.json 的 alemonjs 开发依赖）。基础 Hook 只读本进程。跨插件汇总需要在 alemonjs-console 的 moderators 中授权调用方。

```ts
import { useRuntimeStatus } from 'alemonjs'
import { getRobotStatus, type RobotStatus } from 'alemonjs-console/client'

const processInfo = useRuntimeStatus()
const snapshot: RobotStatus = await getRobotStatus()
```

- uptime 为秒，rss、heap 为字节，cpu 按单核百分比计算。复用框架的五秒采样，loopP99 为事件循环延迟毫秒数，首个完整采样前为 null。minuteErrors 为当前自然分钟框架处理异常数。
- accounts 为框架返回的账号和连接状态。应用和账号卡片各显示前 12 项，工作台可展开全部。接口不返回原始错误、连接配置、消息内容或凭据。
- today 汇总本实例所有账号的 UTC 当日数据，按账号和用户去重，回复数为成功回复过的消息数。statistics 默认关闭，此时 enabled 为 false 且 today 为 null。查询失败或超时对应数据为 null。缺失数据不能当作零使用。
