# 消息推送的限额与调度建议

核验日期 2027-01-01（本机时间）。范围为本地 alemonjs 2.2.2 的 socialPlatforms 共 29 项，接口路径对照同工作区 alemonjs 0e7e9b9 的 packages/<平台>/src。注册能力不等于当前机器人已连接、已授权或可向任意对象群发。这些数据用于人工评估，不会按平台注册名自动套用。未改线上参数。

## 如何选择参考方案

在「消息推送 → 新建推送 → 推送频率」中，可直接手填，也可从 20、25、30、48、60、120、240、480、600、1200 次/分钟中预览一组间隔与上限。每组都对所有可配置账号开放，不检测认证、不排序推荐、不默认选中。平台举例只说明典型场景，不代表官方背书或本账号一定适用。

只有点「填入参数」才改变编辑框，点「保存频率」才更新该账号。服务端只保存数值，不保存方案关联。关闭未保存的弹窗不会改变配置。账号混用多个场景时，按更严格的场景人工评估。下表的并发、分场景预算和关闭批量均为研究建议，选择方案不会改变这些行为。

## 先看 QQ 机器人

[QQ 消息收发概述 · 频率与时效规则](https://bot.q.qq.com/wiki/develop/api-v2/server-inter/message/overview.html#频率与时效规则) 区分主动 HTTP 消息、事件回复与互动召回。运营推送按主动消息评估。以下各维度同时生效。

| 场景 | Bot 级官方上限 | 单关系官方上限 | 建议起步间隔 / 每分钟 / 最大在途 |
|---|---|---|---|
| 个人或企业认证单聊 | 10 次/秒 | 每用户 20 次/分钟，1000 条/日 | 125 ms / 480 / 先 2 后 4 |
| 未认证单聊 | 5 次/秒且 30 次/分钟 | 同上 | 2400 ms / 25 / 1 |
| 个人或企业认证群聊 | 60 次/分钟 | 每群 20 次/分钟，1000 条/日 | 1250 ms / 48 / 1 |
| 未认证群聊 | 30 次/分钟 | 同上 | 2400 ms / 25 / 1 |
| 文字子频道 | 同一子频道主动和被动合计每秒最多 5 条 | 管理设置优先。未设置时默认每子频道每日主动 20 条，每频道每天最多涉及 2 个子频道 | 1000 ms / 30 / 1，先检查每日和覆盖范围余额 |
| 频道私信 | 本次未确认统一值 | 不套用普通单聊额度 | 关闭批量，先核验权限与频道设置 |

- 未知认证状态按未认证预算起步，禁止根据历史速度自动判为已认证。普通单聊、群聊都再加同目标最小 4 秒、15 次/分钟、900 条/日的运营预算。拒收、非好友、退群、开关关闭优先排除。频道按实际设置收紧，可查询 GET /guilds/{guild_id}/message/setting。
- 单聊发往 /v2/users/{openid}/messages，群聊发往 /v2/groups/{group_openid}/messages。[媒体](https://bot.q.qq.com/wiki/develop/api-v2/server-inter/message/rich-media.html) 可能另走 /files 等接口。分别计量上传和消息请求，不能假定每个目标只用一次调用，也不能跨目标盲用 file_info。互动召回 is_wakeup 另有用户互动周期要求，不把群发伪装成回复或召回。
- [QQ API 调用指南](https://bot.q.qq.com/wiki/develop/api-v2/dev-prepare/api-call-guide.html) 以 err_code 分类。40034100 频控应暂停后续同范围发送，40034145/46 为单关系日上限，40054013、40034102、40034105 等拒收或开关问题停止向该对象发送。仅按官方允许的情况重试，40011027 更新令牌，50000000–59999999 有界指数退避加抖动。遇到 HTTP 429 先冷却，不能据此循环重发原消息。保留 X-Tps-trace-ID 或 trace_id，不记录令牌和正文。

### 截图任务的量级

19:02:59 至截图文件时间 20:09:31 约 3992 秒。1694 确认 + 1 失败 + 8 不明 = 1703 个已处理目标，约 25.6 个/分钟。若开始时间是创建时间，该均速包含等待。131 批对应每批最多 100 个目标，14 个已排除，不应从 13037 再扣一次。没有证据能从截图确认账号认证、目标类型、限流次数或气泡数。

| 13037 个目标 | 全量时间 | 剩余 11334 个目标 |
|---|---:|---:|
| 截图观测均速不变 | 约 8 小时 29 分 | 约 7 小时 23 分 |
| 未认证单聊或群聊，建议 25 次/分 | 约 8 小时 41 分 | 约 7 小时 33 分 |
| 认证群聊，建议 48 次/分 | 约 4 小时 32 分 | 约 3 小时 56 分 |
| 认证单聊，建议 480 次/分 | 约 27 分 | 约 24 分 |

后三行按每目标一次消息请求、目标各异、预算充足且执行器吞吐足够估算，不能作为送达承诺。若平均两次消息请求，预算所需时间约翻倍。实际吞吐还受并发数 / 平均耗时、上传、数据库、其他任务共享额度影响。

## 逐平台建议

表中每行是一个平台注册名。数字为**插件建议起点**，依次为最小间隔（毫秒）/ 滚动 60 秒上限 / 同时在途数，按账号共享、均匀放行，不积攒突发额度。附加约束必须一并执行。所有数值都需用真实账号小流量校准。标为“待核”的平台没有确认可通用的固定值，不等于无限制。“关闭批量”应独立设开关，现有两个输入填 0 代表取消限制。

| 平台 | 已查到的约束与依据 | 建议起点 | 额外判断 |
|---|---|---|---|
| qq-bot | [官方主动消息规则](https://bot.q.qq.com/wiki/develop/api-v2/server-inter/message/overview.html) | 见上表 | 必须区分认证与场景 |
| telegram | [Bot FAQ](https://core.telegram.org/bots/faq#my-bot-is-hitting-limits-how-do-i-avoid-this) 免费广播约 30 条/秒，单会话约 1 条/秒，单群 20 条/分钟 | 50 / 1200 / 4 | 单聊间隔 1.2 秒，群 4 秒；遵守 retry_after，不自动启用付费广播 |
| discord | [官方频控](https://docs.discord.com/developers/topics/rate-limits) Bot 全局通常 50 请求/秒，路由另计 | 100 / 600 / 3 | 以 Bucket、Remaining、Reset-After 和 global 为准，禁止未经同意的批量私信 |
| kook | [速率限制](https://developer.kookapp.cn/doc/rate-limit) 返回 X-Rate-Limit 系列头和 429，示例值不代表所有接口 | 500 / 120 / 2 | 路由桶与全局桶取严，余量耗尽即等待 |
| feishu | [发送消息](https://open.feishu.cn/document/server-docs/im-v1/message/create) im.message.create 每秒 50、每分钟 1000，同用户每秒 5，同群机器人共享每秒 5 | 100 / 600 / 3 | 同用户或群先按 2 次/秒，群里有其他机器人再降；不套批量 API |
| dingtalk | [企业机器人单聊](https://open.dingtalk.com/document/orgapp/chatbots-send-one-on-one-chat-messages-in-batches.md) 与 [群聊](https://open.dingtalk.com/document/development/the-robot-sends-a-group-message.md) 有业务限流码，固定值待核 | 1000 / 60 / 1 | 同会话先 6 次/分；识别 send.too.fast、too.many.people 和部分被限流用户，不套自定义 Webhook |
| wecom | [企业微信智能机器人长连接](https://developer.work.weixin.qq.com/document/path/101463) 先有会话互动；每会话回复与主动共 30 条/分、1000 条/小时。临时素材上传每机器人 30 次/分、1000 次/小时 | 500 / 120 / 2 | 同会话 20/分、720/小时，上传独立 20/分、720/小时；预留互动回复 |
| wechat-kf | [微信客服](https://developer.work.weixin.qq.com/document/path/94677) 客户发消息后 48 小时内最多 5 条，需符合会话状态 | 1000 / 60 / 1 | 仅有效客服会话；无互动时间或余额时关闭批量 |
| wechat-official | [服务号客服消息](https://developers.weixin.qq.com/doc/service/guide/product/kf/intro.md) 用户发消息后 48 小时 5 条；菜单、关注、扫码等对应场景 1 分钟 3 条 | 1000 / 60 / 1 | 按事件和账号类型核额度；不套用公众号群发接口，其他账号类型待核 |
| line | [Messaging API Push](https://developers.line.biz/en/reference/messaging-api/#send-push-message) 每秒 2000 请求，另有套餐消息量和对象资格 | 50 / 1200 / 4 | 查剩余月额度，区分回复、push 与 multicast，套餐耗尽停止 |
| google-chat | [使用配额](https://developers.google.com/workspace/chat/limits) 项目消息写入 3000/分钟，每空间通常 1 次写/秒 | 100 / 600 / 3 | 同空间 1.25 秒，项目内跨账号共享写预算 |
| slack | [Web API](https://docs.slack.dev/apis/web-api/rate-limits/) 通常每频道每秒 1 条，工作区另有限制 | 250 / 240 / 2 | 同频道 1.25 秒，按 workspace 和方法处理 Retry-After |
| teams | [Teams Bot 限流](https://learn.microsoft.com/en-us/microsoftteams/platform/concepts/bots/rate-limit) 应用每租户 50 请求/秒，发送会话还有 1 秒 7、2 秒 8、30 秒 60、特定单用户场景 3600 秒 1800 的限制 | 125 / 480 / 3 | 已知会话，同线程先 2.5 秒；不套用 Graph 或 Webhook |
| mattermost | [服务端设置](https://docs.mattermost.com/administration-guide/configure/rate-limiting-configuration-settings.html) 管理员决定是否开启、阈值和突发量 | 500 / 120 / 2 | 按实例与其 IP、用户维度收紧 |
| zulip | [HTTP 头](https://zulip.com/api/http-headers) 常规用户总 API 预算 200 次/分钟，实例可不同 | 500 / 120 / 2 | 读取与发送共享，按 X-RateLimit-Remaining、Reset 校正 |
| matrix | [客户端规范](https://spec.matrix.org/latest/client-server-api/#rate-limiting) 由 homeserver 限流，M_LIMIT_EXCEEDED | 1000 / 60 / 1 | 服从 Retry-After 或 retry_after_ms，重试复用事务 ID |
| twitch | [聊天规则](https://dev.twitch.tv/docs/chat/) 普通账号常规 20 条/30 秒、同频道 1 条/秒；另有 Send Chat Message API 桶 | 2000 / 30 / 1 | 额外控制 15 条/30 秒，私信另核，不默认用特权额度 |
| irc | [InspIRCd 示例](https://docs.inspircd.org/4/configuration/) 各网络有独立 flood 和命令惩罚规则 | 3000 / 20 / 1 | 按连接与字节数排队，服从网络配置，默认不群发私信 |
| whatsapp | [Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api/overview/) 常规号码默认 80 条/秒，同用户约 6 秒一条；[政策](https://business.whatsapp.com/policy) 24 小时窗口外需合规模板 | 100 / 600 / 3 | 同用户 8 秒，核验同意、号码实际额度与模板资格，不支持模板时阻止窗外发送 |
| instagram | [Meta 限额](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/) 专业账号文字等 300 次/秒，音视频 10 次/秒；[消息政策](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview/) | 250 / 240 / 2 | 仅合规互动窗口，同线程 2 秒；图片等未核类型单独评估 |
| messenger | [Meta 限额](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/) 页面文字等 300 次/秒，音视频 10 次/秒，另有滚动 24 小时预算；[消息政策](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview/) | 250 / 240 / 2 | 先核 24 小时窗口和应用余额，普通消息无有效窗口不发 |
| heybox | [黑盒语音开发平台](https://bot.xiaoheihe.cn/protocol/bot)，当前 channel_msg/send 固定上限待核 | 2000 / 30 / 1 | 仅已授权频道小量试发，私聊另核 |
| bubble | [泡泡开发文档](https://bubble.alemonjs.com/developer/docs)，服务端额度待核 | 1000 / 60 / 1 | 按实例确认容量后试发，不自动提速 |
| onebot | [OneBot 11](https://github.com/botuniverse/onebot-11/blob/master/api/public.md) 是协议，实际网络和实现另有限制 | 关闭批量 | 单次人工发送可保留，按实现和账号授权另配，不继承 QQ Bot 额度 |
| milky | [Milky 消息接口](https://milky.ntqqrev.org/api/message)，固定平台额度待核 | 关闭批量 | 同上，按协议端明确的限制接入 |
| icqq | 本地 packages/icqq 使用个人账号客户端，未核实可用的运营群发权限 | 关闭批量 | 仅保留已有合规互动，不套官方机器人策略 |
| douyin | 本地 packages/douyin 为桌面 IM，非开放平台企业接口 | 关闭批量 | 不套企业私信额度，核验接口授权后再评估 |
| wechat | 本地 packages/wechat 使用 Wechaty，非公众号或企业微信 | 关闭批量 | 不将个人号当运营群发通道 |
| wechat-clawbot | 本地 packages/wechat-clawbot 使用 iLink 和上下文令牌，固定额度待核 | 关闭批量 | 仅有效上下文，失效等待用户重新互动 |

## 如何落到 Console

1. **现状**　[账号频率实现](../src/features/contacts/audience.ts) 的 intervalMs 与 perMinute 默认均为 0，仅对同账号气泡计数。[队列](../src/features/contacts/push.ts) 的 tickPushes 全局互斥，每秒取一个到期批次，deliver 每次取一个目标，逐气泡确认。未结束的轮次会挡住下一次轮询。故当前调快参数无法突破每秒一个新目标。账号同时发多个场景时，现有单组参数只能按更严格的预算，不能保障单关系、小时或日上限。
2. **配置优先级**　先验证对象资格、会话窗口、认证及授权，再同时满足平台硬上限、租户或项目、账号、路由、目标、人工配置各层预算。所有层都允许才出队。显式设置优先于推荐值，不能超过硬上限；现有 0 的语义保持，不依据平台名称、认证状态或历史速度自动选择方案。
3. **调度改造**　按账号公平轮转，完成或到期唤醒，空闲轮询兜底。一个目标内气泡保持顺序，同一目标不并发；不同目标并发前先改造原子领取、租约、进度合并和重启恢复，不能直接把 deliver 改成 Promise.all。对上传、发消息、主动与被动共享接口在适配器侧准确记账。外部插件若不共享预算，保留余量且不宣称全局合规。
4. **回执与退避**　当前 delivery.prepare 将发送结果折为成功与否。先透传 HTTP 状态、业务码、限流头、请求追踪号和是否确定未发送。按官方窗口暂停对应桶；明确允许重试才自动重试。超时、断线和平台未完整确认进入待核实，已确认的气泡不可重复。平台确认不代表用户已读。
5. **上线前**　仅用授权测试对象，先离线模拟 131 批、多账号、单会话连发、重启与 429；线上小流量从建议速率的 25% 开始，观察完整窗口后逐档提高。出现频控按服务端通知冷却并降低后续速率，出现回执不明先核实。记录每分钟目标数、气泡数、实际请求数、队列等待、上传和发送耗时、限流次数及剩余额度。前端显示当前瓶颈、下次可发送时间与预计完成区间。

新增平台时应同步核对框架 socialPlatforms、具体驱动和官方接口版本。无法确定授权或额度时不要复制其他平台的数字。
