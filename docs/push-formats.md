# 主动推送格式与平台差异

按 30 个内置适配器的主动发送路径整理。OneBot 11 和 12 共用一行。群包含房间、会话和订阅流。目录可见性、平台权限、客服窗口、配额及实际送达需另行确认。

- 媒体表示适配器有媒体发送路径。图片可以使用 URL、上传素材或设计图。音频、视频和附件编辑器使用地址。
- HTTPS 表示只展示公开 HTTPS 地址输入。钉钉通过 Markdown 图片地址展示。
- 链接表示需改用链接积木，控制台隐藏对应媒体工具。按钮列的横线表示不提供交互按钮，纯文字转换不计入支持。
- 图文可使用图片和文字积木，也可以在 Markdown 积木中加入图片。图文按平台转换，KOOK 分开发送。Telegram 单图可带标题和按钮。QQ 机器人受账号配置和私信、群、频道差异影响。
- Discord 可用下拉选择与 Embed。LINE 单条最多 5 个内容部分和 4 个按钮。Telegram 指令回调最多 64 字节。WhatsApp 最多 3 个指令按钮，Instagram、Messenger 最多 13 个。Milky 附件分条发送。

| 适配器 | 主动目标 | 图片 | 交互按钮 | 音频 | 视频 | 附件 |
| --- | --- | --- | --- | --- | --- | --- |
| bubble | 私信、群 | 媒体 | 指令、链接 | 链接 | 链接 | 链接 |
| dingtalk | 私信、群 | HTTPS | — | 链接 | 链接 | 链接 |
| discord | 私信、频道 | 媒体 | 指令、链接 | 链接 | 链接 | 链接 |
| douyin | 私信、群 | 媒体 | — | 链接 | 链接 | 媒体 |
| douyinbot | 仅回复 | — | — | — | — | — |
| feishu | 私信、群 | 媒体 | 指令、链接 | 媒体 | 媒体 | 媒体 |
| google-chat | 私信、群 | HTTPS | 指令、链接 | 链接 | 链接 | 链接 |
| heybox | 私信、频道 | 链接 | — | 链接 | 链接 | 链接 |
| icqq | 私信、群 | 媒体 | — | 媒体 | 媒体 | 媒体 |
| instagram | 私信 | HTTPS | 指令 | HTTPS | HTTPS | HTTPS |
| irc | 私信、群 | 链接 | — | 链接 | 链接 | 链接 |
| kook | 私信、频道 | 媒体 | — | 链接 | 链接 | 链接 |
| line | 私信、群 | HTTPS | 指令、链接 | 链接 | 链接 | 链接 |
| matrix | 群 | 媒体 | — | 媒体 | 媒体 | 媒体 |
| mattermost | 私信、群 | 媒体 | — | 媒体 | 媒体 | 媒体 |
| messenger | 私信 | 媒体 | 指令 | 媒体 | 媒体 | 媒体 |
| milky | 私信、群 | 媒体 | — | 媒体 | 媒体 | 媒体 |
| onebot | 私信、群 | 媒体 | — | 媒体 | 媒体 | 媒体 |
| qq-bot | 私信、群、频道 | 图片 | 按账号和目标查询 | 视目标而定 | 视目标而定 | 视目标而定 |
| slack | 私信、群 | 媒体 | 指令、链接 | 媒体 | 媒体 | 媒体 |
| teams | 私信、群 | HTTPS | 指令、链接 | HTTPS | HTTPS | HTTPS |
| telegram | 私信、群 | 媒体 | 指令、链接 | 链接 | 链接 | 链接 |
| twitch | 私信、群 | 链接 | — | 链接 | 链接 | 链接 |
| wechat | 私信、群 | 媒体 | — | 链接 | 链接 | 链接 |
| wechat-clawbot | 私信 | 媒体 | — | 媒体 | 媒体 | 媒体 |
| wechat-kf | 私信 | 媒体 | — | 媒体 | 媒体 | 媒体 |
| wechat-official | 私信 | 媒体 | — | 媒体 | 链接 | 链接 |
| wecom | 私信、群 | 链接 | — | 链接 | 链接 | 链接 |
| whatsapp | 私信 | 媒体 | 指令 | 媒体 | 媒体 | 媒体 |
| zulip | 私信、群 | 链接 | — | 链接 | 链接 | 链接 |

## 查询和校验

通过控制台调用时需要 pushers 授权。按实际机器人和目标范围查询，避免跨账号缓存 QQ 的动态结果。

```ts
import { getPushCapabilities } from 'alemonjs-console/client'

const caps = await getPushCapabilities({
  platform: 'telegram', botId: '42', scope: 'group'
})
if (caps.supported && caps.types.includes('buttons')) {
  console.log(caps.buttons, caps.placement, caps.callbackBytes)
}
```

框架也提供独立 API，无需安装控制台。

```ts
import { useSocial, checkPushFormats } from 'alemonjs'

const social = useSocial({ Platform: 'telegram', BotId: '42' })[0]
const caps = await social.pushFormats('group')
checkPushFormats(caps, [{ type: 'text', text: '通知' }])
```

scope 取 user、group、channel 或 QQ 频道私信专用的 direct。direct 不提供提及，使用独立的会话 ID，请按目标范围重新查询格式。types 列出可用积木，image 取 native、https、link 或 none。buttons 取 both、command 或 none。inlineButtons 控制 Markdown 内的指令按钮。checkPushFormats 检查格式限制，完整内容与目标校验由 prepare、sendBlocks 或控制台 createPush 执行。控制台入队和执行时均会核对能力。旧任务如果包含当前已不支持的积木，需取消并调整内容后重新创建。
